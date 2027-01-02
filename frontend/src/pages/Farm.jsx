import {useGameAudio} from "./useGameAudio";
import GameSound from "./GameSound";
import BackButton from "../components/BackButton";
import {useCallback,useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import "./farm.css";


function duration(t){
  const s=Math.max(0,Math.ceil(t));
  if(s>=86400)return Math.floor(s/86400)+"天"+Math.floor(s%86400/3600)+"时";
  return s>=3600 ? Math.floor(s/3600)+"时"+Math.floor(s%3600/60)+"分" :
    s>=60 ? Math.floor(s/60)+"分"+s%60+"秒" : s+"秒";
}

const pups=["蜜糖柴犬","黑白边牧","奶油贵宾","斑点狗","雪地哈士奇"];
function Dog({stage="幼年",dog=0}){
  const coat=["#ed9b44","#464859","#edd5aa","#fffdf7","#899bae"][dog];
  const ear=["#ae5e32","#272736","#bd8558","#42393a","#535e79"][dog];
  const adult=stage==="成年", pup=stage==="幼年";
  return <svg className="ff-dog" viewBox="0 0 160 148" role="img" aria-label={stage+pups[dog]}>
    <ellipse cx="80" cy="135" rx="62" ry="8" fill="#455e3538"/>
    <g stroke="#643c29" strokeWidth="4" strokeLinejoin="round" fill={coat}>
      <path d="M105 110Q141 115 134 81Q169 124 109 129Z"/>
      <rect x={pup?50:42} width={pup?60:76} y="67" height="66" rx="28"/>
      <path fill="#fff3d8" d="M57 97Q81 74 103 97L100 132H59Z"/>
      {[53,105].map(x=><ellipse key={x} cx={x} cy="128" rx="16" ry="9" fill="#fff3d8"/>)}
      <path d="M45 85L114 85L81 117Z" fill={adult?"#d74b38":pup?"#f9d957":"#289a93"}/>
      {adult&&<circle cx="81" cy="111" r="9" fill="#ffd054"/>}
      <g transform={pup?"translate(-7 7) scale(1.09)":adult?"translate(9 -2) scale(.89)":"translate(0 1)"}>
        <path d={dog===2||dog===3||(dog===0&&pup)?"M37 53Q4 67 17 29Q35 4 57 30M123 53Q156 67 143 29Q125 4 103 30":"M31 54L29 4L65 27M129 54L131 4L95 27"} fill={ear}/>
        <rect x="26" y="17" width="108" height="81" rx="39"/>
        {dog===1&&<path fill="white" stroke="none" d="M73 19H88L85 38L110 74H50L75 38Z"/>}
        {dog===2&&<path fill="#ffeac3" d="M27 42Q10 27 32 20Q32 1 55 10Q70-6 83 9Q106-3 113 14Q137 10 134 35Q114 46 99 31Q78 45 64 32Q43 47 27 42Z"/>}
        {dog===3&&<g fill="#51474a" stroke="none"><circle cx="53" cy="51" r="19"/><circle cx="101" cy="29" r="9"/><circle cx="119" cy="43" r="5"/></g>}
        {dog===4&&<path fill="white" stroke="none" d="M28 37Q58 36 72 60L80 30L88 60Q107 36 132 37L128 70H32Z"/>}
        <path stroke="none" fill="#fff3d8" d="M29 62Q43 52 67 68Q80 55 93 68Q117 52 131 62Q129 97 80 96Q31 97 29 62"/>
        <g fill="#38251d" stroke={dog===4?"#59c7fe":"#fff"} strokeWidth={dog===1||dog===3||dog===4?2:0}>
          <ellipse cx="55" cy="54" rx="5" ry="7"/><ellipse cx="105" cy="54" rx="5" ry="7"/>
          <path d="M71 65Q80 60 89 65Q88 73 80 74Q72 73 71 65"/>
        </g>
        <path d="M71 77Q80 102 89 77Z" fill="#ff8879" strokeWidth="2"/>
        <path d="M67 76Q74 81 80 73Q86 81 93 76" fill="none" strokeWidth="3"/>
      </g>
    </g>
  </svg>;
}

const guides={rules:"农场规则",coins:"财富榜",level:"等级榜",bond:"亲密度榜"};

function FarmInfo({panel,select,boards,children}){
  const ref=useRef(null);
  useEffect(()=>{
    const dialog=ref.current;
    const farm=dialog.closest(".ff");
    const previous=farm.style.overflow;
    farm.style.overflow="hidden";
    dialog.showModal();
    return ()=>{dialog.close();farm.style.overflow=previous;};
  },[]);
  return <dialog className="ff-card ff-guide" ref={ref} aria-label={guides[panel]}
    onCancel={()=>select(null)} onClick={e=>{if(e.target===e.currentTarget)select(null);}}>
    <div>
      <div className="ff-row"><h2>{panel==="rules"?"农场规则":"农场排行榜"}</h2>
        <button aria-label="关闭" onClick={()=>select(null)}>×</button></div>
      {boards&&<GuideButtons panel={panel} select={select}/>}
      <div key={panel} className="ff-guide-body">
        {panel==="rules"?children:<Boards boards={boards} tab={panel}/>}
      </div>
    </div>
  </dialog>;
}

function GuideButtons({panel,select}){
  return <div className="ff-guides">{Object.entries(guides).map(([key,label])=>
    <button key={key} aria-pressed={panel===key} onClick={()=>select(key)}>{label}</button>)}</div>;
}

function Cleanup({me,run,error}){
  const ref=useRef(null);
  const queue=useRef(Promise.resolve());
  const [pending,setPending]=useState([]);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  function pick(id){
    setPending(old=>[...old,id]);
    queue.current=queue.current.then(async()=>{
      await run("clean",{token:id});
      setPending(old=>old.filter(key=>key!==id));
    });
  }
  const visible=me.trash.filter(t=>!pending.includes(t.id));
  return <dialog className="ff-clean" ref={ref} aria-label="清理农场" onCancel={e=>e.preventDefault()}>
    <div className="ff-card" aria-live="polite">
      <strong>🐾 {me.mess_by} 的小狗来串门啦！</strong>
      <p>小狗们玩乱了农场，点完所有垃圾才能继续。</p>
      <b>{error|| (visible.length?"还剩 "+visible.length+" 件":"正在收拾…")}</b>
      <Link to="/guide">返回导航</Link>
    </div>
    <div className="ff-litter">{visible.map(t=>
      <button key={t.id} aria-label={"清理垃圾 "+(t.cell+1)} onClick={()=>pick(t.id)}
        style={{gridArea:Math.floor(t.cell/3)+1+" / "+(t.cell%3+1)}}>
        {["🥫","🧃","🗞️","🧻","🥤"][t.kind]}
      </button>)}</div>
  </dialog>;
}

function Boards({boards,tab}){
  return <div className="ff-boards">
    <p>{boards.date} · 每日首次进入时更新前 20 名，同分并列。</p>
    <div className="ff-row"><strong>排名 · 玩家</strong><strong>{{coins:"持有金币",level:"灵宠等级",bond:"灵宠亲密度"}[tab]}</strong></div>
    <ol>{boards[tab].map(({name,value},i,rows)=>{
      const rank=rows.findIndex(row=>row.value===value)+1;
      return <li key={i}><b>{rank}</b><span>{name}</span><strong>{tab==="level"?"Lv.":""}{value}{tab==="coins"?" 金":tab==="bond"?" ♥":""}</strong></li>;
    })}</ol>
  </div>;
}

function Battle({play,fight,pet,offset,run,busy,note}){
  const lane=useRef(null), dog=useRef(null), target=useRef(50);
  const positions=useRef([]);
  const [bombHits,setBombHits]=useState(0);
  const [hits,setHits]=useState(0);
  const [phase,setPhase]=useState("catch");
  const [seconds,setSeconds]=useState(6);
  const bonus=Math.min(15,Math.floor(hits*1.5));
  const odds=fight.bomb_trial&&bombHits?0:Math.max(0,fight.odds+bonus-10*bombHits);
  const finish=useCallback(()=>run("finish",{token:fight.token,target:fight.target,positions:positions.current}),
    [fight,run]);
  useEffect(()=>{
    let frame,timer,count=0;
    const drops=fight.drops||[];
    const food=lane.current.querySelectorAll("i");
    function tick(){
      const t=6+Date.now()/1000+offset.current-fight.end;
      setSeconds(Math.max(0,Math.ceil(6-t)));
      const x=Math.round(target.current);
      drops.forEach((pos,i)=>{
        const left=1.55+i*4.2/(drops.length-1)-t;
        if(left>0){
          food[i].style.top=(78-left*120)+"%";
        }else if(i===positions.current.length){
          positions.current.push(x);
          const caught=Math.abs(pos-x)<=9;
          const bomb=fight.bombs?.includes(i);
          if(caught&&bomb)setBombHits(n=>n+1);
          else if(caught){setHits(++count);play("harvest");}
          food[i].className=caught?"caught":"miss";
          food[i].textContent=caught?(bomb?"💥":"✦"):"";
        }
      });
      if(t<6)frame=requestAnimationFrame(tick);
      else{
        setPhase("fight");
        timer=setTimeout(()=>{setPhase("done");finish()},1850);
      }
    }
    frame=requestAnimationFrame(tick);
    return ()=>{cancelAnimationFrame(frame);clearTimeout(timer)};
  },[fight,finish,offset,play]);
  function place(x){
    target.current=Math.max(9,Math.min(91,x));
    dog.current.style.left=target.current+"%";
  }
  function move(e){
    const box=lane.current.getBoundingClientRect();
    place((e.clientX-box.left)*100/box.width);
  }
  return <div className="ff-shade"><section className="ff-card ff-battle" role="dialog" aria-modal="true" aria-label="灵宠对决">
    <h2>{fight.id?"偷菜对决":"灵宠对决"}</h2>
    <p>我方 Lv.{pet.level} · 对手 Lv.{fight.rival.level} · 基础胜率 {fight.odds}%</p>
    {fight.bombs&&<p><strong>💣 {fight.bomb_trial?"测试中 · 碰到炸弹胜率归零":"每颗炸弹扣 10 个百分点"}</strong></p>}
    <div className="ff-arena" ref={lane} hidden={phase!=="catch"} tabIndex={0}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e)}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))move(e)}}
      onKeyDown={e=>{if(["ArrowLeft","ArrowRight"].includes(e.key)){
        e.preventDefault();place(target.current+(e.key==="ArrowLeft"?-12:12));
      }}}>
      {(fight.drops||[]).map((pos,i)=><i key={i} style={{left:pos+"%"}}>{fight.bombs?.includes(i)?"💣":["🍗","🥩","🍖"][i%3]}</i>)}
      <div ref={dog} className="ff-catcher"><Dog {...pet}/></div>
      <strong>{seconds}s</strong>
    </div>
    {phase!=="catch"&&<div className="ff-clash"><Dog {...pet}/><span>💥</span><Dog {...fight.rival}/></div>}
    <p>{phase==="catch"?"左右拖动小狗接食物，也可用方向键":"灵宠交锋中…"}</p>
    <b>🍗 {hits}（+{bonus}%） · 💣 {bombHits} · 胜率 {odds}%</b>
    {phase==="done"&&!busy&&<button onClick={finish}>重试结算</button>}
    {note&&<p>{note}</p>}
  </section></div>;
}

const gifts={"粘人":"抚摸","贪吃":"喂食","活泼":"串门","热心":"互助","爱干净":"洗澡"};
const helpLabels={water_friend:"💧 浇水 +2 金",weed:"🌱 除草 +3 金",feed_friend:"🍖 喂食 −10 金",bath:"🫧 洗澡",guard:"🛡️ 看家 1 小时"};

function Puppy({me,visit,now,run,busy}){
  const [name,edit]=useState(me.pet.nickname||"");
  const [status,setStatus]=useState("");
  useEffect(()=>{
    if(status!=="saved")return;
    const timer=setTimeout(()=>setStatus(""),3000);
    return ()=>clearTimeout(timer);
  },[status]);
  async function rename(){
    setStatus("saving");
    const result=await run("rename",{nickname:name});
    if(result?.me){
      edit(result.me.pet.nickname);
      setStatus("saved");
    }else setStatus("failed");
  }
  const pet=visit?.pet||me.pet;
  const daily=me.social;
  const title=pet.bond>=100?"一生挚友":pet.bond>=60?"形影不离":pet.bond>=20?"好伙伴":"初相识";
  const playing=me.away_until>now;
  const played=daily.trips.includes(visit?.id);
  const helped=daily.helped.includes(visit?.id);
  const guest=(visit||me).guest;
  const call=action=>run(action,{target:visit.id});
  return <section className="ff-card ff-puppy">
    <div className="ff-row">
      <h3>{pet.nickname||pups[pet.dog]} {pet.guarded?"🛡️":""}</h3>
      <b>♥ 亲密度 {pet.bond}/100</b>
    </div>
    <progress value={pet.bond} max="100"/>
    <p>{title} · {pet.trait?pet.trait+" · "+gifts[pet.trait]+"获得双倍亲密度":pups[pet.dog]}{pet.guarded?" · 看家保护中":""}</p>
    {guest?.until>now&&<p>🐾 {guest.name}正在这里玩，还剩 {duration(guest.until-now)}</p>}
    {visit?<>
      <button className="ff-trip" disabled={busy||playing||played||daily.trips.length>=5} onClick={()=>call("playdate")}>
        {playing?"串门中 · "+duration(me.away_until-now):played?"今天来玩过啦":"串门 3 小时 · "+daily.trips.length+"/5"}
      </button>
      <h4>{helped?"今天已帮助这家":"帮邻居一把 · "+daily.helped.length+"/5"}</h4>
      {!helped&&<div className="ff-helps">{visit.help.map(action=>
        <button key={action} disabled={busy||daily.helped.length>=5||(action==="feed_friend"&&me.coins<10)}
          onClick={()=>call(action)}>{helpLabels[action]}</button>)}</div>}
    </>:<>
      <div className="ff-row">
        <input aria-label="小狗名字" value={name} disabled={status==="saving"} onChange={e=>{edit(e.target.value);setStatus("")}} maxLength={10} placeholder="给小狗取个名字"/>
        <button disabled={busy||!name.trim()||name.trim()===me.pet.nickname} aria-live="polite" className={status==="saved"?"ff-saved":""} onClick={rename}>
          {status==="saving"?"保存中…":status==="saved"?"✓ 已保存":status==="failed"?"重试保存":"保存名字"}
        </button>
      </div>
      <button className="ff-trip" disabled={busy||daily.pats>=5} onClick={()=>run("pat")}>
        {daily.pats>=5?"今天摸够啦，明天再来":"🖐 摸摸脑袋 · "+daily.pats+"/5"}
      </button>
      {playing&&<p>正在邻居家玩，{duration(me.away_until-now)} 后回来。看家能力不变。</p>}
    </>}
  </section>;
}

export default function Farm(){
  const audio=useGameAudio("farm"), {play}=audio;
  const [interact,showPet]=useState(false);
  const [pick,select]=useState(0),[changing,change]=useState(false);
  const [panel,setPanel]=useState(null);
  const [data,setData]=useState(null), [notice,notify]=useState(null), [busy,setBusy]=useState(false);
  const note=notice?.text;
  useEffect(()=>{
    if(!notice||notice.error)return;
    const timer=setTimeout(()=>notify(null),3000);
    return ()=>clearTimeout(timer);
  },[notice]);
  const [now,setNow]=useState(0),[seed,choose]=useState("萝卜");
  const [news,setNews]=useState([]);
  const [closed,setClosed]=useState(false);
  const [showHistory,setHistory]=useState(false);
  const [armed,arm]=useState(false);
  const selectedMagic=useRef(null);
  const refreshRequest=useRef(null);
  const lock=useRef(false), offset=useRef(0);
  const visit=data?.visit, me=data?.me, fight=me?.battle;
  const run=useCallback(async(action="view",args={})=>{
    if(lock.current)return;
    refreshRequest.current?.abort();
    const background=action==="refresh";
    const controller=new AbortController();
    refreshRequest.current=background?controller:null;
    if(!background){
      lock.current=true;
      setBusy(true);
    }
    // Older mobile browsers support AbortController but lack AbortSignal.any/timeout.
    const timer=setTimeout(()=>{
      if(!controller.signal.aborted){
        controller.abort();
        notify({text:"请求超时，请刷新查看最新状态",error:true});
      }
    },12000);
    try{
      const res=await fetch("/api/farm",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:background?"view":action,...args}),signal:controller.signal});
      if(controller.signal.aborted)return;
      if(res.status===401){notify(null);setData({login:true});return;}
      const d=await res.json();
      if(controller.signal.aborted)return;
      if(!res.ok)throw Error(typeof d.detail==="string"?d.detail:"请刷新农场");
      offset.current=d.now-Date.now()/1000;
      setNow(d.now);setData(d);
      if(action==="finish"&&d.me?.outcome)play(d.me.outcome.won?"won":"lost");
      else if(!background&&(!d.me?.trash?.length||action==="clean"))play(action);
      if(!background||d.message||d.me?.outcome)notify(d.message&&!d.me?.outcome?{text:d.message}:null);
      else notify(old=>old?.error?null:old);
      if(d.me?.trash?.length)setPanel(null);
      if(!background||selectedMagic.current&&(d.magic?.used||d.magic?.today!==selectedMagic.current)){
        arm(false);
        if(selectedMagic.current)choose("萝卜");
        selectedMagic.current=null;
      }
      if(action==="read_updates")setHistory(false);
      if(action==="switch")change(false);
      if(action==="visit"||action==="view"){showPet(false);change(false)}
      return d;
    }catch(e){if(!controller.signal.aborted)notify({text:e instanceof SyntaxError?"农场暂时不可用":e.message,error:true});}
    finally{
      clearTimeout(timer);
      if(refreshRequest.current===controller)refreshRequest.current=null;
      if(!background){setBusy(false);lock.current=false;}
    }
  },[play]);
  useEffect(()=>{
    const first=setTimeout(()=>run("view",{entering:true}),0);
    const timer=setInterval(()=>setNow(Date.now()/1000+offset.current),250);
    return ()=>{clearTimeout(first);clearInterval(timer);};
  },[run]);
  useEffect(()=>{
    if(!me||fight)return;
    const refresh=()=>{if(!document.hidden)run("refresh",{target:visit?.id});};
    const timer=setInterval(refresh,60000);
    const due=Math.min(data.magic?.reset??Infinity,me.banana_due??Infinity);
    const rollover=Number.isFinite(due)?setTimeout(refresh,Math.max(500,(due-data.now)*1000+150)):null;
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      clearInterval(timer);
      clearTimeout(rollover);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[me,visit,fight,run,data]);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/updates.json",{cache:"no-store",signal:controller.signal})
      .then(res=>res.json())
      .then(items=>setNews(items.filter(item=>item.farm)))
      .catch(()=>{}); // Keep the farm playable if the feed is unavailable.
    return ()=>controller.abort();
  },[]);
  const events=me?.events||[];
  const unread=me ? Math.max(0,news.length-(me.farm_seen??news.length-1)) : 0;
  const showNews=!closed&&me&&!visit&&!fight&&!me.outcome&&!events.length&&news.length>0&&(showHistory||unread>0);
  const pet=visit?.pet||me?.pet;
  const guest=visit&&me.away_to===visit.id&&me.away_until>now
    ?{...me.pet,until:me.away_until,name:me.pet.nickname||"我的小狗"}:(visit||me)?.guest;
  const playing=guest?.until>now;
  const cleaning=!!me?.trash?.length&&!fight&&!me.outcome;
  const petMenu=!!(pet&&me?.social&&(!visit||visit.help));
  const view=(target=0)=>run("view",{target});
  const neighbors=data?.neighbors||[];
  const inactive=neighbors.filter(n=>n.inactive);
  const neighbor=n=><button className="ff-neighbor" key={n.id} onClick={()=>{
    run("visit",{target:n.id});
    document.querySelector(".ff").scrollTop=0;
  }}>
    <span>{n.npc?"👴":"🐾"} {n.name} · Lv.{n.pet.level}</span>
    <b>{n.available?"可以偷菜":"去看看"} ›</b>
  </button>;
  const plots=(visit||me)?.plots||[];
  const next=plots.indexOf(null);
  const opened=plots.filter(p=>p!==null).length;
  const magic=data?.magic, today=magic?.today, special=magic?.seeds[today];
  const icon=name=>data.crops[name]?.[3]||magic?.seeds[name]?.[3]||"🌿";
  return <main className="ff" {...audio.events}><div className="ff-wrap">
    <header><BackButton /><strong>灵宠农场</strong><GameSound audio={audio}/>
      {me?<b>🪙 {me.coins}</b>:<span>🌾</span>}</header>
    {note&&<div role="status" className="ff-note">{note}{notice.error&&<button onClick={()=>view(visit?.id)}>刷新</button>}</div>}
    <div className="ff-tools">
      {me&&!visit&&data.reward>0&&<button disabled={busy||me.day===me.signed} onClick={()=>run("checkin")}>
        {me.day===me.signed?"已签到":"签到 +"+data.reward}<small>连签 {me.streak??0} 天</small></button>}
      {me&&!visit&&<button disabled={busy} aria-expanded={changing} onClick={()=>{showPet(false);select(pet.dog??0);change(!changing);}}>换灵宠</button>}
      {me&&!visit&&news.length>0&&<button onClick={()=>{setClosed(false);setHistory(true);}}>更新记录</button>}
    </div>
    {data?.boards?<GuideButtons panel={panel} select={setPanel}/>:
      <div className="ff-guides"><button onClick={()=>setPanel("rules")}>农场规则</button></div>}
    {!cleaning&&panel&&(panel==="rules"||data?.boards)&&<FarmInfo panel={panel} select={setPanel} boards={data?.boards}>
      <section className="ff-manual">
      <h3>种植与卖菜</h3>
      <p>开垦土地，选种后点地播种，再浇水。普通土地每茬随机产出 12～20 个，高级土地按播种时的倍率增产，成熟后点地收获。收获和偷来的菜都进菜篮，手动卖出才有金币。番茄和南瓜按半金币精确结算。</p>
      {data?.crops&&<table><thead><tr><th>作物</th><th>种价</th><th>单价</th><th>保底</th><th>成熟时间</th></tr></thead>
        <tbody>{Object.entries(data.crops).map(([name,[cost,value,time]])=><tr key={name}>
          <td>{icon(name)} {name}</td><td>{cost} 金</td><td>{value} 金</td><td>{Math.ceil(cost/value)} 个</td><td>{time/3600} 小时</td>
        </tr>)}</tbody></table>}
      {magic&&<><h3>每日魔法种子</h3>
        <p>北京时间零点换新。每天每人限种一次，选中后点地扣 2 金。跨天保留已播种的效果，覆盖不返还次数。收获奖励归主人，不随土地倍率翻倍。</p>
        {Object.entries(magic.effects).map(([fruit,effect])=><p key={fruit}><strong>{icon(fruit)} {fruit}</strong> · {effect}</p>)}
      </>}
      <h3>灵宠成长</h3>
      <p>首次喂食后开始成长，离线也有效。喂食后 24 小时内正常成长，之后降至 30%，满三天暂停。</p>
      <p>5 级进入青年，13 级成年。从 1 级起最快十年升到 100 级。随时可更换灵宠，降 5 级，最低保留 1 级。</p>
      <h3>灵宠互动</h3>
      <p>点击小狗取名或摸摸脑袋，每天可抚摸 5 次。抚摸、喂食、帮忙各加 2 点亲密度，串门双方各加 3 点，上限 100。连续 72 小时未喂食扣 3 点，此后每满 24 小时再扣 3 点，最低为 0。不同性格有专属双倍互动。亲密度达到 20、60、100 时解锁新称号。</p>
      <p>去邻居家点小狗即可串门或互助。串门会在对方农场留下 3～6 件垃圾，最多累积 9 件，主人点完才能继续游戏。串门持续 3 小时，可以一起玩或挖到金币，不影响防守。串门和互助每天各 5 次，每家各一次。</p>
      <p>浇水和除草自动选择第一块适合的地，除草缩短剩余时间 20%，萝卜无需除草。可以花 10 金币喂饥饿的小狗，首次喂食留给主人。洗澡增加对方亲密度，看家让对方一小时内防守胜率提升 3 个百分点。</p>
      <h3>签到与串门</h3>
      <p>首日签到领 20 金币，连续每天多领 2 金币，第 7 天起每天 32 金币。漏签后从头计算。签到、偷菜和主动对决次数在北京时间零点刷新。</p>
      <p>拜访不会触发对决。偷菜只争作物，每块地每天限试一次，失败或换种也不重置。成功可拿 1～3 个，剩余可偷数量不足时按实际数量拿取。每块地保留足够再买一颗种子的收成。</p>
      <h3>灵宠对决</h3>
      <p>主动对决每天限 10 次，防守不占次数。不限余额，双方各暂扣 5 金币，胜者获得 10 金币。仅主动对决可使余额为负，购买仍需足额金币。</p>
      <p>等级差决定基础胜率。左右拖动小狗接食物，每个增加 1.5 个百分点，合计向下取整，单场最多增加 15 个百分点。</p>
      </section>
    </FarmInfo>}
    {data?.gift&&!me&&<div className="ff-gift"><b>🎁 新手大礼包</b> 888 金币 · 小狗直升 6 级</div>}
    <section className="ff-sky">
      {petMenu?<button className="ff-friend" aria-expanded={interact} onClick={()=>{
        change(false);showPet(!interact);
      }}>
        {playing?<div className="ff-play" aria-label={guest.name+"和灵宠一起玩球"}>
          <Dog stage={pet.stage} dog={pet.dog}/><i aria-hidden="true"/><Dog stage={guest.stage} dog={guest.dog}/>
        </div>:<Dog key={me.social.pats} stage={pet.stage} dog={pet.dog}/>}
        <span>{interact?"收起互动":visit?"串门与互助":"摸摸我"} {pet.bond>0?"♥ "+pet.bond:""}</span>
      </button>:<Dog stage={data?.gift?"青年":pet?.stage} dog={pet?.dog??pick}/>}
      <div className="ff-info">
        <small>{visit?visit.name+" 的农场":me?pet.nickname||pups[pet.dog??0]:"欢迎来到风铃谷"}</small>
        <h2>{pet?pet.stage+" · Lv."+pet.level:"领养第一只灵宠"}</h2>
        {pet?<><progress value={pet.progress} max="100"/>
        <div>{pet.level===100?"已满级":pet.remaining==null?"":"升级还需 "+duration(pet.remaining)+" 成长"}</div>
        <div>{pet.waiting?"等待首次喂食 · 尚未成长":pet.speed===100?"饱腹 · 正常成长":pet.speed?"饥饿 · 30% 成长":"饥饿 · 已暂停成长"}</div>
        {visit?<button onClick={()=>view()}>回我的农场</button>:
        <button disabled={busy||(!pet.waiting&&now-me.fed<3600)} onClick={()=>run("feed")}>
          {pet.waiting?"首次喂食 · 10 金":now-me.fed<3600?"刚吃饱啦":"买饲料并喂食 · 10 金"}</button>}</>:
        data?.login?<Link to="/?next=farm">登录后领取 →</Link>:<button disabled={busy||!data} onClick={()=>run("adopt",{dog:pick})}>{data?data.gift?"领取 6 级小狗和 888 金币":"领取小狗和 100 金币":note?"请点击上方刷新":"正在进村…"}</button>}
      </div>
    </section>
    {interact&&petMenu&&<Puppy key={visit?.id||"home"} me={me} visit={visit} now={now} run={run} busy={busy}/>}
    {data&&!data.login&&!visit&&(!me||changing)&&<section className="ff-card ff-select">
        <h3>{me?"更换灵宠":"开服领养 · 挑选你的小狗"}</h3>
        <div className="ff-picks">{pups.map((name,i)=><button key={name} aria-pressed={pick===i} onClick={()=>select(i)}>
          <Dog dog={i} stage={me?(pet.level<5?"幼年":pet.level<13?"青年":"成年"):data.gift?"青年":"幼年"}/>{name}
        </button>)}</div>
        {me?<><p>更换为{pups[pick]}后，等级从 {pet.level} 变为 {Math.max(1,pet.level-5)}，饱腹状态保持不变。</p>
          <div className="ff-row"><button onClick={()=>change(false)}>取消</button>
          <button disabled={pick===pet.dog||busy} onClick={()=>run("switch",{dog:pick})}>确认更换</button></div></>:
          <p>已选{pups[pick]}，点击上方领取。五种灵宠的成长和对决规则相同。</p>}
    </section>}
    {me&&<>
      {visit&&<section className="ff-card ff-duel">
        <div className="ff-row"><strong>主动对决 {me.used} / {data.limit}</strong>
          <button disabled={busy||me.used>=data.limit} onClick={()=>run("duel",{target:visit.id})}>主动对决</button></div>
        <p>主动对决输赢各 5 金币，余额可为负。偷菜只争作物，无金币奖惩，不占主动次数。</p>
      </section>}
      <div className="ff-pasture">
        <div className="ff-grid">{(visit||me).plots.map((p,i)=>{
          const name=p?.crop, mature=p?.ready&&now>=p.ready;
          const level=(visit||me).soils?.[i]??0;
          const soil=data.soils?.[level];
          const sow=armed&&!visit;
          const cost=(data.crops[seed]||magic.seeds[seed])[0];
          const action=sow?(!p?"open_sow":name?"replace":"sow"):!p?"open":!name?"sow":!p.ready?"water":mature?"harvest":null;
          const text=sow&&(p||i===next)?(!p?"开垦并种 · "+((data.prices?.[opened]??10)+cost)+" 金":name?"换种"+seed:"种"+seed):!p?i===next?"开垦 · "+(data.prices?.[opened]??10)+" 金":"第 "+(i+1)+" 块":!name?"种"+seed:!p.ready?name+" · 浇水":mature?"收获"+name:name+" "+duration(p.ready-now);
          return <button key={i} data-soil={level} className={(!p?i===next&&!visit?"wild next ":"wild ":"")+(mature?"ripe":"")} disabled={busy||(visit?!p?.can:!action||(!p&&i!==next))}
            onClick={()=>{
              if(visit)return run("steal",{plot:i,target:visit.id});
              if(action==="replace"&&!window.confirm("确认覆盖第 "+(i+1)+" 块地的"+name+"？原作物和收成将丢失，消耗 "+cost+" 金币改种"+seed+"，需另行浇水。")){
                selectedMagic.current=null;choose("萝卜");arm(false);
                return;
              }
              run(action,{plot:i,crop:seed,previous:p?.id});
            }}>
            {level>0&&<em>{soil.name} ×{soil.factor}</em>}
            <span>{!p?i===next&&!visit?"⛏️":"🌿":!name?"🌰":mature?icon(name):!p.ready?"💧":"🌱"}</span>
            <b>{visit?(p?.tried?"今日已试":p?.can?"偷"+name:mature?"不可偷":name||"空地"):text}</b>
            {mature&&name==="繁荣·草莓"&&now<p.ready+3600&&<small>+300 · {duration(p.ready+3600-now)}</small>}
            {mature&&name==="灵巧·香蕉"&&<small>{duration(p.ready+3600-now)} 后入篮</small>}
            {mature&&p.stock&&<small>剩 {p.stock[0]} · {p.stock[1]?"可偷 "+p.stock[1]:"已保护"}</small>}
          </button>;
        })}</div>
      </div>
      {!visit&&data.soils&&data.offer!==undefined&&<details className="ff-card ff-soils">
        <summary>土地升级 · 下茬产能相当于 {plots.reduce((sum,p,i)=>sum+(p?data.soils[me.soils[i]].factor:0),0)} 块普通地</summary>
        <p>开垦全部 9 块后，逐块升为黑土地，再全部升银、升金。每升一块费用递增，下次播种生效。升级后需留 5 金买种子。</p>
        <table><thead><tr><th>土地</th><th>首块</th><th>每次加价</th><th>每茬产量</th></tr></thead>
          <tbody>{data.soils.slice(1).map(s=><tr key={s.name}><td>{s.name}</td><td>{s.cost}</td><td>+{s.step}</td><td>{12*s.factor}～{20*s.factor}</td></tr>)}</tbody>
        </table>
        <p>{opened<plots.length?`还需开垦 ${plots.length-opened} 块土地`:data.offer?
          `${data.soils[data.offer.level+1].name} · ${data.offer.done}/9 · 下一块 ${data.offer.cost} 金`:"全部金土地 · 已满级"}</p>
        {plots.map((p,i)=>{
          if(!p)return null;
          const level=me.soils[i], current=data.soils[level], nextSoil=data.soils[level+1];
          const locked=data.offer?.level!==level;
          const missing=(data.offer?.cost||0)+5-me.coins;
          return <div key={i} className="ff-row">
            <strong>{i+1} 号 · {current.name} ×{current.factor}
              {p.crop&&(p.factor||1)!==current.factor&&<small>本茬仍为 ×{p.factor||1}</small>}</strong>
            {nextSoil?<button disabled={busy||locked||missing>0} onClick={()=>{
              if(window.confirm(`花费 ${data.offer.cost} 金币，将第 ${i+1} 块升级为${nextSoil.name}？下次播种起产量 ×${nextSoil.factor}。`))
                run("upgrade_soil",{plot:i,soil:level,quote:data.offer.cost});
            }}>{locked?(opened<plots.length?"未解锁":"本轮已升"):missing>0?"还差 "+missing+" 金":"升"+nextSoil.name+" · "+data.offer.cost+" 金"}</button>:<b>已满级</b>}
          </div>;
        })}
      </details>}
      {!visit&&Object.keys(me.basket||{}).length>0&&<div className="ff-row ff-basket">
        <strong>🧺 菜篮 · {Object.entries(me.basket).map(([crop,item])=>crop+" × "+item.count).join("、")}</strong>
        <button disabled={busy} onClick={()=>run("sell_basket")}>
          全部卖出 +{Object.values(me.basket).reduce((sum,item)=>sum+item.value,0)} 金币</button>
      </div>}
      <section className="ff-card">
        <div className="ff-row"><h3>{visit?"邻居的菜地":"种子铺 · 已垦 "+opened+"/"+plots.length}</h3>
          <button onClick={()=>view(visit?.id)}>↻ 刷新</button></div>
        {!visit&&<div className="ff-shop">{Object.entries(data.crops).map(([name,[cost,,time]])=>
          <button key={name} disabled={busy} aria-pressed={armed&&seed===name} onClick={()=>{selectedMagic.current=null;play("tap");choose(name);arm(true);}}>{icon(name)} {name}<br/><small>{cost} 金 · {time/3600}时</small></button>)}</div>}
        {!visit&&special&&<div className="ff-magic">
          <div className="ff-row"><strong>✨ 今日魔法种子</strong><small>{duration(magic.reset-now)} 后换新</small></div>
          <div className="ff-row">
            <div><b>{icon(today)} {today}</b><small>{special[2]/3600} 小时成熟 · 每个卖 {special[1]} 金</small></div>
            <button disabled={busy||magic.used||now>=magic.reset} aria-pressed={armed&&seed===today}
              onClick={()=>{selectedMagic.current=today;play("tap");choose(today);arm(true);}}>{magic.used?"今日已种":armed&&seed===today?"已选中":special[0]+" 金选种"}</button>
          </div>
          <p>{magic.effects[today]}</p>
          <small>每日限种 1 次 · 北京时间零点刷新</small>
        </div>}
        {armed&&!visit&&<button onClick={()=>{selectedMagic.current=null;choose("萝卜");arm(false);}}>取消选种</button>}
        {visit?.npc&&<p>老爷爷每 20 分钟轮熟一块地，通常有 3～4 块成熟。每块地每天限试一次，补种不会重置次数。</p>}
        {visit?<p>每块地每天只能尝试一次，成功拿 1～3 个，保底收成不能偷。</p>:armed&&<p>点地播种，除晨露橙子外需再点「浇水」。覆盖已有作物前需要确认。</p>}
      </section>
      <section className="ff-card"><div className="ff-row"><h3>邻居农场</h3><small>主动对决 {me.used} / {data.limit}</small></div>
        {!data.neighbors.length&&<p>暂时没有邻居，等朋友领取灵宠后就能来串门了。</p>}
        {neighbors.filter(n=>!n.inactive).map(neighbor)}
        {inactive.length>0&&<details className="ff-inactive">
          <summary>7 天未进入农场 · {inactive.length} 人</summary>
          {inactive.map(neighbor)}
        </details>}
      </section>
    </>}
    {showNews&&<div className="ff-shade">
      <section className="ff-card ff-events ff-news" role="dialog" aria-modal="true" aria-label="农场更新">
        <h2>🌾 {showHistory?"农场更新记录":"农场有新变化"}</h2>
        <div>{news.slice(0,showHistory?news.length:unread).map(item=><article key={item.id}>
          <time>{new Date(item.time*1000).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"})} · #{item.id}</time>
          <div>{item.text}</div>
        </article>)}</div>
        <button disabled={busy} onClick={()=>{setClosed(true);setHistory(false);if(unread)run("read_updates",{seen:news.length});}}>
          {unread?"知道了，进入农场":"返回农场"}
        </button>
      </section>
    </div>}
    {!fight&&me?.outcome&&<div className="ff-shade"><section role="dialog" aria-modal="true" aria-label="对决结果" className="ff-card">
      <h2>{me.outcome.won?"🏆 对决获胜":"🐾 对决失败"}</h2>
      <p>{me.outcome.text}</p>
      <b>当前余额 · {me.coins} 金币</b>
      <button disabled={busy} onClick={()=>run("dismiss",{token:me.outcome.token,target:visit?.id})}>确认结果</button>
    </section></div>}
    {!fight&&!me?.outcome&&events.length>0&&<div className="ff-shade"><section role="dialog" aria-modal="true" aria-label="农场动态" className="ff-card ff-events">
      <h2>农场动态 · {events.length}</h2>
      <div>{events.map(e=><article key={e.id}>
        <time>{new Date(e.time*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false})} 北京时间</time>
        <div>{e.text}</div>
      </article>)}</div>
      <button disabled={busy} onClick={()=>run("read",{seen:events[0].id,target:visit?.id})}>我知道了</button>
    </section></div>}
    {cleaning&&!events.length&&!showNews&&<Cleanup me={me} run={run} error={notice?.error?note:null}/>}
    {fight&&<Battle play={play} key={fight.token} fight={fight} pet={me.pet} offset={offset} run={run} busy={busy} note={note}/>}
  </div></main>;
}
