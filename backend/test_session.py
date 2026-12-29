import sqlite3
import tempfile
import unittest
from contextlib import closing
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import Response
import gallery


class SessionTests(unittest.TestCase):
    def test_restart_expiry_and_revocation(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(gallery, "SESSION_DB", tmp+"/auth.db"):
            with closing(sqlite3.connect(gallery.SESSION_DB)) as db, db:
                db.executescript("CREATE TABLE users(id,is_admin); INSERT INTO users VALUES(1,0);")
            gallery.initialize_sessions()
            response = Response()
            gallery.start_session(response, SimpleNamespace(id=1))
            cookie = response.headers["set-cookie"]
            for flag in ("Secure", "HttpOnly", "Max-Age=604800"):
                self.assertIn(flag,cookie)
            req = SimpleNamespace(cookies=dict([cookie.split(";")[0].split("=",1)]))
            gallery.initialize_sessions()
            self.assertEqual(gallery.identity(req),(1,False))
            with patch("gallery.time.time",return_value=10**11):
                self.assertEqual(gallery.identity(req),(None,False))
            gallery.logout(req,Response())
            self.assertEqual(gallery.identity(req),(None,False))
