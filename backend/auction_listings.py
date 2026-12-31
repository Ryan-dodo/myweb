"""Low-frequency reads of public Fang auction listings."""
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
REGIONS = {
    "龙岗":"090", "龙华区":"013080", "宝安":"089", "南山":"087",
    "福田":"085", "罗湖":"086", "坪山区":"013081", "光明区":"013079",
    "盐田":"088", "大鹏新区":"013082", "惠州":"013058", "东莞":"013057",
    "深圳周边":"016375", "深汕合作区":"017413",
}
PATHS = {name:f"/fapai-a{code}/f56/" for name,code in REGIONS.items()}
LIMIT = 100
TZ = timezone(timedelta(hours=8))
TYPES = ["住宅", "商业", "工业", "其他"]
AGENT = "SiniRyanListings/1.0 (+https://siniandryan.top/house-prices)"


class Page(HTMLParser):
    def __init__(self, html, region="南山"):
        self.region = region
        self.prefix = f"/fapai-a{REGIONS[region]}/"
        super().__init__()
        self.links = {}
        self.rows = []
        self.card = self.anchor = None
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "dl" and "data-bgfp" in attrs:
            self.card = []
            self.address = []
            self.in_address = False
        if self.card is not None and tag=="p":
            self.in_address = "tel_shop" in attrs.get("class","").split()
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
            if self.in_address:
                self.address.append(data.strip())
            self.card.append("".join(data.split()))
            if getattr(self, "title", None) is not None:
                self.title.append(data.strip())

    def handle_endtag(self, tag):
        if tag == "a" and self.anchor:
            label = "".join(self.label)
            if re.fullmatch(self.prefix+r"[a-z0-9-]*/?", self.anchor):
                self.links.setdefault(label, self.anchor)
            self.anchor = None
        if self.card is None:
            return
        if tag=="p":
            self.in_address = False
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
        # Only take cards from the selected district, never neighbouring recommendations.
        location = re.search(r"建筑面积[^|]*\|([^|]*?)\d{4}-\d\d-\d\d",text)
        place = (location[1] if location else "".join(self.address)).split("-")[0]
        if not place:
            return
        aliases = {self.region,self.region.removesuffix("区"), self.region+"区",self.region+"市"}
        if self.region=="龙华区":
            aliases.add("龙华新区")
        if self.region=="大鹏新区":
            aliases.add("大鹏")
        if self.region=="深汕合作区":
            aliases.update(["深汕","深汕特别合作区"])
        if place not in aliases and self.region not in {"惠州","东莞","深圳周边"}:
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
        self.rows.append(dict(region=self.region,id=self.number, name=self.name[:180], start=int(at.timestamp()),
                              size=amount("建筑面积",{"㎡":100,"平方米":100}), price=amount("起拍价",money),
                              estimate=amount("评估价",money), kind="待确认"))


def save(db, rows, now):
    for row in rows:
        db.execute("""INSERT INTO lots(id,name,start,size,price,estimate,kind,seen,region)
          VALUES(:id,:name,:start,:size,:price,:estimate,:kind,:seen,:region)
          ON CONFLICT(id) DO UPDATE SET name=excluded.name,start=excluded.start,
          size=excluded.size,price=excluded.price,estimate=excluded.estimate,
          kind=CASE WHEN excluded.kind='待确认' THEN lots.kind ELSE excluded.kind END,
          seen=excluded.seen""", dict(row,seen=now,region=row.get("region","南山")))


def initialize():
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS lots(id TEXT PRIMARY KEY,name TEXT,start INTEGER,
                    size INTEGER,price INTEGER,estimate INTEGER,kind TEXT,seen INTEGER)""")
        db.execute("CREATE TABLE IF NOT EXISTS sync(status TEXT,next INTEGER)")
        if "region" not in {r[1] for r in db.execute("PRAGMA table_info(lots)")}:
            db.execute("ALTER TABLE lots ADD COLUMN region TEXT NOT NULL DEFAULT '南山'")
            db.execute("UPDATE sync SET next=0")
        db.execute("CREATE TABLE IF NOT EXISTS coverage(region TEXT PRIMARY KEY,checked INTEGER)")
        if not db.execute("SELECT 1 FROM sync").fetchone():
            for item in json.loads(Path(__file__).with_name("auction_seed.json").read_text()):
                save(db,[item],item["seen"])
            db.execute("INSERT INTO sync VALUES('等待首次采集',0)")


def demo(now):
    until = datetime(2027,1,1,12,tzinfo=TZ).timestamp()
    if now >= until:
        return None
    counts = [25,19,31,38,29,34,43,32,36,47,39,45]
    prices = [38900,37700,39100,35900,37100,36500,34700,35800,32900,34000,32700,33600]
    return dict(until=int(until*1000),points=[
        dict(label=f"2026-{i+1:02d}",count=count,price=prices[i],
             estimate=prices[i]+8200+(i%4)*850)
        for i,count in enumerate(counts)])


def snapshot():
    with closing(sqlite3.connect(DB)) as db:
        db.row_factory = sqlite3.Row
        return dict(demo=demo(time.time()),paths=PATHS,checked=dict(db.execute("SELECT region,checked FROM coverage")),
                    status=db.execute("SELECT status FROM sync").fetchone()[0],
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
    # After a service restart, prioritize regions that have not been read yet.
    with closing(sqlite3.connect(DB)) as db:
        checked=dict(db.execute("SELECT region,checked FROM coverage"))
    queue = [(name,PATHS[name],"待确认") for name in sorted(PATHS,key=lambda n:checked.get(n,0))]
    visited = set()
    while queue and len(visited)<LIMIT:
        region,path,kind = queue.pop(0)
        if path in visited:
            continue
        visited.add(path)
        if not rules.can_fetch(AGENT,BASE+path):
            raise ValueError("robots disallowed")
        await asyncio.sleep(max(20,rules.crawl_delay(AGENT) or 0))
        html = await asyncio.to_thread(read,path)
        if "访问验证" in html or "滑块进行验证" in html:
            raise ValueError("verification required")
        page = Page(html,region)
        root = path==PATHS[region]
        if root and not page.rows and "法拍房" not in html:
            raise ValueError("unexpected page")
        if root and page.rows:
            for label in TYPES:
                target = page.links.get(label,"")
                if re.search(r"/f1[1-4](?:-|/)",target):
                    queue.append((region,target,label))
        now = int(time.time())
        with closing(sqlite3.connect(DB)) as db, db:
            if root and (page.rows or "没有找到" in html or "暂无房源" in html):
                db.execute("INSERT OR REPLACE INTO coverage VALUES(?,?)",(region,now))
            for row in page.rows:
                row["kind"] = kind
            save(db,page.rows,now)
        if page.rows and "下一页" in page.links:
            queue.append((region,page.links["下一页"],kind))
    return "已更新部分页面" if queue else "本轮采集结束"



async def maintain():
    # A deployment can interrupt a sweep. Do not wait 12h with a stale running status.
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("UPDATE sync SET next=? WHERE status='采集中'",(int(time.time())+30,))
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
