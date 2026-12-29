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

    def test_snapshot_interleaved_and_retry(self):
        board.initialize()
        red = board.Stroke(key="1"*32,color="#ff0000",width=10,points=[[10,10],[100,100]])
        white = board.Stroke(key="2"*32,color="#ffffff",width=20,points=[[50,50]])
        board.draw(self.req,red)
        paint = board.board_image.paint

        def interleave(raw, stroke):
            board.draw(self.req,white)
            paint(raw,stroke)

        with patch.object(board.board_image,"paint",interleave):
            board.compact()
        self.assertEqual(board.read(0).headers["X-Board-Sequence"],"1")
        self.assertEqual(json.loads(board.read(1).body)[0][0],2)
        self.assertEqual(board.draw(self.req,red)["id"],1)
        board.compact()
        self.assertTrue(board.read(0).body.startswith(b"\x89PNG"))
        self.assertEqual(json.loads(board.read(2).body),[])
        with closing(sqlite3.connect(board.DB)) as db:
            pixels, = db.execute("SELECT pixels FROM snapshot").fetchone()
            raw = board.board_image.canvas(pixels)
            for xy, color in ((20,b"\xff\x00\x00"),(50,b"\xff\xff\xff")):
                pos = xy*board.board_image.STRIDE+1+3*xy
                self.assertEqual(raw[pos:pos+3],color)
            db.execute("UPDATE receipts SET expires=0")
            db.commit()
            board.compact()
            self.assertEqual(db.execute("SELECT count(*) FROM receipts").fetchone()[0],0)
        green = board.Stroke(key="3"*32,color="#00ff00",width=12,points=[[50,50]])
        self.assertEqual(board.draw(self.req,green)["id"],3)

    def test_snapshot_rollback(self):
        board.initialize()
        board.draw(self.req,board.Stroke(key="4"*32,color="#ff0000",width=10,points=[[50,50]]))
        with closing(sqlite3.connect(board.DB)) as db:
            db.execute("""CREATE TRIGGER fail_delete BEFORE DELETE ON strokes
                          BEGIN SELECT RAISE(ABORT,'test'); END""")
        original = board.read(0).body
        with self.assertRaises(sqlite3.IntegrityError):
            board.compact()
        self.assertEqual(board.read(0).body, original)

    def test_clear_and_restore_with_concurrent_strokes(self):
        board.initialize()
        def draw(i):
            return board.draw(self.req,board.Stroke(key=str(i)*32,color="#001122",width=4,points=[[i,i]]))
        def action(name,seq):
            board.manage(self.req,board.BoardAction(action=name,seq=seq))
        with self.assertRaises(HTTPException):
            action("clear",0)
        with patch("board.identity",return_value=(1,False)), patch("board.display_name",return_value="Ryan"):
            board.enter("Ryan")
            draw(1)
            draw(1)
            draw(2)
            with self.assertRaises(HTTPException):
                action("clear",1)
            original = board.read(0).body
            action("clear",2)
            self.assertEqual(board.read(2).body,board.board_image.png(board.BLANK))
            feed=board.events(self.req,board.Response())
            self.assertEqual(feed["items"][1]["amount"],2)
            self.assertEqual(feed["items"][2]["action"],"进入画板")
            token=feed["undo"]
            with patch("board.identity",return_value=(2,False)):
                with self.assertRaises(HTTPException):
                    action("undo",token)
                draw(3)
                draw(4)
            board.compact()
            with self.assertRaises(HTTPException):
                action("clear",5)
            action("undo",token)
            restored=board.read(5)
            self.assertEqual(original,restored.body)
            newer=json.loads(board.read(int(restored.headers["X-Board-Sequence"])).body)
            self.assertEqual([x[1]["key"] for x in newer],["3"*32,"4"*32])
            self.assertEqual(draw(3)["id"],newer[0][0])
            with self.assertRaises(HTTPException):
                action("undo",token)

    @patch("board.identity",return_value=(1,False))
    @patch("board.display_name",return_value="Ryan")
    def test_clear_expiry(self,*_):
        board.initialize()
        with patch("board.time.time",return_value=1000000):
            for i in range(101):
                board.enter("访客")
            board.draw(self.req,board.Stroke(key="a"*32,color="#112233",width=9,points=[[50,50]]))
            board.manage(self.req,board.BoardAction(action="clear",seq=1))
            self.assertEqual(len(board.events(self.req,board.Response())["items"]),100)
        with patch("board.time.time",return_value=1000061):
            with self.assertRaises(HTTPException):
                board.manage(self.req,board.BoardAction(action="undo",seq=2))
            board.compact()
            with closing(sqlite3.connect(board.DB)) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM board_undo").fetchone()[0],0)

    def test_rewind_own_gesture_only(self):
        board.initialize()
        def stroke(i, gesture):
            return board.Stroke(key=str(i)*32,gesture=gesture*32,color="#112233",width=3,points=[[i,i]])
        board.draw(self.req,stroke(1,"f"))
        board.draw(self.req,stroke(2,"e"))
        board.draw(self.req,stroke(3,"f"))
        self.assertNotIn(b"gesture",board.read(0).body)
        edit = board.Rewind(first="1"*32, gesture="f"*32)
        with patch("board.identity",return_value=(2,False)), self.assertRaises(HTTPException):
            board.rewind(self.req,edit)
        board.rewind(self.req,edit)
        seq = int(board.read(3).headers["X-Board-Sequence"])
        self.assertEqual(board.draw(self.req,stroke(3,"f"))["id"],seq)
        self.assertEqual([r[1]["key"] for r in json.loads(board.read(seq).body)],["2"*32])
        with self.assertRaises(HTTPException):
            board.rewind(self.req,edit)
        board.compact(64)
        board.rewind(self.req,board.Rewind(first="2"*32,gesture="e"*32))
