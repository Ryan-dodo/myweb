"""One checkpoint per account. A retry never advances two levels."""
import sqlite3
from contextlib import closing

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from gallery import identity

router = APIRouter()
DB = "myweb.db"


def initialize():
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS screw_levels(
            uid INTEGER PRIMARY KEY, level INTEGER NOT NULL CHECK(level>=1))""")


class Win(BaseModel):
    uid: int
    level: int = Field(strict=True, ge=1, le=2**53-1)


@router.get("/api/screws")
def progress(request: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    uid, _ = identity(request)
    if not uid:
        return {"uid": None, "level": 1}
    with closing(sqlite3.connect(DB)) as db:
        row = db.execute("SELECT level FROM screw_levels WHERE uid=?", (uid,)).fetchone()
    return {"uid": uid, "level": row[0] if row else 1}


@router.post("/api/screws")
def advance(request: Request, win: Win):
    uid, _ = identity(request)
    if not uid or win.uid != uid:
        raise HTTPException(401, "请登录原账号再保存")
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("INSERT OR IGNORE INTO screw_levels VALUES(?,1)", (uid,))
        db.execute("UPDATE screw_levels SET level=level+1 WHERE uid=? AND level=?", (uid,win.level))
        level, = db.execute("SELECT level FROM screw_levels WHERE uid=?", (uid,)).fetchone()
        if level <= win.level:
            raise HTTPException(409, "请重新读取账号进度")
    return {"uid": uid, "level": level}
