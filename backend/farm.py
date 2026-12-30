"""One transaction per farm action, including both sides of a raid."""
from bisect import bisect_right
from datetime import datetime, timedelta, timezone
import json
from math import ceil
import secrets
import sqlite3
import time
from contextlib import closing

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from gallery import identity

router = APIRouter()
DAY = 86400
PLAYDATE_SECONDS = 3 * 3600
CHECKIN = 20
LIMIT = 10
STAKE = 5
LAND = [10, 30, 80, 180, 400, 850, 1800, 3800, 8000]
SOILS = [
    dict(name="普通土地", factor=1, cost=0, step=0),
    dict(name="黑土地", factor=2, cost=1000, step=250),
    dict(name="银土地", factor=4, cost=4000, step=1000),
    dict(name="金土地", factor=8, cost=16000, step=4000),
]
CST = timezone(timedelta(hours=8))
# Seed price, unit sale value, grow time in seconds, artwork
CROPS = {
    "萝卜": [5, 2, 3*3600, "🥕"],
    "番茄": [7, 2.5, 4*3600, "🍅"],
    "玉米": [9, 3, 5*3600, "🌽"],
    "南瓜": [11, 3.5, 6*3600, "🎃"],
}


SEASON = "opening-4"
NPC = -1  # Farm-only identity, never a login or a session.
NPC_NAME = "NPC老爷爷"


def open_season(db):
    # Keep both the wipe and the marker in a single, serialized transaction.
    db.execute("BEGIN IMMEDIATE")
    db.execute("CREATE TABLE IF NOT EXISTS farm_seasons(name TEXT PRIMARY KEY, opened INTEGER NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS farms(uid INTEGER PRIMARY KEY,state TEXT NOT NULL)")
    if db.execute("INSERT OR IGNORE INTO farm_seasons VALUES (?,?)", (SEASON, int(time.time()))).rowcount:
        # Return NPC stakes held by challenges that disappear with player saves.
        held = db.execute("""
            SELECT sum(json_extract(state, '$.battle.stake')) FROM farms
            WHERE uid > 0 AND json_extract(state, '$.battle.target') = ?
        """, (NPC,)).fetchone()[0]
        if held:
            db.execute("""
                UPDATE farms SET state=json_set(state, '$.coins',
                    json_extract(state, '$.coins') + ?) WHERE uid=?
            """, (held, NPC))
        db.execute("DELETE FROM farms WHERE uid > 0")


def shorten_existing_crops(db, now):
    # Old player plots keep their original economics until harvested.
    previous = {"萝卜": (5,2,6), "番茄": (12,4,14), "玉米": (25,7,26), "南瓜": (40,11,48)}
    rows = db.execute("SELECT uid,state FROM farms WHERE uid>0").fetchall()
    for uid, raw in rows:
        farm = json.loads(raw)
        changed = False
        for p in farm["plots"]:
            if not p or "unit" in p:
                continue
            cost, unit, hours = previous[p["crop"]]
            p.update(cost=cost, unit=unit)
            if p.get("ready",0)>now:
                p["ready"] = now+(p["ready"]-now)*CROPS[p["crop"]][2]/(hours*3600)
            changed = True
        if changed:
            save(db, uid, farm)


def initialize_farm():
    with closing(sqlite3.connect("myweb.db")) as db, db:
        open_season(db)
        shorten_existing_crops(db, time.time())
        tend_grandpa(db, time.time())


@router.get("/api/farm/season")
def season():
    with closing(sqlite3.connect("myweb.db")) as db:
        opened = db.execute("SELECT opened FROM farm_seasons WHERE name=?", (SEASON,)).fetchone()
        return {"season": SEASON, "opened": opened[0] if opened else None}


class Move(BaseModel):
    action: str = "view"
    entering: bool = False
    nickname: str = Field("", max_length=40)
    target: int = Field(0, ge=NPC, le=2**53)
    plot: int = Field(0, ge=0, le=len(LAND)-1)
    dog: int = Field(0, ge=0, le=4, strict=True)
    crop: str = ""
    seen: int = Field(0, ge=0)
    quote: int | None = Field(None, ge=0, strict=True)
    soil: int | None = Field(None, ge=0, lt=len(SOILS), strict=True)
    previous: str = ""
    token: str = ""
    positions: list[int] = Field(default_factory=list, max_length=11)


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
    f.setdefault("soils", [0]*len(LAND))
    f.setdefault("dog", 0)
    f.setdefault("birth", f["fed"]-f["xp"])
    f["plots"].extend([None]*(len(LAND)-len(f["plots"])))
    return f


def decay_bond(f, now):
    # Anchor deductions to the last meal, even across long offline periods.
    days = int((now-f["fed"])//DAY)
    if days >= 3:
        last = max(f["fed"]+2*DAY, f.get("bond_checked", 0))
        missed = int((now-last)//DAY)
        if missed > 0:
            f["bond"] = max(0, f.get("bond", 0)-3*missed)
            f["bond_checked"] = last+missed*DAY


def soil_offer(f):
    level = min(f["soils"])
    if None in f["plots"] or level == len(SOILS)-1:
        return None
    tier = SOILS[level+1]
    done = sum(s > level for s in f["soils"])
    return dict(level=level, done=done, cost=tier["cost"]+done*tier["step"])


def daily_boards(db, day, now):
    db.execute("CREATE TABLE IF NOT EXISTS farm_boards(slot INTEGER PRIMARY KEY, season TEXT, day INTEGER, data TEXT)")
    row = db.execute("SELECT data FROM farm_boards WHERE slot=1 AND season=? AND day=?", (SEASON, day)).fetchone()
    if row:
        return json.loads(row[0])
    players = []
    for name, raw in db.execute("SELECT username,state FROM farms JOIN users ON users.id=uid WHERE uid!=? ORDER BY uid", (NPC,)):
        farm = upgrade(json.loads(raw))
        decay_bond(farm, now)
        dog = pet(farm, now)
        players.append(dict(name=name, coins=farm["coins"], level=dog["level"], bond=dog["bond"]))
    boards = dict(date=datetime.fromtimestamp(now, CST).date().isoformat())
    for key in ("coins", "level", "bond"):
        top = sorted(players, key=lambda player: -player[key])[:20]
        boards[key] = [dict(name=p["name"], value=p[key]) for p in top]
    db.execute("INSERT OR REPLACE INTO farm_boards VALUES(1,?,?,?)", (SEASON, day, json.dumps(boards)))
    return boards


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
    return dict(nickname=f.get("nickname",""), trait=f.get("trait",""), bond=f.get("bond",0),
                guarded=f.get("guard_until",0)>now, dog=f.get("dog", 0), level=level, progress=round(progress*100, 2), remaining=remaining,
                stage="幼年" if level < 5 else "青年" if level < 13 else "成年",
                waiting=waiting, speed=0 if waiting else 100 if age < DAY else 30 if age < 3*DAY else 0)


def save(db, uid, f):
    db.execute("INSERT OR REPLACE INTO farms VALUES (?,?)", (uid, json.dumps(f)))


def load(db, uid):
    row = db.execute("SELECT state FROM farms WHERE uid=?", (uid,)).fetchone()
    return upgrade(json.loads(row[0])) if row else None


# One plot ripens every 20 minutes. A single weeding can advance ripening
# by at most 20% of 116 minutes, keeping the mature window under five slots.
NPC_STEP = 20*60
NPC_HOLD = 64*60
NPC_CYCLE = len(LAND)*NPC_STEP


def tend_grandpa(db, now):
    """Keep one staggered rotation regardless of offline time or crop type."""
    f = load(db, NPC)
    if not f:
        crops = ("萝卜", "番茄", "玉米")*2 + ("萝卜", "番茄", "南瓜")
        f = dict(coins=100, birth=now, fed=now, xp=0, dog=1,
                 plots=[dict(crop=crop) for crop in crops])
    changed = False
    if not f.get("rotation"):
        # Keep existing mature crop IDs first so pending raids can finish.
        order = sorted(f["plots"], key=lambda p: not ripe(p, now))
        for i, p in enumerate(order):
            if "units" not in p or not ripe(p, now):
                p.update(units=secrets.choice(range(12, 21)), id=secrets.token_hex(8))
            p.pop("weeded", None)
            p.pop("taken", None)
            p.update(ready=now+(i-2)*NPC_STEP, hold=NPC_HOLD)
        f["rotation"] = True
        changed = True
    for p in f["plots"]:
        price, value, _, _ = CROPS[p["crop"]]
        harvest = p["ready"]+p["hold"]
        if now >= harvest:
            rounds = 1+int((now-harvest)//NPC_CYCLE)
            f["coins"] += (stock(p)[0]+16*(rounds-1))*value-rounds*price
            p.pop("weeded", None)
            p.update(ready=harvest+rounds*NPC_CYCLE-NPC_HOLD, hold=NPC_HOLD)
        elif ripe(p, now) and not stock(p)[1]:
            # Replace depleted produce without moving the next rotation.
            f["coins"] += stock(p)[0]*value-price
        else:
            continue
        p.update(units=secrets.choice(range(12, 21)), id=secrets.token_hex(8))
        changed = True
    meals = min(max(0, f["coins"]//10), max(0, int((now-f["fed"])//DAY)))
    f["xp"] += meals*DAY
    f["fed"] += meals*DAY
    f["coins"] -= meals*10

    if changed or meals:
        save(db, NPC, f)


def water(p, now):
    p.update(ready=now+CROPS[p["crop"]][2], units=secrets.choice(range(12, 21))*p.get("factor", 1))


def can_weed(p, now):
    return (p and p.get("ready", 0)>now and not p.get("weeded")
            and CROPS[p["crop"]][2]>3*3600)


def stock(p):
    cost, unit, *_ = CROPS[p["crop"]]
    unit = p.get("unit", unit)
    reserve = ceil(p.get("cost", cost)/unit)
    if "units" in p:
        left = p["units"]
    else:
        # Old fields tracked stolen coins. Keep at least their unsold value.
        old = {"萝卜":10, "番茄":38, "玉米":85, "南瓜":160}[p["crop"]]
        left = max(12 + int(p["id"], 16)%9, ceil((old-p.get("taken", 0))/unit))
        if p.get("taken"):
            return left, 0
    return left, max(0, left-reserve)


def ripe(p, now):
    return p and "ready" in p and p["ready"] <= now


def eligible(p, now, tried, index):
    return bool(ripe(p, now) and ("hold" not in p or now+30 < p["ready"]+p["hold"])
                and stock(p)[1] and index not in tried)


def spend(f, price):
    require(f["coins"] >= price, "金币不足，先卖些菜吧")
    f["coins"] -= price


def record(f, now, text):
    number = f.get("serial", 0)+1
    f["serial"] = number
    f["events"] = [dict(id=number, time=now, text=text), *f.get("events", [])[:49]]


def visitor(db, uid):
    return db.execute("SELECT username FROM users WHERE id=?", (uid,)).fetchone()[0]


# Traits change bonding rewards, never the owner's existing level or combat odds.
TRAITS = {"粘人":"抚摸", "贪吃":"喂食", "活泼":"串门", "热心":"互助", "爱干净":"洗澡"}
HELP = ("water_friend", "weed", "feed_friend", "bath", "guard")
SOCIAL = ("rename", "pat", "playdate", *HELP)


def bond(f, activity, amount=2):
    before = f.get("bond", 0)
    f["bond"] = min(100, before+amount*(2 if TRAITS.get(f.get("trait")) == activity else 1))
    return f["bond"]-before


def daily_social(f, day):
    if f.get("social", {}).get("day") != day:
        f["social"] = dict(day=day, pats=0, trips=[], helped=[])
    return f["social"]


def help_options(other, now):
    actions = ["bath"]
    if any(p and "ready" not in p for p in other["plots"]):
        actions.append("water_friend")
    if any(can_weed(p, now) for p in other["plots"]):
        actions.append("weed")
    if not other.get("first_meal") and now-other["fed"]>=DAY:
        actions.append("feed_friend")
    if other.get("guard_until",0)<=now:
        actions.append("guard")
    return actions


def socialize(db, uid, f, move, now):
    a, target = move.action, move.target
    daily = f["social"]
    if a == "rename":
        name = " ".join(move.nickname.split())
        require(1<=len(name)<=10 and name.isprintable(), "请输入 1～10 个可见字符")
        f["nickname"] = name
        return f"以后就叫我{name}啦！"
    if a == "pat":
        require(daily["pats"]<5, "今天已经摸过 5 次啦")
        daily["pats"] += 1
        gain = bond(f,"抚摸")
        return f"尾巴摇起来啦！亲密度 +{gain}" if gain else "亲密度已满，最喜欢你啦！"

    require(target != uid, "请选择其他农场")
    other = load(db,target)
    require(other, "农场不存在")
    decay_bond(other, now)
    if a == "playdate":
        require(f.get("away_until",0)<=now, "小狗还在外面玩")
        require(len(daily["trips"])<5 and target not in daily["trips"], "今日串门次数已用完或已去过这家")
        daily["trips"].append(target)
        f["away_until"] = now + PLAYDATE_SECONDS
        f["away_to"] = target
        other["guest"] = dict(dog=f["dog"],stage=pet(f,now)["stage"],until=f["away_until"],
                              name=f.get("nickname") or "小狗")
        event = secrets.choice(["一起追蝴蝶", "分享了小饼干", "一起在草地打滚", "挖到了小宝箱"])
        if event=="挖到了小宝箱":
            f["coins"] += 5
            other["coins"] += 5
            event += "，各得 5 金币"
        gain = bond(f,"串门",3)
        bond(other,"串门",3)
        action = "派"+other["guest"]["name"]+"来串门，两只小狗"+event
        msg = f"两只小狗{event}！亲密度 +{gain}"
        if target != NPC:
            trash = other.setdefault("trash", [])
            other["mess_by"] = visitor(db, uid)
            free = [i for i in range(9) if all(t["cell"] != i for t in trash)]
            for cell in secrets.SystemRandom().sample(free, min(len(free), secrets.choice(range(3, 7)))):
                trash.append(dict(id=secrets.token_hex(8), cell=cell,
                                  kind=secrets.choice(range(5))))
            action += "，玩闹时弄乱了农场，请点击垃圾清理干净"
    else:
        require(len(daily["helped"])<5 and target not in daily["helped"], "今天已帮过这家或互助次数已用完")
        require(a in help_options(other,now), "暂时不需要这项帮助")
        daily["helped"].append(target)
        if a=="water_friend":
            p = next(p for p in other["plots"] if p and "ready" not in p)
            water(p, now)
            f["coins"] += 2
            action = "帮忙浇了"+p["crop"]
            msg = "浇水成功，获得 2 金币"
        elif a=="weed":
            p = next(p for p in other["plots"] if can_weed(p, now))
            if target == NPC:
                # Keep scheduled harvest fixed so repeated help cannot bunch plots.
                p["hold"] += (p["ready"]-now)*.2
            p["ready"] = now+(p["ready"]-now)*.8
            p["weeded"] = True
            f["coins"] += 3
            action = "帮忙除草，"+p["crop"]+"剩余生长时间缩短 20%"
            msg = "除草成功，获得 3 金币"
        elif a=="feed_friend":
            spend(f,10)
            other["xp"] += growth(now-other["fed"])
            other["fed"] = now
            bond(other,"喂食")
            action = "给小狗喂了饲料"
            msg = "小狗吃饱了，消耗 10 金币"
        elif a=="guard":
            other["guard_until"] = now+3600
            action = "帮忙看家，1 小时内防守加成 3 个百分点"
            msg = "开始帮忙看家，持续 1 小时"
        else:
            bond(other,"洗澡",3)
            action = "给小狗洗了澡，香喷喷！"
            msg = "洗澡完成"
        msg += f'，亲密度 +{bond(f,"互助")}'
    if target != NPC:
        record(other,now,visitor(db,uid)+" "+action)
    save(db,target,other)
    return msg


def start_duel(db, uid, f, move, now):
    require(move.target != uid, "不能挑战自己")
    other = load(db, move.target)
    require(other, "农场不存在")
    stake = 0
    crop_id = None
    kind = "发起灵宠对决"
    if move.action == "steal":
        p = other["plots"][move.plot]
        tried = f["raids"].setdefault(str(move.target), [])
        require(eligible(p, now, tried, move.plot), "这块地今天已尝试或暂无可偷作物")
        tried.append(move.plot)
        crop_id = p["id"]
        kind = f'尝试偷{p["crop"]}，触发对决'
    else:
        require(f["used"] < LIMIT, "今日主动对决次数已用完")
        stake = STAKE
        f["used"] += 1
    rival = pet(other, now)
    diff = pet(f, now)["level"]-rival["level"]
    # Only active duels can overdraw either player's balance.
    f["coins"] -= stake
    other["coins"] -= stake
    f["battle"] = dict(target=move.target, plot=move.plot, id=crop_id, rival=rival,
                       token=secrets.token_hex(12), end=now+6, stake=stake,
                       drops=[secrets.choice(range(9,92)) for _ in range(11)],
                       odds=max(15, min(80, 50+diff*5-(3 if rival["guarded"] else 0))))
    if move.target != NPC:
        record(other, now, visitor(db, uid)+" "+kind)
    save(db, move.target, other)
    return "偷菜无金币奖惩，获胜后作物放入菜篮" if crop_id else "双方各暂扣 5 金币，胜者拿走 10 金币"


def food_bonus(battle, positions):
    # Direct dragging allows crossing the whole arena between landings.
    hits = 0
    for target, pos in zip(battle.get("drops", []), positions):
        require(0 <= pos <= 100, "位置无效")
        hits += abs(target-pos) <= 9
    return min(15, hits*3//2)


def add_crop(f, p, count):
    crop = p["crop"]
    value = count*p.get("unit", CROPS[crop][1])
    item = f.setdefault("basket", {}).setdefault(crop, {"count": 0, "value": 0})
    item["count"] += count
    item["value"] += value
    return value


def settle(db, uid, f, now, cheers=0):
    b = f["battle"]
    other = load(db, b["target"])
    f["battle"] = None
    stake = b.get("stake", 0)
    if not other:
        f["coins"] += stake
        return "对方农场不存在，已退回金币"
    timeout = now >= b["end"]+20
    won = not timeout and secrets.randbelow(100) < b["odds"]+cheers
    raid = b["id"] is not None
    if raid:
        # Return any old reservation to its original owner, regardless of outcome.
        if stake:
            f["coins"] += stake
            other["coins"] += stake
        result = "偷菜获胜！" if won else "偷菜失败，今天不能再偷这块地。"
        defense = "你的灵宠未能拦住对方" if won else "你的灵宠守住了作物"
        if won:
            p = other["plots"][b["plot"]]
            if not p or p.get("id") != b["id"]:
                result += "原作物已收走。"
            else:
                left, available = stock(p)
                if available:
                    count = min(available, secrets.choice((1, 2, 3)))
                    p["units"] = left-count
                    add_crop(f, p, count)
                    result += f'{p["crop"]} × {count} 已放入菜篮。'
                    defense += f'，被偷走 {count} 个{p["crop"]}'
                else:
                    result += "只剩保底收成，未拿到蔬菜。"
                    defense = "保底收成受到保护"
        result += "双方无金币奖惩。"
        defense += "，无金币奖惩"
    else:
        winner = f if won else other
        winner["coins"] += 2*stake
        result = f"对决获胜！+{stake} 金币" if won else f"对决失败，-{stake} 金币"
        defense = f"你的灵宠防守失败，-{stake} 金币" if won else f"你的灵宠防守成功，+{stake} 金币"
    when = min(now, b["end"]+20)
    if b["target"] != NPC:
        record(other, when, visitor(db, uid)+" 与你对决，"+defense)
    f["outcome"] = dict(token=b["token"], won=won, text=("超时 · " if timeout else "")+result)
    save(db, b["target"], other)
    if raid and won and b["target"] == NPC:
        tend_grandpa(db, now)
    return result


def settle_timeouts(db, now):
    # Process abandoned games before reading either participant's farm.
    expired = db.execute("SELECT uid FROM farms WHERE json_extract(state,'$.battle.end')<=?", (now-20,)).fetchall()
    for (uid,) in expired:
        f = load(db, uid)
        settle(db, uid, f, now)
        save(db, uid, f)


def play(db, uid, move, now):
    db.execute("BEGIN IMMEDIATE")
    db.execute("CREATE TABLE IF NOT EXISTS farms(uid INTEGER PRIMARY KEY,state TEXT NOT NULL)")
    require(db.execute("SELECT 1 FROM users WHERE id=?", (uid,)).fetchone(), "账号不存在")
    tend_grandpa(db, now)
    settle_timeouts(db, now)
    f = load(db, uid)
    a = move.action
    day = int((now+28800)//DAY)
    gift = False
    if not f:
        db.execute("CREATE TABLE IF NOT EXISTS farm_gifts(uid INTEGER PRIMARY KEY)")
        gift = db.execute("SELECT 1 FROM farm_gifts WHERE uid=?", (uid,)).fetchone() is not None
        if a == "view":
            return {"me": None, "now": now, "gift": gift}
        require(a == "adopt", "请先领取灵宠")
        f = dict(dog=move.dog, first_meal=True, coins=100, birth=now, fed=now, xp=0, plots=[None]*len(LAND), day=day, used=0, battle=None)
        if gift:
            db.execute("DELETE FROM farm_gifts WHERE uid=?", (uid,))
            f.update(coins=888,xp=lifespan(now)*25/9801)
    else:
        require(a != "adopt", "已领取过灵宠")
    f.setdefault("soils", [0]*len(LAND))
    decay_bond(f, now)
    # Reuse the daily reset bucket. A relative rank breaks ties without
    # storing login timestamps or a history of farm visits.
    entering = a == "adopt" or (a == "view" and move.entering) or f["day"] != day
    if f["day"] != day or "raids" not in f:
        f.update(day=day, used=0, raids={})
    if f["battle"] and "stake" not in f["battle"]:
        f["battle"] = None
    if a == "finish" and not f["battle"]:
        a = "view"
    require(not f["battle"] or a in ("view", "finish"), "请先完成对决")
    if f.get("trash") and a not in ("view","clean","read","read_updates","finish","dismiss"):
        # A visit may arrive between polls. Return the cleanup screen without charging.
        a = "view"
    if "trait" not in f:
        f["trait"] = secrets.choice(tuple(TRAITS))
    daily_social(f,day)
    if f.get("guest",{}).get("until",0)<=now:
        f.pop("guest",None)
    p = f["plots"][move.plot]
    msg = "新手礼包已领取 · 888 金币和 6 级灵宠" if a=="adopt" and gift else ""
    signed = f.get("signed", -2)
    f["streak"] = f.get("streak",1) if signed in (day-1,day) else 0
    reward = CHECKIN + 2*min(6, max(0,f["streak"]-int(signed==day)))
    if a == "clean":
        trash = f.get("trash", [])
        f["trash"] = [item for item in trash if item["id"] != move.token]
        if trash and not f["trash"]:
            f.pop("mess_by", None)
            msg = "农场打扫干净啦！"
    elif a == "checkin":
        require(f.get("signed") != day, "今天已经签到了")
        f["signed"] = day
        f["streak"] += 1
        f["coins"] += reward
        msg = f"连续签到 {f['streak']} 天，获得 {reward} 金币"
    elif a == "dismiss":
        if f.get("outcome", {}).get("token") == move.token:
            del f["outcome"]
    elif a == "switch":
        old = pet(f, now)
        require(move.dog != f["dog"], "已经是这只小狗了")
        # Preserve fractional progress and the hunger clock, even at the cap.
        total = lifespan(f["birth"])
        idx = max(0, old["level"]-6)
        fraction = old["progress"]/100 if old["level"] < 100 else 0
        start = total*idx*idx/9801
        end = total*(idx+1)*(idx+1)/9801
        target = start + min(.9999, fraction)*(end-start)
        if old["waiting"]:
            f["xp"] = target
        else:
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
    if a == "upgrade_soil":
        level = f["soils"][move.plot]
        require(p is not None, "请先开垦土地")
        require(move.soil == level, "土地已变化，请刷新")
        require(level+1 < len(SOILS), "已是最高等级")
        tier = SOILS[level+1]
        offer = soil_offer(f)
        require(offer, "请先开垦全部土地")
        require(level == offer["level"], "请先完成所有低等级土地的升级")
        require(move.quote == offer["cost"], "升级费用已变动，请刷新后重新确认")
        require(f["coins"] >= offer["cost"] + min(c[0] for c in CROPS.values()),
                "升级后需留足购买种子的金币")
        spend(f, offer["cost"])
        f["soils"][move.plot] += 1
        msg = f'第 {move.plot+1} 块已升级为{tier["name"]}，下次播种产量 ×{tier["factor"]}'
    elif a in ("sow", "open_sow", "replace", "plant"):
        require(move.crop in CROPS, "请选择有效种子")
        if a == "replace":
            require(p and p["id"] == move.previous, "原作物已变化，请刷新后再试")
        else:
            require(p == {}, "请确认当前地块为空地")
        price = CROPS[move.crop][0]
        spend(f, price)
        f["plots"][move.plot] = dict(crop=move.crop, id=secrets.token_hex(8),
                                     cost=price, unit=CROPS[move.crop][1],
                                     factor=SOILS[f["soils"][move.plot]]["factor"],
                                     attempts=[])
    elif a == "water":
        require(p and "ready" not in p, "无需浇水")
        water(p, now)
    elif a in ("sell", "harvest"):
        require(ripe(p, now), "还没成熟")
        count = stock(p)[0]
        value = add_crop(f, p, count)
        f["plots"][move.plot] = {}
        msg = f'{p["crop"]} × {count} 已收入菜篮，卖出后获得 {value} 金币'
    elif a == "feed":
        first = f.get("first_meal", False)
        require(first or now-f["fed"] >= 3600, "刚吃饱，稍后再喂")
        require(f["coins"] >= 25 or any(f["plots"]), "请留足开垦和种菜的金币")
        spend(f, 10)
        if first:
            f["xp"] = lifespan(now)*(pet(f,now)["level"]-1)**2/9801
            f["first_meal"] = False
            f["birth"] = now
        else:
            f["xp"] += growth(now-f["fed"])
        f["fed"] = now
        msg = f'汪！吃饱啦，亲密度 +{bond(f,"喂食")}'
    elif a in SOCIAL:
        msg = socialize(db,uid,f,move,now)
    elif a in ("steal", "duel"):
        msg = start_duel(db, uid, f, move, now)
    elif a == "finish":
        battle = f["battle"]
        require(battle and move.token == battle["token"], "对决已结束")
        require(now >= battle["end"], "对决尚未结束")
        msg = settle(db, uid, f, now, food_bonus(battle, move.positions))
    elif a == "visit":
        require(move.target != uid, "不能拜访自己")
        other = load(db, move.target)
        require(other, "农场不存在")
        if move.target != NPC:
            record(other, now, visitor(db, uid)+" 来访")
            save(db, move.target, other)
    elif a == "sell_basket":
        basket = f.get("basket")
        require(basket, "菜篮已空")
        total = sum(item["value"] for item in basket.values())
        f["coins"] += total
        f["basket"] = {}
        msg = f"菜篮已卖出，获得 {total} 金币"
    elif a == "read_updates":
        require(0 < move.seen <= 10000000, "无效的更新编号")
        f["farm_seen"] = max(f.get("farm_seen", 0), move.seen)
    elif a == "read":
        f["events"] = [e for e in f.get("events", []) if e["id"] > move.seen]
    else:
        require(a in ("view", "adopt", "switch", "open", "checkin", "dismiss", "clean"), "未知操作")
    ranked = []
    highest = 0
    visit = None
    for key, name, raw in db.execute(
        "SELECT uid, ?, state FROM farms WHERE uid=? UNION ALL "
        "SELECT uid,username,state FROM farms JOIN users ON users.id=uid WHERE uid!=?",
        (NPC_NAME, NPC, uid)
    ):
        other = upgrade(json.loads(raw))
        decay_bond(other, now)
        tried = f["raids"].get(str(key), [])
        item = dict(id=key, name=name, npc=key == NPC, pet=pet(other, now),
                    available=any(eligible(q, now, tried, i) for i,q in enumerate(other["plots"])))
        if key == NPC:
            sort_key = (1, 0, 0, 0)
        else:
            bucket = other.get("day", 0)
            rank = other.get("entry_rank", 0)
            if bucket == day:
                highest = max(highest, rank)
            item["inactive"] = day - bucket >= 7
            sort_key = (2 if item["inactive"] else 0, -bucket, -rank, key)
        ranked.append((sort_key, item))
        if key == move.target:
            visit = dict(**item, soils=other["soils"], help=help_options(other,now), guest=other.get("guest"), plots=[dict(crop=q["crop"], ready=q.get("ready"),
                         stock=stock(q) if ripe(q, now) else None, tried=i in tried, can=eligible(q, now, tried, i)) if q else q for i,q in enumerate(other["plots"])])
    if entering:
        f["entry_rank"] = highest + 1
    save(db, uid, f)
    boards = daily_boards(db, day, now)
    for plot in f["plots"]:
        if plot and plot.get("ready"):
            plot["stock"] = stock(plot)
            plot.pop("units", None)
    f.pop("entry_rank", None)
    neighbors = [item for _,item in sorted(ranked)]
    return dict(now=now, boards=boards, offer=soil_offer(f), me=dict(**f, pet=pet(f, now)), neighbors=neighbors,
                visit=visit, message=msg, reward=reward, crops=CROPS, prices=LAND, soils=SOILS, limit=LIMIT)


@router.post("/api/farm")
def farm(request: Request, move: Move):
    uid, _ = identity(request)
    if not uid:
        raise HTTPException(401, "请先登录")
    with closing(sqlite3.connect("myweb.db")) as db, db:
        return play(db, uid, move, time.time())
