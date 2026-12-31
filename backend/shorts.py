"""Shared, bounded metadata cache. Video playback stays on Bilibili."""
import json
import re
import threading
import time
from http.client import HTTPException
from urllib.request import urlopen

_lock = threading.Lock()
_cache = {}
_refresh = 0
_page = 1


def recommendations():
    global _refresh, _page, _cache
    if time.monotonic() < _refresh or not _lock.acquire(blocking=False):
        return _cache
    try:
        if time.monotonic() < _refresh:
            return _cache
        _refresh = time.monotonic() + 900
        url = f"https://api.bilibili.com/x/web-interface/popular?ps=50&pn={_page}"
        with urlopen(url, timeout=4) as response:
            payload = json.loads(response.read(2_000_000))
        if payload["code"] == 0:
            data = payload["data"]
            fresh = {
                v["bvid"]: v["title"][:90]
                for v in data["list"]
                if re.fullmatch(r"BV[A-Za-z0-9]{10}", v["bvid"])
                and 10 <= v["duration"] <= 180 and isinstance(v["title"], str)
            }
            _cache = dict(list((fresh | _cache).items())[:500])
            _page = 1 if data.get("no_more") or _page >= 10 else _page + 1
    except (OSError, HTTPException, ValueError, KeyError, TypeError, AttributeError):
        pass  # Keep previous results during outages.
    finally:
        _lock.release()
    return _cache
