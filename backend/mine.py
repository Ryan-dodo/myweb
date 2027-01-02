"""Personal mines. All timestamps are server Unix seconds."""
from contextlib import closing
import json
import sqlite3
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from gallery import identity

router = APIRouter()


class Action(BaseModel):
    action: Literal["view", "merge", "expand", "learn"] = "view"
    source: int = Field(0, ge=0, lt=32)
    target: int = Field(0, ge=0, lt=32)
    revision: int = -1


def rate(slots):
    return sum((1 << level)-1 for level in slots)


def advance(state, now):
    # Jump between hires, then settle even years of full capacity in one step.
    slots = state["slots"]
    while state["hire"] and state["hire"] <= now:
        hire = state["hire"]
        # A cat arriving exactly on the hour participates in that payout.
        pay(state, hire-1)
        slots[slots.index(0)] = 1
        state["hire"] = hire+60 if 0 in slots else None
    pay(state, now)


def pay(state, until):
    hours = until//3600 - state["paid"]
    if hours > 0:
        state["coins"] += hours*rate(state["slots"])
        state["paid"] += hours


def rankings(db, midnight):
    # Freeze before the first action of the day, projecting offline saves to 00:00.
    row = db.execute("SELECT data FROM mine_board WHERE stamp=?", (midnight,)).fetchone()
    if row:
        return json.loads(row[0])
    players = []
    for name, raw in db.execute("SELECT username,state FROM mines JOIN users ON users.id=mines.uid ORDER BY uid"):
        state = json.loads(raw)
        advance(state, midnight)
        players.append(dict(name=name, coins=state["coins"], level=max(state["slots"])))
    board = {key: sorted(players, key=lambda p: -p[key])[:20] for key in ("coins","level")}
    db.execute("DELETE FROM mine_board")
    db.execute("INSERT INTO mine_board VALUES (?,?)", (midnight,json.dumps(board)))
    return board


def price(slots):
    return 10*(len(slots)-7)**2 if len(slots)<32 else None


def play(db, uid, move, now=None):
    db.execute("BEGIN IMMEDIATE")
    now = int(time.time()) if now is None else now
    db.execute("CREATE TABLE IF NOT EXISTS mines(uid INTEGER PRIMARY KEY,state TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS mine_board(stamp INTEGER PRIMARY KEY,data TEXT NOT NULL)")
    midnight = (now+28800)//86400*86400-28800
    board = rankings(db, midnight)
    row = db.execute("SELECT state FROM mines WHERE uid=?", (uid,)).fetchone()
    state = json.loads(row[0]) if row else dict(
        slots=[1,1]+[0]*6, coins=0, paid=now//3600, hire=now+60, learned=False, revision=0)
    advance(state, now)
    slots = state["slots"]
    if move.action != "view":
        if move.revision != state["revision"]:
            raise HTTPException(409,"矿场已变化，请重新选择")
        if move.action == "expand":
            cost = price(slots)
            if not cost or state["coins"] < cost:
                raise HTTPException(400,"无法扩建，请检查金币与槽位")
            state["coins"] -= cost
            slots.append(0)
        elif move.action == "merge":
            a,b = move.source,move.target
            if a == b or max(a,b)>=len(slots) or not slots[a] or slots[a]!=slots[b]:
                raise HTTPException(400,"请选择两只同等级的小猫")
            slots[a] = 0
            slots[b] += 1
            state["learned"] = True
        else:
            state["learned"] = True
        if not state["hire"] and 0 in slots:
            state["hire"] = now+60
        state["revision"] += 1
    db.execute("INSERT OR REPLACE INTO mines VALUES (?,?)", (uid,json.dumps(state)))
    return dict(**state, now=now, board=board, midnight=midnight, rate=rate(slots), cost=price(slots))


@router.post("/api/mine")
def mine(request: Request, move: Action):
    uid,_ = identity(request)
    if not uid:
        raise HTTPException(401,"请先登录")
    with closing(sqlite3.connect("myweb.db")) as db, db:
        return play(db, uid, move)
