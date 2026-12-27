// 剑群：一万把飞剑。GPU 模拟（四张浮点贴图，双缓冲），CPU 只算一条主干和几个阵形参数。
// 剑的本地坐标：+Z 剑尖，X 剑宽，Y 剑面法线，原点在剑格前 0.35 米。
import * as THREE from 'three'; import { create as greatSword, fill } from './greatsword.js';
const W = 128, H = 80, CAP = W * H, HI = 640, f = v => ({ value: v }), V3 = THREE.Vector3, V4 = THREE.Vector4, Q4 = THREE.Quaternion;
const MODE = { river: 1, stream: 2, recall: 3, wheel: 4, gather: 5, giant: 6, rain: 7, idle: 8 };
const K0 = 128, KN = 192, KF = 64, PN = 32;
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, fr = x => x - Math.floor(x), lerp = (a, b, k) => a + (b - a) * k;

// ———————————————— 剑的模型：四种古剑，同一套拓扑，各占贴图三行 ————————————————
const STYLES = [
  { L: 1.12, w: .042, t: .0125, prof: v => 1 - .24 * v, g: [[0, .040], [.030, .042], [.060, .052], [.088, .072], [.104, .060], [.098, .026], [.070, .000], [.034, -.020], [0, -.024]], gy: .030, grip: .25, gr: .0165, pom: [[0, .020], [.012, .040], [.030, .046], [.046, .036], [.054, .0]], tas: .24 }, // 汉
  { L: 1.06, w: .048, t: .0130, prof: v => 1 - .34 * v, g: [[0, .058], [.032, .046], [.062, .066], [.104, .078], [.136, .044], [.112, .004], [.082, -.016], [.040, -.034], [0, -.046]], gy: .034, grip: .24, gr: .0180, pom: [[0, .022], [.016, .046], [.038, .052], [.060, .032], [.078, .0]], tas: .30 }, // 宋·云头
  { L: .92, w: .060, t: .0170, prof: v => (v < .3 ? 1 - .17 * ss(0, .3, v) : .83 + .16 * ss(.3, .62, v)) * (1 - .3 * ss(.66, .9, v)), g: [[0, .034], [.030, .030], [.056, .024], [.082, .016], [.092, .004], [.084, -.012], [.056, -.020], [.030, -.026], [0, -.030]], gy: .038, grip: .21, gr: .0200, pom: [[0, .024], [.018, .036], [.030, .056], [.040, .056], [.046, .0]], tas: .12 }, // 青铜
  { L: 1.18, w: .046, t: .0125, prof: v => 1.06 - .46 * v, g: [[0, .050], [.036, .052], [.078, .084], [.128, .128], [.150, .120], [.128, .062], [.088, .012], [.042, -.026], [0, -.036]], gy: .030, grip: .27, gr: .0165, pom: [[0, .018], [.018, .034], [.042, .046], [.068, .034], [.092, .0]], tas: .34 }, // 明·翼格
];
const tip = v => v > .86 ? Math.pow(Math.max(0, (1 - v) / .14), .72) : 1;
function swordModel(hi) {
  const all = STYLES.map(S => {
    const o = [], push = (p, n, part, u, v) => o.push([...p, part, ...n, 0, u, v, 0, 0]);
    // 按参考点自动定朝外；nn 给了就用平滑法线
    const tri = (a, b, c, ref, part, uv, nn) => { const e = b.map((x, i) => x - a[i]), g = c.map((x, i) => x - a[i]); let n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; const l = Math.hypot(...n) || 1; n = n.map(x => x / l);
      const m = [0, 1, 2].map(i => (a[i] + b[i] + c[i]) / 3 - ref[i]), flip = n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0; if (flip) n = n.map(x => -x); const P = [a, b, c], I = flip ? [0, 2, 1] : [0, 1, 2]; for (const i of I) push(P[i], nn ? nn[i] : n, part, ...uv[i]); };
    const quad = (a, b, c, d, ref, part, uv, nn) => { tri(a, b, c, ref, part, [uv[0], uv[1], uv[2]], nn && [nn[0], nn[1], nn[2]]); tri(a, c, d, ref, part, [uv[0], uv[2], uv[3]], nn && [nn[0], nn[2], nn[3]]); };
    // 剑身：菱形截面，近处的有血槽和刃面
    const sec = hi ? [0, .12, .26, .4, .54, .68, .8, .87, .92, .965, 1] : [0, .5, .87, 1], cr = hi ? [[0, .62], [.17, 1], [.66, .6], [1, 0]] : [[0, 1], [1, 0]], at = (v, c, sx, sy) => { const k = S.prof(v) * tip(v); return [sx * c[0] * S.w * k, sy * c[1] * S.t * (1 - .35 * v) * tip(v), v * S.L]; };
    for (let i = 0; i < sec.length - 1; i++) for (const sx of [1, -1]) for (const sy of [1, -1]) for (let j = 0; j < cr.length - 1; j++) { const v = sec[i], w = sec[i + 1], c = cr[j], d = cr[j + 1], ref = [0, 0, (v + w) / 2 * S.L], U = [[sx * c[0], v], [sx * d[0], v], [sx * d[0], w], [sx * c[0], w]]; if (i < sec.length - 2) quad(at(v, c, sx, sy), at(v, d, sx, sy), at(w, d, sx, sy), at(w, c, sx, sy), ref, 0, U); else tri(at(v, c, sx, sy), at(v, d, sx, sy), [0, 0, S.L], ref, 0, U); }
    // 剑格：轮廓挤出，带倒角
    const half = hi ? S.g : [0, 2, 3, 4, 6, 8].map(i => S.g[i]), ol = [...half, ...half.slice(1, -1).reverse().map(p => [-p[0], p[1]])], M = ol.length, cz = .006, ring = (k, y) => ol.map(p => [p[0] * k, y, cz + (p[1] - cz) * k]);
    for (const sy of [1, -1]) { const top = [0, sy * S.gy, cz], r1 = ring(.62, sy * S.gy * .86), r2 = ring(1, sy * S.gy * .42), r0 = ring(1, 0); for (let i = 0; i < M; i++) { const j = (i + 1) % M, a = i / M, u = [[.62, a], [.62, a], [1, a], [1, a]], ref = [0, 0, cz]; if (hi) { tri(top, r1[i], r1[j], ref, 1, [[0, a], u[0], u[1]]); quad(r1[i], r1[j], r2[j], r2[i], ref, 1, u); quad(r2[i], r2[j], r0[j], r0[i], ref, 1, u); } else tri(top, r0[i], r0[j], [0, -sy * .01, cz], 1, [[0, a], [1, a], [1, a]]); } }
    // 剑柄、剑首：旋转体（稍扁）
    const lathe = (pts, n, part, flat) => { for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const P = (e, k) => { const a = k / n * 6.28318; return [Math.cos(a) * e[1], Math.sin(a) * e[1] * flat, e[0]]; }, N = (e, k) => { const a = k / n * 6.28318, q = pts[Math.min(i + 1, pts.length - 1)], d = [q[0] - pts[i][0], q[1] - pts[i][1]], l = Math.hypot(...d) || 1; const s = -d[0] / l, m = d[1] / l; return [Math.cos(a) * Math.abs(s), Math.sin(a) * Math.abs(s), d[0] < 0 ? m : -m]; };
      const a = pts[i], b = pts[i + 1], ref = [0, 0, (a[0] + b[0]) / 2]; quad(P(a, k), P(a, k + 1), P(b, k + 1), P(b, k), ref, part, [[k / n, a[2]], [(k + 1) / n, a[2]], [(k + 1) / n, b[2]], [k / n, b[2]]], [N(a, k), N(a, k + 1), N(b, k + 1), N(b, k)]); } };
    const g0 = -.018, g1 = -S.grip, gp = hi ? [0, .1, .3, .36, .64, .7, .9, 1] : [0, 1], bul = v => hi ? (v > .29 && v < .37 || v > .63 && v < .71 ? 1.22 : 1) * (1 + .1 * Math.sin(v * 3.1416)) : 1.05;
    lathe(gp.map(v => [lerp(g0, g1, v), S.gr * bul(v), v]), hi ? 10 : 4, 2, .82);
    const pp = hi ? S.pom : [S.pom[0], S.pom[2], S.pom[4]]; lathe(pp.map((p, i) => [g1 - p[0], p[1], i / (pp.length - 1)]), hi ? 12 : 4, 3, .62);
    // 穗：两片交叉，正反面
    const z0 = g1 - S.pom[4][0] + .004, n = hi ? 5 : 2; for (const ax of hi ? [0, 1] : [0]) for (let i = 0; i < n; i++) { const e = k => { const v = k / n, w = v < .22 ? .007 : lerp(.012, .026, v), z = z0 - v * S.tas; return ax ? [[0, -w, z], [0, w, z]] : [[-w, 0, z], [w, 0, z]]; }, [a, b] = e(i), [d, c] = e(i + 1), uv = [[-1, i / n], [1, i / n], [1, (i + 1) / n], [-1, (i + 1) / n]]; for (const s of [9, -9]) quad(a, b, c, d, ax ? [s, 0, a[2]] : [0, s, a[2]], 4, uv); }
    return o;
  });
  // 四种一起去重，得到共用索引
  const map = new Map(), idx = [], vs = []; for (let i = 0; i < all[0].length; i++) { const k = all.map(o => o[i].map(x => x.toFixed(4)).join()).join('|'); let j = map.get(k); if (j === undefined) { map.set(k, j = vs.length); vs.push(i); } idx.push(j); }
  const n = vs.length, d = new Float32Array(n * 12 * 4); all.forEach((o, s) => vs.forEach((i, x) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[((s * 3 + r) * n + x) * 4 + c] = o[i][r * 4 + c]; }));
  const t = new THREE.DataTexture(d, n, 12, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return { tex: t, idx, n, tris: idx.length / 3 };
}
const inst = (idx, n, attr) => { const g = new THREE.InstancedBufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); for (const k in attr || {}) g.setAttribute(k, attr[k]); g.instanceCount = 0; return g; };

// ———————————————— 公共 GLSL ————————————————
const QUAT = /* glsl */`
vec3 qr(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec4 qb(vec3 x,vec3 y,vec3 z){ float t=x.x+y.y+z.z; vec4 q; if(t>0.){ float s=sqrt(t+1.)*2.; q=vec4((y.z-z.y)/s,(z.x-x.z)/s,(x.y-y.x)/s,.25*s); } else if(x.x>y.y&&x.x>z.z){ float s=sqrt(1.+x.x-y.y-z.z)*2.; q=vec4(.25*s,(y.x+x.y)/s,(z.x+x.z)/s,(y.z-z.y)/s); } else if(y.y>z.z){ float s=sqrt(1.+y.y-x.x-z.z)*2.; q=vec4((y.x+x.y)/s,.25*s,(z.y+y.z)/s,(z.x-x.z)/s); } else { float s=sqrt(1.+z.z-x.x-y.y)*2.; q=vec4((z.x+x.z)/s,(z.y+y.z)/s,.25*s,(x.y-y.x)/s); } return normalize(q); }
vec4 look(vec3 fw,vec3 up){ vec3 x=cross(up,fw); float l=length(x); x=l>1e-3?x/l:normalize(cross(vec3(.31,.2,.93),fw)); return qb(x,cross(fw,x),fw); }
`;
// 剑轮两圈的平面：外圈远边抬起、近边压低，准星正好落在圈里
const RING = /* glsl */`void ringF(bool in_,vec3 A,out vec3 e1,out vec3 e2){ vec3 X=cross(vec3(0,1,0),A); float l=length(X); X=l>.05?X/l:vec3(1,0,0); vec3 U=cross(A,X); if(in_){ e1=X*.866+U*.5; e2=A*.72+(U*.866-X*.5)*.694; } else { e1=X; e2=A*.905+U*.425; } }`;
const SIM = QUAT + /* glsl */`
uniform sampler2D tA,tB,tC,tD,uPa,uPb,uGt; uniform float uNp,uSh,uN,uMode,uT0,uPlace;
uniform vec4 uWq; uniform vec3 uWo,uWn; uniform float uWk,uHm,uBare; uniform vec3 uHe[2],uDi[2],uTg[2],uGp[2],uCm[2],uIdle; uniform vec4 uGq[2]; uniform float uGl[2]; uniform vec4 uPs[2]; // 段距后,段距前,前锋距离,河长
uniform vec4 uRv,uSt,uFl,uWr; uniform vec2 uWs; uniform float uI0,uHv,uBn,uOp[2],uRd[48]; uniform vec3 uCv[2],uBd,uEyePos; uniform vec4 uGa; // 河: 盘旋半宽 盘旋半厚 前伸 巡航半宽；流: 半径 流速 花半径 花时长；队: 相位 流速 主角处序 -；轮: 外圈数 +内圈 +花瓣 起始号；阵: 间距 半径 高 -
layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; layout(location=2) out vec4 oC; layout(location=3) out vec4 oD;
float id; vec3 h,g,R;
vec4 pt(int k,int x,int r){ x=clamp(x,0,${KN - 1}); return k==0?texelFetch(uPa,ivec2(x,r),0):texelFetch(uPb,ivec2(x,r),0); }
vec3 spl(int k,int r,float x,out vec3 d){ float i=floor(x),t=x-i; int j=int(i); vec3 a=pt(k,j-1,r).xyz,b=pt(k,j,r).xyz,c=pt(k,j+1,r).xyz,e=pt(k,j+2,r).xyz; float t2=t*t,t3=t2*t; d=(-(1.-t)*(1.-t)*a+(3.*t2-4.*t)*b+(-3.*t2+2.*t+1.)*c+t2*e)*.5; return ((1.-3.*t+3.*t2-t3)*a+(4.-6.*t2+3.*t3)*b+(1.+3.*t+3.*t2-3.*t3)*c+t3*e)/6.; }
void path(int k,float s,out vec3 p,out vec3 t,out vec3 x,out vec3 u){ float q=${K0}.+(s<0.?s/uPs[k].x:s/uPs[k].y); vec3 d; p=spl(k,0,q,d); t=normalize(d+vec3(0,0,1e-5)); u=pt(k,int(q+.5),1).xyz; x=normalize(cross(u,t)+vec3(1e-5,0,0)); u=cross(t,x); }
struct Tg{ vec3 p,f,u; float lk,sc; };
// 按编号沿河排队，整队一直往前流：前头隐去，尾巴接上
float qOf(){ return fract((id+.5)/max(uN,1.)-uFl.x); }
float slot(){ return uRv.z-qOf()*(uPs[0].w+uRv.z); }
float rel(){ return mod(id-uWr.w,max(uN,1.)); }
vec3 jit(float tt){ return sin(tt*(vec3(.7,.9,.6)+h*1.1)+g*40.)*(.18+.4*h.z*h.z); }
// 让出主角身体和镜头到主角之间的视线
vec3 clearView(int k,vec3 p,float r){ vec3 a=uCm[k],b=uHe[k],ab=b-a; float t=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-3),0.,1.); vec3 d=p-(a+ab*t); d.y-=.02; float l=length(d); float w=r*(.6+.5*h.x); return p+d/max(l,1e-3)*max(w-l,0.)*(l<w?1.:0.); }
// 准星周围空出一个锥：等面积往外推，中间空、边上不挤
vec3 hollow(int k,vec3 p,float a){ vec3 d=p-uCm[k]; float t=dot(d,uCv[k]); if(t<=0.) return p; vec3 q=d-uCv[k]*t; float r=a*min(t,130.)*smoothstep(320.,150.,t); return p+q*(sqrt(1.+r*r/max(dot(q,q),.02))-1.); }
${RING}
// 剑河两股：大股从主角右下流过、往前引路，小股护在左边；到身后拧成一根
Tg river(int k,float s,float tt){ Tg T; T.lk=0.; T.sc=1.; vec3 p,t,x,u; path(k,s,p,t,x,u); float a=R.y*2.-1.;
  vec3 c=p, cn=u, hv=t; { float e=max(s,0.),b=max(-s-9.,0.),nr=exp(-b*b/500.),Wd=uRv.w,sg=R.x<.3&&s<44.?-1.:1.,ps=s*.045+sg*1.5708; vec2 o=mix(vec2(cos(ps),sin(ps))*(.8+Wd*.55),sg>0.?vec2(2.5+Wd*.95+e*.10+7.*sin(e*.038),-2.-e*.15):vec2(-2.7-Wd*.45-e*.22,-1.8-e*.12),nr); float hw=Wd*(sg<0.?.45:1.)*(1.+e*.005), be=mix(ps,sg*.36,nr)+.22*sin(s*.045-tt*.6); vec3 r=-x, ax=r*cos(be)+u*sin(be), nn=u*cos(be)-r*sin(be);
    c+=r*o.x+u*o.y+ax*a*hw+nn*((floor(R.z*3.)-1.)*.8+.5*sin(s*.085-tt*2.3+a*1.6))+t*2.6*sin(tt*(.4+.6*h.y)+h.z*40.)+jit(tt)*.35;
    float ro=3.1416*smoothstep(0.,.24,fract(s*.011-tt*.5+a*.06+h.x*.07)); cn=nn*cos(ro)+ax*sin(ro); // 一浪一浪地翻身，像鱼群闪鳞
    T.sc=(1.12+e*.010)*(R.x<.3?smoothstep(0.,9.,abs(s-44.)):1.)*smoothstep(0.,9.,uRv.z*(.35+.65*sqrt(h.z))+2.-s); } // 每把剑各有各的尽头，河的前端越来越稀，不是一刀切
  // 停下来：开成一朵剑莲。每把剑有自己的座，内圈直立、外圈渐平，剑面朝里，相邻两圈反着慢慢转
  if(uHv>.003){ const float r0=4.4,dr=1.55,kk=3.2; float i=floor((sqrt(r0*r0+id/kk)-r0)/dr), ra=r0+i*dr, N=kk*(ra*ra-r0*r0), cnt=kk*((ra+dr)*(ra+dr)-ra*ra), an=6.2832*(id-N+.5)/cnt+(mod(i,2.)<.5?1.:-1.)*tt*1.1/(3.+ra*.5)+i*.7, wv=sin(ra*.24-tt*1.5);
    vec3 e=vec3(cos(an),0.,sin(an)), Y=vec3(0.,1.,0.); float ph=mix(1.16,.30,smoothstep(0.,10.,i))+.10*wv; vec3 H=uHe[k]+e*(ra+dr*.5)+Y*(-2.5-i*.035+.42*wv*smoothstep(0.,6.,i))+(g-.5)*.10; hv=normalize(e*cos(ph)+Y*sin(ph)); c=mix(c,H,uHv); float rl=(g.x-.5)*1.5+.34*sin(tt*.9+ra*.55-an*2.); vec3 fn=Y*cos(ph)-e*sin(ph); cn=normalize(mix(cn,fn*cos(rl)+cross(hv,fn)*sin(rl),uHv)); /* 每把剑拧开一点，月光一把一把地亮过去 */ float ri=fract(an/6.2832)*48., rd=mix(uRd[int(ri)%48],uRd[(int(ri)+1)%48],fract(ri)); T.sc=mix(T.sc,mix(1.55,1.15,smoothstep(0.,8.,i))*step(id+h.x*uN*.22,uN)*smoothstep(.4,2.6,rd-ra-dr*.5),uHv); } // 伸进山里的那几把不摆 // 最外面几圈稀稀落落地收，不留一条硬边
  float q=qOf(); T.sc*=mix(smoothstep(0.,.045,q)*smoothstep(1.,.985,q),1.,uHv); T.p=hollow(k,clearView(k,c,1.7),.13*(1.-.7*uHv)); T.f=normalize(mix(t,hv,uHv)+1e-4); T.u=cn; return T; }
Tg target(int k,float m,float s,float a){
  float tt=uTime-float(k)*uDt; Tg T; T.lk=0.; T.sc=1.; T.u=vec3(0,1,0); vec3 p,t,x,u;
  if(m<1.5||(m>2.5&&m<3.5)) return river(k,s,tt);
  if(m<2.5){ float fd=uPs[k].z;
    if(a<=0.){ path(k,s,p,t,x,u); float L=h.z<.36?1.:-1., sp=max(s-2.,0.), an=(L>0.?-.45:PI+.45)+max(sp-30.,0.)*.035, rs=(2.3+uSt.x*.6)*exp(-sp/36.)*(1.+.25*h.x), th=6.2832*R.z+tt*2.2+s*.05, rr=sqrt(mix(.35,1.,R.y))*uSt.x*mix(.55,1.,smoothstep(0.,70.,sp))*(1.+.3*sin(s*.11-tt*9.))*(1.+.7*sat(s/fd)*sat(s/fd)); // 左右两股绕着准星拧成空心的一束
      p+=x*(cos(an)*rs+cos(th)*rr)+u*(sin(an)*rs+sin(th)*rr-1.5*exp(-sp/14.)+min(s,0.)*.03)+jit(tt)*.4; T.p=clearView(k,p,1.8); T.f=t; T.u=normalize(x*cos(th)+u*sin(th)); T.sc=1.3+.9*sat(s/140.); return T; }
    // 花：在准星处绕成一圈涡环，花心出、花瓣回，后面的剑追着前锋的旧路，准星一甩就拖成绸带
    vec3 d; vec3 C=spl(k,2,min(a*uSt.w,1.)*.0+R.z*h.y*42.+1.,d), A=uDi[k],X=normalize(cross(vec3(0,1,0),A)+vec3(1e-4,0,0)),Y=cross(A,X); float ps=a*6.2832*1.18+.12, th=6.2832*R.y+tt*.9; th+=.62*sin(th*5.-tt*2.)/5.; float pet=1.+.3*cos(th*5.-tt*2.), R0=uSt.z, sh=.45+.6*R.x; vec3 rd=X*cos(th)+Y*sin(th);
    float rr=R0*(1.06-cos(ps)*.96*sh)*mix(1.,pet,.5-.5*cos(ps)); T.p=C+rd*rr+A*sin(ps)*R0*.95*sh; T.f=normalize(rd*sin(ps)*pet+A*cos(ps)+cross(A,rd)*.35); T.u=cross(T.f,cross(A,rd)); if(uHm>0.) T.sc=mix(1.,h.y<.62?0.:.85,uHm); /* 咬住钉子时花心空着，别把它埋了 */ return T; }
  if(m<4.5){ T.lk=1.; float r=rel(); vec3 L=normalize(uEyePos-uHe[k]);
    if(r<uWr.y){ // 两圈剑，像浑天仪的环：外圈斜躺着绕身，内圈反向立着
      bool in_=r>=uWr.x; float n=in_?uWr.y-uWr.x:uWr.x, th=(in_?r-uWr.x:r)/n*6.2832+tt*(in_?-1.15:.85); vec3 e1,e2; ringF(in_,uDi[k],e1,e2); vec3 ax=cross(e1,e2),rd=e1*cos(th)+e2*sin(th),tn=(e2*cos(th)-e1*sin(th))*(in_?-1.:1.); float bk=in_?0.:smoothstep(.1,.8,uBn);
      T.p=uHe[k]+rd*(in_?uWs.y:uWs.x)+ax*.14*sin(th*3.+tt*2.); T.f=normalize(tn+rd*.16); T.u=normalize(ax+rd*.3); T.sc=uWs.x*.27*(in_?.82:1.);
      if(bk>0.){ // 顶着目光：外圈立起来迎向眼睛，剑尖朝外撑成一面盾，被光压得往后弯、直打颤
        vec3 gx=normalize(cross(vec3(.02,1.,.01),L)),gy=cross(L,gx),r2=gx*cos(th)+gy*sin(th); float pr=.5+.5*sin(tt*5.+th*2.); T.p=mix(T.p,uHe[k]+r2*(uWs.x*.86)+L*(2.6-.9*pr)+vec3(sin(tt*71.+id*3.),sin(tt*63.+id*5.),sin(tt*83.+id))*.06,bk); T.f=normalize(mix(T.f,r2-L*(.45+.35*pr),bk)); T.u=normalize(mix(T.u,L+r2*.5,bk)); T.sc*=1.+.15*bk; } return T; }
    // 花瓣：朝着来袭那边开一朵空心莲花，每瓣是一把展开的剑扇，剑尖抵出尖拱
    float o=uOp[k],j=r-uWr.y,i=mod(j,7.),pi=floor(j/7.),f=i/3.-1.,c=pi/6.*6.2832+tt*.35,sc=2.05-.6*abs(f); vec3 G=uBd,gx=normalize(cross(vec3(.02,1.,.01),G)),gy=cross(G,gx),pc=gx*cos(c)+gy*sin(c),tg=gy*cos(c)-gx*sin(c),dd=normalize(pc+tg*f*.54*mix(.15,1.,o)); float ln=4.4*(1.-.38*pow(abs(f),1.4))*mix(.45,1.,o); vec3 tp=pc*2.6+dd*ln; float r2=dot(tp,tp);
    T.p=uHe[k]+tp-dd*.76*sc+G*(uWs.x*.86-r2*.035); T.f=normalize(dd-G*.07*sqrt(r2)); T.u=normalize(G+tg*f*.5); T.sc=sc*smoothstep(.02,.4,o); return T; }
  if(m<5.5){ float r=uGa.x*sqrt(id+7.), th=id*2.399963, e=r/uGa.y; T.p=uHe[k]+vec3(cos(th)*r,uGa.z+16.*(1.-e*e)+(h.x-.5)*3.+sin(tt*1.3-r*.09)*1.1,sin(th)*r); T.f=vec3(0,-1,0); float w=tt*.35+th; T.u=vec3(cos(w),0,sin(w)); T.lk=1.; T.sc=2.1; return T; }
  if(m<6.5){ ivec2 c=ivec2(int(id)%${W},int(id)/${W}); vec4 a0=texelFetch(uGt,c,0),a1=texelFetch(uGt,c+ivec2(0,${H}),0),a2=texelFetch(uGt,c+ivec2(0,${H * 2}),0); if(a2.w<0.){ float w=tt*(.2+.2*h.x), c=cos(w), n=sin(w); mat2 r=mat2(c,n,-n,c); a0.xy=r*a0.xy; a1.xy=r*a1.xy; a2.xy=r*a2.xy; } /* 绕着剑身游的 */ T.p=uGp[k]+qr(uGq[k],a0.xyz*uGl[k]); T.f=qr(uGq[k],a1.xyz); T.u=qr(uGq[k],a2.xyz); T.lk=1.; T.sc=a1.w*uGl[k]/200.; return T; }
  // 结尾：几把悬在身边，其余远远插在云上
  if(id<9.){ float th=id/9.*6.2832+tt*.16; vec3 b=uHe[k]+vec3(cos(th)*(2.6+.5*h.x),.35+sin(tt*.8+id*2.1)*.16+h.y*.5,sin(th)*(2.6+.5*h.x)); T.p=b-vec3(0,50.*uBare*uBare,0); T.sc*=1.-uBare; T.f=vec3(0,-1,0); T.u=vec3(cos(th),0,sin(th)); T.lk=1.; return T; }
  float r=38.+1100.*pow((id-8.)/uN,.8), th=id*2.399963; vec2 q=uIdle.xz+vec2(cos(th),sin(th))*r+(h.xy-.5)*vec2(14.)*(1.+r*.006); T.sc=2.6+r*.011; T.p=vec3(q.x,uIdle.y+(vnoise(vec3(q*.012,3.))-.5)*34.+h.z*3.+sin(tt*.35+q.x*.02+q.y*.013)*1.2,q.y); T.f=normalize(vec3((g.x-.5)*.34,-1.,(g.y-.5)*.34)); T.u=normalize(vec3(g.z-.5,0.,h.x-.5)+1e-3); T.lk=1.; return T; }
float along(){ return texelFetch(uGt,ivec2(int(id)%${W},int(id)/${W}),0).w; }
float delay(float m){ return m<1.5?.12*h.x: m<2.5?.03*h.x+1.25*sat((qOf()-uFl.z)/(1.-uFl.z)): m<3.5?.12*h.x: m<4.5?.12*h.x: m<5.5?.1*h.x+.85*sqrt(id/uN): m<6.5?along()*1.05+.12*h.x: m<7.5?0.: .9*h.x; }
void main(){ ivec2 ij=ivec2(gl_FragCoord.xy); id=float(ij.x+ij.y*${W}); h=hash33(vec3(id,id*.37+3.,7.)); g=hash33(vec3(id*.71,11.,id+5.)); R=fract(id*vec3(.8191725134,.6710436067,.5497004779)+vec3(.31,.17,.5));
  vec4 A=texelFetch(tA,ij,0),B=texelFetch(tB,ij,0),C=texelFetch(tC,ij,0),D=texelFetch(tD,ij,0); vec3 p=A.xyz,v=B.xyz; float s=A.w,vis=B.w,m=D.x,t1=D.y,wk=D.z,a=D.w; vec4 q=C; float t=uTime,dt=uDt; bool fresh=false;
  float MD=uMode; if(MD==4.&&rel()>=uWr.z) MD=1.; if(MD==3.&&m==1.||MD==2.&&m>3.5) MD=1.; // 剑轮只借前面几十把，其余照旧是河；没放出去的剑也不用收；摆着阵时出剑，先全体散回河里再排队走，不许挂在半空等
  // 掉剑时，碎的是眼前的：编号靠后的剑和主角身边的剑互换位置再碎，换到远处的那把再飞回来补缺
  if(uNp>uN&&uN>0.){ float M=min(uN,${HI}.), j=-1.; if(id>=uN&&id<uNp&&id-uN<M) j=mod(uI0+mod(id-uN+uSh,M),uN); else if(id<uN){ float x=mod(id-uI0,uN),o=mod(x-uSh+M,M); if(x<M&&uN+o<uNp) j=uN+o; }
    if(j>=0.){ ivec2 c=ivec2(int(j)%${W},int(j)/${W}); vec4 d=texelFetch(tD,c,0); if(d.x>0.&&m>0.){ vec4 a_=texelFetch(tA,c,0),b_=texelFetch(tB,c,0); p=a_.xyz; s=a_.w; v=b_.xyz; vis=b_.w; q=texelFetch(tC,c,0); a=d.w; if(id<uN) t1=t; } } }
  if(uWk>.5&&m!=0.&&m!=-1.){ p=uWn+qr(uWq,p-uWo); v=qr(uWq,v); vec4 b=uWq; q=normalize(vec4(b.w*q.xyz+q.w*b.xyz+cross(b.xyz,q.xyz),b.w*q.w-dot(b.xyz,q.xyz))); }
  if(id>=uN){ // 碎了：带着余速坠落
    if(m!=0.&&m>-2.5){ m=-3.; t1=t; v=v*.35+(h-.5)*9.+vec3(0,2.,0); } if(m<-2.5){ v.y-=15.*dt; v*=exp(-1.1*dt); p+=v*dt; if(t-t1>2.2){ m=0.; vis=0.; } } oA=vec4(p,s); oB=vec4(v,vis); oC=q; oD=vec4(m,t1,wk,a); return; }
  if(uWk>.5&&m==-1.) m=0.; // 瞬移时还没拔起来的剑直接就位，不留在老地方
  if(m==0.||m==-3.||uPlace>.5){ m=MD; t1=t-9.; wk=1.; s=m==2.?-R.x*30.:slot(); a=0.; vis=m==1.?target(0,m,s,a).sc:1.; fresh=true; }
  if(m==-1.){ wk=max(wk,.5*smoothstep(t1-.95,t1-.05,t)); if(t>=t1){ m=-2.; t1=t; v=qr(q,vec3(0,0,-1))*(19.+9.*h.x); } oA=vec4(p,s); oB=vec4(m==-2.?v:vec3(0.),vis); oC=q; oD=vec4(m,t1,wk,a); return; }
  if(m==-2.){ float e=t-t1; wk=mix(.5,1.,smoothstep(0.,.5,e)); v*=exp(-3.*dt); v+=(h-.5)*6.*dt; p+=v*dt; vec3 up=normalize(vec3((h.x-.5)*.5,1.,(h.y-.5)*.5)); float k=smoothstep(.22,.62,e); vec3 fw=qr(q,vec3(0,0,1)); vec4 qd=look(normalize(mix(fw,up,k*.5)+qr(q,vec3(1,0,0))*k*(1.-k)*2.),qr(q,vec3(0,1,0))); if(dot(q,qd)<0.) qd=-qd; q=normalize(mix(q,qd,1.-exp(-16.*k*dt)));
    if(e>.72+.45*h.z){ m=MD==2.||MD==7.?1.:MD; t1=t; s=slot(); a=0.; } oA=vec4(p,s); oB=vec4(v,vis); oC=q; oD=vec4(m,t1,wk,a); return; }
  if(m!=MD&&t>uT0+(m>3.5&&MD==1.?.07*h.x:delay(MD))&&(MD!=2.||m!=1.||s<=uPs[0].z)){ float m0=m; m=MD; t1=t; a=0.; // 走在前头的剑等前锋追上来再卷进去
    if(m==2.){ if(m0>3.5) s=-R.x*40.; s=min(s,uPs[0].z); }
    if(m==1.||m==3.) s=slot(); if(m==1.&&m0>3.5) v+=normalize(h-.5)*(14.+20.*g.x);
    if(m==3.) v+=normalize(h-.5+uDi[0]*.25)*(26.+60.*g.x); 
    if(m==7.){ a=0.; t1=t+floor(h.x*6.)*.17+h.y*.12; } }
  float age=t-t1; vec3 f=qr(q,vec3(0,0,1)); float so=s,ao=a;
  if(m==7.){ // 坠雨：a=0 等待与下坠，a>0 插地倒计时
    vec3 G=uTg[0]+vec3(cos(R.z*6.2832),0.,sin(R.z*6.2832))*sqrt(R.y)*uGa.w, S=normalize(vec3(uDi[0].x*.32,-1.,uDi[0].z*.32)); 
    if(a>0.){ a-=dt; v=vec3(0.); if(a<.12) vis*=exp(-22.*dt); if(a<=0.){ a=0.; vis=0.; p=G-S*(150.+170.*h.y); v=S*190.; t1=t-h.z*.12; q=look(S,vec3(h.x-.5,0.,h.y-.5)); } }
    else { vis+=(1.3-vis)*(1.-exp(-9.*dt)); if(age<0.) v*=exp(-3.*dt); else { v=mix(v,S*240.,1.-exp(-3.4*dt)); vec3 L=G+S*dot(p-G,S)-p; p+=L*(1.-exp(-4.*dt)); } p+=v*dt; vec4 qd=look(normalize(mix(vec3(0,-1,0),S,.9)),qr(q,vec3(0,1,0))); if(dot(q,qd)<0.) qd=-qd; q=normalize(mix(q,qd,1.-exp(-12.*dt))); if(p.y<uTg[0].y+.3&&v.y<-40.){ p.y=uTg[0].y+.3+h.z*.4; a=.3+.35*h.y; v=vec3(0.); } }
    oA=vec4(p,s); oB=vec4(v,vis); oC=q; oD=vec4(m,t1,wk,a); return; }
  if(m==2.){ if(a<=0.){ s+=uSt.y*dt*(.86+.28*h.x); if(s>=uPs[0].z) a=1e-3; } else a+=dt/(uSt.w*(.4+1.2*h.y)); 
    if(a>.93) vis*=exp(-26.*dt); if(a>=1.){ a=0.; s=-10.-fract(R.x+uTime*.37)*90.; so=s; vis=0.; fresh=true; } }
  else if(m==1.||m==3.){ float z=slot(); if(abs(z-s)>.6*(uPs[0].w+uRv.z)){ s=z; vis=0.; fresh=true; } so=s; s+=uFl.y*dt; s+=(z-s)*(1.-exp(-2.5*dt)); }
  bool ptl=m==4.&&rel()>=uWr.y; if(m==4.){ a=ptl?1.+2.4*uOp[0]:1.5; if(ptl&&vis<.04) fresh=true; }
  if(m==6.) a+=(abs(texelFetch(uGt,ivec2(int(id)%${W},int(id)/${W}+${H * 2}),0).w)-a)*(1.-exp(-3.*dt)); ao=a;
  Tg T=target(0,m,s,a), T0=target(1,m,so,ao); vec3 vt=(T.p-T0.p)/dt; float lv=length(vt); if(lv>900.) vt*=900./lv; vec3 ov=v;
  float w=m==1.?mix(4.,8.+4.*h.y,smoothstep(0.,.7,age)): m==2.?(a>0.?mix(5.,11.,smoothstep(0.,.35,a))*(.75+.5*h.x):mix(6.,13.+5.*h.y,smoothstep(0.,.35,age))): m==3.?mix(.4,8.,smoothstep(.06+.12*h.y,.55+.2*h.y,age)): m==4.?(ptl?60.:mix(7.,40.,smoothstep(.02,.42,age))): m==5.?mix(1.6,7.,smoothstep(0.,1.6,age)): m==6.?mix(2.2,42.,smoothstep(.1,1.15,age)):mix(.8,3.5,smoothstep(0.,3.,age));
  if((m==1.||m==3.)&&distance(p,T.p)>700.){ fresh=true; vis=0.; } // 读档、重来：别让剑从几公里外慢慢飞过来
  if(fresh){ p=T.p; v=vt; q=look(length(vt)>3.&&T.lk<.5?normalize(vt):T.f,T.u); }
  else { vec3 e=p-T0.p,ev=v-vt; 
    if(m==3.){ float k=smoothstep(.06,.12,age-.08*h.x)*(1.-smoothstep(.22,.34,age-.08*h.x)); vec3 c=uTg[0]+(g-.5)*5.-p; float cl=length(c); if(cl<90.) ev+=(c*9.-ev*.6)*k*dt*9.; } // 先炸开，再从敌人身体里收拢穿过
    if(m==3.||m==1.&&age<1.6){ vec3 c=p-uCm[0]; float z=dot(c,uCv[0]); if(z>-2.&&z<120.){ c-=uCv[0]*z; float l=length(c),r=2.2+.15*max(z,0.); if(l<r) ev+=(c/max(l,.05)+(g-.5)*.6)*(1.-l/r)*(r*w*w*.35+260.)*dt; } } // 回来的剑绕开镜头前的锥
    if(m>4.5&&m<6.5&&age<1.8){ vec3 A=uHe[0]-uCm[0]; float L=length(A); A/=L; vec3 c=p-uCm[0]; float z=dot(c,A),r=.17*z+.8; c-=A*z; float l=length(c); if(z>0.&&z<L*4.&&l<r) ev+=(c/max(l,.05)+(g-.5)*.5)*(1.-l/r)*320.*dt; } // 聚剑时给主角四周留一圈空
    float el=length(e); vec3 ax=normalize(cross(e+vec3(1e-3),m==4.?uDi[0]:vec3(g.x-.5,.9,g.y-.5))); if(m==4.) ax*=1.8*step(1.,el); if(el>2.) ev+=ax*min(el,60.)*w*w*.22*(h.z-.25)*(1.-smoothstep(.4,1.4,age))*dt*(m==6.?1.6:1.);
    vec3 tm=(ev+w*e)*dt; float ex=exp(-w*dt); vec3 e1=(e+tm)*ex,ev1=(ev-w*tm)*ex; float l=length(ev1),cap=m==3.||m==6.?620.:max(480.,uSt.y*1.25); if(l>cap){ ev1*=cap/l; e1=e+ev1*dt; } p=T.p+e1; v=vt+ev1; el=length(e1);
    // 剑尖先转：朝向看的是「将要去的方向」，身子的轨迹后到；侧滚跟着横向加速度
    vec3 ac=(v-ov)/dt; float al=length(ac); if(al>900.) ac*=900./al; vec3 go=v+ac*.07+T.f*7.; vec3 fd=normalize(go+f*.01), lat=ac-fd*dot(ac,fd); float ar=T.lk*smoothstep(16.,1.2,el); fd=normalize(mix(fd,T.f,ar)+f*.01); vec3 ud=normalize(mix(T.u*22.+lat*.55,T.u*22.,ar)+vec3(0,1e-3,0));
    vec4 qd=look(fd,ud); if(dot(q,qd)<0.) qd=-qd; float kr=mix(9.+9.*h.x,m==6.?44.:32.,ar); q=normalize(mix(q,qd,1.-exp(-kr*dt))+1e-6); }
  vis+=(T.sc-vis)*(1.-exp(-(m==2.&&a>.93?0.:ptl?34.:7.)*dt)); wk=min(1.,wk+dt);
  oA=vec4(p,s); oB=vec4(v,vis); oC=q; oD=vec4(m,t1,wk,a); }`;

const DRAW = QUAT + /* glsl */`
uniform sampler2D tA,tB,tC,tD,tA1,tB1,tC1,tM; uniform float uBase,uPx,uPow,uNn,uBn,uHov; uniform vec3 uEyePos,uVe;
flat out vec4 vI; out vec4 vU; flat out vec3 vX; // 种子 唤醒 部件 暗化；u v 沿剑 -；款式 模式 烧红
vec3 model(int st,float k,float kg,float sz,out vec3 n,out vec4 a,float id,vec3 dv){ vec4 m0=texelFetch(tM,ivec2(gl_VertexID,st*3),0),m1=texelFetch(tM,ivec2(gl_VertexID,st*3+1),0),m2=texelFetch(tM,ivec2(gl_VertexID,st*3+2),0); vec3 p=m0.xyz; n=m1.xyz; a=vec4(m2.xy,m0.w,p.z);
  float w=m0.w<.5?k:kg; p.xy*=w; if(m0.w>3.5){ float v=m2.y; p.xy+=vec2(sin(uTime*5.+id-v*5.),cos(uTime*4.3+id*1.7-v*4.))*.05*v; if(dot(dv,dv)>.1) p+=(dv+vec3(0,0,1))*v*.27+dv.xyz*vec3(1,1,0)*.02*step(.01,v); } p.z-=.35; return p*sz; }
`;
// 让位：贴着镜头的、挡在镜头和主角之间的剑缩小到没有。uHs：主角胸口，w 是开关
const CLR = /* glsl */`uniform vec4 uHs; float clr1(vec3 p){ vec3 h=uHs.xyz-uCam; float L=length(h); h/=L; vec3 q=p-uCam; float t=dot(q,h); q-=h*t; q.y*=.72; return max(smoothstep(.62,1.35,length(q)*L/max(t,.3)),smoothstep(L-.1,L+.9,t)); }
float well(vec3 p){ vec3 h=uHs.xyz-uCam; float L=length(h); h/=L; vec3 q=p-uCam; float t=dot(q,h); q-=h*t; q.y*=.75; return mix(1.,mix(.06,1.,smoothstep(.8,3.6,length(q)*L/max(t,.3))),uHs.w); } // 巨剑从主角背后过，她身后暗一圈
uniform vec4 uWin; float win(vec3 p){ if(uWin.w<.01) return 1.; vec3 h=uWin.xyz-uCam; float L=length(h); h/=L; vec3 q=p-uCam; float t=dot(q,h); q-=h*t; return mix(1.,max(smoothstep(.09,.17,length(q)/max(t,.5)),smoothstep(L*.82,L*.98,t)),uWin.w); } // 锁住目标时，镜头到目标之间的剑让开，看得见打的是什么
float clr(vec3 p,vec3 f,float sz,float d){ return win(p)*smoothstep(1.3+1.2*sz,2.5+2.1*sz,d)*mix(1.,min(clr1(p),min(clr1(p+f*.75*sz),clr1(p-f*.6*sz))),uHs.w); }`;
const VTX = DRAW + CLR + /* glsl */`
#ifdef GRAVE
in vec4 gP,gQ; in float gT;
#endif
void vtx(out vec3 P,out vec3 Q,out vec3 N){
#ifdef GRAVE
  float id=gP.w; vec4 A=vec4(gP.xyz,0.),B=vec4(0,0,0,abs(gQ.w)>1.5?0.:1.),C=gQ,D=vec4(-1.,gT,.5*smoothstep(gT-.95,gT-.05,uTime),0.),A1=A,C1=C;
#else
  int i=(gl_InstanceID+int(uBase))%max(int(uNn),1); ivec2 c=ivec2(i%${W},i/${W}); float id=float(i); vec4 A=texelFetch(tA,c,0),B=texelFetch(tB,c,0),C=texelFetch(tC,c,0),D=texelFetch(tD,c,0),A1=texelFetch(tA1,c,0),C1=texelFetch(tC1,c,0);
#endif
  vec3 h=hash33(vec3(id,3.,id*.53)); int st=int(h.x*3.999); float d=max(length(A.xyz-uCam),.1), sz=(.9+.36*h.y)*B.w, px=uPx*d;
#ifdef GRAVE
  sz*=smoothstep(.7,2.6,d);
#else
  if(D.x!=-1.) sz*=clr(A.xyz,qr(C,vec3(0,0,1)),sz,d);
#endif
  float k=max(1.,.66*px/(.046*sz+1e-4)),kg=max(1.,.7*px/(.1*sz+1e-4));
  if(sz<.03||D.x==0.||D.x==-3.){ P=Q=vec3(0,-1e5,0); N=vec3(0,1,0); vI=vec4(0.); vU=vec4(0.); vX=vec3(0.); return; }
  if(D.x==-1.&&D.z>0.){ float w=D.z*D.z; C=normalize(C+vec4(sin(uTime*71.+id),sin(uTime*83.+id*2.),sin(uTime*67.+id*3.),0.)*.02*w); }
  vec3 n; vec4 a; vec3 v=model(st,k,D.x==6.?kg*mix(1.,.3,smoothstep(.1,.9,uTime-D.y)):kg,sz,n,a,id,D.x==-1.||D.x==5.||D.x==8.?qr(vec4(-C.xyz,C.w),vec3(0,-1,0)):vec3(0.)); P=A.xyz+qr(C,v); vec3 pr=A1.xyz; if(distance(A.xyz,pr)>25.) pr=A.xyz-B.xyz*uDt; Q=pr+qr(C1,v); if(D.x>0.&&D.x<6.5&&D.x!=4.) Q=mix(Q,P-uVe*uDt,D.x==6.?.88*smoothstep(1.3,.5,uTime-D.y):D.x>4.5?.88:.72*(1.-uHov)); N=qr(C,n); // 相对主角的动态模糊只留一点，看得出是剑；列阵时剑几乎不动，用真矢量，不然抗锯齿会留重影；巨剑几乎不留，免得把主角糊掉
  float pu=.5+.5*sin(A.w*.11-uTime*5.+h.x*1.3); vI=vec4(h.z,D.z,a.z,pow(1./k,.3)*(.55+.7*h.z)*(D.x==2.?1.5:D.x<3.5?(.6+.95*pu*pu*pu)*mix(1.,mix(.22,.8,smoothstep(7.,34.,distance(A.xyz,uCam))),uHov):D.x==4.?D.w:D.x==6.?D.w*1.5*well(A.xyz):1.)); vU=vec4(a.xy,a.w,A.y+.6); vX=vec3(float(st),D.x,D.x==4.?uBn*smoothstep(-.12,.35,dot(A.xyz-uHs.xyz,normalize(uEyePos-uHs.xyz))*.16):0.); }`;
const SHADE = /* glsl */`
flat in vec4 vI; in vec4 vU; flat in vec3 vX; uniform float uPow;
void shade(inout Surf s){ float sd=vI.x,wk=vI.y,pt=vI.z,x=abs(vU.x),v=vU.y; float nr=smoothstep(26.,7.,length(uCam-s.P)); vec3 q=vec3(vU.x*2.,v*13.,sd*91.); s.rough=.24; s.metal=1.;
  float lit=smoothstep(.75,1.,wk); vec3 cold=vec3(.10,.46,1.),hot=vec3(.62,.93,1.);
  if(pt<.5){ // 剑身：脊、刃、折叠锻打的水波纹
    float ham=.6+.07*sin(v*37.+sd*30.)+.05*sin(v*83.+sd*9.), ed=smoothstep(ham-.05,ham+.05,x); float dm=nr>0.?vnoise(vec3(vU.x*3.+vnoise(q*.7)*2.,v*46.,sd*50.)):.5; s.alb=mix(vec3(.50,.56,.63),vec3(.86,.90,.94),ed)*(.82+.3*dm*nr); s.rough=mix(.3+.12*dm*nr,.13,ed);
    float fl=vnoise(vec3(vU.x*1.3,v*5.-uTime*(3.2+sd*1.6),sd*77.)), fi=vnoise(vec3(vU.x*4.,v*19.-uTime*7.,sd*33.)); fl=smoothstep(.42,.9,fl)*(.6+.8*fi); float rim=smoothstep(.66,1.,x), tipk=smoothstep(.45,1.,v);
    float e=.045+.10*tipk*tipk+rim*(.35+1.5*tipk)+fl*(.32+.8*rim); s.emi=mix(cold,hot,sat(rim*.4+fl*.5+tipk*tipk*.3))*e*uPow*2.4*vI.w;
    if(nr>0.&&x<.2){ float c=v*24.-1.5; float g=step(0.,c)*step(c,5.)*step(.42,hash3(vec3(floor(c),floor(fract(c)*5.),floor((vU.x+.2)*12.)+sd*40.)))*step(fract(c),.78); s.emi+=vec3(1.,.72,.3)*g*.55*nr*uPow; } }
  else if(pt<1.5||pt>2.5&&pt<3.5){ // 剑格剑首：鎏金铜
    float o=nr>0.?vnoise(s.P*0.+vec3(vU.x*7.,v*40.,sd*20.)):.5; float cv=smoothstep(.45,.6,o)*nr; vec3 au=sd<.34?vec3(.83,.60,.27):sd<.67?vec3(.68,.66,.60):vec3(.62,.42,.24); s.alb=au*mix(1.,.42,cv); s.rough=.3+.25*cv; s.emi=cold*.05*uPow+hot*uPow*.35*smoothstep(.02,.055,vU.z)*vI.w*step(pt,2.); }
  else if(pt<2.5){ float wr=abs(fract(v*9.+vU.x*2.)-.5)*2., w2=abs(fract(v*9.-vU.x*2.)-.5)*2.; float r=nr*(1.-smoothstep(.0,.35,min(wr,w2))); s.metal=0.; s.rough=.72; s.alb=(sd<.5?vec3(.025,.045,.085):vec3(.07,.022,.02))*(1.+1.8*r); float bd=step(.29,v)*step(v,.37)+step(.63,v)*step(v,.71); if(bd>.5){ s.metal=1.; s.alb=vec3(.72,.53,.25); s.rough=.32; } }
  else { s.metal=0.; s.rough=.8; s.alb=(fract(sd*7.)<.6?vec3(.42,.035,.03):vec3(.06,.13,.22))*(.65+.5*step(.5,fract(vU.x*4.+.25))); if(v<.2) s.alb=vec3(.35,.62,.5); s.sheen=.5; }
  s.snow=0.; if(vX.y==6.){ s.alb*=mix(.08+.34*sd*sd*sd,.9,smoothstep(.05,.2,vI.w)); s.rough=max(s.rough,.42); s.emi+=vec3(.55,.76,1.)*uEyeP.z*smoothstep(120.,330.,length(uCam-s.P))*(.03+.26*sd*sd)*mix(.4,1.3,smoothstep(-.35,.45,s.N.y)); } // 贴在巨剑上的压暗一档，明暗参差，刃口那排留亮
  if(vX.z>.01){ // 顶着目光：从剑尖往剑格烧红，刃口发白
    float n=vnoise(vec3(vU.x*2.,v*9.-uTime*3.,sd*50.)), q=sat(vX.z*1.2-(pt<.5?(1.-v)*.62:.8)+(n-.5)*.5); s.alb*=1.-.7*q; s.emi=mix(s.emi,mix(vec3(1.,.04,.004),mix(vec3(1.,.20,.022),vec3(1.,.55,.18),smoothstep(.72,1.,q*(.55+.45*x))),smoothstep(.35,.95,q))*q*(.5+4.2*q*q),smoothstep(0.,.25,q)); }
  if(wk<1.){ // 锈与铜绿；醒来时一道光从土里窜到剑首，锈壳一片片褪掉
    float n=fbm(vec3(vU.x*2.,vU.z*9.,sd*60.)), n2=vnoise(vec3(vU.x*7.,vU.z*42.,sd*31.)); vec3 ru=mix(vec3(.055,.034,.024),mix(vec3(.20,.085,.035),vec3(.13,.19,.15),smoothstep(.5,.66,n)),smoothstep(.3,.62,n2)); float peel=lit>0.?1.-smoothstep(lit*1.25-.15,lit*1.25,n2):1.; peel=max(peel,step(wk,.75)); 
    float pr=wk*2., ln=1.-(vU.z+.4)/1.6; float band=exp(-pow((ln-pr*1.5+.25)*9.,2.))*step(.001,wk)*step(wk,.51), be=smoothstep(ln-.1,ln+.05,pr*1.5-.25)*step(.001,wk); vec3 em=s.emi; float crk=smoothstep(.56,.5,n2)*smoothstep(.40,.46,n2);
    s.alb=mix(s.alb,ru,peel); s.rough=mix(s.rough,.93,peel); s.metal=mix(s.metal,.15,peel); s.snow=peel*(1.-be); s.sheen*=1.-peel; if(pt>3.5) s.alb=mix(s.alb,vec3(.03,.022,.02),peel); s.emi=em*(1.-peel)+(hot*band*3.+cold*be*crk*2.2*peel)*max(uPow,.6); } }`;

export async function create(ctx) {
  const { E, scene, fx, cam, U, mat, glow } = ctx, r = E.r, hi = swordModel(true), lo = swordModel(false);
  const RTo = { count: 4, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false };
  let cur = new THREE.WebGLRenderTarget(W, H, RTo), prv = new THREE.WebGLRenderTarget(W, H, RTo); for (const t of [cur, prv]) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(true, false, false); }
  const dataTex = (w, h) => { const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  let pa = dataTex(KN, 3), pb = dataTex(KN, 3); const gt = dataTex(W, H * 3);
  const v2 = C => f([new C(), new C()]), S = {
    tA: f(null), tB: f(null), tC: f(null), tD: f(null), uPa: f(pa), uPb: f(pb), uGt: f(gt), uNp: f(0), uSh: f(0), uN: f(0), uMode: f(1), uT0: f(-9), uPlace: f(0), uHe: v2(V3), uDi: v2(V3), uTg: v2(V3), uGp: v2(V3), uCm: v2(V3), uIdle: f(new V3()), uWq: f(new V4(0, 0, 0, 1)), uWo: f(new V3()), uWn: f(new V3()), uWk: f(0), uBare: f(0), uGq: v2(V4), uGl: f([200, 200]), uPs: v2(V4),
    uRv: f(new V4()), uSt: f(new V4()), uFl: f(new V4()), uWr: f(new V4()), uWs: f(new THREE.Vector2(6, 4.6)), uI0: f(0), uHv: f(0), uRd: f(new Float32Array(48).fill(95)), uHm: f(0), uBn: f(0), uOp: f([0, 0]), uCv: v2(V3), uBd: f(new V3(0, 0, -1)), uGa: f(new V4()),
  };
  const { fs } = await import('../gfx/engine.js'), sim = fs(SIM, S, {}, false);
  const D = { tA: f(null), tB: f(null), tC: f(null), tD: f(null), tA1: f(null), tB1: f(null), tC1: f(null), uPx: f(.001), uPow: f(1), uNn: f(1), uBn: S.uBn, uHov: S.uHv, uWin: f(new V4()), uVe: f(new V3()), uHs: f(new V4(0, 0, 0, 1)) };
  const mk = (M, base, G) => { const m = mat({ vert: VTX, frag: SHADE, defines: G ? { GRAVE: 1 } : {}, uniforms: { ...D, tM: f(M.tex), uBase: f(base) } }); return m; };
  const mesh = (g, m, ...l) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; l.forEach(i => o.layers.enable(i)); scene.add(o); return o; };
  const mHi = mesh(inst(hi.idx, hi.n), mk(hi, 0), 1), mLo = mesh(inst(lo.idx, lo.n), mk(lo, HI));

  // ———— 光带：沿真实轨迹往回拉的细带；剑轮里顺着圆弧 ————
  const TS = 6, tIdx = []; for (let i = 0; i < TS; i++) tIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  const trail = new THREE.Mesh(inst(tIdx, TS * 2 + 2), glow({ uniforms: { ...D, uAx: f(new V3()), uCe: f(new V3()), uWr: S.uWr, uKp: f(.125) }, vert: QUAT + CLR + RING + /* glsl */`uniform sampler2D tA,tB,tC,tD,tB1; uniform float uPx,uPow,uKp,uNn,uBn; uniform vec3 uAx,uCe,uVe,uEyePos; uniform vec4 uWr; out vec3 vC; out vec2 vE;
void main(){ int i=gl_InstanceID; ivec2 c=ivec2(i%${W},i/${W}); vec4 A=texelFetch(tA,c,0),B=texelFetch(tB,c,0),C=texelFetch(tC,c,0),D=texelFetch(tD,c,0); float e=float(gl_VertexID/2)/${TS}.,sd=float(gl_VertexID&1)*2.-1.; float sp=length(B.xyz); vec3 h=hash33(vec3(float(i),3.,float(i)*.53)); float sz=(.9+.36*h.y)*B.w;
  bool wh=D.x==4.; float rl=mod(float(i)-uWr.w,max(uNn,1.)), keep=fract(float(i)*.754877); // 只有一小部分剑拖光；剑轮的两圈每把都有，连成环
  float k=wh?step(rl,uWr.y-.5):smoothstep(14.,80.,sp)*step(keep,D.x==2.?.2:D.x==1.?uKp:.10); if(D.x==2.||D.x==3.) k*=win(A.xyz); if(k<=0.||B.w<.05||D.z<.7||D.x==-3.||D.x==0.){ gl_Position=vec4(2.,2.,2.,1.); vC=vec3(0.); vE=vec2(0.); return; }
  vec3 fw=qr(C,vec3(0,0,1)), v=B.xyz,ac=(B.xyz-texelFetch(tB1,c,0).xyz)/max(uDt,1e-3); float al=length(ac),am=sp*7.; if(al>am) ac*=am/al; float T=mix(.024,.042,h.x), ta=e*T; vec3 o=A.xyz+fw*sz*(wh?-.45:.1),p,tg; k*=clr(A.xyz,fw,sz,length(A.xyz-uCam));
  if(wh){ bool in_=rl>=uWr.x; vec3 e1,e2; ringF(in_,uAx,e1,e2); vec3 X=cross(e1,e2),d=o-uCe,hh=X*dot(d,X),rd=d-hh; float r2=dot(rd,rd); vec3 rv=v-uVe; float w=dot(cross(rd,rv),X)/max(r2,1.); float g=-sign(w)*e*4.6/(in_?uWr.y-uWr.x:uWr.x); k*=smoothstep(.2,.5,abs(w))*smoothstep(60.,24.,length(rv)); if(!in_) k*=1.-smoothstep(0.,.3,uBn); p=uCe+hh+rd*cos(g)+cross(X,rd)*sin(g); tg=cross(X,p-uCe-hh)*sign(w); }
  else { p=o-v*ta+.5*ac*ta*ta; tg=v-ac*ta; }
  float dc=max(length(p-uCam),.1), wd=max((wh?.022:.028)*sz*(1.-.75*e),uPx*dc*.62); vec3 x=normalize(cross(p-uCam,tg)+1e-5); p+=x*sd*wd; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); vE=vec2(sd,gl_Position.w);
  float fd=(1.-e)*(1.-e)*(1.-exp(-e*9.)*.6)*k*pow(min(1.,.030*sz/(uPx*dc*.62)),.75); vC=mix(vec3(.26,.52,.95),vec3(.06,.16,.6),sqrt(e))*fd*uPow*(D.x==2.?.40:wh?.75:.20); }`,
    frag: `in vec3 vC; in vec2 vE; void main(){ o=vec4(vC*(1.-vE.x*vE.x)*occl(vE.y,.5),0.); }` })); trail.frustumCulled = false; fx.add(trail);

  // ———— 巨剑的实心剑体 ————
  const great = greatSword(ctx, { uGp: S.uGp, uGq: S.uGq, uGl: S.uGl, uPow: D.uPow, uHs: D.uHs });

  // ———— 河的辉光：沿主干排一串软光球，托住剑光 ————
  const RS = 40, rib = new THREE.Mesh(inst([0, 1, 2, 2, 1, 3], 4), glow({ uniforms: { uPa: S.uPa, uK: f(1), uR: f(new V4()), uPow: D.uPow }, vert: /* glsl */`uniform sampler2D uPa; uniform vec4 uR; uniform float uK,uPow; out vec4 vR; out float vF; vec3 P(float x){ float i=floor(x),t=x-i; return mix(texelFetch(uPa,ivec2(int(i),0),0).xyz,texelFetch(uPa,ivec2(int(i)+1,0),0).xyz,t); }
void main(){ int c=gl_VertexID; vec2 q=vec2(c&1,c>>1)*2.-1.; float e=(float(gl_InstanceID)+.5)/${RS}.; float x=mix(uR.x,uR.y,e); vec3 p=P(x),tg=normalize(P(x+.9)-P(x-.9)+1e-5); float d=length(p-uCam),w=mix(uR.z,uR.w,e)*(1.9+.4*sin(e*50.-uTime*3.)); float near=smoothstep(w*1.2,w*4.,d); float ct=dot(tg,(p-uCam)/d); vF=.42*sqrt(max(1.-ct*ct,.02))*near*smoothstep(0.,.12,e)*uK*uPow*(.75+.45*sin(e*31.-uTime*5.)); if(vF<.004){ gl_Position=vec4(2.,2.,2.,1.); return; } mat3 V=mat3(viewMatrix); p+=(vec3(V[0].x,V[1].x,V[2].x)*q.x+vec3(V[0].y,V[1].y,V[2].y)*q.y)*w; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); vR=vec4(q,w,gl_Position.w); }`,
    frag: /* glsl */`in vec4 vR; in float vF; void main(){ float g=max(1.-dot(vR.xy,vR.xy),0.); g*=g; o=vec4((vec3(.012,.07,.24)*g+vec3(.05,.13,.2)*pow(g,4.))*vF*occl(vR.w,vR.z),0.); }` })); rib.frustumCulled = false; rib.geometry.instanceCount = RS; fx.add(rib);

  // ———— 起剑写入：把一批剑的姿态直接画进模拟贴图 ————
  const SPN = 2048, sg = new THREE.BufferGeometry(), sA = new THREE.BufferAttribute(new Float32Array(SPN * 4), 4), sB = new THREE.BufferAttribute(new Float32Array(SPN * 4), 4), sC = new THREE.BufferAttribute(new Float32Array(SPN), 1); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPN * 3), 3)); sg.setAttribute('a', sA); sg.setAttribute('b', sB); sg.setAttribute('c', sC);
  const sm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: `in vec4 a,b; in float c; flat out vec4 x,y; flat out float z; void main(){ x=a; y=b; z=c; gl_PointSize=1.; float i=a.w; gl_Position=vec4((mod(i,${W}.)+.5)/${W / 2}.-1.,(floor(i/${W}.)+.5)/${H / 2}.-1.,0.,1.); }`,
    fragmentShader: `flat in vec4 x,y; flat in float z; layout(location=0) out vec4 A; layout(location=1) out vec4 B; layout(location=2) out vec4 C; layout(location=3) out vec4 D; void main(){ A=vec4(x.xyz,0.); B=vec4(0,0,0,1.); C=y; D=vec4(-1.,z,0.,0.); }` });
  const sPts = new THREE.Points(sg, sm), sScene = new THREE.Scene(), sCam = new THREE.OrthographicCamera(); sPts.frustumCulled = false; sScene.add(sPts); let queue = []; const asks = [], pool = [], glow0 = { t: -99, T: 1, p: new V3() };
  r.compile(sScene, sCam); // 起剑写入用的是独立场景，不在主场景的预热里
  const resolve = () => { const t = now(); for (const { a, n, p, spread } of asks) { const m = Math.min(n, pool.length), st = Math.ceil(n / 600); if (m) { for (let i = 0; i < m; i++) { const s = pool[i], tl = Math.max(s.t, t + .05 + .3 * Math.random()); queue.push({ id: a + i, p: s.p, q: s.q, t: tl }); gQ.array[s.j * 4 + 3] = 9; if (i % st === 0) puff(s.p, s.u, tl); } pool.splice(0, m); gQ.needsUpdate = true; }
    for (let i = m; i < n; i++) { const g = i * 2.39996, r = Math.sqrt((i + .5) / n) * spread, q = rq([0, 1, 0], .7), P = [p.x + Math.cos(g) * r, p.y + .28, p.z + Math.sin(g) * r], tl = t + .5 + r * .07 + Math.random() * .25; queue.push({ id: a + i, p: P, q: [q.x, q.y, q.z, q.w], t: tl }); if (i % st === 0) puff([P[0], P[1] - .3, P[2]], [0, 1, 0], tl); } } asks.length = 0; };
  const flush = () => { while (queue.length) { const b = queue.splice(0, SPN); b.forEach((s, i) => { sA.array.set([s.p[0], s.p[1], s.p[2], s.id], i * 4); sB.array.set(s.q, i * 4); sC.array[i] = s.t; }); sA.needsUpdate = sB.needsUpdate = sC.needsUpdate = true; sg.setDrawRange(0, b.length); r.setRenderTarget(cur); r.render(sScene, sCam); } };

  // ———— 剑冢 ————
  const gGeo = inst(hi.idx, hi.n), gA = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4), gQ = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); const gT = new THREE.InstancedBufferAttribute(new Float32Array(CAP).fill(1e9), 1); for (const g of [gGeo]) { g.setAttribute('gP', gA); g.setAttribute('gQ', gQ); g.setAttribute('gT', gT); }
  const mGr = mesh(gGeo, mk(hi, 0, true), 1, 2); let gN = 0; const yards = new Map();
  // ———— 尘土、起剑光柱、碎剑 ————
  const EV = 2048, evA = new THREE.InstancedBufferAttribute(new Float32Array(EV * 4), 4), evB = new THREE.InstancedBufferAttribute(new Float32Array(EV * 4), 4); let evI = 0, evEnd = 0, evTop = 0; const now = () => U.uTime.value;
  const puff = (p, n, t0) => { const i = evI++ % EV; evTop = Math.min(EV, Math.max(evTop, i + 1)); evA.array.set([p[0], p[1], p[2], t0], i * 4); evB.array.set([n[0], n[1], n[2], Math.random()], i * 4); evA.needsUpdate = evB.needsUpdate = true; evEnd = Math.max(evEnd, t0 + 2.6); };
  const qIdx = n => { const a = []; for (let i = 0; i < n; i++) a.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); return a; };
  const DQ = 5, dust = new THREE.Mesh(inst(qIdx(DQ), DQ * 4, { eA: evA, eB: evB }), glow({ blend: 'alpha', light: true, vert: /* glsl */`in vec4 eA,eB; out vec4 vD; out vec3 vP; out float vS;
void main(){ int j=gl_VertexID/4,c=gl_VertexID&3; vec2 q=vec2(c&1,c>>1)*2.-1.; float a=uTime-eA.w; if(a<0.||a>2.4){ gl_Position=vec4(2.,2.,2.,1.); vD=vec4(0.); vP=vec3(0.); vS=0.; return; } vec3 h=hash33(vec3(eB.w*300.,float(j)*7.,1.)); vec3 d=normalize(eB.xyz*.7+(h-.5)*1.6); float e=1.-exp(-a*2.6); vec3 p=eA.xyz+d*e*(.5+1.5*h.x)+vec3(0,.18*a-.05*a*a,0); float s=(.18+.75*e)*(.6+.8*h.y); mat3 V=mat3(viewMatrix); float an=h.z*6.28+a*(h.x-.5); q=rot(an)*q; p+=(vec3(V[0].x,V[1].x,V[2].x)*q.x+vec3(V[0].y,V[1].y,V[2].y)*q.y)*s; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); vD=vec4(rot(-an)*q,smoothstep(0.,.08,a)*pow(1.-a/2.4,2.)*.34,gl_Position.w); vP=p; vS=h.x*40.; }`,
    frag: /* glsl */`in vec4 vD; in vec3 vP; in float vS; void main(){ float r=length(vD.xy); float a=vD.z*smoothstep(1.,.1,r)*(.35+.9*vnoise(vec3(vD.xy*2.2+vS,vS))); a*=occl(vD.w,.5); vec3 c=vec3(.34,.29,.25)*(ambient(vec3(0,1,0))+uKeyCol*.16*keyShadow1(vP)); o=vec4(c*a,a); }` })); dust.frustumCulled = false; fx.add(dust);
  const beam = new THREE.Mesh(inst(qIdx(1), 4, { eA: evA, eB: evB }), glow({ uniforms: { uPow: D.uPow, uPx: D.uPx }, vert: /* glsl */`in vec4 eA,eB; out vec4 vD; uniform float uPow,uPx; void main(){ int c=gl_VertexID; float y=float(c>>1),x=float(c&1)*2.-1.; float a=uTime-eA.w+.35; if(a<0.||a>1.1){ gl_Position=vec4(2.,2.,2.,1.); vD=vec4(0.); return; } float g=smoothstep(0.,.35,a), L=g*(4.+10.*eB.w)+max(a-.35,0.)*12.; vec3 p=eA.xyz+eB.xyz*(y*L-.3); vec3 s=normalize(cross(p-uCam,eB.xyz)); p+=s*x*max(.05,uPx*distance(p,uCam)*1.5); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); vD=vec4(x,y,g*pow(1.-a/1.1,1.4)*1.5*uPow,gl_Position.w); }`,
    frag: /* glsl */`in vec4 vD; void main(){ float k=(exp(-vD.x*vD.x*28.)+.14*pow(1.-vD.x*vD.x,2.))*pow(1.-vD.y,1.6)*vD.z*smoothstep(2.,9.,vD.w)*1.6; o=vec4(vec3(.22,.62,1.)*k*occl(vD.w,.4),0.); }` })); beam.frustumCulled = false; fx.add(beam);
  const LN = 1024, loA = new THREE.InstancedBufferAttribute(new Float32Array(LN), 1); let loI = 0, loTop = 0, loEnd = 0;
  // 碎剑：同一把剑按段裂开，各自翻滚
  const shard = mesh(inst(lo.idx, lo.n, { sI: loA }), mat({ uniforms: { ...D, tM: f(lo.tex), uBase: f(0) }, vert: DRAW + /* glsl */`in float sI; flat out float vG; 
void vtx(out vec3 P,out vec3 Q,out vec3 N){ int i=int(sI); ivec2 c=ivec2(i%${W},i/${W}); vec4 A=texelFetch(tA,c,0),B=texelFetch(tB,c,0),C=texelFetch(tC,c,0),D=texelFetch(tD,c,0),A1=texelFetch(tA1,c,0); float a=uTime-D.y; vI=vec4(.5); vU=vec4(0.); vX=vec3(0.); vG=0.; if(D.x!=-3.||a>2.2){ P=Q=vec3(0,-1e5,0); N=vec3(0,1,0); return; }
  float id=float(i); vec3 h=hash33(vec3(id,3.,id*.53)); vec3 n; vec4 u; vec3 v=model(int(h.x*3.999),1.3,1.,.9+.36*h.y,n,u,id,vec3(0.)); float pc=u.z<.5?float((gl_VertexID/3)%6):9.; vec3 k=hash33(vec3(id,pc,2.)); vec3 ce=vec3(0.,0.,u.z<.5?.1+pc*.15:-.45); vec3 ax=normalize(k-.5); float w=6.+16.*k.x, sh=exp(-a*1.7)*(1.-smoothstep(1.4,2.2,a)); vec3 l=(v-ce)*sh; float an=a*w; vec3 R1=l*cos(an)+cross(ax,l)*sin(an)+ax*dot(ax,l)*(1.-cos(an)); vec3 of=(k-.5)*7.*(1.-exp(-a*2.2)); P=A.xyz+qr(C,ce+R1)+of; Q=P-(A.xyz-A1.xyz); N=qr(C,n); vG=exp(-a*2.6)*(1.+3.*step(.7,k.y)); }`,
    frag: `flat in float vG; uniform float uPow; void shade(inout Surf s){ s.alb=vec3(.6,.68,.76); s.metal=1.; s.rough=.3; s.emi=vec3(.35,.8,1.)*vG*2.4*uPow; }` }));
  const MQ = 10, motes = new THREE.Mesh(inst(qIdx(MQ), MQ * 4, { sI: loA }), glow({ uniforms: D, vert: /* glsl */`in float sI; uniform sampler2D tA,tD; uniform float uPx,uPow; out vec4 vD; void main(){ int i=int(sI),j=gl_VertexID/4,c=gl_VertexID&3; ivec2 u=ivec2(i%${W},i/${W}); vec4 A=texelFetch(tA,u,0),D=texelFetch(tD,u,0); float a=uTime-D.y; vec3 h=hash33(vec3(sI,float(j)*3.,5.)),g=hash33(vec3(float(j),sI*.7,9.)); float lf=.5+1.6*h.z; if(D.x!=-3.||a>lf){ gl_Position=vec4(2.,2.,2.,1.); vD=vec4(0.); return; } vec3 p=A.xyz+(h-.5)*vec3(11.)*(1.-exp(-a*2.8))*(.3+g.x)+vec3(sin(a*5.+h.x*9.),1.5,cos(a*4.+h.y*9.))*a*.6; vec2 q=vec2(c&1,c>>1)*2.-1.; float s=max(.035*(1.-a/lf)+.012,uPx*distance(p,uCam)*1.1); mat3 V=mat3(viewMatrix); vec3 sx=vec3(V[0].x,V[1].x,V[2].x),sy=vec3(V[0].y,V[1].y,V[2].y); p+=(sx*q.x+sy*q.y)*s; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); vD=vec4(q,pow(1.-a/lf,1.5)*(.5+.5*sin(uTime*30.*h.y+h.x*40.))*4.*uPow*smoothstep(1.5,6.,gl_Position.w),gl_Position.w); }`,
    frag: `in vec4 vD; void main(){ float r=dot(vD.xy,vD.xy); o=vec4(vec3(.3,.75,1.)*vD.z*pow(max(1.-r,0.),2.)*occl(vD.w,.3),0.); }` })); motes.frustumCulled = false; fx.add(motes);
  // 剑气冲天：还没醒的剑冢各有一道淡青的光直上夜空，几里外都看得见；醒的时候亮一下就散
  const BN = 8, bP = new THREE.InstancedBufferAttribute(new Float32Array(BN * 4), 4), bS = new THREE.InstancedBufferAttribute(new Float32Array(BN * 2), 2), bm = new Map();
  const qi = new THREE.Mesh(inst([0, 1, 2, 2, 1, 3], 4, { bP, bS }), glow({ vert: /* glsl */`in vec4 bP; in vec2 bS; out vec2 vQ; out float vZ; flat out vec2 vI; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1); float D=distance(uCam.xz,bP.xz), age=uTime-bS.y, wake=bS.y>0.?(1.+2.6*exp(-age*2.2))*smoothstep(2.4,.2,age):1.; float k=bS.x*wake*smoothstep(28.,120.,D); if(k<.004){ gl_Position=vec4(2.,2.,2.,1.); return; } vec3 P=bP.xyz+vec3(0.,q.y*980.-3.,0.), X=normalize(cross(vec3(0.,1.,0.),uCam-P)+1e-5); P+=X*(q.x*2.-1.)*mix(7.,17.,q.y)*(1.+D*.0011); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); vQ=vec2(q.x*2.-1.,q.y); vZ=gl_Position.w; vI=vec2(k,bP.w); }`,
    frag: `in vec2 vQ; in float vZ; flat in vec2 vI; void main(){ float x=vQ.x,h=vQ.y*980.; float a=vnoise(vec3(x*5.+vI.y,h*.013-uTime*1.5,vI.y)), b=vnoise(vec3(x*17.,h*.031-uTime*3.1,vI.y+7.)); float e=exp(-x*x*34.)*(.55+.9*a)+exp(-x*x*6.)*.34*smoothstep(.25,.85,a*.6+b*.5); e*=smoothstep(0.,.02,vQ.y)*pow(1.-vQ.y,1.7)*(1.-x*x); o=vec4(mix(vec3(.10,.42,.95),vec3(.62,.93,1.),e)*e*vI.x*.62*occl(vZ,3.),0.); }` })); qi.frustumCulled = false; fx.add(qi); { const g = qi.geometry; g.instanceCount = BN; }

  // ———— 主干：主角飞过的路 ————
  const HN = 4096, hx = new Float32Array(HN * 7); let hI = 0, hC = 0, sAcc = 0; // 环形：位置3 上3 里程
  const DN = 256, dh = new Float32Array(DN * 7); let dI = 0; // 准星历史：方向3 时间 前锋3
  const lead = new V3(), chest = new V3(), dir = new V3(0, 0, -1), up = new V3(0, 1, 0), fwd = new V3(0, 0, -1), front = new V3(), tmp = new V3(), tm2 = new V3(), q0 = new Q4(); const last = new V3(); const hOff = new V3(), hArc = new V3(); let hm = 0, wn = 0; let rdI = 0, orb = 0, hov = 0, hovS = 0, flow = 1, gd = 0, fDist = 0, aim = 200, mode = 'river', count = 0, first = true, place = false, gBuilt = -1, t0 = 0, spd = 0, fl = 0, wB = 0, bk0 = 0, slow = 1; const camF = new V3(), camU = new V3();
  const path = new Float32Array(PN * 3), lights = Array.from({ length: 4 }, () => ({ pos: new V3(), color: new V3(), radius: 30 }));
  const dirAt = (t, o) => { let i = dI, k = 0; while (k < DN - 2) { const a = ((i - 1 - k) + DN * 4) % DN; if (dh[a * 7 + 3] <= t || k > dI - 2) { const b = (a + 1) % DN, A = a * 7, B = (k ? b : a) * 7, u = B === A ? 0 : Math.min(1, Math.max(0, (t - dh[A + 3]) / Math.max(1e-5, dh[B + 3] - dh[A + 3]))); for (let c = 0; c < 3; c++) o[c] = lerp(dh[A + c], dh[B + c], u), o[c + 3] = lerp(dh[A + 4 + c], dh[B + 4 + c], u); return o; } k++; } return o; }, dO = new Float32Array(6);

  // ———— 巨剑：每把小剑贴在实心剑体的哪儿，见 greatsword.js ————
  const giant = n => { gBuilt = n; fill(n, gt.image.data, CAP); gt.needsUpdate = true; };

  function update(dt, t, s) {
    dt = Math.max(dt, 1e-4); const n = count, w = Math.pow(n / 1e4, .36), Lr = Math.max(12, 250 * Math.pow(n / 1e4, .6)); mode = s.mode;
    for (const k of ['uHe', 'uDi', 'uTg', 'uGp', 'uCm', 'uCv', 'uPs']) S[k].value[1].copy(S[k].value[0]); S.uGq.value[1].copy(S.uGq.value[0]); S.uGl.value[1] = S.uGl.value[0]; S.uOp.value[1] = S.uOp.value[0]; cam.getWorldDirection(camF); camU.set(0, 1, 0).applyQuaternion(cam.quaternion);
    chest.copy(s.hero); chest.y += .9; up.set(0, 1, 0).applyQuaternion(s.quat); if (first) { dir.copy(s.dir); fwd.copy(s.dir); lead.copy(chest); }
    dir.lerp(s.dir, 1 - Math.exp(-dt * 26)).normalize(); spd = s.vel.length(); if (spd > 1) fwd.lerp(tmp.copy(s.vel).divideScalar(spd), 1 - Math.exp(-dt * 8)).normalize();
    if (MODE[mode] !== S.uMode.value) { const m0 = S.uMode.value; S.uMode.value = MODE[mode]; S.uT0.value = t; t0 = t; if (mode === 'stream') { fDist = 3; flow = 1; aim = Math.max(20, tmp.copy(s.target).sub(chest).length()); } if (mode === 'idle') S.uIdle.value.set(chest.x, api.cloudY, chest.z); }
    // 主角一帧跳出五十米以上算瞬移：历史、主干、每把剑一起刚体搬过去，朝向跟着新的航向
    S.uWk.value = 0; if (!first && chest.distanceTo(last) > 50) { const v = tm2.copy(s.vel).setY(0), a = v.length() > 2 ? Math.atan2(v.x, v.z) - Math.atan2(fwd.x, fwd.z) : 0, c = Math.cos(a), k = Math.sin(a), mv = (A, o, w) => { const x = A[o] - last.x * w, z = A[o + 2] - last.z * w; A[o] = x * c + z * k + chest.x * w; A[o + 1] += (chest.y - last.y) * w; A[o + 2] = -x * k + z * c + chest.z * w; }, mv3 = (V, w) => { const A = [V.x, V.y, V.z]; mv(A, 0, w); V.set(...A); };
      for (let i = 0; i < Math.min(hI, HN); i++) { mv(hx, i * 7, 1); mv(hx, i * 7 + 3, 0); } for (let i = 0; i < Math.min(dI, DN); i++) { mv(dh, i * 7, 0); mv(dh, i * 7 + 4, 1); } for (let i = 0; i < KN; i++) { mv(pa.image.data, i * 4, 1); mv(pa.image.data, (KN + i) * 4, 0); mv(pa.image.data, (KN * 2 + i) * 4, 1); } pa.needsUpdate = true;
      for (const u of ['uHe', 'uTg', 'uGp', 'uCm']) mv3(S[u].value[1], 1); mv3(S.uDi.value[1], 0); mv3(S.uCv.value[1], 0); mv3(dir, 0); mv3(fwd, 0); mv3(front, 1); mv3(S.uIdle.value, 1); S.uWk.value = 1; asks.length = queue.length = 0; S.uWo.value.copy(last); S.uWn.value.copy(chest); S.uWq.value.set(0, Math.sin(a / 2), 0, Math.cos(a / 2)); } last.copy(chest);
    // 慢下来，河就绕着主角盘成一圈圈；放剑时改从她身后直直涌出
    const inS = mode === 'stream'; S.uBare.value += ((s.bare ? 1 : 0) - S.uBare.value) * (1 - Math.exp(-dt * 1.4)); hov += ((s.line ? 0 : 1 - ss(9, 26, spd)) - hov) * (1 - Math.exp(-dt * 2.2)); hovS += ((inS ? 1 : 0) - hovS) * (1 - Math.exp(-dt * (inS ? 14 : 9))); lead.copy(chest); const Rc = 7.5 + 4 * w; orb += dt * 11 / Rc;
    const l = hI ? (hI - 1) % HN * 7 : 0, mv = hI ? Math.hypot(lead.x - hx[l], lead.y - hx[l + 1], lead.z - hx[l + 2]) : 1; if (first) for (let i = 600; i > 0; i--) { const j = hI++ % HN * 7; hx.set([chest.x - fwd.x * i, chest.y - fwd.y * i, chest.z - fwd.z * i, up.x, up.y, up.z, sAcc], j); sAcc += 1; }
    if (mv > .6 && !first) { sAcc += mv; const j = hI++ % HN * 7; hx.set([lead.x, lead.y, lead.z, up.x, up.y, up.z, sAcc], j); }
    // 前锋：奔出去，追上准星距离
    if (inS) { const A = Math.min(900, tmp.copy(s.target).sub(chest).length()); aim += (A - aim) * (1 - Math.exp(-dt * 7)); const V = Math.max(260, aim * 1.35) * ss(-.12, .18, t - t0); const hit = ss(aim * .9, aim, fDist); flow += (1 - .5 * hit - flow) * (1 - Math.exp(-dt * 3)); S.uSt.value.y = V * .93 * flow; fDist = Math.min(aim, fDist + V * dt); }
    const lag = Math.min(.6, .36 * Math.sqrt(aim / 200)), a7 = dI % DN * 7;
    // 锁着目标时整条河末段弯过去咬住它：平时跟准星慢半拍才有弧线，可那样永远追不上会动的钉子。钉在龙身背面，就从龙背上绕过去
    hm += ((inS && s.home ? 1 : 0) - hm) * (1 - Math.exp(-dt * (s.home ? 11 : 6))); hArc.set(0, 0, 0); hOff.set(0, 0, 0);
    if (inS && hm > .01) { tmp.copy(s.target).sub(chest); const A = tmp.length() || 1, R = fDist > aim * .96 ? A : Math.min(fDist, A); tmp.divideScalar(A); dirAt(t - lag, dO); const L = Math.hypot(dO[0], dO[1], dO[2]) || 1; hOff.set(tmp.x * R - dO[0] / L * fDist, tmp.y * R - dO[1] / L * fDist, tmp.z * R - dO[2] / L * fDist).multiplyScalar(hm);
      if (s.homeN) { const f = s.homeN.dot(tmp); if (f > 0) { hArc.copy(s.homeN).addScaledVector(tmp, -f); if (hArc.lengthSq() < .02) hArc.set(0, 1, 0); hArc.normalize().multiplyScalar(46 * ss(0, .5, f) * hm * ss(A - 90, A - 20, R)); } } } dh.set([dir.x, dir.y, dir.z, t, front.x, front.y, front.z], a7); dI++;
    [pa, pb] = [pb, pa]; const d = pa.image.data, Dr = Lr / (K0 - 4), Dh = inS ? fDist / 60 : 2; let pi = hI - 1, px = lead.x, py = lead.y, pz = lead.z, acc = 0, nx, ny, nz, seg; const nxt = () => { const j = ((pi % HN) + HN) % HN * 7; nx = hx[j]; ny = hx[j + 1]; nz = hx[j + 2]; seg = Math.hypot(nx - px, ny - py, nz - pz); }; nxt(); const min = Math.max(0, hI - HN + 1), sink = 3.6; let th = orb, cD = 0;
    for (let i = 0; i <= K0; i++) { const D0 = i * Dr; while (acc + seg < D0 && pi > min) { acc += seg; px = nx; py = ny; pz = nz; pi--; nxt(); } const u = seg > 1e-5 ? Math.min(1, (D0 - acc) / seg) : 0, j = ((pi % HN) + HN) % HN * 7, o = (K0 - i) * 4, far = Math.min(1, D0 / 70), ux = hx[j + 3], uy = hx[j + 4], uz = hx[j + 5]; const tx = px - nx, tz = pz - nz, tl = Math.hypot(tx, tz) || 1, sx = tz / tl, sz = -tx / tl, sw = far * (6.5 * Math.sin(D0 * .036 - t * .5) + 1.6 * Math.sin(D0 * .09 + t * .8)), dn = sink * (1 - Math.exp(-D0 / 13)) - far * 1.5 * Math.sin(D0 * .056 + t * .62);
      let X = lerp(px, nx, u) + sx * sw - ux * dn, Y = lerp(py, ny, u) - uy * dn, Z = lerp(pz, nz, u) + sz * sw - uz * dn; if (hov > .002) { const g = Rc * (.72 + .28 * ss(0, 10, D0)) + D0 * (.050 + .012 * w); th -= (D0 - cD) / g; cD = D0; const cx = chest.x + Math.cos(th) * g, cy = chest.y - 2.6 - D0 * .012 + 1.3 * Math.sin(th + t * .31) * Math.min(1.5, g / 12), cz = chest.z + Math.sin(th) * g, e = hov * (1 - hovS), b = hov * hovS; X = X * (1 - hov) + cx * e + (chest.x - dir.x * D0 - ux * dn) * b; Y = Y * (1 - hov) + cy * e + (chest.y - dir.y * D0 * .6 - dn) * b; Z = Z * (1 - hov) + cz * e + (chest.z - dir.z * D0 - uz * dn) * b; }
      d[o] = X; d[o + 1] = Y; d[o + 2] = Z; d[o + 3] = D0; const e = o + KN * 4; d[e] = ux; d[e + 1] = uy + .9; d[e + 2] = uz; }
    for (let i = 1; i < KN - K0; i++) { const o = (K0 + i) * 4, u = i / 60, e = o + KN * 4; if (inS) { dirAt(t - Math.min(u, 1) * lag, dO); const R = u * fDist, b = Math.sin(Math.min(1, u) * 3.1416) * fDist * .018, L = Math.hypot(dO[0], dO[1], dO[2]) || 1; const v = Math.min(1, u), g = v * v * (3 - 2 * v), h = Math.sin(3.1416 * Math.max(0, (v - .5) / .5)); d[o] = chest.x + dO[0] / L * R + hOff.x * g + hArc.x * h; d[o + 1] = chest.y + dO[1] / L * R + b + hOff.y * g + hArc.y * h; d[o + 2] = chest.z + dO[2] / L * R + hOff.z * g + hArc.z * h; } else { // 前面引路的一段：跟着准星走，越远越慢半拍，一转头就甩成弧；左右按镜头的上方向摆，侧身时不翻上天
        const D0 = i * Dh, k = 1 - hov, a = orb + D0 / Rc * .8, g = Rc * .72, c = Math.min(1, i / 5); dirAt(t - u * .3, dO); d[o] = lead.x + dO[0] * D0 * k + Math.cos(a) * g * hov; d[o + 1] = lead.y + dO[1] * D0 * k - 2.6 * hov; d[o + 2] = lead.z + dO[2] * D0 * k + Math.sin(a) * g * hov; d[e] = lerp(up.x, camU.x, c); d[e + 1] = lerp(up.y + .9, camU.y, c); d[e + 2] = lerp(up.z, camU.z, c); continue; } d[e] = up.x; d[e + 1] = up.y + .15; d[e + 2] = up.z; }
    if (inS) front.set(d[(K0 + 60) * 4], d[(K0 + 60) * 4 + 1], d[(K0 + 60) * 4 + 2]); else front.lerp(s.target, 1 - Math.exp(-dt * 6)); if (first) front.copy(s.target); dh.set([front.x, front.y, front.z], a7 + 4);
    for (let i = 0; i < KF; i++) { dirAt(t - Math.max(0, i - 1) * .012, dO); const o = (KN * 2 + i) * 4; d[o] = dO[3]; d[o + 1] = dO[4]; d[o + 2] = dO[5]; } pa.needsUpdate = true;
    for (let i = 0; i < PN; i++) { const k = inS ? K0 + i / (PN - 1) * 60 : K0 - i * 4, a = Math.floor(k), u = k - a, o = a * 4; for (let c = 0; c < 3; c++) path[i * 3 + c] = u ? lerp(d[o + c], d[o + 4 + c], u) : d[o + c]; }
    S.uHm.value = hm; wn += ((s.home && (inS || mode === 'recall') ? 1 : 0) - wn) * (1 - Math.exp(-dt * 8)); D.uWin.value.set(s.target.x, s.target.y, s.target.z, wn);
    // 参数
    const G = s.giant; S.uHe.value[0].copy(chest); S.uDi.value[0].copy(dir); S.uTg.value[0].copy(inS ? front : s.target); S.uCm.value[0].copy(cam.position); if (G) { S.uGp.value[0].copy(G.pos); S.uGq.value[0].set(G.quat.x, G.quat.y, G.quat.z, G.quat.w); S.uGl.value[0] = G.len || 200; } S.uPs.value[0].set(Dr, Dh, inS ? fDist : 1, Lr);
    S.uCv.value[0].copy(camF); S.uHv.value = hov; if (s.ray && hov > .02) for (let j = 0, R = S.uRd.value; j < 8; j++) { const i = rdI++ % 48, a = i / 48 * 6.28319; tmp.set(Math.cos(a), 0, Math.sin(a)); R[i] += (Math.min(95, s.ray(tm2.copy(chest).setY(chest.y - 3.6), tmp, 95)) - R[i]) * .6; } /* 四周多远碰到石头 */ gd += ((mode === 'wheel' ? 1 : 0) - gd) * (1 - Math.exp(-dt * 4)); const Fw = lerp(lerp(26 + 88 * w, 3 + 7 * w, hov), -9, gd) /* 举轮时河退到身后，把画面让给剑轮 */, LF = Lr + Fw, near = Math.min(1, HI / Math.max(1, n)), wOn = mode === 'wheel', sTop = Math.min(Fw, near * LF - 13); slow += ((wOn ? 0 : 1) - slow) * (1 - Math.exp(-dt * 8));
    const fv = (6 + spd * .13) * (1 - hov) * slow; fl = fr(fl + fv * dt / LF); const q00 = Math.max(0, (Fw - sTop) / LF), i0 = mode === 'river' || wOn || inS || mode === 'recall' ? Math.floor(fr(q00 + fl) * n) : 0; S.uFl.value.set(fl, fv, q00, 0); D.uNn.value = n;
    S.uRv.value.set(6.6 * w + .5, 1.5 * w + .35, Fw, 3.1 * w + .75); S.uSt.value.x = 2.1 * Math.pow(n / 1e4 * Math.min(1, 260 / aim), .45) + .3; S.uSt.value.z = 9.5 * Math.pow(n / 1e4, .3) * Math.min(1, .35 + aim / 260) * (1 + .45 * hm); S.uSt.value.w = 1.05;
    // 剑轮：借主角身边的几十把；挡下一击或顶着目光时，朝那一边开花
    { const r = Math.pow(n / 1e4, .16), n1 = Math.min(n, Math.round(20 * r)), n2 = Math.min(n, n1 + Math.round(13 * r)), np = Math.min(n, n2 + 42); if (!wOn || t === t0 || wB > n - np - 8) wB = wOn && wB <= n - np - 8 && t !== t0 ? wB : Math.max(0, Math.min(i0, n - np - 700)); S.uWr.value.set(n1, n2, np, wB); S.uWs.value.set(5.9 * r, 4.4 * r); api.wheelR = 5.9 * r + .9;
      const b = s.block?.k || 0, bn = wOn ? s.burn || 0 : 0, o = S.uOp.value, bd = S.uBd.value; S.uBn.value += (bn - S.uBn.value) * (1 - Math.exp(-dt * 7)); if (b > bk0 + .05) bd.copy(s.block.dir).normalize(); bk0 = b; const to = wOn ? ss(0, .5, b) : 0; o[0] += (to - o[0]) * (1 - Math.exp(-dt * (to > o[0] ? 38 : 16))); if (o[0] < .004) o[0] = 0; }
    S.uI0.value = wOn ? wB : i0; mHi.material.uniforms.uBase.value = S.uI0.value; mLo.material.uniforms.uBase.value = S.uI0.value + Math.min(HI, n); const gr = 26 + 56 * Math.pow(n / 1e4, .5); S.uGa.value.set(gr / Math.sqrt(n + 7), gr, 17, 34 + 56 * Math.pow(n / 1e4, .4)); S.uNp.value = place ? n : S.uN.value; S.uSh.value = Math.floor(Math.random() * Math.min(HI, Math.max(1, n))); S.uN.value = n;
    if ((mode === 'giant' || mode === 'gather') && n && (gBuilt < 0 || Math.abs(gBuilt - n) > n * .02 || n > gBuilt)) giant(n);
    if (first) { for (const k of ['uHe', 'uDi', 'uTg', 'uGp', 'uCm', 'uCv', 'uPs']) S[k].value[1].copy(S[k].value[0]); S.uGq.value[1].copy(S.uGq.value[0]); S.uGl.value[1] = S.uGl.value[0]; pb.image.data.set(d); pb.needsUpdate = true; first = false; }
    S.uPa.value = pa; S.uPb.value = pb; S.uPlace.value = place ? 1 : 0; place = false; if (asks.length) resolve(); if (queue.length) flush();
    const c = cur.textures; S.tA.value = c[0]; S.tB.value = c[1]; S.tC.value = c[2]; S.tD.value = c[3]; const ut = U.uDt.value; U.uDt.value = dt; E.pass(sim, prv); U.uDt.value = ut; [cur, prv] = [prv, cur];
    const a = cur.textures, b = prv.textures; D.tA.value = a[0]; D.tB.value = a[1]; D.tC.value = a[2]; D.tD.value = a[3]; D.tA1.value = b[0]; D.tB1.value = b[1]; D.tC1.value = b[2]; D.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / U.uRes.value.y; D.uPow.value = s.power ?? 1; { const z = tm2.copy(chest).sub(cam.position).dot(camF); D.uHs.value.set(chest.x, chest.y, chest.z, z > 1.2 && z < 40 ? 1 : 0); }
    mHi.geometry.instanceCount = Math.min(HI, n); mLo.geometry.instanceCount = Math.max(0, n - HI); mLo.visible = n > HI; mode === 'giant' ? mLo.layers.enable(2) : mLo.layers.disable(2); mHi.visible = n > 0; trail.geometry.instanceCount = n; trail.visible = n > 0; trail.material.uniforms.uKp.value = Math.min(.3, Math.max(.11, 260 / Math.max(1, n))); trail.material.uniforms.uAx.value.copy(dir); trail.material.uniforms.uCe.value.copy(chest); D.uVe.value.copy(s.vel); mGr.geometry.instanceCount = gN; mGr.visible = gN > 0;
    const ev = t < evEnd; dust.visible = beam.visible = ev; dust.geometry.instanceCount = beam.geometry.instanceCount = evTop; if (!ev) evI = evTop = 0; const lo_ = t < loEnd; shard.visible = motes.visible = lo_; shard.geometry.instanceCount = motes.geometry.instanceCount = loTop; if (!lo_) loI = loTop = 0;
    { const u = rib.material.uniforms, on = inS || mode === 'river', k = u.uK.value += ((on ? Math.min(1, n / 2500) * (inS ? 1.1 : .25 * (1 - hov)) : 0) - u.uK.value) * (1 - Math.exp(-dt * 5)); rib.visible = k > .01; if (inS) u.uR.value.set(K0 + 3, K0 + 60, S.uSt.value.x * .5, S.uSt.value.x * 1.5); else u.uR.value.set(6, K0 - 1, S.uRv.value.x, S.uRv.value.x); }
    great.update(dt, mode === 'giant' ? t - t0 : -1);
    // 点光：河上四处 / 阵心 / 巨剑沿身
    const I = (s.power ?? 1) * Math.min(1, .25 + n / 5e3); lights.forEach((L, i) => { let k = 1, R = 46; if (mode === 'giant' && G) { L.pos.set(0, 0, [.05, .35, .65, .92][i] * (G.len || 200)).applyQuaternion(tmp && q0.copy(G.quat)).add(G.pos); k = i ? 1.6 : .3; R = 150; } else if (mode === 'wheel') { L.pos.copy(chest).addScaledVector(dir, [2.5, -1.2, 5, 9][i]); k = i ? .4 : .9; R = 24; } else if (mode === 'gather') { L.pos.copy(chest); L.pos.y += 18; L.pos.x += [0, 50, -50, 0][i]; L.pos.z += [0, 0, 0, 55][i]; k = .8; R = 90; } else if (mode === 'idle') { L.pos.copy(chest); k = i ? 0 : .15; R = 12; } else { const j = inS ? [K0 - 1, K0 + 14, K0 + 38, K0 + 60][i] : K0 - Math.round([5 / Dr, K0 * .16, K0 * .42, K0 * .75][i]), o = j * 4; L.pos.set(d[o], d[o + 1] - (i ? 0 : .8), d[o + 2]); k = i ? 1 : .5; R = i ? 60 : 20; if (inS && i === 3) { k = 2; R = 90; } } L.color.set(.32, .68, 1).multiplyScalar(k * I * 3); L.radius = R; });
    const gt_ = t - glow0.t; if (gt_ < glow0.T + 2.6) { const L = lights[1]; L.pos.copy(glow0.p); L.pos.y += 5 * ss(1, 3, gt_); L.color.set(.4, .75, 1).multiplyScalar(9 * ss(.2, 1.2, gt_) * ss(glow0.T + 2.6, glow0.T + .9, gt_)); L.radius = 42; }
  }

  const rq = (n, tilt, o) => { // 剑尖朝下插进法线 n 的地面
    tmp.set(-n[0], -n[1], -n[2]).normalize(); tmp.x += (Math.random() - .5) * tilt; tmp.z += (Math.random() - .5) * tilt; tmp.normalize(); q0.setFromUnitVectors(tm2.set(0, 0, 1), tmp); const a = Math.random() * 3.1416; q0.multiply(new Q4().setFromAxisAngle(tm2, a)); return q0; };
  const api = {
    cap: CAP, get count() { return count; }, wheelR: 6.8 /* 剑轮看得见的外半径 */, path, pathN: PN, front, lights, cloudY: 66, update,
    set(n) { count = Math.min(CAP, Math.max(0, n | 0)); place = true; }, // 直接摆好 n 把（读档、试看）
    // 醒着的墓里有剑就先用它们，不够的在 p 附近现拔
    gain(n, p, spread = 6) { n = Math.min(n | 0, CAP - count); if (n > 0) asks.push({ a: count, n, p: p.clone(), spread }); count += Math.max(0, n); return n; },
    lose(n) { n = Math.min(n | 0, count); for (let i = 0; i < n; i++) { const j = loI++ % LN; loA.array[j] = count - 1 - i; loTop = Math.min(LN, Math.max(loTop, j + 1)); } if (n) loA.needsUpdate = true; count -= n; loEnd = now() + 2.4; return n; },
    graves: {
      add(id, pts, n) { const a = gN, L = []; n = Math.min(n, CAP - gN); for (let i = 0; i < n; i++) { const P = pts[i % pts.length], N = P.n ? (P.n.isVector3 ? P.n.toArray() : P.n) : [0, 1, 0], b = P.p.isVector3 ? P.p.toArray() : P.p, k = i < pts.length ? 0 : .8, q = rq(N, .75), up = tm2.set(0, 0, -1).applyQuaternion(q), e = .12 + .3 * Math.random(), p = [b[0] + (Math.random() - .5) * k + up.x * e, b[1] + up.y * e, b[2] + (Math.random() - .5) * k + up.z * e], j = gN + i; gA.array.set([...p, j], j * 4); gQ.array.set([q.x, q.y, q.z, q.w], j * 4); gT.array[j] = 1e9; L.push({ j, p, q: [q.x, q.y, q.z, q.w], n: N, u: [up.x, up.y, up.z] }); } gN += n; gA.needsUpdate = gQ.needsUpdate = gT.needsUpdate = true; yards.set(id, L); },
      beam(id, on) { let i = bm.get(id); if (i === undefined) { i = bm.size; if (i >= BN) return; bm.set(id, i); const L = yards.get(id) || [], c = tmp.set(0, 0, 0); for (const s of L) c.add(tm2.set(...s.p)); if (L.length) c.divideScalar(L.length); bP.array.set([c.x, c.y, c.z, id * 3.7], i * 4); bP.needsUpdate = true; } bS.array[i * 2] = on; bS.array[i * 2 + 1] = 0; bS.needsUpdate = true; },
      // 从 from（默认主角）最近的一把开始，一圈圈亮起来；随后的 gain 把它们拔走
      wake(id, from = chest) { const L = yards.get(id); if (!L) return 0; const t = now(), K = L.length; for (const s of L) s.d = Math.hypot(s.p[0] - from.x, s.p[1] - from.y, s.p[2] - from.z); L.sort((a, b) => a.d - b.d); const d0 = L[0].d, sp = (L[K - 1].d - d0) || 1, T = Math.min(2.4, .5 + sp * .05); for (const s of L) { s.t = t + .95 + Math.pow((s.d - d0) / sp, .8) * T + Math.random() * .12; gT.array[s.j] = s.t; pool.push(s); } { const i = bm.get(id); if (i !== undefined) { bS.array[i * 2 + 1] = t; bS.needsUpdate = true; } } glow0.t = t; glow0.T = T; glow0.p.set(0, 0, 0); for (const s of L) glow0.p.add(tmp.set(s.p[0], s.p[1] + 2.2, s.p[2])); glow0.p.divideScalar(K); gT.needsUpdate = true; yards.delete(id); return K; },
    },
    parts: { mHi, mLo, trail, rib, great: great.mesh }, info: { hi: hi.tris, lo: lo.tris, hv: hi.n, lv: lo.n },
  };
  giant(CAP); giant(CAP - 1); gBuilt = -1; // 先算两遍，免得第一次放大招时卡一下
  return api;
}
