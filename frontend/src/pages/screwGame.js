export const capacity = 5;
export const colors = ["红", "蓝", "黄", "绿", "紫", "橙"];
const offsets = [46, 113, 180, 247, 314];
const bar = (v, vertical, tint) => ({
  x: vertical ? v : 180, y: vertical ? 180 : v,
  w: vertical ? 60 : 328, h: vertical ? 328 : 60, radius: 30, tint,
  points: [46, 180, 314].map(t => vertical ? [v, t] : [t, v]),
});

// Use the same rounded rectangles for rendering and circle intersection tests.
function covers({x, y, w, h, radius}, sx, sy) {
  const dx = Math.max(0, Math.abs(sx - x) - w / 2 + radius);
  const dy = Math.max(0, Math.abs(sy - y) - h / 2 + radius);
  return Math.hypot(dx, dy) < radius + 21;
}

function layout(level) {
  const plates = [
    ...offsets.map((v, i) => bar(v, false, i % 2 ? "#ef9e71" : "#73c8ef")),
    ...[113,180,247].map(v => bar(v, true, "#bf97fa")),
    ...[113,247].map(v => bar(v, false, "#ff9fab")),
    { x:180, y:180, w:182, h:182, radius:91, tint:"#72e6ca",
      points:[[180,128],[135,206],[225,206]] },
  ];
  if (level % 2 === 0) {
    for (const p of plates) {
      [p.x,p.y,p.w,p.h] = [p.y,p.x,p.h,p.w];
      p.points = p.points.map(([x,y]) => [y,x]);
    }
  }
  return plates.map((plate,i) => ({
    ...plate, bolts:plate.points.map(([x,y],j) => ({
      id:i*3+j, plate:i, x,y,
      above:plates.flatMap((other,k) => k>i && covers(other,x,y) ? [k] : []),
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

export function available(game, bolt) {
  return !game.result && !game.removed.has(bolt.id) && bolt.above.every(i => game.fallen.has(i));
}

export function take(game, bolt, frames) {
  if (!available(game,bolt)) return game;
  const removed = new Set(game.removed).add(bolt.id);
  const fallen = new Set(game.fallen);
  if (game.plates[bolt.plate].bolts.every(b => removed.has(b.id))) fallen.add(bolt.plate);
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
  return {...game,removed,fallen,idle,boxes,deck,result};
}

export function newGame(level=1) {
  const plates = layout(level);
  const bolts = plates.flatMap(p => p.bolts).reverse();
  const palette = shuffle(colors.map((_,i)=>i)).slice(0,Math.min(6,level+3));
  const pool = plates.map((_,i) => palette[i % palette.length]);
  const base = { level, plates, bolts, removed:new Set(), fallen:new Set(), idle:[], result:null };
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
