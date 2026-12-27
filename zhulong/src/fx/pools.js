// 三个池子：雾团(半分辨率、排序、受光)、火星颗粒(全分辨率)、碎块(实体)。运动全是解析式，出生时间可以排在将来。
import { glow, mat } from '../gfx/engine.js'; import { LIGHT } from '../gfx/glsl.js'; import { THREE, LIB, OCH, f, R, rr } from './lib.js';
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

// ───── 雾团 ─────
export function createPuffs(S, N = 3072) {
  const d = new Float32Array(N * 20), tex = new THREE.DataTexture(d, 5, N, THREE.RGBAFormat, THREE.FloatType), g = quad(), ids = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); ids.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aI', ids);
  const m = glow({ blend: 'alpha', light: true, uniforms: { ...S, tP: f(tex) }, vert: LIGHT + LIB + /* glsl */`
uniform sampler2D tP; in float aI; out vec2 vQ; out vec4 vD; out vec3 vC, vK, vE, vL, vW; out vec4 vS; out float vZ; flat out vec3 vX, vY, vF;
void main(){ int i=int(aI); vec4 a=texelFetch(tP,ivec2(0,i),0),b=texelFetch(tP,ivec2(1,i),0),c=texelFetch(tP,ivec2(2,i),0),e=texelFetch(tP,ivec2(3,i),0),h=texelFetch(tP,ivec2(4,i),0);
  float nearT=step(h.w,0.); h.w=abs(h.w); float t=uT-a.w, x=t/b.w; vQ=position.xy*1.02; if(t<0.||x>1.){ gl_Position=vec4(9.,9.,9.,1.); return; }
  float s=mix(c.x,c.y,1.-pow(1.-x,2.4)); vec3 P=travel(a.xyz,b.xyz,t,c.z,c.w)+uWind*t*.6; P+=swirl(P/(s*2.6+1.),e.y*.6+uT*.25)*h.w*s*min(t*1.6,1.);
  float dust=step(e.w,0.); if(dust>.5){ float far=smoothstep(2.,14.,distance(P,uCam)); s*=mix(.36,1.,far); e.w*=-far*(.52+.48*far); }
  if(uClr.z>0.) s=mix(s,min(s,distance(P,uCam)*.26),uClr.z); /* 贴近镜头的烟团不许占满画面 */ vec3 F=normalize(uCam-P); vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vec3 u=normalize(cross(F,r)); r=cross(u,F);
  vec3 v=b.xyz*exp(-c.z*t); vec2 sv=vec2(dot(v,r),dot(v,u)); float sp=length(sv); if(sp>1e-3){ vec2 k=sv/sp; vec3 r2=r*k.x+u*k.y; u=u*k.x-r*k.y; r=r2; } float str=1.+min(sp/(s*7.+1.),.5)*step(.5,mod(e.x,10.));
  vec3 W=P+(r*vQ.x*str+u*vQ.y)*s; gl_Position=projectionMatrix*viewMatrix*vec4(W,1.); vZ=gl_Position.w; vX=r; vY=u; vF=F; vW=W;
  vD=vec4(x,e.y,s,t); vS=vec4(e.x,e.z,e.w*smoothstep(0.,mod(e.x,10.)<.5?.28:.06,x)*(1.-smoothstep(.62,1.,x))*smoothstep(s*.15,s*1.1,vZ)*mix(1.,smoothstep(8.,60.,vZ),nearT),dust); if(abs(vS.z)<.008){ gl_Position=vec4(9.,9.,9.,1.); return; } /* 贴脸已经看不见的不必填满屏幕 */ vC=h.xyz;
  vec3 Lp=P+uKeyDir*s*.7; vK=uKeyCol*keyShadow1(Lp); vE=vec3(0.); if(uEyeP.z>0.){ float k=eyeCone(P); if(k>0.) vE=uEyeCol*k*eyeShadow(P,F,.5,1); }
  vL=vec3(0.); for(int j=0;j<8;j++){ if(uPt[j].w<=0.) continue; vec3 q=uPt[j].xyz-P; float d2=dot(q,q),R=uPt[j].w; float w=sat(1.-d2*d2/(R*R*R*R)); vL+=uPtC[j]*w*w/(d2/(R*R)*24.+1.); }
}`, frag: LIB + OCH + /* glsl */`
in vec2 vQ; in vec4 vD; in vec3 vC, vK, vE, vL, vW; in vec4 vS; in float vZ; flat in vec3 vX, vY, vF;
void main(){ float r2=dot(vQ,vQ); if(r2>1.) discard; float oc=occH(vZ,vD.z*.55+.2)*vS.z; if(vS.w>.5){ float r=length((gl_FragCoord.xy-.5*uHR)/uHR.y); oc*=mix(.024,1.,smoothstep(.017,.09,r)); } if(uClr.z>0.) oc*=1.-nearK(vZ)*(.25+.72*hole(gl_FragCoord.xy/uHR)); if(oc<.004) discard;
  float z=sqrt(1.-r2), x=vD.x, kd=mod(vS.x,10.), ink=step(1.5,kd), gd=step(9.5,vS.x); float fr=kd<.5?.15:kd<1.5?.19:.24; vec3 base=vX*vQ.x+vY*vQ.y, off=vec3(vD.y*3.17,vD.y*1.31-vD.w*.05/(1.+vD.z*.05),vD.y*2.3); vec3 wp=texture(tN3,base*.13+off*.7+vD.w*.02).gba-.5;
  bool ey=dot(vE,vec3(1.))>dot(vK,vec3(1.)); vec3 Le=normalize(uEyePos-vW), Ld=ey?Le:uKeyDir, V=-vF; float er=mix(1.2,2.9,pow(x,1.6)); if(kd<.5) er=mix(1.5,2.8,x); vec4 mk=kd<.5?vec4(.45,.55,0.,0.):kd<1.5?vec4(.92,.08,0.,0.):vec4(.15,0.,.85,0.);
  float Tr=1.,sl=0.,se=0.,sT=0.; vec3 nn=vec3(0.); for(int i=0;i<3;i++){ vec3 u=base+vF*z*(.68-.62*float(i)); float sh=1.-dot(u,u); vec3 q=u*fr+off+wp*mix(.09,.26,ink); vec4 t=textureLod(tN3,q,0.); float n=dot(t,mk),fi=textureLod(tN3,q*3.3+wp*.2,0.).a; float nv=smoothstep(.12,.80,n*.76+fi*.24); float d=sat((sh*1.45-(1.-nv)*er)*(kd<.5?1.1:2.2)); if(d<=0.) continue;
    float nb=dot(textureLod(tN3,q+Ld*.05,0.),mk); float li=sat(.46+(n-nb)*2.3+.36*dot(u,Ld)); float a=1.-exp(-d*(.35+z)*(kd<.5?.9:1.9)); float w=Tr*a; sl+=w*li; sT+=w*(d*.75+.25)*(1.05-.5*sqrt(r2)); nn+=w*u; Tr*=1.-a; }
  float al=1.-Tr; if(al<.003) discard; float li=sl/al; nn/=al; float fk=pow(sat(dot(V,uKeyDir)),5.)*(Tr*.8+.2)*2.2, fe=pow(sat(dot(V,Le)),5.)*(Tr*.8+.2)*2.; float lk=ey?.55:li, le=ey?li:.55;
  vec3 c=vC*(vK*(lk*lk*.42+fk*.3)+vE*(le*le*.34+fe*.25)+vL*(.2+.6*li)+ambient(normalize(nn+vec3(0.,.35*li,0.)+1e-3))*(.45+.6*li));
  c+=ink*(vK*.30+ambient(-V)*.6)*(.004+.13*pow(sat(1.-al),2.))*li*li*1.6; // 墨薄处透一点冷光
  float T=vS.y*exp(-x*mix(6.5,3.2,gd))*sT/al*1.4; vec3 em=T>.02?bb(min(T,1.35)):vec3(0.); em=mix(em,T*vec3(3.4,1.65,.36)*(.5+T),gd);
  float fg=fogAmt(uCam,vW); c=mix(c,fogColor(-vF),fg); em*=1.-fg*.6; al*=oc; o=vec4((c*mix(1.,.12,gd)+em)*al,al*mix(1.,.12,gd)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; g.instanceCount = 0; const alive = [], dep = new Float32Array(N); let head = 0, dirty = false;
  return { mesh, get n() { return alive.length; }, // 样式 s：{ d 阻力, g 浮力加速度, T 温度, o 不透明, c 颜色, w 翻卷, k 0 雾 1 滚烟 2 墨丝 +10 金色自发光 }
    add(p, v, delay, life, s0, s1, s, t, o = 1, T = 1) { const i = head, j = i * 20; head = (head + 1) % N; d[j] = p.x; d[j + 1] = p.y; d[j + 2] = p.z; if (d[j + 7] === 0) alive.push(i); d[j + 3] = t + delay; d[j + 4] = v.x; d[j + 5] = v.y; d[j + 6] = v.z; d[j + 7] = life; d[j + 8] = s0; d[j + 9] = s1; d[j + 10] = s.d; d[j + 11] = s.g; d[j + 12] = s.k; d[j + 13] = R() * 64; d[j + 14] = s.T * T; d[j + 15] = s.o * o * (s.dust ? -1 : 1); d[j + 16] = s.c[0]; d[j + 17] = s.c[1]; d[j + 18] = s.c[2]; d[j + 19] = s.near ? -s.w : s.w; dirty = true; },
    update(t, cam) { let n = 0; const e = cam.matrixWorldInverse.elements; for (let q = 0; q < alive.length; q++) { const i = alive[q], j = i * 20, a = t - d[j + 3]; if (a > d[j + 7]) { d[j + 7] = 0; continue; } alive[n++] = i; const k = d[j + 10], b = a > 0 ? (1 - Math.exp(-k * a)) / k : 0; dep[i] = e[2] * (d[j] + d[j + 4] * b) + e[6] * (d[j + 1] + d[j + 5] * b) + e[10] * (d[j + 2] + d[j + 6] * b); } alive.length = n; alive.sort((a, b) => dep[a] - dep[b]);
      for (let q = 0; q < n; q++) ids.array[q] = alive[q]; if (n) { ids.clearUpdateRanges(); ids.addUpdateRange(0, n); ids.needsUpdate = true; } g.instanceCount = n; mesh.visible = n > 0; if (dirty) { tex.needsUpdate = true; dirty = false; } } };
}

// ───── 火星颗粒 ─────
// 种类：0 铁星 1 余烬 2 金血 3 剑屑 4 雪 5 冰晶 6 花瓣 7 回流金光 8 闪光 9 墨中微光 10 土粒 11 破金芒
export function createSparks(S, N = 20480) {
  const d = new Float32Array(N * 16), ib = new THREE.InstancedInterleavedBuffer(d, 16), g = quad(); ib.setUsage(THREE.DynamicDrawUsage); ['aA', 'aB', 'aC', 'aD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
  const uHero = f(new THREE.Vector3());
  const m = glow({ blend: 'alpha', uniforms: { ...S, uHero }, vert: LIB + SPV + /* glsl */`
in vec4 aA,aB,aC,aD; uniform vec3 uHero; 
vec3 at(float t){ vec3 p=travel(aA.xyz,aB.xyz,t,aC.z,aC.w)+uWind*t*(aD.x==0.||aD.x==2.?.1:.7); if(aD.w>0.) p+=swirl(p*.35/(1.+aC.x*2.),aD.y+uT*.7)*aD.w*min(t,2.);
  if(aD.x==7.){ float x=t/aB.w,e=x*x*(3.-2.*x); vec3 h=uHero-p; float a=(1.-e)*9.+aD.y; p=mix(p,uHero+vec3(cos(a),sin(a*.7)*.8,sin(a))*(1.-e)*min(length(h)*.22,3.),e*e); } return p; }
void main(){ float t=uT-aA.w,x=t/aB.w; if(t<0.||x>1.||aB.w<=0.){ gl_Position=vec4(9.,9.,9.,1.); return; } spark(at(t),at(max(t-uDt,0.)),aC.x,aC.y,aD.x,aD.y,aD.z,x,t); }`, frag: LIB + SPF });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; g.instanceCount = 0; let head = 0, top = 0, end = -1, from = 0, cnt = 0;
  return { mesh, m, uHero, add(p, v, delay, life, size, shut, drag, grav, kind, heat, curl, t) { const j = head * 16; d[j] = p.x; d[j + 1] = p.y; d[j + 2] = p.z; d[j + 3] = t + delay; d[j + 4] = v.x; d[j + 5] = v.y; d[j + 6] = v.z; d[j + 7] = life; d[j + 8] = size; d[j + 9] = shut; d[j + 10] = drag; d[j + 11] = grav; d[j + 12] = kind; d[j + 13] = R() * 40; d[j + 14] = heat; d[j + 15] = curl; if (!cnt) from = head; cnt++; head = (head + 1) % N; top = Math.max(top, head || N); end = Math.max(end, t + delay + life); },
    update(t) { if (cnt) { ib.clearUpdateRanges(); const a = Math.min(cnt, N - from); ib.addUpdateRange(from * 16, a * 16); if (cnt > a) ib.addUpdateRange(0, Math.min(cnt - a, N) * 16); ib.needsUpdate = true; cnt = 0; } const on = t <= end; mesh.visible = on; g.instanceCount = on ? top : 0; if (!on && top) { head = top = 0; } } };
}
// 颗粒的公共顶点/片元：按这一帧和上一帧的屏幕位置拉成胶囊，自带运动模糊；细于一像素就按面积减淡
export const SPV = /* glsl */`
out vec2 vQ; flat out vec4 vI; out float vZ; flat out vec3 vP; flat out float vLn; flat out vec3 vN;
void spark(vec3 P,vec3 P0,float size,float shut,float kind,float seed,float heat,float x,float t){
  vec4 a=uVP*vec4(P,1.), b=uPVP*vec4(P0,1.); vZ=a.w; vP=P; vI=vec4(kind,seed,heat,x); vN=vec3(0.,1.,0.); if(a.w<.35){ gl_Position=vec4(9.,9.,9.,1.); return; }
  float ppm=projectionMatrix[1][1]*uRes.y*.5/a.w, w=size*ppm; if(kind==8.) w*=1.+1.5*x; if(kind==11.) w=clamp(w*(.83+1.4*x),uRes.y*.033,uRes.y*.17);
  if(kind==6.||kind==5.||kind==3.){ // 会翻的薄片
    float an=seed*7.+t*(2.5+fract(seed)*5.), bn=seed*3.+t*(1.7+fract(seed*1.7)*4.); vec3 X=vec3(cos(an),sin(an)*sin(bn),sin(an)*cos(bn)), N=normalize(vec3(-sin(an)*cos(bn*.7),cos(bn),sin(bn)*cos(an))+1e-3); vec3 Y=normalize(cross(N,X)); X=cross(Y,N); vN=N;
    float s=max(size,1.1/ppm); vI.z*=min(1.,w*w/1.2+.05); vQ=position.xy; vec3 tr=(P0-P)*shut*.5; vec3 W=P+(X*vQ.x*(kind==3.?1.7:1.)+Y*vQ.y*(kind==3.?.42:.8))*s+tr*sign(vQ.x)*step(.5,-vQ.x); gl_Position=projectionMatrix*viewMatrix*vec4(W,1.); vLn=0.; return; }
  float k=min(1.,w/.75); vI.z*=k*k; w=max(w,.75)+.6;
  vec2 A=a.xy/a.w*uRes*.5, B=b.w>.3?b.xy/b.w*uRes*.5:A; vec2 d=(B-A)*shut; float L=length(d), Lm=uRes.y*mix(.22,.10,kind<2.||kind==7.?nearK(a.w):0.); if(L>Lm){ d*=Lm/L; L=Lm; } if(kind==8.||kind==11.){ L=0.; } vec2 u=L>.01?d/L:vec2(1.,0.), v=vec2(-u.y,u.x);
  if(kind!=0.&&kind!=2.) vI.z*=w/(w+L*.35); float s=position.x*.5+.5; vec2 q=A+u*mix(-w,L+w,s)+v*w*position.y; vQ=vec2(mix(-1.,L/w+1.,s),position.y); vLn=L/w; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); vec2 jit=gl_Position.xy/gl_Position.w-a.xy/a.w; gl_Position=vec4((q/(uRes*.5)+jit)*a.w,gl_Position.z,a.w); }
`;
export const SPF = /* glsl */`
in vec2 vQ; flat in vec4 vI; in float vZ; flat in vec3 vP; flat in float vLn; flat in vec3 vN; uniform vec3 uAmbUp,uAmbHor;
void main(){ float k=vI.x,x=vI.w,sd=vI.y; vec3 c=vec3(0.); float a=0.; float oc=occl(vZ,.6); if(uClr.z>0.&&(k<1.5||k==7.||k==8.)) oc*=1.-nearK(vZ*1.4)*(.45+.52*hole(gl_FragCoord.xy/uRes)); if(oc<.004) discard; vec3 am=uAmbUp*.6+uAmbHor*.6; vec3 V=normalize(uCam-vP);
  if(k==6.||k==5.||k==3.){ vec2 q=vQ; vec3 N=dot(vN,V)<0.?-vN:vN; vec3 H=normalize(uKeyDir+V); float gl=pow(abs(dot(N,H)),60.); float nl=dot(N,uKeyDir);
    if(k==6.){ float r=length(q*vec2(1.,1.25)); float ed=.92-.18*smoothstep(.35,.0,abs(q.y))*smoothstep(.3,1.,q.x); a=smoothstep(ed,ed-.16,r); vec3 al=mix(vec3(.92,.42,.5),vec3(.99,.8,.82),smoothstep(-.6,.7,q.x)); c=al*(uKeyCol*(max(nl,0.)*.3+max(-nl,0.)*.22)+am*1.1); c+=al*vec3(1.,.72,.42)*vI.z*.35; }
    else if(k==5.){ vec2 h=abs(q); float hx=max(h.x*.866+h.y*.5,h.y); a=smoothstep(1.,.75,hx)*.5; c=(am+uKeyCol*.12)*vec3(.8,.95,1.)*a+vec3(.75,.92,1.)*gl*7.*vI.z*a; a*=.6*vI.z; c*=vI.z; }
    else { a=smoothstep(1.,.8,abs(q.x)+abs(q.y)*.55*(1.+q.x)); c=vec3(.45,.8,1.)*(.9+gl*30.+3.*exp(-x*6.))*vI.z*a; a*=.35; }
    a*=smoothstep(0.,.05,x)*(1.-smoothstep(.75,1.,x)); if(k!=6.) c*=(1.-smoothstep(.7,1.,x)); else c*=a; }
  else { float t=clamp(vQ.x,0.,vLn); float tl=vLn>0.?sat(1.-t/vLn):1.; float r=length(vec2(vQ.x-t,vQ.y/(.25+.75*sqrt(tl)))); if(r>1.) discard; float s=1.-r*r; 
    if(k==0.){ float T=vI.z*(1.05*exp(-x*1.5)-.05)*(.62+.38*tl); c=bb(min(T,1.3))*1.5*s*tl*tl*(.6+.4*step(.25,fract(sd*3.+x*9.*fract(sd)))); }
    else if(k==1.){ float fl=.55+.45*sin(uT*(7.+fract(sd)*13.)+sd*9.); float T=(.72-x*.42)*fl; c=vec3(2.6*T,1.25*T*T,.34*T*T*T)*1.5*vI.z*s*s*smoothstep(0.,.08,x)*(1.-smoothstep(.7,1.,x)); }
    else if(k==2.){ float e=1.-x; c=mix(vec3(3.4,.95,.10),vec3(7.,4.3,1.35),e*e*s)*vI.z*s*(.35+.65*tl)*smoothstep(1.,.75,x); a=s*.4*tl; }
    else if(k==4.){ a=min(s*vI.z*smoothstep(0.,.06,x)*(1.-smoothstep(.8,1.,x))*.85,.92); c=(vec3(.88,.94,1.)*(am*1.9+uKeyCol*.30))*a; }
    else if(k==7.){ c=mix(vec3(2.2,.85,.18),vec3(5.,3.5,1.5),s*s)*vI.z*s*s*(.4+.6*tl)*smoothstep(0.,.15,x)*(1.-smoothstep(.93,1.,x)); }
    else if(k==8.){ float e=1.-x; float g=exp(-r*r*7.)-.0009; float an=atan(vQ.y,vQ.x); float ry=pow(.5+.5*sin(an*3.+sd)*sin(an*7.+sd*2.),6.)*exp(-r*3.2)*(1.-r); vec3 tint=vI.z>10.?vec3(1.,.72,.36):vec3(.62,.86,1.); c=tint*(g*.7+ry*1.1)*mod(vI.z,10.)*e*e*e*4.; }
    else if(k==11.){ float e=1.-x; vec2 p=rot(.41+.26*fract(sd))*vQ; float ray=exp(-abs(p.y)*88.-abs(p.x)*2.4)+exp(-abs(p.x)*107.-abs(p.y)*4.);
      p=rot(.78)*p; ray+=.48*(exp(-abs(p.x)*64.-abs(p.y)*5.)+exp(-abs(p.y)*65.-abs(p.x)*3.5)); c=(vec3(1.,.49,.032)*(ray*5.+exp(-r*9.)*1.2)+vec3(1.,.87,.39)*exp(-r*r*190.)*2.)*vI.z*e*e*s; }
    else if(k==9.){ float fl=.5+.5*sin(uT*9.*fract(sd)+sd*11.); c=mix(vec3(.12,.45,.9),vec3(.5,.25,1.),fract(sd*5.))*2.6*vI.z*s*s*fl*(1.-x)*smoothstep(0.,.2,x); }
    else { a=s*.9*(1.-smoothstep(.7,1.,x)); c=vec3(.16,.13,.11)*(am+uKeyCol*.2)*a; } }
  float fg=fogAmt(uCam,vP); c=c*(1.-fg*.75)+fogColor(-V)*fg*a; c*=oc; a*=oc; o=vec4(min(c,vec3(60.)),a); }
`;

// ───── 碎块 ─────  种类 0 石 1 黑铁(断口烧红) 2 剑身碎片 3 冰 4 石皮 5 烧透的山石
export function createDebris(S, N = 768) {
  const src = new THREE.IcosahedronGeometry(1, 3).toNonIndexed(), p = src.attributes.position, pl = []; for (let i = 0; i < 11; i++) { const z = R() * 2 - 1, a = R() * 6.28, s = Math.sqrt(1 - z * z); pl.push([Math.cos(a) * s, z, Math.sin(a) * s, rr(.42, .8)]); }
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let r = 1; for (const q of pl) { const k = x * q[0] + y * q[1] + z * q[2]; if (k > .01) r = Math.min(r, q[3] / k); } p.setXYZ(i, x * r, y * r, z * r); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', p); g.setAttribute('normal', src.attributes.normal); const d = new Float32Array(N * 16), ib = new THREE.InstancedInterleavedBuffer(d, 16); ['aA', 'aB', 'aC', 'aD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
  const m = mat({ two: true, uniforms: S, vert: LIB + /* glsl */`
in vec4 aA,aB,aC,aD; flat out vec4 vI; out vec3 vO; // aC 轴,转速  aD 大小,种类,种子,重力
vec3 place(float t){ float x=t/aB.w; float s=aD.x*smoothstep(1.,.86,x)*smoothstep(0.,.03,t+.02); vec3 k=aD.y==4.?vec3(1.35,.34,.95):aD.y==2.?vec3(1.9,.10,.42):aD.y==1.?vec3(1.25,.75,.6):vec3(1.,.8+.4*fract(aD.z*3.),.7+.5*fract(aD.z*7.)); vec3 p=position*k*s; float a=aC.w*(1.-exp(-t*.5))*2.+aD.z; vec3 u=aC.xyz; float c=cos(a),n=sin(a); p=p*c+cross(u,p)*n+u*dot(u,p)*(1.-c); return p+travel(aA.xyz,aB.xyz,t,aD.y==2.?.5:.16,aD.w); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ float t=uT-aA.w; vI=vec4(aD.y,aD.z,t/max(aB.w,1e-3),t); vO=position*aD.x; N=vec3(0.,1.,0.); if(t<0.||t>aB.w||aB.w<=0.){ P=Q=vec3(0.,-1e6,0.); return; } P=place(t); Q=place(max(t-uDt,0.)); }`,
    frag: LIB + /* glsl */`flat in vec4 vI; in vec3 vO;
void shade(inout Surf s){ vec3 g=cross(dFdx(s.P),dFdy(s.P)); s.N=normalize(g); if(dot(s.N,s.V)<0.) s.N=-s.N; float n=texture(tN3,vO*.21+vI.y).r, m=texture(tN3,vO*.9+vI.y).a; s.N=normalize(s.N+(texture(tN3,vO*.6+vI.y).gba-.5)*.5);
  if(vI.x==0.){ s.alb=mix(vec3(.10,.095,.09),vec3(.30,.26,.21),n)*(.6+.6*m); s.rough=.9; }
  else if(vI.x==1.){ s.alb=mix(vec3(.05,.05,.055),vec3(.16,.13,.11),n*m); s.metal=.75; s.rough=.42+.3*m; float h=exp(-vI.w*.9); float h2=exp(-vI.w*1.5),cr=smoothstep(.66,.86,texture(tN3,vO*.27+vI.y).b+h2*.10); s.emi=bb(h2*.85*cr+.05*h2)+vec3(3.,1.4,.3)*cr*exp(-vI.w*5.); }
  else if(vI.x==2.){ s.alb=vec3(.62,.72,.80); s.metal=1.; s.rough=.18; s.emi=vec3(.25,.7,1.)*(3.*exp(-vI.w*5.)+.10*(1.-vI.z)); }
  else if(vI.x==4.){ s.alb=mix(vec3(.13,.135,.14),vec3(.40,.40,.39),n)*(.6+.6*m); s.rough=.85; float w=texture(tN3,vO*.075+vI.y).b, cr=1.-smoothstep(.0,.045,abs(w-.52)); s.emi=vec3(5.,1.3,.18)*cr*exp(-vI.w*.7)+vec3(1.2,.34,.06)*exp(-vI.w*7.)+vec3(.030,.036,.046)*(.3+.9*n); } // 石皮：断口还烧着
  else if(vI.x==5.){ s.alb=mix(vec3(.03,.027,.025),vec3(.12,.10,.09),n*m); s.rough=.9; float w=texture(tN3,vO*.07+vI.y).r*.7+texture(tN3,vO*.21+vI.y).b*.45, cr=smoothstep(.42,.86,w); s.emi=bb((.22+.62*cr)*exp(-vI.w*.42))*(.12+1.1*cr); }
  else { s.alb=vec3(.55,.75,.86); s.rough=.12; s.tran=vec3(.3,.55,.7); s.emi=vec3(.02,.05,.07); } }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.layers.enable(2); g.instanceCount = 0; let head = 0, top = 0, end = -1, dirty = false; const ax = new THREE.Vector3();
  return { mesh, add(p, v, delay, life, size, kind, grav, spin, t) { const j = head * 16; const z = R() * 2 - 1, a = R() * 6.28, s = Math.sqrt(1 - z * z); ax.set(Math.cos(a) * s, z, Math.sin(a) * s); d.set([p.x, p.y, p.z, t + delay, v.x, v.y, v.z, life, ax.x, ax.y, ax.z, spin, size, kind, R() * 20, grav], j); head = (head + 1) % N; top = Math.max(top, head || N); end = Math.max(end, t + delay + life); dirty = true; },
    update(t) { if (dirty) { ib.needsUpdate = true; dirty = false; } const on = t <= end; mesh.visible = on; g.instanceCount = on ? top : 0; if (!on) head = top = 0; } };
}
