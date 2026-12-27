// 特效公用：随机、三维噪声、公共 GLSL
import * as THREE from 'three'; import { U, RT } from '../gfx/engine.js';
export const f = v => ({ value: v }), V3 = THREE.Vector3;
let sd = 20260101; export const R = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const rr = (a, b) => a + R() * (b - a), sat = x => Math.min(1, Math.max(0, x)), ss = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export function basis(d, x, y) { x.set(0, 1, 0); if (Math.abs(d.y) > .95) x.set(1, 0, 0); x.cross(d).normalize(); y.crossVectors(d, x); }
const _x = new V3(), _y = new V3();
// 以 d 为轴、半角 a 弧度的锥内随机方向；e>0.5 越靠边
export function inCone(o, d, a, e = .5) { basis(d, _x, _y); const t = a * Math.pow(R(), e), p = R() * 6.2832, s = Math.sin(t); return o.copy(d).multiplyScalar(Math.cos(t)).addScaledVector(_x, Math.cos(p) * s).addScaledVector(_y, Math.sin(p) * s); }
export function ball(o) { const z = R() * 2 - 1, p = R() * 6.2832, s = Math.sqrt(1 - z * z); return o.set(Math.cos(p) * s, z, Math.sin(p) * s); }

const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
export const FSV = `out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
export function screen(m, order = 0) { const o = new THREE.Mesh(tri, m); o.frustumCulled = false; o.renderOrder = order; return o; }

// 可平铺三维噪声 64³：R 云朵状，G 柔 fbm，B 丝缕(脊)，A 细碎泡
export function noise3D(E, S = 64) {
  const t = new THREE.WebGL3DRenderTarget(S, S, S, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); const x = t.texture; x.wrapS = x.wrapT = x.wrapR = THREE.RepeatWrapping;
  const uZ = f(0), m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uZ }, depthTest: false, depthWrite: false, vertexShader: FSV, fragmentShader: /* glsl */`
precision highp float; in vec2 vUv; uniform float uZ; layout(location=0) out vec4 o;
vec3 h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec3 g(vec3 i,float n){ return normalize(h3(mod(i,n)+n*7.1)*2.-1.+1e-4); }
float pn(vec3 p,float n){ vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.); float r=0.; vec4 a,b;
#define D(x,y,z) dot(g(i+vec3(x,y,z),n),f-vec3(x,y,z))
  a=vec4(D(0,0,0),D(1,0,0),D(0,1,0),D(1,1,0)); b=vec4(D(0,0,1),D(1,0,1),D(0,1,1),D(1,1,1)); a=mix(a,b,u.z); vec2 c=mix(a.xy,a.zw,u.y); return mix(c.x,c.y,u.x); }
float wo(vec3 p,float n){ vec3 i=floor(p),f=p-i; float d=9.; for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec3 q=vec3(x,y,z),r=q+h3(mod(i+q,n)+n*3.3)-f; d=min(d,dot(r,r)); } return 1.-min(sqrt(d),1.); }
void main(){ vec3 p=vec3(vUv,uZ); float a=pn(p*4.,4.)*.6+pn(p*8.,8.)*.3+pn(p*16.,16.)*.15; float w=wo(p*4.,4.)*.6+wo(p*8.,8.)*.28+wo(p*16.,16.)*.14;
  float r=0.,k=.55,n=4.; for(int i=0;i<4;i++){ r+=k*(1.-abs(pn(p*n+vec3(.3,.7,.1),n))*2.6); n*=2.; k*=.5; } float d=wo(p*10.,10.)*.6+wo(p*20.,20.)*.4;
  o=clamp(vec4((w-.18)*1.15+a*.55,a*.95+.5,(r-.35)*1.5,d*1.25-.1),0.,1.); }` });
  const s = new THREE.Scene(), c = new THREE.OrthographicCamera(); s.add(screen(m)); for (let i = 0; i < S; i++) { uZ.value = (i + .5) / S; E.r.setRenderTarget(t, i); E.r.render(s, c); } E.r.setRenderTarget(null); m.dispose(); return x;
}
export const half = (o = {}) => { const t = RT(2, 2, o); t.fit = E => { const w = Math.ceil(E.W / 2), h = Math.ceil(E.H / 2); if (t.width !== w || t.height !== h) t.setSize(w, h); }; return t; };

export const LIB = /* glsl */`
uniform sampler3D tN3; uniform float uT; uniform vec3 uWind; uniform vec4 uClr;
// 让路（只在火雨里开）：uClr = 人在画面里的位置（以画面高为 1，准星是原点）、开几成、多近算近。从人到准星这一条留出来，近处的火往两边撕开
float hole(vec2 uv){ vec2 p=(uv-.5)*vec2(uRes.x/uRes.y,1.),h=uClr.xy; return smoothstep(.37,.13,length(p-h*sat(dot(p,h)/max(dot(h,h),1e-4)))); }
float nearK(float z){ return uClr.z*smoothstep(uClr.w,uClr.w*.4,z); }
vec3 bb(float t){ t=max(t,0.); return vec3(t*6.2,pow(t,1.65)*3.1,t*t*t*1.35)*smoothstep(0.,.38,t); } // 温度 → 火色
vec3 abc(vec3 p){ return vec3(sin(p.y)+cos(p.z),sin(p.z)+cos(p.x),sin(p.x)+cos(p.y)); } // 无散度流
vec3 swirl(vec3 p,float s){ return abc(p+s)+.5*abc(p.zxy*2.3+s*1.7); }
vec3 travel(vec3 p,vec3 v,float a,float k,float g){ float e=(1.-exp(-k*a))/k; return p+v*e+vec3(0.,g*(a-e)/k,0.); }
`;
// 半分辨率层里用的遮挡
export const OCH = /* glsl */`uniform vec2 uHR;
float occH(float vz,float soft){ vec2 uv=gl_FragCoord.xy/uHR; float z=linZ(texture(tDepth,uv).r); float a=sat((z-vz)/soft+.5); float cd=texture(tCloudD,uv).r, ct=texture(tCloud,uv).a; return a*mix(1.,ct,smoothstep(cd*.75,cd*1.15+4.,vz)); }
`;
export { U, THREE };
