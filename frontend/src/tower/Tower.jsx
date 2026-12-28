import {useEffect,useState} from "react"
import {Link} from "react-router-dom"
import {start,choose,step,build,schools,relics,stats} from "./game"
import {Fighter,Landscape} from "./Scene"
import "./tower.css"

const slot="sini-tower-v1"
function restore(){
  try{
    const g=JSON.parse(localStorage.getItem(slot))
    if(g?.enemy&&Array.isArray(g.bag)&&g.bag.every(i=>relics[i])&&["fight","loot","won","lost"].includes(g.phase))return g
  }catch{ /* Storage is optional. */ }
  return start()
}

function Unit({name,p,hp,shield,poison}){
  return <section>
    <strong>{name}</strong><b>{hp} / {p.hp}</b>
    <div className="sp-bar"><i style={{width:hp/p.hp*100+"%"}}/></div>
    <div className="sp-stats">{Object.keys(stats).slice(1).map(k=><span key={k} title={stats[k]}>{({atk:"攻",def:"防",mag:"法",res:"抗"})[k]} <b>{p[k]}</b></span>)}</div>
    {shield>0&&<small>护盾 {shield}</small>}{poison>0&&<small>毒层 {poison}</small>}
  </section>
}

function Relic({item,count,owned=false}){
  const s=schools[item.school]
  return <div className="sp-relic" style={{"--tone":s.color}}>
    <i>{s.sign}</i><div><strong>{item.title}</strong> <small>{s.name}流 {owned?"· 已得":""}</small>
    <div>{item.text}</div>
    {count!==undefined&&<small>第 {count+1} 件 {count<6&&count%2===1?" · 激活 "+s.tiers[(count-1)/2].split(" · ")[1]:""}</small>}</div>
  </div>
}

function Book({bag,close}){
  const [id,setId]=useState(-1)
  const s=schools[id]
  return <div className="sp-modal" role="dialog" aria-modal="true" aria-label="法宝图鉴">
    <div className="sp-panel">
      <header><strong>法宝图鉴 · {relics.length} 件</strong><button onClick={close}>继续 ›</button></header>
      <nav>{[{name:"已得",id:-1},...schools].map(x=><button key={x.id} aria-pressed={id===x.id} onClick={()=>setId(x.id)}>{x.name}</button>)}</nav>
      <div key={id} className="sp-scroll">
        {s?<><p>{s.tip}</p>{s.tiers.map(t=><div key={t} style={{color:s.color}}>{t}</div>)}</>:<>
          <p>每层自动交锋，胜利后选一件法宝，回复 27% 最大生命。每得 3 件法宝，攻击力和法术强度各加 1。每 5 层遭遇守关首领，选完第 20 件法宝通关。</p>
          <p>攻 · 攻击力造成物理伤害，防 · 防御力降低物伤。法 · 法术强度造成法术伤害，抗 · 法术抗性降低法伤。减伤后伤害为原伤害 × 100 ÷（100 + 对应抗性）。敌人从第 7 回合开始每回合增强 22%，同时倒下算挑战失败。</p>
          <p>优先集齐同派 2、4、6 件。抽选会倾向近期选过的流派。点击上方流派查看强化。进度保存在本浏览器。</p>
          <strong>本局获得 · {bag.length}</strong>
        </>}
        {(s?s.relics:bag.map(i=>relics[i])).map(x=><Relic key={x.id} item={x} owned={bag.includes(x.id)}/>)}
      </div>
    </div>
  </div>
}

export default function Tower(){
  const [g,setGame]=useState(restore)
  const [book,setBook]=useState(false)
  const [speed,setSpeed]=useState(1)
  const [volatile,setVolatile]=useState(false)
  const p=build(g.bag),last=g.log[0],enemy=g.enemy
  useEffect(()=>{
    try{localStorage.setItem(slot,JSON.stringify(g))}catch{if(!volatile)queueMicrotask(()=>setVolatile(true))}
    if(book||g.phase!=="fight")return
    const timer=setTimeout(()=>setGame(step(g)),(g.round===1?1250:970)/speed)
    return ()=>clearTimeout(timer)
  },[g,book,speed,volatile])
  return <main className="spire"><div className="sp-wrap">
    <header><Link to="/guide">‹ 导航</Link><h1>肉鸽尖塔</h1><button onClick={()=>setBook(true)}>图鉴</button></header>
    <div className="sp-track"><strong>第 {g.n} 层 <small>/ 20</small></strong>
      {Array.from({length:20},(_,i)=><i key={i} className={i<g.n?"lit":""}/>)}<button onClick={()=>setSpeed(speed===1?2:1)}>{speed}×</button>
    </div>
    <div className="sp-stage">
      <Landscape/>
      <div className="sp-duo">
        <Unit name="巡塔剑客" p={p} hp={g.hp} shield={g.shield}/>
        <Unit name={enemy.name} p={enemy} hp={g.life} poison={g.poison}/>
      </div>
      <div className="sp-arena" key={g.n+"-"+g.round} style={{"--beat":.82/speed+"s"}}>
        <div className={"sp-unit hero "+(last?"strike ":"")+(g.hp?"":"dead")}><Fighter/>
          {last&&<em>{last.frozen?"冰封":last.damage?"−"+last.damage:""}</em>}
        </div>
        <div className={"sp-unit foe "+(last?.frozen?"ice ":last&&g.life?"strike ":"")+(g.life?"":"dead")}><Fighter type={enemy.type}/>
          {last&&<em>−{last.phys+last.magic+last.reflect}</em>}
        </div>
      </div>
    </div>
    {volatile&&<p>浏览器存储不可用，本局无法自动保存。</p>}
    {g.phase==="loot"?<section className="sp-choices" key={g.n}>
      <h2>破关 · 三选一</h2><small>选择后回复 27% 生命 · {g.n===20?"完成登顶":"自动进入下一层"}</small>
      <div>{g.options.map(id=><button key={id} onClick={()=>setGame(choose(g,id))}>
        <Relic item={relics[id]} count={p.counts[relics[id].school]}/>
      </button>)}</div>
    </section>:g.phase!=="fight"?<section className="sp-result">
      <h2>{g.phase==="won"?"登顶 · 万灯长明":"止步第 "+g.n+" 层"}</h2>
      <p>本局收集 {g.bag.length} 件法宝 · {g.phase==="won"?"塔顶已点亮":"调整流派，再来一次"}</p>
      <button onClick={()=>setGame(start())}>重新登塔</button>
    </section>:<section className="sp-log">
      <h2>第 {last?.r||1} 回合 <small>自动交锋</small></h2>
      {!last&&<p>遭遇{enemy.name}，剑客先手出击…</p>}
      {g.log.slice(0,3).map(l=><div key={l.r}><b>{l.r}</b> 物伤 {l.phys} · 法伤 {l.magic} · 受伤 {l.damage} <small>{l.events.join(" · ")}</small></div>)}
    </section>}
    <section className="sp-bag"><header><strong>随身法宝 · {g.bag.length}</strong><button onClick={()=>setBook(true)}>查看详情 ›</button></header>
      {!g.bag.length&&<p>胜利后挑选法宝。同派集齐 2、4、6 件会解锁强化。</p>}
      {schools.filter(s=>p.counts[s.id]).map(s=><div key={s.id} style={{color:s.color}}>
        {s.name} × {p.counts[s.id]} · <small>{s.tiers[Math.floor(p.counts[s.id]/2)]?"下阶 "+s.tiers[Math.floor(p.counts[s.id]/2)]:"全部强化已激活"}</small>
      </div>)}
    </section>
    {book&&<Book bag={g.bag} close={()=>setBook(false)}/>}
  </div></main>
}
