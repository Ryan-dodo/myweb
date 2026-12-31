"""Low-frequency reads of public Fang Nanshan auction listings."""
import asyncio
from decimal import Decimal
import gzip
import json
import logging
import re
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timezone, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import build_opener, HTTPRedirectHandler, Request
from urllib.robotparser import RobotFileParser

DB = "auction_listings.db"
BASE = "https://sz.esf.fang.com"
DISTRICT = "/fapai-a087/"
TZ = timezone(timedelta(hours=8))
TYPES = ["住宅", "商业", "工业", "其他"]
AGENT = "SiniRyanListings/1.0 (+https://siniandryan.top/house-prices)"


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.links = {}
        self.rows = []
        self.card = self.anchor = None
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "dl" and "data-bgfp" in attrs:
            self.card = []
        if tag == "a":
            self.anchor = attrs.get("href", "").removeprefix(BASE)
            self.label = []
        if self.card is not None and tag == "h4":
            self.number = attrs.get("data-fapaiid", "")
            self.title = []

    def handle_data(self, data):
        if self.anchor:
            self.label.append(data.strip())
        if self.card is not None:
            self.card.append("".join(data.split()))
            if getattr(self, "title", None) is not None:
                self.title.append(data.strip())

    def handle_endtag(self, tag):
        if tag == "a" and self.anchor:
            label = "".join(self.label)
            if re.fullmatch(r"/fapai-a087/[a-z0-9-]*/?", self.anchor):
                self.links.setdefault(label, self.anchor)
            self.anchor = None
        if self.card is None:
            return
        if tag == "h4" and getattr(self, "title", None) is not None:
            self.name = "".join(self.title)
            self.title = None
        if tag == "dl":
            text = "".join(self.card)
            self.card = None
            try:
                self.parse_card(text)
            except (ValueError, AttributeError):
                pass
            self.number = self.name = ""

    def parse_card(self, text):
        if not re.fullmatch(r"\d+", self.number) or not self.name:
            return
        if not re.search(r"\|南山(?:区|-|\d{4}-)", text):
            return
        def amount(label,units):
            m = re.search(label+r"[:：]?[¥￥]?([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(\.[0-9]+)?("+ "|".join(units)+")",text)
            if not m:
                return None
            number = Decimal(m[1].replace(",","") + (m[2] or ""))
            return round(number*units[m[3]])
        money = {"亿":100000000, "万":10000, "元":1}
        start = re.search(r"(\d{4}-\d\d-\d\d\d\d:\d\d)开始", text)
        if not start:
            return
        at = datetime.strptime(start[1], "%Y-%m-%d%H:%M").replace(tzinfo=TZ)
        self.rows.append(dict(id=self.number, name=self.name[:180], start=int(at.timestamp()),
                              size=amount("建筑面积",{"㎡":100,"平方米":100}), price=amount("起拍价",money),
                              estimate=amount("评估价",money), kind="待确认"))


def save(db, rows, now):
    for row in rows:
        db.execute("""INSERT INTO lots VALUES(:id,:name,:start,:size,:price,:estimate,:kind,:seen)
          ON CONFLICT(id) DO UPDATE SET name=excluded.name,start=excluded.start,
          size=excluded.size,price=excluded.price,estimate=excluded.estimate,
          kind=CASE WHEN excluded.kind='待确认' THEN lots.kind ELSE excluded.kind END,
          seen=excluded.seen""", dict(row,seen=now))


def initialize():
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS lots(id TEXT PRIMARY KEY,name TEXT,start INTEGER,
                    size INTEGER,price INTEGER,estimate INTEGER,kind TEXT,seen INTEGER)""")
        db.execute("CREATE TABLE IF NOT EXISTS sync(status TEXT,next INTEGER)")
        if not db.execute("SELECT 1 FROM sync").fetchone():
            for item in json.loads(Path(__file__).with_name("auction_seed.json").read_text()):
                save(db,[item],item["seen"])
            db.execute("INSERT INTO sync VALUES('等待首次采集',0)")


def snapshot():
    with closing(sqlite3.connect(DB)) as db:
        db.row_factory = sqlite3.Row
        return dict(status=db.execute("SELECT status FROM sync").fetchone()[0],
                    rows=[dict(r) for r in db.execute("SELECT * FROM lots ORDER BY start,id")])


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read(path):
    with build_opener(NoRedirect).open(Request(BASE+path,headers={"User-Agent":AGENT}),timeout=12) as r:
        data = r.read(3000000)
        if data.startswith(b"\x1f\x8b"):
            data = gzip.decompress(data)
        return data.decode("utf8",errors="replace")


async def collect():
    rules = RobotFileParser()
    robots = await asyncio.to_thread(read,"/robots.txt")
    if "user-agent:" not in robots.lower():
        raise ValueError("robots unavailable")
    rules.parse(robots.splitlines())
    queue = [(DISTRICT,"待确认")]
    visited = set()
    found = False
    while queue and len(visited)<10:
        path,kind = queue.pop(0)
        if path in visited:
            continue
        visited.add(path)
        if not rules.can_fetch(AGENT,BASE+path):
            raise ValueError("robots disallowed")
        await asyncio.sleep(max(20,rules.crawl_delay(AGENT) or 0))
        html = await asyncio.to_thread(read,path)
        if "访问验证" in html or "滑块进行验证" in html:
            raise ValueError("verification required")
        page = Page(html)
        if path==DISTRICT:
            if not page.rows:
                raise ValueError("empty or unexpected district page")
            for label in TYPES:
                target = page.links.get(label,"")
                if re.search(r"f1[1-4](?:/|$)",target):
                    queue.append((target,label))
        if page.rows:
            found = True
            for row in page.rows:
                row["kind"] = kind
            with closing(sqlite3.connect(DB)) as db, db:
                save(db,page.rows,int(time.time()))
        if page.rows and "下一页" in page.links:
            queue.append((page.links["下一页"],kind))
    return "已更新部分页面" if queue or not found else "采集完成"


async def maintain():
    while True:
        now = int(time.time())
        with closing(sqlite3.connect(DB)) as db, db:
            due = db.execute("SELECT next FROM sync").fetchone()[0]
            if due<=now:
                db.execute("UPDATE sync SET status='采集中',next=?",(now+43200,))
        if due>now:
            await asyncio.sleep(due-now)
            continue
        try:
            status = await collect()
        except Exception as exc:
            logging.warning("Fang collection paused: %s",type(exc).__name__)
            status = "采集受限或来源不可用，保留已有记录"
        with closing(sqlite3.connect(DB)) as db, db:
            db.execute("UPDATE sync SET status=?",(status,))
