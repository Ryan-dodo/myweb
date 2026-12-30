import {useEffect, useState} from "react";

const designs = [
  ["心动时刻",[
    "..rrr...rrr..",
    ".rpwpr.rpppr.",
    "rpwwpprpppppr",
    "rpwpppppppppr",
    "rpppppppppppr",
    ".rpppppppppr.",
    "..rpppppppr..",
    "...rpppppr...",
    "....rpppr....",
    ".....rpr.....",
    "......r......"
  ]],
  ["星际启航",[
    "......r......",
    ".....rrr.....",
    "....rrrrr....",
    ".y..wwwww....",
    "....wbbbw..y.",
    "....wbwbw....",
    "...rwbbbwr...",
    "..rrwwwwwrr..",
    "..rrwwwwwrr..",
    "..r.bbbbb.r..",
    ".....oyo.....",
    ".....yyy.....",
    "......o......"
  ]],
  ["向阳花开",[
    ".....yyy.....",
    "..yy.yyy.yy..",
    "..yyyyyyyyy..",
    "...yyoooyy...",
    ".yyyoowooyyy.",
    ".yyyoooooyyy.",
    "...yyoooyy...",
    "..yyyyyyyyy..",
    "..yy.yyy.yy..",
    ".....yyy..gg.",
    ".gg...g..ggg.",
    "..ggg.gggg...",
    ".....gg......"
  ]],
  ["橘猫来啦",[
    ".o.........o.",
    ".oo.......oo.",
    ".opo.....opo.",
    ".opooooooopo.",
    "ooooyoyoyoooo",
    "ooooyoyoyoooo",
    "ooobooooobooo",
    "ooobwwwwwbooo",
    ".oowwwpwwwoo.",
    "..wwwwwwwww..",
    "....wwwww...."
  ]]
];
const inks={r:"#f74558",p:"#ff94b4",w:"#fff4df",y:"#ffda52",g:"#48d88f",o:"#ff9036",b:"#4789ed"};
const pictures=designs.map(([name,rows])=>({
  name,
  dots:rows.flatMap((row,y)=>Array.from(row,(c,x)=>({
    x,y:y+Math.floor((13-rows.length)/2),color:inks[c]
  })).filter(dot=>dot.color)).reverse()
}));

export default function ScrewArt({play,level,next,notice,retry}){
  const {name,dots}=pictures[(level-1)%pictures.length];
  const [count,setCount]=useState(0);
  const [held,hold]=useState(false);
  const done=count===dots.length;
  useEffect(()=>{
    if(done)play("won");
    else if(count%2===1)play("fire");
  },[count,done,play]);
  useEffect(()=>{
    if(!held||done)return;
    const stop=()=>hold(false);
    const timer=setInterval(()=>setCount(n=>Math.min(n+1,dots.length)),64);
    window.addEventListener("blur",stop);
    document.addEventListener("visibilitychange",stop);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener("blur",stop);
      document.removeEventListener("visibilitychange",stop);
    };
  },[held,done,dots]);
  return <section className="bolt-art" role="dialog" aria-modal="true" aria-labelledby="art-title">
    <div className="bolt-score">✦ 第 {level} 关通过 · 奖励工坊 ✦</div>
    <h2 id="art-title">{done?name+" · 完成！":"螺丝像素画"}</h2>
    <div className="art-grid" role="img" aria-label={name}>
      {dots.map(({x,y,color},i)=><i key={i} style={{gridColumn:x+1,gridRow:y+1,
        "--tone":color,"--dx":(6-x)*100+"%","--dy":(14-y)*100+"%"}}>
        {i<count&&<span className="bolt-head"/>}
      </i>)}
    </div>
    <div className="art-meter">{done?"完美收工！":held?"装配中":"长按发射，松开暂停"} · {count} / {dots.length}</div>
    {!done&&<button className="art-fire"
      onPointerDown={e=>{if(e.button===0){e.currentTarget.setPointerCapture(e.pointerId);hold(true)}}}
      onPointerCancel={()=>hold(false)} onPointerUp={()=>hold(false)} onLostPointerCapture={()=>hold(false)}
      onBlur={()=>hold(false)} onContextMenu={e=>e.preventDefault()}
      onKeyDown={e=>{if([" ","Enter"].includes(e.key)){e.preventDefault();hold(true)}}}
      onKeyUp={()=>hold(false)}>↑ 长按发射</button>}
    <small role="status">{notice}</small>
    {retry?<button className="art-next" onClick={retry}>重试保存</button>:
      <button disabled={!next} className={done?"art-next":"art-skip"} onClick={next}>{done?"下一关 →":"跳过，进入下一关"}</button>}
  </section>;
}
