import {useGameAudio} from "./useGameAudio";
import GameSound from "./GameSound";
import ScrewArt from "./ScrewArt";
import BackButton from "../components/BackButton";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { covers, poseAt } from "./platePhysics";
import { paintPlate } from "./plateTexture";
import { QuestionCircleOutlined, ReloadOutlined } from "@ant-design/icons";
import { capacity, colors, levelSpec, newGame, positions, take } from "./screwGame";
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

const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));

function flyTo(root,head,target) {
  const from = head.getBoundingClientRect(), to = target.getBoundingClientRect();
  // Rotated bounding boxes are wider than the circular screw.
  const size = head.offsetWidth;
  const x = from.left+from.width/2, y = from.top+from.height/2;
  const dx = to.left+to.width/2-x, dy = to.top+to.height/2-y;
  const fly = head.cloneNode(true);
  Object.assign(fly.style,{position:"fixed",left:x-size/2+"px",top:y-size/2+"px",
    width:size+"px",height:size+"px",zIndex:50});
  root.append(fly);
  const animation = fly.animate([
    {transform:"translate(0,0) scale(1) rotate(0deg)"},
    {transform:"translate("+dx*.24+"px,"+(dy*.24-12)+"px) scale(1.14) rotate(-120deg)",offset:.3},
    {transform:"translate("+dx+"px,"+dy+"px) scale("+to.width/size+") rotate(-360deg)"}
  ],{duration:210,easing:"ease-out"});
  return animation.finished.catch(()=>{}).then(()=>fly.remove());
}

function DizzyBolt() {
  return <svg className="bolt-dizzy" viewBox="0 0 148 116" aria-hidden="true">
    <g fill="#ffcd55">
      <path d="M16 18l3 9 9 3-9 3-3 9-3-9-9-3 9-3zM126 5l3 9 9 3-9 3-3 9-3-9-9-3 9-3z"/>
      <path d="M134 66l2 6 7 2-7 2-2 7-2-7-6-2 6-2z"/>
    </g>
    <g transform="rotate(-10 74 60)">
      <path fill="#de773d" d="M49 15h50l24 46-24 46H49L25 61z"/>
      <path fill="#ffbd40" stroke="#ffe78a" strokeWidth="3" d="M49 10h50l24 43-24 43H49L25 53z"/>
      <circle cx="55" cy="45" r="14" fill="white"/>
      <circle cx="90" cy="43" r="17" fill="white"/>
      <g stroke="#332544" strokeWidth="5" strokeLinecap="round" fill="none">
        <path d="M49 39l12 12m0-12L49 51"/>
        <path d="M90 43c-5 4-7-6 1-6 10 0 9 15-2 15-14 0-14-21 2-21" strokeWidth="3.5"/>
        <path d="M55 68q22 7 37-5"/>
      </g>
      <path d="M71 72l4 10c5 13 23 4 17-8l-4-8z" fill="#ff6082" stroke="#332544" strokeWidth="3"/>
      <path d="M80 70l3 7" stroke="#b43860" strokeWidth="2"/>
    </g>
  </svg>;
}

async function checkpoint(win){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8000);
  try{
    const response=await fetch("/api/screws",{
      cache:"no-store",signal:controller.signal,
      ...(win?{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify(win)}:{})
    });
    if(!response.ok)throw Error(response.status===401?"请登录原账号后重试":"进度同步失败");
    const data=await response.json();
    if(!Number.isSafeInteger(data.level)||data.level<1)throw Error("进度读取失败");
    return data;
  }finally{clearTimeout(timer)}
}

export default function Screws(){
  const [profile,setProfile]=useState(null);
  const [failed,fail]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    let active=true;
    checkpoint().then(data=>{if(active)setProfile(data)}).catch(()=>{if(active)fail(true)});
    return ()=>{active=false};
  },[attempt]);
  if(!profile)return <main className="bolt-page"><div className="bolt-loading">
    <BackButton />
    {failed?<><p>暂时无法读取关卡</p>
      <button onClick={()=>{fail(false);retry(n=>n+1)}}>重试</button>
      <button onClick={()=>setProfile({uid:null,level:1})}>游客试玩</button></>:<p>正在读取关卡…</p>}
  </div></main>;
  return <Machine profile={profile}/>;
}

function Levels({saved,game,close,choose}) {
  const [page,show]=useState(Math.floor((game.level-1)/12));
  const last=Math.floor((saved-1)/12);
  return <section className="bolt-levels" role="dialog" aria-modal="true" aria-label="选择关卡">
    <h2>选择关卡</h2>
    <p>已通过 {saved-1} 关 · 当前解锁至第 {saved} 关</p>
    <div className="bolt-grid">
      {Array.from({length:12},(_,i)=>{
        const n=page*12+i+1, spec=levelSpec(n);
        return <button key={n} disabled={n>saved} aria-current={n===game.level?"step":undefined}
          onClick={()=>{
            if(n===game.level&&!game.result)return close();
            if(!game.result&&game.removed.size&&!window.confirm("切换关卡会重置本局，已解锁的进度会保留。继续吗？"))return;
            choose(n);
          }}>
          <b>{n} · {spec.name}</b>
          <small>{n>saved?"未解锁":(n===saved?"挑战":"✓")+" · "+spec.count*3+" 颗"}</small>
        </button>;
      })}
    </div>
    <footer>
      <button disabled={!page} onClick={()=>show(page-1)}>上一页</button>
      <button onClick={close}>返回</button>
      <button disabled={page>=last} onClick={()=>show(page+1)}>下一页</button>
    </footer>
  </section>;
}

function Machine({profile}) {
  const audio=useGameAudio("screws"), {play}=audio;
  const [start,setStart] = useState(() => newGame(profile.level));
  const [saved,setSaved]=useState(profile.level);
  const [error,setError]=useState("");
  const streak=useRef(null);
  const [combo,setCombo]=useState(null);
  useEffect(()=>{
    if(!combo)return;
    const timer=setTimeout(()=>setCombo(null),1000);
    return ()=>clearTimeout(timer);
  },[combo]);
  const [cheer,praise]=useState(null);
  useEffect(()=>{
    if(!cheer)return;
    const timer=setTimeout(()=>praise(null),1750);
    return ()=>clearTimeout(timer);
  },[cheer]);
  const save=useCallback(async level=>{
    setError("");
    if(level<saved)return;
    if(!profile.uid){setSaved(level+1);return}
    try{
      const data=await checkpoint({uid:profile.uid,level});
      setSaved(data.level);
    }catch(e){setError(e.message==="请登录原账号后重试"?e.message:"关卡未保存，请重试")}
  },[profile.uid,saved]);
  const [game,setGame] = useState(start);
  const [panel,setPanel] = useState("");
  // Reserve slots synchronously. Only the tray presentation waits for arrivals.
  const current = useRef(start);
  const receipts = useRef(Promise.resolve());
  const pending = useRef(0);
  const [tray,setTray] = useState(start);
  const screen = useRef(null);
  const left = game.paint.length-game.removed.size;
  const danger = game.idle.length === capacity-1;

  function reset(level) {
    if (pending.current) return;
    if(level>saved||level<1)return;
    const fresh = level===start.level ? start : newGame(level);
    setError("");
    praise(null);
    streak.current=null;
    setCombo(null);
    current.current = fresh;
    setStart(fresh);
    setTray(fresh);
    setGame(fresh);
    setPanel("");
  }

  const remove = useCallback((event,bolt,poses)=>{
    const board = current.current;
    const frames = [];
    const now = document.timeline.currentTime ?? event.timeStamp;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = take(board,bolt,frames,now,poses,!reduced);
    if (next === board) return;
    const at=performance.now(), last=streak.current;
    streak.current={at,count:last && at-last.at<=1000 ? last.count+1 : 1};
    setCombo(streak.current.count>=2 ? streak.current : null);
    current.current = next;
    if(next.result==="won")void save(board.level);
    const full=frames.some(f=>f.boxes.some(b=>b?.count===3));
    play(next.result || (full?"box":next.fallen.size>board.fallen.size?"fall":"twist"),streak.current.count);
    const rescued=board.idle.length===capacity-1&&full;
    const cleared=board.idle.length>0&&!next.idle.length;
    if(rescued||cleared)praise({id:next.removed.size,text:rescued&&cleared?"极限翻盘，闲置区全清！":
      rescued?"只差一格就满了，漂亮救场！":"闲置区清空，干得漂亮！"});
    if (reduced && !pending.current) {
      setGame(next);
      setTray(next);
      if (next.result) setPanel("result");
      return;
    }

    const root = screen.current;
    const slot = (index,count) => index < 0
      ? root.querySelectorAll(".bolt-idle .bolt-slot")[count]
      : root.querySelectorAll(".bolt-case")[index].querySelectorAll(".bolt-slot")[count];
    const index = board.boxes.findIndex(box => box?.color === board.paint[bolt.id]);
    const destination = slot(index,index < 0 ? board.idle.length : board.boxes[index].count);
    const arrival = flyTo(root,event.currentTarget.firstElementChild,destination);
    pending.current++;
    setGame(next);

    // Concurrent flights may finish out of order. Apply their snapshots in tap order.
    receipts.current = receipts.current.then(async()=>{
      await arrival;
      if (!screen.current) return;
      for (let i=1;i<frames.length && pending.current===1;i++) {
        const previous = frames[i-1], frame = frames[i];
        setTray(previous);
        await pause(previous.boxes.some(box=>box?.count===3) ? 130 : 45);
        if (!screen.current || pending.current>1) break;
        if (frame.match !== undefined) {
          const head = slot(-1,frame.match).firstElementChild;
          if (head) {
            const move = flyTo(root,head,slot(frame.index,previous.boxes[frame.index].count));
            head.hidden = true;
            await move;
            head.hidden = false;
            if (!screen.current) return;
          }
        }
      }
      setTray(next);
      if (next.result) {
        await pause(next.result==="won" ? 650 : 120);
        if (screen.current) setPanel("result");
      }
    }).finally(()=>{ pending.current--; });
  },[save,play]);

  return <main className="bolt-page" ref={screen} {...audio.events}>
    <section className="bolt-machine">
      <nav>
        <BackButton />
        <h1>拆螺丝</h1>
        <GameSound audio={audio}/>
        <button className="bolt-select" onClick={()=>!pending.current&&setPanel("levels")}>选关</button>
        <button aria-label="玩法说明" onClick={()=>!pending.current && setPanel("help")}><QuestionCircleOutlined /></button>
        <button aria-label="重新开始" onClick={()=>!pending.current && setPanel("restart")}><ReloadOutlined /></button>
      </nav>
      <div className="bolt-status">
        <b>第 {game.level} 关</b><span>{levelSpec(game.level).name}</span>
        <progress value={game.removed.size} max={game.paint.length} />
        <span>剩余 {left} 颗</span>
      </div>
      <div className="bolt-cases">
        {tray.boxes.map((box,i)=><Tray box={box} key={i+"-"+box?.color} />)}
      </div>
      <div className={"bolt-idle"+(danger ? " danger" : "")}>
        <b>闲置区</b>
        {Array.from({length:capacity},(_,i)=><span key={i} className="bolt-slot">
          {i<tray.idle.length && <Screw color={tray.idle[i]} />}
        </span>)}
        <small>{game.idle.length}/{capacity}</small>
      </div>
      <Board key={game.level} game={game} panel={panel} remove={remove} />
      <p role="status">{danger ? "只剩 1 个空位，优先拆盒子对应的颜色" : "点击露出的螺丝 · 同色装满 3 颗自动换盒"}</p>
    </section>
    {combo&&!panel&&<div className="bolt-combo" role="status" key={"combo-"+combo.count}>
      <strong>{combo.count}</strong> 连击 · {combo.count>=10?"势不可挡":combo.count>=5?"手速惊人":"漂亮"}
    </div>}
    {cheer&&<div role="status" className="bolt-cheer" key={cheer.id}>★ {cheer.text}</div>}
    {panel && <div className="bolt-overlay">
      {panel==="levels"?<Levels game={game} saved={saved} choose={reset}
        close={()=>setPanel(game.result?"result":"")}/>:game.result==="won"?<ScrewArt play={play} level={game.level}
        notice={!profile.uid?"游客模式 · 登录后可保存关卡":error||(saved>game.level?"已保存至第 "+saved+" 关":"正在保存关卡…")}
        retry={error?()=>save(game.level):null}
        next={saved>game.level?()=>reset(game.level+1):null}/>:
      <section className={game.result==="lost"?"bolt-lost":undefined} role="dialog" aria-modal="true" aria-labelledby="bolt-title">
        {game.result==="lost" && <>
          <DizzyBolt />
          <div className="bolt-score">第 {game.level} 关 · 已拆 {game.removed.size} / {game.paint.length} 颗</div>
        </>}
        <h2 id="bolt-title">{game.result?"闲置区已满":panel==="help"?"玩法说明":"重新开始？"}</h2>
        <p>{game.result?"挤不下啦，我的螺丝都晕了！":
          panel==="help"?"点击没有被遮挡的螺丝，随着零件掉落，深层零件会逐批出现。通过当前关解锁下一关，可随时选关重玩。只剩一颗时部件会绕它摆动，撞到同层零件会弹开，拆空后会掉落。同色螺丝装满 3 颗后换盒。没有对应盒子的螺丝会暂存，匹配新盒时自动转入。闲置区放满 5 颗就会失败。通关后可长按发射螺丝拼画。登录账号自动保存关卡，游客进度仅限本次游玩。":"本关将恢复到初始布局。"}</p>
        {game.result && <button onClick={()=>setPanel("levels")}>选关</button>}
        {!game.result && <button onClick={()=>setPanel("")}>继续游戏</button>}
        {(game.result || panel==="restart") && <button onClick={()=>reset(game.level)}>重新挑战</button>}
      </section>}
    </div>}
  </main>;
}

// The compositor runs each plate independently. Changing another plate or tray
// never restarts an existing swing. Use the physics clock for both drawing and hits.
function Plate({plate:p, motion, index, children}) {
  const element = useRef(null);
  useLayoutEffect(() => {
    if (!motion) return;
    const node = element.current;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = motion.end ? motion.end-motion.start : motion.free ? 1200 : 5000;
    const frames = Math.ceil(duration*.06);
    const transform = pose => motion.free
      ? `translate(${(pose.x-p.x)*100/p.w}%,${(pose.y-p.y)*100/p.h}%) rotate(${pose.angle}rad)`
      : `rotate(${pose.angle}rad)`;
    const origin = motion.free ? "50% 50%" :
      `${50-motion.dx*100/p.w}% ${50-motion.dy*100/p.h}%`;
    node.style.transformOrigin = origin;
    if (reduced) {
      if (motion.free) node.hidden = true;
      else node.style.transform = transform(poseAt(p,motion));
    } else {
      const keyframes = Array.from({length:frames+1},(_,i) => {
        const time = motion.start + Math.min(duration-0.01,duration*i/frames);
        return { transform:transform(poseAt(p,motion,time)) };
      });
      const animation = node.animate(keyframes,{duration,fill:"both"});
      animation.startTime = motion.start;
      animation.onfinish = () => {
        if (motion.free) node.hidden = true;
        else node.style.transform = transform(poseAt(p,motion));
        animation.cancel();
      };
      return () => {
        animation.onfinish = null;
        animation.cancel();
        node.hidden = false;
        node.style.transform = "";
        node.style.transformOrigin = "";
      };
    }
    return () => {
      node.hidden = false;
      node.style.transform = "";
      node.style.transformOrigin = "";
    };
  },[motion,p]);

  const texture = useRef(null);
  useLayoutEffect(()=>paintPlate(texture.current,p),[p]);
  return <div ref={element} className="bolt-plate" data-plate={index}
    style={{left:percent(p.x-p.w/2),top:percent(p.y-p.h/2),width:percent(p.w),height:percent(p.h)}}>
    <div className={p.reveal ? "bolt-face bolt-reveal" : "bolt-face"} style={{transform:`rotate(${p.angle}rad)`}}>
      <canvas ref={texture} className="bolt-material" aria-hidden="true" />
      {children}
    </div>
  </div>;
}

const Board = memo(function Board({game,panel,remove}) {
  const board = useRef(null);
  const {motion,removed,fallen,result,plates,paint,bolts} = game;
  useLayoutEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const targets = Array.from(board.current.querySelectorAll("[data-bolt]"), button => {
      const bolt = bolts.find(b => b.id === Number(button.dataset.bolt));
      return {button,bolt,label:colors[paint[bolt.id]]+"色螺丝"};
    });
    let frame;
    const state = {motion,removed,fallen,result,plates};
    // A fixed plate blocks the same bolts until the next move. Recheck only
    // potential hits from the plates still swinging or falling.
    let watching, lastMoving = -1;
    function tick(now) {
      const poses = positions(state,reduced ? Infinity : now);
      const moving = [];
      for (let i=0;i<poses.length;i++) if (poses[i].moving) moving.push(i);
      if (moving.length !== lastMoving) {
        lastMoving = moving.length;
        watching = targets.filter(({button,bolt,label})=>{
          const fixed = result || poses.some((pose,i)=>i>bolt.plate && !pose.moving && covers(plates[i],pose,bolt));
          if (fixed) update(button,label,true);
          return !fixed;
        });
      }
      for (const {button,bolt,label} of watching) {
        update(button,label,moving.some(i=>i>bolt.plate && covers(plates[i],poses[i],bolt)));
      }
      if (moving.length) frame=requestAnimationFrame(tick);
    }
    function update(button,label,blocked) {
      if (button.disabled !== blocked) {
        button.disabled = blocked;
        button.setAttribute("aria-label",label+(blocked?"，已遮挡":""));
      }
    }
    tick(document.timeline.currentTime ?? performance.now());
    return () => cancelAnimationFrame(frame);
  },[motion,removed,fallen,result,plates,paint,bolts]);

  function tap(event,bolt) {
    if (panel) return;
    const now = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? Infinity : document.timeline.currentTime ?? event.timeStamp;
    remove(event,bolt,positions(game,now));
  }

  return <div className="bolt-board" ref={board} inert={!!panel}>
    {plates.map((p,i) => p.reveal <= fallen.size && <Plate key={i} plate={p} motion={motion[i]} index={i}>
      {p.bolts.map(b => <div className="bolt-hole" key={b.id} style={{
        left:b.left+"%",top:b.top+"%"}}>
        {!removed.has(b.id) && <button data-bolt={b.id} aria-label={colors[paint[b.id]]+"色螺丝"}
          onClick={e=>tap(e,b)}><Screw color={paint[b.id]} /></button>}
      </div>)}
    </Plate>)}
  </div>;
});
