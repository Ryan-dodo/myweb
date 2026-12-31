import BackButton from "../components/BackButton";
import "./housePrices.css";

const twins="https://news.qq.com/rain/a/20261028A0C6FB00";
// Use integer yuan and hundredths of a square metre. Dates below are publication dates.
const sales=[
  ["双玺花园二期","海景大平层",51160000,33594,"2026-10-28",twins],
  ["双玺花园","B 座 4101 · 5 月成交",54029851,33604,"2026-10-28",twins],
  ["双玺花园","B 座 4502 · 3 月成交",42405000,32862,"2026-10-28",twins],
  ["半岛城邦三期","顶层复式 · 6 月 2 日成交",70726400,35600,"2026-07-19","https://finance.sina.com.cn/roll/2026-07-19/doc-iniikhwy8207976.shtml"],
  ["英伦名苑三期","顶楼 · 6 月 29 日成交",14083980,16782,"2026-06-30","https://news.qq.com/rain/a/20260630A02BNV00"],
];
const yuan=sales.reduce((sum,row)=>sum+row[2],0);
const area=sales.reduce((sum,row)=>sum+row[3],0);
const fmt=n=>n.toLocaleString("zh-CN");
const unit=(price,size)=>fmt(Math.round(price*100/size));

export default function HousePrices(){
  return <main className="hp">
    <div className="hp-wrap">
      <header><BackButton/>房价<span>深圳市 · 南山区</span></header>
      <section className="hp-summary">
        <h1>法拍住宅 · 样本成交均价</h1>
        <div><strong>{unit(yuan,area)}</strong> 元 / ㎡</div>
        <p>2026 年公开报道 · {sales.length} 套住宅 · 按面积加权</p>
      </section>
      <p className="hp-note">仅供样本参考。5 套中有 3 套来自双玺花园，4 套超过 300 ㎡，无法代表南山区整体房价。数据手动整理，最新报道日期为 2026 年 10 月 28 日。</p>
      <details>
        <summary>均价怎么算？如何核实成交？</summary>
        <p>成交总额 {fmt(yuan)} 元 ÷ 总面积 {fmt(area/100)} ㎡ ≈ {unit(yuan,area)} 元/㎡。按报道面积计算，部分面积可能取整。未计税费及其他支出。</p>
        <p>点击下方来源，在原文搜索小区名和面积。再到阿里资产或京东司法拍卖按小区、楼栋查找已成交标的，对照竞价结果和标的物调查表。请区分起拍价、评估价和最终成交价。</p>
        <p>这些记录来自媒体及自媒体，尚未逐套核对法院成交确认书。仅收录有成交金额和面积的住宅样本，排除别墅、商务公寓和流拍房。日期为报道日期。</p>
      </details>
      <h2>成交明细 <small>共 {sales.length} 套</small></h2>
      <ul>{sales.map(([name,info,price,size,date,url])=>
        <li key={name+info}>
          <div><b>{name}</b><strong>{unit(price,size)} 元/㎡</strong></div>
          <small>{info}</small>
          <p>{fmt(size/100)} ㎡ · 成交 {fmt(price)} 元</p>
          <a href={url} target="_blank" rel="noopener noreferrer">{url.startsWith("https://finance.sina.com.cn/")?"深圳房产在线 · 新浪财经":"智本论资 · 腾讯新闻"} · {date} ↗</a>
        </li>)}</ul>
    </div>
  </main>;
}
