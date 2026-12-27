// 半分辨率体积层：目光光柱（逐步采龙眼阴影，山后真有影子）、寒潮；以及合成
import { glow } from '../gfx/engine.js'; import { THREE, LIB, FSV, f, screen, half } from './lib.js';
const V4 = THREE.Vector4, V3 = THREE.Vector3;
// 射线与圆锥(顶点 E 轴 D 余弦 c)相交区间
export const CONE = /* glsl */`
uniform mat4 uCamW; uniform vec2 uTan;
bool coneHit(vec3 ro,vec3 d,vec3 E,vec3 D,float cs,float len,out vec2 h){ vec3 co=ro-E; float dv=dot(d,D),cv=dot(co,D),c2=cs*cs; float a=dv*dv-c2,b=dv*cv-dot(d,co)*c2,c=cv*cv-dot(co,co)*c2; float q=b*b-a*c; h=vec2(0.,1e5);
  if(abs(a)<1e-6) a=1e-6; if(q<0.){ if(a<0.) return false; if(c<0.) return false; } else { q=sqrt(q); float t1=(-b-q)/a,t2=(-b+q)/a; if(a<0.){ float x=t1; t1=t2; t2=x; if(cv+(t1+t2)*.5*dv<0.) return false; h=vec2(t1,t2); } else { if(dv>0.) h.x=t2; else h=vec2(-1e5,t1); } }
  float B=dot(co,d),C=dot(co,co)-len*len,k=B*B-C; if(k<0.) return false; k=sqrt(k); h.x=max(max(h.x,-B-k),0.); h.y=min(h.y,-B+k); return h.y>h.x; }
`;
export function createVolume(E, S, puffs) {
  const X = { uCamW: f(new THREE.Matrix4()), uTan: f(new THREE.Vector2()), uHR: S.uHR };
  const G = { uGz: f(new V3()), uGd: f(new V3(0, 0, 1)), uGp: f(new V4(.98, .99, 0, 1200)), uGh: f(1), uSp: f(new V4()), uSx: f(new V3(1, 0, 0)), uCq: f(.98) }, F = { uFz: f(new V3()), uFd: f(new V3(0, 0, 1)), uFp: f(new V4(0, 0, .965, 0)), uFi: f(0), uBk: f(Array.from({ length: 5 }, () => new V4())) }; // 寒潮：尾距 头距 余弦 开；镜头在里面几成；挡风的石柱 x z 半径 顶
  const EV = `flat out float vEv; uniform sampler2D tDepth,tCloud,tCloudD; uniform vec4 uNF,uGp; uniform vec3 uGz,uGd;\nout vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); vec4 p=uVP*vec4(uGz,1.); vEv=0.; if(p.w>1.){ vec2 c=p.xy/p.w*.5+.5; float D=p.w; for(int i=0;i<9;i++){ vec2 u=c+vec2(float(i%3)-1.,float(i/3)-1.)*vec2(1.,uRes.x/uRes.y)*1.6/D; if(any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))){ vEv+=.11*step(max(abs(c.x-.5),abs(c.y-.5)),.62); continue; } float d=texture(tDepth,u).r; float z=uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); vEv+=.111*step(D-14.,z)*(texture(tCloudD,u).r<D?texture(tCloud,u).a:1.); } vEv*=mix(.18,1.,smoothstep(.1,.95,dot(normalize(uCam-uGz),uGd)))*uGp.z; } }`;
  const beam = glow({ light: true, uniforms: { ...S, ...X, ...G }, vert: EV, frag: LIB + CONE + /* glsl */`
in vec2 vUv; uniform vec3 uGz,uGd,uSx;
flat in float vEv;
 uniform vec4 uGp,uSp; uniform float uGh,uCq; uniform sampler2D tN2;
// 眼睛的芒：长短不一的细光刺，看不见眼睛就没有
vec3 flare(vec3 d){ if(vEv<=.002) return vec3(0.); vec4 p=uVP*vec4(uGz,1.); vec2 q=(vUv-(p.xy/p.w*.5+.5))*vec2(uRes.x/uRes.y,1.); float r=length(q)+1e-4,a=atan(q.y,q.x); float S=clamp(260./length(uGz-uCam),.25,1.6); r/=S; float t=uT*.05; float n=pow(textureLod(tN2,vec2(a*.15915+t*.03,.13+t*.1),0.).a,4.)*3.2*smoothstep(.25,.6,textureLod(tN2,vec2(a*.31831,.7-t*.1),0.).r)+pow(textureLod(tN2,vec2(a*.47746-t*.03,.57+t*.06),0.).a,3.)*.75; float ray=n*(exp(-r*3.6)*.9+exp(-r*13.)*2.2)*smoothstep(0.,.03,r); float core=exp(-r*r*900.)*9.+exp(-r*24.)*1.3+.035/(r*r*60.+.35)*.5; return (vec3(1.,.66,.28)*ray*1.05+vec3(1.,.86,.60)*core)*vEv*(.2+.8*uGh)*(1.-.62*uSp.w); }
void main(){ float dz=linZ(texture(tDepth,vUv).r); vec3 r=(uCamW*vec4((vUv*2.-1.)*uTan,-1.,0.)).xyz; float il=length(r); vec3 d=r/il; vec2 h; o=vec4(0.);
  if(!coneHit(uCam,d,uGz,uGd,uCq,uGp.w*1.15,h)){ o.rgb=flare(d); return; } h.y=min(h.y,dz*il); if(h.y<=h.x){ o.rgb=flare(d); return; } float cd=texture(tCloudD,vUv).r*il,ct=texture(tCloud,vUv).a;
  vec3 X=uSx,Y=cross(uGd,X); float tn=sqrt(1.-uGp.x*uGp.x)/uGp.x; const int n=36; float j=ign(gl_FragCoord.xy+mod(uFrame,16.)*vec2(5.588,3.17)); float span=h.y-h.x,dt=span/float(n); vec3 s=vec3(0.);
  float mu=dot(d,-uGd),ph=.80+.55*pow(sat(mu*.5+.5),6.);
  for(int i=0;i<n;i++){ float t=h.x+(float(i)+j)*dt; vec3 P=uCam+d*t,v=P-uGz; float sheet=0.,wd=1.,sg=0.,ss=0.,sx=1.,sy=0.,sw=1.;
    if(uSp.w>0.){ // 剑劈开光：剑尖之后的光往两侧让出一道楔形的影，让出来的边上挤成两片亮刃
      vec3 k=P-uSp.xyz; float s=dot(k,uGd),x=dot(k,X),y=dot(k,Y); float dl=uSp.w*(s>-7.?sqrt((s+7.)*9.)*.55+max(s,0.)*.24:0.)*(1.+.05*sin(s*.05-uT*9.)); if(dl>0.){ sg=abs(x)-dl; sw=1.6+max(s,0.)*.035; ss=s; sx=sign(x); sy=y; wd=smoothstep(-sw*.6,sw*.4,sg); sheet=1.; v-=X*sx*min(dl,abs(x)); } }
    float l=length(v),z=dot(v,uGd); float a=smoothstep(uGp.x,uGp.y,z/l); if(a<=0.||wd<=0.) continue;
    if(sheet>0.){ float s=ss,g=sg,w=sw,x=sx,y=sy; sheet=0.; if(g<w*5.){ float yy=y/(1.+max(s,0.)*.006); float fl=textureLod(tN3,vec3(yy*.05,s*.0011-uT*1.3,sign(x)*.3+g*.006),0.).b*.62+textureLod(tN3,vec3(yy*.17,s*.0023-uT*2.1,sign(x)*.7+g*.012),0.).b*.45; sheet=exp(-max(g,0.)/w)*wd*(60./(1.+max(s,0.)*.016)+3.)*(.10+3.4*fl*fl*fl+1.6*exp(-g*g/(w*w*.10))*fl)*exp(-y*y/(500.+s*s*.10))*uSp.w; } }
    vec2 q=vec2(dot(v,X),dot(v,Y))/(z*tn); float an=atan(q.y,q.x),rq=length(q);
    float st=textureLod(tN2,q*.21+vec2(uT*.006,.3),0.).r*.6+textureLod(tN2,q*.62-vec2(.1,uT*.011),0.).g*.4; st=smoothstep(.36,.66,st); st=.22+1.5*st*st; // 一道道明暗，沿着光走
    vec3 w=P-uWind*uT*9.; float du=textureLod(tN3,w*.0031+vec3(0.,uT*.006,0.),0.).r*.62+textureLod(tN3,w*.0117-vec3(0.,uT*.017,0.),0.).r*.38; du=.18+2.6*pow(sat(du*1.25-.16),2.2);
    float vis=uEyeP.z>0.?eyeShadow(P,vec3(0.,1.,0.),.5,1):1.; float fo=pow(90./(l+90.),.62)*(1.-smoothstep(uGp.w*.72,uGp.w*1.12,l)); float hz=1.+1.1*exp(-max(P.y,0.)*.012);
    float core=exp(-rq*rq*7.); float e=a*((st*.85+core*.55)*wd+sheet)*du*vis*fo*hz*(t>cd?ct:1.);
    if(uSp.w>0.){ float pre=uSp.w*smoothstep(3.,-26.,dot(P-uSp.xyz,uGd)); if(pre>0.){ float fl=textureLod(tN3,vec3(q*.55+.3,z*.0021-uT*1.5),0.).b*.6+textureLod(tN3,vec3(q*1.7,z*.0047-uT*2.6),0.).b*.45; float h=exp(-rq*rq*3.6)*(.30+2.1*fl*fl*fl*2.4)+exp(-rq*rq*26.)*1.5; s+=mix(vec3(1.,.30,.05),vec3(1.,.80,.46),sat(h*.42))*h*pre*7.*vis*pow(60./(l+60.),.35); } } // 剑尖顶着的那一段还是整束的激流，从侧面一眼看出谁在顶谁
    s+=mix(vec3(1.,.24,.04),vec3(1.,.64,.25),smoothstep(.0,.85,a)*.75+.25*core)*e; }
  s*=dt*.0125*ph*uGp.z*uGh*(1.-fogAmt(uCam,uCam+d*h.x)*.5); o.rgb=s/(1.+lum(s)*.20)+flare(d); }` });
  const jet = glow({ light: true, blend: 'alpha', uniforms: { ...S, ...X, ...F }, vert: FSV, frag: LIB + CONE + /* glsl */`
in vec2 vUv; uniform vec3 uFz,uFd; uniform vec4 uFp,uBk[5]; uniform float uFi; vec3 FX,FY;
// 石柱背后吹不到：从龙嘴往后拖一道空档，躲进去就是真的躲开了
float wake(vec3 P){ vec2 f=uFz.xz,d=P.xz-f; float L=dot(d,d),k=1.; for(int i=0;i<5;i++){ vec4 b=uBk[i]; if(b.z<=0.) break; vec2 c=b.xy-f; float t=dot(c,d)/L; if(t<=0.||t>=1.) continue; float m=length(c-d*t),h=mix(uFz.y,P.y,t); k*=1.-smoothstep(b.z*1.06,b.z*.84,m)*smoothstep(b.w+10.,b.w-14.,h); } return k; }
// 坐标跟着锥面一起放大：根上是一束紧的射流，越远卷得越大；整根绕轴拧着往前冲
float den(vec3 P,float lod,out float s,out float rho,out float fil){ vec3 v=P-uFz; s=dot(v,uFd); rho=9.; fil=0.; if(s<=0.) return 0.; vec3 pr=v-uFd*s; float R=s*.318+4.; vec2 p=vec2(dot(pr,FX),dot(pr,FY))/R; rho=length(p); if(rho>1.22) return 0.; float env=smoothstep(0.,120.,uFp.y-s)*smoothstep(0.,220.,s-uFp.x+20.); if(env<=0.) return 0.;
  p=rot(s*.0042-uT*1.5)*p; vec3 q=vec3(p*.36,s*.0019-uT*.60); vec4 a=textureLod(tN3,q,0.); float n=(a.r-.45)*.80; if(lod>0.){ vec4 b=textureLod(tN3,q*vec3(2.6,2.6,3.3)+a.g*.1,0.); n+=(b.r-.45)*.40+(b.a-.5)*.14; fil=smoothstep(.48,.92,b.b*.55+textureLod(tN3,vec3(p*1.5+.4,s*.0016-uT*.9),0.).b*.55); }
  env*=smoothstep(0.,1.,(uFp.y-s)/max(R*1.3,34.)-rho*rho*.8+n*1.3+.05); /* 冲在最前面的是一团翻卷的圆头，不是一刀切平 */
  float d=smoothstep(.0,.13,.96-rho+n*(.30+.70*rho)); return d*env*(.55+.45*smoothstep(.2,.9,rho)); }
void main(){ float dz=linZ(texture(tDepth,vUv).r); vec3 r=(uCamW*vec4((vUv*2.-1.)*uTan,-1.,0.)).xyz; float il=length(r); vec3 d=r/il; vec2 h; o=vec4(0.); FX=normalize(cross(vec3(0.,1.,0.),uFd)); FY=cross(uFd,FX);
  if(!coneHit(uCam,d,uFz-uFd*10.,uFd,uFp.z,uFp.y,h)) return; h.y=min(h.y,dz*il); if(h.y<=h.x) return; float cd=texture(tCloudD,vUv).r*il,ct=texture(tCloud,vUv).a; const int n=36; float j=ign(gl_FragCoord.xy+mod(uFrame,16.)*vec2(5.588,3.17)); float T=1.; vec3 c=vec3(0.); float mu=max(dot(d,uKeyDir),0.),ph=.20+.45*pow(mu,4.); float s,s2,ro,r2,fi,f2; vec3 am0=ambient(vec3(0.,1.,0.)),am1=ambient(vec3(0.,-1.,0.)); float len=h.y-h.x, gz=mix(1.,1.7,uFi), nr=clamp(distance(uCam,uFz)*.42,18.,170.);
  for(int i=0;i<n;i++){ float u0=pow(float(i)/float(n),gz),u1=pow(float(i+1)/float(n),gz),t=h.x+len*mix(u0,u1,j),dt=len*(u1-u0); vec3 P=uCam+d*t; float k=den(P,1.,s,ro,fi); if(k<=.003) continue; k*=wake(P); float R=s*.318+4.; float nf=mix(1.,smoothstep(nr*.07,nr,t),uFi); float sg=k*4.2/R*mix(1.,.20,uFi)*nf; float sh=den(P+uKeyDir*R*.30,0.,s2,r2,f2); float li=exp(-sh*2.6)*(.45+.55*exp(-k*.7)); float e=1.-exp(-sg*dt); if(t>cd) e*=ct;
    float core=exp(-ro*ro*5.); vec3 L=uKeyCol*(ph*li*1.9+.01)+mix(am1,am0,.2+.8*li)*vec3(.42,.80,1.15)*(.16+.7*li); vec3 em=vec3(.10,.60,1.)*(fi*.50*(1.-.5*uFi)+core*(3.2*exp(-s*.011)+.18))+vec3(.75,.95,1.)*core*4.5*exp(-s*.035);
    c+=T*e*(L*vec3(.84,.95,1.)+em); c+=T*vec3(.30,.72,1.)*fi*fi*k*nf*uFi*dt*(.0030+.012*exp(-s*.012))*(t>cd?ct:1.); T*=1.-e; if(T<.02) break; }
  float a=1.-T,fg=fogAmt(uCam,uCam+d*h.x)*.75; c=mix(c,fogColor(d)*a,fg); o=vec4(c,a)*uFp.w; }` });
  const rtB = half(), rtM = half(), sB = new THREE.Scene(), sM = new THREE.Scene(), oB = screen(beam), oJ = screen(jet, -1); sB.add(oB); sM.add(oJ, puffs.mesh);
  // 按深度挑邻点放大，挡在前面的东西不带白边
  const comp = glow({ blend: 'alpha', uniforms: { ...X, tM: f(rtM.texture), tB: f(rtB.texture), uOn: f(new THREE.Vector2()) }, vert: FSV, frag: /* glsl */`
in vec2 vUv; uniform sampler2D tM,tB; uniform vec2 uHR,uOn;
void main(){ float z=linZ(texture(tDepth,vUv).r); vec2 p=vUv*uHR-.5,b=floor(p),q=p-b; vec4 m=vec4(0.); vec3 g=vec3(0.); float W=0.,Wg=0.;
  for(int y=0;y<2;y++)for(int x=0;x<2;x++){ vec2 u=(b+vec2(x,y)+.5)/uHR; float zz=linZ(texture(tDepth,u).r); float w=(x==0?1.-q.x:q.x)*(y==0?1.-q.y:q.y)+.002; w/=1e-3+abs(zz-z)/z; if(uOn.x>0.) m+=texture(tM,u)*w; W+=w; }
  if(uOn.y>0.) for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 u=vUv+vec2(x,y)*1.35/uHR; float zz=linZ(texture(tDepth,u).r); float w=float((2-abs(x))*(2-abs(y)))/(.02+abs(zz-z)/z); g+=texture(tB,u).rgb*w; Wg+=w; }
  o=m/W; if(uOn.y>0.) o.rgb+=g/Wg; }` });
  const oC = screen(comp, 5); oC.visible = false;
  const extra = []; return { G, F, X, comp: oC, add(...m) { extra.push(...m); sM.add(...m); }, pre(e) {
    const r = e.r, on = puffs.n > 0 || F.uFp.value.w > 0 || extra.some(m => m.visible), gz = G.uGp.value.z > .001, c = e.cam; X.uCamW.value.copy(c.matrixWorld); const ty = Math.tan(c.fov * Math.PI / 360); X.uTan.value.set(ty * c.aspect, ty); oC.visible = on || gz; comp.uniforms.uOn.value.set(+on, +gz); if (!on && !gz) return;
    rtB.fit(e); rtM.fit(e); X.uHR.value.set(rtM.width, rtM.height); oJ.visible = F.uFp.value.w > 0; r.setClearColor(0, 0); if (on) { r.setRenderTarget(rtM); r.clear(true, false, false); r.render(sM, c); } if (gz) { r.setRenderTarget(rtB); r.clear(true, false, false); r.render(sB, c); }
  } };
}
