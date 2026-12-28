// Each relic grants one or two effects. A school's first eight are its core powers.
export const stats={hp:"生命值",atk:"攻击力",def:"防御力",mag:"法术强度",res:"法术抗性"}
const labels={...stats,drain:"直接伤害吸血",reap:"低于半血时额外吸血",fang:"吸血后追加法伤",venom:"每击施毒",seed:"开局施毒",rot:"每层毒伤增幅",thorn:"受击反伤",spike:"受击反刺物伤",shell:"防御转反刺伤害",freeze:"冰封概率",shatter:"冰封时追加法伤",chill:"冰封时永久削弱本场敌方双攻",crit:"暴击概率",power:"暴击额外倍率",cut:"暴击追加物伤",burn:"每击灼烧法伤",blaze:"每三击爆发法伤",amp:"直接法伤增幅",shield:"开局护盾",regen:"每回合回血",ward:"每三回合补盾",combo:"追击概率",slash:"追击追加物伤",rage:"每回合累加攻击"}
const pct="drain reap rot thorn shell freeze crit power amp combo".split(" ")
const describe=([k,v])=>labels[k]+" +"+v+(pct.includes(k)?"%":"")
const data=[
["吸血","血","#ff868d","赤牙坠 归心盏 夜蝠翼 泣红刃 绯月镜 丹心珠 暮血戒 还魂锁 血莲灯 饮虹刀 赤玉髓 噬影环 红尘丝 长生珏 渡厄舟 不死凰","drain:7 reap:16 fang:8 drain:5 fang:5 reap:11 hp:32 atk:7","每次直接攻击按伤害回血，每回合吸血上限为最大生命的 12%（向上取整）。有吸血追加法伤时至少有 2% 吸血。"],
["中毒","蛊","#a3e675","碧蝎尾 幽兰露 腐心瓶 蛇王笛 青蛇胆 蚀骨粉 雾瘴幡 乌藤刺 万虫囊 绿萼针 沼泽印 九节杖 蟾宫鼎 龙涎壶 枯荣花 千劫蛊","venom:4 seed:12 rot:55 venom:2 seed:6 rot:30 res:8 mag:7","毒层逐回合累积，每回合末造成法术伤害，控制期间也生效。持有毒伤增幅时每击至少施毒 1 层。"],
["反伤","棘","#ffb578","荆甲 犀角锥 铁壁符 逆鳞 刺藤鞭 岩龟壳 青铜盾 玄铁衫 刃轮 刺猬盔 山河镜 碎星钉 倒刺枪 石像心 玄武印 金刚杵","thorn:55 spike:14 shell:80 thorn:32 spike:7 shell:45 def:10 hp:36","受击时按敌人减伤前的攻击反击。护盾吸收伤害也可反击。"],
["控制","冰","#87dcff","寒霜铃 冰锥 凝冬扇 雪魄石 霜月弓 冻泉玉 流冰冠 冰心绫 雪鸮羽 蓝晶簪 沧溟弦 白露瓶 朔风角 银霜剑 永夜钟 凛冬王座","freeze:15 shatter:29 chill:4 freeze:9 shatter:15 chill:3 mag:7 res:9","持有冰封追加效果时额外获得 5% 冰封率。冰封使敌人跳过本回合，概率上限 55%。削弱后敌方攻击至少保留四成。"],
["暴击","刃","#ff91d2","断云刀 隼眼石 碎甲锤 追星弩 缺月钩 映雪锋 赤练枪 狼牙链 狂风刃 七星标 破军旗 鹰击爪 暗影弓 血刃扇 狮心剑 斩龙台","crit:17 power:70 cut:24 crit:10 power:40 cut:12 atk:8 def:8","暴击同时放大直接物伤与法伤，初始概率 8%，倍率 160%。"],
["炎法","炎","#ff9060","火羽 灼日轮 星火卷 炽焰杖 赤焰盏 灰烬书 金乌翎 焚香炉 炎龙珠 赤霄令 熔岩戒 天火绸 朱雀扇 烈阳灯 日蚀冠 焚天鼎","burn:9 blaze:32 amp:28 burn:6 blaze:22 amp:20 mag:9 res:8","火焰随每击生效，每三次攻击触发一次爆发，受敌方法抗影响。"],
["守御","盾","#73e3cf","云母盾 回春叶 磐石阵 星幕纱 甘露珠 天青壁 铁木甲 龙骨盔 青松露 玉壶春 海潮符 灵泉瓶 玉山印 垂云幡 三生树 不动山","shield:24 regen:4 ward:17 shield:18 regen:3 ward:11 hp:40 def:9","每场开始获得护盾，先抵扣伤害。回复不超过生命上限。"],
["连击","风","#d1acff","风铃 双燕镖 战鼓 踏云靴 白鹤羽 逐浪旗 迅雷刃 疾风带 残影刀 流星索 青岚笛 暴雨针 追电符 百鸟弓 破阵曲 万剑匣","combo:19 slash:24 rage:3 combo:11 slash:13 rage:2 atk:8 hp:33","每回合至多追加一击，触发吸血、暴击、上毒和火焰，追击率上限 85%，有追击追加伤害时至少为 8%。"]
]
const bonuses=[["drain","fang","reap"],["venom","rot","seed"],["spike","thorn","shell"],["freeze","shatter","chill"],["crit","cut","power"],["burn","amp","blaze"],["shield","regen","ward"],["combo","slash","rage"]]
const values=[[4,6,10],[2,45,20],[9,55,110],[7,21,4],[14,30,85],[8,32,65],[16,4,22],[10,20,4]]
const signatures=[
  ["溢出治疗的 30% 转为护盾","低于半血时直接伤害提升 25%"],
  ["每第三击使毒层增加 50%","敌方每有 10 层毒，直接法伤增加 6"],
  ["反击增加自身法抗 80% 的物伤","低于半血时反击伤害翻倍"],
  ["首回合必定冰封","冰封时回复 10 点生命"],
  ["首击必定暴击","暴击忽略敌方一半双抗"],
  ["首次攻击额外造成 45 点基础法伤","每三击额外造成自身法强 150% 的法伤"],
  ["每次受击后获得 7 点护盾","第 4 回合回复 18% 最大生命"],
  ["第一回合必定追击","追击时额外造成攻击力 60% 的物伤"],
]
const secondary=[["atk",4],["def",4],["hp",22],["mag",4],["res",4],["atk",4]]
export const schools=data.map(([name,sign,color,names,spec,tip],id)=>{
  const effects=spec.split(" ").map(x=>x.split(":")).map(([k,n])=>[k,+n])
  const bonus=bonuses[id].map((k,i)=>[k,values[id][i]])
  const relics=names.split(" ").map((title,i)=>{
    const mods=[effects[i%8]]
    if(i>=8&&i<14)mods.push(secondary[i-8])
    const text=[...mods.map(describe),signatures[id][i-14]].filter(Boolean).join(" · ")
    return {id:id*16+i,school:id,title,mods,text}
  })
  return {id,name,sign,color,tip,bonus,tiers:bonus.map((m,i)=>((i+1)*2)+" 件 · "+describe(m)),relics}
})
export const relics=schools.flatMap(s=>s.relics)
export function build(bag){
  const p=Object.fromEntries(Object.keys(labels).map(k=>[k,0]))
  Object.assign(p,{hp:130,atk:19+Math.floor(bag.length/3),def:12,mag:9+Math.floor(bag.length/3),res:10,crit:8,power:60,counts:schools.map(()=>0)})
  function add([k,v]){p[k]+=v}
  for(const id of bag){
    const item=relics[id]
    p.counts[item.school]++
    item.mods.forEach(add)
  }
  schools.forEach((s,i)=>s.bonus.slice(0,Math.floor(p.counts[i]/2)).forEach(add))
  if(p.fang&&!p.drain)p.drain=2
  if(p.rot&&!p.venom)p.venom=1
  if(p.slash&&!p.combo)p.combo=8
  return p
}
const pick=a=>a[Math.floor(Math.random()*a.length)]
function offer(bag){
  const pool=relics.filter(r=>!bag.includes(r.id))
  const choices=[]
  const focus=bag.length?pick(bag.slice(-5)):null
  for(let i=0;i<3;i++){
    const unused=pool.filter(r=>!choices.some(c=>c.school===r.school))
    const preferred=unused.filter(r=>r.school===relics[focus]?.school)
    choices.push(pick(!i&&preferred.length?preferred:unused.length?unused:pool.filter(r=>!choices.includes(r))))
  }
  return choices.map(r=>r.id)
}
export function start(bag=[],hp=130){
  const n=bag.length+1,boss=n%5===0
  const type=boss?3:pick([0,1,2])
  const phys=[.82,.32,.6,.5][type]
  const attack=(8+1.55*n+.045*n*n)*(boss?1.19:1)
  const enemy={type,name:["赤角卫","幽灯灵","石牙兽",["镇门天王","烬海龙君","噬月魔尊","无相塔主"][n/5-1]][type],
    hp:Math.round((29+13*n+1.1*n*n)*(boss?1.35:1)),atk:Math.round(attack*phys),mag:Math.round(attack*(1-phys)),def:Math.round(n*1.5+[8,2,15,10][type]),res:Math.round(n*1.5+[3,15,6,10][type])}
  const p=build(bag)
  return {n,bag,hp,enemy,life:enemy.hp,round:1,hits:0,shield:p.shield,poison:p.seed,weak:0,phase:"fight",log:[]}
}
export function choose(g,id){
  if(g.phase!=="loot"||!g.options.includes(id))return g
  const bag=[...g.bag,id],max=build(bag).hp
  const hp=Math.min(max,g.hp+max-build(g.bag).hp+Math.round(max*.27))
  return g.n===20?{...g,bag,hp,phase:"won"}:start(bag,hp)
}
const hit=(v,d)=>Math.round(v*100/(100+d))
const roll=n=>Math.random()*100<n
export function step(g){
  if(g.phase!=="fight")return g
  const p=build(g.bag),e=g.enemy,r=g.round
  let {hp,life,shield,hits,weak,poison}=g
  const events=[]
  const has=(school,index)=>g.bag.includes(school*16+14+index)
  const oldHp=hp
  let budget=Math.ceil(p.hp*.12)
  if(r===4&&has(6,1))hp=Math.min(p.hp,hp+Math.round(p.hp*.18))
  hp=Math.min(p.hp,hp+p.regen)
  if(r%3===0)shield+=p.ward
  const extra=(r===1&&has(7,0))||roll(Math.min(85,p.combo))
  let phys=0,magic=0
  for(let i=0;i<=(extra?1:0);i++){
    hits++
    const crit=(hits===1&&has(4,0))||roll(p.crit)
    const amp=(crit?1+p.power/100:1)*(has(0,1)&&hp<p.hp/2?1.25:1)
    const armor=crit&&has(4,1) ? .5 : 1
    const fire=(hits===1&&has(5,0)?45:0)+(hits%3===0?p.blaze+(has(5,1)?p.mag*1.5:0):0)
    const toxin=has(1,1)?Math.floor(poison/10)*6:0
    if(crit)events.push("暴击")
    if(i)events.push("追击")
    const a=hit((p.atk+p.rage*r+i*(p.slash+(has(7,1)?p.atk*.6:0)))*amp+(crit?p.cut:0),e.def*armor)
    const b=hit((p.mag+p.burn+fire+toxin)*amp*(1+p.amp/100),e.res*armor)
    const drain=p.drain+(hp<p.hp/2?p.reap:0)
    const heal=Math.min(budget,Math.round((a+b)*drain/100))
    budget-=heal
    if(has(0,0))shield+=Math.floor(Math.max(0,hp+heal-p.hp)*.3)
    hp=Math.min(p.hp,hp+heal)
    phys+=a
    magic+=b+(drain?hit(p.fang,e.res):0)
    poison+=p.venom
    if(hits%3===0&&has(1,0))poison+=Math.floor(poison/2)
  }
  const frozen=(r===1&&has(3,0))||roll(Math.min(55,p.freeze+(p.chill||p.shatter?5:0)))
  if(frozen){
    events.push("冰封")
    magic+=hit(p.shatter,e.res)
    weak+=p.chill
    if(has(3,1))hp=Math.min(p.hp,hp+10)
  }
  const dot=hit(poison*(1+p.rot/100),e.res)
  magic+=dot
  if(dot)events.push("毒 "+dot)
  if(hp>oldHp)events.push("回复 "+(hp-oldHp))
  life-=phys+magic
  let damage=0,reflect=0
  if(life>0&&!frozen){
    const scale=Math.max(.4,1-weak/(e.atk+e.mag))*(1+Math.max(0,r-6)*.22)
    const incoming=hit(e.atk*scale,p.def)+hit(e.mag*scale,p.res)
    damage=Math.max(0,incoming-shield)
    shield=Math.max(0,shield-incoming)
    hp-=damage
    if(has(6,0))shield+=7
    reflect=hit((e.atk+e.mag)*scale*p.thorn/100+p.spike+p.def*p.shell/100+(has(2,0)?p.res*.8:0),e.def)
    if(has(2,1)&&hp<p.hp/2)reflect*=2
    life-=reflect
    if(reflect)events.push("反伤 "+reflect)
  }
  const phase=hp<=0?"lost":life<=0?"loot":"fight"
  const line={r,phys,magic,damage,reflect,frozen,events}
  return {...g,hp:Math.max(0,hp),life:Math.max(0,life),hits,poison,weak,shield,phase,round:r+1,log:[line,...g.log.slice(0,3)],options:phase==="loot"?offer(g.bag):[]}
}
