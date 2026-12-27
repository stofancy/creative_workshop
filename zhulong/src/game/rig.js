// 镜头：身后跟随 + 分镜。crosshair 永远在画面正中
import { THREE, V, UP, clamp, sat, lerp, damp, dampV, ss, wob } from './kit.js';
const Q = THREE.Quaternion, wq = new Q(), m = new THREE.Matrix4(), n = V(), off = V(), e = new THREE.Euler(0, 0, 0, 'YXZ');
export function createRig(W) {
  const cam = W.E.cam, R = { pos: V(), quat: new Q(), fov: 60, lag: V(), tr: 0, shot: null, k: 0, far: 0, t: 0, fovK: 0, side: 1.5, ride: 0, wide: 0, hold: false };
  R.shake = k => { R.tr = Math.min(1.4, R.tr + k); };
  // shot: { dur, at(t,k)->{p,l,fov,roll}, in, out }。两个分镜叠接时，从上一个镜头的末帧起步，不绕回跟随机位。
  const prev = V(), prevQ = new Q(), rollQ = new Q(), Z = V(0, 0, 1); let prevFov;
  R.play = s => { const join = R.shot && !s.hard && !s.solid; if (join) { prev.subVectors(cam.position, W.player.pos); prevQ.copy(cam.quaternion); prevFov = cam.fov; } R.shot = { in: .9, out: 1.1, ...s, t: 0, join: !!join }; if (s.hard) { R.k = 1; W.E.cut = true; } };
  R.end = (out = 1.1) => { if (R.shot) { R.shot.dur = R.shot.t + out; R.shot.out = out; } };
  // 从人胸口沿整条摇臂找第一处遮挡。只能向人收，不能横推到石柱另一面。障碍消失后慢慢放长。
  const chest = V(), ray = V(), cp = V(), probe = V(), lag = V(), shotQ = new Q(), arm = { cam: 1, shot: 1 };
  function shorten(p, id, dt) {
    const D = W.dragon, T = W.terrain, B = W.body, L = ray.subVectors(p, chest).length(); if (L < .01) return;
    ray.divideScalar(L); const wall = T.ray(chest, ray, L + 1.1); let end = Math.max(.45, Math.min(L, wall - 1.1));
    const near = D.solid && chest.distanceToSquared(W.serpent.head.pos) < (120 + end) ** 2;
    // 沿着相机臂按距龙身的余量步进，短臂在空处只查一次。头皮比脖子宽，单独试。
    if (D.solid) for (let t = 0; t <= end;) {
      probe.copy(chest).addScaledVector(ray, t); const gap = B.nearest(probe).d - 3.3;
      if (gap < .1 || near && D.skull(cp.copy(probe), 2, n)) {
        // 正面扑击会先吞没人，再从背后穿过去。此时胸口已不在外面，不能把远处拍巨剑的机位也拽进去。
        if (t > 0) end = Math.max(.45, t - (gap < .1 ? .3 : 1.5)); break;
      }
      if (t === end || !near && gap > end - t + 1) break; t = Math.min(end, t + Math.min(near ? 1.5 : end, Math.max(.25, gap * .86)));
    }
    let k = Math.min(end / L, W.E.cut ? 1 : damp(arm[id], 1, 3.6, dt));
    // 射线恰好擦过棱角时还得给近裁面留余量。
    p.copy(chest).addScaledVector(ray, k * L);
    for (let j = 0; j < 5; j++) { const d = T.dist(p); if (d >= .82) break;
      if (k * L <= .46) { T.normal(p, n); p.addScaledVector(n, .95 - d); } // 人被夹进山缝，缩到肩头也还在石头里
      else { k = Math.max(.45 / L, k - Math.max(.4, 1.2 - d) / L); p.copy(chest).addScaledVector(ray, k * L); }
    }
    if (near) for (let i = 0; i < 3; i++) if (!D.skull(p, 2, n)) break; // 猛扑时沿外壳掠过
    if (D.solid) { const h = B.nearest(p); if (h.d < 2.7) { B.at(h.s, h.theta, cp, n); p.addScaledVector(n, 3 - h.d); } }
    arm[id] = k;
  }
  // 大招镜头的中心在举剑的人和剑格之间；收臂时也要看得见两头，不能还盯着几十米外的空点。
  const person = V(), axis = V(), swing = V(), relative = V(), easeQ = new Q();
  function sword(s, a, k, dt) {
    const P = W.player; P.inv = Math.max(P.inv, .2); // 收剑比出招多半秒，镜头还完再撤保护
    if (!s.axis) { s.axis = axis.subVectors(a.p, P.pos).clone(); arm.shot = 1; }
    // 劈中以后手柄朝向可能已转过一百多度。先绕人收回侧移，再回准星，不让朝向和机位各走各的弦。
    axis.subVectors(a.p, P.pos); dampV(s.axis, axis, 8, dt);
    relative.subVectors(cam.position, chest).normalize(); cam.position.lerp(a.p.copy(P.pos).add(s.axis), k); shorten(cam.position, 'shot', dt);
    person.subVectors(chest, cam.position).normalize(); easeQ.setFromUnitVectors(relative.negate(), person); cam.quaternion.premultiply(easeQ);
    swing.subVectors(a.l, cam.position).normalize(); const h = (a.fov - 16) * Math.PI / 360, angle = person.angleTo(swing);
    if (angle > h) { axis.copy(swing).addScaledVector(person, -person.dot(swing)).normalize(); swing.copy(person).multiplyScalar(Math.cos(h)).addScaledVector(axis, Math.sin(h)); }
    m.lookAt(cam.position, swing.add(cam.position), UP); cam.quaternion.slerp(shotQ.setFromRotationMatrix(m), k);
  }
  const saddle = V(); let mounted = false;
  R.update = dt => {
    const P = W.player; R.t += dt; if (W.E.cut) R.lag.copy(P.vel); dampV(R.lag, P.vel, 3.4, dt); e.set(P.pit, P.yaw, clamp(P.bank * .16, -.2, .2)); R.quat.setFromEuler(e); R.far = damp(R.far, P.fire * 1.6 + P.guard * 6.5 + (W.combat?.ult ? 10 : 0), 3, dt); R.side = damp(R.side, W.combat?.ult ? 0 : 1.5, 3, dt); /* 人让到准星左下，别挡着要打的东西 */
    R.ride = damp(R.ride, P.ride ? 1 : 0, 1.8, dt); { const q = P.ride?.still || 0; R.wide = damp(R.wide, q > 13 ? 1 : q > 4 ? .4 : 0, q > 13 ? .3 : q > 4 ? .6 : 2.2, dt); } /* 骑在龙头上：手停下来先退开几步看清人，再久一点就拉远看全；一动又回到身后 */
    chest.copy(P.pos); chest.y += .95; off.set(R.side, 1.05, 6.6 + P.boost * 2.4 + R.far + R.ride * (2.6 + 25 * R.wide)).applyQuaternion(R.quat);
    // 被撞或刚跨上龙头时速度会变号，惯性不能让镜头甩到人前面。
    lag.subVectors(R.lag, P.vel).multiplyScalar(.055).clampLength(0, 1.55); R.pos.copy(P.pos).add(off).add(lag); R.pos.y += 1.05;
    if (R.ride > .001) { R.pos.addScaledVector(n.set(0, 1, 0).applyQuaternion(W.serpent.head.quat), R.ride * (1.3 + 7.5 * R.wide)); if (P.ride) {
      // 登龙途中还离头顶很远，不能先把机位拉到额头上。落稳后，仰视也保留一段沿着铜面的水平距离。
      const land = ss(.56, .95, P.ride.k); if (land > 0) { cp.copy(R.pos); W.dragon.deck(cp); R.pos.lerp(cp, land); const d = off.subVectors(R.pos, chest).length(); if (d < 6) { off.addScaledVector(n, -off.dot(n)).normalize(); R.pos.addScaledVector(off, (6 - d) * land); } }
    } }
    if (!P.ride) shorten(R.pos, 'cam', dt);
    else { // 头摆过天顶时水平朝向会反号；保持相对人的摇臂连续，别从她身上抄近道。
      off.subVectors(R.pos, chest); const len = off.length(); off.normalize();
      if (mounted && !W.E.cut && saddle.angleTo(off) > 4 * dt) { n.crossVectors(saddle, off).normalize(); off.copy(saddle).applyAxisAngle(n, 4 * dt); R.pos.copy(chest).addScaledVector(off, len); if (P.ride.k >= 1) W.dragon.deck(R.pos); }
      saddle.copy(off);
    }
    mounted = !!P.ride; let fov = 58 + P.boost * 17 + P.calm * -6 * (1 - R.wide);
    if (P.ride) { // 从实际摇臂反算 yaw，不在头扭向背面时翻转画面；拉远时人压在下四分之一。
      off.subVectors(chest, R.pos); const y = Math.atan2(-off.x, -off.z);
      e.set(Math.atan2(off.y, Math.hypot(off.x, off.z)) + .18 * ss(0, .22, R.wide), y, 0); R.quat.setFromEuler(e);
    } else if (arm.cam < .995) { off.subVectors(chest, R.pos).normalize(); const angle = off.angleTo(n.set(0, 0, -1).applyQuaternion(R.quat)); if (angle > .32) R.quat.premultiply(wq.setFromUnitVectors(n, off).slerp(easeQ.identity(), .32 / angle)); }
    cam.position.copy(R.pos); cam.quaternion.copy(R.quat);
    const s = R.shot; if (s) {
      s.t += dt; const a = s.at(s.t, sat(s.t / s.dur)), ki = s.hard ? 1 : ss(0, s.in, s.t), k = Math.min(ki, s.dur === Infinity ? 1 : s.out ? 1 - ss(s.dur - s.out, s.dur, s.t) : 1);
      if (s.join && ki < 1) { cam.position.copy(P.pos).add(prev); cam.quaternion.copy(prevQ); fov = prevFov; }
      if (s.solid) sword(s, a, k, dt);
      else { cam.position.lerp(a.p, k); m.lookAt(a.p, a.l, UP); shotQ.setFromRotationMatrix(m); if (a.roll) shotQ.multiply(rollQ.setFromAxisAngle(Z, a.roll)); cam.quaternion.slerp(shotQ, k); }
      fov = lerp(fov, a.fov || 50, k); R.k = k; if (s.t >= s.dur) { R.shot = null; R.k = 0; if (!s.out) W.E.cut = true; s.done?.(); }
    } else R.k = 0;
    R.tr = Math.max(0, R.tr - dt * 1.3); const z = R.tr * R.tr, sp = P.boost * .06 * (1 - R.k), T = R.t; if (z + sp > .001) { cam.rotateX((wob(T * 9, 1) * z * .045 + wob(T * 6, 4) * sp * .05)); cam.rotateY(wob(T * 9, 2) * z * .045); cam.rotateZ(wob(T * 8, 3) * z * .06 + wob(T * 5, 5) * sp * .05); }
    cam.fov = W.E.cut ? fov : damp(cam.fov, fov, s ? 20 : 6, dt); W.E.focus.copy(P.pos);
  };
  return R;
}
