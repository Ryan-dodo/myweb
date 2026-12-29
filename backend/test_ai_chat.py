import unittest
from unittest.mock import patch

from fastapi import HTTPException
import ai_chat


class ConversationTests(unittest.TestCase):
    def setUp(self):
        ai_chat.history.clear()

    def test_isolation_reset_and_timeout(self):
        token = ai_chat.remember(1,"",[],"hello","world")
        with self.assertRaises(HTTPException):
            ai_chat.context(2,token)
        self.assertEqual(ai_chat.context(1,token),[("hello","world")])
        with patch.object(ai_chat,"monotonic",return_value=ai_chat.monotonic()+1801):
            with self.assertRaises(HTTPException):
                ai_chat.context(1,token)
        token = ai_chat.remember(1,"",[],"hello","world")
        ai_chat.forget(1,token)
        with self.assertRaises(HTTPException):
            ai_chat.context(1,token)

    def test_history_limits(self):
        token = ""
        for i in range(8):
            token = ai_chat.remember(1,token,ai_chat.context(1,token),str(i),"ok")
        self.assertEqual(len(ai_chat.context(1,token)),5)
        token = ai_chat.remember(1,token,ai_chat.context(1,token),"last","a"*6000)
        self.assertEqual(len(ai_chat.context(1,token)[0][1]),3996)

    @patch("ai_chat.OpenAI")
    def test_openai(self, client):
        bot = ai_chat.Assistant("test","legacy")
        call = client.return_value.responses.create
        call.return_value.output_text = "可乐"
        self.assertEqual(bot.answer([("我的狗叫可乐","知道了")],"它叫什么？"),"可乐")
        params = call.call_args.kwargs
        self.assertEqual(params["model"],"gpt-6.2-sol")
        self.assertEqual(params["reasoning"],{"effort":"low"})
        self.assertFalse(params["store"])
        self.assertEqual([m["role"] for m in params["input"]],["user","assistant","user"])

    @patch("ai_chat.OpenAI")
    def test_existing_provider(self, client):
        bot = ai_chat.Assistant("","legacy")
        call = client.return_value.chat.completions.create
        bot.answer([("hi","hello")],"again")
        self.assertEqual(call.call_args.kwargs["messages"][2],{"role":"assistant","content":"hello"})
