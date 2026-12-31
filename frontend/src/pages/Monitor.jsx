import {useEffect,useState} from "react";
import BackButton from "../components/BackButton";
import "./monitor.css";

function bytes(n){
  if(n==null)return "未知";
  const i=n?Math.min(4,Math.floor(Math.log2(n)/10)):0;
  return Number((n/1024**i).toFixed(2))+" "+["B","KiB","MiB","GiB","TiB"][i];
}
const stamp=s=>s?new Date(s*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}):"暂无";
function Gauge({title,value,note}){
  const pct=value==null?0:Math.min(100,Math.max(0,value));
  return <article>
    <span>{title}</span><strong>{value==null?"—":pct.toFixed(1)+"%"}</strong>
    <div className="mon-bar"><i style={{width:pct+"%",background:pct>=85?"#ffb478":undefined}}/></div>
    <small>{note}</small>
  </article>;
}
function Group({title,values}){
  return <section><h2>{title}</h2><dl>{Object.entries(values).map(([key,v])=>
    <div key={key}><dt>{key}</dt><dd>{v}</dd></div>)}</dl></section>;
}
function Dashboard({data:d}){
  const [used,total]=d.disk;
  const [status,next,count,last]=d.auction||[];
  const items=Object.entries(d.sizes).sort((a,b)=>b[1]-a[1]);
  return <>
    <div className="mon-hero">
      <span>磁盘可用空间</span>
      <strong>{bytes(d.available)}</strong>
      <div className="mon-bar"><i style={{width:100*used/total+"%"}}/></div>
      <small>已用 {bytes(used)} / {bytes(total)} · {Math.round(100*used/total)}% · 总量含系统保留空间</small>
    </div>
    <div className="mon-grid">
      <Gauge title="CPU 使用率" value={d.cpu} note={d.cores+" 核 · 1 分钟负载 "+d.load}/>
      {["memory","swap"].map((k,i)=>{
        const [n,cap]=d[k];
        return <Gauge key={k} title={i?"交换空间":"内存使用率"} value={cap?100*n/cap:null} note={cap?bytes(n)+" / "+bytes(cap):"未启用"}/>;
      })}
      <article><span>近 5 分钟活跃账号</span><strong>{d.active??"—"}</strong><small>按网站访问记录去重</small></article>
    </div>
    <Group title="运行与部署" values={{
      "系统运行时间":Math.floor(d.uptime/86400)+" 天 "+Math.floor(d.uptime%86400/3600)+" 小时 "+Math.floor(d.uptime%3600/60)+" 分钟",
      "前端发布版本":d.version||"未知","前端自动部署":d.front,"后端自动部署":d.back
    }}/>
    <Group title="房天下采集" values={{"采集状态":status||"未知","累计收录":count==null?"未知":count+" 宗","最近收录":stamp(last),"下次计划":stamp(next)}}/>
    <Group title="网站存储用量" values={Object.fromEntries(items.map(([key,n])=>[key,bytes(n)]))}/>
    <p>主库包含账号、聊天、农场和拆螺丝等数据。以上仅统计列出的目录和数据库，未计入系统日志、运行依赖与历史备份。</p>
    <p>存储和部署检查于 {stamp(d.storageAt)} · 每 2 分钟更新</p>
  </>;
}
export default function Monitor(){
  const [data,setData]=useState(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(true);
  const [retry,refresh]=useState(0);
  useEffect(()=>{
    let pending=false;
    const controller=new AbortController();
    async function read(){
      if(document.hidden||pending)return;
      pending=true;
      setBusy(true);
      try{
        const res=await fetch("/api/monitor",{signal:controller.signal,cache:"no-store"});
        if(!res.ok)throw Error(res.status===401?"请先登录 A001 账号":res.status===403?"仅限 A001 成员查看":"暂时无法读取服务器状态");
        const result=await res.json();
        if(!controller.signal.aborted){setData(result);setError("")}
      }catch(e){
        if(!controller.signal.aborted){setData(null);setError(e.message)}
      }finally{
        pending=false;
        if(!controller.signal.aborted)setBusy(false);
      }
    }
    read();
    const timer=setInterval(read,15000);
    document.addEventListener("visibilitychange",read);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",read)};
  },[retry]);
  return <main className="mon"><div className="mon-wrap">
    <header><BackButton/><h1>服务器监控</h1><button disabled={busy} onClick={()=>refresh(n=>n+1)}>{busy?"读取中":"刷新"}</button></header>
    {error?<p role="alert">{error}</p>:data&&<>
      <p>北京时间 {stamp(data.at)} · 每 15 秒刷新</p>
      <Dashboard data={data}/>
    </>}
  </div></main>;
}
