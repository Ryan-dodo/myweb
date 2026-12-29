"""Short-lived, per-account chat context. No prompts stored in the database."""
from collections import OrderedDict
from secrets import token_urlsafe
from threading import Lock
from time import monotonic

from fastapi import HTTPException
from openai import OpenAI

TTL = 1800
MAX_CHATS = 256
MAX_ROUNDS = 5
MAX_CHARS = 4000
SYSTEM = "你是网站的 AI 助手。默认使用简体中文，回答清晰简洁。"
history = OrderedDict()
lock = Lock()


def prune():
    cutoff = monotonic() - TTL
    while history and next(iter(history.values()))[0] <= cutoff:
        history.popitem(last=False)


def context(uid, token):
    if not token:
        return []
    with lock:
        prune()
        entry = history.get((uid,token))
        if not entry:
            raise HTTPException(409, "上下文已过期，请点击新对话后重新发送")
        return entry[1]


def remember(uid, token, previous, question, reply):
    token = token or token_urlsafe(24)
    rounds = (previous + [(question,reply)])[-MAX_ROUNDS:]
    while len(rounds)>1 and sum(len(q)+len(a) for q,a in rounds)>MAX_CHARS:
        rounds.pop(0)
    q,a = rounds[-1]
    rounds[-1] = (q,a[:MAX_CHARS-len(q)])
    with lock:
        prune()
        history[uid,token] = (monotonic(),rounds)
        history.move_to_end((uid,token))
        if len(history)>MAX_CHATS:
            history.popitem(last=False)
    return token


def forget(uid,token):
    with lock:
        history.pop((uid,token),None)


class Assistant:
    def __init__(self, openai_key, deepseek_key):
        self.openai = bool(openai_key)
        self.model = "gpt-6.2-sol" if self.openai else "deepseek-flash"
        url = "https://api.openai.com/v1" if self.openai else "https://api.deepseek.com"
        key = openai_key or deepseek_key
        self.client = OpenAI(api_key=key, base_url=url, max_retries=0, timeout=50) if key else None

    def answer(self, previous, message):
        messages = []
        for question,reply in previous:
            messages.extend([{"role":"user","content":question},{"role":"assistant","content":reply}])
        messages.append({"role":"user","content":message})
        if self.openai:
            response = self.client.responses.create(
                model=self.model, instructions=SYSTEM, input=messages, store=False,
                reasoning={"effort":"low"}, max_output_tokens=1536,
            )
            reply = response.output_text
        else:
            response = self.client.chat.completions.create(
                model=self.model, messages=[{"role":"system","content":SYSTEM},*messages],
                max_tokens=1024, reasoning_effort="high",
                extra_body={"thinking":{"type":"enabled"}}, stream=False,
            )
            reply = response.choices[0].message.content
        if not reply or not reply.strip():
            raise ValueError("Empty AI reply")
        return reply
