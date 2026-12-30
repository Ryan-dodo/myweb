import {useEffect,useRef,useState} from "react";
import BackButton from "../components/BackButton";
import "./shorts.css";

const originals=["山谷归鸟","月下孤帆","雪落松林"];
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
  const [failed,fail]=useState(false);
  const [temporary,temp]=useState(false);
  const dialog=useRef(null),touch=useRef(null),video=useRef(null);
  const list=[...originals,...saved],title=list[index],external=valid(title);
  function go(n){
    fail(false);
    select((n+list.length)%list.length);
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
    select(originals.length);
    fail(false);
    e.currentTarget.reset();
    dialog.current.close();
  }
  function remove(id){
    const rest=saved.filter(item=>item!==id);
    store(rest);
    select(title===id?0:[...originals,...rest].indexOf(title));
    warn("");
  }
  useEffect(()=>{
    function arrows(e){
      if(dialog.current.open||!["ArrowUp","ArrowDown"].includes(e.key))return;
      e.preventDefault();
      fail(false);
      select(i=>(i+saved.length+originals.length+(e.key==="ArrowUp"?-1:1))%(saved.length+originals.length));
    }
    const pause=()=>{if(document.hidden)video.current?.pause()};
    window.addEventListener("keydown",arrows);
    document.addEventListener("visibilitychange",pause);
    return ()=>{window.removeEventListener("keydown",arrows);document.removeEventListener("visibilitychange",pause)};
  },[saved.length]);
  return <main className="clips">
    <header><BackButton/><h1>短视频</h1>
      <button onClick={()=>{warn("");dialog.current.showModal()}}>＋ 播放列表</button>
    </header>
    <div className="clip-stage" onTouchStart={e=>{touch.current=e.touches[0].clientY}}
      onTouchEnd={e=>{
        if(touch.current===null)return;
        const dy=e.changedTouches[0].clientY-touch.current;
        touch.current=null;
        if(Math.abs(dy)>55)go(index+(dy<0?1:-1));
      }}>
      {external?<iframe key={title} title={title} allowFullScreen allow="fullscreen; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        src={"https://player.bilibili.com/player.html?bvid="+title+"&page=1&autoplay=0"}/>:
        failed?<p>视频暂时无法播放，请切换下一条。</p>:
        <video key={title} ref={video} src={"/media-clips/"+index+".mp4"} aria-label={title}
          controls muted playsInline autoPlay onEnded={()=>{if(!dialog.current.open)go(index+1)}} onError={()=>fail(true)}/>}
    </div>
    <footer>
      <div aria-live="polite"><small>{index+1} / {list.length} &nbsp; {external?"哔哩哔哩":"原创 · 12 秒"}</small>
        <h2>{title}</h2>
        {external?<a target="_blank" rel="noopener noreferrer" href={"https://www.bilibili.com/video/"+title}>在 B 站打开 ↗</a>:<small>上下滑动切换短片</small>}
      </div>
      <button aria-label="上一条" onClick={()=>go(index-1)}>↑</button>
      <button aria-label="下一条" onClick={()=>go(index+1)}>↓</button>
    </footer>
    {temporary&&<small>浏览器未允许保存，列表仅本次有效。</small>}
    <dialog ref={dialog} aria-label="播放列表">
      <header><h2>播放列表</h2><button aria-label="关闭" onClick={()=>dialog.current.close()}>×</button></header>
      <form onSubmit={add}>
        <input name="address" aria-label="B 站链接或 BV 号" placeholder="粘贴 B 站完整链接或 BV 号" required maxLength={1500}/>
        <button>添加</button>
      </form>
      {error&&<p role="alert">{error}</p>}
      <p>列表保存在当前浏览器。选择 B 站视频时会加载官方播放器，部分视频需要在原站观看。</p>
      <ol>{list.map((item,i)=><li key={item}>
        <button aria-current={i===index} onClick={()=>{go(i);dialog.current.close()}}>{i===index?"▶":i+1} &nbsp; {item}</button>
        {valid(item)&&<button onClick={()=>remove(item)}>移除</button>}
      </li>)}</ol>
      <a target="_blank" rel="noopener noreferrer" href="https://www.bilibili.com/v/popular/all/">去 B 站发现更多视频 ↗</a>
    </dialog>
  </main>;
}
