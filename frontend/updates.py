"""Build the public feed for the exact git archive used by ops/frontend.sh."""
import json
import re
import subprocess
from pathlib import Path

history = {
    "68379ef": "灵宠最高升到 100 级，漫画山谷里新增九块可逐步开垦的连片农田。",
    "51f2286": "灵宠农场开放，领养小狗、种菜赚金币，还可以去邻居家挑战守卫。",
    "993b897": "拆螺丝加入同层零件碰撞，失败时会遇到晕头转向的小螺母。",
    "91f99e1": "螺丝可以同时飞入盒子，连续点击更流畅。",
    "5d172a9": "拆螺丝扩展到每关 66 颗，深层零件分批出现。",
    "448967c": "优化多块零件同时摆动时的流畅度。",
    "48e7dfc": "新增不同形状的零件，支持绕螺丝摆动和自由掉落。",
    "a719af1": "修复快速连点时第二颗螺丝没有响应的问题。",
    "a855a09": "拆螺丝游戏上线，集齐三颗同色螺丝完成收纳。",
    "e6b077c": "聊天室支持修改群名，改善手机端滚动体验。",
    "436d362": "尚未开放的功能会提示开发中，三秒后自动返回。",
    "f021dc4": "AI 对话增加发送间隔与每日额度，北京时间零点刷新。",
    "9e77bce": "接入网站访问统计。",
    "5a21a48": "照片墙默认开启自动重播。",
    "dd8df12": "照片墙支持自动轮播，优先展示没看过的照片。",
}
areas = {"farm":"灵宠农场","screw":"拆螺丝","guide":"导航页","photo":"照片墙",
         "dice":"摇骰子","updates":"更新日志","chat":"聊天室","files":"文件中心",
         "backend/":"后台服务","frontend/":"网站界面","ops/":"部署流程"}
rev = Path("revision.txt").read_text().strip()
# CI builds in a checkout, production builds from an archive without .git.
repo = Path.home()/"myweb" if re.fullmatch("[0-9a-f]{40}", rev) else Path("..")
if rev.startswith("$"):
    rev = "HEAD"
# Only explicitly public notes may contain free text. Never expose raw commit
# descriptions, author emails, paths or patch contents.
log = subprocess.check_output(["git","-C",str(repo),"log","--first-parent","--name-only",
    "--format=%x1e%H%x00%ct%x00%(trailers:key=Public-Note,valueonly,separator=%x20)%x00",rev],
    text=True)
items = []
for entry in log.split("\x1e")[1:]:
    sha, ts, note, paths = entry.split("\0",3)
    sections = [label for key,label in areas.items() if key in paths.lower()]
    fallback = "、".join(sections[:2] or ["网站"]) + "已更新。"
    farm = any(path.lower().startswith(("backend/farm", "frontend/src/pages/farm",
               "frontend/src/pages/valley.svg", "frontend/public/farm")) for path in paths.splitlines())
    items.append(dict(id=sha[:7], farm=farm, time=int(ts), text=note.strip() or history.get(sha[:7],fallback)))
    if sha.startswith("dd8df12"):
        break
assert items
Path("dist/updates.json").write_text(json.dumps(items,ensure_ascii=False))
