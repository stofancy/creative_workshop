// 树和草：黄山松、桃花、灌木、垂藤、草、野花
// 近处：枝干真网格 + 每束针叶一个「小替身」（绕枝轴转向镜头，按夹角换 8 张烘好的图，不是十字插片）
// 中距：同一套骨架，束合并成团。远处：72 个角度的整树替身，带法线和深度，照样受光投影
import * as THREE from 'three'; import { U, mat, fs, RT } from '../gfx/engine.js'; import { COMMON, LIGHT } from '../gfx/glsl.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), f = v => ({ value: v }), UP = V(0, 1, 0), TAU = Math.PI * 2, cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const h1 = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = t => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), c = s(z - k), L = (p, q, t) => p + (q - p) * t; return L(L(L(h1(i, j, k), h1(i + 1, j, k), a), L(h1(i, j + 1, k), h1(i + 1, j + 1, k), a), b), L(L(h1(i, j, k + 1), h1(i + 1, j, k + 1), a), L(h1(i, j + 1, k + 1), h1(i + 1, j + 1, k + 1), a), b), c); };

// ───────── 骨架 ─────────
// 枝条 {p:点, r:半径, f:柔度, ph:相位, lv:级别}；叶束 {p,a:轴,s:长,f,ph,row:图集行,thr:开花先后}
const hd = az => V(Math.sin(az), 0, Math.cos(az));
class Plant {
  constructor(seed) { this.R = rng(seed); this.br = []; this.sh = []; }
  n(k = 1) { return (this.R() * 2 - 1) * k; }
  spline(pts, n, jit = 0) { const c = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal'), o = []; for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n); if (i > 1 && i < n) p.add(V(this.n(jit), this.n(jit * .5), this.n(jit))); o.push(p); } return o; }
  add(p, r, f, ph, lv) { const b = { p, r, f, ph, lv }; this.br.push(b); return b; }
  // 虬曲的一根：左右来回折，总方向不变
  walk(o, az, len, n, { up = () => 0, zig = .5, r0, r1 = .01, f0 = 0, f1 = 1, ph, lv }) {
    const p = [o.clone()], r = [r0], fl = [f0]; let sg = this.R() < .5 ? -1 : 1; for (let i = 1; i <= n; i++) { const s = i / n, a = az + sg * zig * (.45 + this.R() * .75) * (1 - s * .3); if (this.R() < .72) sg = -sg; const d = hd(a); d.y = up(s) + this.n(zig * .28); d.normalize(); p.push(p[i - 1].clone().addScaledVector(d, len / n)); r.push(r0 + (r1 - r0) * Math.pow(s, .72)); fl.push(f0 + (f1 - f0) * s); }
    return this.add(p, r, fl, ph, lv);
  }
  at(b, t) { const x = cl(t) * (b.p.length - 1), i = Math.min(b.p.length - 2, Math.floor(x)), k = x - i; return { p: b.p[i].clone().lerp(b.p[i + 1], k), d: b.p[i + 1].clone().sub(b.p[i]).normalize(), r: b.r[i] + (b.r[i + 1] - b.r[i]) * k, f: b.f[i] + (b.f[i + 1] - b.f[i]) * k }; }
}
const azOf = d => Math.atan2(d.x, d.z);
// 一层松云：主枝平着伸出去，两侧分叉，叉上再出小枝，针束朝外朝上
function limb(T, o, az, len, r0, { lift = .1, wide = 1, ph = T.R(), bare = .26, dens = 1, zig = .5 } = {}) {
  const b = T.walk(o, az, len, Math.max(5, Math.round(len * 1.5)), { up: s => lift * (1.7 - 2.1 * s) + (s > .8 ? .12 : 0), zig, r0, r1: .012, f0: .04, f1: .8, ph, lv: 1 });
  const side = Math.round(len * 3.1 * dens); let sg = T.R() < .5 ? -1 : 1;
  for (let i = 0; i <= side; i++) {
    const s = bare + (1 - bare) * i / side, q = T.at(b, s), tip = i === side; sg = -sg; const prof = Math.sqrt(cl(1 - Math.pow((s - .66) / .58, 2), .12)), L = (.5 + len * .3 * prof) * wide * (.8 + T.R() * .4);
    const c = T.walk(q.p, azOf(q.d) + (tip ? 0 : sg * (.75 + T.R() * .65)), tip ? .55 : L, tip ? 2 : 4, { up: t => .2 - .12 * t + T.n(.08), zig: .42, r0: Math.max(.02, q.r * .5), r1: .01, f0: q.f, f1: Math.min(1, q.f + .3), ph: ph + .07 * T.n(), lv: 2 });
    const m = Math.max(2, Math.round((tip ? .55 : L) / .2)); for (let j = 0; j <= m; j++) {
      const u = tip ? j / m : .3 + .7 * j / m, w = T.at(c, u), k = j & 1 ? 1 : -1, a = azOf(w.d) + (j === m ? 0 : k * (.5 + T.R() * .8)), l = .12 + T.R() * .24, e = V().copy(hd(a)); e.y = .28 + T.R() * .5; e.normalize(); const end = w.p.clone().addScaledVector(e, l);
      T.add([w.p, end], [.011, .006], [w.f, Math.min(1, w.f + .06)], ph, 3);
      const cnt = T.R() < .55 ? 3 : 2; for (let z = 0; z < cnt; z++) { const x = hd(a + (z - (cnt - 1) / 2) * 1.25 + T.n(.3)).multiplyScalar(.75 + T.n(.3)); x.y = .55 + T.R() * .75; x.normalize(); T.sh.push({ p: end.clone().addScaledVector(e, -.05).add(V(T.n(.09), T.n(.05), T.n(.09))), a: x, s: .3 + T.R() * .13, f: Math.min(1, w.f + .08), ph, row: T.R() < .5 ? 0 : 1, thr: 0 }); }
    }
  }
  return b;
}
function snag(T, q, az, L) { T.walk(q.p, az, L, 4, { up: () => .15 + T.n(.3), zig: .7, r0: q.r * .3, r1: .008, f0: 0, f1: .15, ph: 0, lv: 1 }); } // 枯枝
function roots(T, n, r0, wall) { // 根：平地上贴地游走、时隐时现；崖上沿岩面爬
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + T.n(.4), p = [], r = [], L = (1.1 + T.R() * 1.7) * Math.max(.75, r0 / .33), K = 8; let wob = 0, x = Math.cos(a) * r0 * .35, y = Math.sin(a) * r0 * .35; const sg = T.R() < .5 ? -1 : 1, ph = T.R() * 6;
    for (let k = 0; k <= K; k++) { const s = k / K, g = .1 * Math.sin(ph + s * 9) * (1 - s * .5); p.push(wall ? V(x, y * .95 - .1, .3 * Math.pow(1 - s, 2) - .16 * s + g * .8) : V(x, .62 * Math.pow(1 - s, 4.5) - .02 - .2 * s * s + g * .7, y)); r.push(r0 * (.13 + .42 * Math.pow(1 - s, 2.2)) * (1 - .5 * s)); wob = sg * Math.sin(ph + k * 1.1) * .75; x += Math.cos(a + wob) * L / K; y += Math.sin(a + wob) * L / K; }
    T.add(p, r, p.map(() => 0), T.R(), 1);
  }
}
function pine(seed, S) {
  const T = new Plant(seed), n = S.n || 20, p = T.spline(S.trunk, n, .1), r = p.map((_, i) => { const t = i / n; return S.r * (Math.pow(1 - t, .9) * .8 + .17) * (1 + .75 * Math.exp(-t * t * 260 - t * 6)) * (1 + T.n(.11)); });
  const b = T.add(p, r, p.map((_, i) => .04 * i / n), 0, 0); roots(T, S.wall ? 7 : 6, S.r, S.wall);
  for (const [t, az, len, lift = .1, wide = 1] of S.limbs) { const q = T.at(b, t); limb(T, q.p, az * Math.PI / 180 + T.n(.12), len * (1 + T.n(.06)), Math.max(.055, q.r * .52), { lift, wide, dens: S.dens || 1 }); }
  for (const [t, az, L] of S.snags || []) snag(T, T.at(b, t), az * Math.PI / 180, L); return T;
}
const PINES = [
  // 平顶伞松
  { r: .36, trunk: [[.1, -1.4, .1], [0, 0, 0], [.42, 1.5, .1], [.12, 3, -.38], [-.62, 4.5, -.05], [-.28, 5.9, .35], [.12, 6.7, .2]], limbs: [[.47, 82, 3.5, .02], [.55, 246, 4.4, .04], [.66, 338, 3.3, .06], [.7, 160, 3.7, .06], [.8, 58, 3.9, .1], [.84, 285, 4, .1], [.95, 10, 3.7, .1], [.97, 98, 4.1, .08], [.98, 175, 3.6, .1], [1, 236, 4, .1], [1, 315, 3.8, .1], [1, 60, 2.2, .24]], snags: [[.34, 200, 1.5], [.42, 20, 1]] },
  // 迎客松：从岩壁里探出来，长臂向外
  { r: .34, wall: 1, trunk: [[0, -.7, -2.2], [0, -.1, -.35], [.15, .5, 1], [.55, 1.7, 2.1], [.25, 3.2, 2.5], [-.45, 4.6, 3], [-.15, 5.6, 3.8]], limbs: [[.4, 24, 5.9, -.06, .85], [.5, 306, 4.6, 0], [.56, 96, 4.3, .02], [.68, 352, 5, .04], [.74, 250, 3.1, .08], [.82, 62, 3.6, .1], [.96, 335, 4.2, .08], [.98, 28, 4.3, .08], [1, 105, 3.3, .1], [1, 255, 3.2, .1], [1, 180, 2.2, .2]], snags: [[.33, 280, 1.4]] },
  // 风口的斜松：枝都被吹到一边
  { r: .3, trunk: [[-.3, -1.3, 0], [0, 0, 0], [.75, 1, .12], [1.3, 2.3, -.25], [2.3, 3.2, .1], [3, 4.4, .15], [3.9, 5, -.1]], limbs: [[.42, 60, 3.3, .03], [.5, 128, 3.7, .02], [.64, 82, 4.3, .02, .9], [.7, 200, 2.3, .1], [.78, 28, 3.2, .08], [.85, 140, 3.4, .08], [.96, 92, 4.6, .05], [.98, 45, 3.3, .1], [1, 145, 3.3, .1], [1, 275, 1.9, .16]], snags: [[.3, 250, 1.3], [.56, 255, 1]] },
  // 高松：林子里的，层多
  { r: .33, n: 18, dens: .95, trunk: [[0, -1.4, 0], [0, 0, 0], [.2, 2.2, .12], [-.12, 4.4, -.1], [.22, 6.6, .12], [0, 8.4, -.1], [.1, 9.7, 0]], limbs: [[.4, 40, 2.8, -.02], [.45, 200, 3, -.02], [.55, 300, 3.1, 0], [.58, 120, 2.9, 0], [.68, 20, 2.8, .04], [.71, 220, 2.8, .04], [.79, 130, 2.6, .06], [.82, 320, 2.7, .06], [.9, 60, 2.3, .1], [.92, 240, 2.3, .1], [.99, 0, 2, .2], [1, 125, 2.1, .2], [1, 245, 2, .2]], snags: [[.24, 90, 1.3], [.31, 260, 1.6]] },
];
// 桃：矮干早分叉，枝条折着往外往上，花贴着枝开
function peach(seed, S) {
  const T = new Plant(seed), p = T.spline(S.trunk, 7, .04), b = T.add(p, p.map((_, i) => S.r * (1 - .035 * i) * (1 + .45 * Math.exp(-i * 1.1))), p.map(() => 0), 0, 0); roots(T, 5, S.r * .9);
  const blos = (c, u0, step, ph) => { const L = c.p.reduce((s, q, i) => i ? s + q.distanceTo(c.p[i - 1]) : 0, 0), m = Math.max(1, Math.round(L / step)); for (let i = 0; i <= m; i++) { if (i < m && vn(i * .55 + ph * 90, c.p[0].x * 3, c.p[0].z * 3) < .3) continue; const w = T.at(c, u0 + (1 - u0) * i / m), a = w.d.clone().multiplyScalar(i === m ? 1 : .35).add(V(T.n(), T.n(.8) + .3, T.n())).normalize(); T.sh.push({ p: w.p.clone().add(V(T.n(.05), T.n(.05), T.n(.05))), a, s: .17 + T.R() * .13, f: w.f, ph, row: T.R() < .05 ? 5 : 3, thr: cl(.55 * vn(w.p.x * .8 + seed, w.p.y * .8, w.p.z * .8) + .45 * T.R()) }); } };
  const grow = (o, az, len, r, up, lv, f0, ph) => {
    const n = Math.max(3, Math.round(len * (lv < 2 ? 2.6 : 3.2))), c = T.walk(o, az, len, n, { up: s => up * (1 - .35 * s), zig: .62, r0: r, r1: r * .42, f0, f1: Math.min(1, f0 + .28), ph, lv }); if (lv >= 2) blos(c, lv === 2 ? .35 : .15, lv === 2 ? .17 : .125, ph);
    if (lv < 4) { const k = [0, 5, 5, 3][lv]; let sg = T.R() < .5 ? -1 : 1; for (let i = 0; i < k; i++) { sg = -sg; const q = T.at(c, .3 + .7 * (i + .6 * T.R()) / k); grow(q.p, azOf(q.d) + sg * (.55 + T.R() * .7), len * (.42 + T.R() * .22), Math.max(.007, q.r * .62), up * .7 + T.n(.42) + .12, lv + 1, q.f, ph + .04 * T.n()); } }
  };
  for (const [t, az, len, up] of S.limbs) { const q = T.at(b, t); grow(q.p, az * Math.PI / 180, len, q.r * .62, up, 1, .02, T.R()); } return T;
}
const PEACHES = [
  { r: .19, trunk: [[0, -1, 0], [0, 0, 0], [.22, .6, .08], [.08, 1.15, -.1], [.02, 1.55, .02]], limbs: [[.75, 30, 2.8, .7], [.86, 150, 2.9, .8], [.94, 265, 2.8, .95], [1, 340, 2.7, 1.7], [1, 95, 2.6, 2.1], [1, 215, 2.4, 2.8]] },
  { r: .21, trunk: [[-.1, -1, 0], [0, 0, 0], [.4, .45, 0], [.8, .95, .12], [.9, 1.5, 0]], limbs: [[.62, 80, 3.4, .45], [.8, 200, 2.6, .9], [.9, 10, 2.8, .8], [1, 120, 2.8, 1.5], [1, 280, 2.7, 1.8], [1, 30, 2.3, 2.7]] },
];
// 灌木：起伏的圆团，下半截埋进石缝
function shrub(seed, W) {
  const T = new Plant(seed); for (let i = 0; i < 9; i++) { const az = i / 9 * TAU + T.n(.3); T.walk(V(T.n(.2), -.2, T.n(.2)), az, 1.1 * W, 4, { up: s => .9 - .5 * s, zig: .5, r0: .035, r1: .008, f0: 0, f1: .5, ph: T.R(), lv: 1 }); }
  for (let i = 0; i < 430; i++) { const y = -.35 + 1.33 * T.R(), a = T.R() * TAU, q = Math.sqrt(1 - Math.min(1, y * y)), d = V(Math.cos(a) * q, y, Math.sin(a) * q), l = (.42 + .95 * Math.pow(vn(d.x * 2.4 + seed, d.y * 2.4 + 7, d.z * 2.4), 1.2) + (T.R() < .12 ? .2 : 0)) * (1 - .35 * Math.pow(T.R(), 2)), p = V(d.x * W * l, d.y * .92 * l + .1, d.z * W * l); T.sh.push({ p, a: d.clone().add(V(T.n(.5), .45 + T.n(.4), T.n(.5))).normalize(), s: .27 + T.R() * .16, f: .15 + .35 * l, ph: vn(d.x * 2, d.y * 2, d.z * 2), row: 5, thr: T.R() }); } return T;
}
// 垂藤：一挂，从石沿垂下来
function vine(seed) {
  const T = new Plant(seed); for (let i = 0; i < 17; i++) {
    const x = T.n(1.5), L = (1.4 + 4.2 * Math.pow(T.R(), 1.4)) * (1.15 - Math.abs(x) * .3), n = 7, p = [], ph = T.R(); let q = V(x, .35 + T.n(.3), .1); for (let k = 0; k <= n; k++) { const s = k / n; p.push(q.clone().add(V(Math.sin(s * 5 + i) * .1, -L * s, .16 + .3 * Math.sin(Math.min(1, s * 2.2) * 1.6) + T.n(.04)))); } const b = T.add(p, p.map((_, k) => .016 - .0014 * k), p.map((_, k) => Math.pow(k / n, 1.3)), ph, 2);
    const m = Math.round(L / .16); for (let k = 0; k < m; k++) { const s = (k + T.R()) / m, w = T.at(b, s); T.sh.push({ p: w.p.add(V(T.n(.1), T.n(.05), T.n(.05) + .05)), a: V(T.n(.7), -.75 + T.n(.5), .5 + T.n(.4)).normalize(), s: (.3 - .1 * s) * (.8 + .5 * T.R()), f: w.f, ph, row: 7, thr: T.R() }); }
  }
  for (let i = 0; i < 110; i++) { const x = T.n(1.7); T.sh.push({ p: V(x, .35 + T.n(.4) - Math.abs(x) * .12, .15 + T.R() * .4), a: V(T.n(.6), .3 + T.n(.6), .8).normalize(), s: .24 + T.R() * .12, f: .1, ph: .5, row: 7, thr: T.R() }); } return T;
}

// ───────── 遮蔽和团块法线：从叶束密度场算 ─────────
function shade3(T) {
  const C = .3, bb = new THREE.Box3(); T.sh.forEach(s => bb.expandByPoint(s.p)); bb.expandByScalar(1.2); const n = bb.getSize(V()).divideScalar(C).ceil(), [X, Y, Z] = [n.x, n.y, n.z]; let g = new Float32Array(X * Y * Z); const id = (x, y, z) => x + X * (y + Y * z);
  for (const s of T.sh) { const q = s.p.clone().addScaledVector(s.a, s.s * .5).sub(bb.min).divideScalar(C); g[id(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z))] += s.s * s.s * 9; }
  for (const st of [1, X, X * Y]) { const o = new Float32Array(g.length); for (let i = st; i < g.length - st; i++) o[i] = g[i] * .5 + (g[i - st] + g[i + st]) * .25; g = o; }
  const S = p => { const x = (p.x - bb.min.x) / C - .5, y = (p.y - bb.min.y) / C - .5, z = (p.z - bb.min.z) / C - .5, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); if (i < 0 || j < 0 || k < 0 || i > X - 2 || j > Y - 2 || k > Z - 2) return 0; const a = x - i, b = y - j, c = z - k, L = (u, v, t) => u + (v - u) * t, o = id(i, j, k), q = X * Y; return L(L(L(g[o], g[o + 1], a), L(g[o + X], g[o + X + 1], a), b), L(L(g[o + q], g[o + q + 1], a), L(g[o + q + X], g[o + q + X + 1], a), b), c); };
  const D = []; for (let i = 0; i < 16; i++) { const y = 1 - (i + .5) / 11, a = i * 2.39996, q = Math.sqrt(1 - Math.min(1, y * y)); D.push(V(Math.cos(a) * q, y, Math.sin(a) * q)); }
  const t = V(), march = (p, d) => { let s = 0; for (let k = 1; k <= 7; k++) s += S(t.copy(p).addScaledVector(d, .12 + k * .36)); return Math.exp(-s * .42); };
  T.ao = p => { let a = 0, w = 0; for (const d of D) { const k = .6 + .4 * d.y; a += march(p, d) * k; w += k; } return a / w; }; T.ex = p => march(p, UP);
  T.nr = p => { const e = .5; return V(S(t.copy(p).add(V(-e, 0, 0))) - S(t.copy(p).add(V(e, 0, 0))), S(t.copy(p).add(V(0, -e, 0))) - S(t.copy(p).add(V(0, e, 0))), S(t.copy(p).add(V(0, 0, -e))) - S(t.copy(p).add(V(0, 0, e)))); };
  for (const s of T.sh) { const c = s.p.clone().addScaledVector(s.a, s.s * .6); s.ao = T.ao(c); s.ex = T.ex(c); const q = T.nr(c); s.n = q.multiplyScalar(1.4).add(s.a.clone().multiplyScalar(.45)).add(V(0, .22, 0)).normalize(); }
  return T;
}
// 中距：把邻近的束并成一团
function merge(T, cell, size, row) {
  const m = new Map(); for (const s of T.sh) { const k = Math.floor(s.p.x / cell) + ',' + Math.floor(s.p.y / (cell * .6)) + ',' + Math.floor(s.p.z / cell); (m.get(k) || m.set(k, []).get(k)).push(s); }
  const o = []; for (const g of m.values()) { const c = { p: V(), a: V(), n: V(), f: 0, ao: 0, ex: 0, thr: 0, ph: g[0].ph, row: row[g[0].row] ?? g[0].row }, k = 1 / g.length; for (const s of g) { c.p.addScaledVector(s.p, k); c.a.add(s.a); c.n.add(s.n); c.f += s.f * k; c.ao += s.ao * k; c.ex += s.ex * k; c.thr += s.thr * k; } if (c.a.length() < .1) c.a.set(0, 1, 0); c.a.normalize(); c.n.normalize(); c.s = size * cl(.62 + g.length * .055, .5, 1.15); c.p.addScaledVector(c.a, -c.s * .22); o.push(c); } return o;
}
const attr = (g, n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm));
function leafGeo(sh) {
  const n = sh.length, P = new Float32Array(n * 12), S = new Float32Array(n * 16), A = new Int8Array(n * 16), N = new Int8Array(n * 16), T = new Uint8Array(n * 16), I = new Uint32Array(n * 6), g = new THREE.BufferGeometry();
  sh.forEach((s, i) => { const sd = h1(i, 3), ti = h1(i, 9); for (let k = 0; k < 4; k++) { const v = i * 4 + k; P.set([s.p.x, s.p.y, s.p.z], v * 3); S.set([s.s, s.f, s.ph, sd], v * 4); A.set([s.a.x * 127, s.a.y * 127, s.a.z * 127, 0], v * 4); N.set([s.n.x * 127, s.n.y * 127, s.n.z * 127, s.ao * 127], v * 4); T.set([s.row, s.ex * 255, s.thr * 255, ti * 255], v * 4); } I.set([0, 1, 2, 0, 2, 3].map(q => q + i * 4), i * 6); });
  attr(g, 'position', P, 3); attr(g, 'aS', S, 4); attr(g, 'aAx', A, 4, true); attr(g, 'aN', N, 4, true); attr(g, 'aT', T, 4, true); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
function woodGeo(T, lod, sides) { // 粗的是管子，细的是朝镜头的带子（像素再细也不断）
  const P = [], N = [], W = [], UV = [], O = [], I = []; const put = (p, n, w, u, v, o) => { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); W.push(...w); UV.push(u, v); O.push(o); return P.length / 3 - 1; };
  for (const b of T.br) {
    if (b.lv > lod.lv) continue; let pts = b.p, r = b.r, fl = b.f; if (lod.skip && pts.length > 4) { const k = pts.map((_, i) => i).filter(i => i % 2 === 0 || i === pts.length - 1); pts = k.map(i => pts[i]); r = k.map(i => r[i]); fl = k.map(i => fl[i]); }
    const tan = pts.map((_, i) => pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize()), ao = pts.map(p => T.ao(p)); let len = 0;
    if (r[0] < lod.rib) { let q; pts.forEach((p, i) => { if (i) len += p.distanceTo(pts[i - 1]); const w = r[i] * (i === pts.length - 1 ? .35 : 1), a = put(p, tan[i], [fl[i], b.ph, -1, w], 0, len, ao[i]), c = put(p, tan[i], [fl[i], b.ph, 1, w], .4, len, ao[i]); if (i) I.push(q, q + 1, c, q, c, a); q = a; }); continue; }
    const S = sides[b.lv] || 4, circ = Math.max(1, Math.round(r[0] * TAU / .8)); let nx = V().crossVectors(tan[0], Math.abs(tan[0].y) < .9 ? UP : V(1, 0, 0)).normalize(), q0; pts.forEach((p, i) => {
      if (i) len += p.distanceTo(pts[i - 1]); nx.addScaledVector(tan[i], -nx.dot(tan[i])).normalize(); const ny = V().crossVectors(tan[i], nx), q = P.length / 3;
      for (let k = 0; k <= S; k++) { const a = k / S * TAU, d = nx.clone().multiplyScalar(Math.cos(a)).addScaledVector(ny, Math.sin(a)), bump = b.lv < 2 ? 1 + .15 * Math.sin(a * 3 + len * 1.9 + b.ph * 9) + .1 * Math.sin(a * 2 - len * 3.1) + .16 * (vn(d.x * 1.6 + b.ph * 20, len * 2.6, d.z * 1.6) - .5) : 1; put(p.clone().addScaledVector(d, r[i] * bump), d, [fl[i], b.ph, 0, r[i] * bump], k / S * circ, len / .8, ao[i]); }
      if (i) for (let k = 0; k < S; k++) I.push(q0 + k, q0 + k + 1, q + k + 1, q0 + k, q + k + 1, q + k); q0 = q;
    });
  }
  const g = new THREE.BufferGeometry(); attr(g, 'position', new Float32Array(P), 3); attr(g, 'normal', new Float32Array(N), 3); attr(g, 'aW', new Float32Array(W), 4); attr(g, 'uv', new Float32Array(UV), 2); attr(g, 'aO', new Float32Array(O), 1); g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); return g;
}

// ───────── 着色器 ─────────
const NW = 4, wake = Array.from({ length: NW + 1 }, () => new THREE.Vector4(0, -1e5, 0, 0)), wdir = Array.from({ length: NW + 1 }, () => new THREE.Vector4());
const Un = { uWk: f(wake), uWd: f(wdir), uLodK: f(1), uRim: f(5), uBud: f(0), uSight: f(new THREE.Vector4()), tA: f(null), tBark: f(null), tI0: f(null), tI1: f(null) };
const INST = /* glsl */`
in vec4 iP, iR; uniform vec3 uWind; uniform vec4 uSight; uniform vec4 uWk[${NW + 1}], uWd[${NW + 1}];
#ifndef FRAG
#endif
mat3 Mi(){ float c=cos(iR.x),s=sin(iR.x),m=fract(iR.y*7.31)<.5?-1.:1.; return mat3(vec3(c*m,0.,-s*m),vec3(0.,1.,0.),vec3(s,0.,c)); }
vec3 toEye(vec3 P){ return projectionMatrix[3][3]>.5?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-P); }
// 贴近镜头、挡在镜头和主角之间的枝叶收细到没有，不打网点；阴影里照旧是整棵
float clearK(vec3 P){ if(distance(cameraPosition,uCam)>.01) return 1.; vec3 v=P-uCam; float k=smoothstep(2.4,6.2,length(v)); if(uSight.w>0.){ float t=sat(dot(v,uSight.xyz)/dot(uSight.xyz,uSight.xyz)); k=min(k,mix(1.,smoothstep(.7,2.7,length(v-uSight.xyz*t)),uSight.w)); } return k; }
// 阵风：几道横扫的风带
float gust(vec2 p,float t){ vec2 d=normalize(uWind.xz+1e-4); float a=dot(p,d),b=dot(p,vec2(-d.y,d.x)); return .5+.28*sin(a*.045-t*1.05+1.7*sin(b*.021+t*.13))+.22*sin(a*.13+b*.05-t*2.1); }
// 主角掠过留下的气流：沿轨迹的一段段，先推后荡
vec3 wash(vec3 W,float da){ vec3 o=vec3(0.); for(int i=0;i<${NW};i++){ vec3 a=uWk[i].xyz,b=uWk[i+1].xyz,e=b-a; float k=uWk[i+1].w; if(k<=0.) continue; float s=sat(dot(W-a,e)/max(dot(e,e),1e-3)); vec3 v=W-(a+e*s); float ag=mix(uWd[i].w,uWd[i+1].w,s)-da, R=7.+ag*7., d2=dot(v,v)/(R*R); if(d2>5.||ag<0.) continue;
  o+=(normalize(v+vec3(0.,.01,0.))*.55+uWd[i+1].xyz*.75)*k*exp(-d2*1.4)*exp(-ag*1.5)*cos(ag*4.6)*(1.-s*step(float(i),.5)*0.); } return o; }
vec3 sway(vec3 W,float h,float fx,float ph,float t,float da){ vec2 w=uWind.xz; float g=gust(W.xz,t), a=iR.y*40., f2=fx*fx; vec3 o=vec3(w.x,0.,w.y)*(h*h*.0016*(g*1.5+.5*sin(t*1.25+a))+fx*.09*g*(1.+.8*sin(t*1.9+ph*21.+a)));
  o.y+=length(w)*(f2*.13*g*sin(t*1.55+ph*17.+a)+fx*.022*sin(t*4.3+ph*31.+W.x)); o+=wash(W,da)*(.15*sat(h*.12)+fx*1.15); return o; }
float bloomT(vec2 p){ return uSpring*1.75-(.5-.5*clamp(dot(p,normalize(uKeyDir.xz+1e-4))/3500.,-1.,1.))*.35; } // 靠太阳的先开
`.replace(/#ifndef FRAG\n#endif\n/, '');
const FADE = /* glsl */`float dth(float k){ return ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.)+k); } bool lodCut(float z,float n){ return z>=0.?n>=z:n<-z; }`;
const SNOWC = /* glsl */`
uniform float uRim;
// 背光勾边：露天的梢头被月亮、太阳从后面打透；back 是背光程度
vec3 rimLit(Surf s,float k,float off){
#ifdef BAKE
  return vec3(0.);
#else
  if(k<=.01) return vec3(0.); float b=.5-.5*dot(s.V,uKeyDir); vec3 c=uKeyCol*((.12+b*b)*keyShadow1(s.P+uKeyDir*off));
  if(uEyeP.z>0.){ float e=eyeCone(s.P); if(e>0.){ vec3 L=normalize(uEyePos-s.P); b=.5-.5*dot(s.V,L); c+=uEyeCol*(e*.5*(.12+b*b)*eyeShadow(s.P+L*off,L,.5,1)); } }
  return c*mix(vec3(lum(s.alb)),s.alb,.45)*(uRim*k);
#endif
}

vec3 face(vec3 n,vec3 v){ float d=dot(n,v); return d<.18?normalize(n+v*(.18-d)):n; }
void snowOn(inout Surf s,float up){ float k=sat(uSnow*1.25)*sat(up); s.alb=mix(s.alb,vec3(.8,.85,.93),k); s.tran*=1.-.8*k; s.rough=mix(s.rough,.7,k); s.ao=mix(s.ao,sqrt(s.ao),k); }`;

const LEAFV = /* glsl */`invariant gl_Position;
uniform vec3 uKeyDir; uniform float uSpring, uSnow, uBud;
in vec4 aS, aAx, aN, aT; out vec3 vT, vR, vU, vW; flat out vec4 vF; flat out vec4 vG;
` + INST + /* glsl */`
void vtx(out vec3 P,out vec3 Q,out vec3 N){
  int c=gl_VertexID&3; vec2 q=vec2(c==1||c==2?1.:-1.,c>=2?1.:-1.); mat3 M=Mi(); vec3 L=position*iP.w, W=iP.xyz+M*L; float h=max(L.y,0.), sd=aS.w, z=aS.x*iP.w, row=floor(aT.x*255.+.5), open=1.;
  if(row>2.5&&row<4.5){ open=sat((bloomT(W.xz)-aT.z*.9)/.4); z*=mix(row>3.5?.06:.17,1.,open*open*(3.-2.*open)+.25*sin(open*3.1416)*(1.-open)); }
  if(uBud>.5&&row>4.5){ z*=.62*sat((bloomT(W.xz)-.75)/.4); }
  vec3 s0=sway(W,h,aS.y,aS.z,uTime,0.), s1=sway(W,h,aS.y,aS.z,uTime-uDt,uDt);
  float t=uTime, g=gust(W.xz,t)*length(uWind.xz); vec3 a=normalize(M*aAx.xyz+vec3(sin(t*7.3+sd*50.),sin(t*6.1+sd*90.)*.6,sin(t*8.7+sd*70.))*.075*g+s0*.3-vec3(0.,uSnow*.22*aT.y,0.));
  vec3 B=W+s0, E=toEye(B); float cs=clamp(dot(a,E),-1.,1.); vec3 u=normalize(a-E*cs+vec3(.013,.02,.007)*(1.-abs(cs))+vec3(.002,.001,.003)), r=normalize(cross(u,E)); u=cross(E,r);
  z*=clearK(B); float col=clamp(floor(acos(cs)/PI*7.+.5+(sd-.5)*.7),0.,7.); vec2 uv=q; uv.x*=fract(sd*13.)<.5?-1.:1.;
  P=B+a*z*.5+(r*q.x+u*q.y)*z*.75; Q=P-s0+s1; N=normalize(M*aN.xyz);
  vT=vec3((vec2(col,row)+uv*.5+.5)/8.,iR.z); vR=r*sign(uv.x*q.x); vU=u; vW=E; vF=vec4(row,aN.w,aT.y,open); vG=vec4(aT.w,iR.y,row>4.5&&uBud<.5?step(.5,-iR.w):0.,bloomT(W.xz)-.3); }`;
const LEAFC = FADE + /* glsl */`
uniform sampler2D tA; in vec3 vT; vec4 tx;
bool cut(){
#ifdef PREZ
 tx=texture(tA,vT.xy); tx.rgb/=max(tx.a,.02); return false;
#endif
 if(lodCut(vT.z,dth(0.))) return true; tx=texture(tA,vT.xy); vec2 d=fwidth(vT.xy)*2048.; float lod=max(log2(max(d.x,d.y)),0.); float a=tx.a*(1.+lod*.13); tx.rgb/=max(tx.a,.02); return a<.32+.4*dth(31.); }`;
const LEAFF = /* glsl */`in vec3 vR, vU, vW; flat in vec4 vF; flat in vec4 vG;
` + SNOWC + /* glsl */`
void shade(inout Surf s){ vec2 e=tx.rg*2.-1.; vec3 n=normalize(vR*e.x+vU*e.y+vW*sqrt(max(1.-dot(e,e),.02))), pn=s.N; float v=tx.b, ti=vG.x, tr=vG.y; float rk=vF.x;
  if(rk<2.5){ // 松针
    vec3 c=mix(vec3(.013,.026,.015),vec3(.105,.168,.062),v*v*1.15); c=mix(c,c*vec3(1.5,1.12,.62),ti*ti*.55); c*=mix(vec3(.82,.92,1.08),vec3(1.2,1.08,.8),fract(tr*17.3)); c=mix(c,vec3(.075,.045,.026),smoothstep(.2,.1,v)); c*=mix(vec3(1.),vec3(.78,1.12,.95),uSpring);
    c*=mix(.72,1.75,vF.z*vF.z)*mix(vec3(1.),vec3(1.12,1.08,.78),vF.z); s.alb=c; s.tran=c*vec3(2.,1.9,1.)*smoothstep(.15,.6,v)*(.25+.9*vF.y)*(rk>1.5?.5:1.); s.rough=.72; s.N=face(normalize(mix(pn,n,.5)),s.V); s.emi+=rimLit(s,vF.z*vF.z*smoothstep(.35,.8,v)*(1.-uSnow*.5),1.2);
 s.ao=mix(.25,1.,vF.y)*(.45+.55*v);
    snowOn(s,sqrt(vF.z)*1.35*smoothstep(-.3,.4,s.N.y+v*.4-.25)); }
  else if(rk<4.5){ // 桃花
    float o=vF.w; vec3 c=v<.16?vec3(.05,.03,.025):v<.36?mix(vec3(.3,.012,.05),vec3(.62,.07,.16),(v-.16)*5.):v<.46?vec3(.85,.5,.12):mix(vec3(.80,.27,.30),vec3(.98,.82,.79),smoothstep(.46,.95,v)); c=mix(c,c*vec3(1.,.78,.84),ti*.5+max(tr*1.6-.9,0.)); c=mix(c,vec3(lum(c))*vec3(1.12,1.02,1.03),step(.46,v)*max(.45-tr*1.5,0.)); c=mix(vec3(.2,.02,.045)*(.4+v),c,smoothstep(.1,.6,o));
    s.alb=c; s.tran=c*.85*step(.36,v)*o; s.rough=.8; s.N=face(normalize(mix(pn,n,.55)),s.V); s.ao=mix(.55,1.,vF.y)*(.6+.4*v); s.emi=c*mix(uAmbUp,vec3(1.18,.98,.84)*lum(uAmbUp),.85)*.62*o*step(.36,v); /* 天光偏紫，花不跟着紫 */ snowOn(s,vF.z*step(.0,s.N.y)*.6); }
  else { // 阔叶、藤
    float az=vG.z*sat((vG.w-ti*.55)/.35)*step(.3,vF.z);
    float sp=uSpring; vec3 c=mix(vec3(.012,.023,.01),mix(vec3(.06,.088,.03),vec3(.105,.165,.04),sp),v*v); c*=mix(.8,1.5,vF.z); c=mix(c,c*vec3(1.75,1.05,.6),ti*ti*(rk>6.5?.75:.5)*(1.-.6*sp)); c*=mix(.8,1.2,fract(tr*17.3)); c=mix(c,vec3(.05,.035,.022),smoothstep(.2,.1,v));
    vec3 fc=mix(vec3(.55,.1,.2),mix(vec3(.92,.47,.52),vec3(.97,.68,.69),fract(tr*9.1)),v); c=mix(c,fc,az*smoothstep(.12,.3,v)); s.alb=c; s.tran=c*mix(vec3(1.7,1.7,.8),vec3(.8),az)*smoothstep(.15,.5,v)*vF.y; s.emi+=rimLit(s,.4*vF.z*vF.z*smoothstep(.3,.8,v),1.2); s.rough=.85; s.N=face(normalize(mix(pn,n,.55)),s.V); s.ao=mix(.12,1.,vF.y)*(.4+.6*v); snowOn(s,vF.z*1.2*smoothstep(-.1,.5,s.N.y+v*.3-.15)); } }`;

const WOODV = /* glsl */`in vec4 aW; in float aO; out vec4 vB; out vec2 vC;
` + INST.replace('float bloomT', 'float bloomX').replace(/float bloomX.*\n/, '') + /* glsl */`
void vtx(out vec3 P,out vec3 Q,out vec3 N){ mat3 M=Mi(); vec3 L=position*iP.w, W=iP.xyz+M*L; { vec2 g=vec2(floor(iR.w),fract(iR.w)*1000.)*.004-2.; W.y+=dot(g,W.xz-iP.xz)*(1.-smoothstep(.0,.9,L.y))*step(.5,iR.w); } float h=max(L.y,0.); vec3 s0=sway(W,h,aW.x,aW.y,uTime,0.), s1=sway(W,h,aW.x,aW.y,uTime-uDt,uDt); P=W+s0; N=normalize(M*normal); float ck=clearK(P);
  if(aW.z!=0.){ vec3 E=toEye(P), r=normalize(cross(N,E)+1e-4); float w=max(aW.w*iP.w,length(cameraPosition-P)*.00042*step(projectionMatrix[3][3],.5))*ck; P+=r*aW.z*w; N=normalize(r*aW.z*.85+E*.55); } else P-=N*aW.w*iP.w*(1.-ck);
  Q=P-s0+s1; vB=vec4(uv,iR.z,aO); vC=vec2(iR.y,aW.w); }`;
const WOODC = FADE + /* glsl */`in vec4 vB; bool cut(){ return lodCut(vB.z,dth(0.)); }`;
const WOODF = /* glsl */`uniform sampler2D tBark; uniform float uKind; in vec2 vC;
` + SNOWC + /* glsl */`
void shade(inout Surf s){ vec4 b=texture(tBark,vB.xy*(uKind>.5?vec2(1.6,2.2):vec2(1.))); vec3 px=dFdx(s.P),py=dFdy(s.P); vec2 ux=dFdx(vB.xy),uy=dFdy(vB.xy); vec3 T=normalize(px*uy.y-py*ux.y+1e-6), Bt=normalize(cross(s.N,T)); vec2 e=(b.xy*2.-1.)*1.5; vec3 n0=s.N; s.N=normalize(s.N+(T*e.x+Bt*e.y)*(uKind>.5?.5:1.));
  vec3 c; if(uKind<.5){ c=mix(vec3(.022,.017,.015),mix(vec3(.15,.118,.098),vec3(.17,.105,.07),b.w),smoothstep(.05,.85,b.z)); c=mix(c,c*vec3(1.25,.8,.55),smoothstep(.16,.05,vC.y)*.7); } else if(uKind<1.5) c=mix(vec3(.013,.01,.01),vec3(.075,.055,.05),b.z*b.z); else c=vec3(.05,.035,.024)*(.5+b.z);
  c=mix(c,vec3(.035,.05,.022),smoothstep(.55,.95,n0.y+b.w*.3-.1)*.55*step(.05,vC.y)); s.alb=c; s.rough=.82; s.ao=mix(.3,1.,vB.w)*(.45+.55*b.z); snowOn(s,smoothstep(.25,.7,n0.y+b.z*.2)*smoothstep(.12,.5,vB.w)*1.1); }`;

// 整树替身
const AZ = 12, EL = [-42, -16, 5, 25, 50, 86].map(d => d * Math.PI / 180), FR = 128, NE = EL.length, COLS = 2, BW = AZ * FR, BH = NE * FR;
const IMPV = /* glsl */`uniform vec3 uKeyDir; uniform float uSpring, uLodK; uniform vec4 uFm[KF]; uniform vec4 uFl[KF]; const float EL[6]=float[6](${EL.map(x => x.toFixed(5)).join()}); // uFm: 中心xyz 半径；uFl: 图块、开花图块、换档距离、种类
flat out vec4 vA, vB; flat out ivec4 vC; out vec4 vP0, vP1; flat out vec4 vD; out vec4 vZ; out vec3 vLp; flat out vec3 vRm0, vRm1, vRm2, vVw;
` + INST + /* glsl */`
void vtx(out vec3 P,out vec3 Q,out vec3 N){
  int c=gl_VertexID&3; vec2 q=vec2(c==1||c==2?1.:-1.,c>=2?1.:-1.); int k=int(iR.z+.5); vec4 fm=uFm[k], fl=uFl[k]; mat3 M=Mi(); float S=iP.w, D=fl.z*S*uLodK, d=distance(uCam,iP.xyz);
  bool far=projectionMatrix[3][3]>.5&&projectionMatrix[0][0]<.001; float fd=far?1.:sat((d-D)/(D*.16)); vec3 C=iP.xyz+M*(fm.xyz*S);
  bool main_=projectionMatrix[3][3]<.5&&!(abs(projectionMatrix[0][0]-projectionMatrix[1][1])<1e-5); if(main_){ // 主镜头才分远近
#ifdef NEARI
  if(d>700.) fd=0.;
#else
  if(d<=700.) fd=0.;
#endif
  }
  if(fd<=0.||(d>fl.w*S*uLodK&&!far)){ P=Q=vec3(0.,-1e6,0.); N=vec3(0,1,0); vA=vB=vD=vP0=vP1=vZ=vec4(0.); vC=ivec4(0); vLp=vRm0=vRm1=vRm2=vVw=vec3(0.); return; }
  vec3 E=toEye(C), v=transpose(M)*E; // 局部视线
  float az=atan(v.x,v.z)/TAU*float(AZ), el=asin(clamp(v.y,-1.,1.)); az=az<0.?az+float(AZ):az; int e0=0; for(int i=0;i<4;i++) if(el>EL[i+1]) e0=i+1; float ke=sat((el-EL[e0])/(EL[e0+1]-EL[e0])); int a0=int(floor(az))%AZ, a1=(a0+1)%AZ; float ka=fract(az);
  vec3 r=normalize(cross(vec3(0,1,0),v)+vec3(1e-4,0,0)), u=cross(v,r); vec3 p=(r*q.x+u*q.y)*fm.w; // 局部、以中心为原点，米（尺寸 1）
  vec3 s0=sway(C,(fm.y+q.y*fm.w)*S,.12*sat(q.y+1.),.3,uTime,0.)*.8, s1=sway(C,(fm.y+q.y*fm.w)*S,.12*sat(q.y+1.),.3,uTime-uDt,uDt)*.8;
  P=C+M*(p*S)+s0; Q=P-s0+s1; N=E; vLp=p; vRm0=M[0]; vRm1=M[1]; vRm2=M[2]; vVw=v;
#ifndef NEARI
  if(main_) P+=E*fm.w*S*.45;
#endif
  float bl=bloomT(iP.xz); vA=vec4(ka,ke,fd,bl); vC=ivec4(a0,a1,e0,k); vB=vec4(fl.xy,iR.y,fm.w); vec4 c0=projectionMatrix*viewMatrix*vec4(P,1.), c1=projectionMatrix*viewMatrix*vec4(E*S,0.); vZ=vec4(c0.zw,c1.zw); vD=vec4(S,d,fm.y,step(.5,-iR.w)); vP0=vP1=vec4(0.); }`.replace(/TAU/g, '6.2831853');
const IMPC = FADE + /* glsl */`
uniform sampler2D tI0, tI1; const float EL[6]=float[6](${EL.map(x => x.toFixed(5)).join()}); flat in vec4 vA, vB, vD; flat in ivec4 vC; in vec4 vZ; in vec3 vLp; flat in vec3 vVw; vec4 g0, g1; float gS;
void frameB(int a,int e,out vec3 r,out vec3 u,out vec3 d){ float A=float(a)*6.2831853/float(AZ),E=EL[e],ca=cos(A),sa=sin(A),ce=cos(E),se=sin(E); d=vec3(ce*sa,se,ce*ca); r=vec3(ca,0.,-sa); u=cross(d,r); }
void tap(int a,int e,float w,float bk,float lod){ if(w<.02) return; vec3 r,u,d; frameB(a,e,r,u,d); float R=vB.w; vec2 base=vec2(mod(bk,2.)*float(AZ)+float(a),floor(bk*.5)*6.+float(e)); vec2 sz=vec2(${AZ * COLS}.,RH); float dv=max(dot(vVw,d),.3);
  vec2 p0=vec2(dot(vLp,r),dot(vLp,u)), pv=vec2(dot(vVw,r),dot(vVw,u)); float pd=dot(vLp,d), s=-pd/dv; vec2 q=(p0+pv*s)/R; vec4 h=textureLod(tI1,(base+clamp(q*.5+.5,.01,.99))/sz,lod); float ha=textureLod(tI0,(base+clamp(q*.5+.5,.01,.99))/sz,lod).a; if(ha>.04){ s=((h.a/ha*2.-1.)*R-pd)/dv; q=(p0+pv*s)/R; }
  if(any(greaterThan(abs(q),vec2(1.)))) return; vec2 uv=(base+clamp(q*.5+.5,.004,.996))/sz; vec4 c0=textureLod(tI0,uv,lod), c1=textureLod(tI1,uv,lod); g0+=c0*w; g1.rgb+=c1.rgb*w; gS+=s*c0.a*w; }
float gFz; // 越小越当一团看
bool cut(){ float n=dth(0.);
#ifdef NEARI
  gl_FragDepth=1.;
#endif
  if(n>=vA.z) return true; g0=g1=vec4(0.); gS=0.; float bk=vB.x; if(vB.y!=vB.x){ float o=sat((vA.w-vnoise(vLp*1.7+vB.z*40.)*.9)/.4); if(dth(77.)<o) bk=vB.y; }
  float px=length(vec2(length(dFdx(vLp)),length(dFdy(vLp))))*.7071, lod=clamp(log2(px*${FR}./(2.*vB.w))-.75,0.,4.); gFz=smoothstep(70.,20.,vB.w/px); lod=min(lod+1.2*gFz,4.); vec2 k=vA.xy; k=smoothstep(.22,.78,k);
  tap(vC.x,vC.z,(1.-k.x)*(1.-k.y),bk,lod); tap(vC.y,vC.z,k.x*(1.-k.y),bk,lod); tap(vC.x,vC.z+1,(1.-k.x)*k.y,bk,lod); tap(vC.y,vC.z+1,k.x*k.y,bk,lod);
  float a=g0.a*(1.+lod*.2); if(a<mix(.15,.07,gFz)+mix(.45,.2,gFz)*dth(31.)) return true; // 松针一层层是扁的，远了会缩成一道道横线，糊开成团 gS/=max(g0.a,.01);
#ifdef NEARI
  vec2 c=vZ.xy+vZ.zw*gS; gl_FragDepth=clamp(c.x/c.y*.5+.5,0.,1.);
#endif
  return false; }`;
const IMPF = /* glsl */`flat in vec3 vRm0, vRm1, vRm2;
` + SNOWC + /* glsl */`
void shade(inout Surf s){ float ia=1./max(g0.a,.01); vec3 c=g0.rgb*ia; c*=c; vec3 n=g1.rgb*ia*2.-1.; mat3 M=mat3(vRm0,vRm1,vRm2); s.N=face(normalize(M*n+1e-4),s.V); s.P+=s.V*gS*vD.x; float tr=vB.z; int k=vC.w;
  float az=vD.w*sat((vA.w-.3-vnoise(vLp*2.6+tr*50.)*.55)/.35)*smoothstep(-.3,.3,n.y); if(az>0.) c=mix(c,mix(vec3(.90,.42,.48),vec3(.97,.68,.68),fract(tr*9.1))*(.55+lum(c)*5.),az);
  float g=sat((c.g-c.r*1.02)*60.+.2), fl=sat((c.r-c.g)*8.)*step(.12,c.r); bool pi=k<NPINE; if(pi) c*=mix(vec3(1.),mix(vec3(.82,.92,1.08),vec3(1.2,1.08,.8),fract(tr*17.3))*mix(vec3(1.),vec3(.78,1.12,.95),uSpring),g); else if(vB.x==vB.y) c*=mix(.8,1.2,fract(tr*17.3))*mix(vec3(1.),vec3(1.5,1.6,1.15),uSpring);
  if(fl>0.&&!pi){ c=mix(c,c*vec3(1.,.78,.84),fl*max(tr*1.6-.9,0.)); c=mix(c,vec3(lum(c))*vec3(1.12,1.02,1.03),fl*max(.45-tr*1.5,0.)); }
  s.alb=c; s.tran=pi?c*vec3(2.,1.95,1.)*g:fl>.1?c*.85*fl:c*vec3(1.4,1.4,.7)*g; s.rough=.8; if(!pi) s.emi=c*mix(uAmbUp,vec3(1.18,.98,.84)*lum(uAmbUp),.85)*.55*max(fl,az); s.emi+=rimLit(s,smoothstep(.1,.75,n.y)*(.35+1.1*smoothstep(.95,.35,g0.a))*(pi?1.:fl>.1?.25:.45)*max(g,sat(fl)),5.); s.ao=mix(.6,1.,sat(n.y*.6+.6)); { float bk=dot(s.V,uKeyDir); s.tran*=mix(.45,1.,smoothstep(-.8,.2,bk)); s.alb*=mix(.85,1.3,smoothstep(-.4,.7,bk)); } snowOn(s,smoothstep(-.05,.5,s.N.y)*smoothstep(-.9,.1,(vLp.y+vVw.y*gS)/vB.w+.3)*1.05+.45*gFz); }`;

// 草：每片一把弯叶子，风带扫过时压低、翻出亮面
const GRASSV = /* glsl */`in vec4 aG, aH; in vec4 iN; out vec4 vB; out vec3 vH;
` + INST.replace(/float bloomT.*\n/, '') + /* glsl */`
vec3 bl(vec3 R,vec3 U_,vec3 l,float h,float t,float da,float v){ float g=gust(R.xz,t); vec3 w=vec3(uWind.x,0.,uWind.z)*(g*g*1.05+.13*sin(t*5.+aG.w*40.+R.x*2.)*g+.08)+wash(R,da)*2.2; vec3 b=l+w; float m=length(b); b*=min(1.,1.15/max(m,1e-3)); float bv=v*v; return R+(U_*v*(1.-.32*dot(b,b)*v)+b*bv*.75)*h; }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ vec3 n=normalize(iN.xyz), U_=normalize(n*.35+vec3(0,1,0)); vec3 x=normalize(cross(n,vec3(sin(iR.x),.01,cos(iR.x)))), y=cross(n,x); float S=iP.w, dC=distance(uCam,iP.xyz), kf=iR.z; float sd=aG.w, keep=step(sd,kf)*smoothstep(.9,2.4,dC);
  vec3 R=iP.xyz+(x*position.x+y*position.z)*S-n*.05; float h=aG.x*mix(.6,1.,S)*(.55+.45*iN.w)*keep, v=aG.y; vec3 l=vec3(sin(aH.x),0.,cos(aH.x))*aH.y; P=bl(R,U_,l,h,uTime,0.,v); Q=bl(R,U_,l,h,uTime-uDt,uDt,v); vec3 e=bl(R,U_,l,h,uTime,0.,v+.08)-P; vec3 E=toEye(P);
  vec3 sdv=normalize(mix(normalize(cross(e,E)),vec3(cos(aH.x),0.,-sin(aH.x)),.45)); float w=max(aH.z,dC*.0006)*(1.-v*v*.92)*keep; P+=sdv*aG.z*w; Q+=sdv*aG.z*w; vec3 bn=normalize(cross(sdv,e)); bn*=sign(dot(bn,E)+1e-4); N=normalize(bn*.55+n*.7+sdv*aG.z*.35); vB=vec4(v,sd,gust(R.xz,uTime),aH.w); vH=vec3(iR.y,S,iN.w); }`;
const GRASSF = /* glsl */`in vec4 vB; in vec3 vH;
` + SNOWC + /* glsl */`
void shade(inout Surf s){ float v=vB.x; vec3 dry=mix(vec3(.05,.045,.02),vec3(.19,.16,.07),v), gr=mix(vec3(.018,.036,.01),vec3(.075,.14,.028),v); float k=sat(.62-.5*uSpring+(fract(vH.x*9.7)-.5)*.5+(vB.w-.5)*.5); vec3 c=mix(gr,dry,k); c*=.8+.5*vB.w; s.alb=c*(1.+.35*vB.z*v); s.tran=c*1.7*v; s.rough=.5; s.ao=mix(.22,1.,smoothstep(0.,.65,v)); snowOn(s,smoothstep(.15,.7,v)*.8); }`;
// 野花
const FLOWV = /* glsl */`uniform float uSpring; uniform vec3 uKeyDir; in vec4 aG, aH; in vec4 iN; out vec4 vB; out vec2 vH;
` + INST + /* glsl */`
vec3 off(vec3 R,float h,float t,float da){ float g=gust(R.xz,t); return vec3(uWind.x,0.,uWind.z)*(g*g*.55+.1*sin(t*4.+aH.x*30.)*g)*h+wash(R,da)*h*1.3; }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ vec3 n=normalize(iN.xyz), x=normalize(cross(n,vec3(sin(iR.x),.01,cos(iR.x)))), y=cross(n,x); float S=iP.w, o=sat((bloomT(iP.xz)-aH.x*.9)/.4)*smoothstep(1.,.75,iR.z), h=aH.y*(.35+.65*o)*step(.01,o);
  vec3 R=iP.xyz+(x*aG.x+y*aG.y)*S; float tp=aG.w; vec3 tilt=normalize(vec3(sin(aH.z*6.28)*.55,1.,cos(aH.z*6.28)*.55)); vec3 tx=normalize(cross(tilt,vec3(.1,.2,1.))), tz=cross(tx,tilt); float sz=max(aH.w,distance(uCam,R)*.0012)*o; vec3 l=tp>.5?(tx*position.x+tilt*position.y*mix(2.2,1.,o)+tz*position.z)*sz:cross(vec3(0,1,0),toEye(R))*position.x*.006; float v=tp>.5?1.:position.y;
  P=R+vec3(0.,h*v,0.)+l+off(R,h,uTime,0.)*v*v; Q=P+(off(R,h,uTime-uDt,uDt)-off(R,h,uTime,0.))*v*v; N=tp>.5?normalize(tx*normal.x+tilt*normal.y+tz*normal.z):toEye(P); vB=vec4(tp,length(position.xz),aG.z,v); vH=vec2(iR.y,aH.x); }`;
const FLOWF = /* glsl */`in vec4 vB; in vec2 vH;
void shade(inout Surf s){ if(s.N.y<-.2) s.N=-s.N; float k=fract(vH.x*5.3+vB.z*.18); vec3 c=k<.3?vec3(.85,.86,.9):k<.55?vec3(.88,.6,.06):k<.8?vec3(.34,.2,.72):vec3(.82,.25,.42); c=mix(vec3(.8,.5,.05),c,smoothstep(.22,.34,vB.y)); if(vB.x<.5) c=vec3(.05,.1,.02); s.alb=c; s.tran=c*.8; s.rough=.6; s.ao=mix(.4,1.,vB.w); }`;

// ───────── 烘图 ─────────
function strip(o, pts, w0, w1, side, val) { // 一根针 / 一片叶：两折的薄片，法线带弧
  const q = o.P.length / 3, m = pts.length; pts.forEach((p, i) => { const t = i / (m - 1), w = typeof w0 === 'function' ? w0(t) : w0 + (w1 - w0) * t, d = pts[Math.min(m - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), n = V().crossVectors(side, d).normalize(); for (const k of [-1, 1]) { const c = p.clone().addScaledVector(side, k * w); o.P.push(c.x, c.y, c.z); const e = n.clone().addScaledVector(side, k * .75).normalize(); o.N.push(e.x, e.y, e.z); o.C.push(val(t)); } if (i) o.I.push(q + i * 2 - 2, q + i * 2 - 1, q + i * 2 + 1, q + i * 2 - 2, q + i * 2 + 1, q + i * 2); });
}
const orth = (a, ang) => { const x = V().crossVectors(a, Math.abs(a.y) < .95 ? UP : V(1, 0, 0)).normalize(), y = V().crossVectors(a, x); return x.multiplyScalar(Math.cos(ang)).addScaledVector(y, Math.sin(ang)); };
function needles(o, R, b, ax, L, n, wd = 1) { // 一束针：沿枝轴螺旋长出，尖端收拢
  const tip = b.clone().addScaledVector(ax, L); for (const g of [0, 1.57]) strip(o, [b, tip.clone().addScaledVector(ax, -L * .3)], L * .02, L * .009, orth(ax, g), () => .1);
  for (let i = 0; i < n; i++) { const t = Math.pow(R(), .72), a = i * 2.39996 + R() * .5, op = (1.28 - .92 * t) * (.85 + R() * .3), rd = orth(ax, a), d = ax.clone().multiplyScalar(Math.cos(op)).addScaledVector(rd, Math.sin(op)), s0 = b.clone().addScaledVector(ax, L * (.12 + .6 * t)), l = L * (.4 + .1 * R()) * (1 - .12 * t), m = s0.clone().addScaledVector(d, l * .5), e = m.clone().addScaledVector(d, l * .5).addScaledVector(ax, l * .09 - 0).add(V(0, 0, 0)); const br = .55 + R() * .3; strip(o, [s0, m, e], L * .0095 * wd, L * .003 * wd, orth(d, R() * 6.28), u => .3 + (br - .1) * u * .95); }
}
function flower(o, R, c, d, s) { const k0 = R() * 6.28; for (let k = 0; k < 5; k++) { const a = k0 + k * TAU / 5, rd = orth(d, a), sd = V().crossVectors(d, rd).normalize(), cup = .35 + R() * .25, P = t => c.clone().addScaledVector(rd, s * (.08 + t * .9)).addScaledVector(d, s * (cup * t * t)); const w = t => s * .5 * Math.pow(Math.sin(Math.min(1, t * .86 + .1) * Math.PI), .6) * (t < .99 ? 1 : .55), sh = R() * .15; strip(o, [0, .3, .6, .85, 1].map(P), w, 0, sd, t => t < .14 ? .26 : .5 + sh + .36 * t); } for (let i = 0; i < 9; i++) { const rd = orth(d, i * 2.4), e = c.clone().addScaledVector(d, s * (.3 + R() * .12)).addScaledVector(rd, s * .2 * R()); strip(o, [c, e], s * .018, s * .035, orth(d, i), t => t > .5 ? .41 : .33); } }
function leaf(o, b, d, side, L, w, br) { const n = V().crossVectors(side, d).normalize(), P = t => b.clone().addScaledVector(d, L * t).addScaledVector(n, L * .22 * t * (1 - t) - L * .1 * t * t); strip(o, [0, .25, .55, .8, 1].map(P), t => w * Math.pow(Math.sin(Math.min(.97, t * .9 + .08) * Math.PI), .8), 0, side, t => br * (.75 + .25 * t)); }
function atlasRows() {
  const mk = fn => { const o = { P: [], N: [], C: [], I: [] }; fn(o, rng(77 + o.P.length)); const g = new THREE.BufferGeometry(); attr(g, 'position', new Float32Array(o.P), 3); attr(g, 'normal', new Float32Array(o.N), 3); attr(g, 'aC', new Float32Array(o.C), 1); g.setIndex(new THREE.BufferAttribute(new Uint32Array(o.I), 1)); return g; }, Y = V(0, 1, 0), O = V();
  const fan = (R, w, up) => { const a = R() * TAU, q = Math.sqrt(R()); return [V(Math.cos(a) * q * w, -.02 + R() * .22, Math.sin(a) * q * w), V(Math.cos(a) * q * .9 + (R() - .5) * .5, up + R() * .4, Math.sin(a) * q * .9 + (R() - .5) * .5).normalize()]; };
  const cluster = (o, R, n, s, sp) => { for (let i = 0; i < n; i++) { const d = V(R() - .5, (R() - .4) * .8, R() - .5).normalize(), t = i / n; flower(o, R, V(0, .1 + .8 * t, 0).addScaledVector(d, sp * (.5 + R() * .6)), d.clone().add(V(0, .25, 0)).normalize(), s * (.85 + R() * .3)); } };
  return [
    mk((o, R) => needles(o, R, O, Y, .92, 120)), mk((o, R) => { needles(o, R, O, Y, .8, 90); needles(o, R, V(0, .1, 0), V(.45, .9, .2).normalize(), .62, 60); }),
    mk((o, R) => { for (let i = 0; i < 8; i++) { const [b, d] = fan(R, .46, .6); needles(o, R, b, d, .52, 46, 1.7); } }),
    mk((o, R) => { strip(o, [O, V(.03, .95, 0)], .012, .006, V(1, 0, 0), () => .1); strip(o, [O, V(.03, .95, 0)], .012, .006, V(0, 0, 1), () => .1); cluster(o, R, 13, .19, .26); }),
    mk((o, R) => { for (let k = 0; k < 6; k++) { const [b, d] = fan(R, .45, .5); for (let i = 0; i < 9; i++) { const e = V(R() - .5, R() - .3, R() - .5).normalize(); flower(o, R, b.clone().addScaledVector(d, .05 + .4 * i / 9).addScaledVector(e, .1), e, .092); } } }),
    mk((o, R) => { strip(o, [O, V(0, .8, .02)], .012, .005, V(1, 0, 0), () => .1); strip(o, [O, V(0, .8, .02)], .012, .005, V(0, 0, 1), () => .1); for (let i = 0; i < 26; i++) { const t = Math.pow((i + .5) / 26, .7), rd = orth(Y, i * 2.4), d = rd.clone().multiplyScalar(.9 - .55 * t).addScaledVector(Y, .4 + .7 * t).normalize(); leaf(o, V(0, .1 + .68 * t, 0), d, V().crossVectors(d, V(R() - .5, 1, R() - .5)).normalize(), .3 + R() * .12, .066, .5 + R() * .45); } }),
    mk((o, R) => { for (let k = 0; k < 9; k++) { const [b, ax] = fan(R, .5, .6); for (let i = 0; i < 17; i++) { const t = (i + .5) / 17, rd = orth(ax, i * 2.4), d = rd.multiplyScalar(.85 - .4 * t).addScaledVector(ax, .4 + .6 * t).normalize(); leaf(o, b.clone().addScaledVector(ax, .05 + .3 * t), d, V().crossVectors(d, V(R() - .5, 1, R() - .5)).normalize(), .15 + R() * .05, .034, .5 + R() * .45); } } }),
    mk((o, R) => { strip(o, [O, V(0, .9, 0)], .01, .005, V(1, 0, 0), () => .1); for (let i = 0; i < 15; i++) { const t = (i + .5) / 15, rd = orth(Y, i * 2.4 + R()), d = rd.multiplyScalar(.8).addScaledVector(Y, .75).normalize(); leaf(o, V(0, .06 + .7 * t, 0).addScaledVector(rd, .1), d, V().crossVectors(d, V(R() - .5, .3, 1)).normalize(), .3 + R() * .1, .115, .45 + R() * .5); } }),
  ];
}
const raw = (vert, frag, un = {}, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...un }, vertexShader: COMMON + vert, fragmentShader: COMMON + frag, side: THREE.DoubleSide, ...o });
const rest = () => new Promise(resolve => setTimeout(resolve));
async function bakeAtlas(E) {
  const S = 2048, t = RT(S, S, { type: THREE.UnsignedByteType, samples: 8, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-.75, .75, .75, -.75, .1, 6), m = new THREE.Mesh(undefined, raw(`in float aC; out vec3 n; out float c; out vec3 p; void main(){ n=mat3(viewMatrix)*normal; c=aC; p=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, `in vec3 n; in float c; in vec3 p; layout(location=0) out vec4 o; void main(){ vec3 k=normalize(n); if(k.z<0.) k=-k; float r=length(p.xz), d=c<.2||(c>.2&&c<.45)?1.:mix(.55,1.05,sat(r*1.7+p.y*.35)); o=vec4(k.xy*.5+.5,sat(c*d),1.); }`)); m.frustumCulled = false; sc.add(m); const r = E.r; r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); t.scissorTest = true;
  const rows = atlasRows(); m.geometry = rows[0]; await r.compileAsync(sc, cam);
  rows.forEach((g, y) => { m.geometry = g; for (let x = 0; x < 8; x++) { const a = x / 7 * Math.PI, v = V(0, Math.cos(a), Math.sin(a)), u = V(0, Math.sin(a), -Math.cos(a)); cam.position.set(0, .5, 0).addScaledVector(v, 3); cam.up.copy(u); cam.lookAt(0, .5, 0); cam.updateMatrixWorld(true); t.viewport.set(x * 256, y * 256, 256, 256); t.scissor.set(x * 256, y * 256, 256, 256); r.setRenderTarget(t); r.render(sc, cam); } g.dispose(); });
  t.scissorTest = false; r.setRenderTarget(null); return t.texture;
}
async function bakeBark(E) { const t = RT(512, 1024, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  const m = fs(/* glsl */`layout(location=0) out vec4 o; float N(vec2 p,vec2 m){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash2(mod(i,m)),hash2(mod(i+vec2(1,0),m)),f.x),mix(hash2(mod(i+vec2(0,1),m)),hash2(mod(i+vec2(1,1),m)),f.x),f.y); }
vec2 H(vec2 u){ vec2 g=vec2(5.,5.); u+=vec2((N(u*vec2(10.,12.),vec2(10.,12.))-.5)*.13,(N(u*vec2(12.,10.)+9.,vec2(12.,10.))-.5)*.12)+vec2(N(u*vec2(40.),vec2(40.))-.5,N(u*vec2(40.)+5.,vec2(40.))-.5)*.02; vec2 p=u*g,i=floor(p),f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 q=vec2(x,y),c=mod(i+q,g); vec2 k=q+.15+.7*hash22(c+3.)-f; k.y*=.8; float d=dot(k,k); if(d<a){ b=a; a=d; id=hash2(c+7.); } else b=min(b,d); } float e=sqrt(b)-sqrt(a); float h=smoothstep(.0,.3,e)*(.5+.3*id); float fl=N(u*vec2(28.,14.),vec2(28.,14.)); h*=.6+.7*floor(fl*4.)/4.; h=h*.8+.16*N(u*vec2(70.,36.),vec2(70.,36.))+.1*N(u*vec2(150.,90.),vec2(150.,90.)); return vec2(sat(h+.05),id); }
void main(){ vec2 h=H(vUv); float e=1./512.; float x=H(vUv+vec2(e,0)).x-h.x,y=H(vUv+vec2(0,e)).x-h.x; vec3 n=normalize(vec3(-x*3.4,-y*3.4,1.)); o=vec4(n.xy*.5+.5,h); }`, {}, {}, false); E.quad(m); await E.r.compileAsync(E.qScene, E.qCam); E.pass(m, t); return t.texture; }
// 把一棵的近景网格从 72 个方向拍下来（4 倍超采样再缩）
async function bakeForms(E, list) {
  const blocks = list.flatMap((F, k) => { F.b0 = 0; return F.spring ? [[k, 0], [k, 1]] : [[k, .0]]; }); blocks.forEach(([k, s], i) => { if (!s) list[k].b0 = list[k].b1 = i; else list[k].b1 = i; });
  const rows = Math.ceil(blocks.length / COLS) * NE, SS = 4, o8 = { type: THREE.UnsignedByteType, count: 2 }, big = RT(BW * SS, FR * SS, { ...o8, depthBuffer: true }), out = RT(BW * COLS, rows * FR, { ...o8, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), r = E.r;
  const down = fs(`uniform sampler2D t0,t1; layout(location=0) out vec4 a; layout(location=1) out vec4 b; void main(){ ivec2 p=ivec2(vUv*vec2(${BW}.,${FR}.))*${SS}; a=b=vec4(0.); for(int y=0;y<${SS};y++)for(int x=0;x<${SS};x++){ a+=texelFetch(t0,p+ivec2(x,y),0); b+=texelFetch(t1,p+ivec2(x,y),0); } a/=${SS * SS}.; b/=${SS * SS}.; }`, { t0: f(big.textures[0]), t1: f(big.textures[1]) }, {}, false);
  const uB = { uB: f(new THREE.Vector4()) }, FM = /* glsl */`uniform vec4 uB; layout(location=0) out vec4 a; layout(location=1) out vec4 b; void main(){ if(cut()) discard; Surf s; s.P=vP; s.V=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); s.N=normalize(vN); s.alb=vec3(.5); s.emi=s.tran=s.hair=vec3(0.); s.rough=.8; s.metal=0.; s.ao=1.; s.sheen=s.snow=0.; shade(s); a=vec4(sqrt(s.alb*mix(s.ao,1.,.12)),1.); b=vec4(s.N*.5+.5,dot(vP-uB.xyz,s.V)/uB.w*.5+.5); }`;
  const VM = 'out vec3 vP; out vec3 vN; void main(){ vec3 P,Q,N; vtx(P,Q,N); vP=P; vN=N; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }', mk = (v, c, s, un) => raw(v + VM, '#define BAKE\n' + LIGHT + 'in vec3 vP; in vec3 vN;\n' + c + s + FM, { ...Un, ...un, ...uB });
  const sc = new THREE.Scene(), L = new THREE.Mesh(undefined, mk(LEAFV, LEAFC, LEAFF)), kind = f(0), W = new THREE.Mesh(undefined, mk(WOODV, WOODC, WOODF, { uKind: kind })), cam = new THREE.OrthographicCamera(); L.frustumCulled = W.frustumCulled = false; sc.add(L, W); const keep = [U.uWind.value.clone(), U.uSnow.value, U.uSpring.value, U.uFrame.value]; U.uWind.value.set(0, 0, 0); U.uSnow.value = 0; big.scissorTest = out.scissorTest = true;
  E.quad(down); const ready = r.compileAsync(E.qScene, E.qCam);
  for (const [i, [k, s]] of blocks.entries()) {
    const F = list[k], [c, R] = [F.c, F.rad]; U.uSpring.value = s; kind.value = F.kind; Un.uBud.value = F.kind === 1 ? 1 : 0; for (const [m, g] of [[L, F.leaf0], [W, F.wood0]]) { const q = new THREE.InstancedBufferGeometry(); for (const n in g.attributes) q.setAttribute(n, g.attributes[n]); q.setIndex(g.index); q.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, 1]), 4)); q.setAttribute('iR', new THREE.InstancedBufferAttribute(new Float32Array([0, .3757, 1, 0]), 4)); q.instanceCount = 1; m.geometry = q; }
    if (!i) await Promise.all([ready, r.compileAsync(sc, cam)]); else await rest();
    uB.uB.value.set(c.x, c.y, c.z, R); cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.near = 0; cam.far = 4 * R; cam.updateProjectionMatrix(); cam.matrixAutoUpdate = false;
    EL.forEach((e, y) => { for (let a = 0; a < AZ; a++) { const A = a / AZ * TAU, d = V(Math.cos(e) * Math.sin(A), Math.sin(e), Math.cos(e) * Math.cos(A)), x = V(Math.cos(A), 0, -Math.sin(A)), u = V().crossVectors(d, x); cam.matrix.makeBasis(x, u, d).setPosition(c.clone().addScaledVector(d, 2 * R)); cam.updateMatrixWorld(true); big.viewport.set(a * FR * SS, 0, FR * SS, FR * SS); big.scissor.copy(big.viewport); r.setRenderTarget(big); r.setClearColor(0, 0); r.clear(); r.render(sc, cam); }
      out.viewport.set(i % COLS * BW, (Math.floor(i / COLS) * NE + y) * FR, BW, FR); out.scissor.copy(out.viewport); const g = i === blocks.length - 1 && y === NE - 1; out.textures.forEach(t => t.generateMipmaps = g); E.pass(down, out); });
  }
  U.uWind.value.copy(keep[0]); U.uSnow.value = keep[1]; U.uSpring.value = keep[2]; big.dispose(); r.setRenderTarget(null); [Un.tI0.value, Un.tI1.value] = out.textures; return rows;
}

// ───────── 组装 ─────────
export async function create(ctx, spots) {
  const { E, scene, cam } = ctx, t0 = performance.now(), atlas = Promise.all([bakeAtlas(E), bakeBark(E)]);
  const forms = [...PINES.map((S, i) => ({ T: pine(11 + i * 7, S), kind: 0 })), ...PEACHES.map((S, i) => ({ T: peach(31 + i, S), kind: 1, spring: 1 })), { T: shrub(5, 1.35), kind: 2, bush: 1 }, { T: vine(9), kind: 2, bush: 1 }], NP = PINES.length, iP0 = NP, iS = NP + PEACHES.length, iV = iS + 1;
  for (const F of forms) {
    await rest();
    const T = shade3(F.T), bb = new THREE.Box3(); T.sh.forEach(s => bb.expandByPoint(s.p)); T.br.forEach(b => b.lv < 3 && b.p.forEach(p => p.y > -.4 && bb.expandByPoint(p))); F.c = bb.getCenter(V()); F.rad = 0; T.sh.forEach(s => F.rad = Math.max(F.rad, s.p.distanceTo(F.c) + s.s * .8)); F.rad = Math.max(F.rad, F.c.y + .5);
    F.leaf0 = leafGeo(T.sh); F.wood0 = woodGeo(T, { lv: 3, rib: .04 }, [11, 6, 4, 3]);
    const c = F.kind === 0 ? .62 : F.kind === 1 ? .6 : .5; F.leaf1 = leafGeo(merge(T, c, F.kind === 0 ? .98 : F.kind === 1 ? .92 : .8, { 0: 2, 1: 2, 3: 4, 5: F.kind === 1 ? 4 : 6, 7: 7 })); F.wood1 = woodGeo(T, { lv: F.kind === 1 ? 3 : 2, rib: .09, skip: 1 }, [5, 4, 3, 3]);
    F.D0 = F.bush ? 26 : 42; F.D1 = F.bush ? 75 : 125; F.tris = [F.leaf0, F.wood0, F.leaf1, F.wood1].map(g => g.index.count / 3);
  }
  [Un.tA.value, Un.tBark.value] = await atlas;
  const rows = await bakeForms(E, forms), t1 = performance.now();

  // 分配：平地松桃，崖上迎客松。桃按大片区成林（楼阁边加权），全体平地树里取花带最浓的一半；同一条花带里的灌木也开花
  const TR = spots.tree || [], BU = spots.bush || [], GR = spots.grass || [], NT = TR.length / 7, NB = BU.length / 7, N = NT + NB + 2, aP = new Float32Array(N * 4), aR = new Float32Array(N * 4), FL = (spots.flat || []).map(f => [...(f.p.toArray?.() || f.p), f.r]);
  // 开花的地方：山顶、平台上成片，崖壁上只留噪声最浓的几大丛。up 是占整座山高的几成
  const UPT = spots.treeUp, UPB = spots.bushUp, band = (x, y, z, up = .9) => { const c = vn(x * .0105 + 3, y * .013, z * .0105); let w = .78 * c + .16 * vn(x * .036, y * .04, z * .036 + 5) + .3 * cl((up - .76) / .2); for (const f of FL) { const d = Math.hypot(x - f[0], z - f[2]) - f[3]; if (d < 40 && Math.abs(y - f[1]) < 26) { w += .22 * (1 - Math.max(d, 0) / 40); break; } } return w; };
  const bT = new Float32Array(NT), el = []; for (let i = 0; i < NT; i++) { const j = i * 7; bT[i] = band(TR[j], TR[j + 1], TR[j + 2], UPT?.[i]) + .05 * h1(i, 8); if (TR[j + 4] > .32) el.push(bT[i]); } el.sort((a, b) => a - b); const cut = el[Math.floor(el.length * .72)] ?? 9, inFlat = (x, y, z) => FL.some(f => Math.abs(y - f[1]) < 7 && Math.hypot(x - f[0], z - f[2]) < f[3] * .85), slope = (nx, ny, nz) => { const q = v => Math.round((cl(-v / Math.max(ny, .3), -1.3, 1.3) + 2) * 250); return q(nx) + q(nz) / 1000; };
  for (let i = 0; i < NT; i++) {
    const [x, y, z, nx, ny, nz, s] = TR.subarray(i * 7, i * 7 + 7), sd = h1(i, 1.3), cliff = ny < .44, pk = bT[i] > cut && ny > .32; let k, yaw = h1(i, 5) * TAU; if (cliff && !pk) { k = h1(i, 2) < .72 ? 1 : 2; yaw = Math.atan2(nx, nz) + (k === 2 ? -Math.PI / 2 : 0) + (h1(i, 4) - .5) * .7; } else if (pk) k = iP0 + (h1(i, 2) < .5 ? 0 : 1); else { const q = h1(i, 2), g = vn(x * .03 + 9, y * .03, z * .03); k = q < .36 ? 0 : q < .56 ? 2 : q < .56 + g * .7 ? 3 : 0; } if (spots.kind && spots.kind[i] < 255) k = spots.kind[i];
    let m = sd; if (k === 2 && cliff && (m * 7.31) % 1 < .5) m = (Math.floor(m * 7.31) + .5 + (m * 7.31 % 1)) / 7.31; aP.set([x, y, z, inFlat(x, y, z) ? 0 : s * (k === 3 ? 1.1 : k >= iP0 ? 1.45 : 1.22)], i * 4); aR.set([yaw, m, k, k === 1 && cliff ? 0 : slope(nx, ny, nz)], i * 4);
  }
  for (let i = 0; i < NB; i++) { // 坡台上的灌木点：花带里三成升成小桃树，别处一成是小松；其余是灌木和藤
    const [x, y, z, nx, ny, nz, s] = BU.subarray(i * 7, i * 7 + 7), j = NT + i, v = ny < .3 && h1(i, 6) < .6, bl = !v && band(x, y, z, UPB?.[i]) + .05 * h1(i, 8) > cut, r = h1(i, 9.3), sd = h1(i, 1.7);
    if (ny > .32 && r < (bl ? .32 : .11) && !spots.kind) { const k = bl ? iP0 + (h1(i, 2) < .5 ? 0 : 1) : h1(i, 2) < .5 ? 2 : 3; aP.set([x, y, z, inFlat(x, y, z) ? 0 : (bl ? .85 : .6) + s * .3], j * 4); aR.set([h1(i, 5) * TAU, sd, k, slope(nx, ny, nz)], j * 4); continue; }
    aP.set([x, y - (v ? 0 : .1 * s), z, s * 1.15], j * 4); aR.set([v || ny < .5 ? Math.atan2(nx, nz) : h1(i, 5) * TAU, sd, v ? iV : iS, bl ? -1 : 0], j * 4);
  }

  const un = { ...Un, uFm: f(forms.map(F => new THREE.Vector4(F.c.x, F.c.y, F.c.z, F.rad))), uFl: f(forms.map(F => new THREE.Vector4(F.b0, F.b1, F.D1, F.bush ? 3200 : 1e6))) };
  const layers = (m, ...l) => { m.layers.disableAll(); l.forEach(k => m.layers.enable(k)); m.frustumCulled = false; scene.add(m); return m; };
  const inst = (g, p, r, x) => { const q = new THREE.InstancedBufferGeometry(); for (const n in g.attributes) q.setAttribute(n, g.attributes[n]); q.setIndex(g.index); q.setAttribute('iP', p); q.setAttribute('iR', r); if (x) q.setAttribute('iN', x); q.instanceCount = 0; return q; };
  const sIA = (a, k = 4) => new THREE.InstancedBufferAttribute(a, k), quad = new THREE.BufferGeometry(); attr(quad, 'position', new Float32Array(12), 3); quad.setIndex([0, 1, 2, 0, 2, 3]);
  // 替身分两份：700 米内逐像素写深度（和山石咬合得准）；更远的整片往镜头挪一点，不写深度，好让山提前挡掉
  const impG = inst(quad, sIA(aP), sIA(aR)); impG.instanceCount = N; const impM = (d, ...l) => Object.assign(layers(new THREE.Mesh(impG, mat({ vert: IMPV, cut: IMPC, frag: IMPF, uniforms: un, defines: { KF: forms.length, AZ, RH: rows + '.', NPINE: NP, ...d }, side: THREE.DoubleSide })), ...l), { renderOrder: 3 }); impM({ NEARI: 1 }, 0); impM({}, 0, 2, 3, 4);

  // 近处的动态清单
  // 先只写深度再着色：叠十层的针叶只算最前一层的光
  const leafM = defines => [0, 1].map(k => mat({ vert: LEAFV, cut: LEAFC, frag: LEAFF, uniforms: { ...Un, uBud: f(k) }, defines, side: THREE.DoubleSide })), mLeaf = leafM({}), mPre = mLeaf.map(m => m.userData.depth), mLeafE = leafM({ PREZ: 1 }).map(m => Object.assign(m, { depthFunc: THREE.EqualDepth, depthWrite: false })),
    mWood = [0, 1, 2].map(k => mat({ vert: WOODV, cut: WOODC, frag: WOODF, uniforms: { ...Un, uKind: f(k) }, side: THREE.DoubleSide }));
  const List = (cap, w = 4) => { const mk = () => { const a = sIA(new Float32Array(cap * w), w); a.setUsage(THREE.DynamicDrawUsage); return a; }; return { cap, n: 0, p: mk(), r: mk(), x: null, m: [], mk }; };
  const fin = L => { const n = L.n; for (const m of L.m) { m.renderOrder ||= 2; m.visible = n > 0; m.geometry.instanceCount = n; } if (n) for (const a of [L.p, L.r, L.x]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } };
  for (const F of forms) { const mk = (cap, l, w, ...ly) => { const L = List(cap); const g = inst(l, L.p, L.r), b = F.kind === 1 ? 1 : 0; L.m = [layers(new THREE.Mesh(g, ly[0] ? mLeaf[b] : mLeafE[b]), ...ly), ...ly[0] ? [] : [Object.assign(layers(new THREE.Mesh(g, mPre[b]), 0), { renderOrder: 1 })], layers(new THREE.Mesh(inst(w, L.p, L.r), mWood[F.kind]), ...ly)]; return L; }; F.L = [mk(512, F.leaf0, F.wood0, 0), mk(3000, F.leaf1, F.wood1, 0), mk(64, F.leaf0, F.wood0, 1), mk(3000, F.leaf1, F.wood1, 2, 4)]; }
  const push = (L, i, z) => { if (L.n >= L.cap) return; const k = L.n++ * 4, j = i * 4, p = L.p.array, r = L.r.array; p[k] = aP[j]; p[k + 1] = aP[j + 1]; p[k + 2] = aP[j + 2]; p[k + 3] = aP[j + 3]; r[k] = aR[j]; r[k + 1] = aR[j + 1]; r[k + 2] = z; r[k + 3] = aR[j + 3]; };

  // 草和野花
  const NG = GR.length / 7, gg = (n, seg, w, rad) => { const R = rng(4), P = [], G = [], H = [], I = [], tuft = Array.from({ length: Math.ceil(n / 11) }, () => { const a = R() * TAU, q = Math.sqrt(R()) * rad; return [Math.cos(a) * q, Math.sin(a) * q, .38 + .95 * R() * R() + R() * .25]; }); for (let i = 0; i < n; i++) { const c = tuft[Math.floor(R() * R() * tuft.length * .999)], a = R() * TAU, q = .1 * Math.sqrt(R()), x = c[0] + Math.cos(a) * q, z = c[1] + Math.sin(a) * q, h = (.32 + R() * .5) * c[2], sd = (i + .5) / n, ln = .1 + .95 * Math.pow(R(), 1.3), hu = R(), wd = w * (.6 + R() * .7), b = P.length / 3; for (let k = 0; k <= seg; k++) { const v = k / seg; for (const s of k === seg ? [0] : [-1, 1]) { P.push(x, 0, z); G.push(h, v, s, sd); H.push(Math.PI / 2 - a, ln, wd, hu); } if (k && k < seg) I.push(b + k * 2 - 2, b + k * 2 - 1, b + k * 2 + 1, b + k * 2 - 2, b + k * 2 + 1, b + k * 2); if (k === seg) I.push(b + k * 2 - 2, b + k * 2 - 1, b + k * 2); } } const g = new THREE.BufferGeometry(); attr(g, 'position', new Float32Array(P), 3); attr(g, 'aG', new Float32Array(G), 4); attr(g, 'aH', new Float32Array(H), 4); g.setIndex(I); return g; };
  const mGr = mat({ vert: GRASSV, frag: GRASSF, uniforms: Un, side: THREE.DoubleSide }), gL = [[2500, gg(420, 4, .0075, 2.3)], [9000, gg(130, 2, .017, 2.3)]].map(([cap, g], i) => { const L = List(cap); L.x = L.mk(); L.m = [layers(new THREE.Mesh(inst(g, L.p, L.r, L.x), mGr), ...(i ? [0] : [0, 1]))]; return L; });
  const fg = (() => { const R = rng(8), P = [], Nn = [], G = [], H = [], I = []; for (let i = 0; i < 16; i++) { const a = R() * TAU, q = Math.sqrt(R()) * 1.5, g = [Math.cos(a) * q, Math.sin(a) * q, Math.floor(R() * 2)], h = [R(), .28 + R() * .38, R(), .032 + R() * .024], v = (x, y, z, n, t) => { P.push(x, y, z); Nn.push(...n); G.push(...g, t); H.push(...h); return P.length / 3 - 1; }; const s = [v(-1, 0, 0, [0, 0, 1], 0), v(1, 0, 0, [0, 0, 1], 0), v(0, 1, 0, [0, 0, 1], 0)]; I.push(...s); const c = v(0, 0, 0, [0, 1, 0], 1); for (let k = 0; k < 6; k++) { const b = k / 6 * TAU, e = (o, l, y) => v(Math.sin(b + o) * l, y, Math.cos(b + o) * l, [Math.sin(b) * .35, .9, Math.cos(b) * .35], 1), l = e(-.42, .72, .2), m = e(0, 1, .3), r = e(.42, .72, .2); I.push(c, l, m, c, m, r); } } const g = new THREE.BufferGeometry(); attr(g, 'position', new Float32Array(P), 3); attr(g, 'normal', new Float32Array(Nn), 3); attr(g, 'aG', new Float32Array(G), 4); attr(g, 'aH', new Float32Array(H), 4); g.setIndex(I); return g; })();
  const fL = List(3000); fL.x = fL.mk(); fL.m = [layers(new THREE.Mesh(inst(fg, fL.p, fL.r, fL.x), mat({ vert: FLOWV, frag: FLOWF, uniforms: Un, side: THREE.DoubleSide })), 0)];

  // 三维格子分块
  const CS = 64, grid = (n, get) => { const m = new Map(); for (let i = 0; i < n; i++) { const [x, y, z] = get(i), k = Math.floor(x / CS) + ',' + Math.floor(y / CS) + ',' + Math.floor(z / CS); (m.get(k) || m.set(k, []).get(k)).push(i); } return [...m].map(([k, l]) => { const c = k.split(',').map(v => (+v + .5) * CS); return { x: c[0], y: c[1], z: c[2], l: Uint32Array.from(l) }; }); };
  const cT = grid(NT + NB, i => aP.subarray(i * 4, i * 4 + 3)), cG = grid(NG, i => GR.subarray(i * 7, i * 7 + 3)), HD = CS * .87, fr = new THREE.Frustum(), M = new THREE.Matrix4(), pl = fr.planes, inF = (x, y, z, r) => { for (let i = 0; i < 6; i++) { const p = pl[i]; if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) return false; } return true; };
  const G0 = 24, G1 = 110, st = { load: [t1 - t0 | 0, performance.now() - t1 | 0], tris: forms.map(F => F.tris), n: [NT, NB, NG] };
  let wt = 0; const sv = V();
  // 分镜前景用的桃花：k 是 0 或 1，p 是树根位置，s 放大几倍；p 传 null 收起
  const guest = [0, 1].map(k => ({ x: 0, y: -1e5, z: 0, l: [N - 2 + k] })); cT.push(...guest);
  const bough = (k, p, yaw = 0, s = 1.5) => { const i = N - 2 + k, g = guest[k]; g.x = p?.x ?? 0; g.y = p?.y ?? -1e5; g.z = p?.z ?? 0; aP.set([g.x, g.y, g.z, p ? s : 0], i * 4); aR.set([yaw, .9, iP0 + k, 0], i * 4); for (const n of ['iP', 'iR']) { const a = impG.attributes[n]; a.addUpdateRange(i * 4, 4); a.needsUpdate = true; } };
  return {
    stats: st, forms, un, bough, kindOf: i => aR[i * 4 + 2],
    update(dt, t, hp, hv) {
      // 气流轨迹：0 是主角现在的位置，后面每 .28 秒一个
      if (hp) { const sp = hv.length(); wt += dt; for (const d of wdir) d.w += dt; if (wt > .28) { wt = 0; for (let i = NW; i > 1; i--) { wake[i].copy(wake[i - 1]); wdir[i].copy(wdir[i - 1]); } wake[1].copy(wake[0]); wdir[1].copy(wdir[0]); } wake[0].set(hp.x, hp.y, hp.z, cl(sp / 70, 0, 1.2)); const k = 1 / Math.max(sp, 1e-3); wdir[0].set(hv.x * k, hv.y * k, hv.z * k, 0); }
      if (hp) { sv.set(hp.x, hp.y + 1, hp.z).sub(cam.position); const L = sv.length(); Un.uSight.value.set(sv.x, sv.y, sv.z, cl((26 - L) / 6)); }
      const C = cam.position, K = Math.tan(Math.PI / 8) / Math.tan(cam.fov * Math.PI / 360); Un.uLodK.value = K; cam.updateMatrixWorld(); cam.updateProjectionMatrix(); fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const F0 = E.focus, S1 = cam.getWorldDirection(sv).multiplyScalar(122.4).add(C), eye = U.uEyeP.value.z > 0; // 近景阴影那一级的中心
      for (const F of forms) for (const L of F.L) L.n = 0; const rm = 150 * 1.16 * 1.7 * K;
      for (const c of cT) {
        const dx = c.x - C.x, dy = c.y - C.y, dz = c.z - C.z, d2 = dx * dx + dy * dy + dz * dz, q = rm + HD; if (d2 > q * q) continue; const vis = inF(c.x, c.y, c.z, HD + 12);
        for (const i of c.l) {
          const j = i * 4, x = aP[j], y = aP[j + 1], z = aP[j + 2], s = aP[j + 3], F = forms[aR[j + 2]], d = Math.hypot(x - C.x, y - C.y, z - C.z), D1 = F.D1 * s * K; if (d > D1 * 1.16) continue; const f1 = cl((d - D1) / (D1 * .16)), z1 = f1 > 0 ? -f1 : 1, R = F.rad * s;
          if (eye || Math.hypot(x - S1.x, y - S1.y, z - S1.z) < 172 + R) push(F.L[3], i, z1); if (Math.hypot(x - F0.x, y + F.c.y * s - F0.y, z - F0.z) < 13 + R) push(F.L[2], i, 1);
          if (!vis || !inF(x, y + F.c.y * s, z, R + 2)) continue; const D0 = F.D0 * s * K, f0 = cl((d - D0) / (D0 * .2)); if (f0 < 1) push(F.L[0], i, f0 > 0 ? -f0 : 1); if (f0 > 0) push(F.L[1], i, f0 < 1 ? f0 : z1);
        }
      }
      for (const F of forms) F.L.forEach(fin);
      for (const L of gL) L.n = 0; fL.n = 0; const g1 = G1 * K, g0 = G0 * K, sp = U.uSpring.value > 0;
      const gp = (L, i, kf) => { if (L.n >= L.cap) return; const k = L.n++ * 4, j = i * 7, p = L.p.array, r = L.r.array, x = L.x.array; p[k] = GR[j]; p[k + 1] = GR[j + 1]; p[k + 2] = GR[j + 2]; p[k + 3] = GR[j + 6]; r[k] = i * 2.4; r[k + 1] = h1(i, 2.2); r[k + 2] = kf; x[k] = GR[j + 3]; x[k + 1] = GR[j + 4]; x[k + 2] = GR[j + 5]; x[k + 3] = h1(i, 4.4); };
      for (const c of cG) { const dx = c.x - C.x, dy = c.y - C.y, dz = c.z - C.z, q = g1 + HD; if (dx * dx + dy * dy + dz * dz > q * q || !inF(c.x, c.y, c.z, HD + 2)) continue; for (const i of c.l) { const j = i * 7, d = Math.hypot(GR[j] - C.x, GR[j + 1] - C.y, GR[j + 2] - C.z); if (d > g1 || !inF(GR[j], GR[j + 1], GR[j + 2], 2.5)) continue; const n = cl((d - g0) / (g0 * .5)); if (n < 1) gp(gL[0], i, 1 - n); if (n > 0) gp(gL[1], i, Math.min(n, 1.001 - cl((d / g1 - .6) / .4))); if (sp && h1(i, 7) < .34 && d < 80 * K) gp(fL, i, d / (80 * K)); } }
      gL.forEach(fin); fin(fL); st.live = forms.map(F => F.L.map(L => L.n).join('/')).join(' ') + ' 草' + gL.map(L => L.n).join('/') + ' 花' + fL.n;
    },
  };
}
