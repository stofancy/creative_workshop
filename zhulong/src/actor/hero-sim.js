// 约束粒子求解器：坐标系原点跟着主角平移、轴向不转。瞬移天然安全，速度只以风和惯性力的形式进来。
export class Sim {
  constructor(max) {
    this.max = max; this.n = 0; const F = k => new Float64Array(max * k);
    this.X = F(3); this.O = F(3); this.W = F(1); this.Nn = F(3); this.A = F(3); this.B = F(3); // 位置、上一步、逆质量、法线、风速、备用
    this.kn = F(1); this.kt = F(1); this.g = F(1); this.dm = F(1); this.ws = F(1); this.tb = F(1); // 法向/切向风阻、重力、阻尼、受风比例、湍流
    this.c = []; this.pins = []; this.soft = []; this.teth = []; this.grids = []; this.groups = []; this.layers = []; this.weld = []; this.mid = []; this.off = [0, 0, 0]; this.hp = 1 / 240; this.time = 0;
  }
  add(x, y, z, w, o) { const i = this.n++, k = i * 3; this.X[k] = this.O[k] = x; this.X[k + 1] = this.O[k + 1] = y; this.X[k + 2] = this.O[k + 2] = z; this.W[i] = w; this.kn[i] = o.kn ?? 5; this.kt[i] = o.kt ?? .8; this.g[i] = o.g ?? 1; this.dm[i] = o.dm ?? .6; this.ws[i] = o.ws ?? 1; this.tb[i] = o.tb ?? 1; return i; }
  link(a, b, ks, kc, rest) { const X = this.X, r = rest ?? Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]); this.c.push([a, b, r, ks, kc]); return r; }
  // 布片：cols×rows，pos(列,行) 给静止形状；wrap 首尾相接
  grid(cols, rows, wrap, pos, o) {
    const b = this.n, id = (c, r) => b + r * cols + (wrap ? (c + cols) % cols : c), X = this.X; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const p = pos(c, r), k = r / (rows - 1); this.add(p.x, p.y, p.z, 1, { ...o, ws: (o.ws ?? 1) * (typeof o.wr === 'function' ? o.wr(c / (cols - 1), k) : 1) }); }
    const C = wrap ? cols : cols - 1, ks = o.ks ?? 1, kc = o.kc ?? .35, sh = o.sh ?? .25, bu = o.bu ?? .06, bv = o.bv ?? .1;
    for (let r = 0; r < rows; r++) { // 从上往下，拉伸收敛快
      if (r) for (let c = 0; c < cols; c++) this.link(id(c, r - 1), id(c, r), ks, ks);
      for (let c = 0; c < C; c++) this.link(id(c, r), id(c + 1, r), ks, kc);
      if (r) for (let c = 0; c < C; c++) { this.link(id(c, r - 1), id(c + 1, r), sh, sh * .4); this.link(id(c + 1, r - 1), id(c, r), sh, sh * .4); }
      if (r > 1) for (let c = 0; c < cols; c++) this.link(id(c, r - 2), id(c, r), 0, bv);
      if (cols > 2) for (let c = 0; c < (wrap ? cols : cols - 2); c++) this.link(id(c, r), id(c + 2, r), 0, bu);
    }
    // 跨多列的只拉不推：横向拉力一步传到底，布不会在腿前被扯开
    for (const st of o.far || []) for (let r = 1; r < rows; r++) for (let c = 0; c + (wrap ? 0 : st) < cols; c++) { let L = 0; for (let k = 0; k < st; k++) { const i = id((c + k) % cols, r) * 3, j = id((c + k + 1) % cols, r) * 3; L += Math.hypot(X[i] - X[j], X[i + 1] - X[j + 1], X[i + 2] - X[j + 2]); } this.link(id(c, r), id((c + st) % cols, r), 1, 0, L * 1.01); }
    const g = { b, cols, rows, wrap, id }; g.w = []; for (let r = 0; r < rows; r++) { let s = 0; for (let c = 0; c < C; c++) { const i = id(c, r) * 3, j = id(c + 1, r) * 3; s += Math.hypot(X[i] - X[j], X[i + 1] - X[j + 1], X[i + 2] - X[j + 2]); } g.w.push(s); }
    g.l = []; for (let c = 0; c < cols; c++) { let s = 0; for (let r = 1; r < rows; r++) { const i = id(c, r) * 3, j = id(c, r - 1) * 3; s += Math.hypot(X[i] - X[j], X[i + 1] - X[j + 1], X[i + 2] - X[j + 2]); } g.l.push(s); }
    this.grids.push(g); return g;
  }
  tether(i, a, max) { this.teth.push([i, a, max]); }
  freeze() {
    this.mid = new Int32Array(this.mid);
    const n = this.c.length; this.ci = new Int32Array(n * 2); this.cf = new Float64Array(n * 5); this.c.forEach(([a, b, r, ks, kc], k) => { const wa = this.W[a], wb = this.W[b], s = wa + wb || 1; this.ci[k * 2] = a * 3; this.ci[k * 2 + 1] = b * 3; this.cf.set([r, ks, kc, wa / s, wb / s], k * 5); }); this.nc = n;
    this.ti = new Int32Array(this.teth.flatMap(t => [t[0] * 3, t[1] * 3])); this.tf = new Float64Array(this.teth.map(t => t[2])); this.c = this.teth = null;
    this.pt = new Float64Array(this.pins.length * 3); this.po = new Float64Array(this.pins.length * 3); this.sp = new Float64Array(this.soft.length * 3);
  }
  // 每帧一次：布面法线、逐粒子风速
  field(wind, turb, gust, dt) {
    const { X, Nn, A, n, ws, tb, grids, off } = this; this.time += dt; const T = this.time; for (let k = 0; k < 3; k++) off[k] += wind[k] * gust * dt;
    for (const { cols, rows, wrap, b } of grids) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = (b + r * cols + c) * 3, l = (b + r * cols + (c ? c - 1 : wrap ? cols - 1 : 0)) * 3, q = (b + r * cols + (c < cols - 1 ? c + 1 : wrap ? 0 : c)) * 3, u = r ? i - cols * 3 : i, d = r < rows - 1 ? i + cols * 3 : i;
      const ax = X[q] - X[l], ay = X[q + 1] - X[l + 1], az = X[q + 2] - X[l + 2], bx = X[d] - X[u], by = X[d + 1] - X[u + 1], bz = X[d + 2] - X[u + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-9); Nn[i] = x * m; Nn[i + 1] = y * m; Nn[i + 2] = z * m;
    }
    const wx = wind[0], wy = wind[1], wz = wind[2], sin = Math.sin;
    for (let i = 0; i < n; i++) {
      const k = i * 3, x = X[k] - off[0], y = X[k + 1] - off[1], z = X[k + 2] - off[2], e = turb * tb[i];
      const a = sin(x * 3.1 + z * 4.3 + 1.7 * sin(y * 2.3 + T * .9)), b = sin(y * 5.2 - z * 3.7 + x * 2.1 + 1.3 * a + T * .7), c = sin(z * 7.9 + x * 6.7 - y * 4.1 + 1.1 * b), d = sin(T * .83 + z * .9) * .5;
      A[k] = wx * ws[i] + e * (a * .75 + c * .35 + d); A[k + 1] = wy * ws[i] + e * (b * .72 - c * .30 + .12); A[k + 2] = wz * ws[i] + e * (a * b * .55 + c * .22);
    }
  }
  step(h, grav, acc, f) {
    const { X, O, W, Nn, A, n, kn, kt, g, dm } = this, hr = h / this.hp, h2 = h * h; this.hp = h; const ax = -acc[0], ay = -acc[1], az = -acc[2], lim = 30 * h;
    for (let i = 0; i < n; i++) {
      if (W[i] === 0) continue; const k = i * 3, x = X[k], y = X[k + 1], z = X[k + 2]; let vx = (x - O[k]) * hr, vy = (y - O[k + 1]) * hr, vz = (z - O[k + 2]) * hr;
      const rx = A[k] - vx / h, ry = A[k + 1] - vy / h, rz = A[k + 2] - vz / h, nx = Nn[k], ny = Nn[k + 1], nz = Nn[k + 2], d = (rx * nx + ry * ny + rz * nz) * kn[i], t = kt[i], q = 1 - dm[i] * h;
      vx = vx * q + (rx * t + nx * d + ax) * h2; vy = vy * q + (ry * t + ny * d + ay - grav * g[i]) * h2; vz = vz * q + (rz * t + nz * d + az) * h2;
      const m = vx * vx + vy * vy + vz * vz; if (m > lim * lim) { const s = lim / Math.sqrt(m); vx *= s; vy *= s; vz *= s; } O[k] = x; O[k + 1] = y; O[k + 2] = z; X[k] = x + vx; X[k + 1] = y + vy; X[k + 2] = z + vz;
    }
    const { pins, pt, po } = this; for (let p = 0, k = 0; p < pins.length; p++, k += 3) { const i = pins[p].i * 3; for (let e = 0; e < 3; e++) { O[i + e] = X[i + e]; X[i + e] = po[k + e] + (pt[k + e] - po[k + e]) * f; } }
    const { soft, sp } = this; for (let p = 0, k = 0; p < soft.length; p++, k += 3) { const i = soft[p].i * 3, s = soft[p].k; X[i] += (sp[k] - X[i]) * s; X[i + 1] += (sp[k + 1] - X[i + 1]) * s; X[i + 2] += (sp[k + 2] - X[i + 2]) * s; }
    const { ci, cf, nc } = this;
    for (let c = 0, p = 0, q = 0; c < nc; c++, p += 2, q += 5) {
      const a = ci[p], b = ci[p + 1], dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2], l2 = dx * dx + dy * dy + dz * dz, r = cf[q], k = l2 > r * r ? cf[q + 1] : cf[q + 2]; if (k === 0) continue;
      const l = Math.sqrt(l2) + 1e-9, s = k * (l - r) / l, wa = s * cf[q + 3], wb = s * cf[q + 4]; X[a] += dx * wa; X[a + 1] += dy * wa; X[a + 2] += dz * wa; X[b] -= dx * wb; X[b + 1] -= dy * wb; X[b + 2] -= dz * wb;
    }
    const { ti, tf } = this; for (let t = 0; t < tf.length; t++) { const i = ti[t * 2], a = ti[t * 2 + 1], dx = X[i] - X[a], dy = X[i + 1] - X[a + 1], dz = X[i + 2] - X[a + 2], l2 = dx * dx + dy * dy + dz * dz, m = tf[t]; if (l2 > m * m) { const s = m / Math.sqrt(l2); X[i] = X[a] + dx * s; X[i + 1] = X[a + 1] + dy * s; X[i + 2] = X[a + 2] + dz * s; } }
  }
  // C：胶囊 [ax,ay,az,bx,by,bz,ra,rb]
  collide(C, from = 0) { // from：跳过前几组
    const { X, O, W } = this;
    for (let gi = from; gi < this.groups.length; gi++) { const g = this.groups[gi]; for (const ci of g.col) {
      const o = ci * 8, ax = C[o], ay = C[o + 1], az = C[o + 2], dx = C[o + 3] - ax, dy = C[o + 4] - ay, dz = C[o + 5] - az, dd = 1 / (dx * dx + dy * dy + dz * dz + 1e-9), ra = C[o + 6] + g.m, dr = C[o + 7] - C[o + 6], R = Math.max(ra, ra + dr), fr = g.f;
      for (let i = g.a; i < g.b; i++) {
        const k = i * 3, px = X[k] - ax, py = X[k + 1] - ay, pz = X[k + 2] - az; let t = (px * dx + py * dy + pz * dz) * dd; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t, l2 = qx * qx + qy * qy + qz * qz; if (l2 > R * R) continue; const r = ra + dr * t; if (l2 > r * r || W[i] === 0) continue;
        const l = Math.sqrt(l2) + 1e-9, s = (r - l) / l; X[k] += qx * s; X[k + 1] += qy * s; X[k + 2] += qz * s;
        O[k] += (X[k] - O[k]) * fr; O[k + 1] += (X[k + 1] - O[k + 1]) * fr; O[k + 2] += (X[k + 2] - O[k + 2]) * fr;
      }
    } }
  }
  // 横向布边的中点也和腿碰：腿钻不进两列之间
  mids(C, col, m) {
    const { X, O } = this, M = this.mid; for (const ci of col) { const o = ci * 8, ax = C[o], ay = C[o + 1], az = C[o + 2], dx = C[o + 3] - ax, dy = C[o + 4] - ay, dz = C[o + 5] - az, dd = 1 / (dx * dx + dy * dy + dz * dz), ra = C[o + 6] + m, dr = C[o + 7] - C[o + 6], R = Math.max(ra, ra + dr), R2 = R * R;
      for (let k = 0; k < M.length; k += 2) { const a = M[k], b = M[k + 1], px = (X[a] + X[b]) * .5 - ax, py = (X[a + 1] + X[b + 1]) * .5 - ay, pz = (X[a + 2] + X[b + 2]) * .5 - az; let t = (px * dx + py * dy + pz * dz) * dd; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t, l2 = qx * qx + qy * qy + qz * qz; if (l2 > R2) continue; const r = ra + dr * t; if (l2 > r * r) continue;
        const s = r / (Math.sqrt(l2) + 1e-9) - 1; X[a] += qx * s; X[b] += qx * s; X[a + 1] += qy * s; X[b + 1] += qy * s; X[a + 2] += qz * s; X[b + 2] += qz * s; O[a] += qx * s * .5; O[b] += qx * s * .5; O[a + 1] += qy * s * .5; O[b + 1] += qy * s * .5; O[a + 2] += qz * s * .5; O[b + 2] += qz * s * .5; } }
  }
  // 缝合：两侧取中点，速度也取平均
  sew() { const { X, O, weld: L } = this; for (let k = 0; k < L.length; k += 2) { const a = L[k], b = L[k + 1]; for (let e = 0; e < 3; e++) { X[a + e] = X[b + e] = (X[a + e] + X[b + e]) * .5; O[a + e] = O[b + e] = (O[a + e] + O[b + e]) * .5; } } }
  // 外层压在内层外面：L = {i, a,b,c,d(内层四点), w[4], th}
  layer() {
    const { X, O, Nn } = this;
    for (const L of this.layers) {
      const { a, b, c, d } = L, w = L.w, k = L.i * 3, x = X[a] * w[0] + X[b] * w[1] + X[c] * w[2] + X[d] * w[3], y = X[a + 1] * w[0] + X[b + 1] * w[1] + X[c + 1] * w[2] + X[d + 1] * w[3], z = X[a + 2] * w[0] + X[b + 2] * w[1] + X[c + 2] * w[2] + X[d + 2] * w[3];
      const nx = Nn[a] * w[0] + Nn[b] * w[1] + Nn[c] * w[2] + Nn[d] * w[3], ny = Nn[a + 1] * w[0] + Nn[b + 1] * w[1] + Nn[c + 1] * w[2] + Nn[d + 1] * w[3], nz = Nn[a + 2] * w[0] + Nn[b + 2] * w[1] + Nn[c + 2] * w[2] + Nn[d + 2] * w[3];
      const dx = X[k] - x, dy = X[k + 1] - y, dz = X[k + 2] - z, s = dx * nx + dy * ny + dz * nz; if (s > L.th || dx * dx + dy * dy + dz * dz > .05) continue; const e = Math.min(L.th - s, .02) * .5, m = e / (nx * nx + ny * ny + nz * nz + .05);
      X[k] += nx * m; X[k + 1] += ny * m; X[k + 2] += nz * m; O[k] += nx * m * .9; O[k + 1] += ny * m * .9; O[k + 2] += nz * m * .9; for (let e = 0; e < 4; e++) { const j = e === 0 ? a : e === 1 ? b : e === 2 ? c : d, q = m * w[e] * L.back; X[j] -= nx * q; X[j + 1] -= ny * q; X[j + 2] -= nz * q; O[j] -= nx * q * .9; O[j + 1] -= ny * q * .9; O[j + 2] -= nz * q * .9; }
    }
  }
}
