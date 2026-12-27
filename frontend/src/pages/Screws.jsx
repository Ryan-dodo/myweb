import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowLeftOutlined, QuestionCircleOutlined, ReloadOutlined } from "@ant-design/icons";
import { available, capacity, colors, newGame, positions, take } from "./screwGame";
import "./screws.css";

const tones = ["#ff5366","#4296ff","#ffcc31","#36df9a","#b482ff","#ff8732"];
const tone = c => ({"--tone": tones[c]});
const slots = [0,1,2];
const percent = n => n / 3.6 + "%";

function Screw({color}) {
  return <span className="bolt-head" style={tone(color)} aria-hidden="true" />;
}

function Tray({box}) {
  return <div className="bolt-case" style={tone(box?.color)} aria-label={box ? colors[box.color]+"色螺丝盒" : "已收齐"}>
    <strong>{box ? colors[box.color]+"色盒" : "已收齐"}</strong>
    <div>{slots.map(i => <span className="bolt-slot" key={i}>
      {box && i < box.count && <Screw color={box.color} />}
    </span>)}</div>
  </div>;
}

export default function Screws() {
  const [start,setStart] = useState(() => newGame());
  const [game,setGame] = useState(start);
  const [panel,setPanel] = useState("");
  const queue = useRef(new Map());
  const screen = useRef(null);
  const left = game.paint.length-game.removed.size;
  const danger = game.idle.length === capacity-1;

  function reset(next) {
    if (queue.current.size) return;
    const fresh = next ? newGame(game.level + 1) : start;
    setStart(fresh);
    setGame(fresh);
    setPanel("");
  }

  async function remove(event,bolt,poses) {
    const pending = queue.current;
    if (panel || !available(game,bolt,poses) || pending.has(bolt.id)) return;
    const button = event.currentTarget;
    // Validate against the geometry at tap time, even if the animation queue is busy.
    pending.set(bolt.id, {bolt, button, poses});
    if (pending.size > 1) {
      button.dataset.queued = "true";
      return;
    }

    // Keep the active bolt in the map to deduplicate taps throughout its flight.
    let board = game;
    try {
      for (const item of pending.values()) {
        if (!screen.current || board.result) break;
        delete item.button.dataset.queued;
        if (available(board,item.bolt,item.poses)) {
          board = await playMove(board,item.bolt,item.button,item.poses);
        }
        pending.delete(item.bolt.id);
      }
    } finally {
      for (const item of pending.values()) delete item.button.dataset.queued;
      pending.clear();
    }
  }

  async function playMove(game,bolt,button,poses) {
    const frames = [];
    const index = game.boxes.findIndex(box => box?.color === game.paint[bolt.id]);
    const fast = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = screen.current;
    const targetSlot = (index,count) => index < 0
      ? root.querySelectorAll(".bolt-idle .bolt-slot")[count]
      : root.querySelectorAll(".bolt-case")[index].querySelectorAll(".bolt-slot")[count];
    const pause = ms => new Promise(resolve => setTimeout(resolve, fast ? 0 : ms));
    async function transfer(head, target) {
      const from = head.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const fly = head.cloneNode(true);
      Object.assign(fly.style,{position:"fixed",left:from.left+"px",top:from.top+"px",
        width:from.width+"px",height:from.height+"px",zIndex:50});
      root.append(fly);
      head.hidden = true;
      const dx = to.left-from.left+(to.width-from.width)/2;
      const dy = to.top-from.top+(to.height-from.height)/2;
      await fly.animate([
        {transform:"rotate(0deg)"},
        {transform:"scale(1.16) rotate(-160deg)",offset:0.32},
        {transform:"translate("+dx+"px,"+dy+"px) scale("+to.width/from.width+") rotate(-400deg)"}
      ],{duration:fast ? 1 : queue.current.size > 1 ? 150 : 300,easing:"ease-in"}).finished.catch(()=>{});
      fly.remove();
    }
    await transfer(button.firstElementChild, index >= 0
      ? targetSlot(index,game.boxes[index].count)
      : targetSlot(-1,game.idle.length));
    if (!screen.current) return;
    const next = take(game,bolt,frames,performance.now(),poses);
    const first = frames.shift();
    if (!fast) {
      let current = first;
      for (const frame of frames) {
        setGame({...next,boxes:current.boxes,idle:current.idle,result:null});
        await pause(current.boxes.some(box => box?.count === 3) ? 260 : 130);
        if (!screen.current) return;
        if (frame.match !== undefined) {
          const head = targetSlot(-1,frame.match).firstElementChild;
          if (head) {
            await transfer(head,targetSlot(frame.index,current.boxes[frame.index].count));
            head.hidden = false;
          }
        }
        current = frame;
      }
      if (next.result) {
        setGame({...next,result:null});
        await pause(next.result === "won" ? 900 : 320);
      }
    }
    // The next flight must target slots from the newly rendered boxes.
    if (screen.current) flushSync(() => setGame(next));
    return next;
  }

  return <main className="bolt-page" ref={screen}>
    <section className="bolt-machine">
      <nav>
        <Link to="/guide" aria-label="返回导航"><ArrowLeftOutlined /></Link>
        <h1>拆螺丝</h1>
        <button aria-label="玩法说明" onClick={()=>!queue.current.size && setPanel("help")}><QuestionCircleOutlined /></button>
        <button aria-label="重新开始" onClick={()=>!queue.current.size && setPanel("restart")}><ReloadOutlined /></button>
      </nav>
      <div className="bolt-status">
        <b>第 {game.level} 关</b>
        <progress value={game.removed.size} max={game.paint.length} />
        <span>剩余 {left} 颗</span>
      </div>
      <div className="bolt-cases">
        {game.boxes.map((box,i)=><Tray box={box} key={i+"-"+box?.color} />)}
      </div>
      <div className={"bolt-idle"+(danger ? " danger" : "")}>
        <b>闲置区</b>
        {Array.from({length:capacity},(_,i)=><span key={i} className="bolt-slot">
          {i<game.idle.length && <Screw color={game.idle[i]} />}
        </span>)}
        <small>{game.idle.length}/{capacity}</small>
      </div>
      <Board key={game.level} game={game} panel={panel} remove={remove} />
      <p role="status">{danger ? "只剩 1 个空位，优先拆盒子对应的颜色" : "点击露出的螺丝 · 同色装满 3 颗自动换盒"}</p>
    </section>
    {(panel || game.result) && <div className="bolt-overlay">
      <section role="dialog" aria-modal="true" aria-labelledby="bolt-title">
        <h2 id="bolt-title">{game.result==="won"?"全部拆完！":game.result?"闲置区已满":panel==="help"?"玩法说明":"重新开始？"}</h2>
        <p>{game.result==="won"?"所有螺丝都已收好，挑战下一关吧。":game.result?"本局结束。再试一次，先收集盒子对应的颜色。":
          panel==="help"?"点击没有被遮挡的螺丝，只剩一颗时部件会绕它摆动，拆空后会掉落。同色螺丝装满 3 颗后换盒。没有对应盒子的螺丝会暂存，匹配新盒时自动转入。闲置区放满 5 颗就会失败。":"本关将恢复到初始布局。"}</p>
        {!game.result && <button onClick={()=>setPanel("")}>继续游戏</button>}
        {(game.result || panel==="restart") && <button onClick={()=>reset(game.result==="won")}>{game.result==="won"?"下一关":"重新挑战"}</button>}
      </section>
    </div>}
  </main>;
}

function Board({game,panel,remove}) {
  const [time,setTime] = useState(0);
  const poses=positions(game,time);
  useLayoutEffect(() => {
    let frame;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
    const end=game.motion.filter(Boolean).reduce((latest,m)=>Math.max(latest,m.start+(m.free?1200:5000)),0);
    function tick(now) {
      setTime(reduced ? Infinity : now);
      if (!reduced && now<end) frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[game.motion]);
  return (
      <div className="bolt-board" key={game.level}>
        {game.plates.map((p,i)=>{
          const pose = poses[i];
          if (pose.gone) return null;
          const polygon = p.vertices && "polygon("+p.vertices.map(([x,y]) =>
            (50+x*100/p.w)+"% "+(50+y*100/p.h)+"%").join(",")+")";
          return <div key={i} className="bolt-plate" data-plate={i}
            style={{left:percent(p.x-p.w/2),top:percent(p.y-p.h/2),width:percent(p.w),height:percent(p.h),
              transform:"translate("+((pose.x-p.x)*100/p.w)+"%,"+((pose.y-p.y)*100/p.h)+"%) rotate("+pose.angle+"rad)",
              "--tint":p.tint}}>
            <div className="bolt-material" style={{clipPath:polygon,borderRadius:polygon?0:p.radius/3.6+"cqw"}}>
              {polygon && <svg viewBox="0 0 100 100" aria-hidden="true">
                <polygon points={p.vertices.map(([x,y])=>[50+x*100/p.w,50+y*100/p.h].join(",")).join(" ")}
                  fill="none" stroke="#ffffffaa" strokeWidth="4"/>
              </svg>}
            </div>
          {p.bolts.map(b=>{
            const color=game.paint[b.id];
            const empty=game.removed.has(b.id);
            const blocked=!available(game,b,poses);
            return <div className="bolt-hole" key={b.id} style={{
              left:50+(b.x-p.x)*100/p.w+"%",top:50+(b.y-p.y)*100/p.h+"%"}}>
              {!empty && <button disabled={blocked || !!panel} data-bolt={b.id}
                aria-label={colors[color]+"色螺丝"+(blocked?"，已遮挡":"")}
                onClick={e=>remove(e,b,poses)}><Screw color={color} /></button>}
            </div>;
          })}
        </div>;})}
      </div>
  );
}
