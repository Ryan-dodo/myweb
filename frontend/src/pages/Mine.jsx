import {useCallback,useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import "./mine.css";

function Cat({level}){
  const coat=["#ffa44e","#bcb0fe","#76d5cf","#ff908a","#fff3cc"][(level-1)%5];
  return <svg viewBox="0 0 100 88" aria-hidden="true">
    <g stroke="#412a36" strokeWidth="3" strokeLinejoin="round">
      <path fill={coat} d="M12 45 9 13 36 28H64L91 13 88 45Q102 82 50 82T12 45Z"/>
      <path fill="#fff1cd" stroke="none" d="M24 63Q50 45 76 63Q76 79 50 79T24 63"/>
      <path fill="#ffbd30" d="M18 32Q19 5 50 5T82 32H88Q96 39 85 41H15Q4 39 12 32Z"/>
      <circle cx="50" cy="24" r="13" fill="#975334"/><circle cx="50" cy="24" r="8" fill="#fff7a7"/>
      <path d="M44 63Q46 69 50 63Q54 69 56 63M48 60H52" fill="none" strokeLinecap="round"/>
    </g>
    {[31,69].map(x=><g key={x}><ellipse cx={x} cy="53" rx="4" ry="6" fill="#382231"/><circle cx={x-1} cy="51" r="1.6" fill="white"/><ellipse cx={x} cy="63" rx="6" ry="3" fill="#f57970"/></g>)}
  </svg>;
}
const clock=s=>[Math.floor(s/60),s%60].map(n=>String(n).padStart(2,"0")).join(":");

export default function Mine(){
  const [data,setData]=useState(null),[error,setError]=useState("");
  const [now,setNow]=useState(0),[pick,setPick]=useState(null),[panel,setPanel]=useState("");
  const lock=useRef(false),drag=useRef(null),offset=useRef(0);
  const send=useCallback(async(action="view",args={})=>{
    if(lock.current){if(action!=="view")setError("正在同步，请稍后重试");return}
    lock.current=true;
    try{
      const res=await fetch("/api/mine",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...args}),signal:globalThis.AbortSignal?.timeout?.(12000)});
      const d=await res.json();
      if(!res.ok)throw Error(d.detail||"暂时无法进入矿场");
      offset.current=d.now-Date.now()/1000;
      setNow(d.now);setData(d);setError("");
    }catch(e){setError(e.message)}
    finally{lock.current=false}
  },[]);
  useEffect(()=>{
    const wake=()=>{if(!document.hidden)send()};
    const initial=setTimeout(wake,0);
    const timer=setInterval(()=>setNow(Math.floor(Date.now()/1000+offset.current)),1000);
    document.addEventListener("visibilitychange",wake);
    return ()=>{clearTimeout(initial);clearInterval(timer);document.removeEventListener("visibilitychange",wake)};
  },[send]);
  const payday=data&&(Math.floor(data.now/3600)+1)*3600;
  useEffect(()=>{
    if(data&&!error&&now>=Math.min(payday,data.hire||Infinity)&&!document.hidden){const id=setTimeout(()=>send(),0);return ()=>clearTimeout(id)}
  },[now,data,payday,error,send]);
  function select(i,j){
    if(i==null||i===j){setPick(pick===j?null:j);return}
    if(data.slots[i]!==data.slots[j]){setPick(j);return}
    setPick(null);
    send("merge",{source:i,target:j,revision:data.revision});
  }
  function move(e){
    const d=drag.current;
    if(d?.id!==e.pointerId)return;
    const x=e.clientX-d.x,y=e.clientY-d.y;
    if(Math.hypot(x,y)>6)d.moved=true;
    if(d.moved)e.currentTarget.firstChild.style.transform="translate("+x+"px,"+y+"px)";
  }
  function end(e,i){
    if(drag.current?.id!==e.pointerId)return;
    const d=drag.current;drag.current=null;
    e.currentTarget.firstChild.style.transform="";
    if(e.type==="pointercancel")return;
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-cat]");
    if(!d.moved)select(pick,i);
    else if(hit&&Number(hit.dataset.cat)!==i)select(i,Number(hit.dataset.cat));
  }
  const help=panel==="help"||data&&!data.learned&&!panel;
  return <main className="mine"><div className="shaft">
    <header><Link to="/guide" aria-label="返回导航">‹</Link><strong>灵宠矿场</strong><button onClick={()=>setPanel("help")}>玩法</button></header>
    {error?<p role="alert">{error} {error==="请先登录"?<Link to="/">登录</Link>:<button onClick={()=>send()}>刷新</button>}</p>:!data&&<p>正在点亮矿灯…</p>}
    {data&&<>
      <section className="ore"><small>矿场金币</small><div>🪙 {data.coins.toLocaleString()}</div>
        <b>+{data.rate} 金币 / 小时</b> · 下次出金 {clock(Math.max(0,payday-now))}
        <aside><Cat level={Math.max(...data.slots)}/></aside>
      </section>
      <nav><button onClick={()=>setPanel("coins")}>🏆 金币榜</button><button onClick={()=>setPanel("level")}>🏅 矿工等级榜</button></nav>
      {help&&<article><b>第一课 · 合并小猫</b><p>把一只小猫拖到同等级伙伴身上，或依次点两只。两只 Lv.1 合成 Lv.2，每小时产量从 2 增至 3 金币。</p>
        <p>每分钟招募一只，满员暂停。整点统一出金，离线照常。矿场金币与农场分开，可逐格扩建至 32 格。</p>
        <button onClick={()=>{setPanel("");if(!data.learned)send("learn",{revision:data.revision})}}>知道了</button></article>}
      {["coins","level"].includes(panel)&&<article><button style={{float:"right"}} onClick={()=>setPanel("")}>收起</button><b>{panel==="coins"?"金币":"最高矿工等级"}榜</b>
        <p>北京时间每日 00:00 更新前 20 名</p>
        {!data.board[panel].length&&"等待首次午夜结算"}
        {data.board[panel].map((p,i)=><p key={i}>{i+1}. {p.name} <b style={{float:"right"}}>{panel==="level"?"Lv.":""}{p[panel]}</b></p>)}</article>}
      <div className="shift"><b>矿工 {data.slots.filter(Boolean).length} / {data.slots.length}</b>
        <span>{data.hire?"招募倒计时 "+clock(Math.max(0,data.hire-now)):"已满员 · 招募暂停"}</span></div>
      <div className="pits">{data.slots.map((lv,i)=>lv?
        <button key={i} data-cat={i} aria-label={i+1+"号 Lv."+lv+" 每小时"+(2**lv-1)+"金币"}
          className={pick===i?"picked":(pick!=null&&lv===data.slots[pick])||(!data.learned&&i<2)?"match":""}
          onPointerDown={e=>{if(e.isPrimary&&e.button===0){drag.current={id:e.pointerId,x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId)}}}
          onPointerMove={move} onPointerCancel={e=>end(e,i)} onPointerUp={e=>end(e,i)}
          onClick={e=>{if(!e.detail)select(pick,i)}}><Cat level={lv}/>Lv.{lv}</button>
        :<div key={i}>＋</div>)}</div>
      <p>{pick==null?"拖动或点选两只同级矿工进行合并":"Lv."+data.slots[pick]+" · 每小时 "+(2**data.slots[pick]-1)+" 金币 · 请选择同级伙伴"}</p>
      <button className="expand" disabled={!data.cost||data.coins<data.cost} onClick={()=>send("expand",{revision:data.revision})}>{data.cost?"扩建 1 格　🪙 "+data.cost:"矿场已全部扩建"}</button>
    </>}
  </div></main>;
}
