import {useEffect,useState} from "react";
import {Link} from "react-router-dom";
import "./updates.css";

const date=new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",dateStyle:"long",timeStyle:"short"});
export default function Updates(){
  const [items,setItems]=useState(null);
  useEffect(()=>{
    fetch("/updates.json",{cache:"no-store"}).then(r=>r.json()).then(setItems).catch(()=>setItems([]));
  },[]);
  return <main className="updates"><section>
    <Link to="/guide">‹ 返回导航</Link>
    <h1>更新日志</h1>
    <p>按代码提交时间排列 · 北京时间</p>
    {!items?"正在加载…":!items.length?<button onClick={()=>location.reload()}>加载失败，点击重试</button>:
    items.map(({id,time,text},i)=><article key={id}>
      <time>{date.format(time*1000)}</time> {i===0&&<strong>最新</strong>}
      <h2>{text}</h2><code>#{id}</code>
    </article>)}
  </section></main>;
}
