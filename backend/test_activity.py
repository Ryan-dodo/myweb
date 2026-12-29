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
