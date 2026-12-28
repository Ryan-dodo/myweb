import test from 'node:test'
import assert from 'node:assert/strict'
import {build,choose,relics,schools,start,step} from '../src/tower/game.js'

test('all relics have unique IDs, names, and effects within each path',()=>{
  assert.equal(new Set(relics.map(r=>r.title)).size,128)
  relics.forEach((r,i)=>assert.equal(r.id,i))
  for(const s of schools){
    assert.equal(new Set(s.relics.map(r=>r.text)).size,16)
    for(const n of [2,4,6]){
      const items=s.relics.slice(0,n)
      const [stat,value]=s.bonus[n/2-1]
      const base=build([])[stat]
      const own=items.flatMap(r=>r.mods).filter(([k])=>stat===k).reduce((a,x)=>a+x[1],0)
      assert.ok(build(items.map(r=>r.id))[stat]>=base+own+value)
    }
  }
})
test('each floor offers three different paths, no repeats and a final victory',()=>{
  let g=start()
  for(let n=1;n<=20;n++){
    assert.equal(g.n,n)
    assert.equal(g.enemy.type===3,n%5===0)
    g=step({...g,life:1})
    assert.equal(g.phase,'loot')
    assert.equal(new Set(g.options.map(id=>relics[id].school)).size,3)
    assert.ok(g.options.every(id=>!g.bag.includes(id)))
    assert.equal(choose(g,-1),g)
    g=choose(g,g.options[0])
  }
  assert.equal(g.phase,'won')
  assert.equal(g.bag.length,20)
})
test('automatic fight, poison, guaranteed freeze and defeat',()=>{
  let g=start([16,62])
  g=step({...g,life:9000})
  assert.equal(g.log[0].frozen,true)
  assert.equal(g.hp,130)
  assert.equal(g.poison,4)
  for(let i=0;i<60&&g.phase==="fight";i++)g=step(g)
  assert.equal(g.phase,'lost')
  assert.equal(step(g),g)
})
