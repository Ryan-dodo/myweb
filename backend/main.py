from fastapi.concurrency import run_in_threadpool
import screws
import shorts
import auction_listings
import shared_drive
import monitor
import zlib
import board_image
import board
import invites
import asyncio
import activity
from contextlib import suppress
import ai_quota
import json
from mine import router as mine_router
from farm import initialize_farm, router as farm_router
from gallery import router, initialize_sessions, start_session, identity, lock
from photo_storage import ORIGINALS, PREVIEWS, META, migrate
from contextlib import asynccontextmanager
import uvicorn
from fastapi import Request, Response, FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import uuid  # 新增唯一标识符生成
import re
from fastapi.responses import FileResponse, JSONResponse  # 新增 JSONResponse
from pathlib import Path  # 新增 Path，用于处理跨平台路径
from datetime import datetime  # 新增时间处理
import ai_chat
from database import (
    init_database,
    create_user,
    get_user_by_id,
    get_user_by_username,
    verify_login, encode_password,
    update_invite_code,
    update_password,
    delete_user_by_username,
    SessionLocal,
    User,
    Message,
    ChatRoom, ChatAvatar, ChatPhoto,
)
import os
from dotenv import load_dotenv

@asynccontextmanager
async def lifespan(app):
    invites.initialize()
    initialize_sessions()
    ai_quota.initialize()
    migrate()
    initialize_farm()
    activity.cleanup()
    board.initialize()
    screws.initialize()
    task = asyncio.create_task(activity.sweep())
    snapshots = asyncio.create_task(board.maintain())
    auction_listings.initialize()
    listings = asyncio.create_task(auction_listings.maintain())
    feed = asyncio.create_task(shorts.maintain())
    try:
        yield
    finally:
        feed.cancel()
        listings.cancel()
        with suppress(asyncio.CancelledError):
            await listings
        with suppress(asyncio.CancelledError):
            await feed
        snapshots.cancel()
        task.cancel()
        with suppress(asyncio.CancelledError):
            await snapshots
        with suppress(asyncio.CancelledError):
            await task


app = FastAPI(lifespan=lifespan)
app.include_router(router)
app.include_router(farm_router)
app.include_router(mine_router)
app.include_router(activity.router)
app.include_router(board.router)
app.include_router(screws.router)
app.include_router(invites.router)
app.include_router(shared_drive.router)
app.include_router(monitor.router)


# 初始化数据库
init_database()

# 加载 .env 文件
load_dotenv('.env.production' if os.getenv('APP_ENV') == 'production' else '.env')
# CORS
origins = os.getenv("ALLOWED_ORIGINS", "").split(",")
print(f"✅ CORS 允许的源: {origins}")  # 加这行
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "message": "MyWeb backend is running"
    }


@app.post("/api/register")
def register(data: dict):

    username = data.get("username")
    password = data.get("password")
    invite_code = data.get("inviteCode")

    print("收到注册请求")
    print("用户名：", username)

    # 基础检查
    if not isinstance(username,str) or not username:
        return {
            "success": False,
            "message": "账号不能为空"
        }

    if not isinstance(password,str) or not password:
        return {
            "success": False,
            "message": "密码不能为空"
        }

    # 查询账号是否已经存在
    existing_user = get_user_by_username(username)

    if existing_user:
        return {
            "success": False,
            "message": "账号已经存在"
        }

    if invite_code == "A001":
        return {"success": False, "message": "管理员权限不能通过公开注册申请"}
    create_user(username,encode_password(password),invite_code,farm_gift=True)

    print("注册成功")
    # print("用户ID：", user_id)

    return {
        "success": True,
        "message": "注册成功",
        # "userId": 123
    }


@app.get("/api/users")
def api_get_all_users(request: Request, response: Response):
    uid, admin = identity(request)
    if not uid:
        raise HTTPException(401, "请先登录")
    if not admin:
        raise HTTPException(403, "仅管理员可查看用户列表")
    response.headers["Cache-Control"] = "private, no-store"
    with SessionLocal() as session:
        users = [{"id": uid, "username": name}
                 for uid, name in session.query(User.id, User.username).all()]
    return {"success": True, "data": users, "total": len(users)}


@app.post("/api/login")
def login(data: dict, response: Response):
    """
    用户登录
    """
    username = data.get("username")
    password = data.get("password")



    # 基础检查
    if not isinstance(username,str) or not username:
        return {
            "success": False,
            "message": "账号不能为空"
        }

    if not isinstance(password,str) or not password:
        return {
            "success": False,
            "message": "密码不能为空"
        }

    # 验证用户名和密码
    is_valid = verify_login(username, password)

    if not is_valid:
        return {
            "success": False,
            "message": "账号或密码错误"
        }

    # 登录成功，获取用户信息
    user = get_user_by_username(username)

    start_session(response, user, remember=data.get("remember", True) is True)

    return {
        "success": True,
        "message": "登录成功",
        "data": {
            "id": user.id,
            "username": user.username,
            "invite_code": user.invite_code
        }
    }
# ═══════════════════════════════════════
# 聊天 API
# ═══════════════════════════════════════


@app.get("/api/session")
def session_info(request: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    uid, _ = identity(request)
    user = get_user_by_id(uid) if uid else None
    return {"user": dict(id=user.id,username=user.username,invite_code=user.invite_code) if user else None}


AVATARS = ["🐶","🐱","🐼","🦊","🐸","🐳","🐧","🦁","🐰","🐯","🦉","🐨","🌙","🌻","🍊","🚀"]


@app.post("/api/chat/avatar")
def update_avatar(request: Request, data: dict):
    uid, _ = identity(request)
    if not uid:
        raise HTTPException(401, "请先登录")
    icon = data.get("icon")
    if icon not in AVATARS + [""]:
        raise HTTPException(400, "请选择有效头像")
    return replace_avatar(uid, icon)


def replace_avatar(uid, icon, image=None):
    # Serialize replacements and commit the reference and bytes together.
    with SessionLocal() as session:
        session.query(ChatPhoto).filter_by(uid=uid).delete()
        if image is not None:
            session.add(ChatPhoto(uid=uid,image=image))
        session.merge(ChatAvatar(uid=uid,icon=icon))
        session.commit()
    return {"icon":icon}


AVATAR_SIZE = 96


@app.post("/api/chat/avatar/photo")
async def upload_avatar(request: Request):
    uid, _ = identity(request)
    if not uid:
        raise HTTPException(401,"请先登录")
    if request.headers.get("content-type") != "application/octet-stream":
        raise HTTPException(415,"头像格式错误")
    stride = AVATAR_SIZE * 3
    size = stride * AVATAR_SIZE
    pixels = bytearray()
    async for part in request.stream():
        if len(pixels)+len(part)>size:
            raise HTTPException(413,"头像过大")
        pixels.extend(part)
    if len(pixels)!=size:
        raise HTTPException(400,"头像数据不完整")
    rows = b"".join(b"\0"+pixels[i:i+stride] for i in range(0,size,stride))
    image = board_image.png(zlib.compress(rows),AVATAR_SIZE)
    return await run_in_threadpool(replace_avatar,uid,f"/api/chat/avatar/{uid}/{uuid.uuid4().hex}",image)


@app.get("/api/chat/avatar/{uid}/{version}")
def avatar_image(uid: int, version: str):
    with SessionLocal() as session:
        row = session.query(ChatPhoto.image).join(ChatAvatar,ChatAvatar.uid==ChatPhoto.uid).filter(
            ChatPhoto.uid==uid, ChatAvatar.icon==f"/api/chat/avatar/{uid}/{version}").first()
        if not row:
            raise HTTPException(404,"头像已更换")
        return Response(row.image, media_type="image/png",headers={
            "Cache-Control":"private, no-cache","X-Content-Type-Options":"nosniff"})


def latest_other(session, uid):
    query = session.query(Message.id,Message.created_at)
    if uid:
        query = query.filter(Message.sender_id != uid)
    row = query.order_by(Message.id.desc()).first()
    return f"{row.id}/{row.created_at}" if row else ""


@app.get("/api/chat/latest")
def chat_latest(request: Request, response: Response):
    uid, _ = identity(request)
    response.headers["Cache-Control"] = "private, no-store"
    with SessionLocal() as session:
        return dict(viewer=uid,latest=latest_other(session,uid))


@app.post("/api/chat/settings")
def rename_room(request: Request, data: dict):
    uid, admin = identity(request)
    if not uid or not admin:
        raise HTTPException(403, "仅管理员可以修改群名")
    name = data.get("name")
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 30 or not name.strip().isprintable():
        raise HTTPException(400, "群名请填写 1 至 30 个可显示字符")
    with SessionLocal() as session:
        session.merge(ChatRoom(id=1, name=name.strip()))
        session.commit()
    return {"name": name.strip()}


@app.post("/api/chat/messages")
def create_message(request: Request, data: dict):
    sender_id, _ = identity(request)
    if not sender_id:
        raise HTTPException(401, "请登录后发言")
    content = data.get("content")
    if not isinstance(content, str) or not content.strip():
        raise HTTPException(400, "消息不能为空")
    content = content.strip()
    with SessionLocal() as session:

        # 查询发送者
        user = (
            session.query(User)
            .filter(User.id == sender_id)
            .first()
        )

        if not user:
            return {
                "success": False,
                "message": "用户不存在"
            }

        # 创建消息
        message = Message(
            sender_id=user.id,
            content=content
        )

        session.add(message)
        session.commit()
        session.refresh(message)

        avatar = session.get(ChatAvatar,sender_id)
        print("消息发送成功")
        print("消息ID：", message.id)

        return {
            "success": True,
            "message": "发送成功",
            "data": {
                "id": message.id,
                "sender_id": message.sender_id,
                "sender_name": user.username,
                "avatar": avatar.icon if avatar else "",
                "content": message.content,
                "created_at": message.created_at
            }
        }


@app.get("/api/chat/messages")
def get_messages(request: Request, response: Response, limit: int = 50,
                 offset: int = 0, before: int | None = None):
    uid, admin = identity(request)
    response.headers["Cache-Control"] = "private, no-store"
    limit = max(1, min(limit, 100))
    with SessionLocal() as session:
        room = session.get(ChatRoom, 1)
        latest = latest_other(session, uid)
        avatar = session.get(ChatAvatar,uid) if uid else None
        query = session.query(Message, User.username, ChatAvatar.icon).join(
            User, Message.sender_id == User.id).outerjoin(ChatAvatar, ChatAvatar.uid == User.id)
        if before is not None:
            query = query.filter(Message.id < before)
        rows = query.order_by(Message.id.desc()).offset(max(0, offset)).limit(limit + 1).all()
        messages = [
            dict(id=m.id, avatar=icon, sender_id=m.sender_id, sender_name=name,
                 content=m.content, created_at=m.created_at)
            for m, name, icon in reversed(rows[:limit])
        ]
        return dict(success=True, data=messages, total=len(messages), more=len(rows) > limit,
                    latest=latest, avatars=AVATARS, avatar=avatar.icon if avatar else "",
                    name=room.name if room else "🏀 周末打球群", viewer=uid, canRename=admin)


@app.delete("/api/chat/messages/{message_id}")
def delete_message(message_id: int, request: Request):
    user_id, _ = identity(request)
    if not user_id:
        raise HTTPException(401, "请先登录")
    with SessionLocal() as session:

        # 查询消息
        message = (
            session.query(Message)
            .filter(Message.id == message_id)
            .first()
        )

        if not message:
            return {
                "success": False,
                "message": "消息不存在"
            }

        # 检查是不是消息发送者本人
        if message.sender_id != user_id:
            return {
                "success": False,
                "message": "不能删除其他用户的消息"
            }

        # 删除消息
        session.delete(message)
        session.commit()

        print("消息删除成功")

        return {
            "success": True,
            "message": "消息删除成功"
        }


# Runtime uploads live alongside SQLite in the persistent working directory.
# Only generated previews are published. Original filenames never become paths.


TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp"}
PHOTO_ID = re.compile(r"(?:[0-9]{20}_[a-f0-9]{32}|[a-f0-9]{64})\.(?:jpg|webp)")
MAX_FILE_SIZE = 10 * 1024 * 1024


def photo_url(key):
    return f"/api/photos/preview/{key}"


@app.get("/api/photos")
def wall_photos():
    keys = sorted((p.name for p in PREVIEWS.glob("*")
                   if PHOTO_ID.fullmatch(p.name) and p.is_file() and not p.is_symlink()), reverse=True)
    return JSONResponse({"photos": [photo_url(k) for k in keys]}, headers={"Cache-Control": "no-store"})


@app.get("/api/photos/preview/{key}")
def preview_photo(key: str):
    if not PHOTO_ID.fullmatch(key):
        raise HTTPException(404)
    path = PREVIEWS / key
    if not path.is_file() or path.is_symlink():
        raise HTTPException(404)
    return FileResponse(path, media_type="image/webp" if key.endswith(".webp") else "image/jpeg", headers={
        "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Security-Policy": "default-src 'none'; sandbox",
    })


@app.post("/api/photos/upload")
def upload_photo(request: Request, file: UploadFile = File(...), preview: UploadFile = File(None)):
    owner, _ = identity(request)
    if not owner:
        raise HTTPException(401, "请先登录后上传")
    if file.content_type not in TYPES:
        raise HTTPException(400, "仅支持 JPEG、PNG、GIF、WebP")
    if not preview:
        raise HTTPException(400, "请刷新照片墙后重新上传")
    content = file.file.read(MAX_FILE_SIZE + 1)
    if not content or len(content) > MAX_FILE_SIZE:
        raise HTTPException(400, "原图不能为空或超过 10 MB")
    signatures = {"image/jpeg": content.startswith(b"\xff\xd8\xff"),
                  "image/png": content.startswith(b"\x89PNG\r\n\x1a\n"),
                  "image/gif": content.startswith((b"GIF87a", b"GIF89a")),
                  "image/webp": content[:4] == b"RIFF" and content[8:12] == b"WEBP"}
    if not signatures[file.content_type]:
        raise HTTPException(400, "图片格式不匹配")
    data = preview.file.read(1024 * 1024 + 1)
    if len(data) > 1024 * 1024:
        raise HTTPException(400, "预览图过大")
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP" and data[12:16] in (b"VP8 ", b"VP8L", b"VP8X"):
        suffix = ".webp"
    elif data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9"):
        suffix = ".jpg"
    else:
        raise HTTPException(400, "无效的预览图")
    key = datetime.now().strftime("%Y%m%d%H%M%S%f") + "_" + uuid.uuid4().hex
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    original = ORIGINALS / (key + TYPES[file.content_type])
    temp = PREVIEWS / (key + ".tmp")
    metadata = META / (key + ".json")
    try:
        with lock:
            metadata.write_text(json.dumps({"owner": owner, "name": Path(file.filename or original.name).name[:255]}))
            temp.write_bytes(data)
            original.write_bytes(content)
            temp.replace(PREVIEWS / (key + suffix))
    except OSError:
        metadata.unlink(missing_ok=True)
        temp.unlink(missing_ok=True)
        original.unlink(missing_ok=True)
        raise HTTPException(500, "照片保存失败")
    return {"success": True, "data": {"filename": original.name, "path": photo_url(key + suffix)}}


# ========================================
# AI 对话
# ========================================

assistant = ai_chat.Assistant(os.getenv("OPENAI_API_KEY","").strip(),os.getenv("DEEPSEEK_API_KEY"))


def ai_account(request: Request):
    uid, _ = identity(request)
    if not uid:
        raise HTTPException(401, "请先登录后使用 AI 助手")
    return uid


@app.get("/api/ai/quota")
def ai_status(request: Request):
    uid = ai_account(request)
    return JSONResponse(dict(**ai_quota.quota(uid),account=uid,model=assistant.model if assistant.client else None),
                        headers={"Cache-Control": "no-store"})


@app.post("/api/ai/reset")
def reset_ai(request: Request, data: dict):
    uid = ai_account(request)
    token = data.get("conversation")
    if isinstance(token,str):
        ai_chat.forget(uid,token)
    return {"success":True}


@app.post("/api/ai/chat")
def send_ai_message(request: Request, data: dict):
    uid = ai_account(request)
    message = data.get("message")
    if not isinstance(message, str) or not message.strip():
        raise HTTPException(400, "请输入有效消息")
    message = message.strip()
    if not assistant.client:
        raise HTTPException(503, "AI 服务尚未配置")
    token = data.get("conversation","")
    if not isinstance(token,str) or len(token)>64:
        raise HTTPException(400,"对话编号错误")
    if data.get("account",uid)!=uid or data.get("model",assistant.model)!=assistant.model:
        raise HTTPException(409,"账号或模型已切换，请刷新页面")
    previous = ai_chat.context(uid,token)
    day = ai_quota.quota(uid, len(message))
    try:
        reply = assistant.answer(previous,message)
    except Exception:
        ai_quota.refund(uid, day, len(message))
        raise HTTPException(502, "AI 服务暂时不可用，本次未扣字数") from None
    token = ai_chat.remember(uid,token,previous,message,reply)
    return JSONResponse(dict(success=True,message=reply,conversation=token),headers={"Cache-Control":"no-store"})


@app.get("/api/shorts")
def short_videos():
    return shorts.recommendations()


@app.get("/api/auction-listings")
def auction_snapshot():
    return JSONResponse(auction_listings.snapshot(),headers={"Cache-Control":"no-store"})
