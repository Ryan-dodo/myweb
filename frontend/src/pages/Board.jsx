import {useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import "./board.css";

const colors=["#18263e","#536af5","#19adab","#65bc54","#ffbe35","#fc7746","#ed4767","#9955d9"];
const storageKey="shared-board-pending-v1";
const key=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");

function paint(ctx,{color,width,points}){
  ctx.lineWidth=width;
  ctx.lineJoin=ctx.lineCap="round";
  ctx.fillStyle=ctx.strokeStyle=color;
  ctx.beginPath();
  if(points.length===1){
    ctx.arc(...points[0],width/2,0,Math.PI*2);
    ctx.fill();
  }else{
    ctx.moveTo(...points[0]);
    for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
    ctx.stroke();
  }
}

function connect(canvas,status){
  const base=document.createElement("canvas");
  base.width=base.height=1024;
  const ctx=canvas.getContext("2d"), saved=base.getContext("2d");
  saved.fillStyle="#fff";
  saved.fillRect(0,0,1024,1024);
  let queue=[],current=null,pointer=null,seq=0,closed=false,reading=false,sending=false;
  let failed=false,offline=false,ready=false,retry,again=false;
  try { queue=JSON.parse(sessionStorage.getItem(storageKey)||"[]"); } catch { queue=[]; }
  // A reload may have interrupted an acknowledgement. The server deduplicates retries.
  for(const stroke of queue) delete stroke.sent;
  function persist(){
    try { sessionStorage.setItem(storageKey,JSON.stringify(queue)); } catch { /* in-memory retries */ }
  }
  function report(){
    if(!closed) status(failed?"保存失败 · 自动重试中":offline?"同步中断 · 正在重连":!ready?"正在同步画布…":
      current?"绘制中":queue.length?"正在保存…":"已同步");
  }
  function redraw(){
    ctx.drawImage(base,0,0);
    for(const s of queue)paint(ctx,s);
    if(current)paint(ctx,current);
  }
  async function pull(){
    if(closed)return;
    if(reading){again=true;return}
    reading=true;
    try {
      do {
        again=false;
        const res=await fetch("/api/board?after="+seq,{cache:"no-store",signal:timeout()});
        if(!res.ok)throw Error();
        const snapshot=Number(res.headers.get("X-Board-Sequence"));
        if(snapshot>seq){
          const url=URL.createObjectURL(await res.blob());
          try{
            const image=new Image();
            await new Promise((resolve,reject)=>{
              image.onload=resolve;
              image.onerror=reject;
              image.src=url;
            });
            if(closed)return;
            saved.drawImage(image,0,0);
            seq=snapshot;
            queue=queue.filter(q=>!q.sent||q.sent>seq);
            persist();
            redraw();
          }finally{URL.revokeObjectURL(url)}
          again=true;
          continue;
        }
        const rows=await res.json();
        if(closed)return;
        for(const [id,s] of rows){
          paint(saved,s);
          seq=id;
          queue=queue.filter(q=>q.key!==s.key);
        }
        if(rows.length){persist();redraw()}
        if(rows.length===128)again=true;
        else ready=true;
        offline=false;
      }while(again);
    }catch{offline=true}
    finally{reading=false;report()}
  }
  function timeout(){
    const c=new AbortController();
    setTimeout(()=>c.abort(),12000);
    return c.signal;
  }
  async function push(){
    if(closed||sending)return;
    clearTimeout(retry);
    sending=true;
    try{
      let s;
      while(!closed&&(s=queue.find(q=>!q.sent))){
        const res=await fetch("/api/board",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify(s),keepalive:true,signal:timeout()});
        if(!res.ok)throw Error();
        const {id}=await res.json();
        if(closed)return;
        s.sent=id;
        if(id<=seq){
          queue=queue.filter(q=>q.key!==s.key);
          persist();
          redraw();
        }
        failed=false;
        void pull();
      }
    }catch{failed=true;retry=setTimeout(push,4000)}
    finally{sending=false;report()}
  }
  function finish(){
    if(!current)return;
    queue.push(current);
    current=null;
    pointer=null;
    persist();
    void push();
    report();
  }
  function point(e){
    const r=canvas.getBoundingClientRect();
    const unit=v=>Math.min(1024,Math.max(0,Math.round(v*1024)));
    return [unit((e.clientX-r.left)/r.width),unit((e.clientY-r.top)/r.height)];
  }
  function start(e,color,width){
    if(current||e.button!==0||!ready)return;
    pointer=e.pointerId;
    canvas.setPointerCapture(pointer);
    current={color,width,key:key(),points:[point(e)]};
    paint(ctx,current);
    report();
  }
  function move(e){
    if(!current||e.pointerId!==pointer)return;
    const p=point(e),prev=current.points[current.points.length-1];
    if(p[0]===prev[0]&&p[1]===prev[1])return;
    paint(ctx,{...current,points:[prev,p]});
    current.points.push(p);
    if(current.points.length===256){
      const old=current;
      finish();
      pointer=e.pointerId;
      current={...old,key:key(),points:[p]};
    }
  }
  redraw();
  void pull();
  void push();
  const timer=setInterval(()=>{if(!document.hidden)void pull()},2000);
  window.addEventListener("pagehide",finish);
  return {start,move,end(e){if(e.pointerId===pointer)finish()},close(){
    finish();closed=true;
    clearInterval(timer);clearTimeout(retry);
    window.removeEventListener("pagehide",finish);
  }};
}

export default function Board(){
  const canvas=useRef(),session=useRef();
  const [color,setColor]=useState(colors[0]),[erase,setErase]=useState(false);
  const [pen,setPen]=useState(10),[rubber,setRubber]=useState(36);
  const [size,setSize]=erase?[rubber,setRubber]:[pen,setPen];
  const [status,setStatus]=useState("正在同步画布…");
  useEffect(()=>{
    const board=connect(canvas.current,setStatus);
    session.current=board;
    return ()=>board.close();
  },[]);
  return <main className="shared-board"><section>
    <header><Link to="/guide">‹ 导航</Link><h1>自由画板</h1><small>{status}</small></header>
    <canvas width="1024" height="1024" ref={canvas} aria-label="公共画布"
      onPointerDown={e=>session.current.start(e,erase?"#ffffff":color,size)}
      onPointerMove={e=>session.current.move(e)}
      onPointerUp={e=>{session.current.move(e);session.current.end(e)}}
      onPointerCancel={e=>session.current.end(e)} onLostPointerCapture={e=>session.current.end(e)}/>
    <footer>
      <div>{colors.map((c,i)=><button key={c} aria-label={["墨蓝","蓝","青","绿","黄","橙","红","紫"][i]}
        style={{background:c}} aria-pressed={!erase&&color===c}
        onClick={()=>{setColor(c);setErase(false)}}/>)}</div>
      <div><button aria-pressed={!erase} onClick={()=>setErase(false)}>✎ 画笔</button>
        <button aria-pressed={erase} onClick={()=>setErase(true)}>橡皮擦</button>
        <input aria-label="粗细" type="range" min="2" max="64" value={size} onChange={e=>setSize(+e.target.value)}/>
        <span>{size}</span>
      </div>
    </footer>
    <p>大家共用一张画布 · 绘画和擦除都会自动保存</p>
  </section></main>;
}
