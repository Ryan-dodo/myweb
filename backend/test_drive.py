import sqlite3
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
import shared_drive as drive
import gallery


class DriveTest(TestCase):
    def test_shared(self):
        with TemporaryDirectory() as tmp, patch.object(drive,'ROOT',Path(tmp)/'files'), \
             patch.object(gallery,'SESSION_DB',tmp+'/db'),patch.object(drive,'CAP',6):
            app=FastAPI()
            app.include_router(drive.router)
            gallery.initialize_sessions()
            with sqlite3.connect(gallery.SESSION_DB) as db:
                db.execute('CREATE TABLE users(id INTEGER,username,is_admin,invite_code)')
                for i,code in enumerate(['A001','A001','B002']):
                    db.execute('INSERT INTO users VALUES(?,?,0,?)',(i+1,str(i),code))
                    db.execute('INSERT INTO web_sessions VALUES(?,?,?)',(gallery.digest(str(i)),i+1,9999999999))
            c=TestClient(app,base_url='https://testserver')
            api='/api/drive'
            self.assertEqual(c.get(api).status_code,401)
            c.cookies.set(gallery.COOKIE,'0')
            folder=c.post(api,json=dict(name='测试',folder=True)).json()['id']
            self.assertEqual(c.post(api,json=dict(name='../bad')).status_code,400)
            item=c.post(api,json=dict(parent=folder,name='图片.txt',size=6)).json()['id']
            url=api+'/'+item
            self.assertEqual(c.post(url+'?offset=0',content=b'abc').status_code,200)
            self.assertEqual(c.get(url).status_code,404)
            self.assertEqual(c.delete(api+'/'+folder).status_code,409)
            self.assertEqual(c.post(api,json=dict(name='b',size=1)).status_code,409)
            self.assertEqual(c.post(url+'?offset=3',content=b'def').status_code,200)
            c.cookies.set(gallery.COOKIE,'1')
            self.assertEqual(c.get(url).content,b'abcdef')
            self.assertEqual(c.delete(url).status_code,403)
            c.cookies.set(gallery.COOKIE,'2')
            self.assertEqual(c.get(url).status_code,403)
            self.assertEqual(c.get(api).status_code,403)
            c.cookies.set(gallery.COOKIE,'0')
            self.assertEqual(c.delete(url).status_code,200)
            self.assertEqual(c.get(api).json()['used'],0)
            self.assertEqual(c.delete(api+'/'+folder).status_code,200)
