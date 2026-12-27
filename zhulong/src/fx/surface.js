// 贴在山面和云面上的东西：目光灼痕、钟声涟漪、冻结、天亮的光；以及折射（冲击波、热浪）
import { glow, fs, RT } from '../gfx/engine.js'; import { THREE, U, LIB, FSV, f, screen } from './lib.js';
const V4 = THREE.Vector4, V3 = THREE.Vector3;
export function createSurface(E, S, vol) {
  // 灼痕记在「从龙眼看出去的方向」上：谁被看过、多久以前，一张图就够；龙眼阴影负责挡住山后
  const o1 = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; let ha = RT(320, 320, o1), hb = RT(320, 320, o1), fa = RT(512, 512, o1), fb = RT(512, 512, o1);
  const mH = fs(/* glsl */`uniform sampler2D tA; uniform vec3 uGd; uniform vec4 uGp; uniform float uHk; layout(location=0) out vec4 o;
void main(){ vec4 a=texture(tA,vUv); vec3 d=octD(vUv*2.-1.); float c=dot(d,uGd); float k=smoothstep(mix(uGp.x,uGp.y,.22),mix(uGp.x,uGp.y,.95),c)*uGp.z*uHk; o=vec4(max(a.r*exp(-uDt/1.1),min(a.r+k*uDt*5.,k)),max(a.g*exp(-uDt/4.5),min(a.g+k*uDt*2.2,1.)*step(.001,k)),k,1.); }`, { tA: f(null), uHk: f(1), ...vol.G });
  const mF = fs(/* glsl */`uniform sampler2D tA; uniform vec3 uFz,uFd; uniform vec4 uFp; layout(location=0) out vec4 o;
void main(){ float a=texture(tA,vUv).r*exp(-uDt/9.); vec3 P=vec3((vUv.x-.5)*12000.,15.,(vUv.y-.5)*12000.); vec2 v=P.xz-uFz.xz,D=normalize(uFd.xz+1e-4); float s=dot(v,D),p=abs(v.x*D.y-v.y*D.x); float tn=sqrt(1.-uFp.z*uFp.z)/uFp.z; float k=smoothstep(1.3,.55,p/(s*tn+30.))*smoothstep(uFp.x-40.,uFp.x+80.,s)*smoothstep(uFp.y+20.,uFp.y-120.,s)*uFp.w; o=vec4(max(a,min(a+k*uDt*1.6,1.)*step(.01,k)),0.,0.,1.); }`, { tA: f(null), ...vol.F });
  const un = { ...S, ...vol.X, ...vol.G, tHeat: f(null), tFrost: f(null), tNV: f(null), uHp: f(new V3()), uOn: f(new V4()), uBell: f(new V4()), uBt: f(0), uFin: f(new V3()), uFi: f(new V4()) };
  const m = glow({ light: true, blend: 'alpha', uniforms: un, vert: FSV, frag: LIB + /* glsl */`
in vec2 vUv; uniform mat4 uCamW; uniform vec2 uTan; uniform sampler2D tHeat,tFrost,tNV,tN2; uniform vec3 uHp,uFin; uniform vec4 uOn,uBell,uFi,uGp,uSp; uniform vec3 uGd; uniform float uBt; // uOn: 灼 冻 钟 天亮
vec4 over(vec4 a,vec4 b){ return b+a*(1.-b.a); }
vec4 surf(vec3 P,vec3 N,float cl){ vec4 r=vec4(0.);
  if(uOn.y>0.){ float k=texture(tFrost,P.xz/12000.+.5).r*smoothstep(520.,60.,P.y); if(k>.01){ float dist=distance(P,uCam); vec2 q=P.xz*.004; float a=texture(tN2,q+P.y*.003).a,b=texture(tN2,q*3.7+.2+P.y*.01).a,c=texture(tN2,q*.7+.6).r; float th=k*1.5-(c*.55+(1.-a)*.75); float cv=smoothstep(0.,.28,th); float cr=smoothstep(.70,.86,a*.6+b*.45); // 冰纹
      vec3 n=normalize(N+(vec3(a,b,c)-.5)*.7*vec3(1.,.3,1.)); float nl=sat(dot(n,uKeyDir)); vec3 V=normalize(uCam-P),H=normalize(V+uKeyDir); float sp=pow(sat(dot(n,H)),40.); vec3 al=mix(vec3(.62,.80,.92),vec3(.95,.98,1.),cr);
      vec3 g=floor(P*mix(1.4,.12,sat(dist/900.))); float gl=step(.985,hash3(g))*pow(.5+.5*sin(uT*3.+hash3(g+7.)*60.),14.); vec3 col=al*(uKeyCol*(.05+nl*.27)+ambient(n)*.8)+uKeyCol*sp*.45+vec3(.8,.95,1.)*gl*2.4+vec3(.25,.6,.9)*exp(-th*th*90.)*.55; r=vec4(col*cv,cv)*(cl>.5?.82:.75*sat(N.y*.7+.6)); } }
  if(uOn.x>0.){ vec3 v=P-uHp; float l=length(v); vec4 h=texture(tHeat,octE(v/l)*.5+.5); if(h.r+h.g>.01&&l<uGp.w*1.12){ float vs=eyeShadow(P,N,ign(gl_FragCoord.xy+mod(uFrame,16.)*5.588),4); vs*=mix(sat(dot(N,-v/l)*2.+.35),1.,cl); if(vs>0.){ float sc=cl>.5?.35:1.; vec3 q=P*sc; 
      float n1=texture(tN3,q*.011).r,n2=texture(tN3,q*.047+n1*.3).r,rg=texture(tN3,q*.021+n2*.12).b,rf=texture(tN3,q*.083).b; float n=n1*.6+n2*.4; if(uSp.w>0.){ vec3 k=P-uSp.xyz; float s=dot(k,uGd); vs*=1.-uSp.w*smoothstep(60.,30.,length(k-uGd*s))*step(-20.,s)*step(s,240.); } float c=h.g*vs, hot=h.r*vs; float fr=c*1.25-n; float ed=exp(-fr*fr/(cl>.5?.030:.0022))*(cl>.5?.30+.7*smoothstep(.42,.7,rf*.6+rg*.5):1.); float ch=smoothstep(-.02,.22,fr)*(1.-h.b*.82);
      float crk=smoothstep(.55,.86,rg*.7+rf*.42)*smoothstep(0.,.2,fr); float cool=smoothstep(.05,.75,c); float pul=.7+.3*sin(uT*3.+n1*30.);
      vec3 em=bb(.62*ed*(.35+.65*cool)+.02)*(1.1+2.*ed)*step(.03,c)*(cl>.5?.42:1.)+bb(crk*cool*(.34+.42*hot)*pul)*1.25*(1.-.55*h.b);
      float rim=h.b*(1.-h.b)*4.*vs; em+=vec3(1.7,.30,.045)*rim*smoothstep(.3,.75,n2*.6+rg*.5)*1.5; em+=vec3(1.,.70,.34)*h.b*vs*(.10+.5*pow(n2,3.))*(1.-cl); if(cl>.5) em*=1.-.7*h.b;
      float al=ch*(cl>.5?.34:.68); r=over(r,vec4(em+vec3(.012,.008,.007)*al,al)); } } }
  if(uOn.z>0.){ vec2 v=P.xz-uBell.xz; float d=length(v); vec3 g=vec3(0.); float wob=(texture(tN2,P.xz*.0006).r-.5)*70.; for(int i=0;i<6;i++){ float t=uBt-float(i)*.85; if(t<=0.) continue; float R=640.*t/(1.+t*.022), x=d+wob*sat(R/900.)-R; float w=11.+R*.016; float cr=x>0.?exp(-x*x/(w*w*.35)):exp(x/(w*2.6)); float rip=.62+.38*cos(min(x,0.)/(w*.55)); float am=exp(-t*.34)*(1.-float(i)*.11)*smoothstep(0.,.25,t); g+=mix(vec3(1.,.36,.06),vec3(1.,.66,.24),cr)*cr*rip*am*(cl>.5?1.:.5); }
    float br=.35+1.1*smoothstep(.35,.7,texture(tN2,P.xz*.0021+uT*.004).g); float up=cl>.5?1.:exp(-max(P.y,0.)*.004); g*=br*up*uBell.w*7.5; float tr=0.; for(int i=0;i<4;i++){ float t=uBt-float(i)*.85; if(t<=0.) continue; float R=640.*t/(1.+t*.022),w=26.+R*.03,x=(d+wob*sat(R/900.)-R+w*1.1)/w; tr+=exp(-x*x)*exp(-t*.3)*.34; } r.rgb=r.rgb*(1.-tr*up)+g; r.a=1.-(1.-r.a)*(1.-min(tr,.5)*up); }
  if(uOn.w>0.){ float d=distance(P,uFin); float k=smoothstep(uFi.x,uFi.x*.72,d); float fr=exp(-pow((d-uFi.x*.94)/(40.+uFi.x*.07),2.)); float fl=sat(dot(N,normalize(uFin-P))*1.1); r.rgb+=(vec3(1.,.56,.24)*k*(.03+.30*exp(-d*.0022))*fl+vec3(1.,.62,.26)*fr*.8*(.25+.75*fl))*uFi.y*smoothstep(160.,1100.,distance(uCam,uFin))*smoothstep(60.,420.,distance(P,uCam)); /* 没有材质颜色，只许落在远处，近了就是一层奶 */ }
  return r; }
void main(){ float dz=texture(tDepth,vUv).r; vec3 r=(uCamW*vec4((vUv*2.-1.)*uTan,-1.,0.)).xyz; float il=length(r); vec3 d=r/il; float ct=texture(tCloud,vUv).a,cd=texture(tCloudD,vUv).r; vec4 c=vec4(0.);
  if(dz<1.&&ct>.03){ vec3 P=uCam+r*linZ(dz); vec4 s=surf(P,octD(texture(tNV,vUv).zw),0.); float fg=1.-fogAmt(uCam,P); c=s*fg*ct; }
  if(ct<.97&&cd<3e4){ vec3 P=uCam+r*cd; vec2 px=2./uRes; float a=texture(tCloudD,vUv+vec2(px.x,0.)).r,b=texture(tCloudD,vUv+vec2(0.,px.y)).r; vec3 rx=(uCamW*vec4(((vUv+vec2(px.x,0.))*2.-1.)*uTan,-1.,0.)).xyz,ry=(uCamW*vec4(((vUv+vec2(0.,px.y))*2.-1.)*uTan,-1.,0.)).xyz; vec3 N=normalize(cross(rx*a+uCam-P,ry*b+uCam-P)); if(dot(N,d)>0.) N=-N; N=normalize(mix(N,vec3(0.,1.,0.),.55));
    vec4 s=surf(P,N,1.); s*=(1.-fogAmt(uCam,P))*(1.-ct); c=c*(1.-s.a)+s; }
  if(uOn.w>0.){ vec3 co=uCam-uFin; float tm=min(min(dz<1.?linZ(dz)*il:1e5,ct<.5?cd*il:1e5),2.4e4); float b=dot(co,d),h=sqrt(max(dot(co,co)-b*b,1.))+18.; float I=(atan((tm+b)/h)-atan(b/h))/h; float R=uFi.x; float q=R*R-(h-18.)*(h-18.); float ins=q>0.?sqrt(q)/R:0.; c.rgb+=(vec3(1.,.54,.20)*min(I*40.,1.)*1.25+vec3(1.,.74,.44)*min(I*9.,3.5)+vec3(1.,.5,.22)*.16*ins*smoothstep(0.,1200.,tm))*uFi.y*uFi.z*mix(.06,.8,smoothstep(120.,1000.,length(co))); } // 镜头贴着眼睛时收着，别糊成一片白
  o=max(c,0.); }` });
  const mesh = screen(m, 1); mesh.visible = false;
  // 折射：抓一份画面，按冲击壳层和热浪偏移
  const MAX = 6, sh = Array.from({ length: MAX }, () => new V4()), sk = Array.from({ length: MAX }, () => new V4()); let grab = null; const uG = f(null), bA = [new V4(), new V4(), new V4()], bB = [new V4(), new V4(), new V4()];
  const mR = glow({ blend: 'alpha', uniforms: { ...S, ...vol.X, ...vol.G, tG: uG, uS: f(sh), uK: f(sk), uHt: f(new V4()), uHp: un.uHp, tHeat: un.tHeat, uLa: f(bA), uLb: f(bB) }, vert: FSV, frag: LIB + /* glsl */`
in vec2 vUv; uniform sampler2D tG,tHeat; uniform mat4 uCamW; uniform vec2 uTan; uniform vec4 uS[6],uK[6],uHt,uGp,uLa[3],uLb[3]; uniform vec3 uHp;
void main(){ vec3 r=(uCamW*vec4((vUv*2.-1.)*uTan,-1.,0.)).xyz; float il=length(r); vec3 d=r/il; float z=linZ(texture(tDepth,vUv).r)*il; float cz=mix(texture(tCloudD,vUv).r*il,1e6,step(.5,texture(tCloud,vUv).a)); vec2 of=vec2(0.); float li=0.; vec2 as=vec2(uRes.y/uRes.x,1.);
  for(int i=0;i<6;i++){ if(uK[i].x<=0.) continue; vec3 c=uS[i].xyz-uCam; float R=uS[i].w,w=uK[i].y; float t=dot(c,d); float D=length(c); if(t<=0.||D<R*.9) continue; vec3 q=d*t-c; float b=length(q); float x=(b-R)/w; if(abs(x)>3.) continue; float vis=smoothstep(-R*.6,R*.2,z-t)*smoothstep(-R*.8,R*.2,cz-t); vec4 p=uVP*vec4(uS[i].xyz,1.); vec2 u=(p.xy/p.w*.5+.5-vUv)/as; float l=length(u)+1e-4; float pf=exp(-x*x)*(x<0.?1.:1.6); of+=u/l*as*(-x)*pf*uK[i].x*vis; li+=(x>0.?-.5:.8)*abs(x)*pf*uK[i].z*vis; }
  if(uHt.x>0.){ vec3 P=uCam+d*min(z,cz); vec3 v=P-uHp; float h=texture(tHeat,octE(normalize(v))*.5+.5).r*uHt.x; h*=smoothstep(0.,60.,min(z,cz)); if(h>.01){ vec2 n=vec2(texture(tN3,P*.021-vec3(0.,uT*.35,0.)).g,texture(tN3,P*.021+vec3(.5,-uT*.35,.2)).g)-.5; of+=n*as*h*.010; } }
  if(uHt.y>0.){ vec2 n=vec2(texture(tN3,vec3(vUv*vec2(5.,3.)-vec2(0.,uT*.55),uT*.12)).g,texture(tN3,vec3(vUv*vec2(5.,3.)-vec2(.4,uT*.6),uT*.12+.5)).g)-.5; of+=n*as*uHt.y*.006*(1.-vUv.y*.6)*smoothstep(8.,120.,z); }
  // 雷光：把已经画好的山和云按离闪电的远近提亮，自带它们本来的纹理；天上的云按离雷根的夹角算
  float fl=0.,gd=0.; for(int i=0;i<3;i++){ float I=uLa[i].w,f0=fl; if(I<=.002) continue; vec3 a=uLa[i].xyz,b=uLb[i].xyz-a; float zz=min(z,cz); vec3 P=uCam+d*min(zz,2.5e4); if(zz>1.5e4){ float an=acos(clamp(dot(d,normalize(a-uCam)),-1.,1.)); fl+=I*(2.6*exp(-an*an*7.)+.8*exp(-an*1.5)); } else { vec3 q=P-a; float s=length(q-b*sat(dot(q,b)/dot(b,b))); fl+=I*1.5/(1.+s*s*2.2e-5); } gd+=(fl-f0)*uLb[i].w; }
  if(dot(of,of)<1e-9&&abs(li)<.002&&fl<.004) discard; vec2 u=clamp(vUv+of,.001,.999); vec3 c=vec3(texture(tG,vUv+of*.92).r,texture(tG,u).g,texture(tG,vUv+of*1.08).b); c=max(c*(1.+li),0.); if(fl>0.){ float l=lum(c); vec3 g=(c*.55+l*mix(vec3(.95,.80,1.5),vec3(1.4,1.,.5),gd/fl))*fl; c+=g/(1.+lum(g)*.5); } o=vec4(c,1.); }` });
  const refr = screen(mR, 20); refr.visible = false; refr.onBeforeRender = r => { r.copyFramebufferToTexture(grab); };
  const shocks = []; let heatT = 0, frostT = 0;
  return { mesh, refr, un, shocks, hk: mH.uniforms.uHk, bA, bB, shock(p, Rm, dur, k, t, li = .9) { shocks.push({ p: p.clone(), Rm, dur, k, t0: t, li }); if (shocks.length > MAX) shocks.shift(); }, haze: mR.uniforms.uHt.value,
    pre(e) {
      const G = vol.G, F = vol.F, on = un.uOn.value; heatT = G.uGp.value.z * mH.uniforms.uHk.value > .001 ? 14 : heatT - U.uDt.value; frostT = F.uFp.value.w > 0 ? 40 : frostT - U.uDt.value; on.x = heatT > 0 ? 1 : 0; on.y = frostT > 0 ? 1 : 0; un.tNV.value = e.main.textures[1];
      if (on.x) { if (G.uGp.value.z > .001) un.uHp.value.copy(G.uGz.value); mH.uniforms.tA.value = ha.texture; e.pass(mH, hb);[ha, hb] = [hb, ha]; un.tHeat.value = ha.texture; } if (on.y) { mF.uniforms.tA.value = fa.texture; e.pass(mF, fb);[fa, fb] = [fb, fa]; un.tFrost.value = fa.texture; }
      mesh.visible = on.x + on.y + on.z + on.w > 0; const t = S.uT.value; for (let i = shocks.length - 1; i >= 0; i--) if (t - shocks[i].t0 > shocks[i].dur) shocks.splice(i, 1);
      for (let i = 0; i < MAX; i++) { const s = shocks[i]; sk[i].x = 0; if (!s) continue; const x = (t - s.t0) / s.dur; if (x < 0) continue; const R = s.Rm * (1 - Math.pow(1 - x, 2.6)); sh[i].set(s.p.x, s.p.y, s.p.z, R); const k = s.k * Math.pow(1 - x, 1.5); sk[i].set(.045 * k, R * .07 + s.Rm * .02, k * s.li, 0); }
      const h = mR.uniforms.uHt.value; h.x = on.x; refr.visible = shocks.length > 0 || h.x > 0 || h.y > .01 || bA[0].w > .002; if (refr.visible && (!grab || grab.image.width !== e.W || grab.image.height !== e.H)) { grab?.dispose(); grab = new THREE.FramebufferTexture(e.W, e.H); grab.type = THREE.HalfFloatType; grab.minFilter = grab.magFilter = THREE.LinearFilter; uG.value = grab; }
    } };
}
