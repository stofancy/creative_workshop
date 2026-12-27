// 烛龙的头：青铜鎏金纵目面具、额上的太阳、鬃毛、长须、镇龙钉。形体与贴图由 build/head*.py 雕出
import * as THREE from 'three';
const V3 = THREE.Vector3, M4 = THREE.Matrix4, f = v => ({ value: v }), cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); }, mixv = (a, b, t) => a + (b - a) * t, h1 = n => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
const HN = 6, HD = .1, WN = 30, CN = 9; // 鬃毛记几段转头历史、间隔；须节点数；垂链环数

// ───────── 共用：随件运动、太阳之眼的光
const VTX = /* glsl */`
uniform mat4 uPM; out vec3 vO;
void put(vec3 p,vec3 n,out vec3 P,out vec3 Q,out vec3 N){ vO=p; P=(modelMatrix*vec4(p,1.)).xyz; Q=(uPM*vec4(p,1.)).xyz; N=normalize(mat3(modelMatrix)*n); }
`;
const EYE = /* glsl */`
uniform vec3 uSunP, uSunC; uniform vec4 uMood; uniform float uStone; // 眼位置、辐照强度；rage calm throat 开度；石皮
float shell(float D){ return uStone<.001?-1.:D-(1.-uStone)*1.36+.14; } // >0 还蒙着石皮。D：离脸中央多远 0..1，加上碎块的随机
vec3 rock(float a,float b,float moss){ return mix(vec3(.19,.175,.155)*(.45+.75*a)*(.75+.5*b),vec3(.075,.095,.045)*(.5+1.*a),moss); }
vec3 heat(float x){ return x<.5?mix(vec3(.22,.012,.0),vec3(1.5,.22,.012),x*2.):mix(vec3(1.5,.22,.012),vec3(4.5,2.1,.62),x*2.-1.); }
void sunLit(inout Surf s,float vis){ vec3 v=uSunP-s.P; float d2=dot(v,v),d=sqrt(d2); if(vis<=.002||uSunC.x<=.001) return; float r=s.rough; s.rough=min(sqrt(r*r+5./d),1.); vec3 f0=mix(vec3(.04),s.alb,s.metal);
  vec3 c=brdf(s,v/d,f0); s.rough=r; s.emi+=c*uSunC*vis/(d2+30.); }
`;
const CORONA = /* glsl */`
uniform vec3 uSunN; // 日冕：眼前一团亮光，没有硬影，把整张脸托起来
void coronaLit(inout Surf s,float k){ if(uMood.w<.01) return; vec3 v=uSunP+uSunN*30.-s.P; float d2=dot(v,v); s.emi+=k*brdf(s,v/sqrt(d2),mix(vec3(.04),s.alb,s.metal))*uSunC*.0011*uMood.w*mix(.45,1.,s.ao)/(d2*2.7e-4+1.); }
`;
// 环境：引擎只给了天空的底色。金属要亮，得让它照见身前这片被月光（日光）打亮的云海和天边
const ENV = /* glsl */`
vec3 seaEnv(vec3 R,float rough){ float w=.10+rough*.45; vec2 k=normalize(uKeyDir.xz+1e-4),q=normalize(R.xz+1e-4); float back=.62-.38*dot(k,q); // 背着光看过去的云是亮的
  float sea=smoothstep(w,-w,R.y+.06), hz=exp(-pow((R.y-.03)/(.09+rough*.32),2.)); vec3 c=uKeyCol*(.045+.13*back)*sat(uKeyDir.y*1.6+.12)+uAmbDown*.35;
  float n=.72+.56*sin(R.x*9.+sin(R.z*7.+1.)*2.)*sin(R.y*17.+R.x*5.)*(1.-rough); return c*(sea*n*.95+hz*.75); }
void envLit(inout Surf s,float k){ vec3 R=reflect(-s.V,s.N); float nv=sat(dot(s.N,s.V)); vec3 f0=mix(vec3(.04),s.alb,s.metal), F=f0+(max(vec3(1.-s.rough),f0)-f0)*pow(1.-nv,5.); s.emi+=k*s.ao*(seaEnv(R,s.rough)*F*(1.-.35*s.rough)+seaEnv(s.N,1.)*s.alb*(1.-s.metal)*1.9); }
`;
// ───────── 青铜
const TRI = /* glsl */`
uniform sampler2D tD0,tD1;
void tri(vec3 p,vec3 n,out vec4 d,out vec4 e,out vec3 dn){ vec3 w=pow(abs(n),vec3(5.)); w/=w.x+w.y+w.z; vec4 a=texture(tD1,p.zy),b=texture(tD1,p.xz),c=texture(tD1,p.xy); d=texture(tD0,p.zy)*w.x+texture(tD0,p.xz)*w.y+texture(tD0,p.xy)*w.z; e=a*w.x+b*w.y+c*w.z; a.xy-=.5; b.xy-=.5; c.xy-=.5; dn=vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z; }
`;
const BRONZE = EYE + CORONA + ENV + TRI + /* glsl */`
in vec3 vO; in vec2 vT; uniform sampler2D tA,tB; uniform mat3 uNM; uniform float uKind; uniform vec4 uPull; uniform vec3 uNailO; // 0 面具 1 角 2 铁；拔出多少 往里收的相位 亮度 抖
void shade(inout Surf s){ vec3 gN=s.N;
  vec4 a=texture(tA,vT),b=texture(tB,vT); vec3 no=a.xyz*2.-1.; float nl=clamp(length(no),.3,1.); no/=nl; vec4 d,e; vec3 dn; tri(vO/11.,no,d,e,dn); vec4 big=texture(tD0,vec2(vO.x+vO.z*.6,vO.y*.8-vO.z*.35)*.0137+.37), stk=texture(tD0,vec2((vO.x+vO.z)*.045,vO.y*.0062));
  float cav=a.a, edge=b.r, up=normalize(uNM*no).y, crk=b.a; float px=length(fwidth(vO)); float near=sat(1.4-px*3.);
  // 棕黑的底、磨亮的棱、青绿的锈、缝里的黑
  float ed=smoothstep(.55,.76,edge+(d.a-.5)*.22), pat=big.b*.50+d.b*.50; vec3 kt=uKeyCol/max(lum(uKeyCol),1e-3), ad=mix(vec3(1.),1./max(kt,.25),.42); /* 月光太蓝、朝阳太橙，铜色往回找一点 */ float gr=smoothstep(.30,.62,pat+(.72-cav)*.35-ed*.45+up*.06+(d.a-.5)*.18), mal=smoothstep(.54,.76,pat*.55+stk.b*.45+(.8-cav)*.3+(d.a-.5)*.22);
  vec3 brown=mix(vec3(.060,.042,.026),vec3(.165,.112,.062),d.a*.6+big.a*.4), alb=brown; float me=.70, ro=.54+.18*(d.a-.5);
  float wr=ed*smoothstep(.70,.86,edge+(d.b-.5)*.30); alb=mix(alb,mix(vec3(.30,.190,.085),vec3(.86,.53,.17),wr),ed); ro=mix(ro,mix(.44,.30,wr),ed); me=mix(me,1.,ed); /* 棱上先露铜，再磨出金 */
  float cr=smoothstep(.35,.75,stk.b*.5+big.r*.5+(d.b-.5)*.5); vec3 ver=mix(vec3(.030,.050,.036),vec3(.115,.165,.108),d.a*.55+d.b*.45); ver=mix(ver,mix(vec3(.105,.098,.072),vec3(.060,.052,.038),d.a),cr*.65); ver=mix(ver,mix(vec3(.115,.225,.145),vec3(.265,.345,.232),d.a*d.a),mal*.85*(1.-.45*cr)); alb=mix(alb,ver,gr*.92); ro=mix(ro,.76+.18*d.a,gr); me=mix(me,.16,gr); // 灰绿的老锈，夹着土黄的硬壳，零星几点翠
  if(uKind>.5&&uKind<1.5){ float g=smoothstep(.3,.75,pat+(cav-.7)*.5); alb=mix(vec3(.040,.024,.015),vec3(.185,.115,.062),g*.75+.25*d.a)*(.7+.5*edge); alb=mix(alb,vec3(.10,.125,.10),mal*.45); ro=.62-.12*ed+.12*(d.a-.5); me=.35; }
  if(uKind>1.5){ alb=mix(vec3(.028,.027,.030),vec3(.10,.095,.095),ed*.8+.2*d.a); float ru=smoothstep(.5,.85,pat+(.75-cav)*.4); alb=mix(alb,vec3(.105,.036,.014)*(.6+.7*d.a),ru*.75); ro=mix(.42,.86,ru)+.1*(d.a-.5); me=mix(.95,.25,ru); }
  float pit=e.b*near, ck=e.a*gr; alb*=1.-.55*pit; alb*=1.-.45*ck*near; no=normalize(no-dn*(.62*near+.10)*(1.-.35*ed)*(uKind>1.5?.6:1.)); // 细部法线
  // 金箔：整片整片地掉，边是碎的；天亮时重新长回来
  float pot=b.g; float keep=d.r*.80+big.r*.20; float cal=uMood.y; float gl=smoothstep(-.035-px*.12,.035+px*.12,pot*(1.+.35*cal*smoothstep(.26,.5,pot))+(edge-.5)*.34*step(.02,pot)+cal*.24*smoothstep(.26,.5,pot)-(cav<.5?(.5-cav)*.5:0.)-keep*1.02-.06); if(uKind>1.5) gl=0.;
  float bd=smoothstep(.0,.16,d.g); vec3 au=mix(vec3(.80,.345,.050),vec3(1.,.545,.135),d.a*.5+big.b*.5); au*=mix(.35,1.,bd)*mix(.6,1.,smoothstep(.25,.75,cav)); au=mix(au,au*vec3(.72,.62,.5),stk.a*.35);
  alb=mix(alb,au,gl); ro=mix(ro,mix(.40,.25,bd)+.16*d.a-.04*cal,gl); me=mix(me,1.,gl); no=normalize(mix(no,normalize(no-dn*.45*near),gl));
  if(uKind<.5){ float top=smoothstep(.45,.9,no.y)*smoothstep(48.,53.,vO.y); alb=mix(alb,mix(vec3(.15,.068,.030),vec3(.085,.185,.130),smoothstep(.35,.65,pat))*(.6+.7*d.a),top*.62*(1.-gl)*(1.-.6*ed)); ro=mix(ro,max(ro,.80),top*(1.-gl)); me*=1.-.6*top*(1.-gl); } // 头顶积灰生锈
  // 雨水冲下来的脏痕，缝里的黑泥
  float grime=smoothstep(.50,.17,cav+(d.a-.5)*.16), dust=smoothstep(.86,.62,cav+(d.b-.5)*.25)*(1.-grime); alb=mix(alb,vec3(.115,.100,.072)*(.6+.7*d.a),dust*.42*(1.-gl)*(1.-ed)); alb*=mix(vec3(1.),vec3(.17,.145,.115),grime*.9); ro=mix(ro,.9,grime*.8); me*=1.-.6*grime; float dr=smoothstep(.60,.90,stk.b)*smoothstep(.2,-.5,up-.2)*(1.-gl*.6); alb*=1.-.42*dr;
  alb*=ad; s.N=normalize(uNM*no); s.alb=alb; s.metal=me; s.rough=clamp(sqrt(ro*ro+(1.-nl)*.35),.12,1.); s.ao=mix(.30,1.,pow(cav,.7)); s.snow=.85;
  if(uKind<.5){ // 钉子打裂的口子：疯时透火，好了以后用金补上
    float c=smoothstep(.25,.8,crk); vec3 kin=vec3(1.,.68,.24); s.alb=mix(s.alb,mix(vec3(.01),kin,cal),c); s.metal=mix(s.metal,cal,c); s.rough=mix(s.rough,mix(.9,.24,cal),c); s.ao=mix(s.ao,mix(.25,.95,cal),c); s.emi+=heat(.35+.45*uMood.x)*c*(uMood.x*2.4*(.6+.4*sin(uTime*7.+vO.x*.6+vO.y*.4))+uMood.w*1.1)*(1.-cal); float q=length(vO-uNailO), pw=uPull.x, R=mix(62.,9.,pw), bd2=pow(.5+.5*sin(q*.42+uPull.y),5.); s.emi+=mix(vec3(2.,.10,.02),vec3(3.2,.85,.16),pw*pw)*smoothstep(.12,.7,crk)*uPull.z*(smoothstep(R,R*.5,q)*(.25+bd2*2.2)+exp(-q*.16)*1.4)*(pw*1.1+.10); }
  if(uKind>1.5){ float c=smoothstep(.06,.80,crk), p=uPull.x, z=vO.z, lv=mix(-4.5,23.,p), on=smoothstep(lv+.5,lv-1.,z)*smoothstep(.0,.03,p), fr=exp(-pow((z-lv)/1.5,2.))*smoothstep(0.,.03,p)*smoothstep(1.,.93,p); s.alb*=1.-.75*c; // 符文自根向帽一节节点着
    float br=.62+.38*sin(uTime*1.55-z*.16), k=mix(.80*br,1.9+2.4*p*p,on)+fr*3.5+uMood.x*1.2; s.emi+=mix(vec3(1.,.022,.004),vec3(1.,.050,.010),max(on*p,fr*.6))*k*c*(.10+.90*c*c); s.ao*=1.-.6*c; s.rough=mix(s.rough,.85,c);
    float th=1.-.62*smoothstep(.1,1.,p)-.12*on+(d.b-.5)*.5, ck=smoothstep(th,th+.16,b.g)*smoothstep(.12,.4,p); s.alb*=1.-.8*ck; s.emi+=mix(vec3(1.9,.40,.06),vec3(2.6,1.25,.38),b.g*p)*ck*(.55+.45*p*p); s.emi+=vec3(1.,.05,.012)*.05*p*(on+.2)*(.5+d.b); } // 缝里透金
  float cv=0.; if(uStone>.001){ float D=uKind>1.5?.30:min(length((vO-vec3(0.,24.,50.))*vec3(1.,1.,.8))/128.,1.), sv=shell(D+(big.r-.5)*.30+(d.a-.5)*.016); cv=smoothstep(-.003,.003,sv); float rim=smoothstep(.05,.0,sv), gap=smoothstep(.20,.05,big.g+(d.a-.5)*.12)*smoothstep(.30,.02,sv); /* 剥落前先沿碎块的边开裂 */
    float mo=smoothstep(.40,.78,gN.y*.50+pat*.62+(.8-cav)*.35), soil=smoothstep(.80,.25,cav+(d.b-.5)*.3)*.8; vec3 st=rock(d.a,big.b,mo); st=mix(st,vec3(.085,.070,.048)*(.6+.7*d.a),soil*.75); st*=1.-.5*e.a-.35*pit; st*=(1.-.62*smoothstep(.58,.80,stk.b+(d.a-.5)*.2))*(1.-.85*gap); // 石色、苔、积土、水痕
    s.emi*=1.-cv; s.emi+=vec3(1.,.40,.08)*(exp(-abs(sv)/.004)*.16+gap*gap*smoothstep(.16,.0,sv)*cv*.5)*smoothstep(1.,.92,uStone); s.alb=mix(s.alb*mix(1.,.35,smoothstep(-.05,0.,sv)),st*mix(1.,1.35,rim),cv); s.metal*=1.-cv; s.rough=mix(s.rough,.97,cv); s.N=normalize(mix(s.N,normalize(gN+(s.N-gN)*.38-uNM*dn*(.55+.5*rim)),cv)); s.ao=mix(s.ao,mix(.55,1.,cav),cv); }
  envLit(s,1.3*(1.-.75*cv)); sunLit(s,(uKind>1.5?.7:b.b*.75)*(1.-cv)); coronaLit(s,(uKind>.5?.4:.62)*(1.-cv)); }
`;
// ───────── 太阳：竖瞳。以瞳缝两端为焦点的椭圆坐标，光丝自然从瞳孔向外放射；瞳孔里是一重套一重的门，最深处还有一轮日
const SUN = EYE + /* glsl */`
in vec3 vO; in vec3 vC; uniform float uOpen; uniform sampler2D tN2; const float CF=9.8;
vec2 ell(vec2 p){ float a=length(p+vec2(0.,CF)),b=length(p-vec2(0.,CF)),c=max((a+b)*.5/CF,1.); return vec2(log(c+sqrt(c*c-1.)),acos(clamp((a-b)*.5/CF,-1.,1.))*.15915494*(p.x<0.?-1.:1.)); } // 离瞳缝多远、绕瞳孔的角度（-.5..5，在正下方首尾相接）
vec4 fib(vec2 e,vec2 k,vec2 o){ float f=fract(e.y); vec2 a=dFdx(e),b=dFdy(e); float c=dFdx(f),d=dFdy(f); if(abs(c)<abs(a.y)) a.y=c; if(abs(d)<abs(b.y)) b.y=d; return textureGrad(tN2,vec2(e.y,e.x)*k+o,a.yx*k,b.yx*k); }
void shade(inout Surf s){ float ra=uMood.x, ca=uMood.y, op=uOpen, t=uTime*(1.+1.6*ra), far=length(vC-vO); vec3 rd=(vO-vC)/far; vec2 pr=rd.xy/max(-rd.z,.35);
  vec2 e0=ell(vO.xy), e1=ell(vO.xy+pr*1.1); vec2 w=fib(e0,vec2(3.,.7),vec2(.13,-t*.010)).rg-.5; // 上下两层光丝，隔着一米多，会错动
  vec4 A=fib(e1+vec2(0.,w.x*.010),vec2(5.,.06),vec2(.3,-t*.004)), B=fib(e1+vec2(0.,w.y*.006),vec2(19.,.075),vec2(.7,-t*.008)), C=fib(e0+vec2(0.,w.x*.004),vec2(51.,.09),vec2(.1,-t*.014)), D=fib(e0,vec2(3.,.9),vec2(.5,-t*.020));
  float a=smoothstep(.50,.86,A.a), b=pow(smoothstep(.45,.92,B.a),1.5), c=pow(smoothstep(.42,.95,C.a),1.7), g=smoothstep(.32,.68,D.r);
  float bw=mix(mix(1.35,2.15,ca),.70,ra)*mix(.22,1.,smoothstep(.22,.95,op)), mu=log(bw/CF+sqrt(bw*bw/CF/CF+1.)); // 瞳孔半宽，开眼时跟着张开
  float m=e0.x-mu*(1.+(b*.5+a*.5-.45)*mix(.22,1.1,ra)), fw=fwidth(e0.x)+.004, pu=smoothstep(-fw,fw+.010,m); m=max(m,0.);
  float va=length(vec2(abs(vO.x)+10.753,vO.y))-17.653, lim=exp(min(va,0.)/mix(.95,1.7,ra)); // 眼眶的边
  float tl=mix(.05,.62,pow(max(B.b,0.),2.2)*g*1.5+.18*b), ton=pow(smoothstep(tl,0.,m),1.4); // 日珥：长短不一的火舌
  float h=.01+.34*a*(.35+.65*g)+.34*b*(.45+.55*g)+.34*c*(.35+b)+ton*(.24+.55*b*c+.30*b)+.75*exp(-m/.030)*(.55+.45*b)+lim*(.50+.35*b);
  vec3 gold=mix(vec3(.60,.060,.004),vec3(2.4,.70,.050),smoothstep(.04,.38,h)); gold=mix(gold,vec3(4.6,2.45,.50),smoothstep(.38,.80,h)); gold=mix(gold,vec3(10.5,8.2,4.4),smoothstep(.80,1.45,h));
  float hr=h*1.5-.06; vec3 wh=mix(vec3(1.3,.035,.004),vec3(5.,.85,.05),smoothstep(.12,.42,hr)); wh=mix(wh,vec3(20.,14.5,8.5),smoothstep(.36,.80,hr)); wh=mix(wh,vec3(42.,38.,32.),smoothstep(.8,1.4,hr)); vec3 col=mix(gold,wh,ra);
  // 瞳孔里面
  vec3 in_=mix(vec3(.090,.008,.001),vec3(.16,.004,.001),ra)*(1.+2.*b); { float z0=1.; for(int i=1;i<5;i++){ float dz=float(i*i)*4.+2.; vec2 e=ell(vO.xy+pr*dz); float q=e.x-mu*.96, r=texture(tN2,vec2(e.y*4.+float(i)*.37,t*.012+float(i)*.21)).r; in_+=mix(vec3(1.3,.20,.012),vec3(2.4,1.2,.30),float(i)*.25)*mix(1.,.35,ra)*(exp(-abs(q)/.008)*.45+exp(-abs(q)/.045)*.16)*(.35+1.3*r)*smoothstep(-.02,.05,mu-e0.x)*z0; z0*=smoothstep(.02,-.02,q)*.9; }
    vec2 q=vO.xy+pr*28.-vec2(0.,1.7); float r=length(q*vec2(1.,.62))*1.35, co=exp(-r*r*.085)*.95+exp(-r*.34)*.30; float ry=fib(vec2(r*.02,atan(q.x,q.y)*.15915494),vec2(7.,1.),vec2(0.,-t*.02)).a; co+=smoothstep(2.1,1.7,length(q)*1.35)*.9*ca; in_+=mix(vec3(9.,5.6,2.3),vec3(3.,.25,.02),ra)*co*(.7+.6*ry)*mix(.35,1.,ca); }
  float lb=mix(.72,1.,sqrt(max(dot(s.N,s.V),0.))); vec3 e=mix(in_,col,pu)*lb*(1.+.05*sin(uTime*2.1));
  float slit=1.-smoothstep(.02,.20,op), blaze=1.-smoothstep(.12,.80,op); vec3 hot=mix(vec3(1.9,.84,.20),vec3(2.3,1.5,.85),ra); // 先是一线光，裂开时晃得看不清，再慢慢显出光丝
  e=mix(e*mix(.23,.11,ra)*(1.+blaze*4.)+hot*blaze*blaze*(.9+1.4*b),mix(vec3(.30,.045,.010),hot*3.4,smoothstep(.003,.04,op)),slit); /* 闭着时只剩一线暗红，要睁了才亮 */ s.alb=vec3(0.); s.rough=1.; s.ao=0.; s.emi=e*smoothstep(.0,-.05,shell(length(vO.xy+vec2(0.,7.5))/128.))*mix(1.,mix(14.,17.,slit)*(1.+.8*ra)*(1.-.45*ca),smoothstep(110.,900.,far)); }
`;
// 眼前的光：日冕、光芒、眼缝里漏出来的薄光。可见度在眼睛中心取几处深度
const HALO_V = /* glsl */`
uniform sampler2D tDepth,tCloud,tCloudD; uniform vec4 uNF; uniform vec3 uSunP,uSunN; uniform float uOpen,uSize; out vec2 vU; out float vK; out float vG; out float vZ; out float vS;
void main(){ vec4 c=viewMatrix*vec4(uSunP+uSunN*4.5,1.); float vz=-c.z; vZ=vz; float s=uSize*(1.+max(vz-500.,0.)*.0006*uOpen); vS=s; vec4 h=projectionMatrix*c; float k=0.; vec3 up=mat3(viewMatrix)*vec3(0.,1.,0.);
  for(int i=0;i<9;i++){ vec4 q=projectionMatrix*(c+vec4((float(i%3)-1.)*3.5,(float(i/3)-1.)*8.,0.,0.)); vec2 uv=q.xy/q.w*.5+.5; if(any(greaterThan(abs(uv-.5),vec2(.5)))) continue; float z=uNF.x*uNF.y/(uNF.y-textureLod(tDepth,uv,0.).r*(uNF.y-uNF.x)); float cd=textureLod(tCloudD,uv,0.).r,ct=textureLod(tCloud,uv,0.).a; k+=step(vz-16.,z)*mix(1.,ct,step(cd,vz)); }
  float f=dot(normalize(uCam-uSunP),uSunN); vG=f; vK=k/9.*smoothstep(-.12,.35,f)*mix(.35,1.,smoothstep(60.,320.,vz)*mix(1.,.45,smoothstep(500.,1600.,vz))); vU=uv*2.-1.; gl_Position=vK<=0.||vz<4.?vec4(2.,2.,2.,1.):projectionMatrix*(c+vec4(vU*s,0.,0.)); }
`;
const HALO_F = /* glsl */`
in vec2 vU; in float vK; in float vG; in float vZ; in float vS; uniform float uOpen; uniform vec4 uMood; uniform vec3 uGlowC;
float ray(float a,float n,float sd){ float x=a*n, i=floor(x), g=fract(x); float h=hash1(mod(i,n*6.2832)+sd); return pow(1.-abs(g*2.-1.),3.)*h*h; }
void main(){ float r=length(vU); if(r>1.) discard; float a=atan(vU.y,vU.x)+3.14159265; float asp=mix(3.2,1.7,uOpen); float e=length(vU*vec2(asp,1.)); float t=uTime*.035; vec2 dr=vU/max(r,1e-3);
  float n=vnoise(vec3(dr*7.,t*3.))*.6+vnoise(vec3(dr*19.,t*5.+4.))*.4, n2=vnoise(vec3(dr*43.,t*6.+9.)); float rays=pow(sat(n*1.25-.16),3.)*2.2+pow(n2,6.)*1.6; float fall=pow(1.-r,2.2);
  float nr=1.-smoothstep(110.,420.,vZ); vec2 mm=vU*vS; float va=length(vec2(abs(mm.x)/mix(.10,1.,smoothstep(0.,.7,uOpen))+10.753,mm.y))-17.653, vo=max(va,0.); // 走近了，光晕贴着眼眶往外化开，眼里不蒙白
  float glow=(exp(-e*13.)*.9+exp(-e*5.)*mix(.16,.10,uOpen))*mix(1.,.30,nr)+nr*(exp(-vo/1.5)*.55+exp(-vo/6.)*.26*(.7+.9*n)); float cross=exp(-abs(vU.x)*46.)*exp(-abs(vU.y)*3.2)*.7*(1.-uOpen*.5); 
  vec3 c=uGlowC*(glow+rays*fall*exp(-r*2.1)*mix(.05,.34,uOpen)*(.6+.2*uMood.x)+cross*.35)*vK*smoothstep(1.,.75,r)*(1.-.93*nr*smoothstep(.3,-1.2,va)*smoothstep(.1,.6,uOpen)); float z=linZ(texelFetch(tDepth,ivec2(gl_FragCoord.xy),0).r); o=vec4(c*mix(.05,1.,smoothstep(vZ-46.,vZ-20.,z)),0.); } // 挡在眼睛前面的人和山留成剪影
`;
// ───────── 鬃毛：每片 14 个控制点存在贴图里；波从根跑到梢；转头时越往梢越慢半拍
const BEND = /* glsl */`uniform vec3 uNeck; vec3 bend(vec3 p){ if(p.z>=0.) return p; vec3 d=normalize(mix(vec3(0.,0.,-1.),uNeck,smoothstep(0.,80.,-p.z)*.85)), x=vec3(d.y,-d.x,0.), v=vec3(p.xy,0.); float c=-d.z; return v*c+cross(x,v)+x*dot(x,v)/(1.+c)-d*p.z; } vec3 bend(vec3 p,float k){ return k<.01?bend(p):mix(bend(p),p,k); } // 头往后的东西顺着脖子弯下去；uNeck 头部坐标，默认正后方
`;
const HAIR_V = BEND + /* glsl */`
uniform float uStone; uniform sampler2D tMane; uniform mat4 uH[${HN}], uHP[${HN}]; uniform vec4 uBlow, uBlowP; uniform vec4 uMood; uniform vec2 uWv; uniform float uWide; uniform int uFrom, uTuft; out vec3 vH; out vec4 vI; out vec3 vTn; out vec2 vJ;
vec3 cr(vec3 a,vec3 b,vec3 c,vec3 d,float f){ return .5*(2.*b+(c-a)*f+(2.*a-5.*b+4.*c-d)*f*f+(3.*b-a-3.*c+d)*f*f*f); }
vec3 pos(vec3 p,float s,vec4 I,vec3 root,float ph,vec4 bl,bool prev){ // p 已弯好的静态位置，root 发根；I: 版式 色 绺随机 长
  float L=I.w, k=s*L, sh=min(L/85.,1.), A=(1.8+5.6*s)*s*uWv.y*sh; /* 短毛只跟着轻轻晃，也不拖后 */
  p+=vec3(sin(k*.085-ph*1.25+I.z*40.),sin(k*.071-ph*1.05+I.z*71.)*.9,cos(k*.077-ph*.9+I.z*23.)*.35)*A; p+=vec3(sin(k*.21-ph*2.3+I.y*31.+I.z*9.),cos(k*.19-ph*2.1+I.y*17.),0.)*A*.22; 
  float h=s*${(HN - 1).toFixed(1)}*.92*sh; int i=min(int(h),${HN - 2}); mat4 M0=prev?uHP[i]:uH[i],M1=prev?uHP[i+1]:uH[i+1]; mat4 C=prev?uHP[0]:uH[0]; float g=h-float(i);
  vec3 R=mat3(C)*root, v=mix(mat3(M0)*p,mat3(M1)*p,g)-R; float l=length(v)+1e-4; v=normalize(v+bl.xyz*s*l)*l*(1.+.22*bl.w*s); return C[3].xyz+R+v; }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ int r=gl_InstanceID+uFrom; float s=position.y, off=position.x; P=Q=vec3(0.,-9e3,0.); N=vec3(0.,1.,0.); vH=vTn=vec3(0.); vI=vec4(0.); vJ=vec2(0.);
#ifdef DEPTH_PASS
  if((r&1)==1||(uFrom==0&&r<uTuft&&(r&2)==2)) return; // 影子里隔一片画一片，头顶细活隔四片
#endif
  vec4 I=texelFetch(tMane,ivec2(28,r),0), J=texelFetch(tMane,ivec2(29,r),0), c0=texelFetch(tMane,ivec2(0,r),0); float x=s*13.; int i=min(int(x),12); float f=x-float(i), w=c0.w*uWide*(1.-.35*s); ivec4 q=ivec4(max(i-1,0),i,i+1,min(i+2,13)); // 控制点只取一遍，切线、上一帧都从这几个算
  vec3 a=texelFetch(tMane,ivec2(q.x,r),0).xyz,b=texelFetch(tMane,ivec2(q.y,r),0).xyz,c=texelFetch(tMane,ivec2(q.z,r),0).xyz,d=texelFetch(tMane,ivec2(q.w,r),0).xyz, wd=normalize(mix(texelFetch(tMane,ivec2(q.y+14,r),0).xyz,texelFetch(tMane,ivec2(q.z+14,r),0).xyz,f));
  vec3 p0=cr(a,b,c,d,f), p1=cr(a,b,c,d,f+.4), rad=p0*vec3(1.,1.,.12), up=normalize(cross(p1-p0,wd)); if(dot(up,rad)<0.) up=-up; vec3 of=wd*off*w+up*w*.24*(1.-4.*off*off); // 截面拱起来，侧着看也有厚度
  float ph=uWv.x; vec3 root=bend(c0.xyz,J.z), e0=bend(p0+of,J.z); P=pos(e0,s,I,root,ph,uBlow,false); Q=P; vH=vec3(off,s,I.x); vI=vec4(I.y,I.z,J.y,J.x); vJ=vec2(I.w,J.w);
#ifndef DEPTH_PASS
  Q=pos(e0,s,I,root,ph-uDt*(.62+uMood.x*1.1-uMood.y*.2)*(1.-uStone),uBlowP,true); vTn=normalize(pos(bend(p1+of,J.z),s+.4/13.,I,root,ph,uBlow,false)-P);
  vec3 W=mat3(uH[0])*wd, n=normalize(cross(vTn,W)); rad=normalize(mat3(uH[0])*rad); if(dot(n,rad)<0.) n=-n; N=normalize(n+rad*.75+W*off*1.7); 
#endif
}`;
const HAIR_C = /* glsl */`
in vec3 vH; in vec4 vI; in vec2 vJ; uniform sampler2D tHair; uniform float uClr;
vec4 hairT(){ return texture(tHair,vec2((vH.x*.97+.5+vH.z)*.125,vH.y)); } // 亮度 深浅 镂空 每根的编号
bool cut(){ float a=hairT().b; 
#ifdef DEPTH_PASS
  return a<.35;
#else
  float n=ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.)), z=1./gl_FragCoord.w; float cl=uClr*mix(.16,1.,smoothstep(8.,24.,vH.y*vJ.x+vI.y*6.)); if(n>smoothstep(cl*.08,vJ.y>1.5?min(cl,uClr*.42):cl,z)) return true; /* 贴到镜头前就让开，别糊住整屏。只让长的那截，发根几米留着：近看是一片密毛茬从鳞缝里长出来 */ return a<mix(.16,.66,n);
#endif
}
`;
const HAIR_F = EYE + ENV + /* glsl */`
in vec3 vTn;
void shade(inout Surf s){ if(!gl_FrontFacing) s.N=-s.N; if(dot(s.N,s.V)<0.) s.N=normalize(s.N+s.V*(.05-dot(s.N,s.V))); vec4 t=hairT(); float x=vH.y, m=x*vJ.x, dep=vI.z, tuft=step(1.5,vJ.y), cr=(vJ.y-2.*tuft)*mix(smoothstep(80.,22.,m),1.,tuft), lin=step(1.5,vI.w)*(1.-tuft), id=t.a; // m：离头皮几米
  float red=mix(smoothstep(.02-.14*cr,.64-.19*cr,x+(vI.x-.5)*.72+(id-.5)*.34),smoothstep(-.25,.60,m*.035+(vI.x-.5)*.8+(id-.5)*.6),tuft)*smoothstep(-.12,.38,vI.y-.22*cr+.26*step(.5,vJ.y)*(1.-tuft)*smoothstep(150.,50.,m)+x*.6*(1.-.5*tuft)+(id-.5)*.34); // 有的绺整绺是黑的
  vec3 blk=mix(vec3(.016,.0062,.0095),vec3(.085,.0055,.008),max(lin,.22*cr)), c=mix(blk,mix(vec3(.15,.0055,.010),vec3(.58,.046,.013),max(x*.6,cr*.22)+t.r*.4),red); c=mix(c,vec3(.86,.17,.030),smoothstep(.62,.95,x)*.62*red*(1.-.7*tuft)); c=mix(c,vec3(1.25,.60,.13),smoothstep(.49,.85,x+(id-.5)*.28)*smoothstep(.04,.46,vI.y)*.85*(1.-lin)*(1.-.75*tuft)); /* 梢上一点金 */ c*=(.10+2.1*t.r*(.45+.7*t.g))*mix(1.3,.45+1.15*fract(vI.y*7.31+vI.x*.35),cr);
  float rt=mix(smoothstep(0.,.32,x),smoothstep(-.5,mix(13.,4.,tuft),m),cr), oc=mix(.34,1.,dep)*mix(mix(.34,.62,max(lin,cr)),1.,rt)*mix(.38,1.,t.g); s.alb=c*mix(.5,1.,oc); s.rough=1.; s.ao=oc; s.snow=.35; s.tran=c*vec3(1.5,1.,.9)*(.42+.6*x)*1.2*oc;
  vec3 tn=normalize(vTn+s.N*((id-.5)*.42+(t.r-.45)*.35)), H=normalize(uKeyDir+s.V); float th=dot(tn,H),sp=sqrt(max(1.-th*th,0.)),nl=dot(s.N,uKeyDir), th2=dot(normalize(vTn-s.N*.16+s.N*(id-.5)*.3),H), sp2=sqrt(max(1.-th2*th2,0.)); // 两道高光：近根的一道是月色，近梢的一道染上发色；每根错开一点
  s.emi+=uKeyCol*oc*keyShadow1(s.P+s.N*1.5)*sat(nl*.6+.5)*(pow(sp,110.)*.085*t.r*t.r+pow(sp2,16.)*c*.38); float nv=1.-abs(dot(s.V,tn)); s.emi+=seaEnv(s.N,1.)*(c*.8+.010*nv*nv*t.r)*oc;
  s.emi+=(uAmbHor*.55+uAmbUp*.35+uKeyCol*.045)*mix(vec3(.10,.0075,.010),vec3(.80,.045,.045),max(lin,cr*.85))*(.12+1.9*t.r*t.g+1.3*t.r)*mix(smoothstep(.75,.0,x),1.,tuft)*smoothstep(-.1,.7,s.N.y*.3+.4)*mix(1.,oc,cr); float g=uMood.x*smoothstep(.55,1.,x)*red*(1.-tuft); s.emi+=vec3(1.,.09,.015)*g*.42*t.r*t.r*t.g; if(uMood.w>.02) sunLit(s,.2);
  if(uStone>.001){ float cv=smoothstep(-.02,.02,shell(.38+.55*mix(x,m*.007,tuft)+(t.r-.5)*.12)); s.alb=mix(s.alb,rock(t.r*1.1,.5,smoothstep(.45,.85,vI.y*.7+s.N.y*.3))*mix(mix(.25,1.1,cr),1.,oc)*(.35+1.3*t.r)*(1.+.7*cr),cv); s.ao=mix(s.ao,max(oc,.8*cr),cv); s.tran*=1.-cv; s.emi*=1.-cv; s.rough=1.; } }
`;
// ───────── 须与链：节点位置每帧传进来
const WHIS_V = /* glsl */`
uniform vec3 uN[${WN}],uNP[${WN}]; out vec3 vO; out vec3 vW; 
vec3 nd(int i){ return uN[clamp(i,0,${WN - 1})]; } vec3 ndp(int i){ return uNP[clamp(i,0,${WN - 1})]; }
vec3 cr(vec3 a,vec3 b,vec3 c,vec3 d,float f){ return .5*(2.*b+(c-a)*f+(2.*a-5.*b+4.*c-d)*f*f+(3.*b-a-3.*c+d)*f*f*f); }
vec3 at(float x){ int i=min(int(x),${WN - 2}); return cr(nd(i-1),nd(i),nd(i+1),nd(i+2),x-float(i)); } vec3 atp(float x){ int i=min(int(x),${WN - 2}); return cr(ndp(i-1),ndp(i),ndp(i+1),ndp(i+2),x-float(i)); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ float s=position.y,x=s*${(WN - 1).toFixed(1)}; vec3 c=at(x),t=normalize(at(min(x+.2,${(WN - 1).toFixed(1)}))-at(max(x-.2,0.))); vec3 u=normalize(cross(t,vec3(.02,1.,.05))),v=cross(t,u); float r=mix(1.25,.16,pow(s,.75))+1.1*exp(-s*42.)+.12*exp(-pow((fract(s*26.)-.5)*5.,2.))*(1.-s); N=u*position.x+v*position.z; P=c+N*r; Q=atp(x)+N*r; vO=vec3(position.x,s*90.,position.z); vW=t; }`;
const WHIS_F = EYE + ENV + /* glsl */`
in vec3 vO; in vec3 vW; uniform sampler2D tD0;
void shade(inout Surf s){ float a=atan(vO.x,vO.z); vec2 u=vec2(a*.32,vO.y*.16); vec4 d=texture(tD0,u*vec2(.35,.5)); float rg=fract(vO.y*.289); float g=smoothstep(.0,.08,.70-d.r+.2*uMood.y); vec3 b=mix(vec3(.10,.058,.030),vec3(.05,.095,.085),smoothstep(.4,.7,d.b)); s.alb=mix(b,vec3(.95,.51,.14)*mix(.45,1.,smoothstep(0.,.2,d.g)),g); s.rough=mix(.6,.32,g)+.12*(d.a-.5); s.metal=mix(.6,1.,g); s.ao=mix(.5,1.,smoothstep(0.,.12,abs(rg-.5)*2.)); if(uStone>.001){ float cv=smoothstep(-.01,.01,shell(.35+.5*vO.y/90.+(d.r-.5)*.12)); s.alb=mix(s.alb,rock(d.a,d.b,smoothstep(.5,.8,d.b)),cv); s.metal*=1.-cv; s.rough=mix(s.rough,.97,cv); } envLit(s,1.); sunLit(s,.5); }`;
const LINK_V = VTX + /* glsl */`in mat4 aNow; in mat4 aOld; out vec2 vT; void vtx(out vec3 P,out vec3 Q,out vec3 N){ vO=position; vT=vec2(0.); P=(aNow*vec4(position,1.)).xyz; Q=(aOld*vec4(position,1.)).xyz; N=normalize(mat3(aNow)*normal); vO+=aNow[3].xyz*0.+vec3(float(gl_InstanceID)*3.7); }`;
const IRON_F = EYE + ENV + TRI + /* glsl */`
in vec3 vO; in vec2 vT; uniform float uHot;
void shade(inout Surf s){ vec4 d,e; vec3 dn; tri(vO/9.,s.N,d,e,dn); float ru=smoothstep(.45,.8,d.b); s.alb=mix(vec3(.075,.07,.072),vec3(.11,.04,.016)*(.6+.7*d.a),ru); s.rough=mix(.42,.85,ru); s.metal=mix(.95,.3,ru); s.N=normalize(s.N-dn*.8); s.ao=.9; s.emi+=vec3(2.6,.72,.13)*uHot*(e.a*1.2+smoothstep(.10,.0,d.g)); { float cv=smoothstep(-.01,.01,shell(.32+(d.r-.5)*.12)); s.alb=mix(s.alb,rock(d.a,d.b,smoothstep(.5,.8,d.b)),cv); s.metal*=1.-cv; s.rough=mix(s.rough,.97,cv); s.emi*=1.-cv; } envLit(s,1.); sunLit(s,.6); }`;
// 碎块：各自翻滚着飞出去、坠下、化灰
const SHARD_V = VTX + /* glsl */`in vec4 aC; uniform float uT,uTP; out vec2 vT;
mat3 rx(vec3 a,float t){ float c=cos(t),s=sin(t),k=1.-c; return mat3(c+a.x*a.x*k,a.x*a.y*k+a.z*s,a.x*a.z*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.y*a.z*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k); }
vec3 fly(vec3 p,mat4 M,float t,out mat3 R){ vec3 h=hash33(vec3(aC.w*7.13,aC.w*3.7+2.,5.)), a=normalize(h-.5); float k=1.-exp(-t*1.7); R=rx(a,(h.x*7.+2.)*(k*.7+t*.35)); float fw=12.+26.*h.z+max(aC.z,0.)*.6; vec3 v=vec3(normalize(aC.xy+1e-3)*fw*.46*sqrt(h.y),fw); vec3 C=(M*vec4(aC.xyz+v*k*1.05,1.)).xyz-vec3(0.,6.5*t*t,0.); float sc=(1.-smoothstep(2.2,4.6,t+h.x*1.2))*smoothstep(10.,19.,distance(C,uCam)); return C+mat3(M)*(R*(p-aC.xyz)*sc); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ mat3 R,R2; vO=position; vT=vec2(0.); P=fly(position,modelMatrix,uT,R); Q=fly(position,uPM,uTP,R2); N=normalize(mat3(modelMatrix)*R*normal); }`;
// ───────── 口：舌、齿、口腔。aW=随下颌的权重，aM=材质
const MOUTH_V = /* glsl */`in float aW; in float aM; in vec2 aS; uniform mat4 uPM,uJ,uJP; out vec3 vO; out vec3 vM;
void vtx(out vec3 P,out vec3 Q,out vec3 N){ vec3 a=mix(position,(uJ*vec4(position,1.)).xyz,aW),b=mix(position,(uJP*vec4(position,1.)).xyz,aW); P=(modelMatrix*vec4(a,1.)).xyz; Q=(uPM*vec4(b,1.)).xyz; N=normalize(mat3(modelMatrix)*mix(normal,mat3(uJ)*normal,aW)); vO=position; vM=vec3(aM,aS); }`;
const MOUTH_F = EYE + ENV + TRI + /* glsl */`
in vec3 vO; in vec3 vM; uniform vec3 uThP; uniform float uGape;
void shade(inout Surf s){ vec3 n0=s.N; vec4 d,e; vec3 dn; tri(vO/9.,n0,d,e,dn); float th=uMood.z; float dz=smoothstep(34.,-6.,vO.z);
  if(vM.x<.5){ float rib=pow(abs(sin(vO.z*.55+sin(vO.x*.2)*1.2)),6.); s.alb=mix(vec3(.055,.006,.007),vec3(.14,.022,.020),d.b)*(1.-.5*rib); s.rough=.30+.25*d.a; s.N=normalize(n0-dn*1.2); s.ao=mix(.55,.10,dz); float v=smoothstep(.10,.0,d.g)+pow(d.b,4.)*.8; s.emi+=heat(sat(.18+.80*dz*(.55+.6*d.b)))*th*(pow(dz,2.6)*2.6+v*dz*2.4)*(.8+.3*vnoise(vec3(vO.xy*.25,uTime*3.))); }
  else if(vM.x<1.5){ float r=vM.y; s.alb=mix(vec3(.60,.50,.35),vec3(.16,.085,.040),smoothstep(.45,.0,r+(d.b-.5)*.35)); s.alb=mix(s.alb,vec3(.07,.12,.10),smoothstep(.55,.85,d.b)*.4*(1.-r)); s.alb*=1.-.4*smoothstep(.12,.0,d.g)*(1.-r); s.rough=.34+.2*d.a; s.N=normalize(n0-dn*.6); s.ao=mix(.3,1.,smoothstep(0.,.5,r)); s.tran=vec3(.25,.12,.05)*r; }
  else { s.alb=mix(vec3(.26,.030,.034),vec3(.38,.085,.080),d.a*.6+.4*d.b)*mix(.45,1.,smoothstep(.0,.35,abs(vM.y))); s.rough=.26+.2*d.a; s.N=normalize(n0-dn*1.6); s.ao=.6; s.tran=vec3(.3,.03,.02); }
  vec3 v=uThP-s.P; float d2=dot(v,v); s.emi+=brdf(s,normalize(v),mix(vec3(.04),s.alb,s.metal))*vec3(9.,2.6,.55)*th*150./(d2+60.); s.ao*=uGape; s.alb*=uGape; envLit(s,.35*(1.-dz)); }
`;

// ───────── 几何
const geo = (o, idx) => { const g = new THREE.BufferGeometry(); for (const k in o) g.setAttribute(k, new THREE.BufferAttribute(...o[k])); if (idx) g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new V3(), 1e5); return g; };
function mouthGeo() {
  const P = [], N = [], W = [], M = [], S = [], I = []; let o = 0;
  const grid = (nu, nv, fn, m, wrap) => { const b = P.length / 3, q = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) q.push(fn(i / nu, j / nv)); q.forEach(r => { P.push(...r.p); W.push(r.w); M.push(m); S.push(r.a ?? 0, r.b ?? 0); });
    const at = (i, j) => q[Math.min(nu, Math.max(0, i)) * (nv + 1) + (wrap ? (j + nv) % nv : Math.min(nv, Math.max(0, j)))].p, a = new V3(), c = new V3(), n = new V3(); for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { a.set(...at(i + 1, j)).sub(n.set(...at(i - 1, j))); c.set(...at(i, j + 1)).sub(n.set(...at(i, j - 1))); n.crossVectors(a, c).normalize(); N.push(n.x, n.y, n.z); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = b + i * (nv + 1) + j; I.push(k, k + nv + 1, k + 1, k + 1, k + nv + 1, k + nv + 2); } };
  // 口腔袋：前沿贴着唇里，往里收成喉咙
  grid(22, 44, (u, v) => { const a = v * 6.28318, c = Math.cos(a), s = Math.sin(a), z = mixv(43.4, -16, Math.pow(u, .8)) + 0, k = ss(0, .10, u), t = ss(.42, .92, u); const rx = mixv(mixv(27.6, 28.6, k), 7, t), yu = mixv(mixv(-21.6, -8.6, k), -14, t), yl = mixv(mixv(-24.4, -35.5 + 6 * ss(.15, .6, u), k), -27, t), e = .55 + .4 * t, x = rx * Math.sign(c) * Math.pow(Math.abs(c), e), y = (s > 0 ? mixv(-23, yu, Math.pow(s, e)) : mixv(-23, yl, Math.pow(-s, e))), arc = Math.max(0, 1 - (x / 30) ** 2);
    const nar = 1 - .30 * ss(0, -14, y + 23) * (1 - t) * ss(.9, .35, u); return { p: [x * nar * (1 - .03 * Math.sin(u * 40)), y, z * (1 - 0) - x * x * .0145 * (1 - u)], w: ss(.32, -.32, s) * (1 - .75 * t), a: u }; }, 0, true);
  const tooth = (x, y, z, L, r, dir, w, lean, yaw) => grid(7, 8, (u, v) => { const a = v * 6.28318, k = r * Math.pow(1 - u, .62) * (1 + .22 * Math.sin(u * 3.1)) + .02, b = u * u * lean; let px = Math.cos(a) * k * .8, pz = Math.sin(a) * k * 1.1 - b * L * .32; const c = Math.cos(yaw), s = Math.sin(yaw); return { p: [x + px * c + pz * s, y + dir * u * L, z - px * s + pz * c], w, a: u }; }, 1, true);
  for (let i = -9; i <= 9; i++) { const a = i / 9 * 1.22, x = Math.sin(a) * 25.6, z = 24.6 + Math.cos(a) * 15 - Math.abs(i) * .1, F = Math.abs(i) === 4 ? 1 : Math.abs(i) === 1 ? .28 : 0, j = h1(i + 40); if (Math.abs(i) === 7 && i > 0) continue; tooth(x, -16.5, z, 9.2 + F * 7.5 + j * 1.2, 1.55 + F * .75 + j * .15, -1, 0, F ? 1 : .35, a); }
  for (let i = -8; i <= 8; i++) { const a = i / 8 * 1.18, x = Math.sin(a) * 20.5, z = 23.4 + Math.cos(a) * 15.4, F = Math.abs(i) === 3 ? 1 : 0, j = h1(i + 90); tooth(x, -31, z, 8.6 + F * 5.5 + j * 1.3, 1.45 + F * .6 + j * .15, 1, 1, F ? .9 : .3, a); }
  grid(26, 14, (u, v) => { const z = mixv(6, 36, u), wd = 10 * Math.pow(Math.max(1 - Math.pow(u, 3.2), 0), .5) * (.75 + .25 * ss(0, .3, u)), q = (v - .5) * 2, y = -33.5 + 4.2 * Math.sqrt(Math.max(0, 1 - q * q)) - 1.5 * Math.exp(-q * q * 26) + 3.2 * Math.sin(u * 2.7) + 2.2 * u * u * u; return { p: [q * wd, y, z], w: 1 - .4 * (1 - u), a: q, b: u }; }, 2);
  return geo({ position: [new Float32Array(P), 3], normal: [new Float32Array(N), 3], aW: [new Float32Array(W), 1], aM: [new Float32Array(M), 1], aS: [new Float32Array(S), 2] }, new Uint32Array(I));
}
function tubeGeo(ns, nr) { const P = [], I = []; for (let i = 0; i <= ns; i++) for (let j = 0; j <= nr; j++) { const a = j / nr * 6.283185; P.push(Math.cos(a), i / ns, Math.sin(a)); } for (let i = 0; i < ns; i++) for (let j = 0; j < nr; j++) { const k = i * (nr + 1) + j; I.push(k, k + 1, k + nr + 1, k + 1, k + nr + 2, k + nr + 1); } return geo({ position: [new Float32Array(P), 3], normal: [new Float32Array(P), 3] }, new Uint16Array(I)); }
function linkGeo(L = 1.15, W = .98, r = .42, ns = 36, nr = 10) { // 长轴 y，环面 xy
  const P = [], N = [], I = []; for (let i = 0; i <= ns; i++) { const a = i / ns * 6.283185, c = Math.cos(a), s = Math.sin(a), y = s * W + Math.sign(s) * L * ss(0, .25, Math.abs(s)), x = c * W; for (let j = 0; j <= nr; j++) { const b = j / nr * 6.283185, n = [c * Math.cos(b), s * Math.cos(b), Math.sin(b)]; P.push(x + n[0] * r, y + n[1] * r, n[2] * r); N.push(...n); } }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nr; j++) { const k = i * (nr + 1) + j; I.push(k, k + nr + 1, k + 1, k + 1, k + nr + 1, k + nr + 2); } return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint16Array(I) }; }
export const preload = ctx => Promise.all([ctx.json('head.json'), ctx.load('head.bin'), ctx.load('head-mane.bin'), ...['a0', 'a1', 'b0', 'b1', 'd0', 'd1', 'hair'].map(async n => createImageBitmap(new Blob([await ctx.load(`head-${n}.png`)], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))]);
export async function create(ctx, data = preload(ctx)) {
  const { mat, glow, U, scene, fx } = ctx, group = new THREE.Group(); group.name = 'head';
  const [meta, bin, mane, ...tx] = await data;
  const T = tx.map((b, i) => { const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = i < 4 ? 8 : 4; if (i === 4 || i === 5) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; }), [a0, a1, b0, b1, d0, d1, hair] = T;
  // ── 状态
  const uClr = f(26), set = { clear: 26, eye: 0, jaw: 0, rage: 0, calm: 0, throat: 0, nail: 1, flare: .45, stone: 0 }, now = { ...set }, uMood = f(new THREE.Vector4()), uSunP = f(new V3()), uSunN = f(new V3(0, 0, 1)), uSunC = f(new V3()), uOpen = f(0), uThP = f(new V3()), uGape = f(0);
  const uPull = f(new THREE.Vector4()), uNailO = f(new V3(...meta.np)), uStone = f(0), uNeck = f(new V3(0, 0, -1)), neck = new V3(), share = { uStone, uMood, uSunP, uSunN, uSunC, uPull, uNailO, tD0: f(d0), tD1: f(d1) }, parts = [];
  // 每个会动的件自带上一帧矩阵
  const add = (g, m, parent = group, layers = [2, 3]) => { const o = new THREE.Mesh(g, m); layers.forEach(l => o.layers.enable(l)); o.frustumCulled = false; parent.add(o); if (m.uniforms.uPM) parts.push(o); return o; };
  const load = n => { const m = meta.meshes[n], o = { position: [new Float32Array(bin, m.pos, m.n * 3), 3], normal: [new Int8Array(bin, m.nor, m.n * 4), 4, true] }; if (m.uv !== undefined) o.uv = [new Uint16Array(bin, m.uv, m.n * 2), 2, true]; if (m.cell !== undefined) o.aC = [new Float32Array(bin, m.cell, m.n * 4), 4]; return geo(o, new Uint32Array(bin, m.idx, m.t * 3)); };
  const bronze = (A, B, kind) => mat({ vert: VTX + `out vec2 vT; void vtx(out vec3 P,out vec3 Q,out vec3 N){ vT=uv; put(position,normal,P,Q,N); }`, frag: BRONZE, uniforms: { ...share, tA: f(A), tB: f(B), uKind: f(kind), uPM: f(new M4()), uNM: f(new THREE.Matrix3()) } });
  const piv = (x, y, z, p = group) => { const g = new THREE.Group(), i = new THREE.Group(); g.position.set(x, y, z); i.position.set(-x, -y, -z); g.add(i); p.add(g); return [g, i]; };
  const E = meta.eye, [jawG, jawI] = piv(0, ...meta.jaw), [lR, lRi] = piv(E[0], E[1], E[2]), [lL, lLi] = piv(E[0], E[1], E[2]);
  add(load('upper'), bronze(a0, a1, 0)); add(load('jaw'), bronze(a0, a1, 0), jawI); add(load('lidR'), bronze(a0, a1, 0), lRi); add(load('lidL'), bronze(a0, a1, 0), lLi); add(load('hornR'), bronze(b0, b1, 1)); const hl = add(load('hornL'), bronze(b0, b1, 1)); hl.scale.x = -1;
  // ── 太阳
  const sg = new THREE.SphereGeometry(1, 72, 56); sg.scale(E[3], E[4], E[3]); sg.boundingSphere = new THREE.Sphere(new V3(), 1e5); const sun = add(sg, mat({ vert: VTX + 'out vec3 vC; void vtx(out vec3 P,out vec3 Q,out vec3 N){ put(position,normalize(position/vec3(121.,289.,121.)),P,Q,N); vC=(inverse(modelMatrix)*vec4(uCam,1.)).xyz; }', frag: SUN, uniforms: { ...share, uOpen, tN2: f(ctx.air.tN2), uPM: f(new M4()) } }), group, []); sun.position.set(E[0], E[1], E[2]);
  const uGlowC = f(new V3()), uSize = f(90), halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glow({ vert: HALO_V, frag: HALO_F, uniforms: { ...share, uSunN, uOpen, uGlowC, uSize } })); halo.frustumCulled = false; halo.renderOrder = 5; fx.add(halo);
  // ── 口
  const uJ = f(new M4()), uJP = f(new M4()), mouth = add(mouthGeo(), mat({ vert: MOUTH_V, frag: MOUTH_F, two: true, uniforms: { ...share, uJ, uJP, uThP, uGape, uPM: f(new M4()) } }), group, [2]);
  // ── 鬃毛
  const nC = mane.byteLength / 480, uWide = f(1), tMane = new THREE.DataTexture(new Float32Array(mane), 30, nC, THREE.RGBAFormat, THREE.FloatType); tMane.needsUpdate = true; let nT = 0; for (const q = tMane.image.data; q[nT * 120 + 119] > 1.5;) nT++; const uFrom = f(0); // 前 nT 片是只在近处画的头顶细活，后面是整把鬃
  const uH = f(Array.from({ length: HN }, () => new M4())), uHP = f(Array.from({ length: HN }, () => new M4())), uBlow = f(new THREE.Vector4()), uBlowP = f(new THREE.Vector4()), uWv = f(new THREE.Vector2(0, 1)), hg = new THREE.InstancedBufferGeometry(), HS = 14; { const P = [], I = []; for (let i = 0; i <= HS; i++) for (const x of [-.5, 0, .5]) P.push(x, i / HS, 0); for (let i = 0; i < HS; i++) for (let j = 0; j < 2; j++) { const k = i * 3 + j; I.push(k, k + 1, k + 3, k + 1, k + 4, k + 3); } hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); hg.setIndex(I); hg.instanceCount = nC; hg.boundingSphere = new THREE.Sphere(new V3(), 1e5); }
  const hairM = add(hg, mat({ vert: HAIR_V, cut: HAIR_C, frag: HAIR_F, side: THREE.DoubleSide, uniforms: { ...share, tMane: f(tMane), tHair: f(hair), uH, uHP, uBlow, uBlowP, uWv, uWide, uNeck, uFrom, uTuft: f(nT), uClr } }), group, [2, 3]);
  // ── 须：静态姿势是一条舒展的弧，弹簧把节点拉回去，越往梢越软
  const wg = tubeGeo(150, 10), REST = [[15.2, -15.6, 40], [18.6, -14.6, 54], [29, -17, 63], [40, -25, 66], [51, -36, 61], [60, -43, 50], [69, -45, 36], [79, -41, 22], [90, -35, 10]].map(p => new V3(...p)), rest = new THREE.CatmullRomCurve3(REST).getSpacedPoints(WN - 1), SEG = 98 / (WN - 1);
  const whis = [1, -1].map(sd => { const uN = f(rest.map(() => new V3())), uNP = f(rest.map(() => new V3())); add(wg, mat({ vert: WHIS_V, frag: WHIS_F, uniforms: { ...share, uN, uNP } }), group, [2]); return { sd, uN, uNP, v: rest.map(() => new V3()), r: rest.map(p => new V3(p.x * sd, p.y, p.z)) }; });
  // ── 钉
  const nu = new V3(...meta.nu), nv = new V3(...meta.nv), nax = new V3(...meta.nax), NP0 = new V3(...meta.np), nailG = new THREE.Group(), NQ = new THREE.Quaternion().setFromRotationMatrix(new M4().makeBasis(nu, nv, nax)); nailG.quaternion.copy(NQ); nailG.position.copy(NP0); group.add(nailG);
  const nail = add(load('nail'), bronze(b0, b1, 2), nailG), uT = f(0), uTP = f(0), uHot = f(0), shard = add(load('shard'), mat({ vert: SHARD_V, frag: IRON_F, two: true, uniforms: { ...share, uPM: f(new M4()), uT, uTP, uHot } }), nailG, [2]); shard.visible = false; let tBreak = -1, rehang = false;
  // ── 垂链：两条，一长一短，末环是断的
  const lk = linkGeo(), cg = new THREE.InstancedBufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(lk.P, 3)); cg.setAttribute('normal', new THREE.BufferAttribute(lk.N, 3)); cg.setIndex(new THREE.BufferAttribute(lk.I, 1)); const NW = 22, nL = CN + 4 + NW, now_ = new THREE.InstancedBufferAttribute(new Float32Array(nL * 16), 16), old_ = new THREE.InstancedBufferAttribute(new Float32Array(nL * 16), 16); now_.setUsage(THREE.DynamicDrawUsage); old_.setUsage(THREE.DynamicDrawUsage); cg.setAttribute('aNow', now_); cg.setAttribute('aOld', old_); cg.instanceCount = nL; cg.boundingSphere = new THREE.Sphere(new V3(), 1e5);
  const chainM = add(cg, mat({ vert: LINK_V, frag: IRON_F, uniforms: { ...share, uHot: f(0), uPM: f(new M4()) } }), group, [2]), CL = 3.05, chains = [{ n: CN, at: new V3(2.9, -1.4, 12.6), o: 0, snap: .84 }, { n: 4, at: new V3(-3, -.6, 9.4), o: CN, snap: .45 }].map(c => ({ ...c, p: Array.from({ length: c.n + 1 }, () => new V3()), q: Array.from({ length: c.n + 1 }, () => new V3()) }));

  // 缠在钉身上的两圈链：缠着的时候跟着钉走，拔到一半整圈崩开
  const wrapAt = (i, lo, o) => { const x = i / 11 * 6.28319, R = 3; return o.set(R * Math.cos(x), R * Math.sin(x), (lo ? 5.0 : 9.6) + Math.sin(x + (lo ? 1.9 : .4)) * R * (lo ? -.5 : .55)); }, wraps = Array.from({ length: NW }, (_, i) => { const lo = i < 11 ? 0 : 1, k = i % 11, p = wrapAt(k, lo, new V3()), y = wrapAt(k + .1, lo, new V3()).sub(wrapAt(k - .1, lo, new V3())).normalize(), n = new V3(p.x, p.y, 0).normalize(); n.addScaledVector(y, -n.dot(y)).normalize(); const w = i % 2 * 1.5708 + .4, x = n.clone().multiplyScalar(Math.cos(w)).add(new V3().crossVectors(y, n).multiplyScalar(Math.sin(w))); return new M4().makeBasis(x, y, new V3().crossVectors(x, y)).scale(new V3(.54, .54, .54)).setPosition(p); });
  const uGlowN = f(new V3()), uNailW = f(new V3()), ember = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glow({ vert: `uniform vec3 uNailW; uniform vec4 uPull; out vec2 vU; out float vZ; void main(){ vU=uv*2.-1.; vec4 c=viewMatrix*vec4(uNailW,1.); c.xy+=vU*mix(20.,34.,uPull.x); vZ=-c.z-6.; gl_Position=projectionMatrix*c; }`, frag: `in vec2 vU; in float vZ; uniform vec3 uGlowN; void main(){ float r=length(vU); if(r>1.) discard; float k=exp(-r*5.)*(1.-r)+pow(1.-r,3.)*.08; o=vec4(uGlowN*k*occl(vZ,14.)*smoothstep(12.,60.,vZ),0.); }`, uniforms: { uNailW, uGlowN, uPull } })); ember.frustumCulled = false; fx.add(ember);

  // ── 每帧
  chains.push(...[0, 1].map(j => ({ n: 11, o: CN + 4 + j * 11, loop: j, snap: [.34, .66][j], L: 1.71, sc: .54, p: Array.from({ length: 12 }, () => new V3()), q: Array.from({ length: 12 }, () => new V3()) })));
  const vS = new V3(), wS = new V3(), a = new V3(), b = new V3(), c = new V3(), d = new V3(), m = new M4(), mI = new M4(), mG = new M4(), qi = new THREE.Quaternion(), lp = new V3(1e9), _p = new V3(), hist = [], PM = new Map(); let isNear = true, ph = 0, first = true, tH = 0;
  const lights = [{ pos: new V3(), color: new V3(), radius: 1 }, { pos: new V3(), color: new V3(), radius: 1 }, { pos: new V3(), color: new V3(), radius: 1 }], step = (k, r, dt) => { now[k] += (set[k] - now[k]) * (1 - Math.exp(-dt * r)); };
  const W = (o, p) => o.copy(p).applyMatrix4(group.matrixWorld);
  function update(dt, t, vel) {
    const v = vel || c.set(0, 0, 0), D = Math.max(dt, 1e-4); step('eye', 5, dt); step('jaw', 5, dt); step('rage', 3, dt); step('calm', 1.2, dt); step('throat', 5, dt); if (tBreak >= 0 && set.nail > .5) now.nail = set.nail; now.nail += cl(set.nail - now.nail, -dt * .62, dt * 3);
    now.stone = uStone.value = cl(set.stone); const awake = 1 - now.stone, seen = ss(.93, .72, now.stone); /* 石皮下不动、不亮；眼缝最先露出来 */ const { rage, calm } = now, op = cl(now.eye), th = now.throat, tr = rage * .35 * Math.sin(t * 31) * Math.sin(t * 7.3);
    // 颌、眼皮
    uJP.value.copy(uJ.value); const ja = (cl(now.jaw, 0, 1.15) * 24 + (.12 + .12 * Math.sin(t * .8)) * awake + tr * now.jaw * 2) * Math.PI / 180; jawG.rotation.x = Math.max(ja, 0); jawG.updateMatrix(); jawI.updateMatrix(); uJ.value.multiplyMatrices(jawG.matrix, jawI.matrix);
    const th0 = (2.1 * seen + .25 * Math.sin(t * .7) * awake + op * 37 + tr * op * 1.5) * Math.PI / 180; lR.rotation.y = th0; lL.rotation.y = -th0; uOpen.value = op; uGape.value = ss(.02, .22, now.jaw);
    // 钉：先拔，再碎
    const pull = ss(1.12, .0, now.nail) * 1.03 - .03, br = set.nail <= 0 && now.nail < .02, pl = cl(pull), rat = Math.pow(Math.max(0, Math.sin(t * 6.1)), 6), shk = pull > .01 && pull < .995 ? .05 + .16 * pl + .10 * rat : 0; uTP.value = uT.value;
    nailG.position.copy(NP0).addScaledVector(nax, pull * 24 + Math.sin(t * 47) * shk).addScaledVector(nu, Math.sin(t * 61) * shk * .7).addScaledVector(nv, Math.sin(t * 53 + 1) * shk * .6); nailG.quaternion.copy(NQ).multiply(qi.setFromAxisAngle(a.set(0, 0, 1), Math.sin(t * 38) * shk * .10));
    if (br) { tBreak = tBreak < 0 ? 0 : tBreak + dt; } else { if (tBreak >= 0) rehang = true; tBreak = -1; } const alive = tBreak < 0; uT.value = Math.max(tBreak, 0); nail.visible = alive; shard.visible = !alive && tBreak < 5.5; uHot.value = alive ? 0 : 9 * Math.exp(-tBreak / .17);
    uPull.value.set(pl, uPull.value.y + dt * (1.6 + 11 * pl), alive ? 1 : Math.exp(-tBreak * 2.2), shk);
    group.updateMatrixWorld(true); const G = group.matrixWorld; a.setFromMatrixPosition(G); const jump = first || a.distanceTo(lp) > 260; lp.copy(a);
    for (const o of parts) { const u = o.material.uniforms; let p = PM.get(o); if (!p) PM.set(o, p = o.matrixWorld.clone()); if (jump) p.copy(o.matrixWorld); u.uPM.value.copy(p); p.copy(o.matrixWorld); if (u.uNM) u.uNM.value.setFromMatrix4(o.matrixWorld); }
    // 太阳：光量随眼缝面积；疯时发白，安详时暖
    const fl = 1 + .06 * Math.sin(t * 9.1) + .04 * Math.sin(t * 23.7) * (1 + rage), area = (.0012 + .0063 * ss(.003, .04, op) + .965 * Math.pow(op, .85)) * seen, P = 24000 * area * fl * (1 + .4 * rage) * (1 - .35 * calm); uSunC.value.set(P, P * mixv(.62, .86, rage), P * mixv(.24, .64, rage)); W(uSunP.value, a.set(E[0], E[1], E[2] + 9)); uSunN.value.set(0, 0, 1).transformDirection(G); uMood.value.set(rage, calm, th, op); uClr.value += (set.clear - uClr.value) * (1 - Math.exp(-dt * 6));
    const g = seen * (.42 * (1 - op) + (.42 + 1.0 * op) * op * set.flare) * fl * (1 + .2 * rage) * (1 - .3 * calm); uGlowC.value.set(g, g * mixv(.55, .86, rage), g * mixv(.17, .60, rage)); uSize.value = 26 + 190 * op;
    W(uThP.value, a.set(0, -20, 8)); lights[0].pos.copy(uSunP.value).addScaledVector(uSunN.value, 26); lights[0].color.set(1, mixv(.62, .86, rage), mixv(.24, .64, rage)).multiplyScalar((.5 + 3.2 * op) * seen); lights[0].radius = 50 + 130 * op; W(lights[1].pos, a.set(0, -24, 40)); lights[1].color.set(9, 2.6, .55).multiplyScalar(th * .7); lights[1].radius = 30 + 110 * th;
    { const br_ = .62 + .38 * Math.sin(t * 1.55), k = ss(.75, .5, now.stone) * (alive ? 1 : Math.exp(-tBreak * 3)) * (1 + .12 * Math.sin(t * 37) * pl); nailG.localToWorld(uNailW.value.set(0, 0, 11)); nailG.localToWorld(lights[2].pos.set(0, 7, 9)); lights[2].color.set(1, .075, .025).multiplyScalar((.55 * br_ + 7 * pl * pl) * k); lights[2].radius = 34 + 46 * pl; uGlowN.value.set(1, .045, .010).multiplyScalar((.30 * br_ + 1.0 * pl * pl) * k); ember.visible = k > .01; }
    // 鬃毛：转头历史、迎面的风
    vS.lerp(v, jump ? 1 : 1 - Math.exp(-dt * 3.2)); tH += dt; if (jump) hist.length = 0; hist.unshift({ t: tH, m: G.clone() }); while (hist.length > 2 && hist.at(-1).t < tH - HN * HD - .2) hist.pop();
    for (let k = 0; k < HN; k++) { uHP.value[k].copy(uH.value[k]); const tt = tH - k * HD; let i = 0; while (i < hist.length - 1 && hist[i + 1].t > tt) i++; const p = hist[i], q = hist[Math.min(i + 1, hist.length - 1)], w = p === q ? 0 : cl((p.t - tt) / (p.t - q.t)); for (let e = 0; e < 16; e++) uH.value[k].elements[e] = mixv(p.m.elements[e], q.m.elements[e], w); }
    uBlowP.value.copy(uBlow.value); const sp = vS.length(), bk = Math.min(sp * .022, 1.5); wS.copy(vS).multiplyScalar(sp > .01 ? -bk / sp : 0); wS.addScaledVector(U.uWind.value, .10); { a.copy(wS).applyQuaternion(qi.setFromRotationMatrix(m.extractRotation(G)).invert()); const l = Math.hypot(a.x, a.y), q = l > 1e-4 ? Math.min(l, .34) / l : 0; a.set(a.x * q, a.y * q, Math.min(a.z, 0) - .12).multiplyScalar(awake); wS.copy(a).applyQuaternion(qi.invert()); /* 风只许把鬃往后压，不许吹成一朵花 */ if (neck.lengthSq() > .01) a.copy(neck).applyQuaternion(qi.invert()).normalize(); else a.set(0, 0, -1); if (a.z > -.2) { const l = Math.hypot(a.x, a.y) || 1; a.x *= .98 / l; a.y *= .98 / l; a.z = -.2; } uNeck.value.lerp(a, jump ? 1 : 1 - Math.exp(-dt * 5)); } uBlow.value.set(wS.x, wS.y, wS.z, Math.min(sp / 90, 1)); ph += dt * (.62 + rage * 1.1 - calm * .2) * awake; uWv.value.set(ph, (.75 + .35 * rage + Math.min(sp * .004, .3)) * awake); if (jump) { uBlowP.value.copy(uBlow.value); uHP.value.forEach((h, k) => h.copy(uH.value[k])); }
    { const ds = ctx.cam.position.distanceTo(lp), k = 1 - .6 * ss(240, 1000, ds); uFrom.value = Math.round(nT * ss(190, 240, ds)); hg.instanceCount = Math.round((nC - nT) * k) + nT - uFrom.value; uWide.value = Math.pow(k, -.6); const near = ds < 340; if (near !== isNear) { isNear = near; group.traverse(o => { if (o.isMesh) near ? o.layers.enable(2) : o.layers.disable(2); }); } }
    // 须
    for (const w of whis) { const N = w.uN.value, O = w.uNP.value; for (let i = 0; i < WN; i++) O[i].copy(N[i]); const n = 2, h = Math.min(dt, .033) / n;
      if (jump) for (let i = 0; i < WN; i++) { W(N[i], w.r[i]); O[i].copy(N[i]); w.v[i].set(0, 0, 0); }
      for (let s = 0; s < n && !jump; s++) { for (let i = 0; i < WN; i++) { const x = i / (WN - 1), wa = (5.5 * x * x + .7 * x) * awake; a.copy(w.r[i]); a.x += Math.sin(t * .9 - x * 5 + w.sd) * wa * .55; a.y += Math.sin(t * 1.15 - x * 6.2 + w.sd * 1.3) * wa; a.z += Math.cos(t * .8 - x * 4.6) * wa * .5; W(b, a); if (i < 2) { N[i].copy(b); w.v[i].set(0, 0, 0); continue; } const k = mixv(260, 9, Math.pow(x, .45)), dm = mixv(16, 1.5, Math.pow(x, .5)); w.v[i].addScaledVector(c.subVectors(b, N[i]), k * h); c.copy(v).sub(w.v[i]); w.v[i].addScaledVector(c, Math.min(dm * h, .9)); w.v[i].addScaledVector(vS, -.16 * x * h * 6); N[i].addScaledVector(w.v[i], h); }
        for (let e = 0; e < 3; e++) for (let i = 1; i < WN; i++) { a.subVectors(N[i], N[i - 1]); const l = a.length() || 1, r = (l - SEG) / l; if (i <= 2) N[i].addScaledVector(a, -r); else { N[i].addScaledVector(a, -r * .62); N[i - 1].addScaledVector(a, r * .38 * (i > 2 ? 1 : 0)); } } } }
    // 链：重力摆。垂着的两条、缠在钉上的两圈都是整条的绳，绷断以后连着甩开、滑落，不散成单环
    old_.array.set(now_.array); const NM = nailG.matrixWorld, NI = mI.copy(NM).invert(), GI = mG.copy(G).invert(); for (const k of chains) { const L = k.L || CL, sc = k.sc || 1, loop = k.loop !== undefined, was = k.free && !(jump || rehang), free = k.free = !alive || pl > k.snap; if (jump || rehang || !free) k.ft = 0; else k.ft += dt;
      if (loop && !free) { const ls = ss(k.snap - .12, k.snap, pl); for (let i = 0; i <= k.n; i++) { wrapAt(i - .5, k.loop, k.p[i]).applyMatrix4(NM); k.q[i].copy(k.p[i]).addScaledVector(v, -D); } for (let i = 0; i < k.n; i++) { m.multiplyMatrices(NM, wraps[k.loop * 11 + i]); if (ls > 0) { m.elements[12] += Math.sin(t * 71 + i) * .13 * ls; m.elements[13] += Math.sin(t * 83 + i * 2) * .13 * ls; } m.toArray(now_.array, (k.o + i) * 16); } continue; } // 快崩的那圈先颤起来
      if (!loop) { nailG.localToWorld(a.copy(k.at)); if (jump || rehang) for (let i = 0; i <= k.n; i++) { k.p[i].copy(a); k.p[i].y -= i * L; k.q[i].copy(k.p[i]); } }
      else if (!was) for (let i = 0; i <= k.n; i++) { a.copy(k.p[i]).applyMatrix4(NI); a.z = 0; a.normalize().multiplyScalar(7 + 9 * i / k.n); a.z = 5 + 4 * i / k.n; a.transformDirection(NM).multiplyScalar(9 + 9 * i / k.n); k.q[i].addScaledVector(a, -D); } // 从断口那头甩开
      for (let i = free ? 0 : 1; i <= k.n; i++) { b.subVectors(k.p[i], k.q[i]).multiplyScalar(.992); b.addScaledVector(c.copy(v).multiplyScalar(D).sub(b), .012); k.q[i].copy(k.p[i]); k.p[i].add(b); k.p[i].y -= 9.8 * 1.6 * D * D; } if (!free) { k.q[0].copy(k.p[0]); k.p[0].copy(a); }
      for (let e = 0; e < 14; e++) { for (let i = 1; i <= k.n; i++) { a.subVectors(k.p[i], k.p[i - 1]); const l = a.length() || 1, r = (l - L) / l, w0 = i === 1 && !free ? 0 : .5; k.p[i].addScaledVector(a, -r * (1 - w0)); k.p[i - 1].addScaledVector(a, r * w0); }
        if (e % 3 === 0) for (let i = free ? 0 : 1; i <= k.n; i++) { a.copy(k.p[i]).applyMatrix4(GI); const zf = 51.5 - Math.max(0, a.y - 44) * .35; if (a.z < zf && a.z > zf - 14 && a.y > 16 && a.y < 58) { a.z += (zf - a.z) * .6; k.p[i].copy(a).applyMatrix4(G); } if (loop && alive) { a.copy(k.p[i]).applyMatrix4(NI); const r = Math.hypot(a.x, a.y); if (r < 2.9 && a.z < 17) { a.x *= 2.9 / r; a.y *= 2.9 / r; k.p[i].copy(a).applyMatrix4(NM); } } } }
      const s0 = free ? 1 - ss(2.2, 3.8, k.ft) : 1; for (let i = 0; i < k.n; i++) { a.subVectors(k.p[i + 1], k.p[i]).normalize(); b.set(1, 0, 0).transformDirection(G); b.addScaledVector(a, -b.dot(a)).normalize(); c.crossVectors(b, a); d.copy(b).multiplyScalar(Math.cos(i * 1.5708 + .3)).addScaledVector(c, Math.sin(i * 1.5708 + .3)); c.crossVectors(d, a); const mid = _p.addVectors(k.p[i], k.p[i + 1]).multiplyScalar(.5), s = sc * Math.max(1e-3, free ? s0 * ss(4, 12, mid.distanceTo(ctx.cam.position)) : 1); m.makeBasis(d.multiplyScalar(s), b.copy(a).multiplyScalar(s), c.multiplyScalar(s)); m.setPosition(mid); m.toArray(now_.array, (k.o + i) * 16); } } 
    if (jump || rehang) old_.array.set(now_.array); rehang = false; now_.needsUpdate = old_.needsUpdate = true; first = false;
  }
  scene.add(group);
  return { group, update, set, now, lights, neck, parts: { hairM, mouth, halo }, eyePos: o => W(o, a.set(E[0], E[1], E[2] + 11)), eyeDir: o => o.set(0, 0, 1).transformDirection(group.matrixWorld), mouthPos: o => o.set(0, -24 - 8 * cl(now.jaw), 46).applyMatrix4(group.matrixWorld), nailDir: o => o.copy(nax).transformDirection(group.matrixWorld), nailPos: o => nailG.localToWorld(o.set(0, 0, 19)), crownPos: o => o.set(0, 59, 41).applyMatrix4(group.matrixWorld), holePos: o => o.copy(NP0).applyMatrix4(group.matrixWorld) };
}
