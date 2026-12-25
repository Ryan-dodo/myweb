import json
from gallery import router, start_session, identity, lock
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
from openai import OpenAI
from database import (
    init_database,
    create_user,
    get_user_by_id,
    get_user_by_username,
    get_all_users,
    verify_login,
    update_invite_code,
    update_password,
    delete_user_by_username,
    SessionLocal,
    User,
    Message,
)
import os
from dotenv import load_dotenv

@asynccontextmanager
async def lifespan(app):
    migrate()
    yield


app = FastAPI(lifespan=lifespan)
app.include_router(router)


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
    if not username:
        return {
            "success": False,
            "message": "账号不能为空"
        }

    if not password:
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

    # 目前先直接保存密码
    # 后面我们再加入密码哈希
    if invite_code == "A001":
        return {"success": False, "message": "管理员权限不能通过公开注册申请"}
    create_user(username,password,invite_code)

    print("注册成功")
    # print("用户ID：", user_id)

    return {
        "success": True,
        "message": "注册成功",
        # "userId": 123
    }


@app.get("/api/users")
def api_get_all_users():
    """
    获取所有用户列表
    """
    users = get_all_users()

    # 将数据库对象转换为字典列表，以便 FastAPI 能自动将其转换为 JSON
    user_list = [
        {
            "id": user.id,
            "username": user.username,
            "invite_code": user.invite_code,
            "created_at": user.created_at
        }
        for user in users
    ]

    return {
        "success": True,
        "data": user_list,
        "total": len(user_list)
    }

@app.post("/api/login")
def login(data: dict, response: Response):
    """
    用户登录
    """
    username = data.get("username")
    password = data.get("password")

    print("收到登录请求")
    print("用户名：", username)

    # 基础检查
    if not username:
        return {
            "success": False,
            "message": "账号不能为空"
        }

    if not password:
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

    start_session(response, user)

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


@app.post("/api/chat/messages")
def create_message(data: dict):
    """
    发送聊天消息
    """

    sender_id = data.get("sender_id")
    content = data.get("content")

    print("收到发送消息请求")
    print("发送者ID：", sender_id)
    print("消息内容：", content)

    # 基础检查
    if not sender_id:
        return {
            "success": False,
            "message": "用户ID不能为空"
        }

    if not content or not content.strip():
        return {
            "success": False,
            "message": "消息不能为空"
        }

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

        print("消息发送成功")
        print("消息ID：", message.id)

        return {
            "success": True,
            "message": "发送成功",
            "data": {
                "id": message.id,
                "sender_id": message.sender_id,
                "sender_name": user.username,
                "content": message.content,
                "created_at": message.created_at
            }
        }


@app.get("/api/chat/messages")
def get_messages(
    limit: int = 50,
    offset: int = 0
):
    """
    获取聊天记录

    limit:
        获取多少条消息，默认50条

    offset:
        从第几条开始，默认0
    """

    # 防止前端传入奇怪的参数
    if limit < 1:
        limit = 1

    if limit > 100:
        limit = 100

    if offset < 0:
        offset = 0

    with SessionLocal() as session:

        messages = (
            session.query(Message)
            .join(User, Message.sender_id == User.id)
            .order_by(
                Message.created_at.asc(),
                Message.id.asc()
            )
            .offset(offset)
            .limit(limit)
            .all()
        )

        message_list = []

        for message in messages:

            message_list.append({
                "id": message.id,
                "sender_id": message.sender_id,
                "sender_name": message.sender.username,
                "content": message.content,
                "created_at": message.created_at
            })

        return {
            "success": True,
            "data": message_list,
            "total": len(message_list)
        }


@app.delete("/api/chat/messages/{message_id}")
def delete_message(
    message_id: int,
    user_id: int
):
    """
    删除聊天消息

    只有发送者本人可以删除自己的消息。
    """

    print("收到删除消息请求")
    print("消息ID：", message_id)
    print("用户ID：", user_id)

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
# DeepSeek
# ========================================

DEEPSEEK_API_KEY = os.getenv("DEEPSEEK_API_KEY")

client = OpenAI(
    api_key=DEEPSEEK_API_KEY,
    base_url="https://api.deepseek.com",
)


# ========================================
# AI 对话
# ========================================

@app.post("/api/ai/chat")
def ai_chat(data: dict):

    print("收到 AI 请求")
    print("请求数据：", data)

    message = data.get("message")
    user_id = data.get("user_id")

    # 检查消息
    if not message:
        return {
            "success": False,
            "message": "消息不能为空",
        }

    print("用户ID：", user_id)
    print("用户消息：", message)


    try:

        # ========================================
        # 调用 DeepSeek
        # ========================================

        response = client.chat.completions.create(
            model="deepseek-flash",

            messages=[
                {
                    "role": "system",
                    "content": "你是一个 helpful assistant。",
                },
                {
                    "role": "user",
                    "content": message,
                },
            ],

            reasoning_effort="high",

            extra_body={
                "thinking": {
                    "type": "enabled"
                }
            },

            stream=False,
        )


        # ========================================
        # 获取 AI 回复
        # ========================================

        ai_message = (
            response
            .choices[0]
            .message
            .content
        )


        print("AI 回复：", ai_message)


        return {
            "success": True,
            "message": ai_message,
        }


    except Exception as error:

        print("DeepSeek API 调用失败：", error)

        return {
            "success": False,
            "message": "AI 服务调用失败",
        }