export const kinds=["住宅","商业","工业","其他","待确认"];
export const localTime=seconds=>new Date((seconds+8*3600)*1000).toISOString().slice(0,16).replace("T"," ");
export function months(rows){
  const map=new Map();
  for(const row of rows){
    const month=localTime(row.start).slice(0,7);
    if(!map.has(month))map.set(month,Array(kinds.length).fill(0));
    map.get(month)[kinds.indexOf(row.kind)]++;
  }
  return [...map].sort(([a],[b])=>b.localeCompare(a));
}
export function stats(rows){
  const avg=field=>{
    const valid=rows.filter(r=>r[field]>0&&r.size>0);
    return valid.length?Math.round(valid.reduce((a,r)=>a+r[field],0)*100/valid.reduce((a,r)=>a+r.size,0)):null;
  };
  const pairs=rows.filter(r=>r.price>0&&r.estimate>0);
  const rate=pairs.length?pairs.reduce((a,r)=>a+r.price,0)/pairs.reduce((a,r)=>a+r.estimate,0):null;
  return {price:avg("price"),estimate:avg("estimate"),rate,pairs:pairs.length,count:rows.length};
}
