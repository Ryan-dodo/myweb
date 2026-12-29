"""A shared snapshot plus ordered, retry-safe incremental strokes."""
import asyncio
import hashlib
import logging

import board_image
from contextlib import closing
from threading import Lock
from typing import Annotated, Literal
import sqlite3
import time
import zlib

from fastapi import APIRouter, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from gallery import identity

DB = "board.db"
UNDO_SECONDS = 60
WEEK = 7*86400
BLANK = zlib.compress(board_image.canvas(None))
router = APIRouter()
Coord = Annotated[int, Field(strict=True, ge=0, le=1024)]
minute_counts = {}
mutex = Lock()


class Stroke(BaseModel):
    # Private random capability per pointer gesture, never broadcast to readers.
    gesture: str | None = Field(None, pattern=r"^[0-9a-f]{32}$", exclude=True)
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
        db.execute("""CREATE TABLE IF NOT EXISTS gestures(
            token TEXT PRIMARY KEY, digest TEXT, owner INTEGER)""")
        db.execute("CREATE INDEX IF NOT EXISTS receipt_expiry ON receipts(expires)")


        db.execute("""CREATE TABLE IF NOT EXISTS board_undo(
            slot INTEGER PRIMARY KEY CHECK(slot=1), seq INTEGER, owner INTEGER,
            expires INTEGER, pixels BLOB NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS board_events(
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, who TEXT, action TEXT, amount INTEGER)""")


def display_name(uid, accounts="myweb.db"):
    if uid:
        with closing(sqlite3.connect(accounts)) as db:
            row = db.execute("SELECT username FROM users WHERE id=?", (uid,)).fetchone()
            if row:
                return row[0]
    return "访客"


def log_event(db, who, action):
    now = int(time.time())
    if action in ("画画", "擦除"):
        merged = db.execute("""UPDATE board_events SET ts=?, amount=amount+1
            WHERE id=(SELECT max(id) FROM board_events) AND who=? AND action=? AND ts>?""",
            (now, who, action, now-60))
        if merged.rowcount:
            return
    db.execute("INSERT INTO board_events(ts,who,action,amount) VALUES(?,?,?,1)", (now,who,action))
    db.execute("DELETE FROM board_events WHERE id <= (SELECT max(id)-100 FROM board_events)")


def enter(who):
    with closing(sqlite3.connect(DB)) as db, db:
        log_event(db,who,"进入画板")


def compact(keep=0):

    with closing(sqlite3.connect(DB)) as db:
        with db:
            now = int(time.time())
            db.execute("DELETE FROM board_events WHERE ts<=?", (now-WEEK,))
            db.execute("DELETE FROM board_undo WHERE expires<=?", (now,))
            if db.execute("SELECT 1 FROM board_undo").fetchone():
                return False
            db.execute("DELETE FROM receipts WHERE expires<=?", (int(time.time()),))
        # Release the read lock before rasterizing so users can keep drawing.
        with db:
            db.execute("BEGIN")
            if db.execute("SELECT 1 FROM board_undo").fetchone():
                return False
            previous = db.execute("SELECT seq,pixels FROM snapshot").fetchone()
            rows = db.execute("SELECT id,data FROM strokes ORDER BY id LIMIT 1024").fetchall()
        if keep:
            cutoff = db.execute("SELECT id FROM strokes ORDER BY id DESC LIMIT 1 OFFSET ?", (keep,)).fetchone()
            rows = [r for r in rows if cutoff and r[0] <= cutoff[0]]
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
            db.execute("DELETE FROM gestures WHERE token IN (SELECT token FROM strokes WHERE id<=?)", (end,))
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
            while await asyncio.to_thread(compact, 64):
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
        inserted = db.execute("""INSERT OR IGNORE INTO strokes(id,token,data)
            SELECT coalesce((SELECT max(id) FROM strokes),(SELECT seq FROM snapshot),0)+1,?,?""",
                   (stroke.key, payload))
        seq, stored = db.execute("SELECT id,data FROM strokes WHERE token=?", (stroke.key,)).fetchone()
        if stored != payload:
            raise HTTPException(409, "重复笔画编号")
        if inserted.rowcount:
            if stroke.gesture:
                db.execute("INSERT INTO gestures VALUES(?,?,?)",
                           (stroke.key, hashlib.sha256(stroke.gesture.encode()).hexdigest(), uid))
            log_event(db,display_name(uid),"擦除" if stroke.color.lower()=="#ffffff" else "画画")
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


class Rewind(BaseModel):
    gesture: str = Field(pattern=r"^[0-9a-f]{32}$")
    first: str = Field(pattern=r"^[0-9a-f]{32}$")


@router.post("/api/board/rewind")
def rewind(request: Request, edit: Rewind):
    uid, _ = identity(request)
    digest = hashlib.sha256(edit.gesture.encode()).hexdigest()
    # Bound the replay work on busy boards. Do not compact for invalid requests.
    with closing(sqlite3.connect(DB)) as db:
        if not db.execute("SELECT 1 FROM gestures WHERE token=? AND digest=? AND owner IS ?",
                          (edit.first,digest,uid)).fetchone():
            raise HTTPException(409,"笔画已归档或已撤销")
        busy = db.execute("SELECT 1 FROM strokes LIMIT 1 OFFSET 64").fetchone()
    if busy:
        while compact(64):
            pass
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        last = db.execute("SELECT max(id) FROM strokes").fetchone()[0] or 0
        rows = db.execute("""SELECT id,token FROM strokes JOIN gestures USING(token)
            WHERE digest=? AND owner IS ? ORDER BY id""", (digest,uid)).fetchall()
        if not rows or rows[0][1] != edit.first or rows[0][0] <= last-64:
            raise HTTPException(409,"笔画已归档或已撤销")
        db.executemany("INSERT INTO receipts VALUES(?,?,?)",
                       [(token,last+1,int(time.time())+86400) for _,token in rows])
        db.executemany("DELETE FROM strokes WHERE id=?", [(i,) for i,_ in rows])
        db.executemany("DELETE FROM gestures WHERE token=?", [(k,) for _,k in rows])
        # Invalidate incremental cursors and replay surviving strokes in order.
        base = db.execute("SELECT coalesce(max(seq),0) FROM snapshot").fetchone()[0]
        db.execute("UPDATE strokes SET id=id+?", (last+1-base,))
        db.execute("INSERT OR IGNORE INTO snapshot VALUES(1,?,?)",(last+1,BLANK))
        db.execute("UPDATE snapshot SET seq=?", (last+1,))
        log_event(db,display_name(uid),"撤销笔画")
    return {"success":True}


class BoardAction(BaseModel):
    action: Literal["clear", "undo"]
    seq: int = Field(ge=0, le=2**53)


@router.get("/api/board/events")
def events(request: Request, response: Response):
    uid, admin = identity(request)
    response.headers["Cache-Control"] = "private, no-store"
    now = int(time.time())
    with closing(sqlite3.connect(DB)) as db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN")
        undo = db.execute("SELECT seq,owner,expires FROM board_undo WHERE expires>?", (now,)).fetchone()
        rows = db.execute("""SELECT id,ts,who,action,amount FROM board_events
            WHERE ts>? ORDER BY id DESC LIMIT 100""", (now-WEEK,)).fetchall()
        return dict(loggedIn=bool(uid), items=[dict(r) for r in rows],
                    remaining=undo["expires"]-now if undo else 0,
                    undo=undo["seq"] if undo and (admin or uid==undo["owner"]) else None)


@router.post("/api/board/manage")
def manage(request: Request, edit: BoardAction):
    uid, admin = identity(request)
    if not uid:
        raise HTTPException(401, "请先登录")
    who = display_name(uid)
    if edit.action == "clear":
        # Rasterize outside the writer transaction, then check the exact view.
        while compact():
            pass
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        now = int(time.time())
        undo = db.execute("SELECT seq,owner,expires FROM board_undo WHERE expires>?", (now,)).fetchone()
        base = db.execute("SELECT coalesce(max(seq),0) FROM snapshot").fetchone()[0]
        last = db.execute("SELECT max(id) FROM strokes").fetchone()[0] or base
        if edit.action == "clear":
            if undo:
                raise HTTPException(409, "上一次清空仍可撤回，请稍后再试")
            if last != edit.seq or last != base:
                raise HTTPException(409, "画板刚有更新，请同步后重新确认")
            if not base or db.execute("SELECT pixels FROM snapshot").fetchone()[0] == BLANK:
                raise HTTPException(409, "画板已经是空白了")
            db.execute("""INSERT OR REPLACE INTO board_undo
                SELECT 1,?,?,?,pixels FROM snapshot""", (base+1,uid,now+UNDO_SECONDS))
            db.execute("UPDATE snapshot SET seq=?,pixels=?", (base+1,BLANK))
            log_event(db,who,"清空画板")
        else:
            if not undo or undo[0] != edit.seq:
                raise HTTPException(409, "撤回已过期或已完成")
            if not admin and uid != undo[1]:
                raise HTTPException(403, "仅清空者或管理员可撤回")
            # Rebase newer strokes above the restored canvas. All new IDs exceed
            # every client's old cursor, preserving order without copying pixels.
            db.execute("UPDATE strokes SET id=id+?", (last+1-base,))
            db.execute("UPDATE snapshot SET seq=?,pixels=(SELECT pixels FROM board_undo)", (last+1,))
            db.execute("DELETE FROM board_undo")
            log_event(db,who,"撤回清空")
    return {"success": True}
