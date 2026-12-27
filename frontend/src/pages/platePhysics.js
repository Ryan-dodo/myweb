// Board units are 1/360 of its width. The pivot is fixed in board space.
const gravity = 2350;
const step = 1 / 120;

export function shape(plate) {
  const { w,h,sides,radius } = plate;
  if (sides) {
    const vertices = Array.from({length:sides}, (_,i) => {
      const a = (i * 2 + 1) * Math.PI / sides;
      return [Math.cos(a)*w/2,Math.sin(a)*h/2];
    });
    return {...plate,vertices,inertia:w*w*(2+Math.cos(2*Math.PI/sides))/24};
  }
  const inertia = w===h && radius===w/2 ? w*w/8 : (w*w+h*h)/12;
  return {...plate,inertia};
}

export function covers(p, pose, bolt) {
  if (pose.gone) return false;
  const dx=bolt.x-pose.x, dy=bolt.y-pose.y;
  const angle=pose.angle+(p.angle || 0);
  const c=Math.cos(angle), s=Math.sin(angle);
  const x=dx*c+dy*s, y=dy*c-dx*s;
  const r=17;
  if (Math.abs(x)>p.w/2+r || Math.abs(y)>p.h/2+r) return false;
  if (!p.vertices) {
    return Math.hypot(Math.max(0,Math.abs(x)-p.w/2+p.radius),
      Math.max(0,Math.abs(y)-p.h/2+p.radius)) < p.radius+r;
  }
  let inside=true;
  for (let i=0;i<p.vertices.length;i++) {
    const [ax,ay]=p.vertices[i], [bx,by]=p.vertices[(i+1)%p.vertices.length];
    const ex=bx-ax, ey=by-ay;
    if (ex*(y-ay)-ey*(x-ax)<0) inside=false;
    const t=Math.max(0,Math.min(1,((x-ax)*ex+(y-ay)*ey)/(ex*ex+ey*ey)));
    if (Math.hypot(x-ax-t*ex,y-ay-t*ey)<r) return true;
  }
  return inside;
}

export function pendulum(p, pivot, start) {
  const dx=p.x-pivot.x, dy=p.y-pivot.y;
  const length=Math.hypot(dx,dy);
  // A slight release impulse also starts a balanced or inverted plate moving.
  const omega=dx<0 ? -1.75 : 1.75;
  return {start,pivot,dx,dy,length, inertia:p.inertia+length*length,
    samples:[{angle:0,omega}],rest:length ? Math.atan2(dx,dy) : omega/3.5};
}

export function poseAt(p, motion, now=Infinity) {
  if (!motion) return {x:p.x,y:p.y,angle:0,omega:0};
  const t=Math.max(0,(now-motion.start)/1000);
  if (motion.free) {
    if (t>=1.2) return {gone:true};
    return {x:motion.x+motion.vx*t, y:motion.y+motion.vy*t+gravity*t*t/2,
      angle:motion.angle+motion.omega*t, moving:true};
  }
  const {pivot,dx,dy,rest,samples,inertia}=motion;
  let angle=rest, omega=0;
  if (t<5) {
    // Cache fixed steps so frame rate and fast consecutive taps give the same pose.
    const i=Math.floor(t/step);
    while (samples.length<=i+1) {
      const a=samples.at(-1);
      const arm=dx*Math.cos(a.angle)-dy*Math.sin(a.angle);
      const speed=a.omega+(gravity*arm/inertia-3.5*a.omega)*step;
      samples.push({angle:a.angle+speed*step,omega:speed});
    }
    const fraction=t/step-i;
    angle=samples[i].angle+(samples[i+1].angle-samples[i].angle)*fraction;
    omega=samples[i].omega+(samples[i+1].omega-samples[i].omega)*fraction;
  }
  return {x:pivot.x+dx*Math.cos(angle)-dy*Math.sin(angle),
    y:pivot.y+dx*Math.sin(angle)+dy*Math.cos(angle), angle,omega,moving:t<5};
}

export function release(p, motion, start) {
  const pose=poseAt(p,motion,start);
  return {...pose,free:true,start,vx:-(pose.y-motion.pivot.y)*pose.omega,
    vy:(pose.x-motion.pivot.x)*pose.omega};
}
