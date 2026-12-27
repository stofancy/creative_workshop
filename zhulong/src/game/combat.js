// 剑群怎么打：准星找目标、剑河、剑轮、万剑归一
import { THREE, V, UP, clamp, sat, lerp, damp, dampV, ss, face, dirOf } from './kit.js';
const a = V(), b = V(), q = V(), qa = new THREE.Quaternion();
export function createCombat(W) {
  const C = { mode: 'river', target: V(), dir: V(0, 0, -1), lock: null, lockK: 0, ult: 0, t: 0, giant: { pos: V(), quat: new THREE.Quaternion(), len: 200 }, back: 0, kills: 0, sfx: 0, streaming: false, forced: null, tgt: 'none', nail: null, hitT: 0, nailT: 0, nailI: -1, slips: 0, parries: 0, block: { dir: V(0, 0, -1), k: 0 } };
  const P = W.player;
  C.onNail = null; C.onUlt = null;
  function aim() {
    const o = W.E.cam.position, d = P.aim; const was = C.lock, cand = []; const test = (p, r, kind, ref, bias = 1, add = 0) => { a.copy(p).sub(o); const L = a.length(); if (L > 1100) return; const hold = was && was.kind === kind && was.ref === ref, ang = Math.acos(clamp(a.dot(d) / L, -1, 1)), lim = Math.max(kind === 'nail' ? .1 : .06, r / L * 1.35) * (hold ? P.fire > .3 ? 3.2 : 2.1 : 1); if (ang > lim) return; const s = ang / lim * bias + L * .0002 + add - (hold ? .35 : 0); /* 锁住以后放宽，龙游得快也跟得住 */ cand.push({ p, r, kind, ref, L, s }); };
    W.wraith.list.forEach((w, i) => { if (w.alive) test(w.p, w.r, 'wraith', i); }); if (W.dragon?.nailsOn) W.body.nails.forEach((n, i) => { if (W.dragon.open(i)) test(n.pos, 13, 'nail', i, .7, a.copy(P.pos).sub(n.pos).dot(n.dir) < 0 ? .6 : 0); /* 背对着你的让给正对着的 */ });
    // 隔着山的不锁：剑够不着，准星也不该骗人
    cand.sort((x, y) => x.s - y.s); const best = cand.slice(0, 4).find(k => { a.copy(k.p).sub(P.pos); const L = a.length() - k.r - 3; return L < 4 || W.terrain.ray(P.pos, a.normalize(), L) > L - .5; }) || null;
    C.lock = best; C.tgt = C.hitT > 0 ? 'hit' : best ? 'lock' : cand.length ? 'blocked' : 'none'; { const g = W.story?.goal?.i ?? -1, i = C.nailT > 0 ? C.nailI : best ? best.kind === 'nail' ? best.ref : -1 : cand.some(k => k.kind === 'nail' && k.ref === g) ? g : -1; /* 血环只给锁住的、正打的、罗盘指着的那一根 */ C.nail = i < 0 ? null : { i, n: W.body.nails[i], hit: C.nailT > .9 }; }
    if (best) { C.target.copy(best.p); return; }
    let L = Math.min(W.terrain.ray(o, d, 900), 900); if (W.dragon?.solid) { let t = 12; for (let i = 0; i < 14 && t < L; i++) { const h = W.body.nearest(b.copy(o).addScaledVector(d, t)); if (h.d < 3) { L = t; C.onScale = h; break; } t += Math.max(h.d * .92, 5); } } C.target.copy(o).addScaledVector(d, L > 899 ? 380 : L);
  }
  const near = (p, r) => { const F = W.swarm.front; if (F.distanceToSquared(p) < (r + 11) ** 2) return true; const A = W.swarm.path, n = W.swarm.pathN | 0; for (let i = 0; i < n; i++) { const x = A[i * 3] - p.x, y = A[i * 3 + 1] - p.y, z = A[i * 3 + 2] - p.z; if (x * x + y * y + z * z < (r + 6) ** 2) return true; } return false; };
  function strike(dt, k) {
    const pow = sat(P.swords / 6000), T = C.sfx <= 0; let any = false;
    W.wraith.list.forEach((w, i) => { if (!w.alive || !near(w.p, w.r)) return; b.copy(w.p).sub(W.swarm.front).normalize(); W.wraith.hit(i, (22 + 40 * pow) * k * dt, b); any = true; C.hitT = .16; P.spirit = Math.min(1, P.spirit + dt * .035); if (T) { W.vfx.burst('ink', w.p, b, .5); W.audio.play('hit', { p: w.p, k: .6 }); } });
    if (W.dragon?.nailsOn) W.body.nails.forEach((n, i) => { if (!W.dragon.open(i) || !near(n.pos, 11)) return; if (W.dragon.hot) { C.nailI = i; C.nailT = Math.max(C.nailT, .5); if (T) { W.vfx.burst('spark', n.pos, n.dir, .35); W.audio.play('hit', { p: n.pos, k: .35, rate: .55 }); any = true; } return; } /* 亮天钉子烧得通红，剑近身就熔 */ /* 离得越近剑越狠，守在远处等它送上门就慢 */ W.body.hitNail(i, (.17 + .2 * pow) * k * lerp(1.7, .6, ss(70, 430, n.pos.distanceTo(P.pos))) * (W.dragon.gasp > 0 ? 2.2 : 1) * dt / W.dragon.hard); C.nailI = i; C.nailT = 1.1; C.hitT = .16; any = true; P.spirit = Math.min(1, P.spirit + dt * .085); if (T) { b.copy(n.dir); W.vfx.burst('spark', n.pos, b, 1.6); W.audio.play('hit', { p: n.pos }); W.rig.shake(.05); } if (n.hp <= 0) W.dragon.breakNail(i); });
    if (!any && T && W.dragon?.solid) { const h = W.body.nearest(W.swarm.front); if (h.d < 7) { W.body.at(h.s, h.theta, a, b); W.vfx.burst('spark', a, b, 1); W.audio.play('hit', { p: a, k: .5, rate: .8 }); any = true; } }
    // 剑撞上山石：火星、石屑
    if (!any && T && C.mode === 'stream') { const F = W.swarm.front, h = W.terrain.dist(F); if (h < 7) { W.terrain.normal(F, b); a.copy(F).addScaledVector(b, 1 - h); W.vfx.burst('spark', a, b, .8); W.vfx.burst('rock', a, b, .35); W.audio.play('hit', { p: a, k: .45, rate: .72 }); any = true; } }
    if (T) C.sfx = any ? .085 : .02; return any;
  }
  C.canUlt = () => P.spirit >= 1 && !C.ult && P.alive;
  const hd = V(), rt = V(), lockP = () => { const k = C.lock; if (!k) return null; if (k.kind === 'nail') { const m = W.body.nails[k.ref]; return m && m.hp > 0 ? m.pos : null; } const w = W.wraith.list[k.ref]; return w?.alive ? w.p : null; };
  // 镜头退到侧后方，整把剑从竖起到劈下都看得见；两边哪边敞亮去哪边，都挤就还用原来的镜头
  C.startUlt = () => {
    C.ult = 1; C.t = 0; P.spirit = 0; C.done = false; W.audio.play('charge'); C.onUlt?.(); C.side = 1; let k = 0; dirOf(P.yaw, 0, hd); rt.set(-hd.z, 0, hd.x);
    for (const s of [1, -1]) { a.copy(rt).multiplyScalar(74 * s).addScaledVector(hd, -52); a.y = 8; const L = a.length(); let r = sat((W.terrain.ray(P.pos, a.divideScalar(L), L + 10) - 10) / L); if (W.dragon?.solid) { b.copy(P.pos).addScaledVector(a, L * r); if (b.distanceTo(W.serpent.head.pos) < 150 || W.body.nearest(b).d < 16) r *= .3; } if (r > k + .05) { k = r; C.side = s; } }
    // 离钉子太近，一百多米长的剑抡不开：举剑的工夫先飘退一段
    C.away = null; { const T = lockP(); if (T && P.control) { const L = P.pos.distanceTo(T), need = 185 - L; if (need > 15) for (const y of [.12, .5, .9]) { a.copy(P.pos).sub(T).divideScalar(L); a.y += y; a.normalize(); if (W.terrain.ray(P.pos, a, need + 30) > need + 25 && W.body.nearest(b.copy(P.pos).addScaledVector(a, need)).d > 24) { C.away = a.clone().multiplyScalar(need / 1.5); break; } } } }
    if (k > .4) W.rig.play({ dur: 3.6, in: .45, out: .8, solid: true, at: () => { const sl = C.ult ? ss(1.95, 2.42, C.t) : 1, z = C.ult ? ss(2.3, 3., C.t) : 1; dirOf(P.yaw, 0, hd); rt.set(-hd.z, 0, hd.x); return { p: P.pos.clone().addScaledVector(rt, 74 * k * C.side * (1 - .25 * z)).addScaledVector(hd, -52 * k).addScaledVector(UP, lerp(5, 30, sl) * k), l: P.pos.clone().addScaledVector(hd, lerp(36, 120, sl)).addScaledVector(UP, lerp(54, 4, sl)), fov: lerp(70, 66, sl) }; } });
  };
  // 打着钉子时视角跟着它转八成：手只管修正，不用满屏追
  const at = { i: -1, y: 0, p: 0 }, track = (dt, on) => { const k = C.lock; if (!on || k?.kind !== 'nail') { at.i = -1; return; } a.copy(k.p).sub(W.E.cam.position); const L = a.length(); if (L < 24) { at.i = -1; return; } const y = Math.atan2(-a.x, -a.z), p = Math.asin(clamp(a.y / L, -1, 1)), w = x => Math.atan2(Math.sin(x), Math.cos(x)); if (at.i === k.ref) { const m = 2.4 * dt; P.yaw += clamp(w(y - at.y) * .8, -m, m) + w(y - P.yaw) * (1 - Math.exp(-dt * .9)); P.pit = clamp(P.pit + clamp((p - at.p) * .8, -m, m) + (p - P.pit) * (1 - Math.exp(-dt * .9)), -1.32, 1.32); } at.i = k.ref; at.y = y; at.p = p; };
  C.update = (dt, I, rdt) => {
    C.sfx -= dt; C.hitT -= dt; C.nailT -= dt; C.block.k = Math.max(0, C.block.k - dt * 2); if (!C.ult) aim(); /* 出招时镜头不在身后，锁定保持原样 */ C.ultOn = C.canUlt() && !!C.lock && C.lock.L < 560 && !(W.dragon.hot && C.lock.kind === 'nail'); C.lockK = damp(C.lockK, C.lock ? 1 : 0, 12, dt); C.dir.copy(C.target).sub(P.pos).normalize(); const c = P.control && P.alive;
    track(dt, c && I.fire && !I.guard && !C.ult); if (c && I.ult && C.canUlt() && !C.forced) { if (W.dragon.hot && C.lock?.kind !== 'wraith') W.ui?.deny?.(); /* 亮天劈不动钉子，剑意留着 */ else C.startUlt(); }
    if (C.ult) {
      C.t += rdt; const t = C.t, up = ss(.2, 1.7, t); if (C.away) { P.auto = t < 1.75 && c ? C.away : null; if (!P.auto) C.away = null; } const sl = ss(2.0, 2.42, t); P.ult = 1 - ss(1.95, 2.15, t); P.slash = sl * (1 - ss(2.8, 3.2, t)); C.mode = t < 2.86 ? 'giant' : 'recall'; { const G = W.story.goal, T = lockP() || (t > 2.5 && G?.kind === 'nail' ? G.p : null); /* 劈完镜头还回来时，已经对着下一根钉 */ if (T && (t < 2.3 || t > 2.5)) { a.copy(T).sub(P.pos); const L = a.length(), y = Math.atan2(-a.x, -a.z), p = Math.asin(clamp(a.y / L, -1, 1)), e = 1 - Math.exp(-rdt * 5); P.yaw += Math.atan2(Math.sin(y - P.yaw), Math.cos(y - P.yaw)) * e; P.pit += (p - P.pit) * e; } } P.inv = Math.max(P.inv, .2);
      // 从头顶高举，沿准星劈下
      const [yaw, pit] = [P.yaw, P.pit]; dirOf(yaw, lerp(1.45, pit - .10, sl * sl), b); dirOf(yaw, 0, q); face(b, q.set(-q.z * C.side, 0, q.x * C.side), C.giant.quat); /* 刃朝前，宽面朝镜头 */ C.giant.pos.copy(P.pos).addScaledVector(P.aim, lerp(20, 34, sl)).addScaledVector(UP, lerp(10, 6, sl)).addScaledVector(b, 8); C.giant.len = lerp(120, 170, up) + 60 * sl;
      if (!C.done && t > 2.3) { C.done = true; W.slow(.18, .16); W.ink(.34); W.audio.play('slash'); W.rig.shake(1.1); dirOf(yaw, pit, b); for (let s = 70; s < 330; s += 26) W.vfx.burst('spark', a.copy(P.pos).addScaledVector(b, s), b, 2.2); W.vfx.ring(a.copy(P.pos).addScaledVector(b, 190), b, 90, 1.4); W.wraith.list.forEach((w, i) => { if (!w.alive) return; a.copy(w.p).sub(P.pos); const L = a.dot(b); if (L > -20 && L < 520 && a.addScaledVector(b, -L).length() < 46 + L * .12) W.wraith.hit(i, 200, b); }); if (W.dragon.nailsOn) { // 正对着的那根：头一回直接断，让人知道这一剑多重；往后去掉六成，得先压钉子。旁边的带伤
        const cut = []; W.body.nails.forEach((n, i) => { a.copy(n.pos).sub(P.pos); const L = a.dot(b), w = a.addScaledVector(b, -L).length(); if (L > 0 && L < 620 && w < 55 + L * .1) cut.push([i, C.lock?.kind === 'nail' && C.lock.ref === i ? -1 : w]); }); cut.sort((x, y) => x[1] - y[1]).forEach(([i], k) => { if (!W.dragon.open(i)) return; const n = W.body.nails[i]; W.body.hitNail(i, k ? .3 : W.story.ch === 2 && !C.cut1 ? 1 : .6); if (!k) C.cut1 = true; W.vfx.burst('spark', n.pos, n.dir, 2); C.nailI = i; C.nailT = 2.5; if (n.hp <= 0) W.dragon.breakNail(i); else if (!k) W.dragon.flinch(n); }); } }
      if (t > 3.05) { C.ult = 0; P.ult = P.slash = 0; C.back = .9; C.mode = 'recall'; } return;
    }
    const fire = c && I.fire && !I.guard; if (c && I.guard) C.mode = 'wheel'; else if (fire) { if (C.mode !== 'stream') W.audio.play('sword', { p: P.pos }); C.mode = 'stream'; C.back = 1.1; C.held = (C.held || 0) + dt; } else if (C.back > 0) { if (C.mode === 'stream') { W.audio.play('recall', { p: P.pos }); C.back = Math.min(1.1, .5 + (C.held || 0) * .3); } C.held = 0; C.back -= dt; C.mode = 'recall'; } else C.mode = C.idle || 'river';
    C.hitting = (C.mode === 'stream' || C.mode === 'recall') && strike(dt, C.mode === 'recall' ? 1.5 : 1);
    // 剑轮是会转的刀：贴上来的魇会被绞碎，小的一碰就碎，大的慢慢磨
    if (c && P.guard > .5) { const pow = sat(P.swords / 6000), T = C.sfx <= 0; let any = false; W.wraith.list.forEach((w, i) => { if (!w.alive) return; const L = w.p.distanceTo(P.pos); if (L > W.swarm.wheelR + .5 + w.r) return; b.copy(w.p).sub(P.pos).divideScalar(L || 1); W.wraith.hit(i, (2.4 + 5 * pow) * dt, b); any = true; if (T) W.vfx.burst('ink', w.p, b, .45); }); if (T && any) { C.sfx = .11; W.audio.play('hit', { p: P.pos, k: .5, rate: 1.15 }); } }
  };
  const under = V(), chin = () => { const H = W.serpent.head, e = P.ride.k; under.set(0, -70 * e, 24 * e).applyQuaternion(H.quat).add(P.pos); return under; }; // 骑着龙时剑河从它颔下流过去，不穿它的头
  C.swarm = () => ({ hero: P.ride && C.mode !== 'wheel' ? chin() : P.pos, quat: P.quat, vel: P.vel, dir: C.dir, target: C.target, ray: W.terrain.ray, mode: C.modeOverride || C.mode, home: !!C.lock, homeN: C.lock?.kind === 'nail' ? W.body.nails[C.lock.ref]?.dir : null, line: C.line, bare: C.bare, giant: C.giant, power: .75 + .5 * P.spirit + (C.ult ? .8 : 0), block: C.block, burn: P.guard > .5 ? W.dragon.lit : 0 });
  return C;
}
