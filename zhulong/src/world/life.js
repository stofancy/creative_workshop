import { THREE as T, glow, mat } from '../gfx/engine.js'; import { Sky } from './mood.js'; import { createWater } from './water.js';

const V = T.Vector3, TAU = Math.PI * 2, { sin, cos, min, max, sqrt } = Math;
const sat = x => max(0, min(x, 1)), f = value => ({ value });
const random = seed => () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
function instances(scene, src, material, count, order = 0) {
  const g = new T.InstancedBufferGeometry();
  g.index = src.index; g.attributes = src.attributes; g.instanceCount = count;
  const m = new T.Mesh(g, material);
  m.frustumCulled = false; m.renderOrder = order; material.forceSinglePass = true;
  scene.add(m); return m;
}
const quad = () => new T.PlaneGeometry(2, 2);
function attribute(mesh, name, count, size = 4) {
  const a = new T.InstancedBufferAttribute(new Float32Array(count * size), size);
  mesh.geometry.setAttribute(name, a); return a;
}
function dynamic(mesh, name, count) {
  const a=attribute(mesh,name,count).setUsage(T.DynamicDrawUsage);
  (mesh.userData.streams ??= []).push(a);
  return a;
}
function upload(mesh, count) {
  mesh.visible = count > 0; mesh.geometry.instanceCount = count;
  if (!count) return;
  for (const a of mesh.userData.streams) {
    a.clearUpdateRanges(); a.addUpdateRange(0, count * a.itemSize); a.needsUpdate = true;
  }
}
// 按环缝合，环上末点重复。aux 存材质号和局部坐标。
function surface() {
  const xyz = [], aux = [], ix = [];
  return {
    grid(w, h, fn) {
      for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
        const [x, y, z, kind, u, v] = fn(i / w, j / h, i, j), a = xyz.length / 3;
        xyz.push(x, y, z); aux.push(kind, u, v);
        if (i && j) ix.push(a - w - 2, a - w - 1, a, a - w - 2, a, a - 1);
      }
    },
    finish() {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
      g.setAttribute('aux', new T.Float32BufferAttribute(aux, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
    }
  };
}

// 红笺上的不同家书，贴图只记录墨和印泥。
function wishes() {
  const c = document.createElement('canvas'); c.width = 768; c.height = 512;
  const p = c.getContext('2d'), rnd = random(77);
  p.textAlign = 'center'; p.textBaseline = 'middle';
  ['山河無恙', '人間長明', '早歸', '平安', '待君歸', '同心'].forEach((words, j) => {
    const x = 64 + 128 * j, size = words.length === 2 ? 94 : 78;
    p.save(); p.translate(x, 247); p.rotate(.02 - .04 * rnd());
    for (let i = 0; i < words.length; i++) {
      p.save(); p.translate(9 * rnd() - 4, (i + .5 - words.length * .5) * size * 1.12);
      p.rotate(.11 * rnd() - .055); p.font = `${size}px KaiTi, STKaiti, FangSong, serif`;
      p.fillStyle = '#f00'; p.fillText(words[i], 0, 0); p.restore();
    }
    p.translate(-36, words.length * size * .56 + 22); p.rotate(.07);
    p.fillStyle = '#0f0'; p.fillRect(-14, -14, 28, 29); p.fillStyle = '#000'; p.font = '22px serif'; p.fillText('願', 0, 1); p.restore();
  });
  return new T.CanvasTexture(c);
}
function lampShape() {
  const b = surface(), rnd = random(24);
  const rings = [[-.55,.281],[-.53,.286],[-.47,.302],[-.28,.351],[-.07,.405],[.16,.446],[.31,.459],[.422,.439],[.515,.378],[.55,.291],[.56,.208],[.567,.001]];
  b.grid(64, rings.length - 1, (u, _v, _i, j) => {
    const [y, r] = rings[j], a = TAU * u, fold = sin(4 * a) ** 2;
    const d = r * (1 + .058 * fold + (rnd() - .5) * .027 * fold);
    return [sin(a) * d, y + .01 * (rnd() - .5) * fold, cos(a) * d, 0, u, (y + .55) / 1.12];
  });
  // 箍口与压边、十字撑、火种、下坠的红笺
  for(let k=0;k<8;k++) {
    const a=TAU*k/8;
    b.grid(5, rings.length-2,(u,v,i,j)=>{
      const [y,r]=rings[j], d=r-.005+.004*cos(u*TAU), w=.007*sin(u*TAU);
      return [d*sin(a)+w*cos(a),y,d*cos(a)-w*sin(a),1,u,v];
    });
  }
  for (const [y, r, h] of [[-.55,.283,.028],[.519,.382,.011]]) {
    b.grid(48, 1, (u,v) => [sin(u*TAU)*r, y+h*(v-.5), cos(u*TAU)*r, 1, u, v]);
  }
  for (let k = 0; k < 2; k++) b.grid(5, 1, (u, v) => {
    const s = (v-.5)*.566, x = .006*cos(u*TAU); return [k?s:x, -.54+.006*sin(u*TAU), k?x:s, 1, u, v];
  });
  const wick = [[-.58,.015],[-.572,.053],[-.53,.055],[-.523,.003]];
  b.grid(16, 3, (u,v,_i,j) => [sin(TAU*u)*wick[j][1],wick[j][0],cos(TAU*u)*wick[j][1],2,u,v]);
  b.grid(14, 10, (u,v) => {
    const r = .072 * Math.pow(sin(Math.PI*v), .48) * (1-v*.82);
    return [sin(TAU*u)*r, -.55+.365*v, cos(TAU*u)*r, 3, u, v];
  });
  b.grid(4, 1, (u,v) => [.003*sin(TAU*u),-.53-.163*v,.281+.003*cos(TAU*u),1,u,v]);
  b.grid(2, 8, (u,v) => [(u-.5)*.073,-.686-.257*v,.281+.01*sin(u*2+v*5),4,u,v]);
  return b.finish();
}
const lampVert = /* glsl */`
in vec4 home, last, turn; in vec3 aux;
out vec3 fa; out vec2 phase;
vec3 turnLamp(vec3 p, float t,float spin,bool deform){
  if(deform&&aux.x>2.5){
    if(aux.x<3.5){ p.xz+=vec2(.045*sin(t*14.+aux.z*3.),.022*cos(t*9.))*aux.z*aux.z; p.y+=.055*sin(t*20.)*aux.z; }
    else { p.x+=.051*sin(t*4.-aux.z*1.8)*aux.z; p.z+=.06*aux.z+.026*sin(6.*t-aux.z)*aux.z; }
  }
  p.xz=rot(spin)*p.xz; p.xy=rot(.061*sin(2.*t)+.033*cos(t*3.6))*p.xy;
  p.yz=rot(.053*cos(t*1.6))*p.yz; return p;
}
void vtx(out vec3 P,out vec3 Q,out vec3 N){
  float t=uTime+turn.z; fa=aux; phase=turn.zw;
  P=home.xyz+turnLamp(position,t,turn.x,true)*home.w;
  Q=last.xyz+turnLamp(position,t-uDt,turn.y,true)*last.w;
  N=turnLamp(normal,t,turn.x,false);
}`;
const lampFrag = /* glsl */`
in vec3 fa; in vec2 phase; uniform sampler2D ink, grain;
void shade(inout Surf s){
  float t=uTime+phase.x, v=fa.z, a=fa.y*8., f=fract(a), flick=1.+.057*sin(t*14.)+.067*cos(t*10.+1.7);
  s.alb=vec3(.35,.062,.019); s.rough=.89;
  if(fa.x<.5){
    vec2 uv=vec2(fa.y*2.7,v)+phase.x;
    vec4 n=texture(grain,uv), fold=texture(grain,uv*vec2(2.,.52)+n.rr*.041);
    vec2 foldUV=vec2(a*.34,v*.93)+.047*(n.gb-.5);
    float crease=texture(grain,foldUV*vec2(.86,3.7)).a;
    float fibre=texture(grain,uv*vec2(5.2,1.17)).g;
    float paper=.82+.39*(n.g-.5)+.51*(fold.a-.52)+.24*(crease-.55)+.48*(fibre-.5)+.33*(texture(grain,uv*9.).g-.5);
    paper*=.74+.23*smoothstep(.46,.72,crease)+.26*abs(2.*f-1.);
    float rib=abs(f-.5), seam=smoothstep(.454,.485,rib), edge=1.-smoothstep(.009,.029,abs(v-.052));
    float word=mod(floor(a*.5)+floor(phase.x*8.),6.);
    vec2 mark=vec2((word+f)/6.,(v-.14)*1.45)+(n.rg-.5)*vec2(.003,.016);
    vec2 text=texture(ink,mark).rg*step(mod(floor(a),2.),.5);
    float dye=1.-.96*text.r-.83*text.g;
    float pleat=.87+.2*smoothstep(.42,.52,fract(3.*a+.086*n.r+v*.25));
    float light=exp(-v*v*6.6)*(1.-.85*rib*rib), red=phase.y;
    vec3 hue=mix(vec3(1.,.235,.045),vec3(.95,.085,.016),red);
    vec3 lamp=mix(hue,vec3(1.,.466,.076),light*light);
    float crown=1.-.47*(1.-smoothstep(.004,.014,abs(v-.928)));
    s.emi=lamp*(.47+4.25*light)*paper*flick*dye*pleat*crown*(1.-.93*seam)*(1.-.63*edge)*(1.-.68*smoothstep(.805,1.,v));
    if(!gl_FrontFacing)s.emi*=.39;
    s.alb*=dye*paper; s.tran=vec3(.38,.09,.01)*dye;
  }else if(fa.x<1.5){ s.alb=vec3(.17,.056,.01); s.emi=vec3(.37,.092,.01)*flick; }
  else if(fa.x<2.5){ s.alb=vec3(.031,.008,.002); s.emi=vec3(3.,.31,.01)*v*v*flick; }
  else if(fa.x<3.5){
    vec3 fire=mix(vec3(12.,6.3,.55),vec3(3.,.27,.012),v);
    s.emi=mix(vec3(.38,.57,2.),fire,smoothstep(.042,.23,v))*flick;
  }
  else {
    float gold=step(.432,abs(fa.y-.5))+step(.477,abs(v-.5));
    vec2 text=texture(ink,vec2((4.+fa.y)/6.,1.-v)).rg;
    s.emi=vec3(.54,.021,.005)*(1.1-.72*v)+(gold+text.x)*vec3(.79,.33,.045);
  }
}`;
const dotVert = /* glsl */`
in vec4 home, radiance;
out vec2 xy; out vec4 pwr; out vec3 center;
void main(){
  vec4 p=viewMatrix*vec4(home.xyz,1.); float z=-p.z;
  float unit=max(.00001,z*2./(uRes.y*projectionMatrix[1][1]));
  float radius=max(home.w*.62,unit*1.62);
  xy=position.xy*3.8; p.xy+=xy*radius;
  gl_Position=projectionMatrix*p; center=home.xyz;
  pwr=vec4(radiance.x,radiance.y,radiance.z,radiance.w*min(1.,.59*home.w/radius));
}`;
const dotFrag = /* glsl */`
in vec2 xy; in vec4 pwr; in vec3 center;
void main(){
  float z=1./gl_FragCoord.w, r=dot(xy,xy), a=occl(z,.65)*(1.-fogAmt(uCam,center));
  vec3 warm=mix(vec3(1.,.47,.105),vec3(1.,.3,.045),pwr.y);
  float core=exp(-1.7*r)*pwr.x;
  float halo=(.149*exp(-.39*r)+.043*exp(-.22*r))*mix(.18,1.,smoothstep(6.,29.,z));
  vec3 disk=pwr.z*core*mix(warm,vec3(1.,.72,.28),.32*exp(-3.*r));
  // 中景仍保留纸罩的收腰和黄焰，远景才退化为平滑点扩散。
  vec2 q=vec2(abs(xy.x)/clamp(.66+.17*xy.y,.43,.72),abs(xy.y)*1.05);
  float dist=max(q.x,q.y)+.13*min(q.x,q.y);
  float lamp=(1.-smoothstep(.76,1.19,dist))*pwr.x;
  vec3 paper=mix(warm*vec3(1.,.53,.68),vec3(1.,.58,.09),smoothstep(.02,.85,-xy.y));
  vec3 c=warm*halo+mix(paper*(2.73-2.14*xy.y)*lamp,disk,smoothstep(98.,324.,z));
  o=vec4(c*a*pwr.w,0.);
}`;

// 山里人替天照着：各家放出的灯升起来，汇进五条灯河，穿过群山往钟山顶上飘，在夜空里聚成一轮小太阳。
// 灯河离钟山五百米开外就爬高，不盖住龙。SUN 是那轮灯日的球心和半径。
const SUN=new V(0,1290,-60), ORB=104;
const RIVERS=[
  [[34,150,3760],[0,176,3420],[70,205,2900],[-70,228,2250],[96,250,1560],[330,310,1190],[610,410,720],[700,590,150],[520,800,-330],[110,1020,-430]],
  [[-1900,150,3000],[-1180,190,2350],[-980,240,1500],[-900,320,860],[-640,480,330],[-540,700,-160],[-260,960,-420]],
  [[2150,150,2850],[1250,200,2250],[1080,250,1560],[1130,330,880],[1000,490,300],[700,740,-260],[260,1000,-460]],
  [[-2750,160,350],[-1900,220,-120],[-1150,320,-300],[-690,540,-420],[-330,880,-470]],
  [[2500,160,-1200],[1500,230,-900],[930,350,-690],[560,610,-560],[230,930,-450]],
];
function flow(points, world, keep) {
  const curve=new T.CatmullRomCurve3(points.map(p=>new V(...p)),false,'centripetal'), n=Math.ceil(curve.getLength()/30);
  const path=curve.getSpacedPoints(n), normal=new V();
  // 碰到山就绕开
  if(world?.dist) for(const p of path) for(let i=0;i<4;i++){
    const d=world.dist(p); if(d>keep) break;
    world.normal(p,normal); normal.y=max(normal.y,.15); p.addScaledVector(normal.normalize(),keep-d+2);
  }
  for(let k=0;k<2;k++) for(let i=1;i<n;i++) path[i].lerp(normal.addVectors(path[i-1],path[i+1]).multiplyScalar(.5),.5);
  return path;
}
function pack(points) { const d=new Float32Array(points.length*3); points.forEach((p,i)=>p.toArray(d,i*3)); return {path:d,samples:points.length-1,life:points.length*30/7.2}; }
// 一家的灯：从屋前升起，斜着飘到下游最近的灯河，从此跟着走
function tributary(source, rivers, world) {
  let best=1e9, river, from;
  for(const r of rivers) for(let i=0;i<r.length*.72;i++){
    const p=r[i], d=Math.hypot(p.x-source.x,p.z-source.z)+Math.abs(p.y-source.y)*.6+i*4;
    if(d<best){best=d;river=r;from=i;}
  }
  const join=min(river.length-8,from+3+Math.round(best/75)), end=river[join], up=new V(source.x,source.y+46,source.z).lerp(end,.12);
  return pack([...flow([source.clone().setY(source.y+4).toArray(),up.toArray(),end.clone().lerp(up,.4).setY(max(up.y,end.y)+16).toArray(),end.toArray()],world,7).slice(0,-1),...river.slice(join)]);
}
function lanterns(ctx, sources, set, lights) {
  const world=ctx.world, rnd = random(881), N = sources.length ? 940 : 0;
  const rivers=N?RIVERS.map(p=>flow(p,world,34)):[], canyon=N&&pack(rivers[0]);
  const paths = sources.map(s=>tributary(s,rivers,world)), positions = [], bursts = [], seeds = [];
  const dots = instances(ctx.fx, quad(), glow({ vert: dotVert, frag: dotFrag }), N+1, 3);
  const centers = dynamic(dots,'home',N+1), colors = dynamic(dots,'radiance',N+1);
  const paper = instances(ctx.scene, lampShape(), mat({ vert: lampVert, frag: lampFrag, two:true, uniforms:{ ink:f(wishes()), grain:f(ctx.air.tN2) } }), 0);
  const here = dynamic(paper,'home',N), prev = dynamic(paper,'last',N), turn = dynamic(paper,'turn',N);
  for (let i = 0; i < N; i++) {
    positions.push(new V());
    // 前 190 盏走起飞的峡谷；其余各家轮着放。黄金分割错开先后，疏密匀
    const main=i<190, river=main?canyon:paths[i%paths.length], offset=main?(i+.4*rnd())/190:(i*.618034)%1, a=i*4.7426, h=1-2*((offset*41+i/N)%1), c=sqrt(1-h*h);
    seeds.push({ river, offset, orb:new V(c*sin(a),h,c*cos(a)), main, rate:.97+rnd()*.06, hue:rnd(),
      size:.88+.9*rnd()**2, power:.37+rnd()**2*1.12, seed:rnd()*35, spin:rnd()*TAU,
      x:rnd()+rnd()-1, y:rnd()+rnd()-1, z:rnd()+rnd()-1, swirl:0, push:new V(), vel:new V(),
      scale:0, until:-1, eligible:false });
  }
  const regional = paths.map(({path}) => ({ pos:new V(path[0],min(75,path[1]),path[2]), color:new V(), radius:123, weight:0 }));
  const nearby = Array.from({length:4}, () => ({ pos:new V(), color:new V(), radius:8 }));
  const tmp = new V(), kick = new V(), collect = motesOfLight(ctx);
  let clock = 0;
  function update(dt, t, hero, velocity) {
    clock = t; lights.length = 0;
    const amt = set.lantern, eye = ctx.cam.position, speed = velocity.length(), drag = Math.exp(-dt*1.46);
    let n = 0, m = 0, l = 0;
    const wake = min(1, speed/42), wind = ctx.U.uWind.value;
    for (let i = 0; i < N; i++) {
      const s = seeds[i], path = s.river, p = positions[i], was = s.scale;
      // 前四分之三的时间在路上，最后停在灯日里，转一阵再灭
      const time = s.offset + t*s.rate*.74/path.life, u = time % 1, arc = min(u/.74,.9999)*path.samples, j = Math.floor(arc)*3, b = arc%1, d = path.path;
      const a = s.seed + t*.39, spread = s.main ? 15 : 3+min(1,u*6)*9;
      let x = d[j]+b*(d[j+3]-d[j])+s.x*spread + 3.*sin(a) + wind.x*1.6;
      let y = d[j+1]+b*(d[j+4]-d[j+1])+s.y*spread*.62 + 1.4*sin(a*1.64);
      let z = d[j+2]+b*(d[j+5]-d[j+2])+s.z*spread + 2.6*cos(a*.83) + wind.z*1.6;
      if(u>.66){
        const k=sat((u-.66)/.09), e=k*k*(3-2*k), w=t*.045, c=cos(w), g=sin(w), o=s.orb, R=ORB*(1-.2*(s.seed*7.31%1)**2+.04*sin(a));
        x+=(SUN.x+R*(o.x*c+o.z*g)-x)*e; y+=(SUN.y+R*o.y-y)*e; z+=(SUN.z+R*(o.z*c-o.x*g)-z)*e;
      }
      const spin = s.spin;
      if (wake > 0 && Math.abs(x-hero.x) < 14 && Math.abs(z-hero.z) < 14) {
        kick.set(x-hero.x,y-hero.y,z-hero.z);
        const force = sat(1-kick.lengthSq()/144);
        if (force > 0) {
          s.vel.addScaledVector(kick.normalize(), dt*wake*force*25).addScaledVector(velocity,dt*force*.31);
          s.swirl += dt*force*wake*14*(s.x>0?1:-1);
        }
      }
      if (s.vel.lengthSq()+s.push.lengthSq() > 1e-6 || Math.abs(s.swirl)>1e-5) {
        s.vel.addScaledVector(s.push,-dt*1.3).multiplyScalar(drag); s.push.addScaledVector(s.vel,dt); s.swirl*=drag;
      }
      s.spin += dt*(.11+.17*s.x + s.swirl);
      tmp.copy(p); p.set(x,y,z).add(s.push);
      const fade = sat(min(u*110,(1-u)*24))*sat((amt-(1-s.hue)*.81)/.19);
      s.scale = time < s.until ? 0 : fade*s.size; s.eligible = s.scale > .09;
      if (!s.scale) continue;
      const ds = eye.distanceToSquared(p), sight = 5600;
      if (ds > sight*sight) continue;
      const dist = sqrt(ds), size = s.scale*sat((dist-.43)/.77), body = sat((128-dist)/41), far = sat((dist-150)/730);
      if (!size) continue;
      if (body > 0) {
        here.setXYZW(m,p.x,p.y,p.z,size*body);
        if (!was) tmp.copy(p);
        prev.setXYZW(m,tmp.x,tmp.y,tmp.z,(was||size)*body);
        turn.setXYZW(m++,s.spin,spin,s.seed,s.hue);
        if (ds<676 && l<nearby.length) {
          const lt=nearby[l++]; lt.pos.copy(p); lt.pos.y-=.35*size;
          lt.color.set(6,2.05,.36).multiplyScalar(fade*sat((26-dist)/12)); lights.push(lt);
        }
      }
      centers.setXYZW(n,p.x,p.y,p.z,size);
      const power = (1-far)*.96 + far*s.power;
      colors.setXYZW(n++,1-body*body,s.hue,4.7+1.8*far,power*sat((sight-dist)/1500)*sat(fade*2.5));
    }
    // 云灯半径大，在公共灯光排序里权重很高，至多占两席。
    if(amt>0){
      let first=0,second=0;
      for(const source of regional) {
        const d=eye.distanceToSquared(source.pos);
        const goal=d<520**2?sat((520-sqrt(d))/430):0;
        source.weight+=(goal-source.weight)*min(1,dt*3);
        if(source.weight>first){second=first;first=source.weight;}
        else if(source.weight>second)second=source.weight;
      }
      let slots=2;
      for(const source of regional) if(slots&&source.weight>.003&&source.weight>=second){
        source.color.set(.49,.134,.021).multiplyScalar(amt*source.weight);
        lights.push(source);slots--;
      }
    }
    // 灯日自己的一团光
    if(N&&amt>.3){ centers.setXYZW(n,SUN.x,SUN.y,SUN.z,ORB*2.1); colors.setXYZW(n++,1,.3,.02,.34*sat((amt-.3)/.7)); }
    upload(paper,m); upload(dots,n); collect.update(dt,hero,bursts);
  }
  function nearLanterns(p,r) {
    const ids=[];
    for (let i=0; i<N; i++) if (seeds[i].eligible && positions[i].distanceToSquared(p)<=r*r) ids.push(i);
    return ids;
  }
  function takeLantern(i) {
    const s=seeds[i]; if (!s.eligible) return;
    s.eligible=false; s.until=Math.floor(s.offset+clock*s.rate/s.river.life)+1;
    bursts.push({ from:positions[i].clone(), age:0 });
  }
  return { update, nearLanterns, takeLantern, positions };
}
function motesOfLight(ctx) {
  const hero = f(new V());
  const m = instances(ctx.fx,quad(),glow({ uniforms:{target:hero}, vert:`
    in vec4 origin; uniform vec3 target; out vec2 xy; out float fade;
    void main(){ float age=origin.w; vec3 h=hash33(vec3(float(gl_InstanceID%24),.7,3.1));
      float a=sat(age*(1.2+.34*h.y)); float k=a*a*(3.-2.*a);
      vec3 c=mix(origin.xyz,target,k)+(h-.5)*sin(PI*a)*3.2;
      vec4 p=viewMatrix*vec4(c,1.); xy=position.xy;
      p.xy+=xy*(.09+h.x*.18)*(1.-a); gl_Position=projectionMatrix*p; fade=1.-a;
    }`, frag:`in vec2 xy; in float fade;
    void main(){ float r=dot(xy,xy); o=vec4(vec3(1.,.48,.086)*fade*(17.*exp(-r*58.)+.68*exp(-r*5.))*occl(1./gl_FragCoord.w,.3),0.); }` }),0,4);
  const a=dynamic(m,'origin',24*128);
  return { update(dt,heroPos,bursts) {
    hero.value.copy(heroPos); let n=0;
    for(let i=bursts.length-1;i>=0;i--){
      const b=bursts[i]; b.age+=dt;
      if(b.age>=.84){bursts.splice(i,1);continue;}
      const p=b.from; if(n<a.count) for(let j=0;j<24;j++) a.setXYZW(n++,p.x,p.y,p.z,b.age);
    }
    upload(m,n);
  } };
}

// 瀑布：每股水用飞行时间而非高度参数化，越往下落，丝越长、越碎。
const waterVert = /* glsl */`
in vec4 lip, pool, ribbon;
uniform vec3 uWind;
out vec3 world; out vec4 fall; out vec2 shape;
void main(){
  float q=1.-uv.y, side=uv.x-.5, t=uTime;
  float width=lip.w, h=lip.y-pool.y, a=pool.w, seed=ribbon.w;
  vec3 dx=vec3(cos(a),0.,-sin(a)), dz=vec3(sin(a),0.,cos(a));
  float rate=sqrt(max(1.,h)*.204), age=rate*q;
  float stream=age-t;
  float band=ribbon.x*(1.+q*q*.18)+side*ribbon.y*(1.+q*q*.67);
  float ripple=sin(31.*band+seed)+.4*sin(65.*band+seed*6.);
  vec3 p=mix(lip.xyz,pool.xyz,q);
  p.y=lip.y-h*q*q+.084*ripple;
  p+=dx*(band*width+q*q*(1.19*sin(stream*2.9+seed)+.48*cos(12.*stream+band*7.)+.34*sin(stream*19.+seed))*min(1.,width*.1));
  float reach=max(0.,min(19.,rate*2.34)-distance(lip.xz,pool.xz));
  p+=dz*(q*(reach+ribbon.z)+ripple*.28+q*.39*sin(6.*stream+seed)-.72*exp(-q*17.));
  p+=uWind*q*q*(.65+.18*rate+.19*sin(t*1.2+seed));
  world=p; fall=vec4(uv.x,q,stream,band*width); shape=vec2(seed,ribbon.y);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const waterFrag = /* glsl */`
in vec3 world; in vec4 fall; in vec2 shape;
uniform sampler2D grain; uniform float intensity;
void main(){
  float q=fall.y, d=fall.w, t=fall.z, seed=shape.x;
  float disturbance=texture(grain,vec2(d*.071+seed,t*.223)).a-.55;
  vec2 coord=vec2(d*.076+seed+(.007+q*q*.032)*disturbance,t*.085);
  vec4 clump=texture(grain,coord*vec2(.63,.66));
  vec4 thread=texture(grain,coord*vec2(2.7,1.1)+.044*(clump.rg-.5));
  vec4 foam=texture(grain,coord*vec2(5.3,3.5)+.08*(clump.ba-.5));
  float edge=min(fall.x,1.-fall.x);
  float stream=texture(grain,vec2(d*.067+seed,.23)).r;
  float mask=mix(clump.r,stream,.52)+.48*(thread.g-.5)+.53*(foam.a-.56);
  float torn=smoothstep(.285+.19*q*q,.586+.04*q*q,mask);
  float flank=smoothstep(.01,.27,edge+.36*(thread.r-.53));
  float a=torn*flank*(1.-smoothstep(.805,1.,q))*(shape.y>.9?.14:.86);
  a*=1.-.75*smoothstep(200.,1000.,distance(world,uCam)); // 远了只剩一线水光，不然像立着一根灯管
  a*=occl(1./gl_FragCoord.w,.61)*intensity;
  float shine=.09+.22*clump.a+thread.a*.69+1.52*smoothstep(.51,.78,foam.g);
  shine+=.41*smoothstep(.37,.73,clump.a)+1.87*smoothstep(.68,.76,foam.r);
  vec4 bubble=texture(grain,vec2(d*.33,t*1.03)+.11*foam.rg);
  float froth=smoothstep(.48,.72,bubble.g)*(.86+1.7*disturbance);
  shine*=.67+.42*thread.g+.42*disturbance;
  shine+=froth*(.51+3.2*(1.-smoothstep(.01,.21,q)));
  float glint=pow(sat(dot(normalize(world-uCam),uKeyDir)),8.);
  vec3 tint=uKeyCol*(.062+.13*glint)+uSkyHor*vec3(.10,.17,.28);
  tint+=vec3(.029,.101,.184)*lum(uKeyCol)*.18;
  vec3 c=mix(tint*shine,fogColor(normalize(world-uCam)),fogAmt(uCam,world));
  o=vec4(c*a,a);
}`;
const sprayVert = /* glsl */`
in vec4 spray, drift; uniform vec3 uWind;
out vec3 world; out vec3 st; out float fade;
void main(){
  float life=fract(uTime*.18*drift.z+drift.x);
  float power=smoothstep(0.,.24,life)*(1.-smoothstep(.51,1.,life));
  float radius=spray.w*(.52+.87*life);
  vec3 p=spray.xyz+life*(uWind*2.6+spray.w*vec3(.28*sin(drift.y),drift.w,.5*cos(drift.y)));
  vec4 v=viewMatrix*vec4(p,1.); v.xy+=position.xy*radius;
  world=p; st=vec3(position.xy,drift.y); fade=power;
  gl_Position=projectionMatrix*v;
}`;
const sprayFrag = /* glsl */`
uniform sampler2D grain; uniform float intensity;
in vec3 world; in vec3 st; in float fade;
void main(){
  float r=dot(st.xy,st.xy);
  vec2 p=st.xy*.26+vec2(st.z,uTime*.033);
  vec4 cloud=texture(grain,p);
  float a=.31*smoothstep(.31,.72,cloud.r*.52+cloud.g*.34+cloud.a*.14)*(1.-smoothstep(.0,1.,r));
  a*=occl(1./gl_FragCoord.w,6.)*fade*intensity;
  vec3 color=mix(uKeyCol*.24+uSkyHor*.28,fogColor(normalize(world-uCam)),fogAmt(uCam,world));
  o=vec4(color*a,a);
}`;
// 崖沿弹离水幕的小股碎珠；一条瀑布共享两组实例属性。
const pearlVert=/* glsl */`
in vec4 lip, pool; uniform vec3 uWind;
out vec2 xy; out float alpha;
void main(){
  vec3 rnd=hash33(vec3(float(gl_InstanceID),8.71,11.33));
  float h=lip.y-pool.y, dropTime=sqrt(h*.204);
  float life=fract(uTime*(.91+.21*rnd.z)/dropTime+rnd.y);
  float a=pool.w;
  vec3 outDir=vec3(sin(a),0.,cos(a));
  vec3 crossDir=vec3(cos(a),0.,-sin(a));
  float reach=max(0.,min(19.,dropTime*2.34)-distance(lip.xz,pool.xz));
  vec3 p=mix(lip.xyz,pool.xyz,life);
  p+=crossDir*(lip.w*(rnd.x-.5)*(1.+.9*life));
  p+=outDir*(life*(reach+12.*rnd.z)+.14);
  p.y=lip.y-life*life*h+sin(PI*life)*(3.+6.*rnd.z);
  p+=uWind*life*life*1.41;
  vec4 v=viewMatrix*vec4(p,1.);
  float size=.005+.026*rnd.z;
  float px=projectionMatrix[1][1]*uRes.y*.5*size/max(.1,-v.z);
  alpha=smoothstep(.11,.72,px)*(1.-smoothstep(.61,.94,life))*.45;
  xy=position.xy;
  v.xy+=xy*vec2(size,size*(1.4+life*8.));
  gl_Position=projectionMatrix*v;
}`;
const pearlFrag=/* glsl */`
in vec2 xy; in float alpha; uniform float intensity;
void main(){
  float a=alpha*(1.-smoothstep(.02,1.,dot(xy,xy)))*occl(1./gl_FragCoord.w,.16)*intensity;
  o=vec4((.23*uKeyCol+.36*uSkyHor)*a,a);
}`;
function cascades(ctx, falls, set) {
  const rnd=random(93), intensity=f(1), uniforms={grain:f(ctx.air.tN2),intensity};
  const material=(vert,frag)=>glow({vert,frag,uniforms,blend:'alpha'});
  const sheets=instances(ctx.fx,new T.PlaneGeometry(1,1,10,32),material(waterVert,waterFrag),falls.length*7,-3);
  const mist=instances(ctx.fx,quad(),material(sprayVert,sprayFrag),falls.length*17,-2);
  const beads=instances(ctx.fx,quad(),material(pearlVert,pearlFrag),falls.length*440,-1);
  const tops=attribute(beads,'lip',falls.length), ends=attribute(beads,'pool',falls.length);
  tops.meshPerAttribute=ends.meshPerAttribute=440;
  const lip=attribute(sheets,'lip',falls.length*7), pool=attribute(sheets,'pool',falls.length*7), ribbon=attribute(sheets,'ribbon',falls.length*7);
  const spray=attribute(mist,'spray',falls.length*17), drift=attribute(mist,'drift',falls.length*17);
  let n=0, m=0, row=0;
  for(const {top,bottom,w,yaw} of falls){
    tops.setXYZW(row,...top,w); ends.setXYZW(row++,...bottom,yaw);
    const h=top[1]-bottom[1], reach=max(0,min(19,sqrt(h*.204)*2.34)-Math.hypot(top[0]-bottom[0],top[2]-bottom[2]));
    for(let i=0;i<7;i++){
      lip.setXYZW(n,...top,w); pool.setXYZW(n,...bottom,yaw);
      const offset=i ? (i-3.68+rnd()*.39)*.17 : 0;
      const w0=i===0?1:i===3||i===4?.27+.125*rnd():.036+.17*rnd();
      ribbon.setXYZW(n++,offset,w0,i?rnd()*6.3:0,rnd()*7);
    }
    for(let i=0;i<17;i++){
      const q=i<11?.91+.086*rnd():.44+.43*rnd(), x=w*(rnd()-.5), z=q*(.66+rnd()*.66)*reach;
      const size=min(.26*h,6+(.34+.55*rnd())*w)*(i<11?1:.71);
      spray.setXYZW(m,top[0]+(bottom[0]-top[0])*q+cos(yaw)*x+sin(yaw)*z,top[1]-q*q*h,top[2]+(bottom[2]-top[2])*q+cos(yaw)*z-sin(yaw)*x,size);
      drift.setXYZW(m++,rnd(),rnd()*15,.8+.57*rnd(),i<11?.67:-1.7);
    }
  }
  return () => { const k=intensity.value=set.fall*(1-sat((Sky.uSun.value-.3)*2)); sheets.visible=mist.visible=beads.visible=falls.length>0&&k>0; }; // 天亮后换成 water.js 那一套
}

// 近处是穿过镜头的独立碎片，远处是另一尺幅的风场。两层均在世界坐标平铺。
// 用上一帧投影求相对快门轨迹；只加直线拖尾，不把雨丝画在玻璃上。
const particleVert = /* glsl */`
uniform float amount, count, radius; uniform vec3 windRun, gust;
#ifdef FIREFLY
  in vec3 nest;
#endif
out vec2 st; out vec4 tint; out vec3 detail;
void main(){
  float id=float(gl_InstanceID)+.17*float(KIND+1);
  vec3 h=hash33(vec3(id,3.2,id*.07)), k=hash33(h*195.2+13.);
  float t=uTime, s=6.2832*h.z, span=radius*(gl_InstanceID%4==0?.32:1.);
  float amp=sat((amount*count-float(gl_InstanceID))*.04);
  float period=t*(.5+.72*k.x)+s*7.;
  float wind=.47+.74*k.y, down=0., sway=.38;
  vec3 rgb; float size;
#if KIND==0
  size=.009+.023*k.z*k.z; down=.65+1.23*k.y; sway=.44;
  rgb=vec3(.91,1.04,1.16)*(.79+1.14*h.x);
#elif KIND==1
  size=.003+.0048*k.z; down=17.+13.*k.y; sway=.02; wind*=4.6;
  rgb=vec3(.66,.81,1.)*(.43+.51*h.x);
#elif KIND==2
  size=.009+.022*k.z; down=-1.8-2.57*k.y; sway=.46; wind*=2.25;
  rgb=mix(vec3(2.1,.15,.018),vec3(9.,2.31,.21),h.y);
  amp*=.27+.73*smoothstep(-.7,.78,sin(3.76*period)+.23*cos(t*11.));
#elif KIND==3
  size=.042+.066*k.z*k.z; down=.75+.7*k.y; sway=.74; wind*=2.77;
  rgb=mix(vec3(1.14,.061,.221),vec3(1.46,.46,.56),k.x);
#else
  size=.019+.058*k.z*k.z; down=-.11-.16*k.y; sway=.75; wind*=.16;
  float w=smoothstep(.16,.93,.71*sin(period*2.)+.34*sin(t*2.3+s));
  amp*=.065+.69*w; rgb=mix(vec3(.17,.87,1.18),vec3(1.39,1.22,.24),smoothstep(.15,.49,h.z));
#endif
  vec3 tau=vec3(period*1.42,period*.84,period)+vec3(0.,1.3,2.1);
  vec3 wave=sway*sin(tau);
  vec3 vel=gust*wind-vec3(0.,down,0.)+sway*cos(tau)*vec3(1.42,.84,1.)*(.5+.72*k.x);
#ifdef FIREFLY
  vec3 c=nest+wave+2.*sin(tau*.32);
  float dist=length(c-uCam);
  amp*=1.-smoothstep(48.,117.,dist);
  size*=1.57;
#else
  vec3 local=h*span*2.+windRun*wind-vec3(0.,down*t,0.)+wave;
  vec3 d=mod(local-uCam+span,2.*span)-span;
  float dist=length(d); vec3 c=uCam+d;
  amp*=(1.-smoothstep(.72,1.,dist/span))*smoothstep(.71,2.18,dist);
#endif
  vec4 now=uVP*vec4(c,1.);
  if(amp<.001||now.w<.31||any(greaterThan(abs(now.xy),vec2(now.w*1.28)))){
    gl_Position=vec4(2.,2.,2.,1.); return;
  }
  vec4 prev=uPVP*vec4(c-vel*uDt,1.);
  vec2 speed=(now.xy/now.w-prev.xy/max(.31,prev.w))*uRes*.5;
  float px=projectionMatrix[1][1]*uRes.y*.5/now.w, axis=length(speed);
  float r=size*px;
  float blur=clamp((4.8/dist-.37)*1.25,0.,9.);
  float wide=max(1.37,r)+blur, tail=min(56.,.205*axis);
  vec2 u=axis>.005?speed/axis:vec2(0.,1.);
  st=position.xy;
#if KIND==1
  wide=max(1.1,r*.88)+.25*blur; tail=min(96.,.38*axis);
  amp*=.51*min(1.,r/wide+.47);
#elif KIND==3
  float theta=period*2.37+1.6*cos(period*1.53);
  float turn=cos(period*2.6+h.y*4.);
  wide=max(1.26,r*(.17+.72*abs(turn)))+.4*blur;
  u=vec2(cos(theta),sin(theta));
  tail=min(r*.42,tail*.47);
  rgb*=.62+.61*abs(turn)+.26*cos(period);
  amp*=.94*sat(.3+r*.48);
#else
  amp*=min(1.,r/wide+.32)/sqrt(1.+tail/wide*.47);
#endif
  detail=vec3(h.z,blur,period);
  vec2 extent=vec2(wide,max(wide,r)+tail);
  vec2 disp=mat2(u.y,-u.x,u)*(st*extent);
  gl_Position=projectionMatrix*viewMatrix*vec4(c,1.);
  gl_Position.xy+=disp*2./uRes*gl_Position.w;
  tint=vec4(rgb,amp);
}`;
const particleFrag = /* glsl */`
in vec2 st; in vec4 tint; in vec3 detail;
void main(){
  vec3 c=tint.rgb; float a=tint.a, r2=dot(st,st);
#if KIND==0
  a*=mix((1.-smoothstep(.08,.97,r2))*.91,exp(-r2*3.2)*.46,sat(detail.y*.57));
#elif KIND==1
  a*=(1.-abs(st.x))*(1.-smoothstep(.16,1.,abs(st.y)));
#elif KIND==2
  c*=exp(-r2*9.)+.18*exp(-r2*3.);
#elif KIND==3
  float ax=abs(st.x+.15*st.y*st.y*sin(detail.z));
  float y=st.y+.134*exp(-ax*13.);
  float edge=length(vec2(ax*(1.26-.58*y),y*1.17));
  float aa=max(.077,fwidth(edge)*.81);
  a*=1.-smoothstep(.91-aa,.91+aa,edge);
  float fold=smoothstep(-.17,.21,st.x+.16*y*y);
  float veins=sin((ax-.27*y)*33.)*(1.-smoothstep(.06,.22,aa));
  c*=.73+.34*y+.34*smoothstep(.61,.91,edge)+.31*exp(-31.*ax)+.18*fold+.064*veins;
  c.g+=.095*fold+.14*smoothstep(.12,.65,y);
  c+=pow(sat(dot(normalize(vec3(0.,0.,-1.)*mat3(viewMatrix)),uKeyDir)),5.)*vec3(.48,.126,.041);
#else
  c*=4.3*exp(-r2*27.)+.32*exp(-r2*4.5);
#endif
  a*=occl(1./gl_FragCoord.w,.26);
  o=vec4(c*a,a);
}`;
function weather(ctx, sources, falls, set) {
  const windRun=f(new V()), gust=f(new V()), meshes=[];
  function spawn(kind,name,count,radius,nest=false) {
    const uniforms={windRun,gust,count:f(count),amount:f(1),radius:f(radius)};
    const defines={KIND:kind}; if(nest) defines.FIREFLY=1;
    const material=glow({vert:particleVert,frag:particleFrag,uniforms,defines,blend:kind===0||kind===3?'alpha':'add'});
    const m=instances(ctx.fx,quad(),material,count,5);
    meshes.push({m,name,count}); return m;
  }
  spawn(0,'snow',12900,27); spawn(1,'rain',16500,26);
  spawn(2,'ember',2370,24); spawn(3,'petal',2870,28); spawn(4,'mote',790,21);
  const nests=[...sources,...falls.map(a=>new V(...a.top))], rnd=random(415), n=nests.length*79;
  if(n) {
    const loc=attribute(spawn(4,'mote',n,60,true),'nest',n,3);
    for(let i=0;i<n;i++){
      const p=nests[i%nests.length]; loc.setXYZ(i,p.x+54*rnd()-27,p.y+12*rnd()-2,p.z+54*rnd()-27);
    }
  }
  return dt=>{
    const t=ctx.U.uTime.value;
    gust.value.copy(ctx.U.uWind.value).multiplyScalar(1+set.snow*(3.4+2.5*sin(t*.93))+.31*sin(t*1.73));
    windRun.value.addScaledVector(gust.value,dt);
    for (const {m,name,count} of meshes) {
      m.visible=set[name]>0;
      m.geometry.instanceCount=Math.ceil(count*set[name]); m.material.uniforms.amount.value=set[name];
    }
  };
}

// 丹顶鹤。沿 +Z 放样颈肩、眼冠和双腿；飞羽逐根扇开，翎尖有各自的迟滞。
function craneShape() {
  const b=surface();
  function loft(rings,kind,x=0,sides=12){
    b.grid(sides,rings.length-1,(u,v,i,j)=>{
      const [z,y,r,h=r,lateral=0]=rings[j];
      return [x+lateral+r*sin(u*TAU),y+h*cos(u*TAU),z,kind,u,v];
    });
  }
  loft([[-.54,.01,.01,.008],[-.45,.024,.086,.027],[-.26,.023,.129,.069],[-.08,0,.157,.133],[.097,.005,.168,.151],[.22,.036,.122,.123],[.33,.069,.071,.061],[.36,.094,.045]],0,0,18);
  loft([[.23,.058,.109,.102],[.36,.093,.069],[.47,.096,.047],[.62,.105,.039],[.75,.125,.033],[.87,.139,.034],[.94,.136,.039]],1);
  loft([[.84,.133,.033],[.897,.142,.053,.053],[.951,.145,.052,.047],[.997,.142,.038,.03],[1.01,.139,.016]],2);
  loft([[.875,.179,.008],[.906,.186,.036,.015],[.941,.184,.036,.015],[.971,.178,.028,.012],[.984,.168,.012,.006]],3);
  loft([[.98,.14,.032,.023],[1.049,.136,.023,.016],[1.19,.121,.001]],4,0,8);
  for(const side of [-1,1]){
    loft([[.925,.152,.008],[.94,.153,.014],[.953,.153,.006]],8,side*.049,8);
    loft([[-1.11,-.086,.011],[-1.01,-.083,.014],[-.8,-.084,.012],[-.61,-.082,.019],[-.58,-.081,.014],[-.3,-.074,.022],[-.16,-.068,.042]],5,side*.051,6);
    for(const toe of [-1,0,1]) loft([[-1.24+.04*Math.abs(toe),-.094,.001,.001,toe*.025],[-1.135,-.089,.006,.005,toe*.009],[-1.09,-.084,.007]],5,side*.044,5);
    b.grid(12,11,(u,v)=>{
      const w=.192+.089*sin(2.7*v)-.169*v*v;
      return [side*(.046+.977*v),.041+.082*sin(Math.PI*v)+.047*cos(TAU*u)*(1.-.79*v),.009+.132*v+w*sin(TAU*u),6,u,v];
    });
    for(let i=0;i<20;i++){
      const q=i/19, primary=sat((q-.45)*1.818), x=.096+q*.85, z=.03+.19*q;
      const dx=.071+.512*primary-.061*primary**9, dz=-.364-.087*sin(3.4*q)+.247*primary**3;
      const w=.067+.023*primary;
      b.grid(4,6,(u,v)=>{
        const width=(u*2-1)*w*sqrt(max(.002,1-v**3.8)), bend=.036*sin(Math.PI*v);
        return [side*(x+v*dx-width*dz*2.2+bend),.033+.08*sin(Math.PI*q)+.018*sin(Math.PI*u)-.087*v*v+.021*primary*v,
          z+v*dz+width*dx*1.8-.06*v*(1-v),7,u,v+.001*i];
      });
    }
  }
  return b.finish();
}
const craneVert=/* glsl */`
in vec3 aux; in vec4 perch, previous, stroke; out vec3 plumage;
vec3 fly(float t,out vec3 n){
  vec3 p=position; n=normal;
  float seed=stroke.x, beat=t*stroke.y+seed;
  float power=.14+.86*smoothstep(-.84,.18,sin(.91*t+seed));
  float shoulder=.146+.76*power*sin(beat);
  if(aux.x>=6.&&aux.x<7.5){
    float x=abs(p.x)-.065;
    float hand=clamp(x-.58,0.,.84);
    float wrist=shoulder-.065+.76*power*sin(beat-1.76-hand*.48+.85*p.z);
    float r=sign(p.x), a=r*shoulder, b=r*wrist;
    p.xy=vec2(.065*r,.032)+rot(-a)*vec2(r*(x-hand),0.)+rot(-b)*vec2(r*hand,p.y-.032);
    p.y+=power*(.25-p.z)*.24*cos(beat-.81)*min(x*2.,1.);
    p.z-=power*hand*.19*(1.+cos(beat-.84));
    n.xy=rot(-mix(a,b,smoothstep(.49,.68,x)))*n.xy;
  }
  float bank=.11*sin(.93*t+seed*.23);
  p.xy=rot(bank)*p.xy; n.xy=rot(bank)*n.xy;
  p.y-=.062*power*sin(beat)*(1.-smoothstep(.21,1.37,abs(p.z)));
  p.xz=rot(stroke.z)*p.xz; n.xz=rot(stroke.z)*n.xz;
  return p;
}
void vtx(out vec3 P,out vec3 Q,out vec3 N){
  vec3 tmp; plumage=aux;
  P=perch.xyz+fly(uTime,N)*perch.w; Q=previous.xyz+fly(uTime-uDt,tmp)*previous.w;
}`;
const craneFrag=/* glsl */`
in vec3 plumage;
void shade(inout Surf s){
  float part=plumage.x, u=plumage.y, v=plumage.z;
  vec3 ivory=vec3(.74,.75,.72), ink=vec3(.012,.019,.027);
  s.alb=ivory; s.rough=.75;
  if(part<.5) s.alb*=.71+.24*v;
  else if(part<1.5) s.alb=mix(ivory,ink,smoothstep(.13,.19,abs(fract(u+.5)-.5))*smoothstep(.0,.32,v));
  else if(part<2.5) s.alb=mix(ivory,ink,smoothstep(.07,.19,abs(fract(u+.5)-.5)));
  else if(part<3.5) { s.alb=vec3(.92,.012,.007); s.emi=vec3(.21,.004,0.); }
  else if(part<4.5) s.alb=vec3(.31,.216,.092);
  else if(part<5.5) { s.alb=ink; s.rough=.32; }
  else if(part<6.5){
    float contour=fract(v*22.+.37*sin(u*6.28));
    s.sheen=.38; s.alb*=(.84+.13*sin(PI*v))*(.8+.22*smoothstep(.02,.16,contour));
  }else if(part<7.5){
    float shaft=1.-smoothstep(.01,.053,abs(u-.5));
    float pen=.82+.106*sin(v*86.-abs(u-.5)*6.);
    s.alb=mix(ivory,ink,smoothstep(.24,.42,v))*pen+vec3(.031*shaft); s.sheen=.09;
  }else { s.alb=vec3(.17,.058,.006); s.rough=.16; }
  s.tran=.21*s.alb;
}`;
function cranes(ctx,set) {
  const N=28, rnd=random(144), mesh=instances(ctx.scene,craneShape(),mat({vert:craneVert,frag:craneFrag,two:true}),N);
  const pos=dynamic(mesh,'perch',N), old=dynamic(mesh,'previous',N), stroke=dynamic(mesh,'stroke',N);
  const birds=Array.from({length:N},(_,i)=>{
    const j=i%14, rank=Math.ceil(j*.5), branch=j%2?1:-1;
    return {x:-rank*4.73+rnd()*1.31,y:rank*.65+3.6*rnd()-1,z:branch*rank*3.42+rnd()*1.7,
      scale:1.12+rnd()*.37,seed:rnd()*TAU,tempo:7.6+1.63*rnd(),p:new V(),last:0};
  });
  const groups=Array.from({length:2},()=>({t:null,o:new V(),dir:new V(),glide:new V()}));
  return (dt,t,velocity)=>{
    let n=0;
    for(let j=0;j<2;j++){
      const g=groups[j], life=j?41:22;
      const strength=j?sat(set.crane/.33)*3+sat((set.crane-.33)/.67)*11:sat((set.crane-.41)/.59)*14;
      if(!strength){g.t=null;continue;}
      const launch=g.t===null;
      if(launch||t-g.t>=life){
        g.t=launch?t-(j?12:7):t;
        g.o.copy(ctx.cam.position);
        g.dir.copy(ctx.U.uKeyDir.value).normalize();
        g.glide.copy(velocity).multiplyScalar(.93);
      }else{
        g.o.addScaledVector(g.glide,dt); g.glide.multiplyScalar(Math.exp(-dt*.19));
        g.dir.lerp(ctx.U.uKeyDir.value,min(1,dt*3.5)).normalize();
      }
      const elapsed=t-g.t, x0=(elapsed-(j?19:8.17))*(j?-12:9.8);
      const dist=j?161:63, dx=-g.dir.z, dz=g.dir.x;
      const yaw=Math.atan2(dx,dz)+j*Math.PI;
      for(let i=0;i<14;i++){
        const b=birds[j*14+i], k=b.seed+t*.42;
        const fade=sat(strength-i)*sat(min(elapsed,life-elapsed)*.55);
        if(!fade){b.last=0;continue;}
        const x=x0+b.x*(j?-1:1)+.69*sin(k), z=dist+b.z+1.36*cos(k);
        const y=b.y+1.03*sin(k*.54)+.29*sin(k*3.)+(j?8:-1.16);
        const scale=fade*b.scale;
        old.setXYZW(n,b.p.x,b.p.y,b.p.z,b.last);
        b.p.copy(g.o).addScaledVector(g.dir,z); b.p.x+=x*dx; b.p.y+=y; b.p.z+=x*dz;
        if(!b.last||launch) old.setXYZW(n,b.p.x,b.p.y,b.p.z,scale);
        pos.setXYZW(n,b.p.x,b.p.y,b.p.z,scale);
        stroke.setXYZW(n++,b.seed,b.tempo,yaw+.055*sin(k),0); b.last=scale;
      }
    }
    upload(mesh,n);
  };
}

export async function create(ctx, {sources=[], falls=[]}={}) {
  const set={lantern:1,crane:.2,snow:0,rain:0,ember:0,petal:0,mote:1,fall:1}, lights=[];
  const lamps=lanterns(ctx,sources,set,lights), water=cascades(ctx,falls,set), air=weather(ctx,sources,falls,set), flock=cranes(ctx,set), dawn=createWater(ctx,falls);
  return { ...lamps,set,lights,dawn, update(dt,t,hero,velocity) {
    lamps.update(dt,t,hero,velocity); water(); dawn.update(dt,t,hero,velocity); air(dt); flock(dt,t,velocity);
  } };
}
