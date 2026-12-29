"""Unified photo inventory, sessions and reversible deletion."""
from photo_storage import WALL, ORIGINALS, META, PREVIEWS, MIME, identifier, images
import json
import hashlib
import sqlite3
from contextlib import closing
import os
import secrets
import time
import uuid
from threading import RLock

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse

router = APIRouter()
SESSION_DB = 'myweb.db'
lock = RLock()
COOKIE = "gallery_session"


def initialize_sessions():
    with closing(sqlite3.connect(SESSION_DB)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS web_sessions(
            digest TEXT PRIMARY KEY, uid INTEGER NOT NULL, expires REAL NOT NULL)""")
        db.execute("CREATE INDEX IF NOT EXISTS web_expiry ON web_sessions(expires)")
        db.execute("DELETE FROM web_sessions WHERE expires<=?", (time.time(),))


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(response, user, *, remember=True):
    token = secrets.token_urlsafe(32)
    ttl = 7*86400 if remember else 86400
    with closing(sqlite3.connect(SESSION_DB)) as db, db:
        db.execute("DELETE FROM web_sessions WHERE expires<=?", (time.time(),))
        db.execute("INSERT INTO web_sessions VALUES(?,?,?)", (digest(token),user.id,time.time()+ttl))
    response.set_cookie(COOKIE,token,max_age=ttl if remember else None,httponly=True,secure=True,samesite="strict")


def identity(request):
    token = request.cookies.get(COOKIE)
    if token:
        with closing(sqlite3.connect(SESSION_DB)) as db:
            row = db.execute("""SELECT u.id,u.is_admin FROM web_sessions s JOIN users u ON u.id=s.uid
                WHERE s.digest=? AND s.expires>?""",(digest(token),time.time())).fetchone()
            if row:
                return row[0], bool(row[1])
    return None, False


@router.post("/api/gallery/logout")
def logout(request: Request, response: Response):
    with closing(sqlite3.connect(SESSION_DB)) as db, db:
        db.execute("DELETE FROM web_sessions WHERE digest=?", (digest(request.cookies.get(COOKIE,"")),))
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="strict")
    return {"success": True}


def inventory():
    previews = {p.stem: p for p in images(PREVIEWS)}
    for path in images(ORIGINALS):
        metadata = META / (path.stem + ".json")
        meta = json.loads(metadata.read_text()) if metadata.exists() else {}
        key = path.stem if len(path.stem) == 64 else identifier(path.name, True)
        yield key, path, previews.get(path.stem), meta


def find_photo(key):
    for item in inventory():
        if item[0] == key:
            return item[1:]
    raise HTTPException(404, "照片已移除")


@router.get("/api/gallery")
def gallery(request: Request):
    uid, admin = identity(request)
    items = []
    with lock:
        for key, path, preview, meta in inventory():
            stat = path.stat()
            items.append(dict(id=key, name=meta.get("name") or path.name, size=stat.st_size,
                              modified=stat.st_mtime, original=f"/api/gallery/{key}/original",
                              preview=f"/api/photos/preview/{preview.name}" if preview else None,
                              deletable=admin or bool(uid and uid == meta.get("owner"))))
    items.sort(key=lambda item: item["modified"], reverse=True)
    return JSONResponse({"items": items, "loggedIn": bool(uid)}, headers={"Cache-Control": "no-store"})


@router.get("/api/gallery/{key}/original")
def original(key: str, request: Request):
    if not identity(request)[0]:
        raise HTTPException(401, "请先登录")
    path, _, _ = find_photo(key)
    return FileResponse(path, media_type=MIME[path.suffix.lower()], headers={
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
    })


@router.delete("/api/gallery/{key}")
def remove(key: str, request: Request):
    uid, admin = identity(request)
    if not uid:
        raise HTTPException(401, "请先登录")
    with lock:
        path, preview, meta = find_photo(key)
        if not admin and uid != meta.get("owner"):
            raise HTTPException(403, "仅上传者或管理员可以删除")
        # Keep originals out of the public web root. Move related files together.
        trash = WALL / "trash" / uuid.uuid4().hex
        trash.mkdir(parents=True)
        paths = [path]
        if preview:
            paths.append(preview)
        metadata = META / (path.stem + ".json")
        if metadata.exists():
            paths.append(metadata)
        moved = []
        try:
            for source in paths:
                target = trash / source.parent.name / source.name
                target.parent.mkdir(exist_ok=True)
                os.replace(source, target)
                moved.append((source, target))
        except OSError:
            for source, target in reversed(moved):
                os.replace(target, source)
            raise HTTPException(500, "删除失败，请重试")
    return {"success": True}
