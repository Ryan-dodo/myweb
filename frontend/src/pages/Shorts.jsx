import {useEffect,useRef,useState} from "react";
import BackButton from "../components/BackButton";
import "./shorts.css";

// BV metadata from YifeiShi0076/bilibili_popular (weekly picks, 10–180s).
import archive from "./shortArchive.json";

// Bilibili redirects mobile players from player.bilibili.com to www.bilibili.com.
// A bare "autoplay" permission only delegates to the original iframe origin.
const playerOrigins="https://player.bilibili.com https://www.bilibili.com";
const permissions=["autoplay","fullscreen","picture-in-picture"]
  .map(feature=>feature+" "+playerOrigins).join("; ");

function shuffle(ids){
  for(let i=ids.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [ids[i],ids[j]]=[ids[j],ids[i]];
  }
  return ids;
}
const key="shorts-bv-v1";
const valid=id=>typeof id==="string"&&/^BV[a-zA-Z0-9]{10}$/.test(id);
function load(){
  try{
    return [...new Set(JSON.parse(localStorage.getItem(key)).filter(valid))].slice(0,50);
  }catch{return []}
}

export default function Shorts(){
  const [saved,setSaved]=useState(load);
  const [index,select]=useState(0);
  const [error,warn]=useState("");
  const [list,setList]=useState(()=>shuffle(Object.keys(archive)));
  const [live,setLive]=useState({});
  const recentFeed=useRef([]);
  const [controls,setControls]=useState(false);
  const [temporary,temp]=useState(false);
  const dialog=useRef(null),touch=useRef(null);
  const title=list[index], label=id=>live[id]||archive[id]||id;
  const furthest=useRef(0);
  useEffect(()=>{
    const controller=new AbortController();
    async function refresh(){
      if(document.hidden)return;
      try{
        const res=await fetch("/api/shorts",{signal:controller.signal});
        if(!res.ok)return;
        const data=await res.json();
        const ids=shuffle(Object.keys(data).filter(id=>valid(id)&&typeof data[id]==="string"));
        if(!ids.length)return;
        recentFeed.current=ids;
        setLive(old=>({...old,...data}));
        const start=furthest.current+1;
        setList(old=>{
          const seen=new Set(old);
          const next=old.slice();
          let at=start;
          for(const id of ids)if(!seen.has(id)){
            next.splice(at,0,id);
            at+=3;
          }
          return next;
        });
      }catch{/* The bundled feed works without the recommendation service. */}
    }
    refresh();
    const timer=setInterval(refresh,3600000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
  },[]);
  function go(n){
    if(n<0)return;
    setControls(false);
    if(n>=list.length){
      const history=list.slice(-80);
      const recent=new Set(history);
      const pool=new Set([...Object.keys(archive),...recentFeed.current]);
      setList([...history,...shuffle([...pool].filter(id=>!recent.has(id)))]);
      n=history.length;
      furthest.current=n;
    }
    furthest.current=Math.max(furthest.current,n);
    select(n);
  }
  function openVideo(id){
    const next=list.indexOf(id);
    if(next<0){
      setList(old=>[...old.slice(0,index+1),id,...old.slice(index+1)]);
      furthest.current++;
      setControls(false);
      select(index+1);
    }else go(next);
    dialog.current.close();
  }
  function store(ids){
    setSaved(ids);
    try{localStorage.setItem(key,JSON.stringify(ids));temp(false)}catch{temp(true)}
  }
  function add(e){
    e.preventDefault();
    const input=e.currentTarget.elements.address.value.trim();
    const id=input.match(/^(?:https?:\/\/(?:(?:www|m)\.)?bilibili\.com\/video\/)?(BV[a-zA-Z0-9]{10})(?:[/?#].*)?$/)?.[1];
    if(!id)return warn("请填写 BV 号或完整的 bilibili.com/video/BV 链接。短链接请先在浏览器展开。");
    if(!saved.includes(id)&&saved.length>=50)return warn("已保存 50 条，请先移除一条。");
    store([id,...saved.filter(item=>item!==id)]);
    openVideo(id);
    e.currentTarget.reset();
  }
  function remove(id){
    const rest=saved.filter(item=>item!==id);
    store(rest);
    warn("");
  }
  useEffect(()=>{
    function arrows(e){
      if(dialog.current.open||!["ArrowUp","ArrowDown"].includes(e.key))return;
      e.preventDefault();
      go(index+(e.key==="ArrowUp"?-1:1));
    }
    window.addEventListener("keydown",arrows);
    return ()=>window.removeEventListener("keydown",arrows);
  });
  const gestures={
    onTouchStart(e){touch.current=e.touches.length===1?e.touches[0]:null},
    onTouchCancel(){touch.current=null},
    onTouchEnd(e){
      const start=touch.current,end=e.changedTouches[0];
      touch.current=null;
      if(!start)return;
      const dy=end.clientY-start.clientY;
      if(Math.abs(dy)>45&&Math.abs(dy)>Math.abs(end.clientX-start.clientX)){
        if(e.cancelable)e.preventDefault();
        go(index+(dy<0?1:-1));
      }else if(e.target.classList.contains("clip-swipe")&&Math.abs(dy)<10&&Math.abs(end.clientX-start.clientX)<10){
        setControls(true);
      }
    }
  };
  return <main className="clips">
    <header><BackButton/><h1>短视频</h1>
      <button onClick={()=>{warn("");dialog.current.showModal()}}>＋ 播放列表</button>
    </header>
    <div className="clip-stage" {...gestures}>
      <iframe key={title} title={label(title)} loading="eager" allow={permissions}
        referrerPolicy="strict-origin-when-cross-origin"
        src={"https://player.bilibili.com/player.html?bvid="+title+"&page=1&autoplay=1&muted=1&danmaku=0"}/>
      {!controls&&<button className="clip-swipe" aria-label="操作播放器" onClick={()=>setControls(true)}/>}
    </div>
    <footer {...gestures}>
      <div aria-live="polite"><small>{live[title]?"每小时推荐":archive[title]?"B 站精选":"我的视频"}</small>
        <h2>{label(title)}</h2>
        <a target="_blank" rel="noopener noreferrer" href={"https://www.bilibili.com/video/"+title}>在 B 站打开 ↗</a>
      </div>
      <button disabled={!index} aria-label="上一条" onClick={()=>go(index-1)}>↑</button>
      <button aria-label="下一条" onClick={()=>go(index+1)}>↓</button>
    </footer>
    <button className="clip-mode" onClick={()=>setControls(!controls)}>
      {controls?"点此恢复全屏滑动 · 也可在底栏滑动":"上下滑切换 · 静音自动播放 · 点此操作播放器"}
    </button>
    {temporary&&<small>浏览器未允许保存，列表仅本次有效。</small>}
    <dialog ref={dialog} aria-label="播放列表">
      <header><h2>播放列表</h2><button aria-label="关闭" onClick={()=>dialog.current.close()}>×</button></header>
      <form onSubmit={add}>
        <input name="address" aria-label="B 站链接或 BV 号" placeholder="粘贴 B 站完整链接或 BV 号" required maxLength={1500}/>
        <button>添加</button>
      </form>
      {error&&<p role="alert">{error}</p>}
      <p>自选视频保存在当前浏览器，下方同时展示附近推荐。选择 B 站视频时会加载官方播放器，部分视频需要在原站观看。</p>
      <ol>{[...new Set([...saved,...list.slice(Math.max(0,index-4),index+11)])].map((item,i)=><li key={item}>
        <button aria-current={item===title} onClick={()=>openVideo(item)}>{item===title?"▶":i+1} &nbsp; {label(item)}</button>
        {saved.includes(item)&&<button onClick={()=>remove(item)}>移除</button>}
      </li>)}</ol>
      <a target="_blank" rel="noopener noreferrer" href="https://www.bilibili.com/v/popular/all/">去 B 站发现更多视频 ↗</a>
    </dialog>
  </main>;
}
