"""A001 shared disk. Only internal UUIDs are ever used as filesystem paths."""
import sqlite3
import time
import uuid
import unicodedata
from pathlib import Path
from contextlib import contextmanager, closing
from fastapi import APIRouter, Request, HTTPException, Depends, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool
import gallery

ROOT = Path("shared-drive")
CAP = 2 * 1024**3
CHUNK = 768 * 1024


def member(request: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    uid, admin = gallery.identity(request)
    if not uid:
        raise HTTPException(401,"请先登录")
    with closing(sqlite3.connect(gallery.SESSION_DB)) as db:
        row=db.execute("SELECT username FROM users WHERE id=? AND invite_code='A001'",(uid,)).fetchone()
    if not row:
        raise HTTPException(403,"仅限 A001 成员使用")
    return uid, admin, row[0]


router=APIRouter(prefix="/api/drive",dependencies=[Depends(member)])


@contextmanager
def storage():
    ROOT.mkdir(mode=0o700,exist_ok=True)
    with closing(sqlite3.connect(ROOT/"index.db", timeout=10)) as db, db:
        db.row_factory=sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS entries(
          id TEXT PRIMARY KEY,parent TEXT,name TEXT,folder INTEGER,size INTEGER,
          owner INTEGER,author TEXT,updated INTEGER,ready INTEGER,UNIQUE(parent,name))""")
        db.execute("BEGIN IMMEDIATE")
        for row in db.execute("SELECT id FROM entries WHERE ready=0 AND updated<?",(time.time()-3600,)).fetchall():
            (ROOT/row["id"]).unlink(missing_ok=True)
            db.execute("DELETE FROM entries WHERE id=?",(row["id"],))
        yield db


def entry(db,key):
    row=db.execute("SELECT * FROM entries WHERE id=?",(key,)).fetchone()
    if not row:
        raise HTTPException(404,"文件或文件夹不存在，请刷新")
    return row


def usage(db):
    return db.execute("SELECT coalesce(sum(size),0) FROM entries").fetchone()[0]


@router.get("")
def listing(parent:str="",user=Depends(member)):
    with storage() as db:
        folders=[]
        key=parent
        while key:
            row=entry(db,key)
            if not row["folder"]:
                raise HTTPException(400,"无效目录")
            folders.append(dict(id=key,name=row["name"]))
            key=row["parent"]
        files=[dict(id=r["id"],name=r["name"],size=r["size"],folder=bool(r["folder"]),
                    author=r["author"],updated=r["updated"],canDelete=user[1] or user[0]==r["owner"])
               for r in db.execute("SELECT * FROM entries WHERE parent=? AND ready=1 ORDER BY folder DESC,name",(parent,))]
        return dict(items=files,folders=folders[::-1],used=usage(db),capacity=CAP,chunk=CHUNK)


class New(BaseModel):
    parent:str=""
    name:str
    folder:bool=False
    size:int=0


@router.post("")
def create(item:New,user=Depends(member)):
    name=unicodedata.normalize("NFC",item.name.strip())
    if not name or name in (".","..") or len(name)>180 or any(c in "/\\" or unicodedata.category(c).startswith("C") for c in name):
        raise HTTPException(400,"名称无效，请避免路径符号或过长的名称")
    with storage() as db:
        if item.parent and not entry(db,item.parent)["folder"]:
            raise HTTPException(400,"无效目录")
        size=0 if item.folder else item.size
        if size<0 or size>CAP-usage(db):
            raise HTTPException(409,"共享空间不足")
        if db.execute("SELECT count(*) FROM entries").fetchone()[0]>=20000:
            raise HTTPException(409,"文件及目录数量已达上限")
        key=uuid.uuid4().hex
        try:
            db.execute("INSERT INTO entries VALUES(?,?,?,?,?,?,?,?,?)",
                       (key,item.parent,name,item.folder,size,user[0],user[2],int(time.time()),size==0))
        except sqlite3.IntegrityError:
            raise HTTPException(409,"同名文件或目录已存在，请改名")
        if not item.folder:
            (ROOT/key).touch(mode=0o600,exist_ok=False)
        return {"id":key}


def append(key,offset,data,uid):
    with storage() as db:
        row=entry(db,key)
        if row["owner"]!=uid or row["ready"]:
            raise HTTPException(403,"无法写入此文件")
        path=ROOT/key
        if not data or offset!=path.stat().st_size or offset+len(data)>row["size"]:
            raise HTTPException(409,"上传位置不一致，请重试")
        with path.open("ab") as f:
            f.write(data)
        ready=offset+len(data)==row["size"]
        db.execute("UPDATE entries SET updated=?,ready=? WHERE id=?",(int(time.time()),ready,key))
        return {"ready":ready}


@router.post("/{key}")
async def upload(key:str,offset:int,request:Request,user=Depends(member)):
    buf=bytearray()
    async for part in request.stream():
        if len(buf)+len(part)>CHUNK:
            raise HTTPException(413,"上传分片过大")
        buf.extend(part)
    return await run_in_threadpool(append,key,offset,buf,user[0])


@router.get("/{key}")
def download(key:str):
    with storage() as db:
        row=entry(db,key)
        if not row["ready"] or row["folder"]:
            raise HTTPException(404,"文件尚不可用")
        return FileResponse(ROOT/row["id"],filename=row["name"],media_type="application/octet-stream",
                            headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"})


@router.delete("/{key}")
def remove(key:str,user=Depends(member)):
    with storage() as db:
        row=entry(db,key)
        if not user[1] and user[0]!=row["owner"]:
            raise HTTPException(403,"只能删除自己创建的内容")
        if db.execute("SELECT 1 FROM entries WHERE parent=?",(key,)).fetchone():
            raise HTTPException(409,"请先清空文件夹")
        if not row["folder"]:
            (ROOT/row["id"]).unlink(missing_ok=True)
        db.execute("DELETE FROM entries WHERE id=?",(key,))
        return {"success":True}
