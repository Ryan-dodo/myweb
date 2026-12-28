import {useCallback,useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import "./farm.css";


function duration(t){
  const s=Math.max(0,Math.ceil(t));
  if(s>=86400)return Math.floor(s/86400)+"天"+Math.floor(s%86400/3600)+"时";
  return s>=3600 ? Math.floor(s/3600)+"时"+Math.floor(s%3600/60)+"分" :
    s>=60 ? Math.floor(s/60)+"分"+s%60+"秒" : s+"秒";
}

function Dog({stage="幼年"}){
  const adult=stage==="成年", pup=stage==="幼年";
  return <svg className="ff-dog" viewBox="0 0 160 148" role="img" aria-label={stage+"小狗"}>
    <ellipse cx="80" cy="135" rx="62" ry="8" fill="#455e3538"/>
    <g stroke="#643c29" strokeWidth="4" strokeLinejoin="round" fill="#ed9b44">
      <path d="M105 110Q141 115 134 81Q169 124 109 129Z"/>
      <rect x={pup?50:42} width={pup?60:76} y="67" height="66" rx="28"/>
      <path fill="#fff3d8" d="M57 97Q81 74 103 97L100 132H59Z"/>
      {[53,105].map(x=><ellipse key={x} cx={x} cy="128" rx="16" ry="9" fill="#fff3d8"/>)}
      <path d="M45 85L114 85L81 117Z" fill={adult?"#d74b38":pup?"#f9d957":"#289a93"}/>
      {adult&&<circle cx="81" cy="111" r="9" fill="#ffd054"/>}
      <g transform={pup?"translate(-7 7) scale(1.09)":adult?"translate(9 -2) scale(.89)":"translate(0 1)"}>
        <path d={pup?"M37 53Q4 67 17 29Q35 4 57 30M123 53Q156 67 143 29Q125 4 103 30":"M31 54L29 4L65 27M129 54L131 4L95 27"} fill="#ae5e32"/>
        <rect x="26" y="17" width="108" height="81" rx="39"/>
        <path stroke="none" fill="#fff3d8" d="M29 62Q43 52 67 68Q80 55 93 68Q117 52 131 62Q129 97 80 96Q31 97 29 62"/>
        <g fill="#38251d" stroke="none">
          <ellipse cx="55" cy="54" rx="5" ry="7"/><ellipse cx="105" cy="54" rx="5" ry="7"/>
          <path d="M71 65Q80 60 89 65Q88 73 80 74Q72 73 71 65"/>
        </g>
        <path d="M71 77Q80 102 89 77Z" fill="#ff8879" strokeWidth="2"/>
        <path d="M67 76Q74 81 80 73Q86 81 93 76" fill="none" strokeWidth="3"/>
      </g>
    </g>
  </svg>;
}

export default function Farm(){
  const [data,setData]=useState(null), [note,notify]=useState(""), [busy,setBusy]=useState(false);
  const [now,setNow]=useState(0),[seed,choose]=useState("萝卜"),[cheers,cheer]=useState(0);
  const lock=useRef(false), offset=useRef(0);
  const visit=data?.visit, me=data?.me, fight=me?.battle;
  const run=useCallback(async(action="view",args={})=>{
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    try{
      const res=await fetch("/api/farm",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,...args}),signal:AbortSignal.timeout(12000)});
      if(res.status===401){setData({login:true});return;}
      const d=await res.json();
      if(!res.ok)throw Error(typeof d.detail==="string"?d.detail:"请刷新农场");
      offset.current=d.now-Date.now()/1000;
      setNow(d.now);setData(d);notify(d.message||"");
      if(action==="steal")cheer(0);
    }catch(e){notify(e instanceof SyntaxError?"农场暂时不可用":e.message);}
    finally{setBusy(false);lock.current=false;}
  },[]);
  useEffect(()=>{
    const first=setTimeout(()=>run(),0);
    const timer=setInterval(()=>setNow(Date.now()/1000+offset.current),250);
    return ()=>{clearTimeout(first);clearInterval(timer);};
  },[run]);
  useEffect(()=>{
    if(!fight)return;
    const timer=setTimeout(()=>run("finish",{token:fight.token,target:fight.target,cheers}),
      Math.max(0,(fight.end-offset.current-Date.now()/1000)*1000)+180);
    return ()=>clearTimeout(timer);
  },[fight,cheers,run]);
  useEffect(()=>{
    if(!me||fight)return;
    const refresh=()=>{if(!document.hidden)run("view",{target:visit?.id});};
    const timer=setInterval(refresh,60000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[me,visit,fight,run]);
  const pet=visit?.pet||me?.pet;
  const view=(target=0)=>run("view",{target});
  const plots=(visit||me)?.plots||[];
  const next=plots.indexOf(null);
  const opened=plots.filter(p=>p!==null).length;
  const icon=name=>data.crops[name]?.[3]||"🌿";
  return <main className="ff"><div className="ff-wrap">
    <header><Link to="/guide">‹ 导航</Link><strong>灵宠农场</strong>
      {me?<b>🪙 {me.coins}</b>:<span>🌾</span>}</header>
    {note&&<div role="status" className="ff-note">{note} <button onClick={()=>view(visit?.id)}>刷新</button></div>}
    <section className="ff-sky">

      <Dog stage={pet?.stage}/>
      <div className="ff-info">
        <small>{visit?visit.name+" 的农场":me?"我的农场":"欢迎来到风铃谷"}</small>
        <h2>{pet?pet.stage+" · Lv."+pet.level:"领养第一只灵宠"}</h2>
        {pet?<><progress value={pet.progress} max="100"/>
        <div>{pet.level===100?"已满级":pet.remaining==null?"":"升级还需 "+duration(pet.remaining)+" 成长"}</div>
        <div>{pet.speed===100?"饱腹 · 正常成长":pet.speed?"饥饿 · 30% 成长":"饥饿 · 已暂停成长"}</div>
        {visit?<button onClick={()=>view()}>回我的农场</button>:
        <button disabled={busy||now-me.fed<3600} onClick={()=>run("feed")}>
          {now-me.fed<3600?"刚吃饱啦":"买饲料并喂食 · 10 金"}</button>}</>:
        data?.login?<Link to="/">登录后领取 →</Link>:<button disabled={busy||!data} onClick={()=>run("adopt")}>{data?"领取小狗和 100 金币":"正在进村…"}</button>}
      </div>
    </section>
    {me&&<>
      <div className="ff-pasture">
        <div className="ff-grid">{(visit||me).plots.map((p,i)=>{
          const name=p?.crop, mature=p?.ready&&now>=p.ready;
          const action=!p?"open":!name?"plant":!p.ready?"water":mature?"sell":null;
          const text=!p?i===next?"开垦 · "+(data.prices?.[opened]??10)+" 金":"第 "+(i+1)+" 块":!name?"种"+seed:!p.ready?"浇水":mature?"卖出 +"+(data.crops[name][1]-(p.taken||0)):duration(p.ready-now);
          return <button key={i} className={(!p?i===next&&!visit?"wild next ":"wild ":"")+(mature?"ripe":"")} disabled={busy||(visit?!p?.can:!action||(!p&&i!==next))}
            onClick={()=>visit?run("steal",{plot:i,target:visit.id}):run(action,{plot:i,crop:seed})}>
            <span>{!p?i===next&&!visit?"⛏️":"🌿":!name?"🌰":mature?icon(name):!p.ready?"💧":"🌱"}</span>
            <b>{visit?(p?.can?"偷"+name:mature?"不可偷":name||"空地"):text}</b>
            {p?.taken>0&&<small>被偷走 {p.taken} 金</small>}
          </button>;
        })}</div>
      </div>
      <section className="ff-card">
        <div className="ff-row"><h3>{visit?"邻居的菜地":"种子铺 · 已垦 "+opened+"/"+plots.length}</h3>
          <button onClick={()=>view(visit?.id)}>↻ 刷新</button></div>
        {!visit&&<div className="ff-shop">{Object.entries(data.crops).map(([name,[cost,,time]])=>
          <button key={name} aria-pressed={seed===name} onClick={()=>choose(name)}>{icon(name)} {name}<br/><small>{cost} 金 · {duration(time).replace("分0秒","分").replace("时0分","时")}</small></button>)}</div>}
        <p>{visit?"每茬只能尝试一次，得手可拿走约 ¼ 收益。":"从镐头处依次开垦，选种后点田地播种，再浇水。"}</p>
      </section>
      <section className="ff-card"><div className="ff-row"><h3>邻居农场</h3><small>今日偷菜 {me.used} / {data.limit}</small></div>
        {!data.neighbors.length&&<p>暂时没有邻居，等朋友领取灵宠后就能来串门了。</p>}
        {data.neighbors.map(n=><button className="ff-neighbor" key={n.id} onClick={()=>{view(n.id);document.querySelector(".ff").scrollTop=0;}}>
          <span>🐾 {n.name} · Lv.{n.pet.level}</span><b>{n.available?"可以偷菜":"去看看"} ›</b></button>)}
      </section>
    </>}
    <details className="ff-card"><summary>农场手册</summary>
      <p>最高 100 级，持续正常喂养最快在领养十周年满级。前期升级快，等级越高用时越长。5 级进入青年，13 级成年。每次喂食后 24 小时正常成长，随后减至 30%，满三天停止。离线也会成长。</p>
      <p>每天北京时间零点恢复 5 次偷菜机会。被发现后有 6 秒加油，每点一次胜率增加 1 个百分点，最多加 15。等级越高越占优势，失败不能再偷这茬。每茬最多被偷成功一次。</p>
      {data?.crops&&Object.entries(data.crops).map(([name,[cost,value]])=><p key={name}>{icon(name)} {name} 种子 {cost} 金 · 售价 {value} 金</p>)}
    </details>
    {fight&&<div className="ff-shade"><section role="dialog" aria-label="灵宠对决" className="ff-card">
      <h2>被发现了！灵宠对决</h2>
      <div className="ff-row"><Dog stage={me.pet.stage}/>VS<Dog stage={fight.rival.stage}/></div>
      <b>我方 Lv.{me.pet.level} · 守卫 Lv.{fight.rival.level}</b>
      <p>胜率 {fight.odds+cheers}% 剩余 {duration(fight.end-now)}</p>
      {now<fight.end?<button onClick={()=>cheer(c=>Math.min(15,c+1))}>给小狗加油！ {cheers}/15</button>:
        <button disabled={busy} onClick={()=>view(fight.target)}>结算中 · 点击重试</button>}
      {note&&<p>{note}</p>}
    </section></div>}
  </div></main>;
}
