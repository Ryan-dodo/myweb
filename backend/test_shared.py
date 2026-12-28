import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from unittest.mock import patch
from fastapi import HTTPException, Request
from pydantic import ValidationError
import board
import invites


class SharedTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for module in (board, invites):
            db = patch.object(module, "DB", tmp.name+"/"+module.__name__+".db")
            db.start()
            self.addCleanup(db.stop)
        self.req = Request({"type":"http","headers":[]})
        with closing(sqlite3.connect(invites.DB)) as db, db:
            db.execute("CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, invite_code TEXT)")
            db.execute("INSERT INTO users VALUES(1,'Ryan','C003'),(2,'Admin','A001')")

        invites.initialize()

    @patch("invites.identity",return_value=(1,False))
    def test_full_navigation(self, _):
        for code in (" a001 ", "A001"):
            if code == "A001":
                with closing(sqlite3.connect(invites.DB)) as db, db:
                    db.execute("UPDATE users SET invite_code='B002' WHERE id=1")
            result = invites.update(self.req, invites.Change(code=code))
            self.assertEqual(result["user"]["invite_code"], "A001")
            self.assertFalse(result["admin"])
            invites.initialize()
            self.assertFalse(invites.is_admin(1))
            self.assertTrue(invites.is_admin(2))
        self.assertEqual(result["remaining"],0)
        with self.assertRaises(HTTPException) as err:
            invites.update(self.req, invites.Change(code="C003"))
        self.assertEqual(err.exception.status_code,429)

    @patch("invites.identity",return_value=(1,False))
    def test_invites(self,_):
        def change(code):
            return invites.update(self.req,invites.Change(code=code))
        with patch("invites.time.time",return_value=57599):
            for code in ("oops","C003"):
                with self.assertRaises(HTTPException):
                    change(code)
            first = change(" b002 ")
            self.assertEqual(first["user"]["invite_code"], "B002")
            self.assertEqual(first["remaining"],1)
            self.assertEqual(change("")["remaining"],0)
            with self.assertRaises(HTTPException) as err:
                change("C003")
            self.assertEqual(err.exception.status_code,429)
        with patch("invites.time.time",return_value=57600):
            self.assertEqual(change("B002")["remaining"],1)

    def test_protected(self):
        with self.assertRaises(HTTPException):
            invites.current(self.req)
        with patch("invites.identity",return_value=(2,True)), self.assertRaises(HTTPException):
            invites.update(self.req,invites.Change(code="B002"))

    def test_board(self):
        board.initialize()
        for i,color in enumerate(("#ee2222","#ffffff"),1):
            stroke=board.Stroke(key=str(i)*32,color=color,width=12,points=[[10,20],[200,300]])
            for _ in range(2):
                self.assertEqual(board.draw(self.req,stroke)["id"],i)
        board.initialize()
        self.assertEqual(len(json.loads(board.read(0).body)),2)
        self.assertEqual(json.loads(board.read(1).body)[0][1]["color"],"#ffffff")
        with self.assertRaises(ValidationError):
            board.Stroke(key="a"*32,color="#000000",width=10,points=[[1025,900]])
