"""Public page visits with server-verified account names. Never store URLs, user IDs or IPs."""
import asyncio
import json
from itertools import groupby
import board
import logging
import sqlite3
import time
from contextlib import closing
from threading import Lock

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel
from gallery import identity

router = APIRouter()
DB = "activity.db"
WEEK = 7 * 86400
PAGES = dict(zip(
    "/ /logined /ourpage /guide /updates /activity /todo /setting /page-b /page-c /dice /screws /board /tower /farm /mine /files /ai /photography /shorts /house-prices /drive /monitor".split(),
    "登录页 个人中心 聊天室 导航页 更新日志 网站动态 任务管理 系统设置 个人首页 个人首页 摇骰子 拆螺丝 自由画板 肉鸽尖塔 灵宠农场 灵宠矿场 文件中心 AI助手 照片墙 短视频 房价 共享网盘 服务器监控".split(),
    strict=True,
))
ACCOUNTS = "myweb.db"
_lock = Lock()
_limits = {}


def migrate(db):
    # NULL marks an anonymous visit. For accounts, keep the newest visit
    # in the original columns and earlier visits in chronological order.
    db.execute("ALTER TABLE visits ADD COLUMN earlier TEXT")
    rows = db.execute("SELECT id,ts,who,page FROM visits ORDER BY id").fetchall()
    for name, group in groupby(rows, key=lambda r:r[2]):
        if name == "访客":
            continue
        visits = list(group)
        prior = [[r[1],r[3]] for r in visits[:-1]]
        db.execute("UPDATE visits SET earlier=? WHERE id=?",
                   (json.dumps(prior,ensure_ascii=False,separators=(",",":")),visits[-1][0]))
        db.execute("DELETE FROM visits WHERE id>=? AND id<?",(visits[0][0],visits[-1][0]))


def cleanup():
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS visits(
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, who TEXT, page TEXT)""")
        db.execute("CREATE INDEX IF NOT EXISTS visit_time ON visits(ts)")
        cutoff = int(time.time()) - WEEK
        db.execute("DELETE FROM visits WHERE ts <= ?", (cutoff,))
        if "earlier" not in {r[1] for r in db.execute("PRAGMA table_info(visits)")}:
            migrate(db)
        # A streak can straddle the retention boundary.
        for key, raw in db.execute("SELECT id,earlier FROM visits WHERE json_extract(earlier,'$[0][0]')<=?",(cutoff,)).fetchall():
            keep = [v for v in json.loads(raw) if v[0]>cutoff]
            db.execute("UPDATE visits SET earlier=? WHERE id=?",
                       (json.dumps(keep,ensure_ascii=False,separators=(",",":")),key))


async def sweep():
    while True:
        await asyncio.sleep(300)
        try:
            await asyncio.to_thread(cleanup)
        except sqlite3.Error:
            logging.exception("Activity cleanup failed")


class Visit(BaseModel):
    page: str


@router.post("/api/activity", status_code=201)
def record(visit: Visit, request: Request):
    if visit.page == "/farm":
        return
    page = PAGES.get(visit.page)
    if not page:
        raise HTTPException(422, "未知模块")
    uid, _ = identity(request)
    now = int(time.time())
    # Only use the trusted ASGI client address in memory.
    source = uid or (request.client.host if request.client else "guest")
    with _lock:
        minute = now // 60
        if minute not in _limits:
            _limits.clear()
            _limits[minute] = {}
        counts = _limits[minute]
        if counts.get(source, 0) >= 60:
            raise HTTPException(429, "访问过于频繁")
        counts[source] = counts.get(source, 0) + 1
    who = board.display_name(uid, ACCOUNTS)
    if visit.page == "/board":
        board.enter(who)
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        now = int(time.time())
        if uid:
            changed = db.execute("""UPDATE visits SET earlier=json_insert(earlier,'$[#]',json_array(ts,page)),
                ts=?, page=? WHERE id=(SELECT max(id) FROM visits) AND who=?
                AND earlier IS NOT NULL AND ts>?""", (now,page,who,now-WEEK))
            if changed.rowcount:
                return
        db.execute("INSERT INTO visits(ts,who,page,earlier) VALUES(?,?,?,?)",
                   (now,who,page,"[]" if uid else None))


@router.get("/api/activity")
def feed(response: Response, before: int = Query(2**63-1, gt=0, le=2**63-1)):
    response.headers["Cache-Control"] = "no-store"
    cutoff = int(time.time()) - WEEK
    with closing(sqlite3.connect(DB)) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute("""SELECT * FROM visits WHERE id < ? AND ts > ?
            ORDER BY id DESC LIMIT 41""", (before, cutoff)).fetchall()
    items = []
    for row in rows[:40]:
        item = dict(row)
        raw = item.pop("earlier")
        if raw:
            earlier = [v for v in reversed(json.loads(raw)) if v[0]>cutoff]
            if earlier:
                item["earlier"] = earlier
        items.append(item)
    return {"items":items, "more":len(rows)>40}
