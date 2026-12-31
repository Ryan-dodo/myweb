import {useState} from "react";
import Listings from "./Listings";
import BackButton from "../components/BackButton";
import {sales,sources,bands,summarize} from "./houseSales";
import "./housePrices.css";

const fmt=n=>n==null?"—":n.toLocaleString("zh-CN");
const years=[...new Set(sales.map(r=>r.year))];
export default function HousePrices(){
  const [past,setPast]=useState(false);
  return <main className="hp"><div className="hp-wrap">
    <header><BackButton/>房价<span>深圳市 · 南山区</span></header>
    <div className="hp-filter">
      <button aria-pressed={!past} onClick={()=>setPast(false)}>待拍房源</button>
      <button aria-pressed={past} onClick={()=>setPast(true)}>历史成交</button>
    </div>
    {past?<History/>:<Listings/>}
  </div></main>;
}

function History(){
  const [year,setYear]=useState("");
  const [weekly,setWeekly]=useState(false);
  const [selected,choose]=useState(-1);
  const rows=sales.filter(r=>weekly?r.source==="weekly":!year||r.year===Number(year));
  const groups=bands.map(([,min,max])=>summarize(rows,min,max));
  const total=summarize(rows);
  const current=groups[selected]||total;
  const small=rows.filter(r=>r.size<14400).length;
  const period=weekly?"2024 年 9 月 16–22 日":year?year+" 年":"2022–2026 年";
  return <>
      <div className="hp-filter">
        <select aria-label="成交年份" disabled={weekly} value={weekly?"2024":year}
          onChange={e=>{setYear(e.target.value);choose(-1)}}>
          <option value="">全部年份</option>
          {years.map(y=><option key={y} value={y}>{y} 年</option>)}
        </select>
        <button aria-pressed={weekly} onClick={()=>{setWeekly(!weekly);choose(-1)}}>只看成交周表</button>
      </div>
      <section className="hp-summary">
        <h1>法拍住宅 · {selected<0?"全部面积":bands[selected][0]+" ㎡"}样本均价</h1>
        <div><strong>{fmt(current.unit)}</strong> 元 / ㎡</div>
        <p>{period} · {current.items.length} 套 · 按面积加权</p>
      </section>
      <p className="hp-note">{weekly?"仅收录该周表内南山的 3 套住宅，已剔除第 12 行商铺。":"包含个案报道，豪宅更易被报道。"}本期 {rows.length} 套中仅 {small} 套不足 144 ㎡。{!year&&!weekly?"跨年数据仅作历史参考。":""}样本无法代表全区行情。</p>
      <h2>按面积分档 <small>点选一行查看成交</small></h2>
      <div className="hp-bands">
        <div><span>面积（㎡）</span><span>套数</span><span>均价（元/㎡）</span></div>
        {[total,...groups].map((group,i)=>
          <button key={i} disabled={!group.items.length} aria-pressed={selected===i-1}
            onClick={()=>choose(selected===i-1?-1:i-1)}>
            <span>{i?bands[i-1][0]:"全部面积"}</span><span>{group.items.length===1?"1 · 个案":group.items.length}</span><b>{fmt(group.unit)}</b>
          </button>)}
      </div>
      <p>每档含下限、不含上限。横线表示无样本，单套价格仅作个案参考。</p>
      <details>
        <summary>均价怎么算？如何核实成交？</summary>
        <p>所选成交总额 {fmt(current.price)} 元 ÷ 总面积 {fmt(current.size/100)} ㎡ ≈ {fmt(current.unit)} 元/㎡。按来源披露的精度计算，部分金额和面积已取整，未计税费。</p>
        <p>手动整理公开周表和报道，按成交年份归类。周表来自第三方统计，仅覆盖一周。个案报道只收录能对应面积与成交金额的房源。同一笔成交只计一次，排除别墅、商务公寓、商铺和流拍房。</p>
        <p>下方链接旁为发布日期。打开来源按房号和面积核对，周表请查看首张图的成交价列。也可到阿里资产、京东司法拍卖查找标的调查表及竞价结果。尚未逐套核验法院成交确认书。</p>
      </details>
      <h2>成交明细 <small>共 {current.items.length} 套</small></h2>
      <ul>{current.items.map(({year,name,info,price,size,source})=>{
        const [publisher,date,url]=sources[source];
        return <li key={name+info}>
          <div><b>{name}</b><strong>{fmt(Math.round(price*100/size))} 元/㎡</strong></div>
          <small>{year} 年 · {info}</small>
          <p>{fmt(size/100)} ㎡ · 成交 {fmt(price)} 元</p>
          <a href={url} target="_blank" rel="noopener noreferrer">{publisher} · {date} ↗</a>
        </li>;
      })}</ul>
  </>;
}
