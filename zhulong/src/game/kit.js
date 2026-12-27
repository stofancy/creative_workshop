import * as THREE from 'three';
export { THREE };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sat = x => clamp(x, 0, 1), lerp = (a, b, k) => a + (b - a) * k, ss = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), dampV = (v, b, k, dt) => v.lerp(b, 1 - Math.exp(-k * dt));
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
export const wob = (t, s = 0) => Math.sin(t * 1.7 + s * 12.3) * .5 + Math.sin(t * 2.9 + s * 7.1) * .3 + Math.sin(t * 5.3 + s * 3.7) * .2;
export const dirOf = (yaw, pit, o = V()) => o.set(-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit));
export const yawPit = d => [Math.atan2(-d.x, -d.z), Math.asin(clamp(d.y, -1, 1))];
const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4();
// +Z 朝 f、头顶尽量朝 u 的四元数
export function face(f, u = UP, o = new THREE.Quaternion()) { _z.copy(f).normalize(); _x.crossVectors(u, _z); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0); _x.normalize(); _y.crossVectors(_z, _x); return o.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); }
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
