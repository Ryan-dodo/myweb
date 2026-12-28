"""A shared snapshot plus ordered, retry-safe incremental strokes."""
import asyncio
import logging
import board_image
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
        db.execute("""CREATE TABLE IF NOT EXISTS snapshot(
            slot INTEGER PRIMARY KEY CHECK(slot=1), seq INTEGER, pixels BLOB)""")
        db.execute("""CREATE TABLE IF NOT EXISTS receipts(
            token TEXT PRIMARY KEY, seq INTEGER, expires INTEGER)""")
        db.execute("CREATE INDEX IF NOT EXISTS receipt_expiry ON receipts(expires)")


def compact():
    with closing(sqlite3.connect(DB)) as db:
        with db:
            db.execute("DELETE FROM receipts WHERE expires<=?", (int(time.time()),))
        # Release the read lock before rasterizing so users can keep drawing.
        with db:
            db.execute("BEGIN")
            previous = db.execute("SELECT seq,pixels FROM snapshot").fetchone()
            rows = db.execute("SELECT id,data FROM strokes ORDER BY id LIMIT 1024").fetchall()
        if not rows:
            return False
        old, pixels = previous or (0, None)
        raw = board_image.canvas(pixels)
        for _, data in rows:
            board_image.paint(raw, Stroke.model_validate_json(zlib.decompress(data)))
        packed = zlib.compress(raw)
        if zlib.decompress(packed) != raw:
            raise ValueError("Snapshot verification failed")
        end = rows[-1][0]
        with db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT coalesce(max(seq),0) FROM snapshot").fetchone()[0] != old:
                return False
            db.execute("INSERT OR REPLACE INTO snapshot VALUES(1,?,?)", (end,packed))
            db.execute("""INSERT INTO receipts SELECT token,id,? FROM strokes WHERE id<=?""",
                       (int(time.time())+86400,end))
            db.execute("DELETE FROM strokes WHERE id<=?", (end,))
        return len(rows) == 1024


def reclaim():
    # SQLite normally reuses deleted pages. Avoid rewriting a busy database
    # unless at least 4 MiB and a quarter of the file can be returned to disk.
    with closing(sqlite3.connect(DB)) as db:
        free = db.execute("PRAGMA freelist_count").fetchone()[0]
        size = db.execute("PRAGMA page_size").fetchone()[0]
        pages = db.execute("PRAGMA page_count").fetchone()[0]
        if free*size >= 4*1024*1024 and free*4 >= pages:
            db.execute("VACUUM")


async def maintain():
    next_check = 0
    while True:
        await asyncio.sleep(600)
        try:
            while await asyncio.to_thread(compact):
                await asyncio.sleep(1)
            if time.monotonic() >= next_check:
                next_check = time.monotonic()+86400
                await asyncio.to_thread(reclaim)
        except Exception:
            logging.exception("Board snapshot failed, retaining unmerged strokes")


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
        db.execute("BEGIN IMMEDIATE")
        receipt = db.execute("SELECT seq FROM receipts WHERE token=?", (stroke.key,)).fetchone()
        if receipt:
            return {"id":receipt[0]}
        # Older databases lack AUTOINCREMENT. Never reuse a compacted ID.
        db.execute("""INSERT OR IGNORE INTO strokes(id,token,data)
            SELECT coalesce((SELECT max(id) FROM strokes),(SELECT seq FROM snapshot),0)+1,?,?""",
                   (stroke.key, payload))
        seq, stored = db.execute("SELECT id,data FROM strokes WHERE token=?", (stroke.key,)).fetchone()
        if stored != payload:
            raise HTTPException(409, "重复笔画编号")
        return {"id": seq}


@router.get("/api/board")
def read(after: int = Query(0, ge=0, le=2**53)):
    with closing(sqlite3.connect(DB)) as db:
        db.execute("BEGIN")
        image = db.execute("SELECT seq,pixels FROM snapshot WHERE seq>?", (after,)).fetchone()
        if image:
            return Response(board_image.png(image[1]), media_type="image/png",
                            headers={"Cache-Control":"no-store","X-Board-Sequence":str(image[0])})
        rows = db.execute("SELECT id,data FROM strokes WHERE id>? ORDER BY id LIMIT 128", (after,)).fetchall()
    body = b"[" + b",".join(b"["+str(seq).encode()+b","+zlib.decompress(data)+b"]"
                            for seq, data in rows) + b"]"
    return Response(body, media_type="application/json", headers={"Cache-Control":"no-store"})
