"""Persistent per-account input budget. Never store the prompt."""
from datetime import datetime, timedelta, timezone
from math import ceil
from time import time

from fastapi import HTTPException

from database import engine

BEIJING = timezone(timedelta(hours=8))
LIMIT = 1000
INTERVAL = 10


def initialize():
    with engine.begin() as db:
        db.exec_driver_sql("""
            CREATE TABLE IF NOT EXISTS ai_usage (
                account INTEGER PRIMARY KEY,
                day TEXT NOT NULL,
                used INTEGER NOT NULL,
                last_sent REAL NOT NULL
            )
        """)


def quota(account, charge=0):
    with engine.begin() as db:
        # Serialize check and debit across tabs and workers, never during inference.
        if charge:
            db.exec_driver_sql("BEGIN IMMEDIATE")
        now = time()
        date = datetime.fromtimestamp(now, BEIJING).replace(hour=0, minute=0, second=0, microsecond=0)
        day = date.date().isoformat()
        reset = (date + timedelta(days=1)).timestamp()
        row = db.exec_driver_sql(
            "SELECT day, used, last_sent FROM ai_usage WHERE account=?", (account,)
        ).first()
        used = row.used if row and row.day == day else 0
        wait = max(0, ceil(row.last_sent + INTERVAL - now)) if row else 0
        if charge:
            if wait:
                raise HTTPException(429, f"请等待 {wait} 秒再发送", headers={"Retry-After": str(wait)})
            if used + charge > LIMIT:
                raise HTTPException(429, f"今日剩余 {LIMIT-used} 字，请缩短内容或明天再试")
            db.exec_driver_sql(
                "INSERT OR REPLACE INTO ai_usage(account,day,used,last_sent) VALUES(?,?,?,?)",
                (account, day, used + charge, now)
            )
            return day
        return dict(remaining=LIMIT-used, limit=LIMIT, cooldown=wait, resetIn=ceil(reset-now))


def refund(account, day, charge):
    with engine.begin() as db:
        db.exec_driver_sql(
            "UPDATE ai_usage SET used=used-? WHERE account=? AND day=?",
            (charge, account, day)
        )
