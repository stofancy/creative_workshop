// 骨架与程序化姿势。所有解算在「剑坐标」里做（+Z 剑尖，脚踩 y=0），最后转到世界轴向、以主角为原点的空间。
import * as THREE from 'three';
const V = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4, D = Math.PI / 180, v = (x = 0, y = 0, z = 0) => new V(x, y, z), cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = x => { x = cl(x); return x * x * (3 - 2 * x); };
// 姿势：pel 骨盆偏移，pr 骨盆[转,俯,侧]，ch 胸[转,俯,侧]，hd 头[转,俯]，ft 前后脚位置
// 手臂都写在胸的坐标里：[方向xyz, 伸展, 肘朝向xyz, 指尖朝向xyz, 手背朝向xyz, 剑指0/1]
const BACK = [-.12, -.31, -.150, .372, .75, -.15, -.65, -.93, -.20, .02, .05, .25, 1, 0];
const POSE = {
  cruise: { pel: [0, -.085, -.015], pr: [40, 4, 0], ch: [24, 7, 0], hd: [4, 1], ft: [.29, -.31], R: [-.50, -.80, .16, .455, -.7, -.1, -.6, -.40, -.88, .30, -.88, .42, -.1, .8], L: BACK },
  calm: { pel: [0, -.012, -.01], pr: [30, -1, 0], ch: [20, -2, 0], hd: [6, -4], ft: [.17, -.19], R: [-.20, -.97, .07, .487, -.6, 0, -.8, -.10, -.97, .20, -.97, .12, .05, 0], L: BACK },
  boost: { pel: [0, -.215, -.04], pr: [34, 24, 0], ch: [16, 48, 0], hd: [2, 14], ft: [.36, -.40], R: [-.46, -.86, -.32, .482, -.7, .1, -.5, -.40, -.86, -.34, -.86, .40, -.1, 1], L: [.44, -.84, -.38, .478, .7, .1, -.5, .38, -.84, -.42, .86, .40, -.1, .15] },
  attack: { pel: [0, -.115, .05], pr: [46, 6, 0], ch: [38, 6, 0], hd: [0, 0], ft: [.33, -.36], R: [0, 0, 1, .485, -.35, -.9, 0, 0, 0, 1, 0, 1, 0, 1], L: BACK },
  guard: { pel: [0, -.13, -.02], pr: [22, 3, 0], ch: [6, 4, 0], hd: [0, 3], ft: [.29, -.31], R: [.135, -.075, .285, .322, -.8, -.55, .1, .10, 1, .12, -.90, .1, .25, 1], L: [-.105, -.185, .275, .345, .8, -.5, .05, -.94, .22, .22, .05, .85, .45, 1] },
  ult: { pel: [0, -.02, -.01], pr: [30, -4, 0], ch: [16, -13, 4], hd: [0, -16], ft: [.31, -.33], R: [-.12, 1, .06, .488, -.7, .1, .5, -.02, 1, .05, -.3, 0, -1, 1], L: [-.10, -.12, .27, .312, .8, -.6, 0, -.25, .95, .1, .85, .2, .4, 1] },
  slash: { pel: [0, -.23, .08], pr: [44, 20, 0], ch: [44, 36, -8], hd: [-4, 6], ft: [.38, -.38], R: [.22, -.42, .88, .488, -.7, -.4, 0, .22, -.40, .88, -.2, .88, .42, 1], L: [.55, .05, -.80, .47, .5, .6, 0, .5, .1, -.85, .3, .95, .1, 0] },
  hurt: { pel: [0, -.17, -.07], pr: [30, -8, 5], ch: [34, -20, 10], hd: [12, 12], ft: [.30, -.32], R: [-.62, -.05, .70, .40, -.6, -.7, 0, -.5, .3, .8, -.3, .9, -.1, 0], L: [.70, -.10, .55, .41, .6, -.6, 0, .6, .3, .7, .3, .9, 0, 0] },
  tuck: { pel: [0, -.25, .01], pr: [34, 14, 0], ch: [20, 26, 0], hd: [0, 10], ft: [.31, -.33], R: [.02, -.62, .60, .38, -.9, -.3, 0, .55, -.2, .7, -.5, .8, .2, 1], L: [.62, -.25, -.40, .44, .5, .3, -.6, .6, -.2, -.6, .4, .9, 0, 0] },
};
const flat = p => [...p.pel, ...p.pr, ...p.ch, ...p.hd, ...p.ft, ...p.R, ...p.L], P = Object.fromEntries(Object.entries(POSE).map(([k, p]) => [k, flat(p)])), NP = P.cruise.length, iR = 13, iL = 27;
export class Rig {
  constructor(J) {
    this.J = J; const n = J.bones.length; this.n = n; this.id = Object.fromEntries(J.bones.map((b, i) => [b[0], i])); this.bind = J.bones.map(b => v(...b[1])); this.q = this.bind.map(() => new Q()); this.p = this.bind.map(b => b.clone());
    this.x = Float64Array.from(P.cruise); this.vx = new Float64Array(NP); this.tg = new Float64Array(NP); this.lean = v(); this.lv = v(); this.acc = v(); this.root = new Q(); this.off = v(); this.bq = new Q(); this.bp = v(); this.finger = v(); this.look = v(0, 0, 1); this.kick = 0; this.lastAtk = 0;
    this.F = v(...J.hand.F); this.Dn = v(...J.hand.D); const b = this.bind, I = this.id; this.dU = b[I.farmL].clone().sub(b[I.uarmL]); this.dA = b[I.handL].clone().sub(b[I.farmL]); this.lU = this.dU.length(); this.lA = this.dA.length(); this.lT = b[I.thighL].distanceTo(b[I.shinL]); this.lS = b[I.shinL].distanceTo(b[I.footL]);
    // 手指弯曲轴（绑定空间，左手；右手镜像）
    const mir = a => v(a.x, -a.y, -a.z), ax = this.F.clone().cross(this.Dn.clone().negate()).normalize(), T = v(...J.hand.T); this.axis = { L: ax, R: mir(ax) }; const tx = v(...J.fing.thumb[1]).sub(v(...J.fing.thumb[0])).normalize().cross(T.clone().multiplyScalar(-.75).addScaledVector(this.Dn, -.65)).normalize(); this.taxis = { L: tx, R: mir(tx) }; this.sax = { L: this.Dn.clone(), R: mir(this.Dn) };
  }
  // 由方向+参考向量定旋转：把绑定时的 (d0,h0) 转到 (d,h)
  aim(out, d0, h0, d, h) { const B = (f, u) => { const z = f.clone().normalize(), x = u.clone().cross(z).normalize(), y = z.clone().cross(x); return new M4().makeBasis(x, y, z); }; return out.setFromRotationMatrix(B(d, h).multiply(B(d0, h0).transpose())); }
  ik(a, t, l1, l2, pole, mid) { const d = t.clone().sub(a); let L = d.length(); const m = (l1 + l2) * .9985; if (L > m) { d.multiplyScalar(m / L); t.copy(a).add(d); L = m; } d.divideScalar(L); const c = (l1 * l1 + L * L - l2 * l2) / (2 * L), h = Math.sqrt(Math.max(l1 * l1 - c * c, 0)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); return mid.copy(a).addScaledVector(d, c).addScaledVector(p, h); }
  set(i, parent, q) { const p = this.p, b = this.bind; if (parent >= 0) p[i].copy(b[i]).sub(b[parent]).applyQuaternion(this.q[parent]).add(p[parent]); this.q[i].copy(q); }
  update(dt, t, s) {
    const { x, vx, tg, id: I, q, p } = this, iq = s.quat.clone().invert(), al = s.acc.clone().clampLength(0, 60).applyQuaternion(iq), k = 1 - Math.exp(-dt * 7); this.acc.lerp(al, k); const a = this.acc;
    // 混合：依次盖上去
    for (let i = 0; i < NP; i++) tg[i] = P.cruise[i]; const mx = (o, w, a0 = 0, a1 = NP) => { if (w > .001) for (let i = a0; i < a1; i++) tg[i] += (o[i] - tg[i]) * w; }, roll = s.roll || 0, rw = Math.sin(Math.PI * cl(Math.abs(roll))), sl = ss(s.slash * 1.6), atk = s.attack * (1 - s.guard) * (1 - Math.max(s.ult, sl));
    mx(P.calm, ss(s.calm)); mx(P.boost, ss(s.boost)); mx(P.guard, ss(s.guard)); mx(P.attack, atk * (1 - .6 * s.boost), 0, iR); mx(P.attack, atk, iR, iL); mx(P.ult, ss(s.ult)); const sw = ss(s.slash * 6) * (1 - ss((s.slash - .85) / .15) * .0); mx(P.slash, Math.max(sl, 0) * Math.max(sw, 0)); mx(P.hurt, s.hurt * .9); mx(P.tuck, rw * .85);
    // 呼吸与重心微晃
    const calm = 1 - s.boost; tg[1] += Math.sin(t * 1.7) * .005 * calm; tg[7] += Math.sin(t * 1.7 + .6) * 1.1 * calm; tg[0] += Math.sin(t * .83) * .006; tg[3] += Math.sin(t * .57 + 1) * 1.2; tg[iR] += Math.sin(t * 1.1) * .018; tg[iR + 2] += Math.sin(t * .9 + 2) * .02;
    // 前后加速：身子压低、前倾后仰；爬升俯冲看头
    tg[1] -= cl(a.length() * .0016, 0, .05); tg[2] += cl(-a.z * .0016, -.05, .05); tg[7] += cl(a.z * .32, -12, 12); tg[4] += cl(a.z * .16, -7, 7); tg[6] += cl(a.x * .5, -14, 14); tg[8] += cl(-a.x * .45, -13, 13); tg[9] += cl(a.x * .8, -24, 24); tg[10] += cl(-a.y * .45, -14, 14);
    for (const o of [iR, iL]) { const m = o === iR ? 1 - Math.max(atk, s.guard, s.ult, s.slash) : .35 * (1 - s.guard); tg[o] += cl(-a.x * .010, -.35, .35) * m; tg[o + 1] += cl(-a.y * .009, -.3, .35) * m; tg[o + 2] += cl(-a.z * .009, -.35, .35) * m; }
    // 剑指指向准星：换到胸坐标
    const ch = q[I.chest]; if (atk > .001) { const d = s.aim.clone().applyQuaternion(iq).normalize(); d.z = Math.max(d.z, -.2); d.normalize(); this.look.lerp(d, 1 - Math.exp(-dt * 14)).normalize(); tg[3] += cl(Math.atan2(d.x, d.z) / D * .35, -30, 30) * atk; tg[6] += cl(Math.atan2(d.x, d.z) / D * .6, -45, 45) * atk; tg[7] -= d.y * 18 * atk; tg[9] += cl(Math.atan2(d.x, d.z) / D * .8, -60, 60) * atk; tg[10] -= d.y * 32 * atk; const c = this.look.clone().applyQuaternion(this.chl || new Q()), u = v(0, 1, 0).addScaledVector(c, -c.y).normalize(); [c, c, u].forEach((w, j) => { const o = iR + [0, 7, 10][j]; tg[o] += (w.x - P.attack[o]) * atk; tg[o + 1] += (w.y - P.attack[o + 1]) * atk; tg[o + 2] += (w.z - P.attack[o + 2]) * atk; }); } else this.look.lerp(v(0, 0, 1), k);
    if (s.attack > .4 && this.lastAtk <= .4) this.kick = 1; this.lastAtk = s.attack; this.kick *= Math.exp(-dt * 6); tg[2] += this.kick * .04; tg[6] += this.kick * 9 * atk;
    // 弹簧：每个量都有惯性，快动作频率高、略过冲
    const act = Math.max(atk, s.ult * .5, s.guard * .55, s.hurt, rw * .8), w0 = 5.2 + 5 * act + (s.slash > 0 && s.slash < 1 ? 16 : 0) + 4 * s.boost, spring = (i, w, z) => { const f = 1 + 2 * dt * z * w, o = w * w, h = dt * o, e = 1 / (f + dt * h); x[i] = (f * x[i] + dt * vx[i] + dt * h * tg[i]) * e; vx[i] = (vx[i] + h * (tg[i] - x[i])) * e; };
    for (let i = 0; i < NP; i++) spring(i, i < iR ? w0 : i < iL ? w0 * (1.25 + 1.3 * atk) : w0 * 1.15, i < iR ? .85 : .72);
    // 站立方向：在剑面上方与合外力之间取中，压在脚上
    const up = v(0, 9.8, 0).applyQuaternion(iq).addScaledVector(a, .28), lx = cl(up.x / Math.max(up.y, 6) * .42, -.24, .24) * (1 - rw), lz = cl(up.z / Math.max(up.y, 6) * .22, -.15, .15) * (1 - rw); this.lean.lerp(v(lx, 0, lz), 1 - Math.exp(-dt * 5)); const lean = this.lean;
    const eul = (y, p_, r) => new Q().setFromEuler(new THREE.Euler(p_ * D, y * D, r * D, 'YXZ')), tilt = new Q().setFromUnitVectors(v(0, 1, 0), v(lean.x, 1, lean.z).normalize());
    // 剑：比人先一步侧倾，小幅起伏
    this.bq.setFromEuler(new THREE.Euler(Math.sin(t * 1.3) * .010 - cl(a.y * .0018, -.05, .05), 0, Math.sin(t * .97 + 1) * .014 - cl(a.x * .0022, -.06, .06)));
    const pq = tilt.clone().multiply(eul(x[3], x[4], x[5])), cq = tilt.clone().multiply(eul(x[6], x[7], x[8])), sq = pq.clone().slerp(cq, .5), h = this.bind[0].y + x[1];
    p[I.pelvis].set(x[0] + lean.x * h, h - (lean.x * lean.x + lean.z * lean.z) * h * .5, x[2] + lean.z * h); q[I.pelvis].copy(pq); this.set(I.spine, I.pelvis, sq); this.set(I.chest, I.spine, cq); this.chl = cq.clone().invert();
    const hq = tilt.clone().slerp(new Q(), .6).multiply(eul(x[9], x[10], -x[8] * .3)), nq = cq.clone().slerp(hq, .5); this.set(I.neck, I.chest, nq); this.set(I.head, I.neck, hq);
    // 腿
    const g = v(0, 1, 0).applyQuaternion(this.bq); for (const [S, z, yw, xo] of [['R', x[11], 8, -.012], ['L', x[12], 40, -.030]]) {
      const fq = this.bq.clone().multiply(eul(yw, 0, 0)), th = I['thigh' + S], sh = I['shin' + S], fo = I['foot' + S]; p[th].copy(this.bind[th]).sub(this.bind[0]).applyQuaternion(pq).add(p[0]); const an = v(xo, .090, z).applyQuaternion(this.bq); q[fo].copy(fq);
      const pole = v(Math.sin((yw + 8) * D), .15, Math.cos((yw + 8) * D)).applyQuaternion(pq.clone().slerp(new Q(), .5)); this.ik(p[th], an, this.lT, this.lS, pole, p[sh]); p[fo].copy(an); const h0 = v(0, 0, 1); this.aim(q[th], this.bind[sh].clone().sub(this.bind[th]), h0, p[sh].clone().sub(p[th]), pole); this.aim(q[sh], this.bind[fo].clone().sub(this.bind[sh]), h0, an.clone().sub(p[sh]), pole);
    }
    // 手臂
    for (const S of ['R', 'L']) {
      const o = S === 'R' ? iR : iL, sg = S === 'R' ? -1 : 1, m = (b) => v(b.x * sg, b.y, b.z), ua = I['uarm' + S], fa = I['farm' + S], ha = I['hand' + S], ca = I['clav' + S], d = v(x[o], x[o + 1], x[o + 2]).normalize(), dw = d.clone().applyQuaternion(cq);
      const lift = cl(d.y * .5 + .3, 0, .5), cr = cq.clone().multiply(new Q().setFromAxisAngle(v(0, 0, 1), sg * lift * .75)).multiply(new Q().setFromAxisAngle(v(0, 1, 0), -sg * cl(d.z, -.6, .8) * .30)); this.set(ca, I.chest, cr); p[ua].copy(this.bind[ua]).sub(this.bind[ca]).applyQuaternion(cr).add(p[ca]);
      const w = p[ua].clone().addScaledVector(dw, x[o + 3]), pole = v(x[o + 4], x[o + 5], x[o + 6]).normalize().applyQuaternion(cq); this.ik(p[ua], w, this.lU, this.lA, pole, p[fa]); p[ha].copy(w);
      const f = v(x[o + 7], x[o + 8], x[o + 9]).normalize().applyQuaternion(cq), n = v(x[o + 10], x[o + 11], x[o + 12]).normalize().applyQuaternion(cq), fd = w.clone().sub(p[fa]).normalize(), ud = p[fa].clone().sub(p[ua]).normalize(), F = m(this.F), H = m(this.Dn);
      this.aim(q[ha], F, H, f, n); this.aim(q[fa], m(this.dA), H, fd, n); const un = n.clone().multiplyScalar(.6).addScaledVector(v(sg * .5, .8, 0).applyQuaternion(cq), .7); this.aim(q[ua], m(this.dU), H, ud, un); this.hand(S, ha, x[o + 13]);
    }
    // 根变换：翻身绕着腰转
    const rq = new Q().setFromAxisAngle(v(0, 0, 1), roll * 2 * Math.PI), R = this.root.copy(s.quat).multiply(rq), piv = v(0, .8, 0), of = piv.clone().sub(piv.clone().applyQuaternion(rq)).applyQuaternion(s.quat); this.off.copy(of);
    for (let i = 0; i < I.blade; i++) { p[i].applyQuaternion(R).add(of); q[i].premultiply(R); } p[I.blade].copy(of); q[I.blade].copy(R).multiply(this.bq);
    this.finger.set(-this.F.x, this.F.y, this.F.z).multiplyScalar(.17).applyQuaternion(q[I.handR]).add(p[I.handR]);
  }
  hand(S, ha, g) { // g=1 剑指，0 松开
    const I = this.id, { q, p } = this, sg = S === 'L' ? 1 : -1, m = (a, b) => a + (b - a) * cl(g, 0, 1), r = D, A = this.axis[S], SA = this.sax[S];
    const C = { index: [m(12, -4), m(20, 0), m(12, 0), m(0, -2.6)], middle: [m(20, -3), m(25, 1), m(15, 0), m(0, 2.2)], ring: [m(26, 74), m(30, 96), m(17, 52), m(0, -2)], pinky: [m(31, 78), m(33, 92), m(18, 50), m(0, -4)], thumb: [m(6, 34), m(10, 34), m(12, 40), 0] };
    for (const n in C) { const a = C[n]; let par = ha; for (let k = 0; k < 3; k++) { const i = I[n + k + S]; const lq = new Q().setFromAxisAngle(n === 'thumb' ? this.taxis[S] : A, a[k] * r); if (k === 0 && a[3]) lq.premultiply(new Q().setFromAxisAngle(SA, a[3] * r * sg)); p[i].copy(this.bind[i]).sub(this.bind[par]).applyQuaternion(q[par]).add(p[par]); q[i].copy(q[par]).multiply(lq); par = i; } }
  }
}
export { cl, ss };
