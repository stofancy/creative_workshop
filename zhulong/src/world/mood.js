// 世界的五种天色。颜色写 sRGB，再乘强度。混合时逐项插值。
import * as THREE from 'three'; import { U } from '../gfx/engine.js';
const c = (h, k = 1) => new THREE.Color(h).multiplyScalar(k), d = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
export const MOODS = {
  night: { key: d(-.62, .46, -.64), keyCol: c('#c6d6ff', 3.2), zen: c('#060c1e', .7), mid: c('#12233f', .64), hor: c('#3d6484', .5), glow: c('#b8ceee', .5), fog: c('#2b4a66', .42), fogGlow: c('#9ab6d6', .3), fogP: [.00015, .0075, 0, 1],
    ambUp: c('#3f5a8c', .40), ambHor: c('#40567c', .36), ambDown: c('#7690b6', .46), cloudAmb: c('#324e80', .20), cloudLow: c('#081226', .20), stars: 1, moon: 1, sun: 0, hi: .5, exp: 1.2, sat: 1.17, lift: [.003, .006, .015], gain: [1.01, 1, 1], con: 1.38, ck: .23, ae: [.085, .8, 1.35, .8], cover: .5, bloom: .09 },
  gaze: { key: d(-.62, .46, -.64), keyCol: c('#7f7fc8', .32), zen: c('#16050d', .5), mid: c('#5c1410', .55), hor: c('#c8461a', .62), glow: c('#ff8a4a', .05), fog: c('#5c241c', .42), fogGlow: c('#ff8a40', .05), fogP: [.00017, .007, 0, 1],
    ambUp: c('#4a2a48', .36), ambHor: c('#5c2c38', .34), ambDown: c('#a05c44', .34), cloudAmb: c('#4a3560', .34), cloudLow: c('#160a1a', .4), stars: 0, moon: 0, sun: 0, hi: .85, exp: 1.05, sat: 1.12, lift: [.010, .003, .014], gain: [1.03, 1, .98], con: 1.34, ck: .5, ae: [.16, .32, 1.5, .85], cover: .5, bloom: .09 },
  winter: { key: d(-.62, .46, -.64), keyCol: c('#cfe4ff', 2.6), zen: c('#0a1a34', .8), mid: c('#23506e', .75), hor: c('#8fbccf', .68), glow: c('#d8f0ff', .4), fog: c('#6f9cb4', .5), fogGlow: c('#cfeaff', .25), fogP: [.00031, .005, 0, 1],
    ambUp: c('#5f8ab4', .5), ambHor: c('#547d9e', .45), ambDown: c('#93b9d2', .48), cloudAmb: c('#5c88aa', .36), cloudLow: c('#1c3a56', .36), stars: .5, moon: .8, sun: 0, hi: .7, exp: 1.05, sat: 1.0, lift: [.005, .010, .018], gain: [.98, 1, 1.03], con: 1.3, ck: .34, ae: [.14, .7, 1.3, .8], cover: .6, bloom: .09 },
  summer: { key: d(-.62, .46, -.64), keyCol: c('#cca084', .7), zen: c('#0a0c18', .8), mid: c('#211e26', .85), hor: c('#c8621a', .36), glow: c('#ff8c38', .12), fog: c('#2a2220', .36), fogGlow: c('#ff7c2c', .13), fogP: [.00018, .006, 0, 1],
    ambUp: c('#465470', .42), ambHor: c('#504242', .36), ambDown: c('#c05620', .35), cloudAmb: c('#26262e', .3), cloudLow: c('#7c320e', .33), stars: 0, moon: 0, sun: 0, hi: 1, exp: 1.12, sat: 1.08, lift: [.006, .005, .008], gain: [1.03, 1, .97], con: 1.48, ck: .3, ae: [.068, .46, 1.35, .8], cover: .62, bloom: .09 },
  dawn: { key: d(.42, .17, -.89), keyCol: c('#ffbe80', 6.6), zen: c('#2a62b0', .82), mid: c('#7ea2d4', .84), hor: c('#ffa678', 1.02), glow: c('#ff8a3c', .8), fog: c('#d59aa0', .60), fogGlow: c('#ffa050', .62), fogP: [.000125, .0065, 0, 1],
    ambUp: c('#7ea6de', .60), ambHor: c('#b4a4c0', .50), ambDown: c('#e8a898', .52), cloudAmb: c('#8b9ee0', .56), cloudLow: c('#474a80', .46), stars: 0, moon: 0, sun: 1, hi: .8, exp: .97, sat: 1.2, lift: [.004, .004, .010], gain: [1.02, 1, .99], con: 1.34, ck: .46, ae: [.26, .6, 1.3, .8], cover: .45, bloom: .045 },
};
const map = { key: 'uKeyDir', keyCol: 'uKeyCol', zen: 'uSkyZen', mid: 'uSkyMid', hor: 'uSkyHor', glow: 'uSkyGlow', fog: 'uFogCol', fogGlow: 'uFogGlow', ambUp: 'uAmbUp', ambHor: 'uAmbHor', ambDown: 'uAmbDown' };
export const Sky = { uCloudAmb: { value: new THREE.Vector3() }, uCloudLow: { value: new THREE.Vector3() }, uStars: { value: 1 }, uMoon: { value: 1 }, uMoonR: { value: .052 }, uSun: { value: 0 }, uHi: { value: .5 }, uCover: { value: .5 }, uCloudKey: { value: 1 } };
const vec = v => v.isColor ? [v.r, v.g, v.b] : v.isVector3 ? [v.x, v.y, v.z] : Array.isArray(v) ? v : [v];
export function mix(w) { // w: {night:1} 或 {night:.4,gaze:.6}
  const o = {}; let s = 0; for (const k in w) s += w[k]; for (const k in w) { const m = MOODS[k], a = w[k] / s; for (const p in m) { const v = vec(m[p]); (o[p] ||= v.map(() => 0)).forEach((_, i) => o[p][i] += v[i] * a); } } return o;
}
export function apply(o, E) {
  for (const k in map) U[map[k]].value.set(...o[k]); U.uKeyDir.value.normalize(); U.uFog.value.set(...o.fogP); Sky.uCloudAmb.value.set(...o.cloudAmb); Sky.uCloudLow.value.set(...o.cloudLow); Sky.uStars.value = o.stars[0]; Sky.uMoon.value = o.moon[0]; Sky.uSun.value = o.sun[0]; Sky.uHi.value = o.hi[0]; Sky.uCover.value = o.cover[0]; Sky.uCloudKey.value = o.ck[0];
  const g = E.grade; g.uExp.value = o.exp[0]; g.uSat.value = o.sat[0]; g.uCon.value = o.con[0]; g.uLift.value.set(...o.lift); g.uGain.value.set(...o.gain); g.uAE.value.set(...o.ae); g.uBloomK.value = o.bloom[0];
}
export const setMood = (w, E) => apply(mix(typeof w === 'string' ? { [w]: 1 } : w), E);
