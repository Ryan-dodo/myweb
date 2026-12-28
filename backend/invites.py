"""Self-service navigation tiers. Admin privileges are never self-service."""
from contextlib import closing
import sqlite3
import time

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from gallery import identity

router = APIRouter()
DB = "myweb.db"


class Change(BaseModel):
    code: str


def settings(request, change=None):
    uid, _ = identity(request)
    if not uid:
        raise HTTPException(401, "请先登录")
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS invite_changes(
            uid INTEGER PRIMARY KEY, day INTEGER, used INTEGER)""")
        row = db.execute("SELECT username, invite_code FROM users WHERE id=?", (uid,)).fetchone()
        if not row:
            raise HTTPException(401, "请重新登录")
        name, code = row
        day = (int(time.time()) + 28800) // 86400
        used = db.execute("SELECT used FROM invite_changes WHERE uid=? AND day=?",
                          (uid, day)).fetchone()
        used = used[0] if used else 0
        if change is not None:
            new = change.code.strip().upper()
            if code == "A001" or new == "A001":
                raise HTTPException(403, "管理员权限不能自助变更")
            if new not in ("B002", "C003", ""):
                raise HTTPException(400, "邀请码无效")
            if new == (code or ""):
                raise HTTPException(400, "邀请码未变更")
            if used >= 2:
                raise HTTPException(429, "今天已变更两次，请明天再试")
            code = new
            used += 1
            db.execute("UPDATE users SET invite_code=? WHERE id=?", (code, uid))
            db.execute("INSERT OR REPLACE INTO invite_changes VALUES(?,?,?)", (uid, day, used))
        return dict(user=dict(id=uid, username=name, invite_code=code), remaining=2-used)


@router.get("/api/settings")
def current(request: Request):
    return settings(request)


@router.post("/api/settings")
def update(request: Request, change: Change):
    return settings(request, change)
