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

// UTC calendar arithmetic on Beijing civil dates. Weeks start on Monday.
export function trend(rows,weekly){
  const buckets=new Map();
  for(const row of rows){
    const date=new Date((row.start+28800)*1000);
    if(weekly)date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
    else date.setUTCDate(1);
    const key=date.toISOString().slice(0,10);
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(row);
  }
  if(!buckets.size)return [];
  const keys=[...buckets.keys()].sort();
  const cursor=new Date(keys[keys.length-1]);
  const points=[];
  while(points.length<12){
    const key=cursor.toISOString().slice(0,10);
    if(key<keys[0])break;
    const items=buckets.get(key);
    points.unshift({label:weekly?key:key.slice(0,7),...(items?stats(items):{count:null,price:null,estimate:null})});
    if(weekly)cursor.setUTCDate(cursor.getUTCDate()-7);
    else cursor.setUTCMonth(cursor.getUTCMonth()-1);
  }
  return points;
}
