import BackButton from "../components/BackButton";
import {useEffect, useRef, useState} from "react";
import {useLocation} from "react-router-dom";
import "./updates.css";

export function VisitTracker(){
  const {pathname} = useLocation();
  const last = useRef(null);
  useEffect(()=>{
    const page = pathname.toLowerCase().replace(/\/+$/, "") || "/";
    if(last.current === page) return;
    last.current = page;
    if(page==="/farm")return;
    fetch("/api/activity", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({page}), keepalive:true
    }).catch(()=>{});
  },[pathname]);
  return null;
}

const clock = new Intl.DateTimeFormat("zh-CN",{
  timeZone:"Asia/Shanghai",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"
});

export default function Activity(){
  const [items,setItems] = useState([]);
  const [more,setMore] = useState(false);
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState(false);
  async function load(before){
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/api/activity"+(before?"?before="+before:""),{cache:"no-store"});
      if(!res.ok) throw Error();
      const data = await res.json();
      setItems(old=>before?[...old,...data.items]:data.items);
      setMore(data.more);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  useEffect(()=>{
    const timer = setTimeout(()=>load(), 0);
    return ()=>clearTimeout(timer);
  },[]);
  return <main className="updates activity"><section>
    <BackButton />
    <button disabled={busy} onClick={()=>load()}>刷新动态</button>
    <h1>网站动态</h1>
    <p>近 7 天 · 北京时间 · 公开可见<br/>同一账号连续访问合并显示，点击可查看明细。</p>
    {items.map(({id,ts,who,page,earlier},i)=><article key={id}>
      <time>{clock.format(ts*1000)}</time>{i===0&&<strong>最新</strong>}
      <h2><bdi>{who}</bdi> <span>访问了</span> {page}</h2>
      {earlier?.length>0&&<details>
        <summary>连续访问 {earlier.length+1} 次 · 查看此前记录</summary>
        <ol>{earlier.map(([at,module],index)=><li key={index}>
          <time>{clock.format(at*1000)}</time> {module}
        </li>)}</ol>
      </details>}
    </article>)}
    <div role="status">{busy?"加载中…":error?"读取失败，请重试":!items.length?"暂无访问记录":!more?"已显示全部记录":""}</div>
    {more&&<button disabled={busy} onClick={()=>load(items[items.length-1].id)}>加载更早的动态</button>}
  </section></main>;
}
