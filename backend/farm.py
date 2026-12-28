"""One transaction per farm action, including both sides of a raid."""
from bisect import bisect_right
from datetime import datetime, timedelta, timezone
import json
import secrets
import sqlite3
import time
from contextlib import closing

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from gallery import identity

router = APIRouter()
DAY = 86400
LIMIT = 5
LAND = [10, 30, 80, 180, 400, 850, 1800, 3800, 8000]
CST = timezone(timedelta(hours=8))
# Seed price, sale value, grow time in seconds, artwork
CROPS = {
    "萝卜": [5, 15, 60, "🥕"],
    "番茄": [12, 38, 600, "🍅"],
    "玉米": [25, 85, 3600, "🌽"],
    "南瓜": [40, 160, 21600, "🎃"],
}


SEASON = "opening-3"
NPC = -1  # Farm-only identity, never a login or a session.
NPC_NAME = "NPC老爷爷"


def open_season(db):
    # Keep both the wipe and the marker in a single, serialized transaction.
    db.execute("BEGIN IMMEDIATE")
    db.execute("CREATE TABLE IF NOT EXISTS farm_seasons(name TEXT PRIMARY KEY, opened INTEGER NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS farms(uid INTEGER PRIMARY KEY,state TEXT NOT NULL)")
    if db.execute("INSERT OR IGNORE INTO farm_seasons VALUES (?,?)", (SEASON, int(time.time()))).rowcount:
        db.execute("DELETE FROM farms")


def initialize_farm():
    with closing(sqlite3.connect("myweb.db")) as db, db:
        open_season(db)
        tend_grandpa(db, time.time())


@router.get("/api/farm/season")
def season():
    with closing(sqlite3.connect("myweb.db")) as db:
        opened = db.execute("SELECT opened FROM farm_seasons WHERE name=?", (SEASON,)).fetchone()
        return {"season": SEASON, "opened": opened[0] if opened else None}


class Move(BaseModel):
    action: str = "view"
    target: int = Field(0, ge=NPC, le=2**53)
    plot: int = Field(0, ge=0, le=len(LAND)-1)
    dog: int = Field(0, ge=0, le=4, strict=True)
    crop: str = ""
    previous: str = ""
    token: str = ""
    cheers: int = Field(0, ge=0, le=15)


def require(ok, message):
    if not ok:
        raise HTTPException(409, message)


def growth(age):
    return min(age, DAY) + .3 * min(max(age-DAY, 0), 2*DAY)


def lifespan(start):
    birth = datetime.fromtimestamp(start, CST)
    try:
        anniversary = birth.replace(year=birth.year+10)
    except ValueError:  # Feb 29
        anniversary = birth.replace(year=birth.year+10, day=28)
    return (anniversary-birth).total_seconds()


def upgrade(f):
    f.setdefault("dog", 0)
    f.setdefault("birth", f["fed"]-f["xp"])
    f["plots"].extend([None]*(len(LAND)-len(f["plots"])))
    return f


def pet(f, now):
    waiting = f.get("first_meal", False)
    age = 0 if waiting else max(0, now-f["fed"])
    xp = f["xp"] + growth(age)
    total = lifespan(f["birth"])
    # Ease players into the first levels, with an exact calendar anniversary cap.
    marks = [total*i*i/9801 for i in range(100)]
    level = bisect_right(marks, xp)
    remaining = marks[level]-xp if level < 100 else 0
    progress = 1-remaining/(marks[level]-marks[level-1]) if level < 100 else 1
    return dict(dog=f.get("dog", 0), level=level, progress=round(progress*100, 2), remaining=remaining,
                stage="幼年" if level < 5 else "青年" if level < 13 else "成年",
                waiting=waiting, speed=0 if waiting else 100 if age < DAY else 30 if age < 3*DAY else 0)


def save(db, uid, f):
    db.execute("INSERT OR REPLACE INTO farms VALUES (?,?)", (uid, json.dumps(f)))


def load(db, uid):
    row = db.execute("SELECT state FROM farms WHERE uid=?", (uid,)).fetchone()
    return upgrade(json.loads(row[0])) if row else None


def tend_grandpa(db, now):
    """Settle elapsed cycles in constant time, touching only the NPC farm."""
    f = load(db, NPC)
    if not f:
        f = dict(coins=100, birth=now, fed=now, xp=0, dog=1, plots=[])
        # Stagger the fields so some are harvestable even on the first visit.
        for i, crop in enumerate(("萝卜", "番茄", "玉米")*2 + ("萝卜", "番茄", "南瓜")):
            seconds = CROPS[crop][2]
            ready = now + (0, seconds*.5, seconds)[i//3]
            f["plots"].append(dict(crop=crop, ready=ready, attempts=[],
                                   id=secrets.token_hex(8), hold=(i+2)*300))
        save(db, NPC, f)
        return
    meals = max(0, int((now-f["fed"])//DAY))
    f["xp"] += meals*DAY
    f["fed"] += meals*DAY
    f["coins"] -= meals*10
    changed = bool(meals)
    for p in f["plots"]:
        price, value, seconds, _ = CROPS[p["crop"]]
        harvest = p["ready"]+p["hold"]
        if now < harvest:
            continue
        cycle = seconds+p["hold"]
        rounds = 1+int((now-harvest)//cycle)
        f["coins"] += rounds*(value-price)-p.pop("taken", 0)
        p.update(ready=p["ready"]+rounds*cycle, attempts=[], id=secrets.token_hex(8))
        changed = True
    if changed:
        save(db, NPC, f)


def ripe(p, now):
    return p and 0 < p.get("ready", 0) <= now


def eligible(p, uid, now):
    return bool(ripe(p, now) and ("hold" not in p or now+30 < p["ready"]+p["hold"])
                and not p.get("taken") and uid not in p["attempts"])


def spend(f, price):
    require(f["coins"] >= price, "金币不足，先卖些菜吧")
    f["coins"] -= price


def raid(db, uid, f, move, now):
    battle = f.get("battle")
    resolving = move.action == "finish"
    if resolving:
        require(battle and move.token == battle["token"], "对决已结束")
        require(now >= battle["end"], "对决尚未结束")
        target, index = battle["target"], battle["plot"]
        f["battle"] = None
    else:
        require(f["used"] < LIMIT and move.target != uid, "今日次数已用完或目标无效")
        target, index = move.target, move.plot
    other = load(db, target)
    require(other, "农场不存在")
    p = other["plots"][index]
    if resolving:
        if not p or p.get("id") != battle["id"] or p.get("taken"):
            return "这茬菜已经被收走了"
        if now > battle["end"] + 20 or secrets.randbelow(100) >= battle["odds"] + move.cheers:
            return "守卫成功拦住了你，这茬菜不能再偷啦"
    else:
        require(eligible(p, uid, now), "这块地暂时不能偷菜")
        f["used"] += 1
        p["attempts"].append(uid)
        if secrets.randbelow(100) < 65:
            rival = pet(other, now)
            diff = pet(f, now)["level"] - rival["level"]
            f["battle"] = dict(target=target, plot=index, id=p["id"], rival=rival,
                               token=secrets.token_hex(12), end=now+6,
                               odds=max(15, min(80, 50+diff*5)))
            save(db, target, other)
            return "被发现了！"
    p["taken"] = CROPS[p["crop"]][1] // 4
    f["coins"] += p["taken"]
    save(db, target, other)
    return ("对决获胜！" if resolving else "悄悄得手！") + f'卖出{p["crop"]} +{p["taken"]} 金币'


def play(db, uid, move, now):
    db.execute("BEGIN IMMEDIATE")
    db.execute("CREATE TABLE IF NOT EXISTS farms(uid INTEGER PRIMARY KEY,state TEXT NOT NULL)")
    require(db.execute("SELECT 1 FROM users WHERE id=?", (uid,)).fetchone(), "账号不存在")
    tend_grandpa(db, now)
    f = load(db, uid)
    a = move.action
    day = int((now+28800)//DAY)
    if not f:
        if a == "view":
            return {"me": None, "now": now}
        require(a == "adopt", "请先领取灵宠")
        f = dict(dog=move.dog, first_meal=True, coins=100, birth=now, fed=now, xp=0, plots=[None]*len(LAND), day=day, used=0, battle=None)
    else:
        require(a != "adopt", "已领取过灵宠")
    if f["day"] != day:
        f.update(day=day, used=0)
    if f["battle"] and now > f["battle"]["end"]+20:
        f["battle"] = None
    require(not f["battle"] or a in ("view", "finish"), "请先完成对决")
    p = f["plots"][move.plot]
    msg = ""
    if a == "switch":
        old = pet(f, now)
        require(move.dog != f["dog"], "已经是这只小狗了")
        # Preserve fractional progress and the hunger clock, even at the cap.
        total = lifespan(f["birth"])
        idx = max(0, old["level"]-6)
        fraction = old["progress"]/100 if old["level"] < 100 else 0
        start = total*idx*idx/9801
        end = total*(idx+1)*(idx+1)/9801
        target = start + min(.9999, fraction)*(end-start)
        if not old["waiting"]:
            f["xp"] = target-growth(now-f["fed"])+.000001
        f["dog"] = move.dog
        msg = f'灵宠已更换，当前等级为 {idx+1} 级'
    elif a in ("open", "open_sow"):
        require(p is None, "已经开垦")
        require(move.plot == f["plots"].index(None), "请从相邻的下一块地开始开垦")
        cost = LAND[len(LAND)-f["plots"].count(None)]
        require(f["coins"] >= cost + min(c[0] for c in CROPS.values()) or any(f["plots"]),
                "请留足购买种子的金币")
        spend(f, cost)
        p = f["plots"][move.plot] = {}
    if a in ("sow", "open_sow", "replace", "plant"):
        require(move.crop in CROPS, "请选择有效种子")
        if a == "replace":
            require(p and p["id"] == move.previous, "原作物已变化，请刷新后再试")
        else:
            require(p == {}, "请确认当前地块为空地")
        price = CROPS[move.crop][0]
        spend(f, price)
        f["plots"][move.plot] = dict(crop=move.crop, id=secrets.token_hex(8),
                                     attempts=[])
    elif a == "water":
        require(p and "ready" not in p, "无需浇水")
        p["ready"] = now+CROPS[p["crop"]][2]
    elif a == "sell":
        require(ripe(p, now), "还没成熟")
        value = CROPS[p["crop"]][1]-p.get("taken", 0)
        f["coins"] += value
        f["plots"][move.plot] = {}
        msg = f"收获成功 +{value} 金币"
    elif a == "feed":
        first = f.get("first_meal", False)
        require(first or now-f["fed"] >= 3600, "刚吃饱，稍后再喂")
        require(f["coins"] >= 25 or any(f["plots"]), "请留足开垦和种菜的金币")
        spend(f, 10)
        if first:
            f["first_meal"] = False
            f["birth"] = now
        else:
            f["xp"] += growth(now-f["fed"])
        f["fed"] = now
        msg = "汪！吃饱啦"
    elif a in ("steal", "finish"):
        msg = raid(db, uid, f, move, now)
    else:
        require(a in ("view", "adopt", "switch", "open"), "未知操作")
    save(db, uid, f)
    neighbors = []
    visit = None
    for key, name, raw in db.execute(
        "SELECT uid, ?, state FROM farms WHERE uid=? UNION ALL "
        "SELECT uid,username,state FROM farms JOIN users ON users.id=uid WHERE uid!=?",
        (NPC_NAME, NPC, uid)
    ):
        other = upgrade(json.loads(raw))
        item = dict(id=key, name=name, npc=key == NPC, pet=pet(other, now),
                    available=any(eligible(q, uid, now) for q in other["plots"]))
        neighbors.append(item)
        if key == move.target:
            visit = dict(**item, plots=[dict(crop=q["crop"], ready=q.get("ready"),
                         can=eligible(q, uid, now)) if q else q for q in other["plots"]])
    return dict(now=now, me=dict(**f, pet=pet(f, now)), neighbors=neighbors,
                visit=visit, message=msg, crops=CROPS, prices=LAND, limit=LIMIT)


@router.post("/api/farm")
def farm(request: Request, move: Move):
    uid, _ = identity(request)
    if not uid:
        raise HTTPException(401, "请先登录")
    with closing(sqlite3.connect("myweb.db")) as db, db:
        return play(db, uid, move, time.time())
