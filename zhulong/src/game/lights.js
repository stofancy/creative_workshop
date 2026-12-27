// 八个点光：谁最重要给谁，名次边缘渐隐，免得跳
import { sat } from './kit.js';
export function createLights(W) {
  const L = []; return (list, dt) => {
    const c = W.E.cam.position, U = W.U; L.length = 0; for (const a of list) if (a) for (const l of a) { const p = l.pos || l.p; if (!p || !l.radius && !l.r) continue; const R = l.radius || l.r, q = l.color, w = (q.x ?? q.r) + (q.y ?? q.g) + (q.z ?? q.b); if (w <= .001) continue; const d = Math.max(0, c.distanceTo(p) - R); L.push([R * R * Math.sqrt(w) / (d * d * .06 + 400 + d * 6), p, q, R]); }
    L.sort((a, b) => b[0] - a[0]); const cut = L[8]?.[0] || 0; for (let i = 0; i < 8; i++) { const l = L[i], P = U.uPt.value[i], C = U.uPtC.value[i]; if (!l) { P.w = 0; continue; } const k = cut ? sat((l[0] - cut) / (cut * .4)) : 1; P.set(l[1].x, l[1].y, l[1].z, l[3]); C.set((l[2].x ?? l[2].r) * k, (l[2].y ?? l[2].g) * k, (l[2].z ?? l[2].b) * k); }
  };
}
