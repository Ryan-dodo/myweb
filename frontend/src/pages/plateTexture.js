// Rasterize once per mounted plate. Its parent moves without changing this bitmap.
export function paintPlate(canvas, p) {
  const scale = Math.min(3, Math.max(2, window.devicePixelRatio));
  const {w,h,vertices,radius,tint} = p;
  canvas.width = Math.ceil(w*scale);
  canvas.height = Math.ceil(h*scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(canvas.width/w,canvas.height/h);
  const outline = new Path2D();
  if (vertices) {
    vertices.forEach(([x,y])=>outline.lineTo(w/2+x,h/2+y));
    outline.closePath();
  } else {
    outline.roundRect(0,0,w,h,radius);
  }
  ctx.clip(outline);
  ctx.fillStyle = tint+"d1";
  ctx.fill(outline);
  const gloss = ctx.createLinearGradient(0,0,w,h);
  gloss.addColorStop(0,"#ffffff60");
  gloss.addColorStop(.46,"#ffffff00");
  gloss.addColorStop(1,"#172a4935");
  ctx.fillStyle = gloss;
  ctx.fill(outline);
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#18325024";
  ctx.stroke(outline);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#ffffffbb";
  ctx.stroke(outline);
  for(const [x,y] of p.points) {
    ctx.beginPath();
    ctx.arc(w/2+x,h/2+y,9,0,Math.PI*2);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000";
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#ffffffde";
    ctx.stroke();
  }
}
