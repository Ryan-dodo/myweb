import { covers, planLayer, pendulum, poseAt, release, shape } from "./platePhysics.js";
export const capacity = 5;
export const colors = ["红", "蓝", "黄", "绿", "紫", "橙"];

// Bolt offsets are local to the plate. Shared world coordinates keep the
// visible holes, moving silhouettes and the physics pivots aligned.
function rail(x,y,w,angle,tint,radius=24) {
  const d=w/2-24;
  return {x,y,w,h:48,radius,angle,tint,points:[[-d,0],[0,0],[d,0]]};
}

function hub(x,y,w,angle,kind,tint) {
  const r=w*.265;
  return {x,y,w,h:w,radius:kind===4 ? 13 : w/2,sides:kind>4 ? kind : 0,angle,tint,
    points:[[0,-r],[-r*.866,r/2],[r*.866,r/2]]};
}

export function levelSpec(level) {
  const style=(level-1)%6;
  const count=level<=13 ? 9+level : level<=25 ? 9+level : 35+(level-26)%4;
  return {style,count,name:["风车","蜂巢","栈桥","星环","双塔","花瓣"][style]};
}

function layout(level) {
  const blue="#72caff", rose="#ff94ac", gold="#ffd27a", mint="#69e4c1", lilac="#b29aff";
  const twist=(level%3-1)*6;
  const plates=[
    // Two additional assemblies appear underneath the remaining parts.
    hub(107,130,136,25,6,gold), hub(245,220,142,-13,4,mint),
    rail(178,164,285,-38,rose), rail(180,175,250,42,blue,10),
    rail(142,103,222,22,lilac),rail(225,250,226,29,gold),
    hub(180,182,147,18,8,blue), rail(171,178,260,-57,mint),
    // Cross braces and edge pieces.
    rail(126,180,321,81,blue),rail(239,180,322,101,gold,10),
    rail(180,135,322,-8,mint),rail(180,225,324,9,lilac),
    rail(180,180,296,43,rose),
    hub(65,65,100,-17,4,blue),hub(295,64,110,21,0,gold),
    hub(66,295,116,-27,6,lilac),hub(298,296,104,32,8,mint),
    rail(174,82,166,17+twist,rose,11),rail(274,168,162,104+twist,blue),
    rail(190,277,172,18+twist,gold),rail(83,189,168,108+twist,rose),
    hub(180,179,128,-14+twist,[0,8,6][(level-1)%3],mint),
  ];
  // Intersecting braces belong to separate physical planes.
  const layers=[0,0,1,2,3,3,4,5,6,6,7,7,8,9,9,9,9,10,10,10,10,10];
  const {style,count}=levelSpec(level);
  const hues=[mint,rose,blue,gold,lilac];
  const hue=i=>hues[(i+Math.floor(level/6))%5];
  const ring=(n,d,w,kind,phase)=>Array.from({length:n},(_,i)=>{
    const a=phase+i*360/n, rad=a*Math.PI/180;
    const x=180+d*Math.cos(rad), y=180+d*Math.sin(rad);
    return kind===1?rail(x,y,w,a+90,hue(i)):hub(x,y,w,a+twist,kind,hue(i));
  });
  const phase=(Math.floor(level/6)*17)%60;
  const fronts=[
    plates.slice(-5),
    [...ring(6,112,104,6,phase),hub(180,180,108,0,6,lilac)],
    [rail(180,75,283,0,rose),rail(180,285,283,0,mint),
      hub(80,180,108,0,4,blue),hub(280,180,108,0,4,gold),rail(180,180,147,90,lilac)],
    [...ring(5,125,140,1,phase),hub(180,180,145,phase,8,gold)],
    [rail(60,180,294,90,blue,9),rail(300,180,294,90,rose,9),
      hub(180,95,130,twist,4,mint),hub(180,265,134,-twist,0,gold)],
    [...ring(5,116,110,0,phase),hub(180,180,112,phase,6,mint)],
  ];
  const front=fronts[style];
  plates.splice(17,5,...front);
  layers.splice(17,5,...front.map(()=>10));
  // Vary the inner frame independently from the top assembly.
  if(style!==0){
    for(const i of [0,1,6,13,14,15,16]){
      const p=plates[i];
      plates[i]=hub(p.x,p.y,Math.min(p.w,110),p.angle+phase,[0,6,8,4][(level+i)%4],hue(i));
    }
    plates[12]=rail(180,180,264,15+style*25,hue(2));
  }
  while(plates.length<count){
    const i=count-plates.length, a=(level*31+i*67)%180;
    plates.unshift(i%3===0?hub(120+i*53%120,120+i*29%120,158,a,[0,6,8][i%5%3],hue(i)):
      rail(180+34*Math.sin(i),180+34*Math.cos(i),230+i%4*12,a,hue(i),i%2?10:24));
    layers.unshift(-i);
  }
  const trim=plates.length-count;
  plates.splice(0,trim);
  layers.splice(0,trim);
  return plates.map((p,i)=>{
    const turn=(level-1)%4;
    for(let n=0;n<turn;n++) [p.x,p.y]=[360-p.y,p.x];
    const angle=(p.angle+turn*90)*Math.PI/180;
    const c=Math.cos(angle),s=Math.sin(angle);
    const bolts=p.points.map(([u,v],j)=>({
      id:i*3+j,plate:i,x:p.x+c*u-s*v,y:p.y+s*u+c*v,
      left:50+100*u/p.w,top:50+100*v/p.h,
    }));
    return shape({...p,layer:layers[i],angle,bolts,reveal:Math.max(0,Math.ceil((count-i-14)/4))*4+(count-i>18?1:0)});
  });
}
function shuffle(list) {
  const copy = [...list];
  for (let i=copy.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}

export function positions(game, now) {
  return game.plates.map((plate,i)=>poseAt(plate,game.motion[i],now));
}

export function available(game, bolt, poses=game.rest) {
  if (game.result || game.plates[bolt.plate].reveal > game.fallen.size || game.removed.has(bolt.id)) return false;
  for (let i=bolt.plate+1;i<poses.length;i++) {
    if (covers(game.plates[i],poses[i],bolt)) return false;
  }
  return true;
}

export function take(game, bolt, frames, now=0, poses=game.rest, animate=false) {
  if (!available(game,bolt,poses)) return game;
  const removed = new Set(game.removed).add(bolt.id);
  const fallen = new Set(game.fallen);
  const motion = game.motion.slice();
  const rest = [...game.rest];
  const i=bolt.plate, p=game.plates[i];
  const remaining=p.bolts.filter(b=>!removed.has(b.id));
  if (remaining.length===1) motion[i]=pendulum(p,remaining[0],now);
  if (!remaining.length) {
    fallen.add(i);
    motion[i]=release(p,motion[i],now);
  }
  if (animate && remaining.length<=1) {
    planLayer(game.plates,motion,p.layer,now);
    game.plates.forEach((plate,j)=>{
      if (plate.layer===p.layer) rest[j]=poseAt(plate,motion[j]);
    });
  } else rest[i]=poseAt(p,motion[i]);
  const idle = [...game.idle, game.paint[bolt.id]];
  const boxes = game.boxes.map(box => box && {...box});
  const deck = [...game.deck];
  for (let i=0;i<boxes.length;i++) {
    while (boxes[i]) {
      const box = boxes[i];
      const match = idle.indexOf(box.color);
      if (match < 0) break;
      idle.splice(match,1);
      box.count++;
      // Snapshot each transfer, including consecutive full boxes.
      frames?.push({ boxes: boxes.map(b => b && {...b}), idle: [...idle], match, index:i });
      if (box.count === 3) {
        // Prefer a different color and avoid duplicate active boxes when possible.
        let index = deck.findIndex(c => c !== box.color && c !== boxes[1-i]?.color);
        if (index < 0) index = deck.findIndex(c => c !== boxes[1-i]?.color);
        boxes[i] = deck.length ? {color:deck.splice(Math.max(0,index),1)[0],count:0} : null;
        frames?.push({ boxes: boxes.map(b => b && {...b}), idle: [...idle] });
      }
    }
  }
  const result = idle.length >= capacity ? "lost" : removed.size === game.paint.length ? "won" : null;
  return {...game,removed,fallen,motion,rest,idle,boxes,deck,result};
}

export function newGame(level=1) {
  const plates = layout(level);
  const bolts = plates.flatMap(p => p.bolts).reverse();
  const palette = shuffle(colors.map((_,i)=>i)).slice(0,Math.min(6,3+Math.floor(level/4)));
  const pool = plates.map((_,i) => palette[i % palette.length]);
  const base = { level, plates, motion:[], rest:plates.map(p=>poseAt(p)), bolts, removed:new Set(), fallen:new Set(), idle:[], result:null };
  // Pre-shuffle box order so a successful simulation proves a legal path exists.
  for (let attempt=0;attempt<40;attempt++) {
    // Long boards rarely survive a global shuffle. Gradually constrain
    // color mixing to nearby boxes, still testing the entire route.
    const group=attempt<10?pool.length:attempt<25?6:4;
    const deck = attempt<10 ? shuffle(pool) : [...pool];
    const paint=[];
    for(let i=0;i<deck.length;i+=group){
      paint.push(...shuffle(deck.slice(i,i+group).flatMap(c=>[c,c,c])));
    }
    const first = deck.shift();
    const boxes = [first, deck.splice(deck.findIndex(c => c !== first),1)[0]];
    const game = {...base, deck, boxes:boxes.map(color=>({color,count:0})),
      paint:paint.reverse()};
    let cursor = game;
    while (!cursor.result) {
      const choices = bolts.filter(b=>available(cursor,b));
      const next = choices.find(b=>cursor.boxes.some(box=>box?.color===game.paint[b.id])) || choices[0];
      cursor = take(cursor,next);
    }
    if (cursor.result === "won") return game;
  }
  // Mix each pair of triples across two plates. Clearing that pair in
  // top-down order fills both active boxes, independent of which fills first.
  const paint=[];
  for(let i=0;i<pool.length;i+=2){
    paint.push(...shuffle(pool.slice(i,i+2).flatMap(c=>[c,c,c])));
  }
  const deck = [...pool];
  return {...base, boxes:deck.splice(0,2).map(color=>({color,count:0})), deck,
    paint:paint.reverse()};
}
