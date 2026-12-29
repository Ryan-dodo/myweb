import sqlite3
import tempfile
import unittest
from contextlib import closing
from unittest.mock import patch
from fastapi import HTTPException, Request, Response
import activity as a


class ActivityTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        db = patch.object(a, "DB", tmp.name+"/activity.db")
        db.start()
        self.addCleanup(db.stop)
        accounts = patch.object(a, "ACCOUNTS", tmp.name+"/accounts.db")
        accounts.start()
        self.addCleanup(accounts.stop)
        with closing(sqlite3.connect(a.ACCOUNTS)) as db, db:
            db.execute("CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT)")
            db.execute("INSERT INTO users VALUES(1234,'Ryan')")
        a._limits.clear()
        a.cleanup()
        self.request = Request({"type":"http","headers":[]})

    def test_visits(self):
        with patch.object(a, "identity", return_value=(1234, False)):
            a.record(a.Visit(page="/farm"), self.request)
            self.assertFalse(a.feed(Response(),999)["items"])
            a.record(a.Visit(page="/ourpage"), self.request)
        a.record(a.Visit(page="/guide", who="Ryan"), self.request)
        with self.assertRaises(HTTPException):
            a.record(a.Visit(page="/ai?private"), self.request)
        guest, user = a.feed(Response(), 999)["items"]
        self.assertEqual(guest["who"], "访客")
        self.assertEqual(user["who"], "Ryan")
        self.assertEqual(user["page"], "聊天室")
        self.assertEqual(set(user), {"who","page","id","ts"})

    def test_page_and_expiry(self):
        with patch("activity.time.time", return_value=1000000):
            for _ in range(42):
                a.record(a.Visit(page="/dice"), self.request)
            first = a.feed(Response(), 999)
            self.assertTrue(first["more"])
            second = a.feed(Response(), first["items"][-1]["id"])
            self.assertEqual([x["id"] for x in second["items"]], [2,1])
        with patch("activity.time.time", return_value=1000000+a.WEEK):
            self.assertFalse(a.feed(Response(),999)["items"])
            a.cleanup()
            with closing(sqlite3.connect(a.DB)) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM visits").fetchone()[0], 0)

    def test_streak_boundary(self):
        with patch.object(a,"identity",return_value=(1234,False)), patch("activity.time.time",return_value=1000000) as clock:
            for page in ("/guide","/dice","/dice"):
                clock.return_value += 1
                a.record(a.Visit(page=page),self.request)
            items = a.feed(Response(),999)["items"]
            self.assertEqual(len(items),1)
            self.assertEqual(items[0]["earlier"],[[1000002,"摇骰子"],[1000001,"导航页"]])
            clock.return_value = 1000001+a.WEEK
            self.assertEqual(a.feed(Response(),999)["items"][0]["earlier"],[[1000002,"摇骰子"]])
            a.cleanup()
            with closing(sqlite3.connect(a.DB)) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM visits").fetchone()[0],1)
                self.assertNotIn("导航页",db.execute("SELECT earlier FROM visits").fetchone()[0])

    def test_legacy_and_interruption(self):
        with closing(sqlite3.connect(a.DB)) as db, db:
            db.execute("DROP TABLE visits")
            db.execute("CREATE TABLE visits(id INTEGER PRIMARY KEY AUTOINCREMENT,ts INTEGER,who TEXT,page TEXT)")
            for who in ("Ryan","Ryan","A","Ryan","访客","访客"):
                db.execute("INSERT INTO visits(ts,who,page) VALUES(?,?,?)",(int(a.time.time()),who,"导航页"))
        a.cleanup()
        a.cleanup()
        rows = a.feed(Response(),999)["items"]
        self.assertEqual([r["id"] for r in rows],[6,5,4,3,2])
        self.assertEqual(len(rows[-1]["earlier"]),1)
