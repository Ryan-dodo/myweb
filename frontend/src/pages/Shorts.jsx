import {useEffect,useRef,useState} from "react";
import BackButton from "../components/BackButton";
import "./shorts.css";

const picks={
  BV1YW421X7Vd:"不开火的拌饭小菜",
  BV1Zm22YJEEV:"村里的老人游乐园",
  BV1nr22YsEBM:"猫房子里的地下城",
  BV1a4421S77P:"邮政最后一公里",
  BV1gS411P7DW:"给猫房子做个地下停车场",
  BV1WR66YfEPH:"载人飞剑计划",
  BV1eFrTYHE3o:"我捏了一年的泥巴",
  BV19fctecEh3:"在 iPad 上滴墨水",
  BV1AMPuePEgy:"画一画齐白石的虾",
  BV1NkRBYcEKw:"这个汉堡是假的",
  BV1KqZRYJEpz:"春日限定的童年美味",
  BV1nqX6YsEtd:"用白砂糖做牛蛙",
  BV1MeQSYsEtq:"打工机器人来到诊所",
  BV1a473zLExH:"折纸直升机",
};
function shuffle(){
  const ids=Object.keys(picks);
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
  const [originals]=useState(shuffle);
  const [temporary,temp]=useState(false);
  const dialog=useRef(null),touch=useRef(null);
  const list=[...originals.filter(id=>!saved.includes(id)),...saved],title=list[index];
  function go(n){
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
    select(originals.filter(item=>item!==id&&!saved.includes(item)).length);
    e.currentTarget.reset();
    dialog.current.close();
  }
  function remove(id){
    const rest=saved.filter(item=>item!==id);
    store(rest);
    select(title===id?0:[...originals.filter(item=>!rest.includes(item)),...rest].indexOf(title));
    warn("");
  }
  useEffect(()=>{
    function arrows(e){
      if(dialog.current.open||!["ArrowUp","ArrowDown"].includes(e.key))return;
      e.preventDefault();
      select(i=>(i+list.length+(e.key==="ArrowUp"?-1:1))%(list.length));
    }
    window.addEventListener("keydown",arrows);
    return ()=>window.removeEventListener("keydown",arrows);
  },[list.length]);
  return <main className="clips">
    <header><BackButton/><h1>短视频</h1>
      <button onClick={()=>{warn("");dialog.current.showModal()}}>＋ 播放列表</button>
    </header>
    <div className="clip-stage">
      <iframe key={title} title={picks[title]||title} allowFullScreen allow="autoplay; fullscreen; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        src={"https://player.bilibili.com/player.html?bvid="+title+"&page=1&autoplay=1&muted=1&danmaku=0"}/>
    </div>
    <footer onTouchStart={e=>{touch.current=e.touches[0].clientY}}
      onTouchEnd={e=>{
        if(touch.current===null)return;
        const dy=e.changedTouches[0].clientY-touch.current;
        touch.current=null;
        if(Math.abs(dy)>55)go(index+(dy<0?1:-1));
      }}>
      <div aria-live="polite"><small>{index+1} / {list.length} · B 站随机播放</small>
        <h2>{picks[title]||title}</h2>
        <a target="_blank" rel="noopener noreferrer" href={"https://www.bilibili.com/video/"+title}>在 B 站打开 ↗</a>
      </div>
      <button aria-label="上一条" onClick={()=>go(index-1)}>↑</button>
      <button aria-label="下一条" onClick={()=>go(index+1)}>↓</button>
    </footer>
    <small>在底栏上下滑动切换 · 未自动播放时请轻点播放器</small>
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
        <button aria-current={i===index} onClick={()=>{go(i);dialog.current.close()}}>{i===index?"▶":i+1} &nbsp; {picks[item]||item}</button>
        {saved.includes(item)&&<button onClick={()=>remove(item)}>移除</button>}
      </li>)}</ol>
      <a target="_blank" rel="noopener noreferrer" href="https://www.bilibili.com/v/popular/all/">去 B 站发现更多视频 ↗</a>
    </dialog>
  </main>;
}
