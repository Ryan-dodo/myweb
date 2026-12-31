import test from "node:test";
import assert from "node:assert/strict";
import {months,stats} from "../src/pages/auctionStats.js";
test("Beijing calendar month and independent categories",()=>{
  const start=Date.parse("2027-01-31T16:00Z")/1000;
  assert.deepEqual(months([{start,kind:"工业"},{start:start-1,kind:"商业"}]),
    [["2027-02",[0,0,1,0,0]],["2027-01",[0,1,0,0,0]]]);
});
test("missing estimates cannot dilute prices or discounts",()=>{
  assert.deepEqual(stats([{price:300,size:100},{price:800,size:400,estimate:1000}]),
    {price:220,estimate:250,rate:.8,pairs:1,count:2});
  assert.equal(stats([]).rate,null);
});
