import sqlite3
import unittest
from mine import Action, play, HTTPException


class MineTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("CREATE TABLE users(id,username);INSERT INTO users VALUES(1,'A'),(2,'B');")

    def act(self, t, action="view", uid=1, **kw):
        with self.db:
            return play(self.db,uid,Action(action=action,**kw),t)

    def test_hour(self):
        self.assertEqual(self.act(3540)["rate"],2)
        self.assertEqual(self.act(3599)["coins"],0)
        self.assertEqual(self.act(3600)["coins"],3)
        self.assertEqual(self.act(7200)["coins"],11)
        self.assertEqual(self.act(7200)["coins"],11)

    def test_resume(self):
        self.act(0)
        self.assertIsNone(self.act(360)["hire"])
        m=self.act(900,"merge",target=1,revision=0)
        self.assertEqual((m["rate"],m["hire"]),(9,960))
        self.assertEqual(self.act(960)["rate"],10)
        with self.assertRaises(HTTPException):
            self.act(960,"merge",target=1,revision=1)
        self.assertEqual(self.act(3600,"expand",revision=1)["hire"],3660)

    def test_midnight(self):
        self.act(57500)
        self.act(57500,"merge",uid=2,target=1,revision=0)
        m=self.act(62000)
        self.assertEqual(m["board"]["coins"][0],dict(name="B",coins=4,level=2))
        self.assertEqual(m["board"]["level"][0]["name"],"B")
        self.assertEqual(m["coins"],11)
        self.assertEqual(self.act(63000,"expand",revision=0)["board"],m["board"])

    def test_expansion(self):
        self.act(0)
        with self.assertRaises(HTTPException):
            self.act(1,"expand",revision=0)
        for i in range(24):
            m=self.act(36000000,"expand",revision=i)
        self.assertEqual(len(m["slots"]),32)
        self.assertIsNone(m["cost"])
        with self.assertRaises(HTTPException):
            self.act(36000000,"expand",revision=24)
