// 魇的雕刻：面具、断剑、刻纹、墨噪声、符字。只在烘焙时跑（build/wraith-bake.mjs），运行时只用 MASKS 和小工具。
const { min, max, abs, sin, cos, sqrt, floor, ceil, PI, hypot, imul, exp } = Math;
export const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, sm = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mx = (a, b, t) => a + (b - a) * t;
export const h3 = (x, y, z) => { let h = imul(x | 0, 374761393) ^ imul(y | 0, 668265263) ^ imul(z | 0, 2147483647 - 1640531527); h = imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const vn = (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h); return mx(mx(mx(h3(i, j, k), h3(i + 1, j, k), u), mx(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v), mx(mx(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), mx(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w) * 2 - 1; };

// ───────── 雕刻：SDF → 表面网格（surface nets），可按裂纹切成封闭的碎块 ─────────
const poly = (P, x, y) => { let d = 1e9, s = 1; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j], ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1], t = cl((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * t, by = wy - ey * t; d = min(d, bx * bx + by * by); const c1 = y >= a[1], c2 = y < b[1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * sqrt(d); };
const seg = (x, y, ax, ay, bx, by) => { const ex = bx - ax, ey = by - ay, t = cl(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)); return [hypot(x - ax - ex * t, y - ay - ey * t), t]; };
const seg3 = (x, y, z, a, b, r0, r1) => { const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], t = cl(((x - a[0]) * ex + (y - a[1]) * ey + (z - a[2]) * ez) / (ex * ex + ey * ey + ez * ez)); return hypot(x - a[0] - ex * t, y - a[1] - ey * t, z - a[2] - ez * t) - mx(r0, r1, t); };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
function sculpt(f, lo, hi, h, seeds) {
  const nx = ceil((hi[0] - lo[0]) / h) + 1, ny = ceil((hi[1] - lo[1]) / h) + 1, nz = ceil((hi[2] - lo[2]) / h) + 1, sy = nx, sz = nx * ny, g = new Float32Array(sz * nz), B = 5, R = B * h * 1.3, band = [];
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) { const d = f(lo[0] + (i + 2.5) * h, lo[1] + (j + 2.5) * h, lo[2] + (k + 2.5) * h), far = abs(d) > R;
    for (let c = k; c < min(nz, k + B); c++) for (let b = j; b < min(ny, j + B); b++) for (let a = i; a < min(nx, i + B); a++) { const q = a + sy * b + sz * c; g[q] = far ? d : f(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h); if (g[q] < h * 1.9) band.push(q); } }
  const S = seeds || [[0, 0]], K = S.length, JG = 7, jag = (x, y, z, s) => vn(x * JG + s, y * JG, z * JG) * .045 + vn(x * 21.7 + s, y * 21.7, z * 21) * .014;
  const cellJ = (k, u, v) => { let d = -9; const a = S[k]; for (let j = 0; j < K; j++) if (j !== k) { const b = S[j], ex = b[0] - a[0], ey = b[1] - a[1]; d = max(d, ((u - (a[0] + b[0]) / 2) * ex + (v - (a[1] + b[1]) / 2) * ey) / sqrt(ex * ex + ey * ey)); } return d + .003; }, cell = (k, x, y, z) => K < 2 ? -9 : cellJ(k, x + jag(x, y, z, 3), y + jag(x, y, z, 31));
  const pos = [], nor = [], pc = [], ed = [], idx = [], e = h * .35, w = new Float32Array(g.length).fill(1), vi = new Int32Array(g.length).fill(-1), n = band.length, ju = new Float32Array(n), jv = new Float32Array(n), C = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1], EA = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3], EB = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7], AX = [[1, sy, sz], [sy, sz, 1], [sz, 1, sy]];
  if (K > 1) for (let q = 0; q < n; q++) { const o = band[q], i = o % nx, j = (o / nx | 0) % ny, k = o / sz | 0, x = lo[0] + i * h, y = lo[1] + j * h, z = lo[2] + k * h; ju[q] = x + jag(x, y, z, 3); jv[q] = y + jag(x, y, z, 31); }
  for (let s = 0; s < K; s++) { const v0 = pos.length / 3, act = []; let cx = 0, cy = 0, cz = 0;
    for (let q = 0; q < n; q++) w[band[q]] = K > 1 ? max(g[band[q]], cellJ(s, ju[q], jv[q])) : g[band[q]];
    for (let b = 0; b < n; b++) if (w[band[b]] < 0) for (let c = 0; c < 8; c++) { const q = band[b] - C[c]; if (vi[q] !== -1) continue; let m = 0; for (let c = 0; c < 8; c++) if (w[q + C[c]] < 0) m |= 1 << c; if (m === 255) continue;
      let x = 0, y = 0, z = 0, N = 0; for (let E = 0; E < 12; E++) { const a = EA[E], b = EB[E]; if ((m >> a & 1) === (m >> b & 1)) continue; const va = w[q + C[a]], t = va / (va - w[q + C[b]]); x += mx(a & 1, b & 1, t); y += mx(a >> 1 & 1, b >> 1 & 1, t); z += mx(a >> 2, b >> 2, t); N++; }
      x = lo[0] + (q % nx + x / N) * h; y = lo[1] + ((q / nx | 0) % ny + y / N) * h; z = lo[2] + ((q / sz | 0) + z / N) * h; const F0 = f(x, y, z), D = cell(s, x, y, z), cut = D > F0 + h * .15, E = cut ? (x, y, z) => cell(s, x, y, z) : f, b0 = cut ? D : F0;
      let gx = E(x + e, y, z) - b0, gy = E(x, y + e, z) - b0, gz = E(x, y, z + e) - b0; const l = hypot(gx, gy, gz) || 1; vi[q] = pos.length / 3; act.push(q); pos.push(x, y, z); nor.push(gx / l, gy / l, gz / l); ed.push(cut ? 1 : 0); cx += x; cy += y; cz += z; }
    for (const q of act) { const a = w[q] < 0; for (const [o, u, v] of AX) { if (a === w[q + o] < 0) continue; const p = vi[q - u - v], r = vi[q - v], s = vi[q], t = vi[q - u]; if (p < 0 || r < 0 || t < 0) continue; a ? idx.push(p, r, s, p, s, t) : idx.push(p, s, r, p, t, s); } }
    for (const q of act) vi[q] = -1; const c = pos.length / 3 - v0, r = (s * .618 + .13) % 1; for (let i = 0; i < c; i++) pc.push(cx / c, cy / c, cz / c, r); }
  return { pos, nor, pc, ed, idx };
}

// ───────── 面具：三星堆的骨相。单位宽约 1，正面朝 +Z ─────────
const EAR = [[-.05, -.22], [-.05, .17], [.1, .27], [.4, .5], [.36, .2], [.25, .02], [.22, -.2], [.12, -.33], [.02, -.31]], CROWN = [[-.02, .38], [.1, .38], [.085, .56], [.2, .6], [.31, .7], [.355, .88], [.33, 1.06], [.25, 1.2], [.262, 1.02], [.235, .86], [.17, .755], [.085, .72], [.095, .95], [.075, 1.14], [-.02, 1.42]];
// a 脸宽 c 深 top 顶 bot 底 tap 收颌 eye[x,y,半长,半高,倾角] tube 纵目长 ear 耳大小 mouth[y,宽,上翘,缝高] cut 断面[nx,ny,偏] crest 额饰
export const MASKS = [
  { a: .5, c: .4, top: .5, bot: -.56, tap: .8, eye: [.235, .07, .175, .078, .3], tube: .3, ear: 1, mouth: [-.31, .37, .32, .012], cut: [[.75, .66, .56]], seeds: [[-.3, .3], [.25, .34], [-.35, -.2], [.05, .02], [.33, -.15], [-.05, -.45], [-.7, .1], [.7, .1]] },
  { a: .52, c: .38, top: .46, bot: -.54, tap: .86, eye: [.245, .06, .2, .085, .36], tube: 0, ear: 1.1, mouth: [-.32, .4, .2, .02], cut: [[-.72, -.7, .5]], seeds: [[-.25, .32], [.32, .28], [-.3, 0], [.12, -.08], [.36, -.3], [0, -.42], [-.72, .12], [.72, .12]] },
  { a: .47, c: .42, top: .55, bot: -.6, tap: .74, eye: [.225, .08, .17, .06, .42], tube: 0, ear: .95, mouth: [-.36, .32, -.18, .03], cut: [[.86, -.5, .15], [-.4, .92, .62]], seeds: [[-.3, .4], [.12, .4], [-.3, .05], [.02, .1], [-.25, -.3], [-.02, -.5], [-.66, .1]] },
  { a: .36, c: .44, top: .66, bot: -.86, tap: .34, eye: [.17, .1, .17, .04, .62], tube: 0, ear: .72, ey: .06, eb: 1.05, mouth: [-.4, .12, 0, .07], cut: [[-.8, .6, .68]], blade: 1, seeds: [[-.2, .45], [.2, .5], [-.18, .08], [.2, .1], [0, -.25], [.02, -.65], [-.5, .15], [.5, .15]] },
  { a: .46, c: .42, top: .52, bot: -.56, tap: .9, eye: [.215, .05, .16, .075, -.3], tube: 0, ear: .8, mouth: [-.32, .14, -.6, .085], cut: [[.3, .95, .53]], seeds: [[-.22, .35], [.24, .3], [-.3, -.05], [.06, .0], [.32, -.2], [-.06, -.45], [-.6, .05], [.6, .05]] },
  { a: .52, c: .42, top: .5, bot: -.62, tap: .84, eye: [.24, .06, .19, .072, .34], tube: 0, ear: 1.3, mouth: [-.35, .42, .22, .016], cut: [], crest: 1, seeds: [[-.28, .35], [.25, .33], [-.36, .0], [.02, .05], [.36, -.05], [-.22, -.4], [.24, -.42], [-.8, .15], [.8, .15], [0, .85]] },
];
function maskFn(m) {
  const [ex, ey, el, eh, et] = m.eye, ce = cos(et), se = sin(et), vr = (el * el + eh * eh) / (2 * eh), vo = vr - eh, [my, mw, mc, ms] = m.mouth, k = m.a / .5;
  // 二维特征：都用 |x|
  const almond = (ax, y) => { const u = (ax - ex) * ce + (y - ey) * se, v = -(ax - ex) * se + (y - ey) * ce; return hypot(u, abs(v) + vo) - vr; };
  const brow = (ax, y) => { const x = (ax - ex) / k, u = x * ce + (y - ey - .175) * se, v = -x * se + (y - ey - .175) * ce + u * u * .75 - .012; const t = cl((u + .2) / .46), w = .05 * sm(-.05, .18, t) * (1 - .82 * sm(.45, 1, t)) + .006; return max(abs(v) - w, abs(u - .03) - .235); };
  const lip = (ax, y) => { const v = y - my - mc * ax * ax; return [max(abs(v) - .042 * (1 - .55 * sm(.3, 1, ax / mw)) - ms, ax - mw), max(abs(v) - ms * (1 - .7 * sm(.2, 1, ax / mw)), ax - mw + .03), v]; };
  const noseT = ey + .1, noseB = ey - .215, nose = (ax, y) => { const t = cl((noseT - y) / (noseT - noseB)), w = (.036 + .085 * t ** 1.5) * k; if (y > noseT + .06 || y < noseB - .03) return 0; const hh = (.045 + .15 * t ** 1.25) * sm(noseB - .025, noseB + .018, y) * sm(noseT + .06, noseT - .05, y); return hh * max(0, 1 - max(0, ax - .012) / w) ** .85; };
  const wing = (ax, y) => { const d = hypot((ax - .098 * k) / .052, (y - noseB - .038) / .042); return .075 * sqrt(max(0, 1 - d * d)); };
  const relief = (ax, y) => { const b = brow(ax, y), a = almond(ax, y), [l, , lv] = lip(ax, y); let h = .05 * sm(.004, -.014, b); h = max(h, .03 * sm(.034, .022, a)); h -= .035 * sm(.0, .05, .05 - abs(a - .07)) * (b > .01 ? 1 : 0) * .5; h = max(h, nose(ax, y), wing(ax, y)); h = max(h, (.034 + .012 * cos(lv * 40)) * sm(.004, -.01, l));
    h += .032 * exp(-(((ax - .33 * k) / .11) ** 2) - ((y - ey + .2) / .09) ** 2); // 颧骨
    const f = seg(ax, y, .13 * k, noseB + .05, mw * .97, my + .12); h -= .02 * exp(-((f[0] / .018) ** 2)) * (1 - f[1] * .5); h += .022 * sm(m.bot + .1, m.bot + .085, y) + .02 * sm(m.top - .075, m.top - .06, y); return h; };
  const es = m.ear, eb = m.eb ?? .62, ces = cos(eb), ses = sin(eb), ec = [m.a * .93, (m.ey ?? 0), -.02], earUV = (ax, y, z) => { const dx = ax - ec[0], dz = z - ec[2]; return [(dx * ces - dz * ses) / es, (y - ec[1]) / es, (dx * ses + dz * ces) / es]; };
  const cr = (x, y) => max(poly(CROWN, abs(x), y), -(poly(CROWN, abs(x) * 1.0, y) + .03) - 9);
  const fn = (x, y, z) => { const ax = abs(x), t = sm(m.bot, .15, y), a = m.a * mx(m.tap, 1, t) * (m.blade ? 1 - .42 * sm(.12, .7, y) : 1), zz = z + .1 * max(0, y - .12) ** 1.4 * 2 + .16 * max(0, -.3 - y) ** 1.5, px = ax / a, pz = max(0, zz + .02) / m.c, p = 2.7, F = (px ** p + pz ** p) ** (1 / p); let o = (F - 1) * mx(m.c, a, cl(px / (px + pz + 1e-4))) * .94;
    if (m.blade) o -= .07 * max(0, 1 - ax / .05) * sm(-.1, .3, y) * (z > 0 ? 1 : 0);
    const h = z > 0 ? relief(ax, y) * sm(.02, .12, z) : 0; o -= h; let d = max(o, -(o + h + .048), -.12 - z); const ch = m.blade ? .5 * ax : .1 * ax * ax; d = max(d, y - m.top + .62 * ax * ax + .25 * max(0, .3 - z) * (m.crest ? .6 : 1), m.bot + ch - y);
    if (z > .05) d = max(d, .016 - almond(ax, y) - .032, -lip(ax, y)[1]); if (m.crest && z > .05) d = max(d, .03 - max(abs(x), abs(y - ey - .2)));
    if (m.tube) { const r = hypot(ax - ex, y - ey - .005 - .12 * (z - .3)), L = .3 + m.tube; d = min(d, max(r - .083 - .012 * sm(L - .05, L - .035, z), .05 - r, .2 - z, z - L)); }
    const [u, v, n] = earUV(ax, y, z), pe = poly(EAR, u, v), sh = poly(EAR, u * 1.35 - .03, v * 1.3 - .02); let ear = max(pe, abs(n) - .03 - .016 * sm(-.034, -.024, pe) + .012 * sm(0, .02, .03 - abs(sh))) * es; ear = max(ear, .035 * es - hypot((u - .12) * es, (v + .25) * es)); d = min(d, ear);
    if (m.crest) d = min(d, max(cr(x, y), abs(z - .33 + (y - .45) * .22 + ax * ax * .5) - .02 - .012 * sm(-.022, -.014, cr(x, y))));
    for (const [nx, ny, of] of m.cut) d = max(d, x * nx + y * ny - of + vn(x * 9, y * 9, z * 4) * .035 + vn(x * 23, y * 23, z * 9) * .012); return d; };
  return { fn, almond, brow, lip, nose, wing, earUV, cr };
}
// 正面投影的刻纹图：R 云雷纹 G 贴金 B 墨渍
function maskTex(m, F, S = 512) {
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d', { willReadFrequently: true }), k = S / 2; c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.setTransform(k, 0, 0, -k, k, k * 1.25); c.strokeStyle = '#fff'; c.lineWidth = .0085; c.lineJoin = 'miter';
  const key = (x, y, s, fx, fy) => { c.beginPath(); const P = [[-.5, -.5], [.5, -.5], [.5, .5], [-.34, .5], [-.34, -.2], [.2, -.2], [.2, .22], [-.06, .22], [-.06, .04]]; P.forEach(([a, b], i) => c[i ? 'lineTo' : 'moveTo'](x + a * s * fx, y + b * s * fy)); c.stroke(); };
  const rows = (x0, x1, y0, n, s, dy = 0) => { for (const S of [1, -1]) for (let r = 0; r < n; r++) for (let x = x0; x <= x1; x += s * 1.22) key(S * x, y0 + r * s * 1.2 + dy * (x - x0), s, S * ((r & 1) ? 1 : -1), (r & 1) ? 1 : -1); };
  rows(.11, m.a - .06, m.top - .13, 1, .068); rows(.2, m.a - .08, m.eye[1] - .22, 2, .06, .12); rows(.05, m.a * m.tap - .08, m.bot + .135, m.blade ? 1 : 2, .056);
  const im = c.getImageData(0, 0, S, S), D = im.data; for (let j = 0, q = 0; j < S; j++) for (let i = 0; i < S; i++, q += 4) { const x = (i + .5) / k - 1, y = 1.25 - (j + .5) / k, ax = abs(x), b = F.brow(ax, y), a = F.almond(ax, y), l = F.lip(ax, y)[0], on = ax < m.a * .97, nn = F.nose(ax, y), w = F.wing(ax, y); let r = D[q];
    if (b < .02 || a < .055 || l < .025 || nn > .01 || w > 0) r = 0; let g = 0; if (on) { g = max(sm(.004, -.004, b), sm(.036, .03, a), sm(.004, -.004, l) * .9, sm(.03, .06, nn), sm(.01, .03, w), sm(m.top - .078, m.top - .068, y), sm(m.bot + .098, m.bot + .088, y)); }
    else { const u = (ax - m.a * .93) / (cos(m.eb ?? .62) * m.ear), v = (y - (m.ey ?? 0)) / m.ear, p = poly(EAR, u, v); g = sm(-.036, -.028, p); const f = poly(EAR, u * 1.35 - .03, v * 1.3 - .02); r = max(r, 255 * sm(.012, .004, abs(f + .02))); g = max(g, sm(-.06, -.07, f) * .7); }
    if (m.crest && y > m.top - .02) g = 1; let ink = 0; for (const [ix, iy, L, wd] of [[m.eye[0], m.eye[1] - m.eye[3], .42, .05], [m.eye[0] - .09, m.eye[1] - .05, .26, .03], [m.mouth[1] * .5, m.mouth[0], .3, .05], [.04, m.mouth[0], .34, .04]]) { const s = x > 0 ? 1 : 0, dx = ax - ix - vn(y * 6, s * 9 + ix * 40, 1) * .035, t = (iy - y) / (L * (.7 + .5 * vn(ix * 31, s * 7, 5))); if (t > -.05 && t < 1) ink = max(ink, sm(1, .2, abs(dx) / (wd * (1 - t * .8)))); }
    D[q] = r; D[q + 1] = g * 255; D[q + 2] = ink * 255; D[q + 3] = 255; }
  return new Uint8Array(D.buffer);
}

function noise3D(S = 64) { // 可平铺梯度噪声，四通道拉满对比
  const D = new Float32Array(S * S * S * 4), G = Array.from({ length: 256 }, (_, i) => { const a = h3(i, 1, 2) * 6.2832, z = h3(i, 5, 3) * 2 - 1, r = sqrt(1 - z * z); return [r * cos(a), r * sin(a), z]; });
  const pn = (x, y, z, P, s) => { const i = floor(x), j = floor(y), k = floor(z), f = x - i, g = y - j, h = z - k, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10), w = h * h * h * (h * (h * 6 - 15) + 10); const d = (a, b, c) => { const e = G[h3((i + a) % P + s * 17, (j + b) % P, (k + c) % P) * 256 | 0]; return e[0] * (f - a) + e[1] * (g - b) + e[2] * (h - c); }; return mx(mx(mx(d(0, 0, 0), d(1, 0, 0), u), mx(d(0, 1, 0), d(1, 1, 0), u), v), mx(mx(d(0, 0, 1), d(1, 0, 1), u), mx(d(0, 1, 1), d(1, 1, 1), u), v), w); };
  const cfg = [[4, 4, .55], [4, 2, .4], [8, 3, .5], [3, 3, .45]], lo = [9, 9, 9, 9], hi = [-9, -9, -9, -9]; let q = 0; for (let k = 0; k < S; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) for (let c = 0; c < 4; c++, q++) { let [P, o, g] = cfg[c], a = 1, v = 0; for (; o--; P *= 2, a *= g) v += a * pn(i / S * P, j / S * P, k / S * P, P, c * 7 + o); D[q] = v; lo[c] = min(lo[c], v); hi[c] = max(hi[c], v); }
  const B = new Uint8Array(D.length); for (let i = 0; i < D.length; i++) { const c = i & 3; B[i] = cl(.5 + D[i] / (hi[c] - lo[c]) * 1.35) * 255; } return B;
}
function glyphs() { // 十六个像小篆的符：匀线、对称、上下叠三件，一根中轴穿起来
  const S = 1024, q = S / 4, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#fff';
  const P = { // 每件画在 [-1,1]×[-.5,.5]，y 向下
    roof: () => { M(-.62, .42); Q(-.66, -.3, 0, -.36); Q(.66, -.3, .62, .42); M(0, -.36); L(0, -.6); }, box: () => { c.roundRect(-.44, -.34, .88, .68, .2); M(-.44, 0); L(.44, 0); }, eye: () => { M(-.6, 0); Q(0, -.62, .6, 0); Q(0, .62, -.6, 0); M(.13, 0); c.arc(0, 0, .13, 0, 7); }, hill: () => { M(-.62, -.3); L(-.62, .2); Q(-.62, .36, -.4, .36); L(.4, .36); Q(.62, .36, .62, .2); L(.62, -.3); M(0, -.48); L(0, .36); }, legs: () => { M(-.1, -.4); Q(-.16, .16, -.66, .42); M(.1, -.4); Q(.16, .16, .66, .42); },
    curl: () => { for (const s of [-1, 1]) { M(0, -.36); C(s * .8, -.5, s * .82, .4, s * .4, .3); C(s * .16, .24, s * .3, -.06, s * .46, .04); } }, bars: () => { M(-.6, -.26); L(.6, -.26); M(-.4, .02); L(.4, .02); M(-.6, .3); L(.6, .3); }, horn: () => { for (const s of [-1, 1]) { M(s * .12, .4); C(s * .16, -.06, s * .7, .1, s * .6, -.44); } M(-.3, .4); L(.3, .4); }, rain: () => { M(-.62, .4); L(-.62, -.1); Q(-.62, -.32, -.4, -.32); L(.4, -.32); Q(.62, -.32, .62, -.1); L(.62, .4); for (const x of [-.3, .3]) for (const y of [-.06, .24]) { M(x, y); L(x, y + .08); } M(0, -.5); L(0, .4); }, fire: () => { M(0, -.46); C(.1, 0, -.5, .1, -.6, .42); M(0, -.46); C(-.1, 0, .5, .1, .6, .42); M(-.5, -.3); L(-.4, -.02); M(.5, -.3); L(.4, -.02); } };
  const M = (x, y) => c.moveTo(x, y), L = (x, y) => c.lineTo(x, y), Q = (a, b, x, y) => c.quadraticCurveTo(a, b, x, y), C = (a, b, d, e, x, y) => c.bezierCurveTo(a, b, d, e, x, y), T = ['roof eye legs', 'hill box fire', 'horn eye curl', 'rain box legs', 'fire bars hill', 'roof curl bars', 'horn box legs', 'rain curl fire', 'hill eye bars', 'roof bars curl', 'eye curl legs', 'horn rain fire', 'curl box hill', 'fire eye legs', 'roof fire box', 'rain eye horn'];
  T.forEach((t, i) => { t.split(' ').forEach((n, k) => { c.setTransform(q * .4, 0, 0, q * .27, (i % 4 + .5) * q, ((i / 4 | 0) + .2 + k * .3) * q); c.beginPath(); P[n](); c.resetTransform(); c.lineWidth = q * .036; c.stroke(); }); });
  const a = c.getImageData(0, 0, S, S), b = document.createElement('canvas'); b.width = b.height = S; const d = b.getContext('2d'); d.filter = `blur(${q * .055}px)`; d.drawImage(cv, 0, 0); const g = d.getImageData(0, 0, S, S).data; for (let i = 0; i < g.length; i += 4) { a.data[i + 1] = min(255, g[i] * 1.5); a.data[i + 2] = 0; } return new Uint8Array(a.data.buffer);
}
// 断剑连着握剑的手：柄在原点，剑身朝 +Y，刃朝 ±X
const swordFn = (L, sd) => (x, y, z) => { const ax = abs(x), az = abs(z), w = mx(.17, .12, cl((y - .3) / 2.6)) * (1 + .12 * exp(-(((y - .55) / .14) ** 2))); let b = (ax / w + az / .03 - 1) * .029; b = max(b, .3 - y, y - L - x * 1.6 * (sd > .5 ? 1 : -1) - vn(x * 13 + sd * 9, y * 9, sd) * .16); b = max(b, .035 - hypot(ax - w - .012, y - .9 - sd)); 
  const g = max(ax - .24 + .3 * max(0, y - .27), abs(y - .25 - ax * .22) - .035, az - .05) ; const grip = max(hypot(x, z) - .038 - .006 * cos(y * 90), abs(y) - .28), pm = max(hypot(hypot(x, y + .34) - .062, z) - .022); let d = min(b, g, grip, pm);
  for (let i = 0; i < 4; i++) { const yy = .13 - i * .082, r = .036 - .003 * i; let f = seg3(x, y, z, [-.075, yy, -.03], [-.03, yy + .01, .085], r, r); f = min(f, seg3(x, y, z, [-.03, yy + .01, .085], [.06, yy + .005, .07], r, r * .9), seg3(x, y, z, [.06, yy + .005, .07], [.075, yy, -.01], r * .9, r * .55)); d = smin(d, f, .012); } d = smin(d, seg3(x, y, z, [-.085, .1, -.045], [-.075, -.12, -.045], .055, .05), .03); return min(d, smin(seg3(x, y, z, [-.1, .06, -.05], [-.18, .0, -.16], .06, .055), seg3(x, y, z, [-.05, .17, -.02], [.03, .19, .06], .034, .024), .03)); };

// ───────── 全部产物：网格 [名, 裸数组]，贴图 [名, 边长, 字节] ─────────
export function carveAll() {
  const mesh = [], tex = [['noise', 64, noise3D()], ['glyph', 1024, glyphs()]], lo = [-1.2, -1, -.35], hi = [1.2, 1.5, .8];
  MASKS.forEach((m, i) => { const F = maskFn(m), big = i === 5, S = big ? 768 : 512; tex.push(['mask' + i, S, maskTex(m, F, S)]); mesh.push([`mask${i}a`, sculpt(F.fn, lo, hi, big ? .0145 : .017, m.seeds)], [`mask${i}b`, sculpt(F.fn, lo, hi, .05, m.seeds)]); });
  [[1.75, .2], [2.35, .7]].forEach(([L, sd], i) => mesh.push(['sword' + i, sculpt(swordFn(L, sd), [-.36, -.5, -.3], [.36, L + .5, .2], .0125)])); return { mesh, tex };
}
