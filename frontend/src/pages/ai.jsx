
import { useCallback, useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";

import api from "@/api/axios";

import "./ai.css";


export default function AI() {

  const navigate = useNavigate();

  const [quota, setQuota] = useState(null);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const version = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++version.current;
    try {
      const data = await api.get("/api/ai/quota");
      if (id !== version.current) return;
      if (!Number.isInteger(data.remaining)) throw Error();
      setQuota(data);
      setWait(data.cooldown);
    } catch (err) {
      if (id === version.current) setQuota(err.response?.status === 401 ? "guest" : "offline");
    }
  }, []);

  useEffect(() => {
    const onFocus = () => refresh();
    onFocus();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  useEffect(() => {
    if (!quota?.resetIn) return;
    const timer = setTimeout(refresh, quota.resetIn * 1000);
    return () => clearTimeout(timer);
  }, [quota, refresh]);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(n => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const [inputValue, setInputValue] = useState("");

  const [messages, setMessages] = useState([
    {
      id: 1,
      role: "ai",
      content: "你好，我是 AI 助手。有什么可以帮助你的吗（暂不支持上下文）？",
    },
  ]);

  const [loading, setLoading] = useState(false);


  // =========================
  // 消息底部引用
  // =========================

  const messagesEndRef = useRef(null);


  // =========================
  // 自动滚动到底部
  // =========================

  useEffect(() => {

    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });

  }, [messages, loading]);


  // =========================
  // 发送消息
  // =========================

  const text = inputValue.trim();
  const count = Array.from(text).length;
  const canSend = !loading && !wait && count > 0 && count <= quota?.remaining;

  const handleSend = async () => {
    if (!canSend) return;
    setError("");
    setLoading(true);
    setWait(10);
    const id = Date.now();
    setMessages(prev => [...prev, { id, role: "user", content: text }]);
    setInputValue("");
    try {
      const data = await api.post("/api/ai/chat", { message: text }, { timeout: 120000 });
      if (!data.success) throw Error();
      setMessages(prev => [...prev, { id: id + 1, role: "ai", content: data.message }]);
    } catch (err) {
      setMessages(prev => prev.filter(item => item.id !== id));
      setInputValue(text);
      setError(err.response?.data?.detail || "请求失败，请稍后重试");
    } finally {
      await refresh();
      setLoading(false);
    }
  };

  const handleKeyDown = (event) => {

    // Enter 发送
    // Shift + Enter 换行

    if (
      event.key === "Enter" &&
      !event.shiftKey && !event.nativeEvent.isComposing
    ) {

      event.preventDefault();

      handleSend();

    }
  };


  return (
    <div className="ai-page">

      {/* =================================
          背景
      ================================= */}

      <div className="ai-glow ai-glow-1" />
      <div className="ai-glow ai-glow-2" />
      <div className="ai-glow ai-glow-3" />


      {/* =================================
          顶部导航
      ================================= */}

      <header className="ai-header">

        <button
          className="ai-back-button"
          onClick={() => navigate("/guide")}
        >
          ←
          <span>返回</span>
        </button>


        <div className="ai-title">

          <div className="ai-title-icon">
            🤖
          </div>

          <div>
            <h1>AI 助手</h1>

            <p>
              Intelligent AI Assistant
            </p>
          </div>

        </div>

      </header>


      {/* =================================
          主聊天区域
      ================================= */}

      <main className="ai-main">

        <div className="ai-chat-panel">


          {/* =================================
              消息
          ================================= */}

          <div className="ai-messages">

            {messages.map((item) => (

              <div
                key={item.id}
                className={`ai-message-row ${
                  item.role === "user"
                    ? "user-message"
                    : "ai-message"
                }`}
              >

                {/* AI头像 */}

                {item.role === "ai" && (
                  <div className="message-avatar ai-avatar">
                    🤖
                  </div>
                )}


                <div className="message-content">

                  <div className="message-name">
                    {item.role === "user"
                      ? "你"
                      : "AI 助手"}
                  </div>

                  <div className="message-bubble">
                    {item.content}
                  </div>

                </div>


                {/* 用户头像 */}

                {item.role === "user" && (
                  <div className="message-avatar user-avatar">
                    👤
                  </div>
                )}

              </div>

            ))}


            {/* AI 思考状态 */}

            {loading && (

              <div className="ai-message-row ai-message">

                <div className="message-avatar ai-avatar">
                  🤖
                </div>

                <div className="message-content">

                  <div className="message-name">
                    AI 助手
                  </div>

                  <div className="message-bubble ai-loading">

                    <span className="loading-dot" />
                    <span className="loading-dot" />
                    <span className="loading-dot" />

                  </div>

                </div>

              </div>

            )}


            <div ref={messagesEndRef} />

          </div>


          {/* =================================
              输入框
          ================================= */}

          <div className="ai-input-area">

            <textarea
              value={inputValue}
              onChange={(event) =>
                setInputValue(event.target.value)
              }
              onKeyDown={handleKeyDown}
              placeholder="输入你想问 AI 的内容..."
              disabled={loading || !Number.isInteger(quota?.remaining)}
              rows={1}
            />

            <button
              className="ai-send-button"
              onClick={handleSend}
              disabled={!canSend}
            >
              {loading ? "思考中…" : wait ? wait + " 秒" : "发送"}
            </button>

          </div>


          <div className="ai-input-tip">
            {quota === "guest" ? <button onClick={() => navigate("/?next=ai")}>登录后使用 AI 助手</button>
              : quota === "offline" ? <button onClick={refresh}>额度加载失败，点击重试</button>
              : !quota ? "正在获取额度…" : <>
                今日剩余 {quota.remaining} / {quota.limit} 字
                {count > 0 && <span className={count > quota.remaining ? "ai-over" : ""}> · 本次 {count} 字{count > quota.remaining && "，超出额度"}</span>}
                <br />每 10 秒可发送一次 · 北京时间 00:00 重置
              </>}
            {error && <div className="ai-over" role="alert">{error}</div>}
          </div>

        </div>

      </main>

    </div>
  );
}

