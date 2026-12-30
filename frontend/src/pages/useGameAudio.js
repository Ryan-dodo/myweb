import {useCallback,useEffect,useRef,useState} from "react";

// Short synthesized effects: start Hz, end Hz, seconds, gain, delay, wave.
const effects={
  tap:[[530,260,.046,.035]],
  twist:[[1680,810,.055,.043,0,"triangle"],[2290,1550,.047,.032,.044],[780,350,.045,.03,.065]],
  fall:[[480,100,.13,.055,0,"triangle"],[175,63,.09,.065,.12]],
  box:[[1180,1520,.09,.049],[2340,2220,.14,.026,.032]],
  won:[[530,1450,.17,.055],[1680,2120,.24,.028,.105]],
  lost:[[320,105,.24,.058,0,"triangle"]],
  fire:[[920,260,.055,.027]],
  plant:[[245,93,.081,.061,0,"triangle"],[350,135,.06,.04,.065]],
  water:[[540,940,.075,.039],[445,780,.085,.035,.072],[700,1270,.08,.028,.14]],
  harvest:[[320,830,.09,.053],[620,1280,.1,.033,.065]],
  coins:[[1540,1490,.14,.04],[2690,2610,.1,.021],[1890,1810,.16,.035,.075]],
  pet:[[360,650,.092,.048,0,"triangle"],[550,420,.08,.033,.08]],
};
const farm={
  open:"plant",sow:"plant",open_sow:"plant",replace:"plant",water:"water",water_friend:"water",
  harvest:"harvest",weed:"harvest",sell_basket:"coins",checkin:"coins",upgrade_soil:"won",
  feed:"pet",feed_friend:"pet",pat:"pet",playdate:"pet",adopt:"pet",bath:"water",
  duel:"tap",steal:"tap",clean:"tap",switch:"pet",guard:"tap"
};

export function useGameAudio(game){
  const key=game+".sound";
  const [enabled,setEnabled]=useState(()=>{
    try{return localStorage.getItem(key)!=="off"}catch{return true}
  });
  const ctx=useRef(null),last=useRef(-1);
  useEffect(()=>()=>{ctx.current?.close().catch(()=>{});ctx.current=null},[]);
  const unlock=useCallback(()=>{
    if(!enabled)return;
    try{
      const audio=ctx.current??=new (window.AudioContext||window.webkitAudioContext)();
      if(audio.state!=="running")audio.resume().catch(()=>{});
    }catch{/* Embedded browsers may disable Web Audio. */}
  },[enabled]);
  const play=useCallback((name,combo=1)=>{
    const audio=ctx.current, parts=effects[name]||effects[farm[name]];
    if(!audio||!parts||document.hidden)return;
    try{
      const now=audio.currentTime;
      if(now-last.current<.055&&!["won","lost","box"].includes(name))return;
      last.current=now;
      let tones=parts;
      if(combo>=2 && name!=="lost" && name!=="won"){
        // A rising chirp over the mechanical click. Alternate at the ceiling.
        const step=combo<=10 ? combo-2 : 8-combo%2;
        const hz=600*2**(step/8);
        tones=[...parts,[hz*.86,hz,.15,.052,.025]];
      }
      for(const [from,to,length,volume,delay=0,type="sine"] of tones){
        const source=audio.createOscillator(),gain=audio.createGain(),at=now+delay;
        source.type=type;
        source.frequency.setValueAtTime(from,at);
        source.frequency.exponentialRampToValueAtTime(to,at+length);
        gain.gain.setValueAtTime(0,at);
        gain.gain.linearRampToValueAtTime(volume,at+.004);
        gain.gain.exponentialRampToValueAtTime(.0001,at+length);
        source.connect(gain).connect(audio.destination);
        source.start(at);
        source.stop(at+length+.005);
      }
    }catch{/* Sound must never interrupt a move. */}
  },[]);
  function toggle(){
    if(enabled){
      ctx.current?.close().catch(()=>{});
      ctx.current=null;
      last.current=-1;
    }
    setEnabled(!enabled);
    try{localStorage.setItem(key,enabled?"off":"on")}catch{/* Session only. */}
  }
  return {play,enabled,toggle,events:{onPointerDownCapture:unlock,onKeyDownCapture:unlock,onClickCapture:unlock}};
}
