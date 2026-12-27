// 天空、体积云海、空气里的光、合成
import * as THREE from 'three'; import { U, fs, Tex, RT } from '../gfx/engine.js'; import { Sky } from './mood.js'; import { noise2D } from './noise.js';
const f = v => ({ value: v });
export const Cloud = { uWake: f(null), uWakeP: f(new THREE.Vector4(0, 0, 900, 0)), uFrozen: f(0), uStorm: f(0), uCloudSpd: f(new THREE.Vector2(3.2, -1.1)), uShaft: f(0), uCloudLift: f(0), tPeak: f(null), uPeakP: f(new THREE.Vector4(0, 0, 1, 0)) };
// ---------- 三维噪声：R 柏林-沃利，G 泡(大)，B 泡(小)，A 柏林
function noise3D(E, S = 128) {
  const rt = new THREE.WebGL3DRenderTarget(S, S, S, { type: THREE.UnsignedByteType, depthBuffer: false }), t = rt.texture; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  const m = fs(/* glsl */`uniform float uZ; layout(location=0) out vec4 o;
float w3(vec3 p,float n){ vec3 i=floor(p),f=fract(p); float d=9.; for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec3 q=vec3(x,y,z); vec3 r=q+hash33(mod(i+q,n)+n*7.3)-f; d=min(d,dot(r,r)); } return 1.-min(sqrt(d),1.); }
vec3 gr(vec3 p,float n){ return normalize(hash33(mod(p,n)+n*3.1)*2.-1.+1e-3); }
float p3(vec3 p,float n){ vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); 
#define C(a,b,c) dot(gr(i+vec3(a,b,c),n),f-vec3(a,b,c))
  return mix(mix(mix(C(0,0,0),C(1,0,0),u.x),mix(C(0,1,0),C(1,1,0),u.x),u.y),mix(mix(C(0,0,1),C(1,0,1),u.x),mix(C(0,1,1),C(1,1,1),u.x),u.y),u.z); }
void main(){ vec3 p=vec3(vUv,uZ); float a=0.,k=.5,n=4.; for(int i=0;i<4;i++){ a+=k*p3(p*n,n); n*=2.; k*=.5; } a=sat(a*.9+.5);
  float g=w3(p*4.,4.)*.6+w3(p*8.,8.)*.27+w3(p*16.,16.)*.13, b=w3(p*7.+.3,7.)*.58+w3(p*14.+.6,14.)*.28+w3(p*28.,28.)*.14; o=vec4(sat(remap(a,1.-g,1.,0.,1.)),g,b,a); }`, { uZ: f(0) }, {}, false);
  for (let z = 0; z < S; z++) { m.uniforms.uZ.value = (z + .5) / S; E.passLayer(m, rt, z); } return t;
}
export const SKY = /* glsl */`
uniform float uStars, uMoon, uMoonR, uSun, uHi, uStorm; uniform sampler2D tN2;
vec3 moonDisc(vec3 d){ float a=dot(d,uKeyDir); vec3 c=vec3(0.); float r=uMoonR; float t=acos(clamp(a,-1.,1.)); if(t<r*1.02){ vec3 x=normalize(cross(vec3(0,1,0),uKeyDir)),y=cross(uKeyDir,x); vec2 q=vec2(dot(d,x),dot(d,y))/r; float z=sqrt(max(1.-dot(q,q),0.));
    float sea=texture(tN2,q*.09+vec2(.31,.12)).r*.65+texture(tN2,q*.21+.7).r*.35, cr=texture(tN2,q*.55+.2).b; float m=mix(.42,1.,smoothstep(.40,.60,sea))*(.82+.36*cr); c=vec3(1.,.985,.95)*(.26+.50*pow(z,.5))*pow(m,1.7)*smoothstep(1.02,.965,t/r); }
  c+=vec3(.52,.68,1.)*(exp(-t*22.)*.42+exp(-t*6.)*.11); c*=uMoon; if(uSun>0.){ float q=t/.019; c+=uSun*(vec3(1.,.76,.44)*34.*smoothstep(1.05,.9,q)*(.55+.45*sqrt(max(1.-q*q,0.)))+vec3(1.,.62,.27)*(1.5*exp(-t*20.)+.30*exp(-t*5.))); } return c; }
vec3 stars(vec3 d){ vec3 c=vec3(0.); for(int k=0;k<2;k++){ float s=k==0?150.:310.; vec3 p=d*s,i=floor(p); vec3 h=hash33(i+float(k)*71.); vec3 q=fract(p)-.5-(h-.5)*.6; float b=pow(h.x,k==0?26.:13.)*(k==0?7.:1.6); float tw=.75+.25*sin(uTime*(2.+h.y*5.)+h.z*40.); c+=mix(vec3(.6,.75,1.),vec3(1.,.85,.7),h.y*h.y)*b*tw*smoothstep(.15,.0,length(q)); }
  vec3 ax=normalize(vec3(.4,.55,.73)); float g=dot(d,ax); float band=exp(-g*g*14.); float n=fbm(d*5.+3.)*.6+fbm(d*13.)*.4; float dk=smoothstep(.42,.62,fbm(d*7.+9.)); c+=band*mix(vec3(.30,.42,.80),vec3(.62,.55,.72),n*n)*pow(n,2.2)*.55*mix(1.,.35,dk*exp(-g*g*60.)); return c*uStars*smoothstep(-.02,.2,d.y); }
float hiD(vec2 p){ vec2 w=vec2(texture(tN2,p*.61+.2).r,texture(tN2,p*.61+.61).r)-.5; p+=w*.24; float a=texture(tN2,p).r,b=texture(tN2,p*2.9+w*.3+.4).b,c=texture(tN2,p*7.7+.9).b,e=texture(tN2,p*19.+.3).g; return a*.62+b*.2+c*.12+e*.06; }
vec4 highCloud(vec3 ro,vec3 d){ if(d.y<.012) return vec4(0.); float t=(4600.-ro.y)/(d.y+.035); vec2 p=(ro.xz+d.xz*t)*.000052+uTime*.00016; float n=hiD(p); float lo=.60-.20*uHi-.1*uStorm; float dn=smoothstep(lo,lo+.17,n);
  vec2 l=normalize(uKeyDir.xz)*(.012+.02*uKeyDir.y); float n1=hiD(p+l*.6),n2=hiD(p+l*1.7); float od=max(0.,n1-lo)*7.+max(0.,n2-lo)*6.; float lit=exp(-od*1.15); float mu=max(dot(d,uKeyDir),0.); float edge=1.-smoothstep(lo+.02,lo+.24,n);
  vec3 c=mix(uSkyMid*.55,uSkyHor*.55,.35)+uKeyCol*(1.-.52*uSun*pow(mu,6.))*(lit*(.030+.09*pow(mu,3.)+.5*pow(mu,20.))+edge*(.012+.35*pow(mu,9.)))+uSkyGlow*pow(mu,4.)*.5;
  if(uEyeP.z>0.){ vec3 q=ro+d*t; vec3 v=uEyePos-q; float L=length(v); vec3 e=v/L; float bn=hiD(p+e.xz*.012); c+=uEyeCol*uEyeP.z*(.012+.05*exp(-max(0.,bn-lo)*9.))*exp(-L*.00016)*vec3(1.,.27,.10); }
  float a=dn*smoothstep(.012,.13,d.y)*(.8+.15*uStorm); return vec4(c*a,a); }
vec3 skyFull(vec3 ro,vec3 d){ vec3 c=skyBase(d); vec4 h=highCloud(ro,d); vec3 s=stars(d)+moonDisc(d); return c*(1.-h.a*.55)+s*(1.-h.a*.93)+h.rgb; }
`;
// ---------- 云海
const CLOUD = /* glsl */`
uniform sampler3D tN3; uniform sampler2D tN2, uWake, tPeak; uniform vec4 uWakeP, uPeakP; uniform vec2 uCloudSpd; uniform float uFrozen, uCover, uCloudLift, uStorm; uniform vec3 uCloudAmb, uCloudLow; uniform float uCloudKey, uSun;
const float YT=135., YB=-250.;
float topH(vec2 x,float lod){ vec2 q=x+uCloudSpd*uTime; float a=textureLod(tN2,q*.000171,lod).r-.5, b=textureLod(tN2,mat2(.8,.6,-.6,.8)*q*.00053+.37,lod).b, c=textureLod(tN2,mat2(.6,-.8,.8,.6)*q*.00121+.11,lod).b; 
  float h=a*190.+(b-.44)*230.+(c-.42)*90.-14.; h=mix(h,h*.55-6.,uFrozen); h+=(uCover-.5)*60.+uStorm*24.+uCloudLift;
  vec2 w=(x-uWakeP.xy)/uWakeP.z; if(max(abs(w.x),abs(w.y))<.5){ vec2 k=textureLod(uWake,w+.5,0.).rg; h+=-k.r*34.+k.g*15.; } 
  if(uPeakP.w>0.){ float r=textureLod(tPeak,(x-uPeakP.xy)*uPeakP.z+.5,0.).r; h+=r*uPeakP.w*(44.+18.*sin(uTime*.37+x.x*.02)); } // 瀑布脚下拱起的云
  return min(h,YT-8.); }
// s：到云顶的“深度”(米)，正在里面
float shape(vec3 p,float t,float H,bool fine){ vec3 q=p+vec3(uCloudSpd.x,1.6,uCloudSpd.y).xyz*uTime*vec3(1.,.6,1.); float s=H-p.y; float lod=log2(1.+t*.0011);
  vec4 n=textureLod(tN3,q*vec3(.0037,.0046,.0037),lod); s-=70.*(1.-n.g)-22.; if(!fine) return s;
  if(t<5200.){ vec4 m=textureLod(tN3,q*vec3(.0149,.0171,.0149)+n.a*.12,lod*.8); s-=(34.*(1.-m.b)-15.)*smoothstep(5200.,2600.,t); }
  if(t<900.){ vec4 m=textureLod(tN3,q*.053+.3,0.); s-=(13.*(1.-m.g)-6.)*smoothstep(900.,300.,t); }
  return s; }
float dens(float s,float t){ return smoothstep(0.,7.+t*.006,s); }
float hg(float c,float g){ float g2=g*g; return (1.-g2)/(12.566*pow(1.+g2-2.*g*c,1.5)); }
float scat(float od,float mu){ float r=0.,a=1.,b=1.,c=1.; for(int i=0;i<4;i++){ r+=a*exp(-od*b)*mix(hg(mu,-.22*c),hg(mu,.72*c),.62); a*=.62; b*=.32; c*=.55; } return r; }
float lightOD(vec3 p,vec3 L,float t){ float od=0.,d=0.,k=7.+t*.004; for(int i=0;i<5;i++){ float n=d+k; vec3 q=p+L*(d+k*.6); if(q.y>YT) break; float s=shape(q,i<2?t:1e4,topH(q.xz,i<2?0.:1.),i<2); od+=smoothstep(0.,22.,s)*k; d=n; k*=2.05; } return od; }
`;
export function createAir(E) {
  E.passLayer = (m, rt, z) => { const r = E.r; E.quad(m); r.setRenderTarget(rt, z); r.render(E.qScene, E.qCam); };
  const n2 = noise2D(E), n3 = noise3D(E), tN2 = f(n2), tN3 = f(n3);
  const zero = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); zero.needsUpdate = true; Cloud.uWake.value = zero; Cloud.tPeak.value = zero;
  const cam = { uCamW: f(new THREE.Matrix4()), uTan: f(new THREE.Vector2()), uNF: Tex.uNF };
  const march = fs(/* glsl */`
uniform sampler2D tDepth; uniform mat4 uCamW; uniform vec2 uTan; uniform vec4 uNF; uniform float uShaft; layout(location=0) out highp uvec4 oG;
` + CLOUD + /* glsl */`
// 光进了云会散开：山影的边糊开几十米，影子里也透一点亮
float cloudSh(vec3 p,float j){ float a=j*6.2832; vec3 X=normalize(vec3(-uKeyDir.z,0.,uKeyDir.x)),o=(X*cos(a)+cross(X,uKeyDir)*sin(a))*sqrt(fract(j*7.13+.31))*62.; return mix(.12,1.,.5*(keyShadow1(p+o)+keyShadow1(p-o))); }
void main(){ ivec2 px=ivec2(gl_FragCoord.xy)*2; ivec2 oj=ivec2(int(mod(uFrame,2.)),int(mod(floor(uFrame*.5),2.))); float dz=texelFetch(tDepth,min(px+oj,textureSize(tDepth,0)-1),0).r; 
  vec2 uv=(vec2(px+oj)+.5)/vec2(textureSize(tDepth,0)); vec3 r=(uCamW*vec4((uv*2.-1.)*uTan,-1.,0.)).xyz; float il=length(r); vec3 d=r/il; float z=dz>=1.?1e6:uNF.x*uNF.y/(uNF.y-dz*(uNF.y-uNF.x)); float tS=z*il;
  vec3 ro=uCam; float n=fract(ign(gl_FragCoord.xy)+uFrame*.61803399); float t=0.,tE=min(tS,15000.); bool hit=false; float T=1.; vec3 C=vec3(0.); float md=0.,mw=0.;
  float inC=ro.y>YT?0.:smoothstep(-10.,14.,shape(ro,0.,topH(ro.xz,0.),true)); // 人在云里：近处的云让薄，留出百来米能见度
  if(ro.y>YT){ if(d.y>=-1e-4) tE=-1.; else t=(YT-ro.y)/d.y; } else if(d.y>1e-4) tE=min(tE,(YT-ro.y)/d.y);
  float tB=d.y<0.?(YB-ro.y)/d.y:1e9; bool floorHit=tB<tE; tE=min(tE,tB);
  float mu=dot(d,uKeyDir), hz=sqrt(max(1.-d.y*d.y,0.)); float st=3.+t*.006; t+=st*n;
  for(int i=0;i<110;i++){ if(t>=tE||T<.012) break; vec3 p=ro+d*t; float H=topH(p.xz,log2(1.+t*.0006)); float g=p.y-H; 
    if(g>10.){ t+=max((g-8.)/(max(-d.y,0.)+.62*hz+.02),3.+t*.006); continue; }
    float s=shape(p,t,H,true); float dn=dens(s,t); st=clamp(2.6+t*.0085,2.6,70.)*(dn>0.?1.:clamp(-s*.16,1.,3.2)); st=min(st,tE-t+.5);
    if(dn>.003){ float sg=.085*dn*mix(1.,mix(.10,1.,smoothstep(24.,210.,t)),inC); float od=lightOD(p,uKeyDir,t)*.062; vec3 L=uKeyCol*uCloudKey*scat(od,mu)*3.1*cloudSh(p,fract(n+float(i)*.7548777));
      if(uEyeP.z>0.){ float ec=eyeCone(p); if(ec>.001){ vec3 v=normalize(uEyePos-p); float eo=lightOD(p,v,t)*.05; L+=uEyeCol*ec*scat(eo,dot(d,v))*.8*eyeShadow(p,vec3(0,1,0),.5,1); } }
      float k=exp(-max(s,0.)*.03), up=sat((p.y+45.)/110.); vec3 A=mix(uCloudLow,uCloudAmb,k*(.18+.82*up*up)); 
      vec3 S=(L+A)*sg; float a=exp(-sg*st); vec3 dC=T*(S-S*a)/sg; C+=dC; float w=T*(1.-a); md+=w*t; mw+=w; T*=a; }
    t+=st; }
  if(floorHit&&T>.01){ C+=T*uCloudLow*.8; md+=T*min(tB,15000.); mw+=T; T=0.; }
  if(T<.02) T=0.; float m=mw>0.?md/mw:min(tS,2e4);
  if(mw>0.){ vec3 P=ro+d*m; float e=1.-T; for(int i=0;i<8;i++){ if(uPt[i].w<=0.) continue; vec3 v=uPt[i].xyz-P; float R=uPt[i].w; C+=uPtC[i]*e*.16*R*R/(dot(v,v)*6.+R*R*.5)*sat(1.5-length(v)/R/1.6); } float fg=fogAmt(ro,P); C=mix(C,fogColor(d)*e,fg); }
  // 空气里的光柱
  if(uShaft>0.){ vec3 a=vec3(0.); float tm=min(tS,4200.),pt=0.; for(int i=0;i<22;i++){ float x=(float(i)+n)/22.; float tt=tm*x*x; float dt=tt-pt; pt=tt; vec3 p=ro+d*tt; float rho=(exp(-max(p.y,0.)*.0042)+.10)*(tt<m?1.:T); if(uEyeP.z>0.){ float ec=eyeCone(p); if(ec>.001){ vec3 v=normalize(uEyePos-p); a+=uEyeCol*ec*rho*dt*(min(hg(dot(d,v),.52),.30)*.8+.045)*eyeShadow(p,vec3(0,1,0),.5,1); } } a+=uKeyCol*rho*dt*hg(mu,.76)*.35*keyShadow1(p); } C+=a*uShaft*.00042*(1.+uSun); }
  C=min(max(C,0.),vec3(6e4)); oG=uvec4(packHalf2x16(C.rg),packHalf2x16(vec2(C.b,T)),floatBitsToUint(min(m/il,6e4)),floatBitsToUint(min(z,6e4))); }`, { tDepth: Tex.tDepth, tN2, tN3, ...cam, ...Sky, ...Cloud }, {}, 'light');
  const temporal = fs(/* glsl */`
uniform highp usampler2D tG; uniform sampler2D tH, tHD; uniform mat4 uCamW; uniform vec2 uTan; uniform float uCut; layout(location=0) out vec4 o; layout(location=1) out vec4 oD;
void un(ivec2 p,out vec4 c,out vec4 d){ uvec4 g=texelFetch(tG,p,0); c=vec4(unpackHalf2x16(g.x),unpackHalf2x16(g.y)); d=vec4(uintBitsToFloat(g.z),uintBitsToFloat(g.w),0.,1.); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 c,d,s,e; un(p,c,d); vec4 m1=vec4(0.),m2=vec4(0.); ivec2 sz=textureSize(tG,0)-1; float W=0.,dm=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(p+ivec2(x,y),ivec2(0),sz); un(q,s,e); float w=abs(e.y-d.y)<d.y*.12+4.?1.:.05; m1+=s*w; m2+=s*s*w; dm+=e.x*w; W+=w; }
  m1/=W; m2/=W; dm/=W; vec4 sd=sqrt(max(m2-m1*m1,0.)); vec3 P=uCam+(uCamW*vec4((vUv*2.-1.)*uTan,-1.,0.)).xyz*dm; vec4 q=uPVP*vec4(P,1.); vec2 h=q.xy/q.w*.5+.5;
  if(uCut>.5||any(lessThan(h,vec2(0.)))||any(greaterThan(h,vec2(1.)))||q.w<=0.){ o=m1; oD=vec4(dm,d.y,0.,1.); return; }
  vec4 H=texture(tH,h),HD=texture(tHD,h); H=clamp(H,m1-sd*1.6-.002,m1+sd*1.6+.002); float bad=step(d.y*.25+8.,abs(HD.y-d.y))*step(min(HD.y,d.y),m1.a>.01?4e4:1e3); float k=mix(.07,.5,bad); o=mix(H,c,k); oD=vec4(mix(HD.x,dm,max(k,.15)),d.y,0.,1.); }`, { tG: f(null), tH: f(null), tHD: f(null), uCut: f(1), ...cam }, {}, false);
  const compS = /* glsl */`
uniform sampler2D tColor, tNV, tDepth, tAO, tCloud, tCloudD; uniform vec4 uNF; uniform mat4 uCamW; uniform vec2 uTan; layout(location=0) out vec4 o;
` + SKY + /* glsl */`
void main(){ float dz=texture(tDepth,vUv).r; vec3 r=(uCamW*vec4((vUv*2.-1.)*uTan,-1.,0.)).xyz; float il=length(r); vec3 d=r/il; float z=1e6; if(dz<1.) z=uNF.x*uNF.y/(uNF.y-dz*(uNF.y-uNF.x));
  // 半分辨率的云按深度挑邻居，免得在近物边上漏光
  vec2 cs=vec2(textureSize(tCloud,0)); vec2 q=vUv*cs-.5; ivec2 b=ivec2(floor(q)); vec2 fr=fract(q); vec4 cl=vec4(0.); float cd=0.,W=0.; float zz=min(z,6e4); for(int i=0;i<4;i++){ ivec2 k=ivec2(i&1,i>>1); ivec2 x=clamp(b+k,ivec2(0),ivec2(cs)-1); vec4 e=texelFetch(tCloudD,x,0); float w=(k.x==1?fr.x:1.-fr.x)*(k.y==1?fr.y:1.-fr.y); w=(w+.02)*exp(-abs(e.y-zz)/(zz*.03+1.5)*1.2)+1e-6; cl+=texelFetch(tCloud,x,0)*w; cd+=e.x*w; W+=w; } cl/=W; cd/=W;
#ifdef VEL
  vec2 v=texture(tNV,vUv).xy; vec4 a,b2; if(dz>=1.){ a=uVP*vec4(d,0.); b2=uPVP*vec4(d,0.); v=(a.xy/a.w-b2.xy/b2.w)*.5; } if(cl.a<.5&&cd<z){ vec3 P=uCam+r*min(cd,2e4); a=uVP*vec4(P,1.); b2=uPVP*vec4(P,1.); v=(a.xy/a.w-b2.xy/b2.w)*.5; z=min(z,cd); } o=vec4(v,0.,z);
#else
  vec3 c; if(dz>=1.) c=skyFull(uCam,d); else { vec4 col=texture(tColor,vUv); float ao=texture(tAO,vUv).r; c=col.rgb*mix(1.,ao,col.a*.95+.05); c=mix(c,fogColor(d),fogAmt(uCam,uCam+r*z)); }
  o=vec4(c*cl.a+cl.rgb,1.);
#endif
}`, compU = { tColor: f(null), tNV: f(null), tDepth: Tex.tDepth, tAO: f(null), tCloud: Tex.tCloud, tCloudD: Tex.tCloudD, ...cam, tN2, ...Sky, uStorm: Cloud.uStorm };
  const comp = fs(compS, compU), compV = fs(compS, compU, { VEL: 1 });
  // 飞过云面压出来的沟：R 下陷，G 翻起的边
  const wk = [0, 1].map(() => RT(512, 512, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping })), wake = fs(/* glsl */`uniform sampler2D tC; uniform vec4 uOff, uA[4]; uniform float uSize; layout(location=0) out vec4 o;
void main(){ vec2 u=vUv+uOff.xy; vec4 c=all(greaterThan(u,vec2(0.)))&&all(lessThan(u,vec2(1.)))?texture(tC,u):vec4(0.); vec2 px=vec2(1./512.); vec4 b=(texture(tC,u+vec2(px.x,0))+texture(tC,u-vec2(px.x,0))+texture(tC,u+vec2(0,px.y))+texture(tC,u-vec2(0,px.y)))*.25; c=mix(c,b,.10)*(1.-uDt*vec4(.16,.22,0.,0.)); vec2 p=(vUv-.5)*uSize; for(int i=0;i<4;i++){ if(uA[i].w<=0.) continue; float r=length(p-uA[i].xy); c.r=max(c.r,uA[i].w*exp(-r*r/(uA[i].z*uA[i].z))); float e=(r-uA[i].z*1.7)/(uA[i].z*.8); c.g=max(c.g,uA[i].w*.8*exp(-e*e)*step(uA[i].z*.9,r)); } o=min(c,vec4(1.4)); }`, { tC: f(null), uOff: f(new THREE.Vector4()), uA: f([0, 1, 2, 3].map(() => new THREE.Vector4())), uSize: f(900) }, {}, false);
  const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1), noneD = new THREE.DataTexture(new Float32Array([6e4, 6e4, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); none.needsUpdate = noneD.needsUpdate = true; const air = { on: true, tN2: n2, tN3: n3, stamp: (x, z, r, k) => stamps.push({ x, z, r, k }) };
  let wi = 0; const wc = new THREE.Vector2(); const stamps = [];
  const setCam = (u, e) => { const ty = Math.tan(e.cam.fov * Math.PI / 360); u.uCamW.value.copy(e.cam.matrixWorld); u.uTan.value.set(ty * e.cam.aspect, ty); };
  E.pre.push(e => {
    if (!air.on) { Tex.tCloud.value = none; Tex.tCloudD.value = noneD; return; }
    const px = 900 / 512, nx = Math.round(e.focus.x / px) * px, nz = Math.round(e.focus.z / px) * px; const u = wake.uniforms; u.uOff.value.set((nx - wc.x) / 900, (nz - wc.y) / 900, 0, 0); wc.set(nx, nz); for (let i = 0; i < 4; i++) { const s = stamps[i]; if (s) u.uA.value[i].set(s.x - nx, s.z - nz, s.r, s.k); else u.uA.value[i].w = 0; } stamps.length = 0;
    u.tC.value = wk[wi].texture; e.pass(wake, wk[1 - wi]); wi = 1 - wi; Cloud.uWake.value = wk[wi].texture; Cloud.uWakeP.value.set(nx, nz, 900, 0);
    setCam(march.uniforms, e); e.pass(march, e.clNew); const [h0, h1] = e.cl, t = temporal.uniforms; setCam(t, e); t.tG.value = e.clNew.texture; t.tH.value = h0.textures[0]; t.tHD.value = h0.textures[1]; t.uCut.value = e.cut ? 1 : 0; e.pass(temporal, h1); e.cl = [h1, h0]; Tex.tCloud.value = h1.textures[0]; Tex.tCloudD.value = h1.textures[1];
  });
  E.compose = e => { const u = comp.uniforms; setCam(u, e); u.tColor.value = e.main.textures[0]; u.tNV.value = e.main.textures[1]; u.tAO.value = e.ao1.texture; e.pass(comp, e.compA); setCam(compV.uniforms, e); compV.uniforms.tNV.value = e.main.textures[1]; e.pass(compV, e.compB); };
  return air;
}
