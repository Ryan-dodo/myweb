import { covers, pendulum, poseAt, release, shape } from "./platePhysics.js";
export const capacity = 5;
export const colors = ["红", "蓝", "黄", "绿", "紫", "橙"];

const bar = (v, vertical, tint) => ({
  x: vertical ? v : 180, y: vertical ? 180 : v,
  w: vertical ? 60 : 328, h: vertical ? 328 : 60, radius: 30, tint,
  points: [46, 180, 314].map(t => vertical ? [v, t] : [t, v]),
});

function layout(level) {
  const corners = [[1,1],[-1,1],[1,-1],[-1,-1]].map(([sx,sy],i) => {
    const x=180-96*sx, y=180-96*sy;
    const kind=(i+level-1)%4;
    return {x,y,w:148,h:148,radius:[16,74,0,0][kind],sides:[0,0,6,8][kind],
      tint:["#79cfff","#ffd584","#fa92bf","#9dafff"][kind],
      points:[[-30,-30],[32,-24],[-24,32]].map(([u,v])=>[x+sx*u,y+sy*v])};
  });
  const plates = [
    ...corners, bar(180,false,"#79cfff"),
    ...[113,180,247].map(v => bar(v,true,"#bf97fa")),
    ...[113,247].map(v => ({...bar(v,false,"#ff9fab"),radius:v===113?12:30})),
    { x:180,y:180,w:184,h:184,radius:92,sides:[0,8,6][(level-1)%3],tint:"#72e6ca",
      points:[[180,128],[135,206],[225,206]] },
  ];
  if (level % 2 === 0) {
    for (const p of plates) {
      [p.x,p.y,p.w,p.h] = [p.y,p.x,p.h,p.w];
      p.points = p.points.map(([x,y]) => [y,x]);
    }
  }
  return plates.map((plate,i) => ({
    ...shape(plate), bolts:plate.points.map(([x,y],j) => ({
      id:i*3+j, plate:i, x,y,

    })),
  }));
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
  if (game.result || game.removed.has(bolt.id)) return false;
  for (let i=bolt.plate+1;i<poses.length;i++) {
    if (covers(game.plates[i],poses[i],bolt)) return false;
  }
  return true;
}

export function take(game, bolt, frames, now=0, poses=game.rest) {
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
  rest[i]=poseAt(p,motion[i]);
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
