"""Self-service navigation tiers. Admin privileges are never self-service."""
from contextlib import closing
import sqlite3
import time

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from gallery import identity

router = APIRouter()
DB = "myweb.db"


def initialize():
    # Migrate only once. Later invite changes must never grant moderation rights.
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        if "is_admin" not in {row[1] for row in db.execute("PRAGMA table_info(users)")}:
            db.execute("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0")
            db.execute("UPDATE users SET is_admin=1 WHERE invite_code='A001'")


def is_admin(uid):
    with closing(sqlite3.connect(DB)) as db:
        return bool(db.execute("SELECT 1 FROM users WHERE id=? AND is_admin=1", (uid,)).fetchone())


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
        row = db.execute("SELECT username, invite_code, is_admin FROM users WHERE id=?", (uid,)).fetchone()
        if not row:
            raise HTTPException(401, "请重新登录")
        name, code, admin = row
        day = (int(time.time()) + 28800) // 86400
        used = db.execute("SELECT used FROM invite_changes WHERE uid=? AND day=?",
                          (uid, day)).fetchone()
        used = used[0] if used else 0
        if change is not None:
            new = change.code.strip().upper()
            if admin:
                raise HTTPException(403, "管理员权限不能自助变更")
            if new not in ("A001", "B002", "C003", ""):
                raise HTTPException(400, "邀请码无效")
            if new == (code or ""):
                raise HTTPException(400, "邀请码未变更")
            if used >= 2:
                raise HTTPException(429, "今天已变更两次，请明天再试")
            code = new
            used += 1
            db.execute("UPDATE users SET invite_code=? WHERE id=?", (code, uid))
            db.execute("INSERT OR REPLACE INTO invite_changes VALUES(?,?,?)", (uid, day, used))
        return dict(admin=bool(admin), user=dict(id=uid, username=name, invite_code=code), remaining=2-used)


@router.get("/api/settings")
def current(request: Request):
    return settings(request)


@router.post("/api/settings")
def update(request: Request, change: Change):
    return settings(request, change)
