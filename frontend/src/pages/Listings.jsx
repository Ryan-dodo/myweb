import Trends from "./Trends";
import {useEffect,useState} from "react";
import {bands} from "./areaBands";
import {kinds,localTime,months,stats} from "./auctionStats";

const fmt=n=>n==null?"—":n.toLocaleString("zh-CN");
const percent=n=>n==null?"—":(100*n).toFixed(1)+"%";
function remaining(seconds){
  const minutes=Math.ceil(seconds/60);
  return minutes<60?minutes+" 分钟":(minutes>=1440?Math.floor(minutes/1440)+" 天 ":"")+Math.floor(minutes%1440/60)+" 小时 "+minutes%60+" 分钟";
}
export default function Listings(){
  const [data,setData]=useState(null);
  const [failed,fail]=useState(false);
  const [now,tick]=useState(()=>Date.now()/1000);
  const [region,setRegion]=useState("南山");
  const [kind,filter]=useState("");
  const [band,choose]=useState(-1);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try{
        const res=await fetch("/api/auction-listings",{signal:controller.signal});
        if(!res.ok)throw Error();
        const result=await res.json();
        if(!Array.isArray(result.rows))throw Error();
        setData(result);
        fail(false);
      }catch{if(!controller.signal.aborted)fail(true)}
    }
    load();
    const timer=setInterval(()=>tick(Date.now()/1000),15000);
    const refresh=setInterval(load,300000);
    return ()=>{controller.abort();clearInterval(timer);clearInterval(refresh)};
  },[]);
  useEffect(()=>{
    if(!data?.demo)return;
    const timer=setTimeout(()=>setData(old=>({...old,demo:null})),Math.max(0,data.demo.until-Date.now()));
    return ()=>clearTimeout(timer);
  },[data?.demo]);
  if(!data)return <p>{failed?"暂时无法读取房源，请稍后刷新。":"正在读取房源…"}</p>;
  const paths=data.paths||{"南山":"/fapai-a087/f56/"};
  const scoped=data.rows.filter(r=>!region||(r.region||"南山")===region);
  const rows=scoped.filter(r=>r.start>now&&(!kind||r.kind===kind));
  const groups=bands.map(([,low,high])=>rows.filter(r=>r.size>=low&&r.size<high));
  const visible=groups[band]||rows;
  const summary=stats(visible);
  const latest=scoped.reduce((t,r)=>Math.max(t,r.seen),0);
  return <>
    <div className="hp-filter">
      <select aria-label="选择区域" value={region} onChange={e=>{setRegion(e.target.value);filter("");choose(-1)}}>
        <option value="">全部区域（含周边）</option>
        {Object.keys(paths).map(name=><option key={name} value={name}>{name} · {data.rows.filter(r=>r.region===name&&r.start>now).length} 宗待拍</option>)}
      </select>
    </div>
    {region&&!data.checked?.[region]&&<p>该区域本轮扩展后尚未确认列表，暂无记录不代表没有房源。</p>}
    <div className="lot-types">{["",...kinds].map(k=><button key={k} aria-pressed={kind===k} onClick={()=>{filter(k);choose(-1)}}>{k||"全部"}</button>)}</div>
    <section className="hp-summary">
      <h1>{kind||"全部用途"} · {band<0?"全部面积":bands[band][0]+" ㎡"} · {visible.length} 宗待拍</h1>
      <div><strong>{fmt(summary.price)}</strong> 元/㎡ 起拍均价（{visible.filter(r=>r.size&&r.price).length} 宗）</div>
      <p>评估均价 {fmt(summary.estimate)} 元/㎡（{visible.filter(r=>r.size&&r.estimate).length} 宗） · 起拍折扣率 {percent(summary.rate)}</p>
      <p>折扣率有 {summary.pairs} 宗可比{summary.rate!=null&&summary.rate<=1?" · 较评估价低 "+percent(1-summary.rate):""}</p>
    </section>
    <p><a href={"https://sz.esf.fang.com"+(paths[region]||"/fapai/f56/")} target="_blank" rel="noreferrer">房天下 ↗</a> · {failed?"读取失败，显示缓存":data.status}</p>
    <p>最近收录 {latest?localTime(latest):"暂无"} · 北京时间。开拍安排可能变化，请以原公告为准。</p>
    <Trends rows={scoped.filter(r=>(!kind||kind===r.kind)&&(band<0||(r.size>=bands[band][1]&&r.size<bands[band][2])))} scope={[region||"全部区域",kind||"全部用途",band<0?"全部面积":bands[band][0]+"㎡"].join(" · ")} demo={data.demo}/>
    <h2>待拍面积分档 <small>点选一行筛选</small></h2>
    <div className="lot-grid">
      <div><span>面积 ㎡</span><span>宗</span><span>起拍均价</span><span>评估均价</span><span>折扣率</span></div>
      {[rows,...groups].map((items,i)=>{
        const g=stats(items);
        return <button key={i} aria-pressed={band===i-1} onClick={()=>choose(band===i-1?-1:i-1)}>
          <span>{i?bands[i-1][0]:"全部"}</span><span>{g.count}</span><span>{fmt(g.price)}</span><span>{fmt(g.estimate)}</span><span>{percent(g.rate)}</span>
        </button>;
      })}
    </div>
    <p>均价单位为元/㎡。缺价不按零计，缺面积不计入均价。</p>
    <h2>{region||"全部区域"} · 每月计划开拍 <small>全用途 · 单位为宗</small></h2>
    <div className="lot-grid lot-month">
      <div><span>月份</span>{kinds.map(k=><span key={k}>{k}</span>)}<b>合计</b></div>
      {months(scoped).map(([m,counts])=><div key={m}><span>{m}</span>{counts.map((c,i)=><span key={i}>{c}</span>)}<b>{counts.reduce((a,b)=>a+b,0)}</b></div>)}
    </div>
    <p>仅统计已收录的计划场次，含已到开拍时间的标的。未列月份缺少记录，不代表零开拍。</p>
    <details><summary>采集范围与计算方法</summary>
      <p>每 12 小时尝试读取 14 个区域的房天下公开列表，每轮合计最多 100 页。按房天下编号去重，改期按最新时间归月，不同编号的拍次分别计数。撤拍或下架可能未及时反映。</p>
      <p>按来源分类页确认用途，无法确认时单列。均价为各自有效总价除以对应总面积。折扣率为可比标的起拍总价除以评估总价，80% 即八折。缺失数据以横线表示，待拍数据不计入成交均价。</p>
    </details>
    <h2>待拍明细 <small>按开拍时间排序</small></h2>
    {!visible.length&&<p>当前筛选暂无待拍记录。</p>}
    <ul>{visible.map(r=><li key={r.id}>
      <div><strong>距开拍 {remaining(r.start-now)}</strong><small>{r.region||"南山"} · {r.kind}</small></div>
      <b>{r.name}</b>
      <p>{localTime(r.start)} 开拍 · {r.size?r.size/100+" ㎡":"面积待确认"}</p>
      <p>起拍 {r.price?fmt(r.price)+" 元":"待核实"} · 评估 {r.estimate?fmt(r.estimate)+" 元":"未获取"} · 折扣率 {percent(stats([r]).rate)}</p>
      <a href={"https://sz.esf.fang.com/fapai/out_"+r.id+".html"} target="_blank" rel="noreferrer">房天下原文 ↗ · {localTime(r.seen)} 收录</a>
    </li>)}</ul>
  </>;
}
