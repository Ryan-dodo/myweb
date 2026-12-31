import sqlite3
import tempfile
from unittest import TestCase
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
import gallery
import monitor


class MonitorTests(TestCase):
    def test_access_and_revocation(self):
        app=FastAPI()
        app.include_router(monitor.router)
        with tempfile.TemporaryDirectory() as tmp, patch.object(gallery,"SESSION_DB",tmp+"/users.db"):
            gallery.initialize_sessions()
            with sqlite3.connect(gallery.SESSION_DB) as db:
                db.execute("CREATE TABLE users(id INTEGER,is_admin,invite_code)")
                db.execute("INSERT INTO users VALUES(1,0,'A001')")
                db.execute("INSERT INTO web_sessions VALUES(?,?,?)",(gallery.digest("session"),1,9999999999))
            client=TestClient(app,base_url="https://testserver")
            self.assertEqual(client.get("/api/monitor").status_code,401)
            client.cookies.set(gallery.COOKIE,"session")
            res=client.get("/api/monitor")
            self.assertEqual(res.status_code,200)
            self.assertGreater(res.json()["disk"][1],0)
            self.assertIn("no-store",res.headers["cache-control"])
            with db:
                db.execute("UPDATE users SET invite_code='B002'")
            self.assertEqual(client.get("/api/monitor").status_code,403)
            self.assertEqual(client.post("/api/monitor").status_code,405)
            db.close()
