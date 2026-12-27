// 天亮以后的水：群山的泉眼一起醒来，瀑布顺着真山面往下摔，砸在台上碎开，落进云里炸成雾
// 每一股先在山面上走一遍（重力、撞击、沿台面滑），记下位置和落下的时间；水纹画在「落了多久」上，越往下越快、丝越长
import { THREE as T, glow } from '../gfx/engine.js'; import { Sky } from './mood.js'; import { Cloud } from './sky.js';
const f = value => ({ value }), V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), { sin, cos, min, max, abs, hypot, exp, ceil, round } = Math, cl = (x, a = 0, b = 1) => min(b, max(a, x)), TAU = Math.PI * 2;
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// 泉眼：石面上一点、水面宽、朝外的方位(度)。mist 是脚下水雾的大小
export const SPRINGS = [
  [40, 513, -85, 48, 155, 1.6],     // 钟山正面，结尾平台一抬头就是
  [-88, 449, -8, 34, -95, 1.3],     // 钟山西面
  [370, 268, -1000, 24, 101, 1.2],  // 平台右手边的崖沟，背着太阳看有虹
  [-407, 384, -712, 34, 40, 1.4], [-625, 391, -662, 22, 60, 1], // 西北双峰
  [369, 592, -74, 28, -70, 1.3], [402, 620, -115, 13, -158, 1], // 悬空的大岛，水落进六百米下的云里
  [-124, 348, -373, 32, 145, 1.3],  // 开满桃花的小岛
  [285, 284, 266, 12, -1, 1], [497, 246, 461, 12, -50, .9], [-648, 324, 343, 16, 150, 1], [-606, 210, 3, 13, 95, .9], [483, 221, 1276, 14, -144, .9], [995, 205, -141, 12, -99, .9], [1149, 225, -333, 14, -112, 1],
];
const NV = 72, EDGE = 1.45, G = 9.8, FOOT = 26;
// 一股水从 p 出去，走到云里为止
function run(world, p, out, side, fan) {
  const v = out.clone().multiplyScalar(3.2).addScaledVector(side, fan), n = V(), d = V(), tr = [], dt = .1; let t = 0, s = 0, air = 0, foam = 0, stall = 0; p = p.clone(); const put = () => tr.push([p.x, p.y, p.z, t, s, foam, air]); put();
  for (let i = 0; i < 420 && p.y > -48; i++) {
    v.y -= G * dt; const sp = v.length(); if (sp > 38) v.multiplyScalar(1 - .12 * (sp - 38) / sp); d.copy(v); const L = d.length() * dt; d.normalize(); const h = world.ray(p, d, L + .5); air += dt; foam *= .93; let k = 0;
    if (h < L + .5) { p.addScaledVector(d, max(h - .45, 0)); world.normal(p, n); if (n.dot(d) > 0) n.negate(); k = -v.dot(n); v.addScaledVector(n, k * 1.12); v.multiplyScalar(n.y > .5 ? .72 : .93); if (n.y > .4) v.addScaledVector(out, 1.6); v.addScaledVector(side, -v.dot(side) * .4); p.addScaledVector(n, .25); foam = max(foam, cl((k - 4) / 16)); air = 0; }
    else p.addScaledVector(v, dt);
    t += dt; const q = tr.at(-1), dy = q[1] - p.y; s += max(0, dy) + .3 * hypot(p.x - q[0], p.z - q[2]); if (abs(dy) < .15) { if (++stall > 9) { stall = 0; p.addScaledVector(out, 1.6); p.y += .4; } } else stall = 0; put();
  }
  return tr;
}
function trace(world, spec, id) {
  const [x, y, z, w, deg, mist = 1] = spec, a = deg * Math.PI / 180, out = V(sin(a), 0, cos(a)), side = V(cos(a), 0, -sin(a)), R = rng(id * 17 + 5), nu = cl(ceil(w / 1.5), 8, 30), cols = [], o = V(), d = out.clone().negate();
  for (let i = 0; i <= nu; i++) { const u = (i / nu * 2 - 1) * EDGE; o.set(x, y, z).addScaledVector(side, u * w * .5).addScaledVector(out, 26); let h = world.ray(o, d, 60); if (h > 60) h = 26; o.addScaledVector(d, h - .5); cols.push({ u, tr: run(world, o, out, side, u * .9) }); }
  // 各股按落差重新取样，横着能连成一张帘子
  const end = cols.map(c => c.tr.at(-1)[4]).sort((a, b) => a - b)[nu >> 1], N = (nu + 1) * (NV + 1), P = new Float32Array(N * 3), A = new Float32Array(N * 4), B = new Float32Array(N * 4), at = (i, j) => i * (NV + 1) + j;
  cols.forEach(({ u, tr }, i) => { let k = 0; for (let j = 0; j <= NV; j++) { const s = end * Math.pow(j / NV, 1.12); while (k < tr.length - 2 && tr[k + 1][4] < s) k++; const a = tr[k], b = tr[k + 1], q = cl((s - a[4]) / max(b[4] - a[4], 1e-3)), m = c => a[c] + (b[c] - a[c]) * q, e = at(i, j); P.set([m(0), m(1), m(2)], e * 3); A.set([u * w * .5, s, m(3), u], e * 4); B.set([m(5), exp(-m(6) * 1.6), 0, id * .37], e * 4); } });
  for (let r = 0; r < 2; r++) { const q = P.slice(), a = A.slice(), b = B.slice(); for (let i = 0; i <= nu; i++) for (let j = 1; j <= NV; j++) { const e = at(i, j), l = at(max(i - 1, 0), j), g = at(min(i + 1, nu), j), up = at(i, j - 1), dn = at(i, min(j + 1, NV)); for (let c = 0; c < 3; c++) P[e * 3 + c] = q[e * 3 + c] * .4 + (q[l * 3 + c] + q[g * 3 + c] + q[up * 3 + c] + q[dn * 3 + c]) * .15; A[e * 4 + 2] = a[e * 4 + 2] * .4 + (a[l * 4 + 2] + a[g * 4 + 2]) * .3; B[e * 4] = b[e * 4] * .4 + (b[l * 4] + b[g * 4] + b[up * 4] + b[dn * 4]) * .15; } }
  // 相邻两股一前一后差得远，中间就裂开
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= NV; j++) { const e = at(i, j), g = at(min(i + 1, nu), j), l = at(max(i - 1, 0), j), away = q => abs((P[e * 3] - P[q * 3]) * out.x + (P[e * 3 + 2] - P[q * 3 + 2]) * out.z), gap = max(away(g), away(l)); B[e * 4 + 2] = cl(gap / (w * EDGE / nu) / 5 - .8); for (let c = 0; c < 3; c++) P[e * 3 + c] += [out.x, .15, out.z][c] * (.5 + 1.1 * B[e * 4 + 1]); }
  const ix = []; for (let i = 0; i < nu; i++) for (let j = 0; j < NV; j++) { const e = at(i, j), g = at(i + 1, j); ix.push(e, e + 1, g + 1, e, g + 1, g); }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('aA', new T.BufferAttribute(A, 4)); geo.setAttribute('aB', new T.BufferAttribute(B, 4)); geo.setIndex(ix); geo.computeVertexNormals(); geo.computeBoundingSphere();
  { const n = geo.attributes.normal; let s = 0; for (let i = 0; i < n.count; i++) s += n.getX(i) * out.x + n.getZ(i) * out.z; if (s < 0) for (let i = 0; i < n.array.length; i++) n.array[i] *= -1; }
  // 雾：砸得重的地方各一团，脚下一圈
  const puffs = [], row = j => { let X = 0, Y = 0, Z = 0, F = 0, n = 0; for (let i = 0; i <= nu; i++) { if (abs(cols[i].u) > 1) continue; const e = at(i, j); X += P[e * 3]; Y += P[e * 3 + 1]; Z += P[e * 3 + 2]; F = max(F, B[e * 4]); n++; } return [X / n, Y / n, Z / n, F]; };
  let last = -99, foot = row(NV); for (let j = 2; j < NV; j++) { const q = row(j), nx = row(min(j + 1, NV)); if (q[1] > FOOT) foot = q; if (q[3] > .3 && q[3] >= nx[3] && last < j - 5 && q[1] > 60) { last = j; for (let k = 0; k < 2; k++) puffs.push([q[0] + out.x * 3 + side.x * (R() - .5) * w * .7, q[1] + 2, q[2] + out.z * 3 + side.z * (R() - .5) * w * .7, (5 + w * .42) * (.8 + .5 * R()) * (.6 + .6 * q[3]), R(), .55 * q[3], 6 + 5 * R(), 0]); } }
  const S = (9 + w * .55) * mist; for (let k = 0; k < 9; k++) { const a = R() * TAU, r = Math.sqrt(R()); puffs.push([foot[0] + out.x * S * .4 + cos(a) * r * S * 1.1, 8 + R() * S * .5, foot[2] + out.z * S * .4 + sin(a) * r * S * 1.1, S * (.8 + .7 * R()), R(), .8, S * (.5 + .9 * R()), 0]); }
  return { geo, puffs, foot: { x: foot[0] + out.x * S * .3, z: foot[2] + out.z * S * .3, r: S }, w, P, A, nu, end: A[at(nu >> 1, NV) * 4 + 2], out };
}
const LIB = /* glsl */`
uniform sampler2D grain; uniform vec4 uFlow, uHero; // uFlow: 醒了多久、浓淡
// 虹：背着太阳看，离影子四十来度的一圈，外红内紫；圈里头比圈外亮一点
vec3 bow(vec3 d){ float a=acos(clamp(-dot(d,uKeyDir),-1.,1.))*57.2958; vec3 q=(vec3(a)-vec3(42.6,41.,39.4))/vec3(.95,.9,.95), r=(vec3(a)-vec3(50.2,51.7,53.3))/1.3; return exp(-q*q)*vec3(1.,.82,1.05)+.22*exp(-r*r)+vec3(.05)*smoothstep(42.,38.,a); }
float hgw(float c,float g){ float g2=g*g; return (1.-g2)/pow(1.+g2-2.*g*c,1.5)*.0796; }
`;
// 远处的山用粗网格，石面会鼓出来几米，水面让开这么多；云照原样挡
const HIDE = /* glsl */`
float behind(float vz,float slack){ vec2 uv=gl_FragCoord.xy/uRes; float z=linZ(texture(tDepth,uv).r); if(z<vz-slack-.9) return 0.; float cd=texture(tCloudD,uv).r, ct=texture(tCloud,uv).a; return sat((z-vz+slack)/.9+.5)*mix(1.,ct,smoothstep(cd*.75,cd*1.15+4.,vz)); }
`;
const sheetV = /* glsl */`
in vec4 aA, aB; out vec3 vP, vN; out vec4 vA, vB; uniform vec3 uWind;
void main(){ vec3 p=position; float fr=1.-aB.y; // 腾空的那一段随风摆
  p+=normal*fr*(.7*sin(aA.x*.31+aA.z*2.1-uTime*2.3+aB.w*9.)+.35*sin(aA.x*.9-uTime*4.1+aA.z*5.)); p+=uWind*fr*.35*sin(uTime*.6+aA.z*.8+aB.w*5.);
  vP=p; vN=normal; vA=aA; vB=aB; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const sheetF = LIB + HIDE + /* glsl */`
in vec3 vP, vN; in vec4 vA, vB;
void main(){
  float x=vA.x, s=vA.y, t=vA.z-uTime, u=abs(vA.w), seed=vB.w, foam=vB.x, stick=vB.y; if(vA.z>uFlow.x) discard;
  vec3 v=vP-uCam; float z=length(v); vec3 d=v/z;
  // 石唇的缺口定下哪里厚哪里薄，这个不动；水团在上面往下跑
  float strand=texture(grain,vec2(x*.043+seed,s*.0021+seed*.7)).r, thin=texture(grain,vec2(x*.11+seed*3.,s*.0052)).b;
  vec2 w=(texture(grain,vec2(x*.05+seed,t*.31)).rg-.5)*(.05+.10*(1.-stick));
  vec4 c1=texture(grain,vec2(x*.047+seed,t*.135)+w), c2=texture(grain,vec2(x*.17+seed*2.,t*.23)+w*1.7), c3=texture(grain,vec2(x*.52,t*.19)+w*2.6);
  float body=.52*strand+.20*thin+.62*(c1.b-.42)+.42*(c2.g-.5)+.20*(c3.g-.5)+.22*foam;
  float rim=u+.55*(strand-.5)+.42*(c2.r-.5)+.16*(c3.b-.5), th=.30+.55*smoothstep(.70,1.12,rim)-.05+.8*vB.z;
  float a=smoothstep(th,th+.21,body), core=smoothstep(th+.06,th+.5,body); a*=mix(.62,1.,sat(core*1.6+foam))*(.80+.35*c3.r);
  a*=smoothstep(-4.,2.,s-.0)*smoothstep(0.,1.6,uFlow.x-vA.z);
  // 人从水里穿过去，水在他身下分开
  { vec3 q=vP-uHero.xyz; q.y*=q.y>0.?1.:.22; float r=length(q), k=smoothstep(1.4,3.4+1.6*c2.g,r); foam+=(1.-k)*.0+smoothstep(6.5,3.,r)*k; a=max(a*k,smoothstep(6.,3.2,r)*k*.8*c2.b); }
  float wet=smoothstep(1.42,.9,u+.5*(strand-.5)+.25*(c2.r-.5))*stick*.52*smoothstep(0.,3.,uFlow.x-vA.z);
  float cut=behind(1./gl_FragCoord.w,min(z*.02,12.))*uFlow.y; a*=cut; wet*=cut; if(a+wet<.004) discard;
  vec3 N=normalize(vN+vec3(c2.r-.5,c1.g-.5,c2.g-.5)*.9); float sh=keyShadow1(vP+normalize(vN)*4.), mu=dot(d,uKeyDir), nl=dot(N,uKeyDir); vec3 K=uKeyCol*sh;
  float white=sat(.12+.75*core+.45*foam+1.1*(c2.b-.45)+.9*(c3.g-.5)+.5*(c1.b-.45));
  vec3 c=(uAmbUp*.62+uAmbHor*.38)*mix(vec3(.42,.60,.70),vec3(.96),white);
  c+=K*mix(vec3(.07),vec3(.24),white*white)*sat(nl*.62+.38);
  c+=K*(1.-.62*core)*(hgw(mu,.78)*.62+hgw(mu,.3)*.35);                           // 逆光：薄处透亮，厚处发暗
  c+=K*smoothstep(.60,.78,c3.g+.25*(c2.b-.5))*(.05+.35*pow(sat(mu),4.)+.10*sat(nl))*smoothstep(260.,40.,z);
  c+=uKeyCol*sh*bow(d)*.10;
  float fg=fogAmt(uCam,vP); c=mix(c,fogColor(d),fg); o=vec4(c*a,a+(1.-a)*wet); }`;
const mistV = /* glsl */`
in vec4 aP, aQ; out vec2 st; out vec4 vQ; out vec3 vP, vC; uniform vec3 uWind; uniform vec4 uFlow;
void main(){ float life=fract(uTime/(7.+6.*fract(aQ.x*7.3))+aQ.x), a=smoothstep(0.,.25,life)*smoothstep(1.,.45,life), R=aP.w*(.62+.75*life); vec3 c=aP.xyz+vec3(0.,aQ.z*life*(1.4-life),0.)+uWind*life*4.;
  vec4 v=viewMatrix*vec4(c,1.); st=position.xy; v.xyz+=normalize(-v.xyz)*min(R*.4,-v.z*.3); v.xy+=st*R; vP=(inverse(viewMatrix)*v).xyz; vC=c; vQ=vec4(aQ.x*17.,a*aQ.y,R,aQ.w); gl_Position=projectionMatrix*v; }`;
const mistF = LIB + /* glsl */`
in vec2 st; in vec4 vQ; in vec3 vP, vC;
void main(){ float r=dot(st,st); if(r>1.) discard; float z=1./gl_FragCoord.w; vec2 q=st*.17+vec2(vQ.x,vQ.x*.61-uTime*.012); vec4 n=texture(grain,q), m=texture(grain,q*2.7+n.rg*.12+vec2(0.,-uTime*.02));
  float den=smoothstep(.30,.86,n.r*.55+n.b*.35+(m.b-.45)*.5+.22*(1.-r)), a=den*(1.-r)*(1.-r*.5)*vQ.y*uFlow.y*.62; a*=occl(z,vQ.z*.35)*smoothstep(vQ.z*.25,vQ.z*1.1,z); if(a<.003) discard;
  vec3 d=normalize(vP-uCam); float mu=dot(d,uKeyDir), sh=.5*(keyShadow1(vC+uKeyDir*vQ.z*.5)+keyShadow1(vP+uKeyDir*5.)); vec3 K=uKeyCol*sh;
  float up=st.y*.5+.5+.5*(m.r-.5); vec3 c=mix(uAmbHor*.5+uAmbUp*.2,uAmbUp*.62+uAmbHor*.4,up)+K*(.085*(.45+.9*up)+hgw(mu,.72)*.42*(1.-.5*den))+uKeyCol*sh*bow(d)*.42;
  c=mix(c,fogColor(d),fogAmt(uCam,vP)); o=vec4(c*a,a); }`;
export function createWater(ctx, falls = []) {
  const world = ctx.world, specs = [...SPRINGS, ...falls.map(({ top, w, yaw }) => [...top, w * 2.8, yaw * 180 / Math.PI, .8])], L = []; const uFlow = f(new T.Vector4(0, 0, 0, 0)), uHero = f(new T.Vector4(0, -1e5, 0, 0)), un = { grain: f(ctx.air.tN2), uFlow, uHero };
  const mS = glow({ vert: sheetV, frag: sheetF, uniforms: un, blend: 'alpha', light: true }), mM = glow({ vert: mistV, frag: mistF, uniforms: un, blend: 'alpha', light: true }), quad = new T.PlaneGeometry(2, 2), group = new T.Group(); group.visible = false; ctx.fx.add(group);
  let ready = false, age = 0; const seat = new T.Mesh(quad, mS), seat2 = new T.Mesh(quad, mM); seat.visible = seat2.visible = false; group.add(seat, seat2);
  function build() { { const i = L.length, s = specs[i]; const F = trace(world, s, i + 1), n = F.puffs.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4); F.puffs.forEach((p, k) => { a.set(p.slice(0, 4), k * 4); b.set(p.slice(4), k * 4); }); const g = new T.InstancedBufferGeometry(); g.index = quad.index; g.attributes = { ...quad.attributes }; g.setAttribute('aP', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('aQ', new T.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
      F.sheet = new T.Mesh(F.geo, mS); F.mist = new T.Mesh(g, mM); g.boundingSphere = F.geo.boundingSphere.clone(); g.boundingSphere.radius += F.foot.r * 2.5; group.add(F.sheet, F.mist); L.push(F); } if (L.length === specs.length) { mounds(); ready = true; } } // 一帧走一股，四毫秒
  // 脚下的云被砸得拱起来：给云海一张低分辨率的高度图
  function mounds() { const S = 1024, W = 7200, d = new Uint8Array(S * S), cx = 0, cz = 0; for (const { foot: q } of L) { const R = q.r * 2.3, i0 = round((q.x - cx) / W * S + S / 2), j0 = round((q.z - cz) / W * S + S / 2), k = ceil(R / W * S) + 1; for (let j = j0 - k; j <= j0 + k; j++) for (let i = i0 - k; i <= i0 + k; i++) { if (i < 0 || j < 0 || i >= S || j >= S) continue; const r = hypot((i + .5 - S / 2) / S * W + cx - q.x, (j + .5 - S / 2) / S * W + cz - q.z) / R, h = r < 1 ? (1 - r * r) ** 2 * cl(q.r / 26, .35, 1) : 0; d[j * S + i] = max(d[j * S + i], h * 255); } } const t = new T.DataTexture(d, S, S, T.RedFormat); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; Cloud.tPeak.value = t; }
  const out = { list: L, group, update(dt, t, hero, vel) {
    const sun = Sky.uSun.value, k = cl((sun - .3) / .5), on = k > 0 && ctx.U.uSpring.value > .15; if (!on) { group.visible = false; age = 0; uFlow.value.y = 0; Cloud.uPeakP.value.w = 0; return; }
    if (!ready) build(); age += dt; group.visible = true; uFlow.value.set(age * 1.7, k, 0, 0); uHero.value.set(hero.x, hero.y, hero.z, 0); Cloud.uPeakP.value.set(0, 0, 1 / 7200, k * cl(age / 14));
    const c = ctx.cam.position; for (const F of L) { const b = F.geo.boundingSphere, q = hypot(b.center.x - c.x, b.center.z - c.z); F.sheet.renderOrder = -3 - q * 1e-5; F.mist.renderOrder = F.sheet.renderOrder + 5e-6; }
  } };
  return out;
}
