import BackButton from "../components/BackButton";
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import "./comingSoon.css";

const seconds = 3;

export default function ComingSoon({ name }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [left, setLeft] = useState(seconds);
  const back = useCallback(() => {
    if (state?.fromGuide || state?.fromAccount) navigate(-1);
    else navigate("/guide", { replace: true });
  }, [navigate, state]);

  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => {
      const remaining = seconds - Math.floor((performance.now() - start) / 1000);
      if (remaining > 0) setLeft(remaining);
      else {
        clearInterval(timer);
        back();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [back]);

  return (
    <main className="coming-soon">
      <BackButton corner onBack={back} label={state?.fromAccount ? "返回个人中心" : "返回导航"} />
      <section style={{ "--duration": seconds + "s" }}>
        <svg width="76" height="76" viewBox="0 0 80 80" fill="none" aria-hidden="true">
          <circle cx="40" cy="40" r="36" stroke="#ffffff20" strokeWidth="3" />
          <circle className="soon-ring" cx="40" cy="40" r="36" pathLength="1"
            stroke="#79c0ff" strokeWidth="3" strokeLinecap="round" transform="rotate(-90 40 40)" />
          <path d="m30 32-9 8 9 8m20-16 9 8-9 8m-6-22-8 28"
            stroke="#c4dfff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div>{name}</div>
        <h1>开发中</h1>
        <p role="timer">{left} 秒后自动返回{state?.fromAccount ? "个人中心" : "导航页"}</p>
      </section>
    </main>
  );
}
