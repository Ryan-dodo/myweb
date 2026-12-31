import {useState} from "react";
import {trend} from "./auctionStats";
import "./trends.css";

const metrics={
  count:["开拍数量","#83ecd2"],
  price:["起拍均价","#7ac4ff"],
  estimate:["评估均价","#ffcb7c"],
};
const fmt=n=>n==null?"—":n.toLocaleString("zh-CN");
function Plot({points,fields,active,pick}){
  const values=points.flatMap(p=>fields.map(k=>p[k])).filter(n=>n!=null);
  const max=Math.max(1,...values);
  const scale=10**Math.floor(Math.log10(max));
  const step=Math.max(1,Math.ceil(max/3/(scale/10))*scale/10);
  const x=i=>points.length===1?200:54+i*296/(points.length-1);
  const y=n=>116-n*98/(step*3);
  return <div className="trend-plot">
    <div className="trend-legend">{fields.map(k=><span key={k} style={{color:metrics[k][1]}}>
      {metrics[k][0]} <b>{fmt(points[active][k])}</b> {k==="count"?"宗":"元/㎡"}</span>)}</div>
    <svg viewBox="0 0 378 148" role="img" aria-label={fields.map(k=>metrics[k][0]).join("与")+"趋势"}>
      {[0,1,2,3].map(i=><g key={i}>
        <path stroke="#304858" d={`M54 ${y(step*i)}H350`}/>
        <text x="47" y={y(step*i)+4} textAnchor="end">{fmt(Math.round(step*i*100)/100)}</text>
      </g>)}
      <path stroke="#99afc5" strokeDasharray="3 4" d={`M${x(active)} 10V116`}/>
      {fields.map(k=><g key={k} stroke={metrics[k][1]} fill={metrics[k][1]}>
        {points.map((p,i)=>p[k]!=null&&<g key={i}>
          {points[i-1]?.[k]!=null&&<line x1={x(i-1)} x2={x(i)} y1={y(points[i-1][k])} y2={y(p[k])} strokeWidth="2.5"/>}
          <circle cx={x(i)} cy={y(p[k])} r={i===active?5:3} strokeWidth={i===active?2:1} fill={i===active?"#102634":metrics[k][1]}/>
        </g>)}
      </g>)}
      {points.map((p,i)=>{
        const half=148/Math.max(1,points.length-1);
        return <g key={p.label}>
          {(i===0||i===points.length-1||(i%Math.ceil(points.length/5)===0&&x(i)<304))&&
            <text x={x(i)} y="138" textAnchor="middle">{p.label.length===10?p.label.slice(5):p.label.slice(2)}</text>}
          <rect x={x(i)-half} y="0" width={half*2} height="148" fill="transparent" onPointerMove={()=>pick(i)} onClick={()=>pick(i)}/>
        </g>;
      })}
    </svg>
    {!values.length&&<small>该时段没有可用价格</small>}
  </div>;
}

export default function Trends({rows,scope,demo}){
  const [weekly,setWeekly]=useState(true);
  const [sample,setSample]=useState(false);
  const [selected,pick]=useState(-1);
  const allowed=!!demo;
  const preview=allowed&&sample;
  const points=preview?demo.points:trend(rows,weekly);
  const active=points[selected]?selected:points.length-1;
  function mode(w,test=false){setWeekly(w);setSample(test);pick(-1)}
  const props={points,active,pick};
  return <section className="lot-trends">
    <h2>法拍趋势 <small>{preview?"虚拟数据":scope}</small></h2>
    <div className="hp-filter">
      <button aria-pressed={!preview&&weekly} onClick={()=>mode(true)}>按周</button>
      <button aria-pressed={!preview&&!weekly} onClick={()=>mode(false)}>按月</button>
      {allowed&&<button aria-pressed={sample} onClick={()=>mode(false,true)}>历史演示</button>}
    </div>
    {preview&&<p className="trend-warn">虚拟数据 · 仅作演示，不计入房源统计。2027 年 1 月 1 日中午自动移除。</p>}
    {points.length?<div className="trend-panel">
      <div className="trend-date">
        <button disabled={!active} aria-label="上一期" onClick={()=>pick(active-1)}>‹</button>
        <b>{points[active].label}{weekly&&!preview?" 起一周":""}{preview?" · 演示":""}</b>
        <button disabled={active===points.length-1} aria-label="下一期" onClick={()=>pick(active+1)}>›</button>
      </div>
      <Plot {...props} fields={["count"]}/>
      <Plot {...props} fields={["price","estimate"]}/>
    </div>:<p>当前筛选没有开拍记录。</p>}
    <p>点选折线查看同一期量价。按计划开拍时间分组，最多显示最近 12 期，含未来排期。均价按面积加权，缺数据留空。未来排期尚未收齐。</p>
  </section>;
}
