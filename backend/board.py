"""Append-only shared drawing. SQLite IDs define paint and erasure order."""
from contextlib import closing
from threading import Lock
from typing import Annotated
import sqlite3
import time
import zlib

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from gallery import identity

DB = "board.db"
router = APIRouter()
Coord = Annotated[int, Field(strict=True, ge=0, le=1024)]
minute_counts = {}
mutex = Lock()


class Stroke(BaseModel):
    key: str = Field(pattern=r"^[0-9a-f]{32}$")
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    width: int = Field(ge=2, le=64)
    points: list[tuple[Coord, Coord]] = Field(min_length=1, max_length=256)


def initialize():
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS strokes(
            id INTEGER PRIMARY KEY, token TEXT UNIQUE, data BLOB NOT NULL)""")


@router.post("/api/board")
def draw(request: Request, stroke: Stroke):
    uid, _ = identity(request)
    source = uid or (request.client.host if request.client else "guest")
    with mutex:
        minute = int(time.time()) // 60
        if minute not in minute_counts:
            minute_counts.clear()
            minute_counts[minute] = {}
        counts = minute_counts[minute]
        if counts.get(source, 0) >= 300:
            raise HTTPException(429, "请稍后再画")
        counts[source] = counts.get(source, 0)+1
    payload = zlib.compress(stroke.model_dump_json().encode())
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("INSERT OR IGNORE INTO strokes(token,data) VALUES(?,?)", (stroke.key, payload))
        seq, stored = db.execute("SELECT id,data FROM strokes WHERE token=?", (stroke.key,)).fetchone()
        if stored != payload:
            raise HTTPException(409, "重复笔画编号")
        return {"id": seq}


@router.get("/api/board")
def read(after: int = Query(0, ge=0, le=2**53)):
    with closing(sqlite3.connect(DB)) as db:
        rows = db.execute("SELECT id,data FROM strokes WHERE id>? ORDER BY id LIMIT 128", (after,)).fetchall()
    body = b"[" + b",".join(b"["+str(seq).encode()+b","+zlib.decompress(data)+b"]"
                            for seq, data in rows) + b"]"
    return Response(body, media_type="application/json", headers={"Cache-Control":"no-store"})
