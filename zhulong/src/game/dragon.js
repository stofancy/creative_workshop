// 烛龙：把运动、身体、头接在一起；目光、寒息、火雨的规则
import { THREE, V, UP, clamp, sat, lerp, damp, dampV, ss, rnd, wob } from './kit.js';
const a = V(), b = V(), c = V(), ep = V(), dir = V();
export function createDragon(W) {
  const { body, head, serpent, U, vfx } = W, P = W.player; U.uEyeP.value.set(.9, .95, 0, 5200);
  const D = { solid: true, nailsOn: false, allow: new Set(), eye: 0, eyeV: 0, beam: V(0, 0, 1), lit: 0, cover: true, mode: 'off', cone: .4, coneT: .4, pow: 9, powT: 9, rate: .2, aimP: V(), breath: null, brk: 0, rage: 0, calm: 0, frost: 0, heat: 0, tint: V(1, .72, .40), quake: 0, scan: 0, split: 0, hard: 1, gasp: 0 }; // gasp：刚使完大招在喘，这几息打钉子加倍
  D.cap = 9; /* 这一章最多断到第几根 */ D.open = i => D.brk < D.cap && D.allow.has(i) && body.nails[i].hp > 0; D.left = () => [...D.allow].filter(D.open);
  D.breakNail = i => { const n = body.nails[i]; if (n.dead || D.brk >= D.cap) return; n.dead = true; n.hp = 0; D.last = n; vfx.nailBreak(n.pos, n.dir, { lead: .55 }); W.audio.play('loosen', { p: n.pos, k: 1.4 }); W.slow(.35, .5); W.story.later(.55, () => { body.breakNail(i); W.ink(.3); vfx.ring(n.pos, n.dir, 120, 1.5); W.audio.play('break', { p: n.pos }); W.audio.play('pain', { p: serpent.head.pos }); W.rig.shake(1.2); W.slow(.18, .5); }); D.brk++; P.spirit = Math.min(1, P.spirit + .34); body.set.wave = { s: n.s, w: 90, k: 1 }; D.wave = { s: n.s, v: 520, k: 1 }; serpent.go('stagger', 1); W.story?.nail?.(i, n); };
  // 头皮一直收到颈根（局部 z=-95），不是面具后沿就结束。四次曲面贴着方颊、头顶和后脑，另包住鼻梁与两耳。
  const hq = new THREE.Quaternion(), skullN = V(), hull = [[0, 6, 20, 49, 55, 36], [0, 6, 60, 30, 26, 26], [0, -30, 31, 39, 26, 29], [0, 17, -20, 42, 54, 36], [0, 9, -52, 35, 44, 31], [0, 2, -77, 26, 28, 22], [46, 22, -9, 27, 24, 21]];
  D.skull = (p, m, n, cap = Infinity) => {
    const player = p === P.pos, H = serpent.head; if (player && (!P.control || P.ride || P.auto)) return false;
    c.copy(p).sub(H.pos); if (c.lengthSq() > (118 + m) ** 2) return false; c.applyQuaternion(hq.copy(H.quat).invert());
    if (player) { m += 6; cap = Math.min(cap, 3); }
    let depth = 0;
    for (const h of hull) { const X = h[3] + m, Y = h[4] + m, Z = h[5] + m, x = (Math.abs(c.x) - h[0]) / X, y = (c.y - h[1]) / Y, z = (c.z - h[2]) / Z;
      const k = x ** 4 + y ** 4 + z ** 4; if (k >= 1) continue;
      const d = (1 - Math.sqrt(Math.sqrt(k))) * Math.min(X, Y, Z); if (d <= depth) continue;
      depth = d; n.set((c.x < 0 ? -1 : 1) * x ** 3 / X, y ** 3 / Y, z ** 3 / Z);
    }
    if (!depth) return false; if (!n.lengthSq()) n.copy(UP); n.normalize().applyQuaternion(H.quat); p.addScaledVector(n, Math.min(cap, depth)); return true;
  };
  // 骑着时镜头别沉到头顶铜面下面去
  D.deck = p => { const H = serpent.head; c.copy(p).sub(H.pos).applyQuaternion(hq.copy(H.quat).invert()); const need = 61.8 - 45 * (1 - ss(42, 30, Math.abs(c.x)) * ss(-24, -6, c.z) * ss(66, 54, c.z)) - c.y; if (need > 0) p.addScaledVector(b.set(0, 1, 0).applyQuaternion(H.quat), need); };
  // 目光：mode off / scan（扫） / lock（盯） / hold（外部控制 aimP）
  D.gaze = (mode, o = {}) => { D.mode = mode; Object.assign(D, o); };
  D.update = (dt, t) => {
    serpent.update(dt, t, D.focus || P.pos); body.set.rage = damp(body.set.rage, D.rage, 1.5, dt); body.set.calm = D.calm; body.set.frost = damp(body.set.frost, D.frost, .5, dt);
    if (D.wave) { const w = D.wave; w.s += w.v * dt; w.k -= dt * .28; if (w.k <= 0 || w.s > 2100) { D.wave = null; body.set.wave = { s: 0, w: 80, k: 0 }; } else body.set.wave = { s: w.s, w: 90, k: w.k }; }
    body.setSpine(serpent.pos, serpent.up); body.update(dt, t); head.group.position.copy(serpent.head.pos); head.group.quaternion.copy(serpent.head.quat); head.group.updateMatrixWorld(true);
    D.eyeV = damp(D.eyeV, D.eye, 5, dt); head.set.eye = D.eyeV; head.set.rage = body.set.rage; head.set.calm = D.calm; head.neck.subVectors(serpent.p[Math.round(70 / serpent.seg)], serpent.head.pos).normalize(); /* 鬃毛顺着脖子走 */ head.update(dt, t, serpent.head.vel);
    if (P.ride) { const r = P.ride; r.k = Math.min(1, r.k + dt * r.v); const e = ss(0, 1, r.k); head.crownPos(c); P.pos.copy(c).addScaledVector(r.o, 1 - e).addScaledVector(b.set(0, 1, 0).applyQuaternion(serpent.head.quat), Math.sin(e * Math.PI) * (r.h ?? 9)); /* 从背后来的绕过鬃毛顶上再落下 */ P.vel.lerp(serpent.head.vel, e); (P.faceDir ||= V()).set(0, 0, 1).applyQuaternion(serpent.head.quat).setY(0).normalize(); } // 骑在头顶上：跟着头走
    for (const e of serpent.events) { if (e.type === 'strikeHit' && P.pos.distanceTo(e.p) < 84) { if (P.rollT > 0) { W.combat.slips++; if (D.nailsOn) D.gasp = Math.max(D.gasp, 6); /* 扑空了，立刻就能反打 */ P.spirit = Math.min(1, P.spirit + .3); W.ui.pulse('slip'); W.slow(.25, .5); W.audio.play('boost', { p: P.pos, rate: 1.3 }); } else P.damage(P.swords * .14 + 80, e.p, 'hit', '被它撞了'); } W.story?.dragon?.(e); }
    // player 碰的是上一帧的头；等本帧扑击结算过，再跟一下动面。演出、登龙和落脚不碰。
    if (D.solid && P.control && !P.ride && !P.auto) D.skull(P.pos, 0, skullN, dt * 150);
    D.offT = P.ride ? 1.6 : Math.max(0, (D.offT || 0) - dt); head.set.clear = P.ride?.k >= 1 ? 30 + 18 * W.rig.wide : D.offT > 0 ? 74 : W.rig.k > .5 ? 26 : 46; /* 鬃毛离镜头多近就让开：过场看细节，操作时别糊屏，上下龙头时让得最开 */
    D.roarT = Math.max(0, (D.roarT || 0) - dt); if (!D.breath) head.set.jaw = damp(head.set.jaw, D.roarT > 0 ? .95 : 0, D.roarT > 0 ? 9 : 3.5, dt);
    // 光柱
    head.eyePos(ep); D.scan += dt; const on = D.mode === 'off' ? 0 : D.eyeV; if (D.mode === 'scan') { const s = D.scan; D.aimP.copy(P.pos).add(a.set(Math.sin(s * .62) * 420, Math.sin(s * .37) * 70, Math.cos(s * .5) * 260)); } else if (D.mode === 'lock') D.aimP.copy(P.pos);
    dir.copy(D.aimP).sub(ep).normalize(); a.set(0, 0, 1).applyQuaternion(serpent.head.quat); const off = Math.acos(clamp(dir.dot(a), -1, 1)); if (off > .72) dir.lerp(a, 1 - .72 / off).normalize(); const ang = Math.acos(clamp(D.beam.dot(dir), -1, 1)); if (ang > 1e-4) D.beam.lerp(dir, Math.min(1, D.rate * dt / ang)).normalize();
    D.cone = damp(D.cone, D.coneT, 2, dt); D.pow = damp(D.pow, D.powT, 2.5, dt); const flick = 1 + wob(t * 3, 2) * .06; U.uEyePos.value.copy(ep).addScaledVector(D.beam, 6); U.uEyeDir.value.copy(D.beam); U.uEyeP.value.set(Math.cos(D.cone), Math.cos(D.cone * .62), on < .02 ? 0 : on, 6000); U.uEyeCol.value.copy(D.tint).multiplyScalar(D.pow * flick); c.copy(W.E.cam.position).sub(ep).normalize(); D.thin = damp(D.thin ?? 0, ss(Math.cos(D.cone * 1.1), Math.cos(D.cone * .6), c.dot(D.beam)), 6, dt); /* 镜头自己在光柱里：雾变薄，不然整屏糊成一片 */ if (W.air) W.Cloud.uShaft.value = (D.shaft ?? on * .8) * lerp(1, .22, D.thin);
    // 照没照到主角
    a.copy(P.pos).sub(ep); const L = a.length(); a.divideScalar(L); const inC = ss(Math.cos(D.cone), Math.cos(D.cone * .7), a.dot(D.beam)) * on; D.cover = W.terrain.ray(b.copy(ep).addScaledVector(a, 40), a, L - 46) < L - 47; D.lit = inC * (D.cover ? 0 : 1) * (P.pos.y < -8 ? .35 : 1); D.inCone = inC; D.hot = W.story?.cp === 'eye' && D.eyeV > .4; /* 睁着眼，钉子烧得通红，剑近身就熔 */
    { let w = 0; if (D.cover && inC > .25) { c.copy(ep).addScaledVector(serpent.head.vel, 1.3); a.copy(P.pos).addScaledVector(P.vel, .8).sub(c); const M = a.length(); a.divideScalar(M); w = W.terrain.ray(b.copy(c).addScaledVector(a, 40), a, M - 46) < M - 47 ? 0 : 1; } D.wane = damp(D.wane || 0, w, 9, dt); } /* 再过一秒多，这片影子就挡不住了 */
    P.burn = damp(P.burn, D.lit * sat((D.pow - 4) / 6), D.lit > P.burn ? 5 : 2.4, dt); D.exp = D.lit > .15 ? (D.exp || 0) + dt : Math.max(0, (D.exp || 0) - dt * 2); if (D.exp > .9 && D.lit > .15 && P.alive && !D.soft) { /* 先烫一下给个提醒，再开始烧 */ D.brn = (D.brn || 0) + dt * D.lit * (.35 + D.pow / 16) * (P.guard > .5 ? .45 : 1); if (D.brn > .12) { P.damage(P.swords * .012 + 9, P.pos, 'burn', '目光'); D.brn = 0; } }
    const g = vfx.gaze; if (g) { g.on = D.mode === 'off' ? 0 : on * (D.veil ?? 1) * lerp(1, .16, D.thin); g.from.copy(ep); g.dir.copy(D.beam); g.len = 2600; g.ang = D.cone; g.heat = sat((D.pow - 6) / 14); if (g.split) g.split.on = D.split; }
    // 吐息：先吸气再吹
    const B = D.breath; if (B) { B.t += dt; head.mouthPos(a); const k = ss(B.pre, B.pre + .6, B.t) * (1 - ss(B.pre + B.dur, B.pre + B.dur + .8, B.t)); head.set.jaw = damp(head.set.jaw, B.t < B.pre ? .5 : k, 5, dt); head.set.throat = B.t < B.pre ? ss(0, B.pre, B.t) : k; dir.copy(P.pos).sub(a).normalize(); if (!B.dir) B.dir = dir.clone(); const an = Math.acos(clamp(B.dir.dot(dir), -1, 1)); if (an > 1e-4) B.dir.lerp(dir, Math.min(1, .16 * dt / an)).normalize(); const F = B.kind === 'frost' ? vfx.frost : null; if (F) { F.on = k; F.from.copy(a); F.dir.copy(B.dir); }
      b.copy(P.pos).sub(a); const l = b.length(); b.divideScalar(l); const hit = k > .3 && b.dot(B.dir) > .955 && l < 1300 && !(W.terrain.ray(a.addScaledVector(b, 50), b, l - 55) < l - 56); if (hit) { P.chill = Math.min(1, P.chill + dt * 1.3); B.d = (B.d || 0) + dt * (P.guard > .5 ? .12 : 1); if (P.guard > .5) P.spirit = Math.min(1, P.spirit + dt * .14); /* 顶着寒息磨剑：挡得住，还攒剑意 */ if (B.d > .12) { P.damage(P.swords * .008 + 6, P.pos, 'burn', P.guard > .5 ? '寒息　剑轮挡住了' : '寒息'); B.d = 0; } } if (B.t > B.pre + B.dur + 1) { D.breath = null; if (F) F.on = 0; head.set.jaw = head.set.throat = 0; } }
    if (D.gasp > 0) { D.gasp -= dt; D.gl = (D.gl || 0) - dt; if (D.gl <= 0) { D.gl = .32; for (const i of D.left()) { const n = body.nails[i]; if (n.pos.distanceTo(P.pos) < 700) vfx.burst('spark', n.pos, n.dir, .9); } } }
    P.chill = Math.max(0, P.chill - dt * .3);
    if (D.quake > 0) { D.quake -= dt; W.rig.shake(dt * 1.5); }
  };
  // 挨了一刀没断：身子一抽，波往两头走
  D.flinch = n => { body.set.wave = { s: n.s, w: 90, k: 1 }; D.wave = { s: n.s, v: 520, k: .8 }; serpent.go('stagger', .7); W.audio.play('pain', { p: serpent.head.pos, k: .7 }); };
  D.roar = (k = 1.6, s = 1.7) => { D.roarT = s; W.audio.play('roar', { p: serpent.head.pos, k }); W.rig.shake(1); };
  D.blow = (kind, dur = 4.2, pre = 1.5) => { D.breath = { kind, t: 0, dur, pre }; serpent.go('breathe', P.pos); W.audio.play('breath', { p: serpent.head.pos }); };
  return D;
}
