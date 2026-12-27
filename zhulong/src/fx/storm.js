// 天灾：落点预警的危险柱、火雨的焰头和爆炸、烧红的石面、翻身甩在身后的剑影。
import { glow } from '../gfx/engine.js'; import { LIGHT } from '../gfx/glsl.js'; import { THREE, LIB, f, R, ss } from './lib.js';
const V4 = THREE.Vector4, V3 = THREE.Vector3, arr = n => Array.from({ length: n }, () => new V4()), ALPHA = 'alpha';
const BAS = `void bas(vec3 n,out vec3 x,out vec3 y){ x=normalize(cross(abs(n.y)>.95?vec3(1.,0.,0.):vec3(0.,1.,0.),n)); y=cross(n,x); }\n`;
const inst = (g, n) => { const q = new THREE.InstancedBufferGeometry(); q.index = g.index; q.setAttribute('position', g.attributes.position); q.instanceCount = n; return q; };
const mk = (g, m, o) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = o; x.visible = false; return x; };
const plane = (nx = 1, ny = 1) => new THREE.PlaneGeometry(2, 2, nx, ny);
// 半分辨率体积公用：视线、场景深度、云
const RAY = /* glsl */`
uniform mat4 uCamW; uniform vec2 uTan,uHR; float il,sceneT,cloudT,cloudA;
vec3 ray(){ vec2 uv=gl_FragCoord.xy/uHR; vec3 r=(uCamW*vec4((uv*2.-1.)*uTan,-1.,0.)).xyz; il=length(r); sceneT=linZ(texture(tDepth,uv).r)*il; cloudT=texture(tCloudD,uv).r*il; cloudA=texture(tCloud,uv).a; return r/il; }
float jit(){ return ign(gl_FragCoord.xy+mod(uFrame,16.)*vec2(5.588,3.17)); }
`;

// ───── 预警 ─────
// 一根从天上贯下来的柱，粗细就是伤害半径，底端收在落点。
// 火：斜的，顺着陨石的来路；一柱浓烟挡住天光，火星沿柱壁往下砸。雷：竖直，没有烟，冷光丝在柱壁上乱闪，先导一节节探下来。
// 柱里的光丝都往落点收：人在里面时，逆着它们飞就是最近的出口。
export function createShafts(S, X, M = 12) {
  const a = arr(M), b = arr(M), c = arr(M), d = arr(M), L = [], K = 121, un = { ...S, ...X, uA: f(a), uB: f(b), uC: f(c), uD: f(d) };
  const HEAD = `uniform vec4 uA[${M}],uB[${M}],uC[${M}],uD[${M}];\n`; // A 落点,半径  B 轴,长  C 进度,雷?,种子,急  D 明灭,剩余秒,淡入淡出
  const vol = mk(inst(new THREE.BoxGeometry(2, 2, 2), 0), glow({ blend: ALPHA, light: true, side: THREE.BackSide, uniforms: un, vert: LIB + BAS + HEAD + /* glsl */`
flat out vec4 vA,vB,vC,vD; void main(){ int i=gl_InstanceID; vA=uA[i]; vB=uB[i]; vC=uC[i]; vD=uD[i]; vec3 x,y; bas(vB.xyz,x,y); float r=vA.w; vec3 P=vA.xyz+(x*position.x+y*position.y)*r*1.02+vB.xyz*mix(-r*1.02,vB.w,position.z*.5+.5); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`, frag: LIB + BAS + RAY + /* glsl */`
flat in vec4 vA,vB,vC,vD;
void main(){ vec3 rd=ray(), ax=vB.xyz, ro=uCam-vA.xyz; float r=vA.w, da=dot(rd,ax), oa=dot(ro,ax); vec3 dp=rd-ax*da, op=ro-ax*oa; float A=max(dot(dp,dp),1e-6), B=dot(dp,op), q=B*B-A*(dot(op,op)-r*r); if(q<=0.) discard; q=sqrt(q);
  float t0=(-B-q)/A, t1=(-B+q)/A, ia=1./(abs(da)<1e-5?1e-5:da), s0=(-r-oa)*ia, s1=(vB.w-oa)*ia; t0=max(max(t0,min(s0,s1)),0.); t1=min(min(t1,max(s0,s1)),sceneT); if(t1<=t0) discard;
  bool bolt=vC.y>.5; float hot=vC.w, pul=vD.x, dt=(t1-t0)/12., j=jit(), T=1.; vec3 col=vec3(0.), x,y; bas(ax,x,y); vec3 am=ambient(vec3(0.,1.,0.));
  for(int i=0;i<12;i++){ float t=t0+(float(i)+j)*dt; vec3 v=ro+rd*t; float s=dot(v,ax); vec3 pr=v-ax*s; float rho=length(s<0.?v:pr)/r; if(rho>1.) continue; vec2 p=vec2(dot(pr,x),dot(pr,y))/r;
    float up=max(s,0.), fade=exp(-up/(bolt?150.:190.))*smoothstep(vB.w,vB.w*.6,s), wall=smoothstep(.50,.90,rho)*smoothstep(1.,.965,rho)*smoothstep(-r*.95,r*.35,s), nf=smoothstep(3.,22.,t), k=t>cloudT?cloudA:1., low=exp(-dot(v,v)/(r*r*.045))*smoothstep(6.,45.,t); float sg; vec3 e;
    if(bolt){ vec4 n=textureLod(tN3,vec3(p*.33+vC.z,s*.010+floor(uT*13.)*.371),0.); vec4 m=textureLod(tN3,vec3(p*.62-vC.z,s*.0022+uT*.06),0.); float cu=smoothstep(.42,.80,m.r*.75+m.b*.35)*wall, fl=smoothstep(.72,.93,n.b)*(.10+wall*1.2); sg=.002+.030*cu; e=vec3(.13,.17,.85)*cu*(.07+.12*hot)*(.7+.3*pul)+vec3(.42,.56,1.)*fl*(.08+.34*hot)+vec3(.45,.6,1.)*low*.4*hot*hot; }
    else { float dn=uT*(.55+.25*hot); vec4 n=textureLod(tN3,vec3(p*.42+vC.z,s*.0034+dn),0.), m=textureLod(tN3,vec3(p*1.15-vC.z,s*.0085+dn*2.1),0.); float st=smoothstep(.52,.86,n.b*.62+m.b*.46); sg=.008+(.15*wall+.035)*smoothstep(.22,.80,n.r*.62+m.b*.50); 
      st*=st; e=bb(.26+.30*hot+.14*st)*st*(.03+.34*wall)*(.30+.80*hot)+vec3(1.,.15,.015)*wall*(.006+.02*hot)+bb(.42+.5*hot)*low*(.05+.5*hot*hot)*(.4+.6*pul); }
    float hk=mix(.42,1.15,vD.w); sg*=fade*nf*k*hk; e*=fade*mix(.35,1.,nf)*k*hk; float w=exp(-sg*dt); col+=T*(e*dt*.16+(1.-w)*(bolt?vec3(.05,.06,.16):am*.05+vec3(.020,.007,.003))); T*=w; }
  float fg=1.-fogAmt(uCam,uCam+rd*t0)*.6; if(uClr.z>0.) fg*=1.-nearK(max(t0,length(ro)*.5))*(.38+.42*hole(gl_FragCoord.xy/uHR)); o=vec4(col,1.-T)*vD.z*fg; }` }), -.5);
  const fine = mk(inst(plane(), 0), glow({ blend: ALPHA, uniforms: un, vert: LIB + BAS + HEAD + /* glsl */`
out vec2 vQ; flat out vec4 vI,vJ;
void main(){ int i=gl_InstanceID/${K}, j=gl_InstanceID%${K}; vec4 A=uA[i],B=uB[i],C=uC[i],D=uD[i]; float r=A.w,hot=C.w,wd,ln,br; bool bolt=C.y>.5; vec3 h=hash33(vec3(float(j),13.,C.z)), x,y,p0,p1; bas(B.xyz,x,y); vI=vec4(0.); vJ=vec4(0.);
  if(j==0){ if(bolt){ float tip=B.w*(1.-pow(min(C.x*1.06,1.),1.7)); p0=A.xyz+B.xyz*tip; p1=A.xyz+B.xyz*B.w; wd=r*.34; br=.5+.8*hot; vJ=vec4(tip,B.w,wd,C.z); } else { p0=A.xyz; p1=A.xyz+B.xyz*B.w; wd=r*(.045+.03*hot); br=.12+1.1*hot*hot; vJ=vec4(0.,B.w,wd,C.z); } vI=vec4(bolt?2.:0.,hot,br,D.x); }
  else if(bolt&&j>70){ float fr=fract(h.x+uT*(.8+.6*h.y)*(1.+.7*hot)), an=h.y*6.2832, q=1.-fr*fr; vec3 rd=(x*cos(an)+y*sin(an))*(.35+.6*h.z); vec3 dr=rd-B.xyz*(.35+1.3*h.x); p0=A.xyz+dr*r*q; ln=.03+.13*fr; p1=p0+dr*r*ln; wd=.03+.05*h.z; br=(.4+1.2*hot)*smoothstep(0.,.3,fr); vI=vec4(4.,hot,br,h.x); }
  else if(bolt){ float tk=floor(uT*15.+h.z*9.); vec3 g=hash33(vec3(float(j)*1.7,tk,C.z)); float an=g.x*6.2832, H=r*(g.y*g.y*7.-.55), rr=r*.97; if(H<0.) rr=sqrt(max(r*r-H*H,0.)); vec3 c=A.xyz+(x*cos(an)+y*sin(an))*rr+B.xyz*H; ln=r*(.35+1.5*g.z*g.z); vec3 dr=normalize(B.xyz+(x*sin(an)-y*cos(an))*(g.x*7.-3.5-floor(g.x*7.-3.5)-.5)*1.1); p0=c; p1=c+dr*ln; wd=ln*.12; br=step(.66-.36*hot,h.y)*(.35+1.1*hot)*exp(-max(H,0.)/(r*3.)); vI=vec4(3.,hot,br,g.x*31.); vJ=vec4(0.,ln,wd,g.z*17.); }
  else if(j<76){ float sp=r*(6.+4.*h.z)*(1.+.7*hot), Lw=r*7.8, H=Lw*(1.-fract(h.y+uT*sp/Lw))-r*.8, an=h.x*6.2832, rr=r*mix(.80,.99,h.z); if(H<0.) rr=min(rr,sqrt(max(r*r-H*H,0.))); vec3 c=A.xyz+(x*cos(an)+y*sin(an))*rr+B.xyz*H; ln=sp*(.035+.035*h.y); p0=c; p1=c+B.xyz*ln; wd=.10+.16*h.y*h.y; br=(.45+1.3*hot)*exp(-max(H,0.)/(r*4.)); vI=vec4(1.,hot,br,h.x); }
  else { float fr=fract(h.x+uT*(.75+.5*h.y)*(1.+.6*hot)), an=h.y*6.2832, cz=h.z*2.-1., sz=sqrt(1.-cz*cz); vec3 dr=(x*cos(an)+y*sin(an))*sz+B.xyz*cz; float q=1.-fr*fr; p0=A.xyz+dr*r*max(q*.98,.05); ln=r*(.05+.30*fr); p1=p0+dr*ln; wd=.07+.11*h.x; br=(.35+1.7*hot)*smoothstep(0.,.25,fr); vI=vec4(1.,hot,br,h.x); }
  vI.z*=D.z*mix(.35,1.15,D.w); if(vI.z<.004){ gl_Position=vec4(9.,9.,9.,1.); return; }
  vec3 mid=(p0+p1)*.5, V=uCam-mid; float z=length(V); vec3 dir=normalize(p1-p0), sd=normalize(cross(dir,V)+1e-5); float ppm=projectionMatrix[1][1]*uRes.y*.5/max(z,1.), mw=(j==0&&bolt||vI.x>2.5?3.:.9)/ppm; vI.z*=min(1.,wd/mw+.25); wd=max(wd,mw); vI.z*=smoothstep(2.,9.,z)*(vI.x>2.5?smoothstep(5.,20.,z):1.); if(j==0) vI.z*=mix(.3,1.,smoothstep(12.,70.,z)); if(vJ.z>0.) vJ.z=wd;
  vQ=position.xy; vec3 P=mix(p0,p1,position.y*.5+.5)+sd*wd*position.x; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`, frag: LIB + /* glsl */`
in vec2 vQ; flat in vec4 vI,vJ; // vI 种类 急 亮 明灭；vJ 起点 终点 半宽 种子（米）
float tri(float s,float sd){ float i=floor(s),f=s-i; return mix(hash1(i+sd),hash1(i+1.+sd),f)-.5; }
void main(){ float oc=occl(1./gl_FragCoord.w,1.5); if(oc<.004) discard; float hot=vI.y, x=vQ.x, u=vQ.y*.5+.5; vec3 c; float al=0.;
  if(vI.x<.5){ float s=u*vJ.y; float n=texture(tN3,vec3(.3+x*.05,s*.004+uT*.9,vJ.w)).b, w=x+(texture(tN3,vec3(s*.006+uT*.7,.2,vJ.w)).g-.5)*.8; float g=exp(-w*w*7.); c=bb(.45+.65*hot*g+.2*n)*g*(.3+n)*exp(-s/120.); }
  else if(vI.x<1.5){ float tl=1.-u; float g=max(1.-x*x,0.)*smoothstep(0.,.08,u); c=bb(.42+.5*hot*tl+.25*vI.w)*g*tl*tl*1.25; }
  else if(vI.x>3.5){ float tl=1.-u; float g=max(1.-x*x,0.)*smoothstep(0.,.08,u)*tl*tl; c=mix(vec3(.18,.26,1.),vec3(.7,.86,1.),g*hot)*g*2.2; }
  else { float s=mix(vJ.x,vJ.y,u), k=floor(uT*(vI.x>2.5?15.:11.))*3.7+vJ.w, fz=vI.x>2.5?9./max(vJ.y,1.):.16; float m=x*vJ.z-(tri(s*fz,k)*1.15+tri(s*fz*2.7,k+9.)*.5+tri(s*fz*7.,k+5.)*.2)*vJ.z*.95*(vI.x>2.5?1.:smoothstep(vJ.x-1.,vJ.x+30.,s)*.8+.2); float px=max(fwidth(x*vJ.z),1e-4), w=max(vI.x>2.5?.06:.13,px*.75); float g=exp(-m*m/(w*w)), hl=exp(-abs(m)/(w*5.))*.22*max(1.-x*x,0.); float en=vI.x>2.5?smoothstep(0.,.2,u)*smoothstep(1.,.7,u):smoothstep(1.,.35,u)*(1.+3.*exp(-(s-vJ.x)/7.));
    c=(vec3(.72,.86,1.)*g*3.4+vec3(.22,.32,1.)*hl*2.4)*en; }
  if(uClr.z>0.){ float vz=1./gl_FragCoord.w; oc*=(1.-nearK(vz)*(.35+.55*hole(gl_FragCoord.xy/uRes)))*mix(1.,smoothstep(5.,60.,vz),uClr.z); } o=vec4(c*vI.z*oc,al); }` }), 6);
  return { vol, mesh: fine, L, add(p, r, sec, kind, t) { if (L.length === M) L.shift(); const o = { p: p.clone(), ax: new V3(0, 1, 0), r, sec, bolt: kind === 'bolt', t, seed: R() * 31, hit: 0 }; L.push(o); return o; }, last(p) { for (let i = L.length - 1; i >= 0; i--) if (!L[i].bolt && L[i].p.distanceToSquared(p) < 1) return L[i]; },
    update(t) { for (let i = L.length - 1; i >= 0; i--) if (t - L[i].t >= L[i].sec + .1) L.splice(i, 1); let n = 0; for (const o of L) { const age = t - o.t, x = Math.min(1, age / o.sec), rem = Math.max(0, o.sec - age), hot = 1 - ss(.05, 1.35, rem); a[n].set(o.p.x, o.p.y, o.p.z, o.r); b[n].set(o.ax.x, o.ax.y, o.ax.z, o.r * (o.bolt ? 15 : 12)); c[n].set(x, +o.bolt, o.seed, hot); d[n].set(.5 + .5 * Math.sin(-9 * Math.log(rem + .12)), rem, Math.min(1, age / .16) * (1 - ss(o.sec, o.sec + .1, age)), o.hit); n++; } vol.visible = fine.visible = n > 0; vol.geometry.instanceCount = n; fine.geometry.instanceCount = n * K; } };
}

// ───── 落点圈 ─────  画在镜头平面上的一圈毛笔，圈多大就是伤多宽；外面那圈往里收，合上的一刻就落下来。
// 照现在这样飞会挨的：黑墨托底、白热的粗圈，四道笔锋往里扎；不会挨的只有一圈细线。一拐开，圈当场就松。火是圆的，敌雷是菱形、冷紫、边上打颤。
export function createOmens(S, L, M = 12) {
  const a = arr(M), b = arr(M), c = arr(M), q = new V3(), h = new V3(), MAX = .30;
  const mesh = mk(inst(plane(), 0), glow({ blend: ALPHA, uniforms: { ...S, uA: f(a), uB: f(b), uC: f(c) }, vert: LIB + /* glsl */`
uniform vec4 uA[${M}],uB[${M}],uC[${M}]; out vec2 vP; flat out vec4 vB,vC; // A 圆心(以画面高为 1),圈半径,收拢圈半径  B 中几成,剩秒,明灭,雷?  C 急,种子
void main(){ vec4 A=uA[gl_InstanceID]; vB=uB[gl_InstanceID]; vC=uC[gl_InstanceID]; float e=(max(A.w,A.z)+.035+.05*A.z)*(vB.w>.5?1.45:1.12); vP=position.xy*e; vC.zw=A.zw; gl_Position=vec4((A.xy+vP)*2.*vec2(uRes.y/uRes.x,1.),0.,1.); }`, frag: LIB + /* glsl */`
in vec2 vP; flat in vec4 vB,vC;
float stk(vec2 p,float s0,float len,float w){ float s=(p.x-s0)/len; if(s<0.||s>1.) return 0.; return smoothstep(1.,.35,abs(p.y)/(w*(.12+s*(1.35-s)*1.3)))*smoothstep(1.,.75,s); } // 一道笔锋：尖朝里
void main(){ float R=vC.z,R2=vC.w,hit=vB.x,rem=vB.y,hot=vC.x,sd=vC.y,px=1./uRes.y; bool bolt=vB.w>.5; float r=length(vP); vec2 d=vP/max(r,1e-5); float tk=bolt?floor(uT*14.):0.;
  float n=texture(tN3,vec3(d*.42+sd,uT*.10+tk*.37)).g-.5, fb=texture(tN3,vec3(d*2.3+sd,uT*.6+tk*.21)).b, m=bolt?abs(vP.x)*1.02+abs(vP.y)*.80:r; if(bolt) m+=(texture(tN3,vec3(d*3.1,tk*.173+sd)).g-.5)*.030*(.5+R*4.);
  // 墨：从圈线往外的一笔，粗细随手势变，笔毛顺着圈走，收笔处见飞白。火：圈线上一道烧着的边
  float th=.5+.5*dot(d,vec2(cos(sd*2.),sin(sd*2.))), wb=mix(.0024,(.013+.070*R)*(.42+1.1*th),hit), x=(m-R*(1.+n*.035))/wb, hair=texture(tN3,vec3(d*.34+sd,x*.42+.1)).b*.65+texture(tN3,vec3(d*.9-sd,x*1.3)).a*.4; float body=smoothstep(-.22,.10,x)*smoothstep(1.05,.62,x+(hair-.5)*mix(.5,1.5,1.-th)); body*=mix(1.,smoothstep(.10,.34,hair+th*.20),.85);
  float le=mix(max(.0010,px*.8),.0015+.0045*R,hit), e=(m-R*(1.+n*.035))/le, rg=exp(-e*e)*(.45+.9*fb), gl=exp(-abs(e)*.24), cr=smoothstep(.50,.74,hair)*body*smoothstep(.8,.0,x); // cr：墨里没烧透的缝
  float w2=mix(max(.0009,px*.7),(.0018+.004*R)*(.35+1.3*fb),hit), y=(m-R2*(1.+n*.03))/w2, cv=exp(-y*y)*smoothstep(.0,.12,rem)*mix(1.,smoothstep(.12,.36,fb+n*.6),.8*hit), op=smoothstep(2.1,1.5,rem), ci=exp(-y*y*.10)*op*smoothstep(.0,.10,rem);
  float ck=0.; if(hit>.02){ vec2 p=bolt?vP:mat2(.7071,.7071,-.7071,.7071)*vP; vec2 u=abs(p); p=u.x>u.y?vec2(u.x,p.y):vec2(u.y,p.x); ck=stk(p,R2*(bolt?.98:1.)+.004,.026+.14*R,.0065+.020*R)*hit; }
  vec3 hc=bolt?vec3(2.6,2.2,5.2):vec3(5.,3.7,2.1), hg=bolt?vec3(.7,.2,2.6):vec3(2.6,.30,.02), cc=bolt?vec3(.6,.45,1.4):vec3(1.25,.72,.36); float pul=.75+.25*vB.z*hot+.9*smoothstep(.22,0.,rem);
  vec3 col=(mix(cc*.75,hc,hit)*rg+mix(cc*.5,bolt?hc*.5:vec3(3.6,1.35,.22),hit)*cv*op+hg*(gl*.10*step(e,0.)+cr*.7)*hit+(bolt?hc*.6:vec3(3.6,1.5,.3))*ck*(.25+1.2*fb))*pul;
  float ink=max(body*mix(.5,.97,hit),max(ci*mix(.16,.66,hit),hit*.40*exp(-max(R-m,0.)/(R*.20+.001))*step(m,R))); // 圈里靠边压一层暗，烧着的边才跳得出来
  o=vec4(col,min(max(ink,ck*.95),.96))*uClr.z; }` }), 23);
  return { mesh, update(t, dt, cam, hero, vel) {
    let n = 0; const T = 2 * Math.tan(cam.fov * Math.PI / 360), clr = S.uClr.value, on = hero && clr.z > .01; let top = null;
    // 照现在的速度飞，落下来那一刻人在不在圈里。好几个都会中，最先落的那个当主角，别的先淡着，轮到了再亮
    if (on) for (const o of L) { o.rem = o.sec - (t - o.t); o.go = o.rem >= 0 && q.copy(vel).multiplyScalar(o.rem).add(hero).distanceTo(o.p) < o.r * 1.04; if (o.go && !(top && top.rem < o.rem)) top = o; }
    if (on) for (const o of L) { const rem = o.rem; if (rem < 0 || n >= M) continue;
      const go = o === top ? 1 : o.go ? .3 : 0; o.hit += (go - o.hit) * Math.min(1, dt * (go > o.hit ? 16 : 11));
      const D = q.copy(o.p).distanceTo(cam.position); q.applyMatrix4(cam.matrixWorldInverse); const z = -q.z, x = z > 1 ? q.x / (z * T) : q.x, y = z > 1 ? q.y / (z * T) : q.y, as = cam.aspect * .5; let X = x, Y = y, R = Math.min(MAX, Math.max(o.hit > .5 ? .030 : .016, o.r / (Math.max(D, 1) * T)));
      const near = 1 - ss(o.r * .7, o.r * 1.7, D); if (z < 1 && near < .05) { o.x = null; continue; } X += (clr.x - X) * near; Y += (clr.y - Y) * near; /* 人就在里头：圈套在人身上 */
      if (o.hit > .25) { const ex = as - .10 - R, ey = .40 - R; X = Math.max(-ex, Math.min(ex, X)); Y = Math.max(-ey, Math.min(ey, Y)); } else if (Math.abs(X) > as + R || Math.abs(Y) > .5 + R) continue;
      if (o.x == null) { o.x = X; o.y = Y; o.R = R; } const e = 1 - Math.exp(-dt * 22); o.x += (X - o.x) * e; o.y += (Y - o.y) * e; o.R += (R - o.R) * e;
      a[n].set(o.x, o.y, o.R, o.R + .062 * rem); b[n].set(o.hit, rem, .5 + .5 * Math.sin(-9 * Math.log(rem + .12)), +o.bolt); c[n].set(1 - ss(.05, 1.35, rem), o.seed, 0, 0); n++; }
    mesh.visible = n > 0; mesh.geometry.instanceCount = n; } };
}

// ───── 火流星的焰头 ─────  石头前面一层白热的弓形焰，后面火舌越拖越碎，再往后交给烟
export function createComets(S, M = 8) {
  const a = arr(M), b = arr(M), c = arr(M), L = [];
  const mesh = mk(inst(plane(1, 1), 0), glow({ blend: ALPHA, uniforms: { ...S, uA: f(a), uB: f(b), uC: f(c) }, vert: LIB + /* glsl */`
uniform vec4 uA[${M}],uB[${M}],uC[${M}]; out vec2 vQ; flat out vec4 vA,vC; out vec3 vW;
void main(){ vec4 A=uA[gl_InstanceID],B=uB[gl_InstanceID],C=uC[gl_InstanceID]; if(uClr.z>0.) A.w=mix(A.w,min(A.w,distance(A.xyz,uCam)*.024+.25),uClr.z); /* 擦着镜头过的不许胀成一根白柱子 */ vC=C; vA=vec4(A.w,B.w,0.,0.); float r=A.w,s=mix(-r*2.2,B.w,position.y*.5+.5); vec3 V=uCam-A.xyz; vec3 dr=normalize(-B.xyz), sd=cross(dr,normalize(V)); float en=length(sd); /* 正对着飞来时变成一团火球 */ sd=en>.02?sd/en:normalize(cross(vec3(0.,1.,0.),V)); vec3 u2=cross(normalize(V),sd); dr=normalize(mix(sign(dot(u2,dr))*u2,dr,smoothstep(.03,.25,en))); s=mix(min(s,r*2.2),s,smoothstep(.03,.25,en)); vec3 P=A.xyz+dr*s+sd*position.x*r*4.6; vQ=vec2(position.x*4.6,s/r); vW=P; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`, frag: LIB + /* glsl */`
in vec2 vQ; flat in vec4 vA,vC; in vec3 vW;
void main(){ float x=vQ.x,s=vQ.y,L=vA.y/vA.x,u=max(s,0.)/L; float oc=occl(1./gl_FragCoord.w,vA.x); if(oc<.004) discard;
  vec3 q=vec3(x*.10+vC.x,s*.028-uT*2.3,vC.x+uT*.35); vec4 n=texture(tN3,q),m=texture(tN3,q*vec3(2.7,2.1,2.7)+n.g*.15); float nz=n.r*.6+m.r*.3+m.a*.15;
  float w=(s<0.?sqrt(max(1.-s*s/3.6,0.))*1.35:1.35+1.5*sqrt(u)); float e=1.-abs(x+(n.g-.5)*2.2*sqrt(u))/w; float d=sat(e*1.5-(1.-nz)*mix(.25,2.1,sqrt(u))+.12)*step(-1.9,s); float hd=exp(-(x*x+s*s)*.55); float T=mix(1.02,.30,pow(u,.45))*(.45+.75*sat(d*1.3)); 
  vec3 c=bb(T)*d*(1.15-u)*1.1+vec3(8.,5.,2.2)*hd*(.9-.7*nearK(1./gl_FragCoord.w))+vec3(1.3,.32,.05)*exp(-(x*x*.35+max(s,-s*2.)*.12))*.35; float a=sat(d*1.4)*(1.-u)*.75; float fg=fogAmt(uCam,vW); float nk=nearK(1./gl_FragCoord.w); o=vec4(c*(1.-fg*.6)*(1.-.45*nk),a)*oc*vC.y*(1.-nk*(.15+.75*hole(gl_FragCoord.xy/uRes))); }` }), 5.5);
  return { mesh, add(p0, v, sec, r, t) { if (L.length === M) L.shift(); L.push({ p0: p0.clone(), v: v.clone(), sp: v.length(), sec, r, t, s: R() * 9 }); }, update(t) { for (let i = L.length - 1; i >= 0; i--) if (t - L[i].t > L[i].sec) L.splice(i, 1); let n = 0; for (const o of L) { const s = t - o.t, l = Math.min(o.sp * .42, o.sp * s + o.r * 3); a[n].set(o.p0.x + o.v.x * s, o.p0.y + o.v.y * s, o.p0.z + o.v.z * s, o.r); b[n].set(o.v.x / o.sp, o.v.y / o.sp, o.v.z / o.sp, l); c[n].set(o.s, Math.min(1, s * 5), 0, 0); n++; } mesh.visible = n > 0; mesh.geometry.instanceCount = n; } };
}

// ───── 爆炸 ─────  逐步采样的火球：白热一瞬 → 火从烟壳的裂缝里往外翻 → 黑烟升起、撕碎
export function createBlasts(S, X, M = 7) {
  const a = arr(M), b = arr(M), c = arr(M), L = [], D = new V3(), F = new V3();
  const mesh = mk(inst(plane(), 0), glow({ blend: ALPHA, light: true, uniforms: { ...S, ...X, uA: f(a), uB: f(b), uC: f(c) }, vert: LIB + /* glsl */`
uniform vec4 uA[${M}],uB[${M}],uC[${M}]; flat out vec4 vA,vB,vC;
void main(){ int i=gl_InstanceID; vA=uA[i]; vB=uB[i]; vC=uC[i]; vec3 V=uCam-vA.xyz; float D=length(V),r=vA.w*1.3; if(D<r*1.15){ gl_Position=vec4(position.xy,0.,1.); return; } V/=D; vec3 x=normalize(cross(vec3(0.,1.,0.),V)),y=cross(V,x); float k=r/sqrt(1.-r*r/(D*D)); gl_Position=projectionMatrix*viewMatrix*vec4(vA.xyz+(x*position.x+y*position.y)*k,1.); }`, frag: LIB + RAY + /* glsl */`
flat in vec4 vA,vB,vC; // A 心,半径  B 冲势方向,秒龄  C 种子,热,撕碎,不透明
float TR; // 撕碎：越大越散，贴近镜头、挡着人和准星的地方再加
float den(vec3 v,float lod,out float sh,out float n){ float al=dot(v,vB.xyz); v-=vB.xyz*al*(al>0.?.18:.05); vec3 u=v/vA.w; float r=length(u); vec3 q=u*.36+vC.x; q.y-=vB.w*.04; vec4 A=textureLod(tN3,q,0.); n=A.r*.80+.08; sh=1.10-r+(A.g-.5)*.85; if(r>1.27||sh-(1.-n)*TR<-.48*TR) return 0.; /* 再怎么翻也够不到，后面两层不用查 */ if(lod>0.){ vec4 B=textureLod(tN3,q*2.6+(A.gba-.5)*.22-vec3(0.,vB.w*.08,0.),0.); n+=(B.r-.45)*.62; n+=(textureLod(tN3,q*6.7+(B.gba-.5)*.12,0.).r-.45)*.28; } return sat((sh-(1.-n)*TR)*6.5)*smoothstep(1.27,1.12,r); }
void main(){ float nk=nearK(length(uCam-vA.xyz)), hl=nk>0.?nk*hole(gl_FragCoord.xy/uHR):0.; if(hl>.985) discard; TR=vC.z+nk*.12+hl*1.5; vec3 rd=ray(), ro=uCam-vA.xyz; float R=vA.w*1.28, B=dot(ro,rd), q=B*B-dot(ro,ro)+R*R; if(q<=0.) discard; q=sqrt(q); float t0=max(-B-q,0.), t1=min(-B+q,sceneT); if(t1<=t0) discard; float ins=smoothstep(1.05,.55,length(ro)/vA.w)*smoothstep(.02,.20,vB.w); int N=ins>.5?11:20; float dt=(t1-t0)/float(N), j=jit(), T=1., sh, n, s2, n2; vec3 col=vec3(0.), am=ambient(vec3(0.,1.,0.)), ad=ambient(vec3(0.,-1.,0.)); float hot=vC.y;
  for(int i=0;i<N;i++){ float t=t0+(float(i)+j)*dt; vec3 v=ro+rd*t; float d=den(v,1.,sh,n); if(d<=.004) continue; d*=smoothstep(2.,26.,t); float w=exp(-d*dt*(11./vA.w)); float ld=den(v+uKeyDir*vA.w*.22,0.,s2,n2); float li=exp(-ld*2.6);
    /* 鼓出来的地方先结成黑壳，凹下去的缝里还是白热的 */ float tp=hot*(.30+.60*sat(sh*1.2)+(.45-n)*3.0)-.02; vec3 em=bb(clamp(tp,0.,1.12))*(.30+.9*d)*.80; vec3 L=uKeyCol*li*.34+mix(ad,am,.35+.65*li)*.95+vec3(1.,.30,.05)*hot*hot*1.3*exp(-ld*1.2);
    vec3 e=vec3(.055,.048,.045)*L+em; col+=T*(1.-w)*e; T*=w; if(T<.02) break; }
  if(t0>cloudT){ col*=cloudA; T=mix(1.,T,cloudA); } float fg=fogAmt(uCam,uCam+rd*max(t0,1.)); col=mix(col,fogColor(rd)*(1.-T),fg*.8); o=vec4(col,1.-T)*vC.w*(1.-.74*ins)*(1.-hl*hl)*(1.-.18*nk)*vec4(vec3(1.-.30*nk),1.); /* 挨炸的人先白一下，马上又看得见 */ }` }), -.2);
  return { mesh, add(p, ax, r, dur, t, rise = 5) { if (L.length === M) L.shift(); L.push({ p: p.clone(), ax: ax.clone().normalize(), r, dur, t, s: R() * 9, rise }); },
    update(t, view, clr = 0) { const cam = view.position; for (let i = L.length - 1; i >= 0; i--) if (t - L[i].t > L[i].dur) L.splice(i, 1); L.sort((p, q) => q.p.distanceToSquared(cam) - p.p.distanceToSquared(cam)); let n = 0, sum = 0; const T = Math.tan(view.fov * Math.PI / 360), grow = s => (.30 + .70 * (1 - Math.exp(-s * 7.5))) * (1 + .13 * s);
      // 近处一团火最高占画面六成，几团加起来不超过五分之一的面积：贴得越近收得越小，看得出炸在哪边，又盖不住人
      if (clr > 0) { F.set(0, 0, -1).applyQuaternion(view.quaternion); for (const o of L) { const s = t - o.t, l = D.copy(o.p).sub(cam).length(); o.k = 1; if (s < 0 || D.dot(F) < -o.r) continue; const r = o.r * grow(s), w = Math.min(r, .60 * l * T); o.k = 1 + (w / r - 1) * clr; if (o.near = l < 260) sum += (r * o.k / (l * T)) ** 2; } if (sum > .5) for (const o of L) if (o.near) o.k *= 1 + (Math.sqrt(.5 / sum) - 1) * clr; }
      for (const o of L) { const s = t - o.t, x = s / o.dur; if (s < 0) continue; const r = o.r * grow(s) * (clr > 0 ? o.k ?? 1 : 1); a[n].set(o.p.x + o.ax.x * o.r * .25 * (1 - Math.exp(-s * 5)), o.p.y + o.ax.y * o.r * .25 * (1 - Math.exp(-s * 5)) + o.rise * s * (.4 + .6 * Math.min(1, s)), o.p.z + o.ax.z * o.r * .25 * (1 - Math.exp(-s * 5)), r); b[n].set(o.ax.x, o.ax.y, o.ax.z, s); c[n].set(o.s, .85 * Math.exp(-s * 14) + .70 * Math.exp(-s * 1.4), .34 + 1.2 * Math.pow(x, .75), 1 - ss(.8, 1, x)); n++; } mesh.visible = n > 0; mesh.geometry.instanceCount = n; } };
}

// ───── 烧红的石面 ─────  按场景深度贴上去：裂缝先白后红，慢慢暗下去
export function createScorch(S, X, M = 6) {
  const a = arr(M), b = arr(M), L = [];
  const mesh = mk(inst(new THREE.BoxGeometry(2, 2, 2), 0), glow({ side: THREE.BackSide, uniforms: { ...S, uCamW: X.uCamW, uTan: X.uTan, uA: f(a), uB: f(b) }, vert: `uniform vec4 uA[${M}],uB[${M}]; flat out vec4 vA,vB; void main(){ vA=uA[gl_InstanceID]; vB=uB[gl_InstanceID]; gl_Position=projectionMatrix*viewMatrix*vec4(vA.xyz+position*vA.w,1.); }`, frag: LIB + /* glsl */`
flat in vec4 vA,vB; uniform mat4 uCamW; uniform vec2 uTan; // B 热,种子,雷?
void main(){ vec2 uv=gl_FragCoord.xy/uRes; float z=texture(tDepth,uv).r; if(z>=1.) discard; vec3 P=uCam+(uCamW*vec4((uv*2.-1.)*uTan,-1.,0.)).xyz*linZ(z), v=P-vA.xyz; float r=length(v)/vA.w; if(r>1.) discard; vec4 n=texture(tN3,P*.045+vB.y),m=texture(tN3,P*.15+vB.y); float cr=smoothstep(.55,.9,n.b*.6+m.b*.5), k=1.-r; float T=vB.x*(k*1.25+(n.r-.5)*.45-.12)*(.45+.8*cr); vec3 c=bb(clamp(T,0.,1.1))*(.16+1.3*cr*cr); float cd=texture(tCloudD,uv).r; if(cd<linZ(z)) c*=texture(tCloud,uv).a; o=vec4(c*smoothstep(0.,.3,k)*(1.-fogAmt(uCam,P)),0.); }` }), 3);
  return { mesh, add(p, r, dur, t) { if (L.length === M) L.shift(); L.push({ p: p.clone(), r, dur, t, s: R() * 9 }); }, update(t) { for (let i = L.length - 1; i >= 0; i--) if (t - L[i].t > L[i].dur) L.splice(i, 1); let n = 0; for (const o of L) { const x = (t - o.t) / o.dur; if (x < 0) continue; a[n].set(o.p.x, o.p.y, o.p.z, o.r); b[n].set(1.5 * Math.pow(1 - x, 1.6), o.s, 0, 0); n++; } mesh.visible = n > 0; mesh.geometry.instanceCount = n; } };
}

// ───── 翻身 ─────  人闪开了，剑光还留在原来的路上：两笔飞白、几缕细丝，拧着散掉
export function createDash(S, N = 26) {
  const td = new Float32Array(N * 12), tex = new THREE.DataTexture(td, N, 3, THREE.RGBAFormat, THREE.FloatType), uN = f(0), uS = f(0), LIFE = .18, REC = .17;
  const mesh = mk(inst(plane(1, 60), 7), glow({ blend: ALPHA, uniforms: { ...S, tT: f(tex), uN, uS }, vert: LIB + /* glsl */`
uniform sampler2D tT; uniform float uN,uS; out vec2 vQ; flat out vec2 vK; out float vA; // 前两条是飞白，其余是丝
vec4 smp(int r,float x){ int i=int(min(floor(x),uN-2.)); float f=x-float(i); vec4 a=texelFetch(tT,ivec2(max(i-1,0),r),0),b=texelFetch(tT,ivec2(i,r),0),c=texelFetch(tT,ivec2(i+1,r),0),d=texelFetch(tT,ivec2(min(i+2,int(uN)-1),r),0); return b+.5*f*(c-a+f*(2.*a-5.*b+4.*c-d+f*(3.*(b-c)+d-a))); }
vec3 at(float x,float k){ vec4 p=smp(0,x); vec3 X=smp(1,x).xyz,Y=smp(2,x).xyz; float h=hash1(k*3.7+uS),an=k*2.4+uS+x*mix(.20,.36,h),r=k<1.5?.24:mix(.25,.85,h); return p.xyz+Y*.9+(X*cos(an)+Y*sin(an)*1.1)*r*(1.+(uT-p.w)*1.5); }
void main(){ float k=float(gl_InstanceID), u=position.y*.5+.5, x=u*(uN-1.), age=(uT-smp(0,x).w)/${LIFE}; vec3 P=at(x,k),Q=at(min(x+.35,uN-1.),k)-at(max(x-.35,0.),k), V=uCam-P; float z=length(V); bool veil=k<1.5; float w=veil?mix(.22,.62,hash1(k+uS))*(1.-.6*age):.006+.014*hash1(k+uS*2.), mw=z*.0008; vA=min(1.,w/mw)*pow(sat(1.-age),1.5)*smoothstep(0.,.4,u)*smoothstep(1.,.93,u)*smoothstep(3.,9.,z); w=max(w,mw); P+=normalize(cross(Q+1e-5,V)+1e-6)*w*position.x; vQ=vec2(position.x,x); vK=vec2(k,veil?1.:0.); if(vA<.003||uN<3.){ gl_Position=vec4(9.,9.,9.,1.); return; } gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`, frag: LIB + /* glsl */`
in vec2 vQ; flat in vec2 vK; in float vA; void main(){ float y=vQ.x,a=vA*occl(1./gl_FragCoord.w,.3),g=1.-y*y; vec4 n=texture(tN3,vec3(y*mix(.05,.62,vK.y)+vK.x*.37,vQ.y*mix(.09,.022,vK.y),.2+vK.x*.21)); float br=smoothstep(.34,.80,n.b*.75+n.a*.3+.12*(1.-vK.y)); vec3 c=vK.y>.5?mix(vec3(.16,.42,.80),vec3(.80,.95,1.),br*br)*br*g*.95:(vec3(.25,.60,1.)*g+vec3(.7,.9,1.)*g*g*g)*(.15+br)*.75; o=vec4(c*a,vK.y*br*g*a*.35); }` }), 9);
  let n = 0, t0 = -9, src = null; const x = new V3(), y = new V3();
  return { mesh, add(p, q, t) { n = 0; t0 = t; src = { p, q }; uS.value = R() * 6.28; }, update(t) { if (src && t - t0 <= REC) { if (n < N && !(n && t - td[(n - 1) * 4 + 3] < .011)) { x.set(1, 0, 0).applyQuaternion(src.q); y.set(0, 1, 0).applyQuaternion(src.q); const i = n * 4, j = i + N * 4, k = j + N * 4; td[i] = src.p.x; td[i + 1] = src.p.y; td[i + 2] = src.p.z; td[i + 3] = t; td[j] = x.x; td[j + 1] = x.y; td[j + 2] = x.z; td[k] = y.x; td[k + 1] = y.y; td[k + 2] = y.z; n++; tex.needsUpdate = true; } } else src = null; uN.value = n; mesh.visible = n > 2 && t - t0 < REC + LIFE; } };
}
