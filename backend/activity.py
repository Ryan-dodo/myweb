"""Public page visits with server-verified account names. Never store URLs, user IDs or IPs."""
import asyncio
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
    "/ /logined /ourpage /guide /updates /activity /todo /setting /page-b /page-c /dice /screws /board /tower /farm /files /ai /photography".split(),
    "登录页 个人中心 聊天室 导航页 更新日志 网站动态 任务管理 系统设置 个人首页 个人首页 摇骰子 拆螺丝 自由画板 肉鸽尖塔 灵宠农场 文件中心 AI助手 照片墙".split(),
    strict=True,
))
ACCOUNTS = "myweb.db"
_lock = Lock()
_limits = {}


def cleanup():
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS visits(
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, who TEXT, page TEXT)""")
        db.execute("CREATE INDEX IF NOT EXISTS visit_time ON visits(ts)")
        db.execute("DELETE FROM visits WHERE ts <= ?", (int(time.time()) - WEEK,))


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
    page = PAGES.get(visit.page)
    if not page:
        raise HTTPException(422, "未知模块")
    uid, _ = identity(request)
    now = int(time.time())
    who = "访客"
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
    if uid:
        with closing(sqlite3.connect(ACCOUNTS)) as accounts:
            row = accounts.execute("SELECT username FROM users WHERE id=?", (uid,)).fetchone()
            if row:
                who = row[0]
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("INSERT INTO visits(ts,who,page) VALUES(?,?,?)", (now, who, page))


@router.get("/api/activity")
def feed(response: Response, before: int = Query(2**63-1, gt=0, le=2**63-1)):
    response.headers["Cache-Control"] = "no-store"
    with closing(sqlite3.connect(DB)) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute("""SELECT * FROM visits WHERE id < ? AND ts > ?
            ORDER BY id DESC LIMIT 41""", (before, int(time.time()) - WEEK)).fetchall()
    return {"items": [dict(row) for row in rows[:40]], "more": len(rows) > 40}
