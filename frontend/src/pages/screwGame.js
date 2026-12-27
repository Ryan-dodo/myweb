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
  return plates.map((p,i)=>{
    const turn=(level-1)%4;
    for(let n=0;n<turn;n++) [p.x,p.y]=[360-p.y,p.x];
    const angle=(p.angle+turn*90)*Math.PI/180;
    const c=Math.cos(angle),s=Math.sin(angle);
    const bolts=p.points.map(([u,v],j)=>({
      id:i*3+j,plate:i,x:p.x+c*u-s*v,y:p.y+s*u+c*v,
      left:50+100*u/p.w,top:50+100*v/p.h,
    }));
    return shape({...p,layer:layers[i],angle,bolts,reveal:i<4?9:i<8?4:0});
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
  const palette = shuffle(colors.map((_,i)=>i)).slice(0,Math.min(6,level+3));
  const pool = plates.map((_,i) => palette[i % palette.length]);
  const base = { level, plates, motion:[], rest:plates.map(p=>poseAt(p)), bolts, removed:new Set(), fallen:new Set(), idle:[], result:null };
  // Pre-shuffle box order so a successful simulation proves a legal path exists.
  for (let attempt=0;attempt<120;attempt++) {
    const deck = shuffle(pool);
    const first = deck.shift();
    const boxes = [first, deck.splice(deck.findIndex(c => c !== first),1)[0]];
    const game = {...base, deck, boxes:boxes.map(color=>({color,count:0})),
      paint:shuffle(pool.flatMap(c=>[c,c,c]))};
    let cursor = game;
    while (!cursor.result) {
      const choices = bolts.filter(b=>available(cursor,b));
      const next = choices.find(b=>cursor.boxes.some(box=>box?.color===game.paint[b.id])) || choices[0];
      cursor = take(cursor,next);
    }
    if (cursor.result === "won") return game;
  }
  // Deterministic solvable sequence of triples, with a randomized palette.
  const deck = [...pool];
  return {...base, boxes:deck.splice(0,2).map(color=>({color,count:0})), deck,
    paint:pool.reverse().flatMap(c=>[c,c,c])};
}
