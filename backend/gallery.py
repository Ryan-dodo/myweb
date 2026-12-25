"""Photo inventory for both legacy camera files and runtime uploads."""
import hashlib
import json
import os
import secrets
import time
import uuid
from pathlib import Path
from threading import RLock

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse

router = APIRouter()
WALL = Path.cwd() / "wall-uploads"
PREVIEWS = WALL / "previews"
LEGACY = Path.cwd().parent / "frontend" / "src" / "photos"
MIME = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
        ".gif": "image/gif", ".webp": "image/webp"}
sessions = {}
lock = RLock()
COOKIE = "gallery_session"


def start_session(response, user):
    token = secrets.token_urlsafe(32)
    ttl = 86400
    with lock:
        for old, (_, _, expiry) in list(sessions.items()):
            if expiry <= time.time():
                sessions.pop(old, None)
        sessions[token] = (user.id, user.invite_code == "A001", time.time() + ttl)
    response.set_cookie(COOKIE, token, max_age=ttl, httponly=True, secure=True, samesite="strict")


def identity(request):
    uid, admin, expiry = sessions.get(request.cookies.get(COOKIE), (None, False, 0))
    return (uid, admin) if expiry > time.time() else (None, False)


@router.post("/api/gallery/logout")
def logout(request: Request, response: Response):
    sessions.pop(request.cookies.get(COOKIE), None)
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="strict")
    return {"success": True}


def images(folder):
    for path in folder.glob("*"):
        if (path.suffix.lower() in MIME and not path.name.startswith(".")
                and not path.is_symlink() and path.is_file()):
            yield path


def inventory():
    previews = {p.stem: p for p in images(PREVIEWS)}
    for folder in (WALL, LEGACY):
        for path in images(folder):
            runtime = folder == WALL
            preview = previews.get(path.stem) if runtime else None
            metadata = {}
            if runtime:
                try:
                    metadata = json.loads(path.with_suffix(".json").read_text())
                except (OSError, ValueError):
                    pass
            key = ("upload/" if runtime else "") + path.name
            identifier = hashlib.sha256(key.encode()).hexdigest()
            yield identifier, path, preview, metadata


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
        if path.parent == WALL and path.with_suffix(".json").exists():
            paths.append(path.with_suffix(".json"))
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
