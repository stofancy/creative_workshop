// 平铺的二维噪声：R 柔、G 细、B 泡、A 脊
import * as THREE from 'three'; import { fs, RT } from '../gfx/engine.js';
const f = v => ({ value: v });
export function noise2D(E, S = 1024) {
  const t = RT(S, S, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  E.pass(fs(/* glsl */`layout(location=0) out vec4 o;
float h(vec2 p,float n){ return hash2(mod(p,n)+n*3.7); } vec2 g(vec2 p,float n){ float a=h(p,n)*6.2832; return vec2(cos(a),sin(a)); }
float pn(vec2 p,float n){ vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(dot(g(i,n),f),dot(g(i+vec2(1,0),n),f-vec2(1,0)),u.x),mix(dot(g(i+vec2(0,1),n),f-vec2(0,1)),dot(g(i+vec2(1,1),n),f-vec2(1,1)),u.x),u.y); }
float wo(vec2 p,float n){ vec2 i=floor(p),f=fract(p); float d=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 q=vec2(x,y); vec2 o=hash22(mod(i+q,n)+n*1.3); vec2 r=q+o-f; d=min(d,dot(r,r)); } return sqrt(d); }
float F(vec2 u,float n,int k){ float a=.5,s=0.; for(int i=0;i<k;i++){ s+=a*pn(u*n,n); n*=2.; a*=.5; } return s; }
void main(){ float a=F(vUv,5.,7)*.9+.5, b=F(vUv+.37,18.,6)*.9+.5; float w=0.,k=.55,n=6.; for(int i=0;i<4;i++){ w+=k*(1.-wo(vUv*n,n)); n*=2.; k*=.5; } float r=0.; k=.5; n=6.; for(int i=0;i<6;i++){ r+=k*(1.-abs(pn(vUv*n+.5,n))*2.2); n*=2.; k*=.5; } o=vec4(a,b,w,r); }`, {}, {}, false), t); return t.texture;
}
