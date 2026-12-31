import test from "node:test";
import assert from "node:assert/strict";
import {sales,bands,sources,summarize} from "../src/pages/houseSales.js";

test("each sale belongs to exactly one area group, including boundaries",()=>{
  for(const {size} of [...sales,...bands.map(([,min])=>({size:min}))]){
    assert.equal(bands.filter(([,lo,hi])=>size>=lo&&size<hi).length,1);
  }
  assert.equal(new Set(sales.map(r=>[r.year,r.name,r.price,r.size].join("/"))).size,sales.length);
  assert.ok(sales.every(r=>sources[r.source]&&r.price>0&&r.size>0));
});
test("use area weighted price, leaving missing samples blank",()=>{
  assert.equal(summarize([]).unit,null);
  assert.equal(summarize(sales.filter(r=>r.year===2026)).unit,152455);
  const weekly=sales.filter(r=>r.source==="weekly");
  assert.equal(summarize(weekly).unit,Math.round(48320000/374.87));
  assert.equal(summarize(weekly,6000,9000).unit,97213);
});
