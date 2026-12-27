// 渲染流程：阴影图集 → 不透明(颜色+速度+法线) → 遮蔽 → 体积云 → 合成 → 半透明 → TAA → 运动模糊 → 泛光 → 调色
import * as THREE from 'three';
import { COMMON, LIGHT, AIR, VERT, FRAG_HEAD, FRAG_MAIN } from './glsl.js';
const V3 = THREE.Vector3, V4 = THREE.Vector4, M4 = THREE.Matrix4, V2 = THREE.Vector2;
const v3 = (x = 0, y = 0, z = 0) => ({ value: new V3(x, y, z) }), v4 = (x = 0, y = 0, z = 0, w = 0) => ({ value: new V4(x, y, z, w) }), f = v => ({ value: v });
export const U = {
  uTime: f(0), uDt: f(1 / 60), uFrame: f(0), uCam: v3(), uVP: f(new M4()), uPVP: f(new M4()), uRes: f(new V2(1, 1)),
  uKeyDir: v3(.3, .5, .6), uKeyCol: v3(1, 1, 1), uSkyZen: v3(), uSkyMid: v3(), uSkyHor: v3(), uSkyGlow: v3(), uFogCol: v3(), uFogGlow: v3(), uFog: v4(.0002, .01, 0, 1),
  uEyePos: v3(), uEyeDir: v3(0, 0, 1), uEyeCol: v3(), uEyeP: v4(0, .2, 0, 3000), uEyeM: f(new M4()),
  uShadow: f(null), uShM: f([new M4(), new M4(), new M4()]), uShC: f([new V4(), new V4(), new V4()]),
  uAmbUp: v3(), uAmbHor: v3(), uAmbDown: v3(), uPt: f(Array.from({ length: 8 }, () => new V4())), uPtC: f(Array.from({ length: 8 }, () => new V3())), uSnow: f(0), uSpring: f(0), uWind: v3(1, 0, .3),
};
// 不透明材质：vert 里写 vtx()，frag 里写 shade()，有镂空就写 cut()
const REG = []; // 所有建过的材质，开场一次性并行编译
// near=[a,b]：离镜头 b 米开始变稀，到 a 米全透；给鬃毛、背鳍、枝叶用，免得糊住镜头
export function mat({ vert, frag, cut, uniforms = {}, defines = {}, two = false, side, near }) {
  const d = { ...defines, ...(near ? { NEARCUT: `${near[0].toFixed(1)},${near[1].toFixed(1)}` } : {}), ...(cut ? { CUT: 1 } : {}), ...(two ? { TWO: 1 } : {}) }, un = { ...U, ...uniforms };
  const base = { glslVersion: THREE.GLSL3, uniforms: un, side: side ?? (two ? THREE.DoubleSide : THREE.FrontSide) };
  const m = new THREE.ShaderMaterial({ ...base, defines: d, vertexShader: COMMON + vert + VERT, fragmentShader: COMMON + LIGHT + FRAG_HEAD + (cut || '') + frag + FRAG_MAIN });
  m.userData.depth = new THREE.ShaderMaterial({ ...base, side: THREE.DoubleSide, defines: { ...d, DEPTH_PASS: 1 }, vertexShader: COMMON + vert + VERT, fragmentShader: COMMON + FRAG_HEAD + (cut || '') + FRAG_MAIN, colorWrite: false });
  REG.push(m); return m;
}
// 半透明/发光材质：自己输出预乘颜色
export function glow({ vert, frag, uniforms = {}, defines = {}, blend = 'add', side = THREE.DoubleSide, light = false }) {
  const b = blend === 'add' ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } : { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...uniforms, tDepth: E.tDepth, tCloud: E.tCloud, tCloudD: E.tCloudD, uNF: E.uNF }, defines, side, transparent: true, depthWrite: false, depthTest: false, ...b,
    vertexShader: COMMON + vert, fragmentShader: COMMON + (light ? LIGHT : AIR) + GLOWF + frag }); REG.push(m); return m;
}
const GLOWF = /* glsl */`
uniform sampler2D tDepth, tCloud, tCloudD; uniform vec4 uNF; layout(location=0) out vec4 o;
float linZ(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
// 软遮挡 + 云遮挡；d 是本片元到相机平面的距离
float occl(float vz,float soft){ vec2 uv=gl_FragCoord.xy/uRes; float z=linZ(texture(tDepth,uv).r); float a=sat((z-vz)/soft+.5); if(z<vz-soft) a=0.; float cd=texture(tCloudD,uv).r, ct=texture(tCloud,uv).a; return a*mix(1.,ct,smoothstep(cd*.75,cd*1.15+4.,vz)); }
`;
const E = { tDepth: f(null), tCloud: f(null), tCloudD: f(null), uNF: v4() };
export { E as Tex };

const FSV = /* glsl */`out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
export function fs(frag, uniforms = {}, defines = {}, air = true) {
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...uniforms }, defines, vertexShader: FSV, fragmentShader: COMMON + (air === 'light' ? LIGHT : air ? AIR : '') + 'in vec2 vUv;\n' + frag, depthTest: false, depthWrite: false }); REG.push(m); return m;
}
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const quad = new THREE.Mesh(tri); quad.frustumCulled = false; const qScene = new THREE.Scene(); qScene.add(quad); const qCam = new THREE.OrthographicCamera();
const halton = (i, b) => { let r = 0, k = 1 / b; while (i > 0) { r += k * (i % b); i = Math.floor(i / b); k /= b; } return r; };
const rest = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
const RT = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });

export class Engine {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = false; r.info.autoReset = false; r.setPixelRatio(1);
    this.scene = new THREE.Scene(); this.fx = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true;
    this.cam = new THREE.PerspectiveCamera(55, 16 / 9, .3, 22000);
    this.sh = new THREE.WebGLRenderTarget(4096, 4096, { depthTexture: new THREE.DepthTexture(4096, 4096, THREE.FloatType), type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const dt = this.sh.depthTexture; dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; U.uShadow.value = dt;
    this.shCam = [0, 1, 2].map(() => new THREE.OrthographicCamera()); this.eyeCam = new THREE.PerspectiveCamera(100, 1, 20, 4200); this.shR = [13, 170, 3600]; this.shAge = [0, 0, 0];
    this.pre = []; this.scale = 1; this.frame = 0; this.prevVP = new M4(); this.vp = new M4(); this.focus = new V3(); this.cut = true; this.q = { ao: 1, mb: 1, bloom: 1 };
    this.grade = { uExp: f(1), uSat: f(1), uLift: v3(0, 0, 0), uGain: v3(1, 1, 1), uCon: f(1), uVig: f(.35), uCA: f(0), uFlash: v4(1, 1, 1, 0), uInk: v4(0, 0, 0, 0), uFade: f(0), uGrain: f(.03), uBloomK: f(.09), uStreak: f(1), uShake: f(0), uAE: v4(.22, .55, 1.9, .8) };
    this.shaders();
  }
  shaders() {
    const T = () => f(null);
    this.mAO = fs(/* glsl */`
uniform sampler2D tDepth, tNV; uniform vec4 uNF; uniform mat4 uIP, uV; uniform vec2 uTan; layout(location=0) out vec4 o;
float lz(vec2 u){ float d=texture(tDepth,u).r; return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
vec3 vp(vec2 u){ float z=lz(u); return vec3((u*2.-1.)*uTan*z,-z); }
void main(){ float z=lz(vUv); if(z>uNF.y*.6){ o=vec4(1.); return; }
  vec3 P=vp(vUv), N=mat3(uV)*octD(texture(tNV,vUv).zw), V=normalize(-P); float R=clamp(z*.075,.35,46.); float pr=R/(z*uTan.y)*.5;
  float n1=ign(gl_FragCoord.xy+mod(uFrame,32.)*5.588), n2=ign(gl_FragCoord.yx+17.+mod(uFrame,32.)*3.11); float ao=0.;
  for(int s=0;s<2;s++){ float a=(float(s)+n1)*PI*.5; vec2 dir=vec2(cos(a),sin(a)); vec2 du=dir*vec2(uTan.y/uTan.x,1.)*pr;
    vec3 D=vec3(dir,0.), oD=D-dot(D,V)*V, Ax=normalize(cross(D,V)); vec3 pN=N-Ax*dot(N,Ax); float pl=length(pN)+1e-5; float cn=sat(dot(pN,V)/pl); float nn=sign(dot(oD,pN))*acos(cn);
    vec2 H=vec2(-1.); for(int k=0;k<5;k++){ float t=(float(k)+n2)/5.; t=t*t+.012; 
      vec3 a1=vp(vUv+du*t)-P, a2=vp(vUv-du*t)-P; float l1=length(a1),l2=length(a2);
      H.x=max(H.x,mix(-1.,dot(a1,V)/l1,sat(1.6-1.6*l1/R))); H.y=max(H.y,mix(-1.,dot(a2,V)/l2,sat(1.6-1.6*l2/R))); }
    float h0=-acos(H.y),h1=acos(H.x); h0=nn+max(h0-nn,-PI*.5); h1=nn+min(h1-nn,PI*.5);
    ao+=pl*.25*((cn+2.*h0*sin(nn)-cos(2.*h0-nn))+(cn+2.*h1*sin(nn)-cos(2.*h1-nn))); }
  o=vec4(clamp(ao*.5,.03,1.),z,0.,1.); }`, { tDepth: E.tDepth, tNV: T(), uNF: E.uNF, uIP: f(new M4()), uV: f(new M4()), uTan: f(new V2()) }, {}, false);
    this.mAOb = fs(/* glsl */`uniform sampler2D tA; uniform vec2 uD; layout(location=0) out vec4 o;
void main(){ vec4 c=texture(tA,vUv); float s=c.x,w=1.; for(int i=-3;i<=3;i++){ if(i==0) continue; vec4 q=texture(tA,vUv+uD*float(i)); float k=exp(-float(i*i)*.12)*step(abs(q.y-c.y),c.y*.03); s+=q.x*k; w+=k; } o=vec4(s/w,c.y,0.,1.); }`, { tA: T(), uD: f(new V2()) }, {}, false);
    this.mComp = null; // 天空模块提供
    this.mTAA = fs(/* glsl */`
uniform sampler2D tC, tH, tV; uniform float uCut; layout(location=0) out vec4 o;
vec3 Y(vec3 c){ return vec3(.25*c.r+.5*c.g+.25*c.b,.5*c.r-.5*c.b,-.25*c.r+.5*c.g-.25*c.b); } vec3 iY(vec3 c){ float t=c.x-c.z; return vec3(t+c.y,c.x+c.z,t-c.y); }
vec3 tm(vec3 c){ return c/(1.+lum(c)); } vec3 itm(vec3 c){ return c/max(1.-lum(c),1e-3); }
vec3 bic(sampler2D t,vec2 uv){ vec2 s=uRes,p=uv*s,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f); vec2 w12=w1+w2,t0=(c-1.)/s,t3=(c+2.)/s,t12=(c+w2/w12)/s;
  vec3 r=texture(t,vec2(t12.x,t0.y)).rgb*w12.x*w0.y+texture(t,vec2(t0.x,t12.y)).rgb*w0.x*w12.y+texture(t,t12).rgb*w12.x*w12.y+texture(t,vec2(t3.x,t12.y)).rgb*w3.x*w12.y+texture(t,vec2(t12.x,t3.y)).rgb*w12.x*w3.y;
  float w=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y; return max(r/w,0.); }
void main(){ vec2 px=1./uRes; vec3 c=tm(texture(tC,vUv).rgb), m1=vec3(0.),m2=vec3(0.); vec2 vel=texture(tV,vUv).xy; float best=dot(vel,vel); vec3 mn=vec3(9.),mx=vec3(-9.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 q=vUv+vec2(x,y)*px; vec3 s=Y(tm(texture(tC,q).rgb)); m1+=s; m2+=s*s; mn=min(mn,s); mx=max(mx,s); vec4 v=texture(tV,q); if(v.w>texture(tV,vUv).w+.0&&false) vel=v.xy; float l=dot(v.xy,v.xy); if((x==0||y==0)&&l>best*1.3){ best=l; vel=v.xy; } }
  m1/=9.; vec3 sd=sqrt(max(m2/9.-m1*m1,0.)); vec2 h=vUv-vel; vec3 cc=Y(c);
  if(uCut>.5||any(lessThan(h,vec2(0.)))||any(greaterThan(h,vec2(1.)))){ o=vec4(itm(c),1.); return; }
  vec3 H=Y(tm(bic(tH,h))); vec3 a=max(mn,m1-1.25*sd),b=min(mx,m1+1.25*sd); vec3 ct=.5*(a+b),e=.5*(b-a)+1e-4,d=H-ct; vec3 q=abs(d/e); float k=max(q.x,max(q.y,q.z)); if(k>1.) H=ct+d/k;
  float sp=length(vel*uRes); float w=mix(.07,.22,sat(sp/30.)); o=vec4(itm(max(iY(mix(H,cc,w)),0.)),1.); }`, { tC: T(), tH: T(), tV: T(), uCut: f(1) }, {}, false);
    // 运动模糊：分块取最大速度 → 邻块扩散 → 分前后景收集
    { const TB = this.TB = 20, mx = d => fs(`uniform sampler2D tV; layout(location=0) out vec4 o; void main(){ ivec2 c=ivec2(gl_FragCoord.xy)*ivec2(${d ? '1,' + TB : TB + ',1'}); vec2 b=vec2(0.); float m=-1.; for(int i=0;i<${TB};i++){ vec2 v=texelFetch(tV,c+ivec2(${d ? '0,i' : 'i,0'}),0).xy; float l=dot(v*uRes,v*uRes); if(l>m){ m=l; b=v; } } o=vec4(b,0.,1.); }`, { tV: T() }, {}, false); this.mTx = mx(0); this.mTy = mx(1);
    this.mTn = fs(`uniform sampler2D tV; layout(location=0) out vec4 o; void main(){ ivec2 c=ivec2(gl_FragCoord.xy),s=textureSize(tV,0)-1; vec2 b=vec2(0.); float m=-1.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 v=texelFetch(tV,clamp(c+ivec2(x,y),ivec2(0),s),0).xy; float l=dot(v*uRes,v*uRes); if(l>m){ m=l; b=v; } } o=vec4(b,0.,1.); }`, { tV: T() }, {}, false);
    this.mMB = fs(`uniform sampler2D tC,tV,tT; uniform float uK; layout(location=0) out vec4 o; float cone(float d,float l){ return sat(1.-d/l); } float cyl(float d,float l){ return 1.-smoothstep(.95*l,1.05*l,d); } float sz(float a,float b){ return sat(1.-(a-b)/(.02*min(a,b)+.05)); }
void main(){ vec3 c=texture(tC,vUv).rgb; float n=ign(gl_FragCoord.xy+mod(uFrame,16.)*3.7)-.5; vec2 j=vec2(n,ign(gl_FragCoord.yx+31.+mod(uFrame,16.)*5.1)-.5)*.5; vec2 m=texelFetch(tT,clamp(ivec2(gl_FragCoord.xy/${TB}.+j),ivec2(0),textureSize(tT,0)-1),0).xy*uK; float L=length(m*uRes); if(L<1.){ o=vec4(c,1.); return; } float k=min(1.,40./L); m*=k; L*=k;
  vec4 v0=texture(tV,vUv); float l0=max(min(length(v0.xy*uK*uRes),40.)*.5,.5), W=.6/l0; vec3 s=min(c,vec3(60.))*W; for(int i=0;i<15;i++){ float t=(float(i)+n)/14.-.5; vec2 q=vUv-m*t; vec4 v=texture(tV,q); float d=abs(t)*L, lq=max(min(length(v.xy*uK*uRes),40.)*.5,.5); float w=sz(v.w,v0.w)*cone(d,lq)+sz(v0.w,v.w)*cone(d,l0)+cyl(d,lq)*cyl(d,l0)*2.; s+=min(texture(tC,q).rgb,vec3(60.))*w; W+=w; } o=vec4(s/W,1.); }`, { tC: T(), tV: T(), tT: T(), uK: f(.5) }, {}, false); }
    this.mDn = fs(/* glsl */`uniform sampler2D tC; uniform vec2 uP; uniform float uFirst; layout(location=0) out vec4 o; vec3 g(vec2 d){ vec3 c=min(texture(tC,vUv+d*uP).rgb,vec3(400.)); if(uFirst>.5) c/=1.+lum(c)*.02; return c; }
void main(){ vec3 a=g(vec2(-2,2)),b=g(vec2(0,2)),c=g(vec2(2,2)),d=g(vec2(-2,0)),e=g(vec2(0)),f=g(vec2(2,0)),h=g(vec2(-2,-2)),i=g(vec2(0,-2)),j=g(vec2(2,-2)),k=g(vec2(-1,1)),l=g(vec2(1,1)),m=g(vec2(-1,-1)),n=g(vec2(1,-1)); o=vec4(e*.125+(a+c+h+j)*.03125+(b+d+f+i)*.0625+(k+l+m+n)*.125,1.); }`, { tC: T(), uP: f(new V2()), uFirst: f(0) }, {}, false);
    this.mUp = fs(/* glsl */`uniform sampler2D tC, tB; uniform vec2 uP; uniform float uW; layout(location=0) out vec4 o;
void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=texture(tC,vUv+vec2(x,y)*uP).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(texture(tB,vUv).rgb+s/16.*uW,1.); }`, { tC: T(), tB: T(), uP: f(new V2()), uW: f(1) }, {}, false);
    this.mOut = fs(/* glsl */`
uniform sampler2D tC, tB, tE, tS; uniform float uExp,uSat,uCon,uVig,uCA,uFade,uGrain,uBloomK; uniform float uStreak; uniform vec3 uLift,uGain; uniform vec4 uFlash, uInk; uniform vec2 uOut; layout(location=0) out vec4 o;
vec3 agx(vec3 v){ const mat3 M=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
  v=M*v; v=clamp(log2(max(v,1e-10)),-12.47393,4.026069); v=(v+12.47393)/16.5; vec3 x2=v*v,x4=x2*x2; return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; }
vec3 agxI(vec3 v){ const mat3 M=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return M*v; }
vec3 get(vec2 u){ return texture(tC,u).rgb; }
void main(){ vec2 px=1./uRes, d=vUv-.5; vec3 c;
  float ca=uCA*dot(d,d)*4.; if(ca>.0001) c=vec3(get(vUv-d*ca).r,get(vUv).g,get(vUv+d*ca).b); else c=get(vUv);
  { vec3 a=get(vUv+vec2(0,px.y)),b=get(vUv-vec2(0,px.y)),e=get(vUv+vec2(px.x,0)),f=get(vUv-vec2(px.x,0)); vec3 mn=min(min(a,b),min(e,f)),mx=max(max(a,b),max(e,f)); vec3 s=c+(c-(a+b+e+f)*.25)*.55; c=clamp(s,min(mn,c),max(mx,c)); }
  vec3 bl=texture(tB,vUv).rgb; c=mix(c,bl*.34,uBloomK*1.5)+bl*uBloomK*.35; { vec3 st=vec3(0.); for(int i=-6;i<=6;i++){ float w=exp(-float(i*i)*.07); st+=max(texture(tS,vUv+vec2(float(i)*.035,0.)).rgb-6.,0.)*w; } c+=st*vec3(.55,.75,1.)*.006*uStreak; } c*=uExp*texture(tE,vec2(.5)).r; c=c*(1.+uFlash.a*2.2*(1.-uFlash.a))+uFlash.rgb*uFlash.a*uFlash.a*3.; /* 闪光只加亮，不蒙一层白 */
  float v=1.-uVig*smoothstep(.25,1.05,length(d*vec2(uRes.x/uRes.y*.72,1.))*1.35); c*=v;
  c=agx(c); c=max(c*uGain+uLift*(1.-c),0.); c=pow(c,vec3(uCon))*pow(.5,1.-uCon); float l=dot(c,vec3(.2126,.7152,.0722)); c=max(l+(c-l)*uSat,0.); c=agxI(c);
  if(uInk.x>0.){ float q=lum(c)+(vnoise(vec3(d*vec2(uRes.x/uRes.y,1.)*vec2(26.,7.),uInk.w))-.5)*.16; q=smoothstep(uInk.z-.05,uInk.z+.05,q); if(uInk.y>.5) q=1.-q; c=mix(c,mix(vec3(.012,.013,.02),vec3(.93,.905,.85),q),uInk.x); } // 斩中的一瞬：世界只剩纸和墨

  c+=(hash2(gl_FragCoord.xy+fract(uTime)*317.)-.5)*uGrain*(1.-.6*l); c*=1.-uFade; o=vec4(sat(c),1.); }`, { tC: T(), tB: T(), tE: T(), tS: T(), uOut: f(new V2()), ...this.grade }, {}, false);
    this.mExp = fs(/* glsl */`uniform sampler2D tC, tH; uniform vec4 uAE; uniform float uCut; layout(location=0) out vec4 o;
void main(){ float s=0.,w=0.; for(int y=0;y<8;y++)for(int x=0;x<8;x++){ vec2 u=(vec2(x,y)+.5)/8.; float k=1.2-length(u-.5)*1.1; s+=log2(max(lum(texture(tC,u).rgb),2e-3))*k; w+=k; } float l=exp2(s/w), e=clamp(uAE.x/l,uAE.y,uAE.z); e=mix(1.,e,uAE.w); float h=texture(tH,vec2(.5)).r; if(uCut>.5||h<=0.) h=e; o=vec4(mix(h,e,1.-exp(-uDt*(e<h?3.2:1.1)))); }`, { tC: T(), tH: T(), uAE: this.grade.uAE, uCut: f(1) }, {}, false);
    this.exp = [RT(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), RT(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })];
    this.mRes = fs('uniform usampler2D tG; layout(location=0) out vec4 o; layout(location=1) out vec4 oV; void main(){ uvec4 g=texelFetch(tG,ivec2(gl_FragCoord.xy),0); o=vec4(unpackHalf2x16(g.x),unpackHalf2x16(g.y)); oV=vec4(unpackHalf2x16(g.z),unpackSnorm2x16(g.w)); }', { tG: T() }, {}, false);
    this.mCopy = fs('uniform sampler2D tC; layout(location=0) out vec4 o; void main(){ o=texture(tC,vUv); }', { tC: T() }, {}, false);
  }
  size(w, h) {
    this.w = w; this.h = h; this.r.setSize(w, h, false); const W = this.W = Math.round(w * this.scale), H = this.H = Math.round(h * this.scale), k = (a, b) => [Math.ceil(W / a), Math.ceil(H / (b || a))];
    for (const t of this.rts || []) t.dispose(); const d = new THREE.DepthTexture(W, H, THREE.FloatType); d.minFilter = d.magFilter = THREE.NearestFilter;
    this.geo = RT(W, H, { format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, internalFormat: 'RGBA32UI', minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: d, depthBuffer: true }); this.main = RT(W, H, { count: 2 }); this.main.textures[1].minFilter = this.main.textures[1].magFilter = THREE.NearestFilter;
    this.ao1 = RT(...k(2)); this.ao2 = RT(...k(2)); this.compA = RT(W, H); this.compB = RT(W, H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.comp = { textures: [this.compA.texture, this.compB.texture] }; this.fxT = { value: null };
    this.hist = [RT(W, H), RT(W, H)]; this.mb = RT(W, H); { const o = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, x = Math.ceil(W / this.TB), y = Math.ceil(H / this.TB); this.t1 = RT(x, H, o); this.t2 = RT(x, y, o); this.t3 = RT(x, y, o); } this.cl = [RT(...k(2), { count: 2 }), RT(...k(2), { count: 2 })]; this.clNew = RT(...k(2), { format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, internalFormat: 'RGBA32UI', minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    for (const t of this.cl) { t.textures[1].type = THREE.HalfFloatType; }
    this.bl = []; this.bu = []; let a = W, b = H; for (let i = 0; i < 7; i++) { a = Math.max(4, a >> 1); b = Math.max(4, b >> 1); this.bl.push(RT(a, b, { type: THREE.HalfFloatType })); this.bu.push(RT(a, b)); }
    this.rts = [this.geo, this.main, this.ao1, this.ao2, this.compA, this.compB, ...this.hist, this.mb, this.t1, this.t2, this.t3, ...this.cl, this.clNew, ...this.bl, ...this.bu];
    // 半透明层直接画在合成结果的颜色上，单独一个帧缓冲引用同一张纹理
    U.uRes.value.set(W, H); E.tDepth.value = d; this.cam.aspect = w / h; this.cut = true; this.fxRT = RT(W, H); this.rts.push(this.fxRT);
  }
  quad(m) { quad.material = m; } get qScene() { return qScene; } get qCam() { return qCam; }
  pass(m, t, clear = false) { quad.material = m; this.r.setRenderTarget(t); if (clear) this.r.clear(); this.r.render(qScene, qCam); }
  shadows() {
    const r = this.r, L = U.uKeyDir.value, all = []; this.scene.traverseVisible(o => { if (o.isMesh && o.material?.userData?.depth) all.push(o); }); const keep = all.map(o => o.material); all.forEach(o => { o.material = o.material.userData.depth; });
    const up = Math.abs(L.y) > .98 ? new V3(0, 0, 1) : new V3(0, 1, 0), fw = this.cam.getWorldDirection(new V3()), S = 2048, t = this.sh; t.scissorTest = true;
    const one = (i, cam, layer) => { const x = i % 2 * S, y = (i >> 1) * S; t.viewport.set(x, y, S, S); t.scissor.set(x, y, S, S); r.setRenderTarget(t); r.clear(true, true, false); cam.layers.set(layer); r.render(this.scene, cam); };
    const bias = new M4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
    for (let i = 0; i < 3; i++) {
      this.shAge[i]++; const every = [1, 1, 6][i], moved = !this.shLast || this.shLast.distanceTo(L) > .002; if (!this.cut && this.shAge[i] < every && !(moved && this.shAge[i] >= 2)) continue; this.shAge[i] = 0;
      const R = this.shR[i], c = this.shCam[i], C = i === 0 ? this.focus.clone() : i === 1 ? this.cam.position.clone().addScaledVector(fw, R * .72) : new V3(this.cam.position.x * .5, 0, this.cam.position.z * .5);
      const ref = new THREE.Matrix4().lookAt(L, new V3(), up), inv = ref.clone().invert(), q = C.clone().applyMatrix4(inv), tx = 2 * R / S; q.x = Math.round(q.x / tx) * tx; q.y = Math.round(q.y / tx) * tx; C.copy(q).applyMatrix4(ref);
      const D = i === 2 ? 5200 : i === 1 ? 1600 : 60; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = D * 2; c.position.copy(C).addScaledVector(L, D); c.up.copy(up); c.lookAt(C); c.updateMatrixWorld(true); c.updateProjectionMatrix();
      one(i, c, i + 1); U.uShM.value[i].copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); U.uShC.value[i].set(C.x, C.y, C.z, R); if (i === 2) this.shLast = L.clone();
    }
    if (U.uEyeP.value.z > 0) { const c = this.eyeCam; c.position.copy(U.uEyePos.value); c.up.set(0, 1, 0); c.lookAt(U.uEyePos.value.clone().add(U.uEyeDir.value)); c.updateMatrixWorld(true); c.updateProjectionMatrix(); one(3, c, 4); U.uEyeM.value.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); }
    all.forEach((o, i) => { o.material = keep[i]; }); t.scissorTest = false;
  }
  render(dt) {
    const r = this.r, c = this.cam, W = this.W, H = this.H; this.frame++; r.info.reset(); U.uFrame.value = this.frame; U.uDt.value = dt;
    c.updateProjectionMatrix(); c.updateMatrixWorld(true); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); if (this.cut) this.prevVP.copy(this.vp); U.uVP.value.copy(this.vp); U.uPVP.value.copy(this.prevVP); U.uCam.value.copy(c.position); E.uNF.value.set(c.near, c.far, 0, 0);
    this.scene.updateMatrixWorld(); this.shadows();
    const j = this.frame % 16 + 1; c.projectionMatrix.elements[8] += (halton(j, 2) - .5) * 2 / W; c.projectionMatrix.elements[9] += (halton(j, 3) - .5) * 2 / H; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.layers.set(0);
    r.setRenderTarget(this.geo); r.setClearColor(0, 0); r.clear(true, true, false); r.render(this.scene, c); this.mRes.uniforms.tG.value = this.geo.texture; this.pass(this.mRes, this.main);
    const ty = Math.tan(c.fov * Math.PI / 360), tan = [ty * c.aspect, ty];
    if (this.q.ao) { const m = this.mAO.uniforms; m.tNV.value = this.main.textures[1]; m.uV.value.copy(c.matrixWorldInverse); m.uTan.value.set(...tan); this.pass(this.mAO, this.ao1); const b = this.mAOb.uniforms; b.tA.value = this.ao1.texture; b.uD.value.set(1 / this.ao1.width, 0); this.pass(this.mAOb, this.ao2); b.tA.value = this.ao2.texture; b.uD.value.set(0, 1 / this.ao1.height); this.pass(this.mAOb, this.ao1); }
    for (const p of this.pre) p(this, dt);
    this.compose(this); // 天空+雾+云
    r.setRenderTarget(this.fxTarget()); r.render(this.fx, c);
    const [h0, h1] = this.hist, t = this.mTAA.uniforms; t.tC.value = this.comp.textures[0]; t.tH.value = h0.texture; t.tV.value = this.comp.textures[1]; t.uCut.value = this.cut ? 1 : 0; this.pass(this.mTAA, h1); this.hist = [h1, h0]; let src = h1.texture;
    if (this.q.mb) { this.mTx.uniforms.tV.value = this.comp.textures[1]; this.pass(this.mTx, this.t1); this.mTy.uniforms.tV.value = this.t1.texture; this.pass(this.mTy, this.t2); this.mTn.uniforms.tV.value = this.t2.texture; this.pass(this.mTn, this.t3); const m = this.mMB.uniforms; m.tT.value = this.t3.texture; m.tC.value = src; m.tV.value = this.comp.textures[1]; m.uK.value = this.q.mb * .55; this.pass(this.mMB, this.mb); src = this.mb.texture; }
    let s = src, sw = W, sh = H; this.bl.forEach((t, i) => { const m = this.mDn.uniforms; m.tC.value = s; m.uP.value.set(1 / sw, 1 / sh); m.uFirst.value = i ? 0 : 1; this.pass(this.mDn, t); s = t.texture; sw = t.width; sh = t.height; });
    let up = this.bl.at(-1).texture; for (let i = this.bl.length - 2; i >= 0; i--) { const m = this.mUp.uniforms; m.tC.value = up; m.tB.value = this.bl[i].texture; m.uP.value.set(1 / this.bl[i + 1].width, 1 / this.bl[i + 1].height); m.uW.value = 1; this.pass(this.mUp, this.bu[i]); up = this.bu[i].texture; }
    { const m = this.mExp.uniforms, [a, b] = this.exp; m.tC.value = this.bl[4].texture; m.tH.value = a.texture; m.uCut.value = this.cut || this.expCut ? 1 : 0; this.expCut = false; this.pass(this.mExp, b); this.exp = [b, a]; }
    const o = this.mOut.uniforms; o.tC.value = src; o.tB.value = up; o.tE.value = this.exp[0].texture; o.tS.value = this.bl[3].texture; this.pass(this.mOut, null); this.prevVP.copy(this.vp); this.cut = false;
  }
  // 最慢的山体程序不用等全场装好；把换材质时才用到的颜色、阴影变体一起交给驱动。
  prime(group, mesh, variants) {
    const r = this.r, base = mesh.material; this.variants = new Map();
    r.setRenderTarget(this.geo);
    for (const m of variants) { this.variants.set(m, mesh.geometry); mesh.material = m; r.compile(mesh, this.cam, this.scene); }
    mesh.material = base; r.compile(group, this.cam, this.scene);
    r.setRenderTarget(this.sh);
    for (const m of variants) { mesh.material = m.userData.depth; r.compile(mesh, this.cam, this.scene); }
    mesh.material = base; r.setRenderTarget(null);
  }
  async warm(prog) {
    const r = this.r, list = new Set(), add = s => { for (const m of r.compile(s, this.cam)) list.add(m); };
    r.setRenderTarget(this.geo); add(this.scene); await rest();
    const all = []; this.scene.traverse(o => { if (o.isMesh && o.material?.userData?.depth) all.push(o); }); const keep = all.map(o => o.material); all.forEach(o => { o.material = o.material.userData.depth; }); r.setRenderTarget(this.sh); add(this.scene); all.forEach((o, i) => { o.material = keep[i]; });
    await rest(); r.setRenderTarget(this.fxTarget()); add(this.fx); const tmp = new THREE.Scene(); for (const m of REG) if (!list.has(m)) tmp.add(new THREE.Mesh(this.variants.get(m) || tri, m)); this.variants.clear(); r.setRenderTarget(this.main); add(tmp); r.setRenderTarget(null);
    // 一材质可能有普通、实例等多个程序；只等 currentProgram 会漏。等链接期间把静态贴图逐张传完。
    const pending = new Set(r.info.programs), n = pending.size, textures = new Set();
    for (const m of REG) for (const { value: t } of Object.values(m.uniforms)) if (t?.isTexture && !t.isRenderTargetTexture && !t.isDepthTexture && t.version) textures.add(t);
    const total = textures.size; let start = performance.now();
    while (pending.size || textures.size) {
      for (const p of pending) if (p.isReady()) { pending.delete(p); p.getUniforms(); if (performance.now() - start > 12) break; }
      for (const t of textures) { textures.delete(t); r.initTexture(t); if (performance.now() - start > 12) break; }
      prog(.8 * (1 - Math.log1p(pending.size) / Math.log1p(n)) + .2 * (1 - textures.size / total));
      if (pending.size || textures.size) await rest(textures.size || performance.now() - start > 12 ? 0 : 12);
      start = performance.now();
    }
    return n;
  }
  async presented() {
    const gl = this.r.getContext(), fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    try { while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) await rest(4); } finally { gl.deleteSync(fence); }
  }
  fxTarget() { // 让半透明直接叠到合成颜色上：只绑第 0 张
    // 颜色和速度已分成两个单附件目标；另包一层 RT 首次绑定会把刚写好的颜色重新分配、清空。
    return this.compA;
  }
}
export { THREE, RT };
