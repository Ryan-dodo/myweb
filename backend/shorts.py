"""Hourly BV metadata rotation. Playback stays on Bilibili."""
import asyncio
import json
import logging
import random
import re
from pathlib import Path
from urllib.request import urlopen

# Additional 181–240s weekly picks from YifeiShi0076/bilibili_popular.
_reserve = json.loads(Path(__file__).with_name("short_reserve.json").read_text("utf8"))
_cache = dict(random.sample(list(_reserve.items()), 60))


def recommendations():
    return _cache


def popular(page):
    url = f"https://api.bilibili.com/x/web-interface/popular?ps=50&pn={page}"
    with urlopen(url, timeout=4) as response:
        payload = json.loads(response.read(2_000_000))
    if payload["code"] != 0:
        raise ValueError("Bilibili status %s" % payload["code"])
    data = payload["data"]
    fresh = {
        v["bvid"]: v["title"][:90]
        for v in data["list"]
        if re.fullmatch(r"BV[A-Za-z0-9]{10}", v["bvid"])
        and 10 <= v["duration"] <= 180 and isinstance(v["title"], str)
    }
    return fresh, 1 if data.get("no_more") or page >= 10 else page + 1


def rotate(fresh):
    global _cache
    batch = [(k, v) for k, v in fresh.items() if k not in _cache][:12]
    available = [(k, v) for k, v in _reserve.items() if k not in _cache and k not in fresh]
    batch.extend(random.sample(available, 12 - len(batch)))
    _cache = dict(batch + list(_cache.items())[:48])


async def maintain():
    page = 1
    while True:
        deadline = asyncio.get_running_loop().time() + 3600
        try:
            fresh, page = await asyncio.to_thread(popular, page)
        except Exception as exc:
            logging.warning("Shorts using reserve: %s", exc)
            fresh = {}
        rotate(fresh)
        await asyncio.sleep(max(0, deadline - asyncio.get_running_loop().time()))
