import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./dice.css";

const faces = ["", "5", "19", "159", "1379", "13579", "134679"];
const counts = [1, 2, 3, 4, 5, 6];
const initial = n => [5, 2, 6, 1, 4, 3].slice(0, n);

export default function Dice() {
  const settings = useRef(null);
  const timer = useRef(null);
  const [rolling, setRolling] = useState(false);
  const [values, setValues] = useState(() => {
    const count = Number(localStorage.getItem("dice.count"));
    return initial(counts.includes(count) ? count : 3);
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  function roll() {
    if (rolling) return;
    setRolling(true);
    const result = values.map(() => 1 + Math.floor(Math.random() * 6));
    timer.current = setTimeout(() => {
      setValues(result);
      setRolling(false);
    }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 400 : 1250);
  }

  function choose(n) {
    if (values.length !== n) setValues(initial(n));
    settings.current.close();
    localStorage.setItem("dice.count", String(n));
  }

  return <main className="dice-page">
    <nav>
      <Link to="/guide">← 返回导航</Link>
      <button disabled={rolling} onClick={() => settings.current.showModal()}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M2 7h5m5 0h10M2 17h10m5 0h5"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>
        </svg>设置
      </button>
    </nav>
    <section className="dice-table">
      <h1>摇骰子</h1>
      <div className="dice-caption">六面骰 · {values.length} 颗</div>
      <div className="dice-tray" aria-hidden="true">
        {rolling ? <div className="dice-cup">
          <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="3">
            <rect x="19" y="19" width="62" height="62" rx="12" transform="rotate(45 50 50)"/>
            {[ [50,29],[29,50],[50,50],[71,50],[50,71] ].map(([x,y]) =>
              <circle key={x+'-'+y} cx={x} cy={y} r="4" fill="currentColor"/>)}
          </svg>
        </div> : <div className="dice-group" data-count={values.length}>
          {values.map((value,i) => <div className="dice-face" data-value={value} key={i}>
            {[..."123456789"].map(p => <i key={p} style={{visibility: faces[value].includes(p) ? "visible" : "hidden"}} />)}
          </div>)}
        </div>}
      </div>
      <output aria-live="polite">{rolling ? "摇动中…" :
        <>{values.length > 1 && values.join(" + ") + " = "}<strong>{values.reduce((a,b) => a+b)}</strong> 点</>}</output>
      <button className="dice-roll" disabled={rolling} onClick={roll}>{rolling ? "摇骰中…" : "摇骰子"}</button>
    </section>
    <dialog ref={settings} aria-labelledby="dice-title" onClick={e => {
      if (e.target === settings.current) settings.current.close();
    }}>
      <section>
        <button className="dice-close" aria-label="关闭" onClick={() => settings.current.close()}>×</button>
        <h2 id="dice-title">骰子数量</h2>
        <div className="dice-options">{counts.map(n =>
          <button key={n} aria-pressed={values.length === n} onClick={() => choose(n)}>{n} 颗</button>)}</div>
      </section>
    </dialog>
  </main>;
}
