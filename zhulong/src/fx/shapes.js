// 有形的光：冲击环(凝结的水汽)、镇龙钉上的符文与裂缝、冲天金光、灼烧处升起的火星
import { glow } from '../gfx/engine.js'; import { LIGHT } from '../gfx/glsl.js'; import { THREE, LIB, f, R } from './lib.js'; import { SPV, SPF } from './pools.js';
const V4 = THREE.Vector4, arr = n => Array.from({ length: n }, () => new V4());
function strip(nx, ny, count) { const g = new THREE.InstancedBufferGeometry(), p = [], id = []; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) p.push(x / nx, y / ny, 0); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x; id.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(id); g.instanceCount = count; return g; }
const mk = (g, m, o) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = o; x.visible = false; return x; };
const BAS = `void bas(vec3 n,out vec3 x,out vec3 y){ x=normalize(cross(abs(n.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.),n)); y=cross(n,x); }\n`;

// 环：种类 0 水汽 1 金
export function createRings(S, M = 8) {
  const a = arr(M), b = arr(M), c = arr(M), g = strip(144, 5, M * 2), m = glow({ blend: 'alpha', light: true, uniforms: { ...S, uA: f(a), uB: f(b), uC: f(c) }, vert: LIB + BAS + /* glsl */`
uniform vec4 uA[${M}],uB[${M}],uC[${M}]; out vec2 vQ; flat out vec4 vI; out vec3 vW; out float vZ,vN; flat out float vS;
void main(){ vN=1.; int i=gl_InstanceID/2; float sh=float(gl_InstanceID&1); vec4 A=uA[i],B=uB[i],C=uC[i]; vI=C; vS=sh; vQ=position.xy; vZ=1.; vW=vec3(0.); if(C.w<=0.){ gl_Position=vec4(9.,9.,9.,1.); return; } vec3 x,y; bas(B.xyz,x,y); float an=position.x*2.*PI; vec3 r=x*cos(an)+y*sin(an); float th=A.w*(.10+.07*C.y)+.02; float v=position.y*2.-1.;
  vec3 P=A.xyz+r*A.w+(sh<.5?r*(v-.55):B.xyz*v*.55-r*abs(v)*.35)*th; vW=P; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); vZ=gl_Position.w; vN=smoothstep(.12,.7,distance(P,uCam)/B.w)*mix(.22,1.,smoothstep(.45,1.,distance(A.xyz,uCam)/B.w)); /* 人在环里时，环就是糊在眼前的一条白带子 */ }`, frag: LIB + /* glsl */`
in vec2 vQ; flat in vec4 vI; in vec3 vW; in float vZ,vN; flat in float vS;
void main(){ float x=vI.y,v=vQ.y*2.-1.; float oc=occl(vZ,2.+vZ*.004)*vI.w*vN; if(oc<.004) discard; vec3 c; float a;
  float sc=vI.x<.5?1.:.8; float s=vI.z; float n=texture(tN3,vec3(cos(vQ.x*6.2832),sin(vQ.x*6.2832),v*.22+x*.5)*vec3(1.15,1.15,1.)+s).r, w=texture(tN3,vec3(cos(vQ.x*6.2832),sin(vQ.x*6.2832),v*.12-x*.8)*vec3(3.1,3.1,1.)+s).b;
  float pr=vS<.5?smoothstep(1.,.78,v)*exp((v-.78)*1.6):(1.-v*v); float er=mix(.62,1.25,x); a=sat(pr*1.35-(1.-(n*.6+w*.5))*er*1.35)*(1.-x*x)*.85; float ed=vS<.5?exp(-pow((v-.72)/.07,2.))*(1.-x)*(.4+n):0.;
  vec3 L=uKeyCol*(.10+.22*n)+ambient(vec3(0.,1.,0.)); if(vI.x<.5) c=vec3(.88,.94,1.)*L*a+vec3(.7,.85,1.)*ed*.5*exp(-x*4.); else { c=vec3(1.,.62,.22)*(a*1.1*(1.-x)+ed*2.6); a*=.25; }
  o=vec4(c*oc,a*oc); }` });
  const mesh = mk(g, m, 6), L = []; return { mesh, add(p, n, R0, dur, k, kind, t) { if (L.length >= M) L.shift(); L.push({ p: p.clone(), n: n.clone().normalize(), R0, dur, k, kind, t0: t, s: R() * 9 }); }, update(t) { for (let i = L.length - 1; i >= 0; i--) if (t - L[i].t0 > L[i].dur) L.splice(i, 1); for (let i = 0; i < M; i++) { const o = L[i], x = o ? (t - o.t0) / o.dur : -1; if (x < 0) { c[i].w = 0; continue; } const r = o.R0 * (1 - Math.pow(1 - x, 2.6)) + .01; a[i].set(o.p.x, o.p.y, o.p.z, r); b[i].set(o.n.x, o.n.y, o.n.z, o.R0); c[i].set(o.kind, x, o.s, o.k); } mesh.visible = L.length > 0; } };
}

// 冲天金光：柱里三层以不同速度上冲的光丝，外面裹着散开的光雾
export function createPillars(S, M = 3) {
  const a = arr(M), b = arr(M), c = arr(M), m = glow({ uniforms: { ...S, uA: f(a), uB: f(b), uC: f(c) }, vert: LIB + /* glsl */`
uniform vec4 uA[${M}],uB[${M}],uC[${M}]; out vec2 vQ; out vec3 vW; out float vZ; flat out vec4 vI; flat out vec3 vX,vD; out float vR;
void main(){ vec4 A=uA[gl_InstanceID],B=uB[gl_InstanceID],C=uC[gl_InstanceID]; vI=C; vQ=vec2(position.x*2.-1.,position.y); if(C.x<=0.){ gl_Position=vec4(9.,9.,9.,1.); return; } float h=pow(position.y,1.6)*B.w; vec3 P=A.xyz+B.xyz*h; vec3 X=normalize(cross(B.xyz,uCam-P)); vX=X; vD=B.xyz; float r=A.w*(1.7+5.2*pow(h/B.w,.55)+1.4*exp(-h/A.w*.4)); vR=r; P+=X*vQ.x*r; vW=P; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); vZ=gl_Position.w; vQ.y=h; }`, frag: LIB + /* glsl */`
in vec2 vQ; in vec3 vW; in float vZ; flat in vec4 vI; flat in vec3 vX,vD; in float vR; // vI 强度,前沿,种子,半径
void main(){ float x=vQ.x,h=vQ.y; float z=sqrt(max(1.-x*x,0.)); float oc=occl(vZ,vR*.7+1.); if(oc<.004||z<.02) discard; float r0=vI.w; float e=0.,g=0.; float sp=uT*(52.+r0*5.);
  for(int k=0;k<3;k++){ float d=(float(k)-1.)*.8*z; float an=atan(x,d+1e-3); float rr=sqrt(x*x+d*d); float tw=an*.32+h*.0045-uT*(.5+.2*float(k)); float yy=(h-sp*(1.+.5*float(k)))*.011*(7./(r0+2.)); vec3 q=vec3(cos(an+tw*2.)*rr*.55,yy,sin(an+tw*2.)*rr*.55+vI.z); float n=texture(tN3,q).b,m=texture(tN3,q*vec3(2.3,1.7,2.3)).r; float f=sat((1.-rr*rr)*1.2-(1.-n)*.95); e+=f*f*3.4+.05*(1.-rr)*m; }
  float wb=(texture(tN3,vec3(.2,(h-sp*1.3)*.006,vI.z)).g-.5)*.9; float cn=texture(tN3,vec3(x*.5,(h-sp*2.2)*.011,vI.z)).b; float core=exp(-(x+wb)*(x+wb)*mix(70.,16.,cn))*(.15+1.3*cn*cn); float fr=smoothstep(vI.y,vI.y*.75,h); float fd=exp(-h*.0042)*smoothstep(1.,.25,h/max(vI.y,1.)*.75); e*=.42; vec3 c=mix(vec3(1.7,.50,.07),vec3(3.6,2.15,.72),sat(e))*e*1.1+vec3(5.4,3.7,1.7)*core*exp(-h*.0055); fd*=smoothstep(0.,1.,h/(r0*1.5)+(1.-x*x)*.35-.35); o=vec4(min(c*fr*fd*vI.x*oc*smoothstep(0.,.15,z),vec3(40.)),0.); }` });
  const mesh = mk(strip(6, 48, M), m, 6), L = []; return { mesh, add(p, d, r, len, dur, t) { if (L.length >= M) L.shift(); L.push({ p, d, r, len, dur, t0: t, s: R() * 9 }); }, update(t) { for (let i = L.length - 1; i >= 0; i--) if (t - L[i].t0 > L[i].dur) L.splice(i, 1); for (let i = 0; i < M; i++) { const o = L[i], s = o ? t - o.t0 : -1; if (s < 0) { c[i].x = 0; continue; } const x = s / o.dur, k = Math.min(1, s * 12) * Math.pow(1 - x, 1.3) * (1 + 1.6 * Math.exp(-s * 5)); a[i].set(o.p.x, o.p.y, o.p.z, o.r * (.5 + .5 * (1 - x) + .5 * Math.exp(-s * 6))); b[i].set(o.d.x, o.d.y, o.d.z, o.len); c[i].set(k, o.len * (1 - Math.exp(-s * 2.6)) * 1.35 + 1, o.s, o.r); } mesh.visible = L.length > 0; } };
}

// 符文：贴着钉身的一层壳，篆字逐个亮起 → 全亮 → 裂缝从里透光 → 崩
export function createRunes(S, M = 2) {
  const a = arr(M), b = arr(M), c = arr(M), m = glow({ uniforms: { ...S, uA: f(a), uB: f(b), uC: f(c) }, vert: LIB + BAS + /* glsl */`
uniform vec4 uA[${M}],uB[${M}],uC[${M}]; out vec2 vQ; out vec3 vW,vN; out float vZ; flat out vec4 vI; flat out float vL;
void main(){ vec4 A=uA[gl_InstanceID],B=uB[gl_InstanceID],C=uC[gl_InstanceID]; vI=vec4(C.xyz,A.w); vL=B.w; vQ=position.xy; if(C.x<0.){ gl_Position=vec4(9.,9.,9.,1.); return; } vec3 x,y; bas(B.xyz,x,y); float an=position.x*2.*PI; vN=x*cos(an)+y*sin(an); vec3 P=A.xyz+B.xyz*position.y*B.w+vN*A.w*(1.035+.05*C.y*C.y); vW=P; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); vZ=gl_Position.w; }`, frag: LIB + /* glsl */`
in vec2 vQ; in vec3 vW,vN; in float vZ; flat in vec4 vI; flat in float vL; // vI: 亮起0..1, 裂0..1, 种子, 半径
float bar(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,d=b-a; return length(q-d*sat(dot(q,d)/dot(d,d))); }
float glyph(vec2 p,vec2 id){ p.x=abs(p.x); float d=9.; vec3 h=hash33(vec3(id,3.)),k=hash33(vec3(id,9.)); if(k.z>.66){ d=abs(max(p.x*1.05,abs(p.y+.02))-.33); d=min(d,bar(p,vec2(0.,.42),vec2(0.,-.36*h.x))); d=min(d,bar(p,vec2(0.,.12-.2*h.y),vec2(.2,.12-.2*h.y))); return min(d,bar(p,vec2(.0,-.2),vec2(.33*step(.5,h.z),-.2))); } if(k.z>.40){ d=bar(p,vec2(0.,.42),vec2(.30,.12)); d=min(d,bar(p,vec2(0.,.16),vec2(.18+.1*h.x,-.08))); d=min(d,bar(p,vec2(0.,.42),vec2(0.,-.40))); d=min(d,bar(p,vec2(.0,-.16),vec2(.30,-.40*h.y-.02))); return min(d,bar(p,vec2(.0,-.40),vec2(.26*step(.4,h.z),-.40))); } d=min(d,bar(p,vec2(0.,-.40),vec2(0.,.40-.3*step(.6,h.x)))); d=min(d,bar(p,vec2(0.,.34),vec2(.16+.16*h.y,.34-.06*k.x))); d=min(d,bar(p,vec2(0.,.05+.1*h.z),vec2(.30,.05+.1*h.z))); d=min(d,bar(p,vec2(0.,-.24),vec2(.12+.2*k.y,-.24))); float x=.17+.13*k.z; d=min(d,bar(p,vec2(x,.05+.1*h.z),vec2(x+.03,-.36))); d=min(d,abs(length(p-vec2(.0,.20))-.11*step(.45,k.x)-.0)+step(k.x,.45)); d=min(d,bar(p,vec2(x,-.36),vec2(x+.12,-.30))+step(h.y,.4)); return d; }
void main(){ float fc=dot(vN,normalize(uCam-vW)); if(fc<0.) discard; float oc=occl(vZ,.8); float cols=5.; float cs=2.*PI*vI.w/cols; vec2 g=vec2(vQ.x*cols,vQ.y*vL/cs*.92); vec2 id=floor(g),q=fract(g)-.5; float d=glyph(q*vec2(1.30,1.36),id+floor(vI.z*7.)); float rows=vL/cs*.92; float on=smoothstep(0.,.12,vI.x*1.25-(id.y/rows)*.75-hash2(id+vI.z)*.25); float fl=on*(1.+2.2*exp(-pow((vI.x*1.25-(id.y/rows)*.75-.12)*7.,2.)));
  float ln=smoothstep(.052,.022,d), hl=exp(-d*15.)*.32; float n=texture(tN3,vW*.33/vI.w*2.).b,n2=texture(tN3,vW*.9/vI.w*2.).b; float cr=smoothstep(.80-.42*vI.y,.92-.30*vI.y,n*.72+n2*.36)*vI.y; vec3 c=(vec3(3.4,1.35,.24)*ln+vec3(1.3,.36,.04)*hl)*fl*(1.+2.*vI.y)+vec3(9.,5.2,1.9)*cr*2.2+vec3(1.,.4,.08)*vI.y*vI.y*pow(1.-fc,2.)*3.; o=vec4(c*oc*smoothstep(.02,.25,fc),0.); }` });
  const mesh = mk(strip(48, 1, M), m, 4), L = []; return { mesh, add(p, d, r, len, dur, t) { if (L.length >= M) L.shift(); L.push({ p, d, r, len, dur, t0: t, s: R() * 9 }); }, update(t) { for (let i = L.length - 1; i >= 0; i--) if (t - L[i].t0 > L[i].dur) L.splice(i, 1); for (let i = 0; i < M; i++) { const o = L[i]; if (!o) { c[i].x = -1; continue; } const x = (t - o.t0) / o.dur; a[i].set(o.p.x, o.p.y, o.p.z, o.r); b[i].set(o.d.x, o.d.y, o.d.z, o.len); c[i].set(Math.min(1, x * 1.7), Math.max(0, (x - .5) * 2), o.s, 0); } mesh.visible = L.length > 0; } };
}

// 灼烧处的火星：顶点里在光锥内随机取方向，拿龙眼阴影图二分出真正照到的那一点，从那儿飞起来
export function createEmbers(S, G, N = 2600) {
  const H = 64, hd = new Float32Array(H * 8), tex = new THREE.DataTexture(hd, 2, H, THREE.RGBAFormat, THREE.FloatType), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = N;
  const m = glow({ blend: 'alpha', uniforms: { ...S, ...G, tH: f(tex), uTop: f(8) }, vert: LIGHT + LIB + SPV + BAS + /* glsl */`
uniform sampler2D tH; uniform vec4 uGp; uniform float uTop;
void main(){ gl_Position=vec4(9.,9.,9.,1.); float id=float(gl_InstanceID); vec3 h=hash33(vec3(id,1.,2.)),h2=hash33(vec3(id,5.,7.)); float T=1.6+h.x*2.6; float c=floor(uT/T+h.y),tb=(c-h.y)*T,a=uT-tb,x=a/T; int k=int(mod(floor(tb*12.),64.)); vec4 E=texelFetch(tH,ivec2(0,k),0),D=texelFetch(tH,ivec2(1,k),0); if(E.w<=.01||h2.x>E.w*1.2) return;
  vec3 r=hash33(vec3(id,c,11.)); vec3 X,Y; bas(D.xyz,X,Y); float an=r.x*6.2832,rd=D.w*mix(sqrt(r.y),1.,.35*step(.5,r.z)); vec3 d=normalize(D.xyz+(X*cos(an)+Y*sin(an))*rd); float lo=20.,hi=uGp.w*1.1; float pl=d.y<-.002?(uTop-E.y)/d.y:1e6; hi=min(hi,pl); vec3 P=E.xyz+d*hi; bool hit=pl<uGp.w*1.1;
  if(uEyeP.z>0.&&shTapE(P)<.5){ hit=true; for(int i=0;i<11;i++){ float md=(lo+hi)*.5; if(shTapE(E.xyz+d*md)>.5) lo=md; else hi=md; } P=E.xyz+d*lo; } if(!hit) return;
  float up=9.+22.*r.z; vec3 v=vec3(0.,up,0.)-d*(2.+7.*h2.y); vec3 wa=uWind*(3.+5.*h2.z); vec3 A=P+v*a+wa*a, B=A-(v+wa)*uDt; vec3 s=swirl(A*.028,h.z*3.+uT*.4)*min(a*4.,11.); A+=s; B+=swirl(B*.028,h.z*3.+(uT-uDt)*.4)*min((a-uDt)*4.,11.); spark(A,B,.16+.55*h2.y*h2.y,1.5,1.,id,1.6+2.2*h2.z,x,a); }`.replace('void main', 'float shTapE(vec3 P){ vec4 h=uEyeM*vec4(P,1.); vec3 q=h.xyz/h.w; if(any(greaterThan(abs(q.xy-.5),vec2(.499)))) return 1.; return shTap(3,q); }\nvoid main'), frag: LIB + SPF });
  const mesh = mk(g, m, 7); let last = -1; return { mesh, update(t, gz) { const k0 = Math.floor(t * 12); if (gz.on > .01) last = t; for (let k = Math.max(last < 0 ? k0 : 0, 0), n = 0; n < 1; n++) { const j = (k0 % H) * 8; hd[j] = gz.from.x; hd[j + 1] = gz.from.y; hd[j + 2] = gz.from.z; hd[j + 3] = gz.on * Math.min(1, gz.heat * 1.6); hd[j + 4] = gz.dir.x; hd[j + 5] = gz.dir.y; hd[j + 6] = gz.dir.z; hd[j + 7] = Math.tan(gz.ang * .92); } mesh.visible = last > 0 && t - last < 4.5; if (mesh.visible) tex.needsUpdate = true; } };
}

// 影中萤：两股沿逆向螺旋升起的光点。飞入时外圈仍留在原处，内圈认人。
export function createHaven(S) {
  const center=f(new THREE.Vector3()), hero=f(new THREE.Vector3()), density=f(0), inside=f(0), g=strip(1,1,112);
  const mesh=mk(g, glow({ blend:'alpha', uniforms:{ ...S, uCenter:center, uHero:hero, uK:density, uIn:inside }, vert:LIB+/* glsl */`
uniform vec3 uCenter,uHero; uniform float uK,uIn; out vec2 vQ; flat out vec3 vI;
void main(){ float i=float(gl_InstanceID), s=mod(i,2.)*2.-1.; vec3 h=hash33(vec3(i,31.,12.)), g=hash33(vec3(i,3.,11.)); float t=uT*(.72+.48*h.z), a=fract(h.x+uT*.092); float follow=uIn*step(.34,g.y);
  float z=distance(uCenter,uCam), far=smoothstep(30.,280.,z); float y=(a-.45)*34., an=s*(a*6.8+t*.86+g.x*.92)+.36*sin(t*2.+20.*h.x); float r=(6.+10.*h.y+4.*cos(a*7.))*(1.+.4*far);
  vec3 p=uCenter+vec3(cos(an)*r,y+sin(2.*t+i)*2.,sin(an)*r); float rn=1.9+3.8*g.z; p=mix(p,uHero+vec3(cos(an)*rn,.8+(h.y-.5)*4.+sin(t+i),sin(an)*rn),follow);
  vec3 V=uCam-p; float d=length(V); V/=max(.001,d); vec3 X=normalize(cross(vec3(0,1,0),V)+1e-6), Y=cross(V,X); float fl=.58+.42*sin(i*5.+t*4.); float size=mix(.36+far*4.6,.094,follow)*(.45+g.x)*(.72+fl*.45);
  float lit=uK*smoothstep(1.,4.,d)*smoothstep(800.,460.,d)*mix(sin(a*PI),.64,follow); vI=vec3(lit,fl,far); vQ=position.xy*2.-1.; gl_Position=projectionMatrix*viewMatrix*vec4(p+size*(X*vQ.x+Y*vQ.y),1.); }`, frag:LIB+/* glsl */`
in vec2 vQ; flat in vec3 vI; void main(){ float d=dot(vQ,vQ); if(d>1.) discard; float vz=1./gl_FragCoord.w; float k=vI.x*occl(vz,.5); if(vz<18.) k*=mix(.1,1.,smoothstep(.02,.16,length((gl_FragCoord.xy-.5*uRes)/uRes.y))); float pt=exp(-d*76.), veil=exp(-d*5.); vec3 c=mix(vec3(.30,.95,.80),vec3(.52,.84,1.),vI.y); /* 剑光那种冷白里带一点青，和界面上「避」一个意思 */ o=vec4(c*(pt*5.8+veil*.43)+vec3(.7,1.,1.)*pt*pt,min(1.,veil*1.8))*min(1.,k*(.48+vI.y*1.2)); }` }), 24);
  let target=0;
  return { mesh, haven(p,k) { if (k>0) center.value.copy(p); target=k; }, update(dt,p) { density.value+=(target-density.value)*(1-Math.exp(-dt*10)); target=0; mesh.visible=density.value>.005; if (!mesh.visible) return; if (p) hero.value.copy(p); inside.value=p?1-Math.min(1,Math.max(0,(p.distanceTo(center.value)-5)/22)):0; } };
}

// 挡：剑刃从撞点展开，薄薄一瓣。闪：切口两侧的红影相背飘散。
export function createCuts(S, M=10) {
  const a=arr(M), b=arr(M), L=[], K=5, g=strip(34,1,0);
  const mesh=mk(g,glow({ blend:'alpha', uniforms:{ ...S,uA:f(a),uB:f(b) }, vert:LIB+/* glsl */`
uniform vec4 uA[${M}],uB[${M}]; out vec2 vQ; flat out vec3 vI;
void main(){ int i=gl_InstanceID/${K}, j=gl_InstanceID%${K}; vec4 A=uA[i],B=uB[i]; vec3 V=normalize(uCam-A.xyz), D=B.xyz; float t=A.w,k=float(j),s=mod(k,2.)*2.-1.,u=position.x,q=2.*position.y-1.,f=1.-pow(1.-t,4.); bool slip=B.w>.5;
  vec3 X=normalize(cross(abs(V.y)>.97?vec3(1,0,0):vec3(0,1,0),V)),Y=cross(V,X); float ang=slip?.56:atan(dot(D,Y)+.014,dot(D,X)+.008); vec3 R=X*cos(ang)+Y*sin(ang), T=cross(V,R); vec3 p=A.xyz;
  if(slip){ float x=u*2.-1.; p+=R*(x*(1.+f*2.2))+T*(q*(j==0?.09:.34)*(1.-x*x)+(j==0?0.:s*(.12+f*(.35+.18*k)-.55*x*x)))+D*t*1.6; }
  else { float w=(.21+.42*sin(PI*u))*(1.-.12*k); p+=R*(u*(.54+3.2*f)-k*.1)+T*(s*(.45+.32*k)*sin(PI*u)*f+q*w*sin(PI*u))+D*(u*u*1.8*f); }
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); vQ=vec2(u,q); vI=vec3(t,k,B.w); }`, frag:LIB+/* glsl */`
in vec2 vQ; flat in vec3 vI; void main(){ float u=vQ.x,y=vQ.y,t=vI.x,j=vI.y; vec4 n=texture(tN3,vec3(u*.7-t*.66,y*.12,j*.13)); float d=abs(y+.24*(n.g-.5)), fr=smoothstep(1.,.0,d), w=smoothstep(0.,.16,u)*smoothstep(1.,.72,u); float fade=(1.-t)*(1.-t)*w*occl(1./gl_FragCoord.w,.32); float e=exp(-d*18.)+.44*fr*fr*n.b;
  if(vI.z>.5){ vec3 c=j==0.?vec3(2.,4.,5.)*e*max(0.,1.-t*4.):vec3(5.6,.078,.035)*e+vec3(1.4,.63,.48)*exp(-d*31.); o=vec4(c,fr*.93)*fade; }
  else o=vec4(vec3(.035,1.8,2.8)*(e+fr*fr*.22)+vec3(.9,1.,1.)*exp(-d*36.)*3.,fr*.15)*fade; }` }),26);
  return { mesh, add(p,dir,slip,t) { if (L.length===M) L.shift(); L.push({ p:p.clone(), d:dir.clone(), slip, t, life:slip?.44:.34 }); }, update(t) { for (let i=L.length-1;i>=0;i--) if(t-L[i].t>=L[i].life) L.splice(i,1); for (let i=0;i<L.length;i++){ const o=L[i]; a[i].set(o.p.x,o.p.y,o.p.z,(t-o.t)/o.life); b[i].set(o.d.x,o.d.y,o.d.z,+o.slip); } g.instanceCount=L.length*K; mesh.visible=!!L.length; } };
}
