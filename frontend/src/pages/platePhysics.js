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
  if (motion.track) {
    if (now>=motion.end) return motion.free ? {gone:true} : {...motion.track.at(-1),omega:0};
    const k=t/step, i=Math.floor(k), a=motion.track[i], b=motion.track[i+1] || a;
    const lerp=key=>a[key]+(b[key]-a[key])*(k-i);
    return {x:lerp("x"),y:lerp("y"),angle:lerp("angle"),omega:lerp("omega"),
      vx:lerp("vx"),vy:lerp("vy"),detached:a.detached,moving:true};
  }
  if (motion.free) {
    if (t>=1.2) return {gone:true};
    return {x:motion.x+motion.vx*t, y:motion.y+motion.vy*t+gravity*t*t/2,
      angle:motion.angle+motion.omega*t, omega:motion.omega, moving:true};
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

// A rail is a capsule, a hub its inscribed circle. Keep contacts in board
// space so the animated parent and the picking code share the same trajectory.
function align(body) {
  const {p,m,angle} = body;
  if (m && !m.free) {
    const c=Math.cos(angle),s=Math.sin(angle);
    body.x=m.pivot.x+m.dx*c-m.dy*s;
    body.y=m.pivot.y+m.dx*s+m.dy*c;
  }
  const length=(p.w-p.h)/2;
  body.u=length*Math.cos(p.angle+angle);
  body.v=length*Math.sin(p.angle+angle);
}

function closest(a,b,sign,hit) {
  const x=a.x+sign*a.u-b.x, y=a.y+sign*a.v-b.y;
  const t=Math.max(-1,Math.min(1,(x*b.u+y*b.v)/(b.u*b.u+b.v*b.v || 1)));
  const dx=x-t*b.u, dy=y-t*b.v;
  const d=dx*dx+dy*dy;
  if (d<hit.d) Object.assign(hit,{d,dx,dy,x:b.x+t*b.u,y:b.y+t*b.v,a,b});
}

function impulse(b,amount,correction,nx,ny,arm) {
  if (!b.m) return;
  b.omega+=amount*arm/b.inertia;
  b.angle+=correction*arm/b.inertia;
  if (b.m.free) {
    b.vx+=amount*nx;
    b.vy+=amount*ny;
    b.x+=correction*nx;
    b.y+=correction*ny;
    // After the bounce the detached piece slips out of the assembly.
    b.detached=true;
  }
  align(b);
}

function collide(left,right) {
  if (left.detached || right.detached || (!left.m && !right.m)) return;
  const radius=left.radius+right.radius;
  if (Math.abs(left.x-right.x)>Math.abs(left.u)+Math.abs(right.u)+radius ||
      Math.abs(left.y-right.y)>Math.abs(left.v)+Math.abs(right.v)+radius) return;
  const hit={d:radius*radius};
  for (const sign of [-1,1]) {
    closest(left,right,sign,hit);
    closest(right,left,sign,hit);
  }
  if (!hit.a || !hit.d) return;
  const {a,b,x,y}=hit;
  const d=Math.sqrt(hit.d), nx=hit.dx/d, ny=hit.dy/d;
  const lever = body => (x-(body.m?.pivot?.x ?? body.x))*ny-(y-(body.m?.pivot?.y ?? body.y))*nx;
  const ra=lever(a), rb=lever(b);
  const mass=(a.m?.free?1:0)+(b.m?.free?1:0)+ra*ra/a.inertia+rb*rb/b.inertia;
  if (mass<.001) return;
  const speed=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny+a.omega*ra-b.omega*rb;
  // Give a piece released in contact enough rebound to read at phone scale.
  const rebound=a.m?.free || b.m?.free ? Math.max(104,-speed*.43) : speed < -18 ? -speed*.43 : 0;
  const kick=Math.max(0,(rebound-speed)/mass);
  const push=Math.min(3,radius-d)/mass;
  impulse(a,kick,push,nx,ny,ra);
  impulse(b,-kick,-push,nx,ny,rb);
}

function sample(body) {
  const {x,y,angle,omega,vx,vy,detached}=body;
  return {x,y,angle,omega,vx,vy,detached};
}

// Re-plan only the affected layer when a pin changes. No collision work runs
// on the rendering thread during playback between taps.
export function planLayer(plates,motions,layer,now) {
  const bodies=[];
  plates.forEach((p,i)=>{
    if (p.layer!==layer) return;
    const m=motions[i], pose=poseAt(p,m,now);
    if (pose.gone) return;
    if (pose.detached) return;
    const body={p,m,vx:m?.vx??0,vy:m?.vy??0,...pose,
      radius:p.h/2*(p.sides ? Math.cos(Math.PI/p.sides) : 1),
      inertia:!m ? Infinity : m.free ? p.inertia : m.inertia};
    align(body);
    if (m) {
      const end=m.free ? (m.end ?? m.start+1200) : now+5000;
      motions[i]={...m,start:now,end,track:[sample(body)]};
      body.track=motions[i].track;
      body.steps=Math.ceil((end-now)*.12);
    }
    bodies.push(body);
  });
  const active=bodies.filter(b=>b.m);
  const count=Math.max(...active.map(b=>b.steps));
  for (let n=1;n<=count;n++) {
    for (const b of active) {
      if (n>b.steps) { b.detached=true; continue; }
      if (b.m.free) {
        b.vy+=gravity*step;
        b.x+=b.vx*step;
        b.y+=b.vy*step;
      } else {
        b.omega+=(gravity*(b.x-b.m.pivot.x)/b.inertia-3.5*b.omega)*step;
      }
      b.angle+=b.omega*step;
      align(b);
    }
    for (let i=0;i<bodies.length;i++) {
      for (let j=0;j<i;j++) collide(bodies[i],bodies[j]);
    }
    for (const b of active) if (n<=b.steps) b.track.push(sample(b));
  }
}
