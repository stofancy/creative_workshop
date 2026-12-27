// 键鼠和手柄。bot 不为空时由它来填
import { clamp } from './kit.js';
export function createInput(dom) {
  const K = {}, edge = {}, I = { dx: 0, dy: 0, done: false, fwd: 0, side: 0, boost: false, fire: false, guard: false, roll: false, ult: false, any: false, pause: false, sens: 1, inv: false, on: false, bot: null, pad: false }; let mx = 0, my = 0, mb = 0;
  const hit = c => { edge[c] = true; edge.any = true; };
  // 菜单和游戏共用 Enter、空格；切换时连尚未被 poll 读走的单次操作一起作废。
  I.clear = () => { for (const k in K) K[k] = 0; for (const k in edge) edge[k] = false; mx = my = mb = 0; };
  addEventListener('keydown', e => { if (e.defaultPrevented || !I.on || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.code; if (['Space', 'Tab', 'KeyQ', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyP'].includes(k)) e.preventDefault(); if (e.repeat || I.menu && k !== 'Escape' && k !== 'KeyP') return; K[k] = 1; hit(k); }); addEventListener('keyup', e => { K[e.code] = 0; });
  addEventListener('blur', I.clear);
  addEventListener('contextmenu', e => e.preventDefault());
  dom.addEventListener('wheel', e => { if (I.on && !e.ctrlKey) e.preventDefault(); }, { passive: false });
  addEventListener('mousedown', e => { if (!I.on || I.menu || e.button > 2) return; mb |= 1 << e.button; edge.any = true; if (!document.pointerLockElement) I.lock(); }); addEventListener('mouseup', e => { mb &= ~(1 << e.button); });
  addEventListener('mousemove', e => { if (I.on && !I.menu && (document.pointerLockElement || I.free)) { mx += clamp(e.movementX, -400, 400); my += clamp(e.movementY, -400, 400); } });
  // 同时只发一次请求；刚按过 Esc 时浏览器会拒绝，那就先用普通鼠标，下次点击再锁
  let busy = false; I.free = false; I.lock = async () => { if (busy || document.pointerLockElement) return; busy = true; try { try { await dom.requestPointerLock({ unadjustedMovement: true }); } catch { await dom.requestPointerLock(); } I.free = false; } catch { I.free = true; } busy = false; }; I.unlock = () => document.exitPointerLock?.(); I.held = () => !!document.pointerLockElement;
  I.poll = (dt, w) => {
    const s = .0021 * I.sens; I.dx = mx * s; I.dy = my * s * (I.inv ? -1 : 1); mx = my = 0; I.fwd = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0); I.side = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0); I.boost = !!(K.ShiftLeft || K.ShiftRight); I.fire = !!(mb & 1); I.guard = !!(mb & 4); I.roll = !!edge.Space; I.done = !!edge.Enter; I.ult = !!edge.KeyQ; I.pause = !!edge.Escape || !!edge.KeyP; I.any = !!edge.any;
    const g = navigator.getGamepads?.()[0]; if (g) { const ax = i => { const v = g.axes[i] || 0; return Math.abs(v) < .14 ? 0 : v * Math.abs(v); }, b = i => g.buttons[i]?.pressed, e = i => { const n = b(i), o = I['_p' + i]; I['_p' + i] = n; return n && !o; }; if (g.axes.some(a => Math.abs(a) > .3) || g.buttons.some(b => b.pressed)) I.pad = true; if (I.pad) { I.side = ax(0) || I.side; I.fwd = -ax(1) || I.fwd; I.dx += ax(2) * dt * 2.6 * I.sens; I.dy += ax(3) * dt * 1.9 * I.sens * (I.inv ? -1 : 1); I.boost ||= b(4) || b(10); I.fire ||= b(7); I.guard ||= b(6); if (e(0) || e(1)) I.roll = I.any = true; if (e(3)) I.ult = true; if (e(2)) I.done = I.any = true; if (e(9)) I.pause = I.any = true; } }
    for (const k in edge) edge[k] = false; if (!I.menu) I.bot?.(I, dt, w); return I;
  };
  return I;
}
