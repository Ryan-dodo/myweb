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
  assert(state.fallen.has(10));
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
