import test from "node:test";
import assert from "node:assert/strict";
import {bands} from "../src/pages/areaBands.js";

test("each area belongs to one group, including boundaries",()=>{
  for(const size of [79,100000,...bands.map(([,min])=>min)]){
    assert.equal(bands.filter(([,lo,hi])=>size>=lo&&size<hi).length,1);
  }
});
