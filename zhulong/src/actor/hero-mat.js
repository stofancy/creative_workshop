// 主角材质：身体（蒙皮）、布（B 样条曲面）、发丝（样条带），以及代码生成的花纹贴图
import * as THREE from 'three';
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round'; return [c, g]; };
const tex = (data, w, h) => { const t = new THREE.DataTexture(data, w, h); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t; };
// 螺线卷草
function curl(g, x, y, r, dir, start, turns = 1.6) { g.beginPath(); for (let i = 0; i <= 60; i++) { const k = i / 60, a = start + dir * k * turns * 2 * Math.PI, q = r * Math.pow(1 - k, .8) + r * .06; const px = x + Math.cos(a) * q, py = y + Math.sin(a) * q; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); }
function leaf(g, x, y, a, l, w) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * .3, -w, l * .7, -w * .8, l, 0); g.bezierCurveTo(l * .7, w * .5, l * .3, w * .6, 0, 0); g.fill(); g.restore(); }
export function patterns() {
  // 滚边：缠枝卷草，R 高度
  const W = 1024, H = 256, [c, g] = cvs(W, H); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); const wave = x => H / 2 + Math.sin(x / W * 4 * Math.PI) * H * .23;
  for (const [lw, col] of [[17, '#666'], [9, '#fff']]) { g.strokeStyle = g.fillStyle = col; g.lineWidth = lw; g.beginPath(); for (let x = -20; x <= W + 20; x += 6) x < 0 ? g.moveTo(x, wave(x)) : g.lineTo(x, wave(x)); g.stroke();
    for (const o of [-W, 0, W]) for (let i = 0; i < 4; i++) { const x = o + (i + .5) * W / 4, up = i % 2 ? 1 : -1, y = H / 2 - up * H * .10; g.lineWidth = lw * .9; curl(g, x, y, 56, up, up > 0 ? -2.2 : 2.2, 1.75); g.lineWidth = lw * .7; curl(g, x + 92, H / 2 + up * H * .27, 26, -up, up > 0 ? 2.6 : -2.6, 1.3); leaf(g, x - 62, H / 2 + up * 30, up * .9, 60, 17); leaf(g, x + 58, H / 2 - up * 52, -up * .5, 54, 14); leaf(g, x + 128, H / 2 - up * 6, up * 1.9, 40, 12); } }
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 8, W, 7); g.fillRect(0, H - 15, W, 7); const [c2, g2] = cvs(W, H); g2.filter = 'blur(1.6px)'; g2.drawImage(c, 0, 0); const band = g2.getImageData(0, 0, W, H).data;
  // 暗纹：四合如意云 + 折枝，平铺
  const S = 1024, [d, k] = cvs(S, S); k.fillStyle = '#000'; k.fillRect(0, 0, S, S); k.strokeStyle = k.fillStyle = '#fff';
  const cloud = (x, y, s, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { k.save(); k.translate(x + ox, y + oy); k.scale(f * s, s); k.lineWidth = 7; curl(k, -44, 0, 40, 1, 2.4, 1.5); curl(k, 44, 0, 40, -1, .74, 1.5); curl(k, 0, -40, 34, 1, 1.6, 1.4); k.beginPath(); k.moveTo(-84, 22); k.bezierCurveTo(-130, 60, -190, 20, -236, 62); k.stroke(); k.beginPath(); k.moveTo(84, 22); k.bezierCurveTo(120, 66, 170, 44, 196, 74); k.stroke(); k.lineWidth = 4; k.beginPath(); k.moveTo(-60, 44); k.bezierCurveTo(-90, 86, -140, 60, -180, 96); k.stroke(); leaf(k, 0, 40, 1.57, 46, 15); k.restore(); } };
  cloud(256, 200, 1, 1); cloud(768, 456, 1, -1); cloud(256, 712, 1, -1); cloud(768, 968, 1, 1); for (const [x, y] of [[512, 90], [40, 420], [512, 600], [40, 930]]) for (const o of [-S, 0, S]) for (let i = 0; i < 6; i++) leaf(k, x + o, y, i * Math.PI / 3, 34, 11);
  const [d2, k2] = cvs(S, S); k2.filter = 'blur(1.3px)'; k2.drawImage(d, 0, 0); const dam = k2.getImageData(0, 0, S, S).data;
  return { tBand: { value: tex(new Uint8Array(band), W, H) }, tDam: { value: tex(new Uint8Array(dam), S, S) } };
}
// 布料公用：tDrape 垂褶（1 米循环，RG 斜率 ±3，B 高 32 毫米，A 遮蔽）；tCrease 碎褶（0.6 米循环，斜率 ±1.2，高 10 毫米）
const THIN = /* glsl */`
uniform sampler2D tBand, tDam, tDrape, tCrease; uniform vec4 uGlow;
// 凹凸：用屏幕导数把高度差变成法线，布怎么拉伸都对
vec3 dent(vec3 N,vec3 P,vec2 dh){ vec3 a=dFdx(P),b=dFdy(P),r1=cross(b,N),r2=cross(N,a); float d=dot(a,r1); return normalize(abs(d)*N-sign(d)*(dh.x*r1+dh.y*r2)); }
vec2 slope(vec2 g,vec2 uv){ return vec2(dot(g,dFdx(uv)),dot(g,dFdy(uv))); }
// 透光：发动机的阴影会把背光的薄布压黑，这里沿光往外挪一点单独问一次。褶越斜，光穿过的布越厚
vec3 thin(Surf s,vec3 c){ float d=-dot(s.N,uKeyDir),b=sat(d*1.1+.10); if(b<=0.) return vec3(0.); float n=ign(gl_FragCoord.xy+3.7+5.588238*mod(uFrame,64.)); float f=pow(sat(dot(-s.V,uKeyDir)),5.); return c*uKeyCol*b*b*(.55+.8*f)/PI*keyShadow(s.P+uKeyDir*.055,uKeyDir,n,4); }
// 法线背过镜头时，贴身的点光会在褶脊和下颌上刷出一根白线：把它掰回来一点
vec3 toV(vec3 N,vec3 V){ return normalize(N+V*max(0.,.36-dot(N,V))); }
// 主角补光：一盏柔灯从镜头斜上方照，只提亮朝上的面，褶谷照样是暗的
vec3 fill(vec3 N,vec3 V,vec3 a){ vec3 L=normalize(V*.50+vec3(0.,1.,0.)+normalize(cross(V,vec3(0.,1.,0.))+1e-4)*.75); float w=sat(dot(N,L)*.85+.15); float k=lum(uAmbUp)*.62+lum(uKeyCol)*.020+.010; return a*w*w*k*mix(vec3(1.02,1.,.97),uAmbUp/(lum(uAmbUp)+1e-4),.35); }
// 暗天里远看：白衣要是画面里唯一的暖白，边上再勾一道月光，人才从夜山里跳出来
float dusk(){ return 1.-smoothstep(.06,.18,lum(uAmbUp)); }
vec3 sil(vec3 N,vec3 V,vec3 P,vec3 a){ float fz=smoothstep(2.2,6.,length(P-uCam))*dusk(); if(fz<=0.) return vec3(0.); float r=pow(1.-sat(dot(N,V)),2.2),k=lum(uAmbUp)+lum(uKeyCol)*.022+.012; return a*fz*k*(vec3(1.06,1.,.93)*(.72+.45*N.y)+vec3(1.,1.02,1.08)*r*(2.3+1.4*dot(N,uKeyDir))); }
// 织纹：经纬一上一下，远了自己淡掉；另有长短不一的粗节，返回高度（米）
float weave(vec2 m,float sd){ vec2 p=m/.00115,w=fwidth(p); float f=smoothstep(.50,.20,max(w.x,w.y)); float s=vnoise(vec3(m.x*700.,m.y*38.,sd))+vnoise(vec3(m.x*38.,m.y*700.,sd+5.)),g=smoothstep(1.6,.4,max(w.x,w.y)*.5); float h=(s-1.)*.00007*g; if(f>0.){ vec2 c=cos(p*6.2832),q=sin(p*3.1416); h+=f*.000055*mix(c.x,c.y,step(0.,q.x*q.y)); } return h; }
// 发丝高光两道：第一道是光的颜色，窄；第二道带发色，宽
vec3 hspec(vec3 T,vec3 L,vec3 V,vec3 c,float j){ vec3 H=normalize(L+V); float a=dot(T,H)+.05+j,b=a-.15; return vec3(.020)*exp(-a*a*150.)+c*.55*exp(-b*b*22.); }
`;
export function bodyMat(mat, un) {
  return mat({ uniforms: un, cut: `in vec3 vB; in vec2 vT; in vec3 vI; in vec3 vBN; bool cut(){ if(abs(vI.x*255.-1.)>.4||vI.z>.42) return false; vec3 q=vB; float a=q.x*330.+q.y*150.*sign(q.x); return vI.z*2.4<.15+.85*vnoise(vec3(a,q.y*28.,q.z*46.)); }\n`, vert: /* glsl */`
in vec4 aBone, aWt, aMisc; uniform sampler2D tBone; uniform vec3 uRoot, uRootP; out vec3 vB; out vec2 vT; out vec3 vI; out vec3 vBN;
void sk(int row,out mat3 R,out vec3 T){ vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.); for(int k=0;k<4;k++){ float w=aWt[k]; if(w<.002) continue; int i=int(aBone[k]+.5)*3; a+=w*texelFetch(tBone,ivec2(i,row),0); b+=w*texelFetch(tBone,ivec2(i+1,row),0); c+=w*texelFetch(tBone,ivec2(i+2,row),0); } R=transpose(mat3(a.xyz,b.xyz,c.xyz)); T=vec3(a.w,b.w,c.w); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ mat3 R; vec3 T; sk(0,R,T); P=R*position+T+uRoot; N=normalize(R*normal); Q=P;
#ifndef DEPTH_PASS
  sk(1,R,T); Q=R*position+T+uRootP;
#endif
  vB=position; vT=uv; vI=aMisc.xyz; vBN=normal; }`,
    frag: THIN + /* glsl */`
uniform sampler2D tFace, tFaceN; uniform vec3 uH; uniform vec4 uHeadQ; uniform float uCharge;
vec3 qr(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
const float EX=.0318, EW=.0172; // 眼心、半宽，和 build/hero-face.py 一致
// 眼睛：眼白是球，虹膜在角膜后面三毫米，视线先折进去再落到虹膜上；高光打在鼓起的角膜上
void eyeball(inout Surf s,vec3 q,float m,vec4 iq,vec3 paint){ float sg=q.x>0.?1.:-1.; vec3 c=vec3(sg*(EX-.001),.0003,.0600),d=q-c,Vh=qr(iq,s.V),g=normalize(vec3(-sg*.030+.012,.060,1.)); d=normalize(d)*.0190; vec3 Nb=normalize(d);
  float rs=length(d-g*dot(d,g)); vec3 Nc=normalize(d-g*.0118); float ck=smoothstep(.0076,.0056,rs); vec3 Nh=normalize(mix(Nb,Nc,ck)); vec3 rd=refract(-Vh,Nc,.75); float t=(.0162-dot(d,g))/min(dot(rd,g),-.2); vec3 h=d+rd*t; h-=g*dot(h,g); float r=length(h)/.0067, an=atan(h.y,h.x*sg);
  vec3 Lh=qr(iq,uKeyDir); float fib=vnoise(vec3(an*9.,r*1.6,3.))*.55+vnoise(vec3(an*26.,r*2.5,7.))*.45, caus=sat(dot(normalize(h+1e-6),-normalize(vec3(Lh.xy,0.)+vec3(0.,.9,0.)))*.5+.5);
  vec3 ir=mix(vec3(.030,.0125,.0055),vec3(.150,.066,.026),smoothstep(.35,.95,fib)*smoothstep(.40,.62,r)*smoothstep(1.02,.74,r))*(.45+1.5*caus*caus); ir*=smoothstep(1.02,.84,r)*.92+.08; ir*=smoothstep(.36,.45,r); 
  float lid=smoothstep(.0085,.0030,q.y); float k=smoothstep(1.05,.93,r)*ck; vec3 al=mix(paint,ir*mix(.35,1.,lid),k);
  s.alb=mix(s.alb,al,m); s.rough=mix(s.rough,.12,m); s.N=normalize(mix(s.N,qr(uHeadQ,Nh),m)); s.emi+=vec3(.42,.12,.06)*paint*uKeyCol*.05*m*(1.-k); 
  // 眼神光：头顶偏侧一块软窗，下缘再兜一道地面的反光
  vec3 R=reflect(-Vh,Nh),W0=normalize(vec3(-.42,.50,.95)),X=normalize(cross(vec3(0.,1.,0.),W0)),Y=cross(W0,X); vec2 w=vec2(dot(R,X),dot(R,Y))/max(dot(R,W0),.05); float win=smoothstep(.20,.12,abs(w.x))*smoothstep(.26,.17,abs(w.y))*step(0.,dot(R,W0)),lo=smoothstep(.0,-.55,R.y)*smoothstep(-1.,-.5,R.y);
  float a=lum(uAmbUp)*1.6+lum(uKeyCol)*.16+.03; s.emi+=m*ck*(vec3(.95,.98,1.)*win*a*1.5+uAmbDown*lo*.05); }
void shade(inout Surf s){ int id=int(vI.x*255.+.5); float ao=vI.y; s.ao=ao*ao*.6+ao*.4; vec3 N=s.N; vec3 dx=dFdx(s.P),dy=dFdy(s.P);
  vec3 T=normalize(cross(N,vec3(0.,1.,0.))+1e-4), B=cross(T,N);
  if(id==0){ vec3 q=vB-uH; vec4 iq=vec4(-uHeadQ.xyz,uHeadQ.w); vec3 Ng=N; float far=length(s.P-uCam),fm=0.,cav=1.; vec2 u=vec2(q.x/.17+.5,1.-(q.y+.12)/.21); vec4 f=vec4(.580,.375,.290,0.); if(vB.y<1.35) f.rgb*=vec3(1.02,.94,.92); if(q.z>.0&&abs(q.x)<.085&&q.y>-.118&&q.y<.089){ vec4 g=texture(tFace,u); vec3 n=texture(tFaceN,u).xyz; g.rgb=pow(g.rgb,vec3(2.2)); fm=smoothstep(.004,.034,q.z)*smoothstep(-.112,-.094,q.y); f=mix(f,g,fm); n.xy=n.xy*2.-1.; vec3 nh=vec3(n.xy,sqrt(max(1.-dot(n.xy,n.xy),0.))); float nm=fm*smoothstep(.12,.35,nh.z); s.N=N=normalize(mix(N,qr(uHeadQ,nh),nm)); cav=mix(1.,n.z,fm); }
    float ear=smoothstep(.0655,.071,abs(q.x))*step(-.06,q.y); f.rgb=mix(f.rgb,vec3(.60,.27,.20),ear*.6);
    // 皮肤：凹处偏红而不是发灰；明暗交界透一点血色；眼睛和嘴唇是湿的
    ao=mix(ao,1.,fm*smoothstep(.024,.017,abs(abs(q.x)-EX))*smoothstep(.016,.009,abs(q.y))); // 眼窝里的顶点遮蔽太粗，让给贴图
    float eye=smoothstep(.6,.8,f.a),wet=smoothstep(.2,.4,f.a),sk=1.-wet,nr=smoothstep(2.6,.7,far);
    s.alb=f.rgb*mix(vec3(.70,.40,.34),vec3(1.),smoothstep(.10,.90,ao))*mix(vec3(.62,.36,.31),vec3(1.),cav); // 凹处偏红，不发灰
    if(nr>0.&&eye<1.){ vec3 p=q*vec3(1500.,1300.,1500.); float a=vnoise(p),b=vnoise(p*2.3+9.); float h=(a*a*.6+b*.4)*mix(.000030,.000055,wet)*nr*(1.-eye); s.N=N=dent(N,s.P,vec2(dFdx(h),dFdy(h))); s.alb*=1.-.05*nr*(1.-a)*sk; }
    s.rough=mix(.52,.30,wet)-.07*sk*fm*smoothstep(.030,.0,abs(q.x))*smoothstep(-.05,.0,q.y); s.sheen=.05*sk; s.tran=vec3(.050,.012,.006)*sk*(1.+4.*ear); s.ao=mix(s.ao,1.,.10)*mix(.55,1.,cav); if(eye>0.) eyeball(s,q,eye,iq,f.rgb*mix(.5,1.,cav)); N=s.N;
    // 次表面：红光在皮下走得远，蓝绿走得近。红用糊开的大形法线、绕得多；明暗交界自然透血色，毛孔里也不发黑
    if(sk>0.){ float n=ign(gl_FragCoord.xy+1.3+5.588238*mod(uFrame,64.)),nl=dot(N,uKeyDir),ng=dot(Ng,uKeyDir),sh=keyShadow(s.P+uKeyDir*.012,Ng,n,4); vec3 w=vec3(.36,.13,.07),x=sat((mix(vec3(nl),vec3(ng),vec3(.75,.40,.22))+w)/(1.+w)); s.emi+=s.alb*uKeyCol/PI*max(x*x*(3.-2.*x)*.35+x*.65-sat(nl),0.)*mix(vec3(.10,.02,.01),vec3(1.),sh)*sk*.9;
      if(uEyeP.z>0.){ float ek=eyeCone(s.P); if(ek>0.){ vec3 L=normalize(uEyePos-s.P); x=sat((mix(vec3(dot(N,L)),vec3(dot(Ng,L)),vec3(.75,.4,.22))+w)/(1.+w)); s.emi+=s.alb*uEyeCol*(ek*.46)/PI*max(x-sat(dot(N,L)),0.)*eyeShadow(s.P,Ng,n,4)*sk; } }
      // 油光：窄的一层压在宽的上面，额头鼻梁颧骨有一点润
      vec3 Hk=normalize(uKeyDir+s.V),L2=normalize(s.V*.5+vec3(0.,1.,0.)+normalize(cross(s.V,vec3(0.,1.,0.))+1e-4)*.75),H2=normalize(L2+s.V); float vh=pow(1.-sat(dot(s.V,Hk)),5.)*.96+.04; s.emi+=(uKeyCol*sat(nl)*sh*D_GGX(sat(dot(N,Hk)),.10)*vh*.10+vec3(.9,.95,1.)*(lum(uAmbUp)*.7+lum(uKeyCol)*.022)*D_GGX(sat(dot(N,H2)),.11)*.022*sat(dot(N,L2)*1.5+.2))*mix(.55,1.,fm)*cav; }
    if(wet>eye){ vec3 L=normalize(s.V+vec3(0.,.75,0.)+normalize(cross(s.V,vec3(0.,1.,0.))+1e-4)*.45),Hh=normalize(L+s.V); float k=lum(uAmbUp)*2.2+lum(uKeyCol)*.10+.03; s.emi+=vec3(.95,.98,1.)*k*(wet-eye)*pow(sat(dot(N,Hh)),70.)*.16; } } // 唇上一点水光
  else if(id==1){ vec3 q=vB-uH; float a=atan(q.x,q.z+.02); float n=vnoise(vec3(a*70.,q.y*26.,q.z*30.)); s.alb=vec3(.014,.0115,.011)*(.5+.7*n)*.6; s.rough=.95; s.metal=.7; s.N=normalize(N+T*(n-.5)*.5); s.ao*=.4; }
  else if(id==2||id==7){ bool red=id==7; float up=smoothstep(1.36,1.16,vB.y)*step(.95,vB.y); vec2 u1=vec2(atan(vB.x,vB.z+.01)*.20,(vB.y-1.105)*1.15),u2=vec2(vB.x+vB.z*.8,-vB.y)/.6;
    vec4 d=texture(tDrape,u1),c=texture(tCrease,u2); float k1=red||vI.z>.5?0.:up*.62,k2=red?.5:vI.z>.5?.25:1.25; float cav=mix(1.,d.a,k1*1.3)*mix(1.,c.a,min(k2,1.)*.9); float dm=texture(tDam,vec2(vB.x+vB.z*.6,vB.y)*2.6).r; vec3 al=red?vec3(.42,.016,.012):vec3(.60,.585,.565);
    s.alb=al*(1.-.10*dm); s.rough=mix(.80,.56,dm); s.sheen=red?.25:.12; float wh=weave(vec2(vB.x+vB.z*.8,vB.y),red?2.:1.); s.alb*=1.+wh*1100.; s.N=dent(N,s.P,slope((d.xy*2.-1.)*3.*k1,u1)+slope((c.xy*2.-1.)*1.2*k2,u2*.6)+vec2(dFdx(wh),dFdy(wh))); s.tran=al*.10; s.ao*=cav; s.alb*=mix(.72,1.,cav);
    if(vI.z>.5){ float v=(vT.y-.08)/.84,g=v>0.&&v<1.?texture(tBand,vec2(vT.x/.13,v)).r:0.; s.alb=mix(s.alb*(red?1.:.80),red?vec3(.50,.36,.18):vec3(.62,.63,.65),g*.8); s.metal=g*.30; s.rough=mix(.70,.38,g); float e=min(vT.y,1.-vT.y); if(e<.07&&!red) s.alb=vec3(.68,.67,.65); } }
  else if(id==3){ vec2 u3=vT*vec2(1.6,.9)+.3; vec4 c3=texture(tCrease,u3); s.N=dent(N,s.P,slope((c3.xy*2.-1.)*.8,u3*.35)); float g=c3.b; float st=smoothstep(.0035,.0015,abs(abs(vT.y-.5)*.086-.034))*step(.35,fract(vT.x*160.)); s.alb=mix(vec3(.028,.024,.023),vec3(.045,.038,.034),g)+st*vec3(.16,.15,.13); s.rough=mix(.42,.6,g); vec4 b=texture(tBand,vec2(vT.x*3.4,vT.y)); float k=b.r*.9; s.alb=mix(s.alb,vec3(.055,.047,.040),k); s.rough=mix(s.rough,.32,k); }
  else if(id==4){ float c=smoothstep(.55,.95,ao); s.alb=mix(vec3(.10,.095,.09),vec3(.66,.645,.60),c); s.metal=1.; s.rough=mix(.55,.30,c); }
  else if(id==5){ float n=fbm(vB*60.); s.alb=mix(vec3(.55,.68,.58),vec3(.80,.86,.78),n); s.rough=.16; s.tran=vec3(.22,.32,.24); s.emi+=s.alb*ambient(-N)*.25; if(vB.y>1.6){ s.alb=mix(vec3(.52,.53,.50),vec3(.80,.80,.76),ao); s.tran=vec3(.35,.36,.33); } if(vB.z<-.4){ s.alb=vec3(.20,.42,.38); s.emi+=vec3(.12,.55,.6)*uGlow.w*.35; } }
  else if(id==6){ float y=vB.y; vec2 u6=vec2(vT.x*1.3,-y*1.9); vec4 c6=texture(tCrease,u6); s.alb=vec3(.56,.54,.51)*mix(.66,1.,c6.a)*mix(.7,1.,ao); s.rough=.55; s.N=dent(N,s.P,slope((c6.xy*2.-1.)*1.2,u6*.5)); s.ao*=c6.a; float b=smoothstep(.300,.306,y)*smoothstep(.362,.356,y); vec4 e=texture(tBand,vec2(vT.x*3.2,(y-.302)/.056)); float k=b*(.25+.75*e.r); s.alb=mix(s.alb,vec3(.50,.50,.49),k*.8); s.metal=k*.55; s.rough=mix(s.rough,.36,k);
    vec2 h=vec2(abs(vB.x)-.085,vB.z-.055); float tp=smoothstep(.0,.02,N.y)*smoothstep(.09,.06,length(h*vec2(1.6,1.)))*smoothstep(.2,.5,vBN.y); float d=texture(tDam,h*5.+.5).r*tp; s.alb=mix(s.alb,vec3(.42,.42,.42),d*.6); s.metal=max(s.metal,d*.5); }
  else if(id==8){ float u=vT.x,z=vT.y,a=abs(u); float mid=smoothstep(.27,.24,a)*smoothstep(1.10,.98,z); float n=vnoise(vec3(u*30.,z*3.,1.)); float hd=vnoise(vec3(z*16.,u*3.,4.))*.5+vnoise(vec3(z*47.,u*6.,2.))*.3; float edge=smoothstep(.70+.14*hd,.84+.14*hd,a); // 刃纹
    float br=vnoise(vec3(u*260.,z*5.,0.))*.6+vnoise(vec3(u*900.,z*9.,3.))*.4; vec4 g=texture(tBand,vec2(z*2.6,u/.50*.96+.5)); float gr=mid*smoothstep(.25,.75,g.r);
    s.alb=mix(vec3(.44,.47,.49),vec3(.66,.69,.71),edge)*(.86+.22*br); s.alb=mix(s.alb,vec3(.30,.32,.33),mid*.65); s.alb=mix(s.alb,vec3(.055,.075,.08),gr); s.metal=1.; s.rough=mix(.27,.16,edge)+.09*br+.12*mid; s.N=normalize(N+vec3(br-.5,0.,0.)*.035);
    float st=0.; for(int i=0;i<7;i++){ float fi=float(i); vec2 c=vec2(sin(fi*1.9)*.10,-.18+fi*.17); float d=length((vec2(u,z)-c)*vec2(.056,1.)); st+=smoothstep(.0065,.0045,d)-.6*smoothstep(.0035,.002,d); }  // 北斗七星
    float fl=.75+.25*sin(z*5.-uTime*1.8+n*3.); vec3 q=vec3(.30,.85,1.); float k=uGlow.w; s.emi+=q*k*(gr*.42*fl+st*mid*1.1+pow(a,12.)*.55*fl); s.emi+=vec3(.75,.95,1.)*uCharge*(pow(a,8.)*2.5+gr*2.5); }
  else if(id==9){ s.alb=vec3(.50,.47,.43)*.62; s.rough=.85; }
  else if(id==10){ s.alb=vec3(.024,.022,.030)*(.5+ao); s.rough=.62; s.sheen=.15; }
  else { float hgt=vI.z, n=fbm(vB*46.), gt=vnoise(vB*260.), c=smoothstep(.15,.75,hgt)*smoothstep(.35,.8,ao+.2*n); vec3 lo=mix(vec3(.050,.040,.030),vec3(.040,.075,.065),smoothstep(.42,.62,n)), hi=mix(vec3(.50,.40,.25),vec3(.74,.66,.50),smoothstep(.6,1.,hgt)); s.alb=mix(lo,hi*(.8+.35*n),c); s.metal=mix(.45,1.,c); s.rough=mix(.68,.27,c)+.14*(gt-.5); s.ao*=mix(.55,1.,hgt); s.emi+=vec3(.25,.75,.9)*uGlow.w*.02*(1.-c); }
  if(id!=8) s.N=toV(s.N,s.V); s.emi+=(fill(s.N,s.V,s.alb*(1.-.5*s.metal))*(id==0?1.8:1.)+sil(s.N,s.V,s.P,s.alb*(1.-.6*s.metal)))*s.ao;
}` });
}
// 布：aG=(列,行,起点,列数) aI=(行数,是否环,种类,随机) aE=(左边距,右边距,底边距,沿长)
const BSP = /* glsl */`
uniform sampler2D tPart; uniform vec3 uRoot, uRootP;
vec3 px(int i,int lay){ return texelFetch(tPart,ivec2(i&63,(i>>6)+lay*64),0).xyz; }
vec4 bw(float t){ float s=1.-t; return vec4(s*s*s,3.*t*t*t-6.*t*t+4.,3.*s*s*s-6.*s*s+4.,t*t*t)/6.; }
vec4 bd(float t){ float s=1.-t; return vec4(-s*s,3.*t*t-4.*t,-3.*s*s+4.*s,t*t)*.5; }
void fold(int c,int n,inout vec4 w,out ivec4 ix){ ix=ivec4(c-1,c,c+1,c+2); if(c==0){ w.y+=2.*w.x; w.z-=w.x; w.x=0.; ix.x=0; } if(c+2>=n){ w.z+=2.*w.w; w.y-=w.w; w.w=0.; ix.w=n-1; } ix=clamp(ix,0,n-1); }
`;
export function clothMat(mat, un) {
  return mat({ uniforms: un, two: true, vert: BSP + /* glsl */`
in vec4 aG, aI, aE; in vec3 aM, aF; uniform sampler2D tDrape; uniform float uWindT; out vec4 vE; out vec4 vK; out vec2 vMt; out vec3 vF; // aF=(褶深,褶坐标 u,褶坐标 v) aM=(横,竖,每格宽)
void vtx(out vec3 P,out vec3 Q,out vec3 N){ int cols=int(aG.w),rows=int(aI.x),b=int(aG.z); bool wr=aI.y>.5; float cf=aG.x,rf=aG.y; int c=int(floor(cf)),r=min(int(floor(rf)),rows-2); if(!wr) c=min(c,cols-2); float tc=cf-float(c),tr=rf-float(r);
  vec4 wc=bw(tc),dc=bd(tc),wrr=bw(tr),dr=bd(tr); ivec4 ic,id2,ir,ir2; if(wr){ ic=(ivec4(c-1,c,c+1,c+2)+cols)%cols; } else { fold(c,cols,wc,ic); fold(c,cols,dc,id2); } fold(r,rows,wrr,ir); fold(r,rows,dr,ir2);
  vec3 p=vec3(0.),q=vec3(0.),du=vec3(0.),dv=vec3(0.); for(int j=0;j<4;j++) for(int i=0;i<4;i++){ int k=b+ir[j]*cols+ic[i]; vec3 x=px(k,0); p+=x*wc[i]*wrr[j]; du+=x*dc[i]*wrr[j]; dv+=x*wc[i]*dr[j];
#ifndef DEPTH_PASS
    q+=px(k,1)*wc[i]*wrr[j];
#endif
  }
  vec3 n=cross(du,dv); n/=length(n)+1e-9; float cm=sat(1.-length(du)/max(aM.z,1e-4)),rk=rf/float(rows-1); N=n;
  // 垂褶：布被挤得越紧褶越深；风在褶上走，深浅跟着一起一伏
  float A=aF.x*(.55+1.6*cm)*(.82+.30*sin(rk*5.-uWindT*3.1+aI.w*40.)*rk); if(A>0.){ float h=(textureLod(tDrape,aF.yz,1.5).b*.032-(aI.z>.5&&aI.z<1.5?.018:.003))*A; p+=n*h; q+=n*h; }
  // 发带：细网格算不出的那几道波，沿带子一节一节往后跑，越到尾巴荡得越开
  if(aI.z>2.5&&aI.z<3.5){ float s1=aE.w-aE.z,k1=rk*rk*.75+rk*.25,a=s1*5.2-uWindT*3.4+aI.w*30.,b=s1*8.3-uWindT*4.6+aI.w*17.; vec3 t=normalize(dv+1e-6),bi=normalize(cross(t,n)); float h=(sin(a)*.070+sin(b)*.030)*k1,g=(cos(a)*.070*5.2+cos(b)*.030*8.3)*k1,e=sin(s1*3.7-uWindT*2.6+aI.w*50.)*.075*k1; p+=n*h+bi*e; q+=n*h+bi*e; N=normalize(n-t*g); }
  P=p+uRoot; Q=q+uRootP; vE=aE; vK=vec4(aI.z,aI.w,cm,rk); vMt=aM.xy; vF=vec3(aF.yz,A); }`,
    frag: THIN + /* glsl */`
in vec4 vE; in vec4 vK; in vec2 vMt; in vec3 vF;
void shade(inout Surf s){ int kd=int(vK.x+.5); vec3 N=s.N; bool red=kd==1||kd==3,big=kd<3; float sd=vK.y,cm=vK.z,sg=gl_FrontFacing?1.:-1.; vec2 m=vMt;
  vec4 d=texture(tDrape,vF.xy),c=texture(tCrease,m/.6+sd*vec2(3.1,1.7)); float kc=(kd==0?.95:kd==1?.75:kd==2?1.15:.35)*(1.+1.6*cm);
  vec2 dh=slope((d.xy*2.-1.)*3.*vF.z,vF.xy)+slope((c.xy*2.-1.)*1.2*kc,m); float dep=sat(vF.z*1.15),fr=gl_FrontFacing?d.a:sat(1.25-d.b*1.6),fz=smoothstep(2.,6.,length(s.P-uCam)),cav=mix(1.,fr,big?dep:0.)*mix(1.,c.a,.8); cav=pow(cav,1.+.9*fz); dh*=1.+.5*fz; /* 远看细褶会糊平，把大褶的明暗加重补回来 */
  float dm=texture(tDam,m*(red?3.4:2.45)+sd*vec2(.37,.71)).r, slub=vnoise(vec3(m.x*420.,m.y*26.,sd*9.))+vnoise(vec3(m.x*26.,m.y*420.,sd*9.+4.));
  vec3 al=red?(kd==3?vec3(.44,.020,.014):vec3(.190,.0125,.0105)):kd==4?vec3(.24,.014,.011):vec3(.62,.605,.585); float wh=weave(m+sd*3.,sd*9.); dh+=vec2(dFdx(wh),dFdy(wh)); s.alb=al*(.94+.06*slub)*(1.+wh*1100.); s.rough=red?.62:.80; s.sheen=red?.12:.10;
  s.alb*=red?1.+.30*dm:1.-.09*dm; s.rough=mix(s.rough,red?.40:.55,dm*.8);
  float e=min(min(vE.x,vE.y),vE.z); bool hem=vE.z<min(vE.x,vE.y); float along=hem?m.x:m.y; float wd=kd==0?.052:kd==2?.056:kd==1?.020:.006;
  if(big){ float v=(e-.007)/(wd-.007); if(v>0.&&v<1.){ vec2 u=vec2(along/(wd*4.),v); float g=texture(tBand,u).r; vec2 gg=vec2(texture(tBand,u+vec2(.004,0.)).r-g,texture(tBand,u+vec2(0.,.016)).r-g)*vec2(250.,62.); dh+=slope(gg*.0011,u);
      float bg=smoothstep(0.,.05,v)*smoothstep(1.,.95,v); if(red){ s.alb=mix(s.alb,vec3(.46,.24,.10),g*.6); s.metal=g*.4; s.rough=mix(s.rough,.42,g); } else { s.alb=mix(s.alb*mix(vec3(1.),vec3(.56,.565,.575),bg),vec3(.70,.70,.70),g*.9); s.metal=g*.25; s.rough=mix(.72,.36,g); } } }
  float pw=kd==3?.0028:.0062, lip=0.; if(e<pw){ float t=e/pw*2.-1.; lip=1.-t*t; dh+=slope(vec2(-t*.0030/pw*1.6,0.),vec2(e,0.)); vec3 pc=kd==3?vec3(.52,.05,.03):kd==1?vec3(.40,.03,.02):kd==4?vec3(.34,.03,.02):vec3(.76,.75,.73); s.alb=mix(s.alb,pc,smoothstep(1.,.5,t)); s.metal=0.; s.rough=.5; }   // 卷边：一道亮线
  s.N=toV(dent(N,s.P,dh*sg),s.V); s.ao=cav*mix(.55,1.,smoothstep(.0,.12,kd<2?vK.w:1.)); s.alb*=mix(red?vec3(.36):vec3(.52,.53,.55),vec3(1.),cav);
  float edge=smoothstep(.05,.0,e); vec3 th=red?vec3(.34,.012,.008):kd==4?vec3(.20,.01,.007):vec3(.60,.545,.475); float md=(1.-.30*dm)*(1.+.7*edge)*mix(.45,1.,cav); s.emi+=thin(s,th*md*(1.-s.metal)); s.tran=th*.14*(1.-s.metal)*md;
  s.emi+=(fill(s.N,s.V,s.alb*(1.-.5*s.metal))*(1.+.35*lip)+sil(s.N,s.V,s.P,s.alb))*s.ao*mix(.4,1.,s.ao); 
}` });
}
// 发丝/穗子：每股一个实例。aA=(引导线 a,b,c 起点, 节数) aB=(权重b,权重c,长度比,宽) aC=(根部偏移xyz,随机) aD=(簇偏移xyz,种类)
const RIB = /* glsl */`
float pxw(vec3 P){ return length(P-uCam)*2./(uRes.y*projectionMatrix[1][1]); }
void ribbon(inout vec3 P,vec3 T,float side,float w,out vec3 N,out vec3 S){
#ifdef DEPTH_PASS
  vec3 V=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); w*=1.5;
#else
  vec3 V=normalize(uCam-P); float px1=pxw(P); w=max(w,px1*.80)*smoothstep(.16,.34,w/px1); // 细到画不出的那截收掉，交给半透明细丝
#endif
  S=normalize(cross(T,V)+1e-5); P+=S*side*w*.5; N=normalize(cross(S,T)); if(dot(N,V)<0.) N=-N; }
`;
const HAIRF = () => THIN + HAIRL + /* glsl */`
in vec4 vH; in vec3 vTg, vSd, vBk; in float vEdge;
void shade(inout Surf s){ float t=vH.x,rd=vH.y; int kd=int(vH.z+.5); float u=vEdge; vec3 T=normalize(vTg); float st=vnoise(vec3((u*1.7+rd*37.)*2.6,rd*91.,t*5.));
  if(kd==1){ s.alb=mix(vec3(.24,.008,.006),vec3(.46,.024,.016),st*.6+rd*.4); s.rough=.55; s.sheen=.3; s.N=normalize(s.N+vSd*u*.6); s.ao=.55+.45*st; s.tran=s.alb*.3; s.emi+=fill(s.N,s.V,s.alb)*s.ao; return; }
  if(kd==2){ s.alb=vec3(.38,.018,.012)*(.7+.5*smoothstep(-.4,.6,sin(t*260.+u*2.4))); s.rough=.55; s.sheen=.2; s.N=normalize(s.N+vSd*u*1.1); s.ao=.8; s.emi+=fill(s.N,s.V,s.alb)*s.ao; return; }
  if(kd==3){ s.alb=vec3(.016,.010,.008); s.rough=.55; s.ao=.7; return; } // 睫毛
  // 黑发：几乎不反光，只有顺着发丝的两道高光和逆光时最外层的一圈亮边
  float oc=smoothstep(.10,1.,vH.w),r1=fract(rd*17.3); vec3 bk=normalize(vBk+1e-5),Nb=normalize(bk+s.N*.35+vSd*u*.35),c=hcol(rd)*(.55+.8*st); float jt=(st-.5)*.14+(r1-.5)*.26; s.N=toV(Nb,s.V); s.alb=c*.4; s.metal=1.; s.rough=1.; s.ao=mix(.14,1.,oc);
  float sh=keyShadow(s.P+uKeyDir*.03,Nb,ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.)),4); s.emi+=hairLit(T,Nb,bk,s.V,s.P,c,jt,oc,sh)*s.ao; }`;
// 发色：多数近黑，少数偏褐的亮丝夹在里面
const HAIRL = /* glsl */`
vec3 hcol(float rd){ float a=fract(rd*17.3),b=fract(rd*5.1); return mix(vec3(.0060,.0046,.0044),vec3(.021,.0145,.0118),b*b)+vec3(.050,.037,.031)*pow(a,7.); }
vec3 hairLit(vec3 T,vec3 N,vec3 bk,vec3 V,vec3 P,vec3 c,float jt,float oc,float sh){ vec3 k=vec3(.045)+c*.8; float rim=pow(1.-abs(dot(bk,V)),3.)*oc*oc; vec3 r=(hspec(T,uKeyDir,V,c,jt)*sat(dot(N,uKeyDir)*.7+.3)+k*rim*pow(sat(dot(-V,uKeyDir)*.6+.4),3.))*uKeyCol*sh;
  if(uEyeP.z>0.){ float ek=eyeCone(P); if(ek>0.){ vec3 L=normalize(uEyePos-P); r+=(hspec(T,L,V,c,jt)*sat(dot(N,L)*.7+.3)+k*rim*pow(sat(dot(-V,L)*.6+.4),3.))*uEyeCol*ek*eyeShadow(P,N,.5,1); } }
  // 身边的灯：灯笼、剑光、分镜补的轮廓光
  for(int i=0;i<8;i++){ if(uPt[i].w<=0.) continue; vec3 v=uPt[i].xyz-P; float d2=dot(v,v),R2=uPt[i].w*uPt[i].w,f=sat(1.-d2*d2/(R2*R2)); if(f<=0.) continue; vec3 L=v/sqrt(d2); r+=(hspec(T,L,V,c,jt)*sat(dot(N,L)*.7+.3)+k*rim*pow(sat(dot(-V,L)*.6+.4),3.))*uPtC[i]*f*f/(d2/R2*24.+1.); }
  // 天光：头顶一道柔的，镜头侧上方一道更弱的，让发束分得开
  vec3 sky=uAmbUp*1.5+lum(uKeyCol)*vec3(.010,.011,.013),L1=normalize(vec3(0.,1.,0.)+V*.45),L2=normalize(V+vec3(0.,.35,0.)+normalize(cross(V,vec3(0.,1.,0.))+1e-4)*.9);
  // 远看黑发会融进夜山：越远，最外圈那道月光越实，头的轮廓才立得住
  float fz=smoothstep(1.8,5.5,length(P-uCam)),rm=pow(1.-abs(dot(bk,V)),mix(3.,2.6,fz))*oc*(.55+.45*bk.y); vec3 rl=uAmbUp*1.6+lum(uKeyCol)*vec3(.030,.034,.042); float ll=lum(rl); r+=mix(vec3(ll),rl,.6)/(1.+ll*4.)*rm*mix(.06,.24+.85*dusk(),fz)*(.35+2.4*(c.x-.005)/.02);
  return r+(hspec(T,L1,V,c,jt)*2.*sat(dot(N,L1)*.7+.3)+hspec(T,L2,V,c,jt)*1.2+c*(.35+.65*sat(N.y*.5+.5))*.8)*sky; }
`;
const STR = /* glsl */`
in vec4 aA, aB, aC, aD; uniform vec4 uHeadQ; uniform float uWindT;
vec3 qr(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void crv(float n,int lay,out vec3 p,out vec3 d){ int N=int(aA.w),i=min(int(n),N-2); float t=n-float(i); vec4 w=bw(t),e=bd(t); ivec4 ix,iy; fold(i,N,w,ix); fold(i,N,e,iy); vec3 g=vec3(1.-aB.x-aB.y,aB.x,aB.y); p=d=vec3(0.); for(int k=0;k<4;k++){ vec3 x=g.x*px(int(aA.x)+ix[k],lay)+g.y*px(int(aA.y)+ix[k],lay)+g.z*px(int(aA.z)+ix[k],lay); p+=x*w[k]; d+=x*e[k]; } }
// 一根发丝：中心线 p、切线 T、相对引导线的偏移 of、宽 w
void strand(float t,out vec3 p,out vec3 T,out vec3 of,out float w){ vec3 d; crv(t*aB.z*(aA.w-1.),0,p,d); T=normalize(d+1e-6); w=aB.w; float sd=(fract(aD.w+.5)-.5)/.45,ph=sd*6.2832; vec3 a=normalize(cross(T,vec3(.31,.2,.9))),b=cross(T,a); float am=.062*t*t*t+.020*t*t+.006*t,k1=t*(3.6+3.6*fract(sd*7.3));
  of=qr(uHeadQ,aD.xyz)*(.75+.35*smoothstep(0.,.4,t))*(1.-.86*smoothstep(.25,1.05,t))+qr(uHeadQ,aC.xyz)*(1.-.88*smoothstep(.2,1.,t))*smoothstep(-.1,.12,t); // 越往下，缕和缕分得越开，每缕自己收成尖
  of+=(a*sin(k1+ph+aC.w*.5-uWindT*2.1)+b*cos(k1*.83+ph*2.+aC.w*.4-uWindT*1.7))*am*(.45+fract(sd*13.7)*1.1); w*=(.55+.45*smoothstep(0.,.1,t))*(1.-smoothstep(.45,1.,t)*.85); }
vec3 sheet(vec3 T,vec3 of){ vec3 b=of-T*dot(of,T); return normalize(cross(qr(uHeadQ,vec3(1.,0.,0.)),T)*.85+b/(length(b)+.004)*.75); } // 整片头发朝外的方向
`;
export function strandMat(mat, un) {
  return mat({ uniforms: un, side: THREE.DoubleSide, vert: BSP + RIB + STR + /* glsl */`
out vec4 vH; out vec3 vTg, vSd, vBk; out float vEdge;
void vtx(out vec3 P,out vec3 Q,out vec3 N){ float t=position.y; int kd=int(aD.w+.5); vec3 p,T,of,q,dq; float w; if(kd==0) strand(t,p,T,of,w); else { vec3 d; crv(t*aB.z*(aA.w-1.),0,p,d); T=normalize(d+1e-6); of=vec3(0.); w=aB.w; }
  if(kd==1){ float k=smoothstep(0.,.16,t); vec3 a=normalize(cross(T,vec3(.9,.1,.3))),b=cross(T,a); of=(a*aC.x+b*aC.y)*(.55+.45*k+.7*t*t)+(a*sin(t*7.+aC.w*40.-uWindT*2.5)+b*cos(t*6.+aC.w*70.))*.004*t; w*=1.-.4*t; }
  P=p+of+uRoot; Q=P;
#ifndef DEPTH_PASS
  crv(t*aB.z*(aA.w-1.),1,q,dq); Q=q+of+uRootP;
#endif
  vec3 S,P0=P; ribbon(P,T,position.x*2.,w,N,S); Q+=P-P0; vTg=T; vSd=S; vEdge=position.x*2.; vBk=kd==0?sheet(T,of):vec3(0.); vec3 b=of-T*dot(of,T); vH=vec4(t,aC.w,aD.w,kd==0?sat(length(b)/.022+t*.5):t*40.); }`,
    frag: HAIRF() });
}
// 发梢和碎发：半透明细丝，不到一像素宽的按覆盖率变淡，轮廓才是丝而不是锯齿
export function wispMat(glow, un) {
  return glow({ uniforms: un, blend: 'alpha', light: true, vert: BSP + RIB + STR + /* glsl */`
out vec4 vH; out vec3 vTg, vBk, vP; out float vEdge, vZ;
void main(){ float t=position.y; vec3 p,T,of,N,S; float w; strand(t,p,T,of,w); vec3 P=p+of+uRoot; float px1=pxw(P),W=max(w,px1*1.35); vec3 V=normalize(uCam-P); S=normalize(cross(T,V)+1e-5); P+=S*position.x*W; vP=P; vTg=T; vBk=sheet(T,of); vEdge=position.x*2.; vH=vec4(t,aC.w,min(w/W,1.)*smoothstep(0.,.18,t)*smoothstep(1.,.86,t),0.); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); vZ=gl_Position.w; }`,
    frag: THIN + HAIRL + /* glsl */`
in vec4 vH; in vec3 vTg, vBk, vP; in float vEdge, vZ;
void main(){ float a=vH.z*(1.-vEdge*vEdge)*1.3; a*=occl(vZ,.03); if(a<.004) discard; vec3 V=normalize(uCam-vP),T=normalize(vTg),b=normalize(vBk); float rd=vH.y; vec3 c=hcol(rd); o=vec4(hairLit(T,b,b,V,vP,c,(fract(rd*17.3)-.5)*.3,.55,keyShadow(vP+uKeyDir*.05,b,.5,1))*.8,1.)*sat(a); }` });
}
// 头皮与发髻上的静态发丝：点存在贴图里，跟着头骨走
export function scalpMat(mat, un) {
  return mat({ uniforms: un, side: THREE.DoubleSide, vert: BSP + RIB + /* glsl */`
in vec4 aS; uniform sampler2D tStr, tBone; uniform float uHead, uK; out vec4 vH; out vec3 vTg, vSd, vBk; out float vEdge;
void vtx(out vec3 P,out vec3 Q,out vec3 N){ float t=position.y,n=t*(uK-1.); int i=min(int(n),int(uK)-2); vec4 w=bw(n-float(i)),e=bd(n-float(i)); ivec4 ix,iy; fold(i,int(uK),w,ix); fold(i,int(uK),e,iy); vec3 p=vec3(0.),d=vec3(0.); for(int k=0;k<4;k++){ vec3 x=texelFetch(tStr,ivec2(ix[k],int(aS.x)),0).xyz; p+=x*w[k]; d+=x*e[k]; }
  bool lash=aS.z>2.5&&aS.z<4.5; int h=int(uHead)*3; vec4 a=texelFetch(tBone,ivec2(h,0),0),b=texelFetch(tBone,ivec2(h+1,0),0),c=texelFetch(tBone,ivec2(h+2,0),0); vec4 q=vec4(p,1.); P=vec3(dot(a,q),dot(b,q),dot(c,q))+uRoot; Q=P; vec3 T=normalize(vec3(dot(a.xyz,d),dot(b.xyz,d),dot(c.xyz,d))); vec3 o=p-vec3(0.,1.607,.004); if(aS.z>1.5&&aS.z<2.5) o=p-vec3(0.,1.7155,-.034); vec3 bk=vec3(dot(a.xyz,o),dot(b.xyz,o),dot(c.xyz,o));
#ifndef DEPTH_PASS
  a=texelFetch(tBone,ivec2(h,1),0); b=texelFetch(tBone,ivec2(h+1,1),0); c=texelFetch(tBone,ivec2(h+2,1),0); Q=vec3(dot(a,q),dot(b,q),dot(c,q))+uRootP;
#endif
  vec3 S,P0=P; float wd=aS.w*(lash?1.-.85*t*t:(aS.z>4.5?smoothstep(1.,.45,t):1.)*(.12+.88*smoothstep(0.,.22,t))); ribbon(P,T,position.x*2.,wd,N,S); Q+=P-P0; vTg=T; vSd=S; vBk=normalize(bk); vEdge=position.x*2.; vH=vec4(t*.5,aS.y,lash?3.:0.,.75+.25*fract(aS.y*7.)); }`,
    frag: HAIRF() });
}
// 剑光：沿剑身一层薄晕，疾飞时往后拖出细长的光尾。position=(横,沿剑 0..1,层)
export function auraMat(glow, un) {
  return glow({ uniforms: un, vert: /* glsl */`
uniform sampler2D tBone; uniform vec3 uRoot; uniform float uBlade, uBoost; out vec3 vQ; out float vZ;
void main(){ int h=int(uBlade)*3; vec4 a=texelFetch(tBone,ivec2(h,0),0),b=texelFetch(tBone,ivec2(h+1,0),0),c=texelFetch(tBone,ivec2(h+2,0),0); float t=position.y, k=position.z; float z=k<.5?mix(-.62,1.72,t):mix(1.2,-1.2-6.5*uBoost,t); vec4 q=vec4(k<.5?0.:(k<1.5?-.05:.05),-.01,z,1.); vec3 P=vec3(dot(a,q),dot(b,q),dot(c,q))+uRoot; vec3 T=vec3(a.z,b.z,c.z); vec3 S=normalize(cross(T,uCam-P)+1e-5); float w=k<.5?.17:.012+.030*t; P+=S*position.x*w; vQ=vec3(position.x,t,k); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); vZ=gl_Position.w; }`,
    frag: /* glsl */`uniform vec4 uGlow; uniform float uBoost, uCharge; in vec3 vQ; in float vZ;
void main(){ float x=vQ.x,t=vQ.y; float g; if(vQ.z<.5){ g=(exp(-x*x*9.)*.07+exp(-x*x*60.)*.06)*smoothstep(0.,.12,t)*smoothstep(1.,.90,t)*(1.+3.*uCharge); } else { float n=vnoise(vec3(t*9.+uTime*16.,vQ.z*7.,1.)); g=exp(-x*x*7.)*pow(1.-t,2.2)*smoothstep(0.,.3,t)*uBoost*(.10+.34*n*n); } o=vec4(vec3(.28,.80,1.)*g*uGlow.w*occl(vZ,.25),0.); }` });
}
