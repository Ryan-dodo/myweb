import { test } from "node:test";
import assert from "node:assert/strict";
import { available, capacity, newGame, take } from "../src/pages/screwGame.js";

test("blocked screws, matching triples, and chained idle transfers", () => {
  const game = newGame();
  const blocked = game.bolts.find(b => !available(game,b));
  assert.equal(take(game,blocked),game);
  const visible = game.bolts.filter(b => available(game,b));
  const paint = [...game.paint];
  const colors = [2,2,2,0,0,0];
  colors.forEach((c,i) => { paint[visible[i].id] = c; });
  let state = {...game, paint, boxes:[{color:0,count:0},{color:1,count:0}], deck:[2,3]};
  for (const bolt of visible.slice(0,6)) state = take(state,bolt);
  assert.deepEqual(state.idle,[]);
  assert.deepEqual(state.boxes[0],{color:3,count:0});
  assert(state.fallen.has(visible[0].plate));
});

test("a full idle row ends play", () => {
  let state = newGame();
  const initial = state;
  const unused = state.paint.find(c => !state.boxes.some(b => b.color === c));
  state = {...state,paint:state.paint.map(()=>unused)};
  for (const bolt of initial.bolts.slice(0,capacity)) state = take(state,bolt);
  assert.equal(state.result,"lost");
  assert.equal(take(state,state.bolts[capacity]),state);
  assert.equal(initial.removed.size,0);
});

test("generated games have a playable route, including the final box", () => {
  for(let level=1;level<=60;level++) {
    let state = newGame(level);
    while (!state.result) {
      const choices = state.bolts.filter(b => available(state,b));
      const match = choices.find(b => state.boxes.some(box => box?.color === state.paint[b.id]));
      state = take(state,match || choices[0]);
    }
    assert.equal(state.result,"won");
    assert.equal(state.fallen.size,state.plates.length);
    assert.equal(state.idle.length,0);
    assert.deepEqual(state.boxes,[null,null]);
  }
});

import { covers, pendulum, poseAt, release, shape } from "../src/pages/platePhysics.js";

test("pin stays fixed, occlusion follows the swing and release keeps momentum", () => {
  const p=shape({x:180,y:180,w:328,h:60,radius:30});
  const pin={x:46,y:180};
  const motion=pendulum(p,pin,0);
  for(const t of [0,125,310,900,1900,6000]) {
    const pose=poseAt(p,motion,t);
    assert(Math.abs(pose.x-134*Math.cos(pose.angle)-pin.x)<1e-6);
    assert(Math.abs(pose.y-134*Math.sin(pose.angle)-pin.y)<1e-6);
  }
  const target={x:314,y:180};
  assert(covers(p,poseAt(p,motion,0),target));
  assert(!covers(p,poseAt(p,motion,6000),target));
  const free=release(p,motion,300);
  assert.equal(poseAt(p,free,300).angle,poseAt(p,motion,300).angle);
  assert.notEqual(free.vx,0);
  assert(poseAt(p,free,1100).y>360);
  assert(poseAt(p,free,1800).gone);
});

test("deep layers stay unavailable until four and nine plates fall", () => {
  let game = newGame();
  assert.equal(game.bolts.length,66);
  for (let n=0;n<=9;n++) {
    const visible = game.plates.filter(p=>p.reveal<=game.fallen.size);
    assert.equal(visible.length, n<4 ? 14 : n<9 ? 18 : 22);
    for (const b of game.bolts) {
      if (game.plates[b.plate].reveal>n) assert.equal(available(game,b),false);
    }
    if (n===9) break;
    // Clear the topmost plate, matching each triple to isolate the reveal rule.
    const plate = game.plates[21-n];
    game = {...game,paint:game.paint.map(()=>game.boxes[0].color)};
    for (const bolt of plate.bolts) game = take(game,bolt);
    assert.equal(game.fallen.size,n+1);
  }
});
