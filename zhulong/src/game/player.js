// 御剑飞行、碰撞、剑数（命）
import { THREE, V, UP, clamp, sat, lerp, damp, dampV, ss, dirOf, face } from './kit.js';
const n = V(), want = V(), old = V(), f = V(), u = V(), q = V();
export function createPlayer(W) {
  const P = { pos: V(60, 190, 3420), vel: V(0, 0, -20), acc: V(), quat: new THREE.Quaternion(), yaw: 0, pit: 0, bank: 0, yawV: 0, boost: 0, swords: 900, cap: 10000, spirit: 0, hurt: 0, inv: 0, roll: 0, rollT: 0, rollDir: 1, dodge: V(), alive: true, control: true, aim: V(0, 0, -1), right: V(1, 0, 0), up: V(0, 1, 0), calm: 0, burn: 0, chill: 0, cam: 0, fire: 0, guard: 0, ult: 0, slash: 0, god: false, lost: 0, lamps: 0 };
  P.dirs = () => { dirOf(P.yaw, P.pit, P.aim); P.right.crossVectors(P.aim, UP).normalize(); P.up.crossVectors(P.right, P.aim); };
  P.warp = (p, yaw, pit = 0) => { P.pos.copy(p); P.yaw = yaw; P.pit = pit; P.dirs(); P.vel.copy(P.aim).multiplyScalar(30); P.acc.set(0, 0, 0); P.dodge.set(0, 0, 0); P.bank = 0; W.E.cut = true; };
  P.gain = (k, p, spread = 20) => { k = Math.min(k, P.cap - P.swords); if (k <= 0) return; P.swords += k; W.swarm.gain(k, p || P.pos, spread); if (P.swords >= P.cap && W.story?.ch && W.story.ch < 3) W.story.full(); };
  P.damage = (k, p, kind = 'hit', why = '') => {
    if (P.inv > 0 || !P.alive || P.god) return 0; if (P.guard > .6 && kind !== 'burn') { k *= .25; if (p) { W.combat.block.dir.copy(p).sub(P.pos).normalize(); W.combat.block.k = 1; } } k = Math.max(1, Math.round(k)); P.swords -= k; P.lost += k; P.why = why; W.swarm.lose(k); if (kind !== 'burn') { P.inv = .3; P.hurt = 1; W.rig.shake(P.guard > .6 ? .25 : .6); W.vfx.burst('shatter', P.pos, P.vel, Math.min(1.6, .4 + k / 300)); W.audio.play(P.guard > .6 ? 'wheel' : 'shatter', { p: P.pos }); if (P.guard < .6) W.audio.play('hurt'); }
    if (P.swords <= 0) { P.swords = 0; P.alive = false; W.audio.play('fall'); } return k;
  };
  P.update = (dt, I) => {
    const c = P.control && P.alive, yaw0 = P.yaw; if (c) { P.yaw -= I.dx; P.pit = clamp(P.pit - I.dy, -1.32, 1.32); } P.yawV = damp(P.yawV, (P.yaw - yaw0) / Math.max(dt, 1e-3), 8, dt); P.dirs();
    P.dodging = P.rollT > .14; const fw = c ? I.fwd : 0, sd = c ? I.side : 0, bst = c && I.boost && fw >= 0; P.boost = damp(P.boost, bst ? 1 : 0, bst ? 2.6 : 1.8, dt); P.fire = damp(P.fire, c && I.fire ? 1 : 0, 9, dt); P.guard = damp(P.guard, c && I.guard ? 1 : 0, 9, dt);
    if (P.ride) want.copy(P.vel); else if (P.auto) want.copy(P.auto); else { let sp = bst ? lerp(60, 128, P.boost) : fw > 0 ? 52 * fw : fw < 0 ? 24 * fw : 7; const G = W.story?.goal; if (bst && G?.kind === 'place') { q.copy(G.p).sub(P.pos); const L = q.length(); if (L < 170 && q.dot(P.aim) > L * .6) sp *= lerp(.42, 1, ss(40, 170, L)); } /* 快到了自己收速 */ want.copy(P.aim).multiplyScalar(sp).addScaledVector(P.right, sd * (34 + 26 * P.boost)); if (P.guard > .3) want.multiplyScalar(.55); want.addScaledVector(P.aim, Math.max(0, -P.aim.y) * 34 * P.boost); want.multiplyScalar(1 - .45 * P.chill); }
    if (!P.alive) { want.set(P.vel.x * .3, -46, P.vel.z * .3); }
    // 前方半秒内要撞上时，速度顺着石面拐，贴着壁滑过去
    let slide = 0; const v0 = P.vel.length(); if (c && v0 > 30) { f.copy(P.vel).divideScalar(v0); const L = v0 * .62 + 6, h = W.terrain.ray(P.pos, f, L); if (h < L - .5) { q.copy(P.pos).addScaledVector(f, h); W.terrain.normal(q, n); const vn = -want.dot(n); slide = 1 - h / L; if (vn > 0) want.addScaledVector(n, vn * (.4 + .9 * slide)); } }
    if (c && P.pos.y < 6 && P.aim.y > -.5) want.y += (6 - P.pos.y) * .7; // 云底有一股往上托的气
    old.copy(P.vel); dampV(P.vel, want, P.alive ? (bst ? 1.9 : fw < 0 ? 4.2 : fw || sd ? 2.1 : 2.4) + slide * 5 : 1.1, dt); /* 松手就收，按 S 急停 */ q.copy(P.vel).sub(old).divideScalar(Math.max(dt, 1e-3)); dampV(P.acc, q, 9, dt);
    if (c && I.roll && P.rollT <= 0) { P.rollT = .62; P.rollDir = sd < -.2 ? -1 : 1; P.inv = Math.max(P.inv, .48); P.dodge.copy(P.right).multiplyScalar(P.rollDir * 92); if (!sd) P.dodge.addScaledVector(P.up, 26); W.audio.play('boost'); W.vfx.dodge?.(P); }
    if (P.rollT > 0) { P.rollT -= dt; P.roll = P.rollDir * ss(0, 1, 1 - Math.max(P.rollT, 0) / .62); if (P.rollT <= 0) P.roll = 0; } P.dodge.multiplyScalar(Math.exp(-5.2 * dt)); P.inv = Math.max(0, P.inv - dt); P.hurt = damp(P.hurt, 0, 2.2, dt);
    if (!P.still) P.pos.addScaledVector(P.vel, dt).addScaledVector(P.dodge, dt); collide(dt);
    // 身体朝速度，慢的时候朝准星；横向加速越大压得越狠
    const v = P.vel.length(); f.copy(P.vel).divideScalar(Math.max(v, .1)).lerp(P.aim, 1 - ss(8, 40, v) * .7).normalize(); if (P.faceDir) f.copy(P.faceDir); f.y = clamp(f.y, -.78, .78); f.normalize();
    const b = clamp(-P.acc.dot(P.right) * .018 - sd * .2 + P.yawV * .34 * ss(5, 50, v), -1.2, 1.2) * (P.calm > .5 ? .3 : 1); P.bank = damp(P.bank, b, 4.5, dt); u.copy(UP).applyAxisAngle(f, -P.bank); face(f, u, P.quat); return P;
  };
  // 两面石头夹住人时推哪边都出不去：记着最后一处宽敞的地方，夹住三分之一秒就把人带回那儿
  const free = V(); let wedge = 0, tug = 0, jam = 0;
  function collide(dt) {
    const d = W.terrain.dist(P.pos); if (d > 7) { free.copy(P.pos); wedge = 0; if (tug > 0) tug = 0; }
    if (tug > 0) { tug -= dt; q.copy(free).sub(P.pos); const L = q.length(); if (L > 70 || L < .5) q.copy(UP); else q.divideScalar(L); P.vel.copy(q).multiplyScalar(48); P.pos.addScaledVector(q, 30 * dt); return; }
    if (d < 1.9) { W.terrain.normal(P.pos, n); P.pos.addScaledVector(n, Math.min(1.9 - d, 3)); const vn = P.vel.dot(n); if (vn < 0) { P.vel.addScaledVector(n, -vn * 1.25); if (vn < -46 && P.alive) { W.vfx.burst('rock', P.pos, n, .8); P.damage(P.swords * .025 + 20, P.pos, 'hit', '撞山'); } } if (P.control && !P.ride && W.terrain.dist(P.pos) < .9) { if ((wedge += dt) > .34) { wedge = 0; tug = .8; } } else wedge = 0;
      // 迎面顶住石壁走不动：顺着壁往上滑，再久一点还出不去也带回去
      if (P.control && !P.ride && want.lengthSq() > 900 && P.vel.lengthSq() < 200) { jam += dt; if (jam > .2) { q.copy(UP).addScaledVector(n, -n.y); if (q.lengthSq() > .1) P.vel.addScaledVector(q.normalize(), 90 * dt); } if (jam > 1.1) { jam = 0; tug = .8; } } else jam = Math.max(0, jam - dt * .5); }
    if (W.dragon?.solid) { const h = W.body.nearest(P.pos); if (h.d < 6) { W.body.at(h.s, h.theta, q, n); P.pos.addScaledVector(n, Math.min(6 - h.d, 2.5)); const vn = P.vel.dot(n); if (vn < 0) P.vel.addScaledVector(n, -vn * 1.2); if (vn < -46 && P.alive) { W.vfx.burst('spark', P.pos, n, 1); P.damage(P.swords * .03 + 20, P.pos, 'hit', '撞上龙身'); } } }
    if (W.dragon?.solid && P.control && !P.ride && W.dragon.skull(P.pos, 0, n)) { const vn = P.vel.dot(n); if (vn < 0) P.vel.addScaledVector(n, -vn * 1.1); }
    if (P.pos.y < -34) { P.pos.y = damp(P.pos.y, -34, 6, dt); P.vel.y = Math.max(P.vel.y, 0); } { const c = P.ceil || 1150; if (P.pos.y > c) P.vel.y -= Math.min(P.pos.y - c, 60) * dt * 2.4; } const r = Math.hypot(P.pos.x, P.pos.z); if (r > 4300) { const k = (r - 4300) * dt * 1.6 / r; P.vel.x -= P.pos.x * k; P.vel.z -= P.pos.z * k; }
  }
  P.dirs(); return P;
}
