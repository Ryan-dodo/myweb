// Each citation has a publication date, separate from the sale year.
export const sources={
  twins:["智本论资 · 腾讯新闻","2026-10-28","https://news.qq.com/rain/a/20261028A0C6FB00"],
  peninsula:["深圳房产在线 · 新浪财经","2026-07-19","https://finance.sina.com.cn/roll/2026-07-19/doc-iniikhwy8207976.shtml"],
  english:["智本论资 · 腾讯新闻","2026-06-30","https://news.qq.com/rain/a/20260630A02BNV00"],
  stcn:["证券时报","2025-08-09","https://www.stcn.com/article/detail/3020368.html"],
  pure:["南方都市报 · 腾讯新闻","2025-06-22","https://news.qq.com/rain/a/20250622A0427300"],
  city:["财联社","2025-04-11","https://www.cls.cn/detail/2001684"],
  weekly:["法拍好房 · 搜狐周表","2024-09-23","https://m.sohu.com/a/810840282_211762"],
  red:["每日经济新闻","2023-10-29","https://www.nbd.com.cn/articles/2023-10-29/3083273.html"],
  sea:["时代财经 · 财联社","2023-07-26","https://m.cls.cn/detail/1415619"],
  lake:["每日经济新闻","2023-07-24","https://www.nbd.com.cn/articles/2023-07-24/2929475.html"],
};

// Prices in yuan, areas in hundredths of a square metre, as published.
export const sales=[
  [2026,"双玺花园二期","海景大平层",51160000,33594,"twins"],
  [2026,"英伦名苑三期","顶楼 · 6 月 29 日",14083980,16782,"english"],
  [2026,"半岛城邦三期","顶层复式 · 6 月 2 日",70726400,35600,"peninsula"],
  [2026,"双玺花园","B 座 4101 · 5 月",54029851,33604,"twins"],
  [2026,"双玺花园","B 座 4502 · 3 月",42405000,32862,"twins"],
  [2025,"双玺花园","A 座 45 楼 · 11 月",58898764,33615,"twins"],
  [2025,"双玺花园三期","大平层",58301600,39800,"stcn"],
  [2025,"纯水岸七期","3 栋 1-26B · 约数",38340000,27700,"pure"],
  [2025,"纯水岸七期","2 栋 2-27D · 约数",36310000,27600,"pure"],
  [2025,"太古城花园北区二期","A-30A",56328000,30400,"city"],
  [2025,"太古城花园北区二期","A-30B",49334000,30100,"city"],
  [2024,"宝能太古城花园南区","D 座 8E · 9 月周表第 14 行",5930000,6100,"weekly"],
  [2024,"蛇口高山花园","2 栋 16D · 9 月周表第 13 行",9400000,11600,"weekly"],
  [2024,"半岛城邦花园三期","1 号楼 2 单元 32A · 9 月周表第 5 行",32990000,19787,"weekly"],
  [2023,"红树西岸花园","3 栋 4-2A · 10 月 24 日",18520000,19625,"red"],
  [2023,"半岛城邦三期","3 号楼 · 7 月 21 日",79287000,34513,"sea"],
  [2023,"半岛城邦三期","1 号楼 · 7 月 21 日",44920000,19616,"sea"],
  [2023,"华侨城天鹅湖三期","高层两房 · 4 月 9 日",18265200,12300,"lake"],
  [2022,"红树西岸花园","2 栋 · 11 月",21140000,19091,"red"],
].map(([year,name,info,price,size,source])=>({year,name,info,price,size,source}));

export const bands=[
  ["不足 60",0,6000],["60–<90",6000,9000],["90–<120",9000,12000],
  ["120–<144",12000,14400],["144–<200",14400,20000],
  ["200–<300",20000,30000],["300 及以上",30000,Infinity],
];
export function summarize(rows,min=0,max=Infinity){
  const items=rows.filter(r=>r.size>=min&&r.size<max);
  const price=items.reduce((sum,r)=>sum+r.price,0);
  const size=items.reduce((sum,r)=>sum+r.size,0);
  return {items,price,size,unit:size?Math.round(price*100/size):null};
}
