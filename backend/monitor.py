"""Read-only, aggregate host metrics. No caller-supplied paths or commands."""
import os
import re
import sqlite3
import subprocess
import threading
import time
from contextlib import closing
from pathlib import Path

from fastapi import APIRouter, Depends, Request, HTTPException
from fastapi.responses import JSONResponse
import gallery

router = APIRouter()
_lock = threading.Lock()
_cache = {}


def authorized(request: Request):
    uid, _ = gallery.identity(request)
    if not uid:
        raise HTTPException(401, "请先登录")
    with closing(sqlite3.connect(gallery.SESSION_DB)) as db:
        if not db.execute("SELECT 1 FROM users WHERE id=? AND invite_code='A001'", (uid,)).fetchone():
            raise HTTPException(403, "仅限 A001 成员查看")


def cached(key, seconds, collect):
    with _lock:
        deadline, value = _cache.get(key, (0, None))
        if time.monotonic() >= deadline:
            value = collect()
            _cache[key] = time.monotonic()+seconds, value
        return value


def cpu_sample():
    ticks = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
    return sum(ticks), ticks[3]+ticks[4]


def query(file, sql, args=()):
    try:
        with closing(sqlite3.connect(f"file:{file}?mode=ro", uri=True, timeout=.25)) as db:
            return db.execute(sql, args).fetchone()
    except sqlite3.Error:
        return None


def system():
    total, idle = cpu_sample()
    time.sleep(.25)
    end, free = cpu_sample()
    cpu = round(100*(1-(free-idle)/(end-total)), 1) if end>total else None
    mem = {s[0].rstrip(":"):int(s[1])*1024 for line in Path("/proc/meminfo").read_text().splitlines()
           if len(s:=line.split())>=3 and s[2]=="kB"}
    disk = os.statvfs("/")
    active = query("activity.db", "SELECT count(DISTINCT who) FROM visits WHERE ts>=? AND earlier IS NOT NULL",
                   (int(time.time())-300,))
    auction = query("auction_listings.db","SELECT status,next,(SELECT count(*) FROM lots),(SELECT max(seen) FROM lots) FROM sync")
    return dict(at=int(time.time()),cpu=cpu,cores=os.cpu_count(),load=round(os.getloadavg()[0],2),
                uptime=int(float(Path("/proc/uptime").read_text().split()[0])),
                memory=[mem["MemTotal"]-mem["MemAvailable"],mem["MemTotal"]],
                swap=[mem["SwapTotal"]-mem["SwapFree"],mem["SwapTotal"]],
                disk=[(disk.f_blocks-disk.f_bfree)*disk.f_frsize,disk.f_blocks*disk.f_frsize],
                available=disk.f_bavail*disk.f_frsize,active=active[0] if active else None,auction=auction)


def usage(path):
    try:
        if path.is_symlink():
            return 0
        if path.is_dir():
            return sum(usage(child) for child in path.iterdir())
        return path.stat().st_blocks*512
    except FileNotFoundError:
        return 0


def deployment(name, folder):
    if (Path.home()/".local/share"/folder/"paused").exists():
        return "已暂停"
    try:
        result = subprocess.run(["systemctl","--user","show",name+".timer",name+".service",
                                 "--property=ActiveState,Result,Id,ExecMainExitTimestampMonotonic"],
                                capture_output=True,text=True,timeout=1)
        if result.returncode:
            return "状态未知"
        units = [dict(line.split("=",1) for line in block.splitlines() if "=" in line)
                 for block in result.stdout.strip().split("\n\n")]
        by_id = {u["Id"]:u for u in units}
        if by_id[name+".timer"]["ActiveState"]!="active":
            return "定时器未启动"
        service=by_id[name+".service"]
        if service["ActiveState"] in ("activating","active"):
            return "检查中"
        if service["Result"]!="success":
            return "上次检查失败"
        return "上次检查成功" if int(service.get("ExecMainExitTimestampMonotonic") or 0) else "定时器运行中"
    except (OSError, KeyError, ValueError, subprocess.TimeoutExpired):
        return "状态未知"


def storage():
    dist=Path("../frontend/dist")
    dirs={"照片原图":"wall-uploads/originals","照片预览":"wall-uploads/previews",
          "照片回收站":"wall-uploads/trash","照片信息":"wall-uploads/metadata",
          "共享网盘":"shared-drive","前端页面":dist.resolve()}
    sizes={}
    for label,path in dirs.items():
        try:
            sizes[label]=usage(Path(path))
        except OSError:
            sizes[label]=None
    for label,name in [("网站主库","myweb"),("画板","board"),("网站动态","activity"),("法拍房","auction_listings")]:
        sizes[label]=sum(usage(Path(name+".db"+suffix)) for suffix in ("","-wal","-shm","-journal"))
    try:
        version=(dist/"release.txt").read_text().strip()
    except OSError:
        version=""
    return dict(sizes=sizes,version=version[:7] if re.fullmatch("[a-f0-9]{40}",version) else None,
                front=deployment("myweb-frontend","myweb-release"),
                back=deployment("myweb-api-update","myweb-api"),storageAt=int(time.time()))


@router.get("/api/monitor",dependencies=[Depends(authorized)])
def monitor():
    return JSONResponse({**cached("system",10,system),**cached("storage",120,storage)},
                        headers={"Cache-Control":"private, no-store"})
