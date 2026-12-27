// 烛龙的身体：脊柱曲线 → 皮肤筒、几万片真几何大鳞、腹甲、背鳍、鬃毛、尾鳍、镇龙钉和断链
// 接口：setSpine(pos,up)→update(dt,t)；set.rage/calm/frost/wave；at/nearest/radius/frame 查表面；nails[i].pos 钉根、dir 朝外、head 钉帽；hitNail/breakNail/resetNails；瞬移后调 cut()
// 所有部件都没有逐实例属性：gl_InstanceID 查可见块列表 → 行列号 → 沿脊柱摆放，全在显卡上算
import * as THREE from 'three';
import { COMMON } from '../gfx/glsl.js';
const N = 201, SEG = 10, LEN = (N - 1) * SEG, SUB = 4, NS = (N - 1) * SUB + 1, DS = SEG / SUB, V3 = THREE.Vector3;
const THB = 2.24, BW = 1.02, NL = 8, LISTW = 1024, SCL = 2.3, ROWS = 8; // 鳞区边界角、腹甲半宽（弧度）、钉数、列表宽、鳞长占几行、每块几行
const sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), h1 = n => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
// 石皮：没揭晓前它是山的一部分。uStone 是剥落的圆心和半径，圈外还是石头，圈边上烧着一道火
const STONE = /* glsl */`
uniform vec4 uStone; uniform float uStoneK;
void shade(inout Surf s){ shade0(s); if(uStoneK<.002) return; vec4 a=texture(tN2,s.P.xz*.0061+s.P.y*.0043),b=texture(tN2,s.P.xy*.037+s.P.z*.021),c=texture(tN2,s.P.zy*.16); float R=distance(s.P,uStone.xyz)+(a.g-.5)*110.+(b.r-.5)*22., k=uStoneK*smoothstep(uStone.w-3.,uStone.w+3.,R), e=uStoneK*smoothstep(uStone.w+16.,uStone.w+1.,R)*smoothstep(uStone.w-46.,uStone.w-1.,R); if(k+e<.002) return;
  Surf q=s; float g=lum(s.alb); q.alb=mix(vec3(.058,.055,.050),vec3(.130,.120,.104),sat(a.b*.7+b.g*.5-.1))*(.60+.62*sat(g*2.4+c.r*.45))*(.8+.35*sin(s.P.y*.42+a.r*9.)); float ms=smoothstep(.30,.85,s.N.y*.7+b.b*.8-.15); q.alb=mix(q.alb,vec3(.050,.066,.026)*(.5+c.g),ms*.85); q.metal=0.; q.rough=.94; q.emi=vec3(0.); q.tran=vec3(0.); q.sheen=0.; q.hair=vec3(0.); q.snow=1.; bounce(q);
  s.alb=mix(s.alb,q.alb,k); s.metal*=1.-k; s.rough=mix(s.rough,.94,k); s.emi=mix(s.emi,q.emi,k)+vec3(9.,2.1,.35)*e*e*(.4+1.2*c.b); s.tran*=1.-k; s.sheen*=1.-k; if(k>.4) s.hair=vec3(0.); }`, stony = f => (/sampler2D[^;]*\btN2\b/.test(f) ? '' : 'uniform sampler2D tN2;\n') + f.replace(/void shade\(inout Surf s\)/, 'void shade0(inout Surf s)') + STONE;
// 身子粗细：颈收、胸前壮、腰收、胯又鼓一点、尾渐细。单调三次插值；头九十米往颅后鼓上去（SK 是颅后的平均半径，真形状在 skin 里）
const GIRTH = [[-30, 19.6], [90, 18.6], [170, 17.9], [250, 20], [350, 24.3], [440, 25.8], [550, 24.6], [720, 21.6], [880, 20], [1000, 20.7], [1120, 22.6], [1230, 22.2], [1400, 19], [1550, 15.4], [1700, 11.4], [1850, 6.2], [1950, 2.5], [2000, 1]], SK = 40;
const GM = GIRTH.map(([x, y], i) => { const p = GIRTH[i - 1], q = GIRTH[i + 1]; if (!p || !q) return 0; const a = (y - p[1]) / (x - p[0]), b = (q[1] - y) / (q[0] - x); return a * b <= 0 ? 0 : 2 * a * b / (a + b); });
export const radius0 = s => { s = clamp(s, -30, 2000); let i = 0; while (s > GIRTH[i + 1][0]) i++; const [x0, y0] = GIRTH[i], [x1, y1] = GIRTH[i + 1], h = x1 - x0, t = (s - x0) / h, t2 = t * t, t3 = t2 * t, r = y0 * (2 * t3 - 3 * t2 + 1) + y1 * (3 * t2 - 2 * t3) + h * (GM[i] * (t3 - 2 * t2 + t) + GM[i + 1] * (t3 - t2)); return SK + (r - SK) * sst(16, 92, s); };
// 皮面真正的半径（和 GLSL 里的 skin 是同一个式子）：腹面压平，颈上两条肌肉，颅后是面具后口那个上高下窄的方圆，贴着铜沿鼓一圈肉
const skin = (s, th, r) => { const x = Math.PI - Math.abs(th), c = Math.cos(th), y = Math.max(1 - x * x * 2, 0), k = 1 - sst(16, 92, s), g = Math.exp(-(((Math.abs(th) - .72) / .34) ** 2)) * sst(50, 150, s) * (1 - sst(280, 460, s)); r *= 1 + (.06 * g - .075 * y * y) * (1 - k) + .016 * Math.sin(s * .061 + 1.7 * Math.sin(s * .017)) * Math.cos(2 * th + s * .011); if (k > 0) { const u = Math.max(c, 0), q = Math.pow((Math.abs(c) / (c > 0 ? 50.5 : 39 + 4.5 * Math.exp(-(((s + 1) / 10) ** 2)) - 4 * (1 - sst(-18, -9, s)))) ** 4 + (Math.abs(Math.sin(th)) / (37 - 3 * (1 - sst(-22, -12, s)))) ** 4, -.25) + 13.5 * u ** 1.5 * sst(-4, 21, s) + 1.6 * sst(0, 14, s) + 3 * c * (1 - sst(0, 60, s)) + 1.6 * (1 - u) * Math.exp(-(((s - 3.5) / 4) ** 2)); r += k * (q - SK); } return r; };

// ───────── 公共 GLSL
const SF = /* glsl */`
uniform vec3 uWave, uWaveP; uniform vec4 uMode, uModeP; // rage calm frost 呼吸相位
uniform vec4 uNl[8], uNg[8]; // 钉：s θ 腐烂 发光；伤口金光 愈合半径 抖 —
#define bump(x) exp(-(x)*(x))
float waveAt(float s,vec3 W){ float x=(s-W.x)/(W.y*.5); return W.z*bump(x); }
float angd(float a){ return a-6.2831853*floor(a/6.2831853+.5); }
float woundD(float s,float th,float r,int i){ return length(vec2(s-uNl[i].x,angd(th-uNl[i].y)*r)); }
`;
const SP = SF + /* glsl */`
uniform highp sampler2D tSp, tRow, tList;
struct Fr{ vec3 p,u,t,b,k,v; float r,dr; };
float skin(float s,float th,float r){ float x=PI-abs(th),c=cos(th),y=max(1.-x*x*2.,0.),k=1.-smoothstep(16.,92.,s),g=bump((abs(th)-.72)/.34)*smoothstep(50.,150.,s)*(1.-smoothstep(280.,460.,s)); r*=1.+(.06*g-.075*y*y)*(1.-k)+.016*sin(s*.061+1.7*sin(s*.017))*cos(2.*th+s*.011); if(k>0.){ float u=max(c,0.),q=pow(pow(abs(c)/(c>0.?50.5:39.+4.5*bump((s+1.)/10.)-4.*(1.-smoothstep(-18.,-9.,s))),4.)+pow(abs(sin(th))/(37.-3.*(1.-smoothstep(-22.,-12.,s))),4.),-.25)+13.5*pow(u,1.5)*smoothstep(-4.,21.,s)+1.6*smoothstep(0.,14.,s)+3.*c*(1.-smoothstep(0.,60.,s))+1.6*(1.-u)*bump((s-3.5)/4.); r+=k*(q-${SK.toFixed(1)}); } return r; }
// 换成这个角度上的真半径，顺便给出两个方向的坡度
vec2 flesh(inout Fr F,float s,float th){ float r=skin(s,th,F.r),a=skin(s+1.,th,F.r+F.dr),b=skin(s,th+.03,F.r); F.r=r; return vec2(a-r,(b-r)/(.03*r)); }
Fr fr(float s,int o){ float x=clamp(s/${DS.toFixed(3)},-10.,${(NS + 5).toFixed(1)}); int i=clamp(int(floor(x)),0,${NS - 2}); float f=x-float(i); Fr F;
  vec4 a=texelFetch(tSp,ivec2(i,o),0),b=texelFetch(tSp,ivec2(i+1,o),0); F.p=mix(a.xyz,b.xyz,f); F.r=mix(a.w,b.w,clamp(f,0.,1.)); F.dr=(b.w-a.w)/${DS.toFixed(3)};
  F.u=mix(texelFetch(tSp,ivec2(i,o+1),0).xyz,texelFetch(tSp,ivec2(i+1,o+1),0).xyz,f); vec3 t0=texelFetch(tSp,ivec2(i,o+2),0).xyz,t1=texelFetch(tSp,ivec2(i+1,o+2),0).xyz; F.t=normalize(mix(t0,t1,f)); F.k=(t1-t0)/${DS.toFixed(3)};
  F.v=mix(texelFetch(tSp,ivec2(i,o+3),0).xyz,texelFetch(tSp,ivec2(i+1,o+3),0).xyz,f); F.u=normalize(F.u-F.t*dot(F.u,F.t)); F.b=cross(F.t,F.u); return F; }
vec4 rowAt(float q){ float i=floor(q); return mix(texelFetch(tRow,ivec2(int(i),0),0),texelFetch(tRow,ivec2(int(i)+1,0),0),q-i); }
ivec2 pick(int K){ return ivec2(texelFetch(tList,ivec2(gl_InstanceID/K,LROW),0).rg); } // 块号、最近的钉
vec4 pick4(int K){ return texelFetch(tList,ivec2(gl_InstanceID/K,LROW),0); } // 再加：被抖落后的秒数、随机
vec3 lim(vec3 v,float m){ float l=length(v); return l>m?v*m/l:v; }
`;
// 鳞的外形：x∈[-1,1] 半宽单位，v 根→尖
const SH = /* glsl */`
float hw(float v){ return v<.42?mix(.84,1.,smoothstep(0.,.42,v)):pow(max(1.-pow((v-.42)/.58,2.15),0.),.60); }
`;
const hw = v => v < .42 ? .84 + .16 * sst(0, .42, v) : Math.pow(Math.max(1 - Math.pow((v - .42) / .58, 2.15), 0), .60);
// 身上的积尘、苔、旧伤：身体坐标，鳞和远处的筒用同一份
const MASK = /* glsl */`
uniform sampler2D tN2;
vec4 mask(float s,float th,float r){ vec2 p=vec2(s,th*r)*.0031; vec4 a=textureLod(tN2,p,0.),b=textureLod(tN2,p*3.7+.3,0.); float up=smoothstep(1.9,.5,abs(th));
  float m=smoothstep(.56,.7,a.r*.65+b.r*.35+up*.12-.06)*up, d=smoothstep(.36,.72,b.g*.5+a.b*.4+up*.16), sc=smoothstep(.70,.78,textureLod(tN2,p*2.1+.61,0.).r); return vec4(m,d,sc,a.g*.5+b.r*.5); }
`;
// 朱漆：鳞与远处的筒共用
const LAC = /* glsl */`
uniform sampler2DArray tA, tB; uniform float uGlowK;
vec3 heat(float x){ return x<.5?mix(vec3(.25,.006,.0),vec3(1.6,.10,.008),x*2.):mix(vec3(1.6,.10,.008),vec3(5.,1.25,.16),x*2.-1.); }
// 云海是一面大反光板：月光、日光打在云上再从底下兜回来
void bounce(inout Surf s){ float d=.5-.5*s.N.y; vec3 cl=uKeyCol*max(uKeyDir.y,.12)*.24+uAmbDown*.35+uEyeCol*uEyeP.z*.022, a=cl*(.30+.70*d*d)*1.3+ambient(mix(s.N,s.V,.35))*.9; a=mix(a,vec3(lum(a)*1.25),.55); s.emi+=s.alb*(1.-.5*s.metal)*a*1.18*(1.-.5*sat(dot(s.N,uKeyDir)*1.4))*s.ao*(.55+.45*s.ao);
  vec3 R=reflect(-s.V,s.N),f0=mix(vec3(.04),s.alb,s.metal); float dn=smoothstep(.22,-.3,R.y); s.emi+=cl*1.3*dn*(f0+(max(vec3(1.-s.rough),f0)-f0)*pow(1.-sat(dot(s.N,s.V)),5.))*(1.-.6*s.rough)*s.ao; }
// n 漆面；h 每片随机；m 遮罩（苔 尘 伤 噪）；k 发光量；rot 腐烂；T/B 切线
void lacquer(inout Surf s,vec2 x,vec4 a,vec4 b,vec4 h,vec4 m,float k,float rot,vec3 T,vec3 B,float far,float wall){
  vec2 n=(a.xy*2.-1.)*(1.-wall); vec3 N0=s.N; s.N=normalize(s.N+(B*n.x+T*n.y)*1.15*far);
  float seam=b.a, chip=b.r, crk=b.g, ao=a.z, v=x.y;
  vec3 deep=vec3(.115,.0045,.0035), ver=vec3(.40,.017,.010), hot=vec3(.58,.055,.018);
  float tone=smoothstep(.12,.85,v)*.75+.25*seam; vec3 c=mix(deep,ver,sat(tone*1.15-.1+(h.x-.5)*.5)); c=mix(c,hot,smoothstep(.75,1.,h.y)*.55*tone); c*=mix(.55,1.15,h.z)*(.8+.4*m.w);
  float gold=a.w*smoothstep(-.25,.35,h.w-.18+tone*.3)*(1.-m.z*.8); chip=max(chip,smoothstep(.0,.05,b.b*.75+.25*h.y-1.02+m.z*.62)*step(.01,m.z));
  vec3 under=mix(vec3(.012,.009,.008),vec3(.075,.036,.02),b.b);
  float ro=mix(.10,.27,b.b)+.10*h.x*h.x, me=0.; 
  c=mix(c,under,chip*(1.-wall)); ro=mix(ro,.78,chip*(1.-wall)); c=mix(c,c*.18,crk); 
  gold=max(gold*(1.-chip),wall*step(.38,h.w)*.75); c=mix(c,vec3(.78,.46,.13)*mix(.55,1.,b.b),gold); me=gold*.95; ro=mix(ro,.36+.2*b.b,gold); 
  // 尘落在缝里和朝上的面，苔从缝里往外长
  float up=sat(s.N.y*.7+.45), dst=m.y*sat(up*1.1)*smoothstep(.62,.0,seam+(b.b-.5)*.7+.35*h.z-.12)*.42; c=mix(c,vec3(.15,.098,.062)*(.5+.7*b.b),dst*.72); ro=mix(ro,.92,dst); me*=1.-dst;
  float ms=smoothstep(.35,.62,m.x*(1.25-seam*.75)*(.55+.6*up)+(b.b-.5)*.38); vec3 mc=mix(vec3(.022,.034,.008),vec3(.095,.115,.022),b.b*b.b*1.3)*(.7+.6*h.y); c=mix(c,mc,ms); ro=mix(ro,1.,ms); me*=1.-ms; s.sheen=.14*tone*(1.-gold)*(1.-dst)+ms*.5; 
  s.ao=mix(1.,ao,.85)*mix(.32,1.,smoothstep(0.,.42,seam)); 
  // 钉伤：焦黑、发亮的脓血、裂缝里的暗火
  if(rot>.001){ float rr=sat(rot*1.5-(1.-b.b)*.45); c=mix(c,mix(vec3(.008,.006,.007),vec3(.05,.012,.016),b.b*.6),rr); ro=mix(ro,mix(.75,.16,smoothstep(.45,.6,m.w+b.b*.3)),rr); me*=1.-rr; s.N=normalize(s.N+(vec3(b.b,a.z,b.g)-.5)*rr*.5); s.emi+=heat(.34)*crk*smoothstep(.2,1.,rot)*1.1; }
  // 霜：先从缝和棱上起
  float fz=uMode.z; if(fz>0.){ float ed=max(a.w,exp(-pow(max(1.-v,0.)*4.,2.))); float f=smoothstep(1.16-fz*.42,1.46-fz*.40,.40*up+.42*b.b+.42*ed+.22*(1.-seam)+.3*(m.w-.3)); c=mix(c,vec3(.55,.66,.76),f*.8); ro=mix(ro,.55,f); me*=1.-f; s.sheen+=f*.5; }
  // 缝里的光：离上一片鳞的边越近越亮
  if(k>.001){ float g=exp(-seam*mix(9.,5.,sat(k)))*(1.-wall*.55)+crk*.10; float fl=.6+.8*m.w; s.emi+=heat(sat(sqrt(k)*.70*g*fl*(.75+.5*h.y)+.04))*g*min(k,1.6)*fl*uGlowK*(1.-ms*.5)*.62; }
  if(uSnow>0.){ float q=smoothstep(.66,.90,s.N.y*.52+(1.-seam)*.36*sat(s.N.y*2.+.4)+(b.b-.5)*.6+(m.w-.5)*.6+uSnow*.06)*sat(uSnow*1.6); c=mix(c,vec3(.80,.85,.93),q); ro=mix(ro,.7,q); me*=1.-q; s.sheen*=1.-q; s.ao=mix(s.ao,1.,q*.5); }
  s.alb=c; s.rough=ro; s.metal=me; s.snow=0.; bounce(s); }
`;
// 顶点里：一片鳞的摆放
const PLACE = /* glsl */`
// 局部 (X 横,Y 纵,H 高) 米 → 世界。绕根部抬起 a，弯在半径 r 的筒上
void place(Fr F,float th,vec3 q,vec3 n,float a,float yaw,out vec3 P,out vec3 Nn,out vec3 T){
  float ca=cos(a),sa=sin(a); q=vec3(q.x,q.y*ca-q.z*sa,q.y*sa+q.z*ca); n=vec3(n.x,n.y*ca-n.z*sa,n.y*sa+n.z*ca); float cy=cos(yaw),sy=sin(yaw); q.xy=mat2(cy,sy,-sy,cy)*q.xy; n.xy=mat2(cy,sy,-sy,cy)*n.xy; vec3 ty=vec3(-sy*ca,cy*ca,sa);
  float g=th+q.x/F.r,c0=cos(g),s0=sin(g); vec3 d=F.u*c0+F.b*s0, e=-F.u*s0+F.b*c0; float kn=dot(F.k,d);
  P=F.p+d*(F.r+q.z+.5*kn*q.y*q.y)+F.t*q.y; Nn=normalize(e*n.x+F.t*n.y+d*n.z); T=e*ty.x+F.t*ty.y+d*ty.z; }
`;

// ───────── 烘焙：12 种鳞面。A=法线xy 凹蔽 描金；B=剥落 裂纹 杂色 缝距
const BAKE = /* glsl */`
uniform float uL; layout(location=0) out vec4 o;
const vec2 S=vec2(2.03,5.); const float LR=1./${SCL};
#define bump(x) exp(-(x)*(x))
` + SH + /* glsl */`
uniform sampler2D tSd, tH; float sd(vec2 p){ return texture(tSd,vec2(abs(p.x)/2.7,(p.y+.05)/1.95)).r; }
float n3(vec2 p,float z){ return vnoise(vec3(p,z+uL*13.7)); } float f3(vec2 p,float z){ return fbm(vec3(p,z+uL*13.7)); }
vec2 vor(vec2 p,float z){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 h=hash22(i+g+z*7.+uL*31.); float d=length(g+h*.92-f); if(d<a){ b=a; a=d; } else b=min(b,d); } return vec2(a,b-a); }
float big(vec2 p){ // 一两道从边上裂进来的大口子
  float r=1.; for(int i=0;i<2;i++){ float h=hash1(uL*3.1+float(i)*17.); if(h<.45) continue; float s0=hash1(uL*5.3+float(i)*9.)>.5?1.:-1., v0=.45+.45*hash1(uL*7.7+float(i)*5.); vec2 A=vec2(s0*hw(v0),v0)*S, D=normalize(vec2(-s0*(.6+.5*h),-(.25+.9*hash1(uL+float(i))))); vec2 w=p*S-A; float t=dot(w,D), l=.7+1.6*fract(h*7.); float off=dot(w,vec2(-D.y,D.x))+(n3(vec2(t*2.2,float(i)*9.),3.)-.5)*.6+(n3(vec2(t*9.,float(i)*9.),5.)-.5)*.10; float wd=.06*sat(1.-t/l); if(t>-.2&&t<l) r=min(r,smoothstep(wd*.45,wd+.02,abs(off))); } return 1.-r; }
float craze(vec2 p){ vec2 m=p*S; m+=(vec2(n3(m*.9,1.),n3(m*.9,2.))-.5)*.7; vec2 a=vor(m*vec2(.75,2.1),1.), b=vor(m*vec2(2.1,4.6)+7.,2.); float k=smoothstep(.35,.62,f3(m*.5,8.)); return max((1.-smoothstep(.0,.055,a.y))*(.35+.65*k),(1.-smoothstep(.0,.06,b.y))*k*.55); }
float chipM(vec2 p,float e,float bg){ vec2 m=p*S; float n=f3(m*1.3,20.)*.62+f3(m*5.,21.)*.38; float t=.66-.17*exp(-max(e,0.)*3.2)-.10*bg-.05*hash1(uL*1.9); return smoothstep(t-.012,t+.012,n); }
float H(vec2 p,float e,float cp,float cz,float bg){ vec2 m=p*S; float h=0.;
  h+=.050*smoothstep(.0,.07,e)*(1.-smoothstep(.13,.22,e))-.022*bump((e-.26)/.05); h+=.010*(1.-smoothstep(.0,.025,abs(e-.40)));
  float w=e+(f3(m*.7,4.)-.5)*.3; h+=.006*sin(w*34.)*exp(-max(e-.4,0.)*.75)*smoothstep(.45,.65,e);
  h+=.03*exp(-m.x*m.x*1.2)*smoothstep(1.,.6,p.y);
  float fan=m.x/(.35+p.y); h+=.010*(n3(vec2(fan*16.,p.y*2.),6.)-.5)*smoothstep(.3,.8,e); h+=.11*(n3(m*.8,7.)-.5)+.045*(n3(m*2.3,9.)-.5)+.012*(n3(m*6.5,12.)-.5)+.003*(n3(m*24.,10.)-.5);
  h-=.020*cp-.006*cp*n3(m*14.,11.); h-=.014*cz; h-=.07*bg; return h; }
void main(){ vec2 p=vec2(vUv.x*2.-1.,vUv.y); vec2 m=p*S; float e=sd(p);
#if PASS==0
  float bg=big(p),cp=chipM(p,e,bg),cz=craze(p); o=vec4(H(p,e,cp,cz,bg),cp,cz,bg);
#else
  vec4 c0=texture(tH,vUv);
#if PASS==1
  vec2 d=vec2(1./512.,0.); float hx=texture(tH,vUv+d.xy).r-texture(tH,vUv-d.xy).r, hy=texture(tH,vUv+d.yx).r-texture(tH,vUv-d.yx).r; vec2 g=-vec2(hx/(2.*S.x),hy/S.y)*256.; float cav=0.; for(int i=0;i<12;i++){ float a=float(i)*2.4,r=.02+.016*float(i); cav+=max(textureLod(tH,vUv+vec2(cos(a),sin(a))*r/vec2(2.*S.x,S.y),0.).r-c0.r,0.)/r; }
    float ln=(1.-smoothstep(.15,.20,e))*smoothstep(-.02,.03,e), l2=1.-smoothstep(.018,.034,abs(e-.40)); float wr=f3(m*2.4,30.)*.6+f3(m*9.,31.)*.4; float g0=max(ln*smoothstep(.60,.50,wr),l2*smoothstep(.52,.44,wr)*.9); g0=max(g0,smoothstep(.70,.73,f3(m*2.7,33.)*.7+f3(m*11.,34.)*.3)*.8); g0*=1.-c0.a;
    o=vec4(clamp(g*.5,-1.,1.)*.5+.5,sat(1.-cav*.55),g0);
#else
  float se=9.; for(int i=0;i<5;i++){ vec2 c=i<2?vec2(i==0?-.862:.862,-LR):vec2(float(i-3)*1.724,-2.*LR); se=min(se,-sd(p-c)); } o=vec4(c0.g,max(c0.b*.8,c0.a),sat(f3(m*1.7,40.)*.5+n3(m*7.,41.)*.3+n3(m*29.,42.)*.2),sat(se/1.4));
#endif
#endif
}
`;
const NLAY = 12;
// 三遍各一个着色器：先发起编译，paint() 等都就绪了再画，主线程不用等
function bakeScales(r) {
  const D = 192, sd = new Uint16Array(D * D), pt = Array.from({ length: 65 }, (_, i) => { const v = 1 - (1 - i / 64) ** 2; return [hw(v) * 2.03, v * 5]; });
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) { const px = (x + .5) / D * 2.7, pv = (y + .5) / D * 1.95 - .05, X = px * 2.03, Y = pv * 5; let d = 99; for (let i = 0; i < 64; i++) { const [ax, ay] = pt[i], ex = pt[i + 1][0] - ax, ey = pt[i + 1][1] - ay, t = clamp(((X - ax) * ex + (Y - ay) * ey) / (ex * ex + ey * ey), 0, 1); d = Math.min(d, Math.hypot(X - ax - ex * t, Y - ay - ey * t)); } sd[y * D + x] = THREE.DataUtils.toHalfFloat(pv > 0 && pv < 1 && px < hw(pv) ? d : -d); }
  const tSd = new THREE.DataTexture(sd, D, D, THREE.RedFormat, THREE.HalfFloatType); tSd.minFilter = tSd.magFilter = THREE.LinearFilter; tSd.needsUpdate = true;
  const h = new THREE.WebGLRenderTarget(512, 512, { type: THREE.FloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const uL = { value: 0 }, tH = { value: null }, ms = [0, 1, 2].map(PASS => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { PASS }, uniforms: { uL, tSd: { value: tSd }, tH: PASS ? tH : { value: null } }, vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: COMMON + 'in vec2 vUv;\n' + BAKE, depthTest: false, depthWrite: false }));
  const g = new THREE.PlaneGeometry(2, 2), tmp = new THREE.Scene(), sc = new THREE.Scene(), c = new THREE.OrthographicCamera(), q = new THREE.Mesh(g, ms[0]); q.frustumCulled = false; sc.add(q); ms.forEach(m => tmp.add(new THREE.Mesh(g, m)));
  const out = [0, 1].map(() => new THREE.WebGLArrayRenderTarget(512, 512, NLAY, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false, anisotropy: 8 }));
  r.setRenderTarget(h); r.compile(tmp, c); r.setRenderTarget(null);
  const paint = async () => {
    while (!ms.every(m => r.properties.get(m).currentProgram.isReady())) await new Promise(ok => setTimeout(ok, 16));
    const pass = (m, t, l) => { q.material = m; r.setRenderTarget(t, l); r.render(sc, c); };
    for (let l = 0; l < NLAY; l++) { uL.value = l; tH.value = null; pass(ms[0], h); tH.value = h.texture; pass(ms[1], out[0], l); pass(ms[2], out[1], l); }
    r.setRenderTarget(null); h.dispose(); tSd.dispose(); g.dispose(); ms.forEach(m => m.dispose());
  };
  return { tex: out.map(t => t.texture), paint };
}

// ───────── 几何
// 鳞：上面网格 + 边墙 + 底面。属性：position=(横 米,纵 米,高 米) 参考尺寸；sh=(x,v,墙)
const FACE = [2.03, 5], THK = .2;
const topH = (x, v) => { const h = Math.max(hw(v), 1e-3), a = clamp(x / h, -1, 1); return -.08 + .98 * v + .36 * (1 - a * a) * Math.pow(Math.sin(Math.PI * Math.pow(v, .85)), .8) * h - .16 * sst(.8, 1, v) ** 2; };
function scaleGeo(nu, nv, rings, under) {
  const P = [], Nn = [], S = [], I = [], add = (x, v, h, n, w, ex = 0, ey = 0) => (P.push(x * FACE[0] + ex, v * FACE[1] + ey, h), Nn.push(...n), S.push(x, v, w), P.length / 3 - 1);
  const V = Array.from({ length: nv + 1 }, (_, j) => 1 - Math.pow(1 - j / nv, 1.5)); if (nv < 3) V[1] = .5;
  const nrm = (x, v) => { const d = .004, hx = (topH(x + d, v) - topH(x - d, v)) / (2 * d * FACE[0]), hy = (topH(x, Math.min(v + d, 1)) - topH(x, v - d)) / ((Math.min(v + d, 1) - v + d) * FACE[1]), l = Math.hypot(hx, hy, 1); return [-hx / l, -hy / l, 1 / l]; };
  const top = V.map(v => Array.from({ length: nu + 1 }, (_, i) => { const x = (i / nu * 2 - 1) * hw(v); return add(x, v, topH(x, v), nrm(x * .985, v), 0); }));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = top[j][i], b = top[j][i + 1], c = top[j + 1][i], d = top[j + 1][i + 1]; I.push(a, b, d); if (j < nv - 1) I.push(a, d, c); }
  // 外沿：左根→尖→右根
  const E = []; for (let j = 0; j <= nv; j++) E.push([-hw(V[j]), V[j]]); for (let j = nv - 1; j >= 0; j--) E.push([hw(V[j]), V[j]]);
  if (rings) {
    const R = rings === 3 ? [[0, 0, .8, .6], [.05, -.05, .95, .3], [.06, -.14, .95, -.3], [-.05, -THK, .3, -.95]] : [[0, 0, .8, .6], [.03, -THK, .8, -.6]];
    const L = E.map(([x, v], k) => { const p = E[Math.max(k - 1, 0)], q = E[Math.min(k + 1, E.length - 1)]; let tx = (q[0] - p[0]) * FACE[0], ty = (q[1] - p[1]) * FACE[1], l = Math.hypot(tx, ty) || 1; const ox = -ty / l, oy = tx / l, h = topH(x, v); return R.map(([o, dz, no, nz]) => { const f = .45 + .55 * sst(0, .5, v); return add(x, v, h + dz * f, [ox * no, oy * no, nz], 1, ox * o, oy * o); }); });
    for (let k = 0; k < L.length - 1; k++) for (let i = 0; i < R.length - 1; i++) { const a = L[k][i], b = L[k + 1][i], c = L[k][i + 1], d = L[k + 1][i + 1]; I.push(a, b, d, a, d, c); }
    if (under) { const u = V.map(v => [-1, 0, 1].map(a => { const x = a * hw(v) * .97; return add(x, v, topH(hw(v), v) - THK + (a ? 0 : .22 * hw(v) * Math.sin(Math.PI * v)), [0, .1, -1], 2); })); for (let j = 0; j < nv; j++) for (let i = 0; i < 2; i++) { const a = u[j][i], b = u[j][i + 1], c = u[j + 1][i], d = u[j + 1][i + 1]; I.push(a, d, b, a, c, d); } }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(Nn), 3)); g.setAttribute('sh', new THREE.BufferAttribute(new Float32Array(S), 3)); g.setIndex(I); return g;
}
// 一片腹甲：position=(横 -1..1, 纵, 边墙 0..1)。纵 <0 是掖在前一片底下的根；左右两头和后沿各折下去两圈，有厚度也有倒扣
function plateGeo(na, nv) {
  const A = [[-1, 1], [-1, .5]], V = [[-1, 0], [0, 0]], P = [], I = []; for (let i = 0; i <= na; i++) { const x = i / na * 2 - 1; A.push([Math.sign(x) * (1 - (1 - Math.abs(x)) ** 1.35), 0]); } A.push([1, .5], [1, 1]); for (let j = 1; j <= nv; j++) V.push([1 - (1 - j / nv) ** 1.6, 0]); V.push([1, .5], [1, 1]);
  for (const [v, w] of V) for (const [a, b] of A) P.push(a, v, Math.max(w, b)); const n = A.length; for (let j = 0; j < V.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; I.push(a, a + n + 1, a + 1, a, a + n, a + n + 1); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); return g;
}
// 平面参数网格：uv 两个数
function gridGeo(nu, nv) { const P = [], I = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(i / nu, j / nv, 0); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; I.push(a, b, d, a, d, c); } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); return g; }

// ───────── 材质代码
const RANGE = [46, 125, 320, 620]; // 四级鳞的远端，再远交给筒
const scaleVert = SP + SH + MASK + PLACE + /* glsl */`
in vec3 sh; out vec3 vX; out vec4 vM; out vec3 vT; out vec4 vG; flat out vec4 vH; flat out float vLay; out float vRt;
void vtx(out vec3 P,out vec3 Q,out vec3 N){
  ivec2 ck=pick(64); int lo=gl_InstanceID%64, g=ck.x/4, row=g*8+lo/8, col=(ck.x%4)*8-16+lo%8; vec4 R=texelFetch(tRow,ivec2(row,0),0);
  vec4 h=vec4(hash33(vec3(float(row),float(col)+40.,3.)),hash3(vec3(float(col)+9.,float(row),7.)));
  P=Q=vec3(0.); vRt=0.; N=vec3(0,1,0); vH=h; vLay=floor(h.w*${NLAY}.*.9999); vX=sh; vM=vG=vec4(0.); vT=vec3(1,0,0); if(R.y<=0.) return;
  Fr F=fr(R.x,0); float th=(float(col)+float(row&1)*.5)*R.y/F.r; if(abs(th)>${(THB + .2).toFixed(2)}||R.x<-8.||R.x<-3.&&abs(th)<1.2) return; float r0=F.r; vec2 sl=flesh(F,R.x,th); vRt=1.-smoothstep(8.,34.,R.x+(h.y-.5)*10.);
  vec3 A=F.p+(F.u*cos(th)+F.b*sin(th))*F.r;
#ifdef LO
  float d=distance(A,uCam)*(.9+.2*h.y); if(d<LO||d>=HI) return;
#endif
  float k=R.y/3.5*F.r/r0, wv=waveAt(R.x+(h.x-.5)*8.,uWave), wp=waveAt(R.x+(h.x-.5)*8.,uWaveP), wd=99., rot=0., heal=0.; vec4 m=mask(R.x,th,F.r);
  if(ck.y>=0){ wd=woundD(R.x,th,F.r,ck.y)+(m.w-.5)*7.+(h.y-.5)*3.; rot=uNl[ck.y].z*smoothstep(15.,3.5,wd); heal=uNg[ck.y].x*bump((wd-uNg[ck.y].y)/5.); }
  vec3 e=-F.u*sin(th)+F.b*cos(th), dn=F.u*cos(th)+F.b*sin(th); float kn=dot(F.k,dn)*F.r;
  // 呼吸时一阵阵细小的鳞动；弯折内侧的鳞被挤起来
  float idle=.05*pow(.5+.5*sin(R.x*.035-uTime*.45+h.x*1.3+th),6.), base=(h.z-.5)*.09+max(kn,0.)*.55+m.z*.08*h.x;
  float am=.85+.35*h.y, fl=sin(uTime*(17.+9.*h.x)+h.y*40.), flp=sin((uTime-uDt)*(17.+9.*h.x)+h.y*40.);
  float a=base+idle+wv*(am+fl*.05)+uMode.x*(.07+.03*fl)+rot*(.15+.6*h.x*h.x)+heal*.5, ap=base+idle+wp*(am+flp*.05)+uModeP.x*(.07+.03*flp)+rot*(.15+.6*h.x*h.x)+heal*.5;
  float sz=1.+(h.x-.5)*.14, yaw=(h.y-.5)*.13; vec3 q=position*vec3(k*sz,k*sz,k); 
  // 磕掉的尖、啃掉的边
  float br=step(.86,h.z)*smoothstep(.60+.3*h.x,1.,sh.y+.09*sin(sh.x*11.+h.y*30.)); q.y-=br*.32*k*(1.+.5*sin(sh.x*17.)); q.x*=1.-.07*pow(abs(sin(sh.y*9.+h.x*20.)),8.)*step(.5,sh.z+step(.7,abs(sh.x)));
  q.z*=1.-rot*.3; q.z-=(.12+.45*smoothstep(2.10,2.34,abs(th)))*k; q.z+=q.x*sl.y; /* 挨着腹甲的几排沉下去，压在甲片底下 */ if(rot>.93+.05*h.y) q*=.0;
  vec3 nn=normalize(vec3(normal.x-sl.y*normal.z,normal.yz)); { float t=atan(min(sl.x,.12)); a+=t; ap+=t; } place(F,th,q,nn,a,yaw,P,N,vT); Fr G=fr(R.x,4); G.r=skin(R.x,th,G.r); vec3 n1,t1; place(G,th,q,nn,ap,yaw,Q,n1,t1);
  float rage=uMode.x*(.70+.30*sin(uTime*2.1-R.x*.02))*.8; float hb=ck.y>=0?uNl[ck.y].z*smoothstep(21.,6.,wd)*(.13+.92*smoothstep(50.,380.,distance(A,uCam)))*(1.+.7*pow(.5+.5*sin(uTime*2.4+float(ck.y)*1.9),3.)+uNl[ck.y].w*1.2):0.; vG=vec4(wv*1.15+hb+rage*(.5+.5*m.w)+heal*2.,rot,smoothstep(1.86,2.36,abs(th)+(h.x-.5)*.34),distance(P,uCam)); vM=m; }
`;
const scaleFrag = SF + MASK + LAC + /* glsl */`
in vec3 vX; in vec4 vM; in vec3 vT; in vec4 vG; flat in vec4 vH; flat in float vLay; in float vRt;
void shade(inout Surf s){ vec3 uvw=vec3(vX.x*.5+.5,vX.y,vLay); vec4 a=texture(tA,uvw),b=texture(tB,uvw); vec3 T=normalize(vT-s.N*dot(vT,s.N)),B=cross(s.N,T); float w=sat(vX.z);
  if(w>.5) b.a=.5+.5*sat(vX.y);
  lacquer(s,vX.xy,a,b,vH,vM,vG.x,vG.y,T,B,1.,w);
  if(vG.z>0.){ float w2=vG.z*(1.-vG.y)*smoothstep(.0,.5,b.a); s.alb=mix(s.alb,mix(vec3(.30,.055,.018),vec3(.50,.27,.085),vG.z*vG.z)*(.55+.7*b.b)*(1.-.6*b.g),w2*.75*(1.-s.metal)); } // 往肚子去，朱红褪成琥珀
  if(vX.z>1.5){ s.alb*=.25; s.metal=0.; s.rough=.7; s.emi+=heat(sat(vG.x*.62*(1.-vX.y*.6)))*vG.x*pow(1.-vX.y*.8,2.)*uGlowK*.55; }
  { float q=vRt*(1.-.12*b.a); s.alb=mix(s.alb,vec3(.105,.014,.011)*(.45+b.b),q); s.metal*=1.-q; s.tran=mix(s.tran,s.alb*1.6,q); s.emi*=1.-q; s.rough=mix(s.rough,.7,q); } // 发际：鳞细了、暗了，毛从这里长
  vec3 fw=fwidth(s.N); s.rough=sqrt(min(1.,s.rough*s.rough+min(dot(fw,fw)*.35,.3))); }
`;
// 皮肤筒：近处是鳞底下的肉，远处直接在像素里算出鳞
// 腹甲怎么排，网格和远处的筒共用：q 行号，a 横向 ±1。四行一片，边界挪动、歪斜、啃得不齐；中间往尾巴那头鼓，两头收圆咬进鳞里
const PLATE = /* glsl */`
const float PK=.36; // 厚薄：鳞宽的几倍
float pn(float x,float i){ return vnoise(vec3(x,i*3.7+.5,1.5))-.5; }
float rim(float i,float a){ float a2=a*a,h=hash1(i*1.31+5.),q=hash1(i*3.9+2.); return 4.*i+(h-.5)*1.7+3.7*(1.-a2)-1.3*a2*a2*a2+(hash1(i*2.17+9.)-.5)*1.2*a+.46*pn(a*4.,i)+.20*pn(a*15.,i+40.)-(q>.66?.75*exp(-pow((a-(q*7.-5.6)*.8)/.045,2.)):0.); }
float wid(float i,float sd,float v){ float y=abs(v*2.-.95); return (.87+.17*hash1(i*1.9+sd*7.+20.))*(1.-.17*y*y*y); }
float ph(float v,float x){ float q=(x-.57)/.085; return .30+.92*v+.11*sin(3.0*sat(v))+(.05+.20*v)*exp(-q*q)-.36*pow(sat((v-.90)/.10),2.2)-.34*pow(sat((x-.86)/.14),2.); }
bool plate(float q,float a,out vec4 p){ p=vec4(0.); if(abs(a)>1.06) return false; float i=floor((q-3.7*(1.-a*a)-2.)/4.),r0=rim(i-1.,a); for(int j=0;j<4;j++){ float r1=rim(i,a); if(q<r1){ float v=sat((q-r0)/(r1-r0)); p=vec4(i,v,r1-r0,wid(i,sign(a),v)); return abs(a)<p.w; } r0=r1; i+=1.; } return false; }
`;
const TV = 8;
const tubeVert = SP + MASK + /* glsl */`
out vec4 vL; out vec4 vM; out vec3 vT; out vec3 vB; flat out int vNk; out float vRot; out vec2 vR;
void vtx(out vec3 P,out vec3 Q,out vec3 N){ ivec2 ck=pick(1); float q=(float(ck.x)+position.y)*8.; vec4 R=rowAt(q); float th=(position.x*2.-1.)*PI; Fr F=fr(R.x,0),G=fr(R.x,4); float r0=F.r; vec2 sl=flesh(F,R.x,th); G.r=skin(R.x,th,G.r); float ab=abs(th);
  float d=distance(F.p,uCam), far=smoothstep(380.,700.,d), k=R.y/3.5, h=mix(-.12-.30*(1.-smoothstep(10.,60.,R.x)),mix(.42,.95,smoothstep(2.12,2.3,ab)),far)*k;
  vec3 dn=F.u*cos(th)+F.b*sin(th),e=-F.u*sin(th)+F.b*cos(th); P=F.p+dn*(F.r+h); Q=G.p+(G.u*cos(th)+G.b*sin(th))*(G.r+h); N=normalize(dn-F.t*sl.x-e*sl.y); vT=F.t; vB=e; vR=vec2(R.y,F.r); vL=vec4(q,th,R.y/r0,R.x); vM=mask(R.x,th,F.r); vNk=ck.y; vRot=0.;
  if(ck.y>=0) vRot=uNl[ck.y].z*smoothstep(15.,3.5,woundD(R.x,th,F.r,ck.y)+(vM.w-.5)*7.); }
`;
const tubeFrag = SF + SH + MASK + LAC + PLATE + /* glsl */`
in vec4 vL; in vec4 vM; in vec3 vT; in vec3 vB; flat in int vNk; in float vRot; in vec2 vR;
// 鳞格：m=1 真鳞；m=3 是远处用的大鳞（三片并一片），看不清小鳞时仍然有鳞
bool lat(float m,out vec2 x,out vec3 id){ float q=vL.x/m,u=vL.y/vL.z/m,j0=ceil(q-${SCL.toFixed(2)}); x=vec2(0.,.6); id=vec3(0.,0.,m); for(int i=0;i<3;i++){ float j=j0+float(i),o=mod(j,2.)*.5,c=round(u-o); vec2 y=vec2((u-c-o)/.58,(q-j)/${SCL.toFixed(2)}); if(abs(y.x)<hw(y.y)){ x=y; id=vec3(j,c,m); return true; } } return false; }
void shade(inout Surf s){ float d=length(uCam-s.P), wv=waveAt(vL.w,uWave), rage=uMode.x*(.70+.30*sin(uTime*2.1-vL.w*.02))*.8, k=wv*1.15+rage*(.5+.5*vM.w); vec3 T=normalize(vT),B=normalize(vB); float ab=abs(vL.y);
  if(d<${(RANGE[3] * .88).toFixed(1)}){ // 鳞底下的肉
    vec2 p=vec2(vL.w,vL.y/vL.z*3.5); vec4 n=texture(tN2,p*.021),n2=texture(tN2,p*.09); float v=smoothstep(.25,.75,n.a*.6+n2.a*.4); s.alb=mix(vec3(.012,.004,.004),vec3(.09,.012,.01),n2.r); s.rough=.45; s.ao=.35; s.emi=heat(sat(k*(.35+.75*v)))*k*(.5+1.6*v)*uGlowK; if(vRot>0.) s.alb*=1.-vRot*.8; { float q=1.-smoothstep(0.,20.,vL.w); s.alb=mix(s.alb,vec3(.105,.014,.011)*(.35+1.1*n2.r),q); s.ao=mix(s.ao,.9,q); s.tran=s.alb*q*1.6; s.emi*=1.-q; s.rough=mix(s.rough,.7,q); } return; }
  vec2 g=vec2(vL.y/vL.z/.58,vL.x/${SCL}), dx=dFdx(g),dy=dFdy(g); float px=max(length(dx),length(dy)), fd=1.-smoothstep(.45,1.6,px);
  float a_=sign(vL.y)*(PI-ab)/${BW}; vec4 pl; if(plate(vL.x,a_,pl)){ belly(s,vec4(vL.x,a_,vL.w,vR.y),vR.x,pl,vM,k,s.N,T,-B,0.); return; }
  { vec2 x,x3; vec3 id,i3; lat(1.,x,id); lat(3.,x3,i3); float k3=smoothstep(.16,.42,px),fd3=1.-smoothstep(.45,1.6,px/3.);
    vec4 h=vec4(hash33(vec3(id.x,id.y+40.,3.)),hash3(vec3(id.y+9.,id.x,7.))),h3=vec4(hash33(vec3(i3.x,i3.y+40.,5.)),hash3(vec3(i3.y+9.,i3.x,2.))); float ly=floor(h.w*${NLAY}.*.9999),l3=floor(h3.w*${NLAY}.*.9999); dx.x*=.5; dy.x*=.5;
    vec4 a=mix(textureGrad(tA,vec3(x.x*.5+.5,x.y,ly),dx,dy),textureGrad(tA,vec3(x3.x*.5+.5,x3.y,l3),dx/3.,dy/3.),k3),b=mix(textureGrad(tB,vec3(x.x*.5+.5,x.y,ly),dx,dy),textureGrad(tB,vec3(x3.x*.5+.5,x3.y,l3),dx/3.,dy/3.),k3);
    h=mix(mix(vec4(.5,.5,.55,.5),h,sat(fd+.35)),mix(h3,vec4(.5),.25),k3); x=k3>.5?x3:x; float f=max(fd,k3*fd3); vec2 e=vec2(x.x*.52,-.20+.55*(x.y-.6)); s.N=normalize(s.N+(B*e.x+T*e.y)*(.3+.9*f)); b.a=mix(b.a,b.a*b.a*.9,k3); lacquer(s,x,a,b,h,vM,k,vRot,T,B,f,0.); float sm=smoothstep(0.,.55,b.a)*mix(.45,1.,smoothstep(.30,.80,x.y)); sm=mix(.62,sm,f); s.alb*=mix(.10,1.05,sm); s.ao*=mix(.3,1.,sm); s.metal*=.6+.4*sm; s.rough=sqrt(min(1.,s.rough*s.rough+.10*(1.-f)+.02)); float w2=smoothstep(1.86,2.36,ab); s.alb=mix(s.alb,mix(vec3(.30,.055,.018),vec3(.50,.27,.085),w2*w2)*(.4+.6*sm),w2*.7*(1.-s.metal)); } }
`;
const BELLY = /* glsl */`
// c：行号 横 沿身米数 半径；wy 鳞宽；p：片号 纵(0 露出来的根 1 后沿) 长几行 半宽；D 皮面法线；wall 边墙
void belly(inout Surf s,vec4 c,float wy,vec4 p,vec4 m,float k,vec3 D,vec3 T,vec3 B,float wall){
  float a=c.y,v=p.y,L=p.z*.62*wy,K=min(wy,4.)*PK,x=abs(a)/p.w,g=v*L,h=hash1(p.x*1.7+3.),h2=hash1(p.x*2.9+1.),h3=hash1(p.x*4.3+8.),sd=sign(a);
  vec2 u=vec2(a*${BW}*c.w,c.z),dx=dFdx(u),dy=dFdy(u); float px=max(length(dx),length(dy)),fd=1.-smoothstep(.07,.40,px),fm=1.-smoothstep(1.2,4.5,px);
#define TN(k,o) textureGrad(tN2,u*(k)+(o),dx*(k),dy*(k))
  vec4 n0=TN(vec2(.0125),h*.21),n1=TN(vec2(.050,.024),h),n2=TN(vec2(.34,.05),h2),n3=TN(vec2(.21),h3);
  // 起伏：每片一个缓鼓包，后沿收圆；正脸朝上时光从根滚到沿
  float e=.02,hs=K*(ph(min(v+e,1.),x)-ph(max(v-e,0.),x))/((min(v+e,1.)-max(v-e,0.))*L),ha=K*(ph(v,min(x+e,1.))-ph(v,x-e))/((min(x+e,1.)-x+e)*p.w*${BW}*c.w)*sd;
  float ring=sin(g*2.6/K+n1.r*7.+n0.r*4.),fib=n2.g*.6+n2.a*.4;
  // 底色：中间象牙，往两边淡金、琥珀，到头是鳞的朱红。交界参差，每片不一样
  float ed=x+(n0.r-.5)*.50+(n1.g-.5)*.34+(n2.r-.5)*.16*fd+(h2-.5)*.10;
  vec3 al=mix(vec3(.55,.395,.215),vec3(.56,.345,.130),smoothstep(.35,.65,n0.g)); al=mix(al,vec3(.50,.235,.062),smoothstep(.12,.62,ed)*.9); al=mix(al,vec3(.40,.085,.022),smoothstep(.50,.80,ed)); al=mix(al,vec3(.32,.019,.011),smoothstep(.74,.98,ed));
  al*=mix(.60,1.10,h)*(.66+.62*n1.r); al=mix(al,al*vec3(.80,.60,.46),step(.76,h3)*.7); // 有几片老得发褐
  float rt=1.-smoothstep(.0,.62,v+(n1.b-.5)*.50); al*=mix(vec3(1.),vec3(.62,.30,.19),rt*.80); // 根上还嫩，透着血色
  al*=1.+((fib-.5)*.75-.16*smoothstep(.2,1.,ring))*fd; al*=1.-.35*smoothstep(.52,.72,n3.a*.55+n0.b*.45);
  // 后沿：磨薄、磨亮，零星还留着描金
  float rm=smoothstep(.74,.94,v+(n2.b-.5)*.16+(n1.a-.5)*.14),ro=mix(.40,.62,n3.b)-.10*fib*fd; al=mix(al,mix(vec3(.74,.60,.37),vec3(.60,.18,.05),smoothstep(.70,1.,ed)),rm*.5); ro=mix(ro,.27,rm*.8); float me=smoothstep(.55,.68,n1.b*.6+n3.r*.4)*smoothstep(.80,.93,v)*.75*(1.-wall); al=mix(al,vec3(.74,.45,.14),me); 
  // 旧裂：从后沿往根里劈；细裂纹；几道横过好几片的爪痕
  float sp=0.; for(int i=0;i<2;i++){ float q=hash1(p.x*3.7+float(i)*11.),a0=q*1.5-.75,v0=.25+.6*hash1(p.x*5.1+float(i)*3.); if(hash1(p.x*6.3+float(i)*17.)<.62||v<v0) continue; float w=(.10+.34*q)*(v-v0)/(1.-v0)*K,d=abs(a-a0+.018*sin(v*11.+q*30.)+(n1.r-.5)*.05)*${BW}*c.w; sp=max(sp,smoothstep(w+px,w*.35,d)); }
  float cz=smoothstep(.030,.004,abs(n3.r-.5))*smoothstep(.54,.70,n0.a)*fd; float sc=0.,sh_=0.; { float ci=floor(c.z/52.),q=hash1(ci*1.9+4.),q2=hash1(ci*2.7+1.); if(q<.62){ vec2 y=vec2((a-(q2-.5)*1.1)*c.w,c.z-(ci+.5)*52.); float t=(q2-.5)*2.2+(q-.3)*1.5; y=mat2(cos(t),sin(t),-sin(t),cos(t))*y; y.y+=y.x*y.x*.012; float l=7.+15.*q2,j=clamp(round(y.y/2.9),-1.,1.); y.y-=j*2.9; l*=1.-.3*abs(j-.4); float w=.42*sqrt(max(1.-y.x*y.x/(l*l),0.)); float d=abs(y.y+(n2.r-.5)*.5); sc=smoothstep(w+px*.7,w*.3,d)*step(abs(y.x),l); sh_=smoothstep(w*3.2,w,d)*step(abs(y.x),l)*(1.-sc); } }
  al=mix(al,al*vec3(.85,.52,.42),sh_*.7); al=mix(al,vec3(.050,.018,.012),max(max(sp,sc*.85),cz*.75)); ro=mix(ro,.8,max(sp,sc));
  // 泥垢：积在缝里，顺着纹往外洇
  float dg=(1.-smoothstep(.02,.40,v+(n3.g-.5)*.34+(n2.r-.5)*.14))*(.55+.45*m.y)+m.y*.34*smoothstep(.45,.7,n3.r*.5+n0.b*.5); al=mix(al,vec3(.082,.052,.034)*(.55+.9*n3.r),sat(dg)*.80); ro=mix(ro,.93,sat(dg)*.8); me*=1.-sat(dg);
  // 前一片压下来的影子：贴着缝的凹蔽，加上顺着光拖出去的一道
  float lt=-dot(uKeyDir,T),ln=max(dot(uKeyDir,D),.06),sl=.95*K*max(lt,0.)/ln,sw=.25*K+px; float cs=lt>0.?1.-smoothstep(sl*.75-sw*.3,sl+sw,g):0.; cs*=smoothstep(0.,.15,ln)*(1.-smoothstep(L*.55,L*1.2,sl)*.5);
  float ao=mix(.10,1.,smoothstep(-.1*K,1.5*K+px*.5,g))*mix(1.,.55,smoothstep(.93,1.,x)); al*=(1.-.55*cs)*mix(.26,.90,smoothstep(-.05*K,1.25*K+px*.4,g)); s.ao=ao*(1.-.45*cs)*(1.-.7*max(sp,sc)); if(wall>0.){ al*=mix(1.,.30,wall); s.ao*=mix(1.,.35,wall); ro=mix(ro,.5,wall); }
  if(wall<=0.) s.N=normalize(D-(T*hs+B*ha)*mix(.6,1.,fm)-(T*(n3.g-.5+ring*.05)*.34+B*((fib-.5)*.36+(n3.b-.5)*.22))*fd*(1.-rm*.6)+B*(sp+sc)*.3);
  s.tran=al*vec3(1.,.62,.40)*rm*.5*(1.-wall); s.sheen=0.; s.snow=.3;
  float fz=uMode.z; if(fz>0.){ float f=smoothstep(1.10-fz*.75,1.36-fz*.62,.42*sat(s.N.y*.7+.5)+.42*n3.b+.34*max(rm,1.-smoothstep(.0,.30,v))+.18*n1.r); al=mix(al,vec3(.54,.63,.72)*(.70+.7*fib),f*.72); ro=mix(ro,.58,f); me*=1.-f; s.tran*=1.-f; } // 霜从缝里和后沿起，中间留得住象牙色
  { float q=1.-smoothstep(10.,32.,c.z+(n2.r-.5)*13.+(n1.g-.5)*9.); al=mix(al,vec3(.040,.005,.004)*(.4+fib),q*.95); ro=mix(ro,1.,q); me*=1.-q; s.tran*=1.-q; s.ao*=1.-.72*q; } // 颏下长须的那块皮
  s.alb=al; s.metal=me; s.rough=sqrt(min(1.,ro*ro+.05*(1.-fd)));
  if(k>.001){ float q=exp(-g/K*1.15); s.emi+=heat(sat(sqrt(k)*.72*q+.04+.3*sp))*(q+sp*.5+cz*.25)*min(k,1.5)*uGlowK*.75*(.6+.8*n1.r); } bounce(s); }
`;
const bellyVert = SP + MASK + PLATE + /* glsl */`
out vec4 vC; out vec4 vX; out vec4 vM; out vec3 vT; out vec3 vB; out vec3 vD; out float vG; flat out float vId;
void vtx(out vec3 P,out vec3 Q,out vec3 N){ ivec2 ck=pick(2); float id=float(ck.x*2+gl_InstanceID%2); P=Q=vec3(0.); N=vec3(0,1,0); vC=vX=vM=vec4(0.); vT=vB=vD=N; vG=0.; vId=id;
  vec4 R0=texelFetch(tRow,ivec2(int(id)*4,0),0); if(R0.x>1985.) return;
#ifdef LO
  { float d=distance(fr(R0.x,0).p,uCam); if(d<LO||d>=HI) return; }
#endif
  float v=max(position.y,0.),w=position.z,a=position.x*wid(id,sign(position.x),v),r0=rim(id-1.,a),r1=rim(id,a),q=mix(r0,r1,v)+min(position.y,0.)*1.7; vec4 R=rowAt(clamp(q,0.,float(textureSize(tRow,0).x-2))); Fr F=fr(R.x,0),G=fr(R.x,4); float th=PI-a*${BW}; if(th>PI) th-=2.*PI; vec2 sl=flesh(F,R.x,th); G.r=skin(R.x,th,G.r);
  float K=min(R.y,4.)*PK,L=(r1-r0)*R.z,x=abs(position.x),h=ph(v,x)*K+min(position.y,0.)*.75*K; bool re=position.y>=1.,le=x>=1.; if(w>0.){ h=mix(h,-.12*K,w); }
  vec3 d=F.u*cos(th)+F.b*sin(th),e=-F.u*sin(th)+F.b*cos(th),dg=G.u*cos(th)+G.b*sin(th),eg=-G.u*sin(th)+G.b*cos(th); float kn=max(-dot(F.k,F.u)*F.r,0.),hh=hash1(id*1.3),am=(.40+.55*hh*hh),wv=waveAt(R.x,uWave),wp=waveAt(R.x,uWaveP),l0=kn*.16+(hh-.5)*.05;
  float o=w<.75?.16*sin(w*PI)*K:-.55*K; vec3 ou=(re?F.t:vec3(0.))-(le?e*sign(position.x):vec3(0.)),og=(re?G.t:vec3(0.))-(le?eg*sign(position.x):vec3(0.)); /* 边墙先鼓出去半圈，再往里扣 */ if(w<=0.) o=0.;
  P=F.p+d*(F.r+h+v*L*sin(wv*am+l0))+ou*o; Q=G.p+dg*(G.r+h+v*L*sin(wp*am+l0))+og*o;
  vD=normalize(d-F.t*(sl.x+sin(wv*am+l0))-e*sl.y); N=w>0.?normalize(ou*(w<.75?1.:.35)+d*(w<.75?.45:-.9)):vD; vT=F.t; vB=-e; vC=vec4(q,a,R.x,F.r); vX=vec4(v,r1-r0,w,R.y); vM=mask(R.x,2.8,F.r); vG=wv*1.1+uMode.x*(.70+.30*sin(uTime*2.1-R.x*.02))*.3; }
`;
const bellyFrag = SF + MASK + LAC + PLATE + BELLY + /* glsl */`
in vec4 vC; in vec4 vX; in vec4 vM; in vec3 vT; in vec3 vB; in vec3 vD; in float vG; flat in float vId;
void shade(inout Surf s){ belly(s,vC,vX.w,vec4(vId,vX.x,vX.y,wid(vId,sign(vC.y),vX.x)),vM,vG,normalize(vD),normalize(vT),normalize(vB),sat(vX.z)); }
`;

// ───────── 背鳍：一排火焰，每朵是一片有厚度的弯刃
const finVert = SP + /* glsl */`
out vec3 vX; out vec3 vC; out vec4 vG; uniform vec3 uWind;
vec3 finP(Fr F,float s,vec3 p,vec4 h,int id,float tm,float wv,out vec3 n){ float v=p.y,ph=p.x*6.2831853,c=cos(ph),sd=sin(ph); float big=id%3==0?1.28:id%3==1?.72:.96;
  float H=F.r*.78*big*(.75+.5*h.x)*smoothstep(80.,150.,s)*(1.+.25*smoothstep(1500.,1900.,s)); float le=1.-wv*.6,li=1.+wv*1.1+uMode.x*.25;
  float v2=v*v,sg=.10*(h.y-.4); vec2 q=vec2(le*(.46*v+.56*v2),li*(.95*v-.72*v2+(.20+sg)*v2*v))*H, d=normalize(vec2(le*(.46+1.12*v),li*(.95-1.44*v+(.6+3.*sg)*v2))); vec2 nn=vec2(d.y,-d.x);
  float lick=fract(v*2.3+h.z); float w=H*.105*pow(1.-v,.8)*(1.+.45*sin(min(v*1.7,1.)*PI)*(.5+.6*h.z)), tk=H*.026*(1.-v*.9)*(1.-c*c*.75); w*=c>0.?.6:1.+.75*(lick*lick)*smoothstep(.12,.4,v)*(1.-v); q+=nn*c*w; q.y-=H*.07;
  float gust=.5+.5*sin(tm*.7-s*.013+h.x*2.); vec3 dy=F.b*(sin(tm*1.9-s*.045-v*2.4+h.y)*.055*(1.+uMode.x*1.6+wv*1.5)+dot(uWind,F.b)*.09*gust)*H*v2-lim(F.v*.10,H*.45)*v2; float sw=sin(v*4.+h.z*6.28)*.035*H*v;
  n=normalize(F.b*(sd>=0.?1.:-1.)*(.35+abs(sd))+(F.t*nn.x+F.u*nn.y)*c*.7); return F.p+F.u*(F.r+q.y)+F.t*q.x+F.b*(sd*tk*2.+sw+(h.x-.5)*F.r*.16*(1.+v))+dy; }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ ivec2 ck=pick(6); int id=gl_InstanceID%6; float q=float(ck.x*8)+(float(id)+.5)*8./6.; vec4 R=rowAt(q); vec4 h=vec4(hash33(vec3(float(ck.x),float(id)+90.,5.)),0.); P=Q=vec3(0.); N=vec3(0,1,0); vX=vec3(0.); vC=N; vG=vec4(0.); if(R.x>1990.||R.x<92.) return; Fr F=fr(R.x,0),G=fr(R.x,4);
#ifdef LO
  float d=distance(F.p,uCam)*(.92+.16*h.y); if(d<LO||d>=HI) return;
#endif
  float wv=waveAt(R.x,uWave); vec3 n1; Q=finP(G,R.x,position,h,id,uTime-uDt,waveAt(R.x,uWaveP),n1); P=finP(F,R.x,position,h,id,uTime,wv,N); vX=vec3(cos(position.x*6.2831853),position.y,h.z+float(id)); vC=F.t; vG=vec4(wv+uMode.x*(.70+.30*sin(uTime*2.1-R.x*.02))*.5,h.x,F.r/22.,R.x); }
`;
const finFrag = SF + LAC + /* glsl */`
in vec3 vX; in vec3 vC; in vec4 vG; uniform sampler2D tN2;
void shade(inout Surf s){ float v=vX.y,c=vX.x; vec2 p=vec2(c*.35/(1.02-v*.75)+vX.z*.37,v*.42-vX.z*.21); vec4 n=texture(tN2,p*vec2(1.6,.35)),n2=texture(tN2,p*vec2(.9,.9)+.4);
  float lane=c*(1.4+v*1.4)+vX.z*3.7; float rib=smoothstep(.36,.66,texture(tN2,vec2(lane*.115,v*.045+vX.z*.31)).g*.6+texture(tN2,vec2(lane*.31,v*.07+vX.z*.13)).r*.4), ed=smoothstep(.72,.96,abs(c));
  vec3 a=mix(vec3(.055,.004,.004),vec3(.40,.022,.012),smoothstep(.0,.45,v)); a=mix(a,vec3(.72,.16,.035),smoothstep(.45,1.,v+ed*.22+(n2.r-.5)*.5)); a*=.62+.5*rib*(.4+.6*n.g); a*=1.-.5*smoothstep(.5,.75,n2.b)*(1.-v);
  float g=ed*smoothstep(.62,.45,n2.r)*(1.-v*.6); s.alb=mix(a,vec3(.74,.44,.13),g*.85); s.metal=g*.8; s.rough=mix(.34,.5,n.g)+.1*(1.-rib); s.tran=a*.95*smoothstep(.05,.5,v)*(1.-g); s.N=normalize(s.N+vC*(rib-.5)*.35); s.ao=mix(.35,1.,smoothstep(.02,.3,v)); s.snow=.4;
  float fz=uMode.z; if(fz>0.){ float f=smoothstep(1.-fz*.8,1.25-fz*.6,ed*.5+n.r*.6+.25*v); s.alb=mix(s.alb,vec3(.62,.72,.8),f*.85); s.metal*=1.-f; }
  if(vG.x>.001) s.emi+=heat(sat(vG.x*(.25+.45*rib)*(1.-v*.8)))*vG.x*pow(rib,4.)*pow(1.-v,1.5)*.9; bounce(s); }
`;
// ───────── 鬃毛：八根一绺，梢头并拢；每根是一条鼓面细带，不裁透明
const hairVert = SP + /* glsl */`
out vec3 vX; out vec3 vT; flat out vec4 vH; out float vW; uniform vec3 uWind;
struct Lk{ float th,L,al,ax; vec4 h,m; float sg; };
vec3 path(Fr F,float s,Lk k,float u,float tm,float wv){ float ct=cos(k.th),st=sin(k.th),L=k.L,u2=u*u; vec3 d=F.u*ct+F.b*st,e=-F.u*st+F.b*ct; vec4 h=k.h; float gust=.55+.45*sin(tm*.6-s*.011+h.z*1.5);
  float w1=sin(tm*(1.3+.4*h.y)+h.z*6.28-u*(5.+2.*h.x)-s*.03+k.m.x*.7),w2=cos(tm*(1.+.4*h.x)+h.x*6.28-u*(3.8+2.*h.y)+k.m.y*.7), cl=(1.-.72*smoothstep(0.,.75,u)+.5*smoothstep(.8,1.,u)), sp=(.34+.02*L)*min(F.r,22.)/22.*2.;
  vec3 q=F.p+d*(F.r+.2)+F.t*k.al+(e*k.ax+F.t*(k.m.z-.5)*1.2)*sp*cl+d*(k.m.w-.3)*sp*cl*.9;
  q+=d*L*((.40+wv*.35)*u-(.31-wv*.2)*u2+.06*u*w1)+F.t*L*(.62*u+.38*u2)+e*L*(k.sg*.13*u+.075*u*w2*(1.+uMode.x*.8))+((uWind*(.09+.09*h.z)*gust-lim(F.v*.05,.45)*(.6+.5*h.x)-vec3(0,.09,0))*L)*u2;
  vec3 r=q-F.p; float al=dot(r,F.t); r-=F.t*al+.5*F.k*al*al; float rl=length(r),mn=F.r+.55+.045*L*u*(1.+h.z)+.35*k.m.w; return q+r/rl*max(mn-rl,0.); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ ivec2 ck=pick(128); int id=gl_InstanceID%128,c=id/8,m=id%8; vec4 h=vec4(hash33(vec3(float(ck.x),float(c),11.)),hash2(vec2(float(c),float(ck.x)))),hm=vec4(hash33(vec3(float(id),float(ck.x),17.)),hash2(vec2(float(id)+.5,float(ck.x)+7.)));
  vec4 R=rowAt(float(ck.x*8)+h.w*8.); P=Q=vec3(0.); N=vec3(0,1,0); vX=vec3(0.); vT=N; vH=vec4(h.xyz,hm.x); vW=0.; if(R.x>1985.||R.x<66.) return; /* 再往前是头上的鬃，在 head.js */  float nk=1.-smoothstep(40.,340.,R.x); if(float(c)>16.*(.42+.58*nk)) return; Fr F=fr(R.x,0),G=fr(R.x,4); float d=distance(F.p,uCam);
#ifdef LO
  float dd=d*(.92+.16*h.y); if(dd<LO||dd>=HI) return;
#endif
  Lk k; k.sg=(c&1)==0?1.:-1.; k.h=h; k.m=hm; k.th=k.sg*(.07+(.34+.50*nk)*h.x*h.x+.03); k.L=min(F.r,23.)*(.50+.50*h.y+1.05*nk*(.45+h.z))*(1.+.8*smoothstep(1500.,1950.,R.x))*(.62+.38*hm.y); k.al=0.; k.ax=(float(m)-3.5)/3.5; F.r=skin(R.x,k.th,F.r); G.r=skin(R.x,k.th,G.r);
  float v=position.y,x=position.x*2.-1.,wv=waveAt(R.x,uWave),wp=waveAt(R.x,uWaveP); vec3 a=path(F,R.x,k,v-.015,uTime,wv),b=path(F,R.x,k,v+.015,uTime,wv),c0=.5*(a+b); vT=normalize(b-a); vec3 rd=normalize(c0-F.p-F.t*dot(c0-F.p,F.t)); float tw=(hm.x-.5)*1.4+.7*sin(v*3.+hm.y*6.); vec3 B=normalize(cross(vT,rd)); B=B*cos(tw)+cross(vT,B)*sin(tw); N=normalize(cross(B,vT)); if(dot(N,rd)<0.) N=-N;
  float w=min(F.r,22.)/22.*(.30+.22*hm.z)*(1.+1.3*nk*.4)*pow(1.-v*.985,.65)*smoothstep(-.06,.12,v); w=max(w,d*.00055*(1.-v*.6)); P=c0+B*x*w; Q=.5*(path(G,R.x,k,v-.015,uTime-uDt,wp)+path(G,R.x,k,v+.015,uTime-uDt,wp))+B*x*w; vX=vec3(x,v,float(id)); vW=wv; }
`;
const hairFrag = SF + LAC + /* glsl */`
in vec3 vX; in vec3 vT; flat in vec4 vH; in float vW;
void shade(inout Surf s){ float st=floor((vX.x*.5+.5)*6.+vH.w*50.),r=hash1(st*1.7+vH.w*20.),v=vX.y; float bk=step(.60,fract(vH.z*3.7+vH.x)*.85+vH.w*.2); vec3 a=mix(vec3(.34,.012,.011)*(.5+.8*r),vec3(.013,.010,.012)*(.6+1.2*r),bk); a*=mix(.30,1.15,smoothstep(0.,.55,v)); a=mix(a,vec3(.55,.10,.035),(1.-bk)*smoothstep(.6,1.,v)*.55);
  vec3 T=normalize(vT),S=cross(T,s.N); s.N=normalize(s.N+S*(vX.x*.75+(r-.5)*.55)); T=normalize(T+S*(r-.5)*.12); vec3 fn=normalize(cross(T,cross(s.V,T))); s.N=normalize(mix(s.N,fn,.35)); s.alb=a; s.rough=.34+.2*r; s.tran=a*.55; s.sheen=.12; s.ao=mix(.3,1.,smoothstep(.0,.4,v)); float fz=max(uMode.z,uSnow*.7); s.alb=mix(s.alb,vec3(.55,.65,.73),fz*.6*smoothstep(.35,.9,r*.6+s.N.y*.4+v*.2)); s.emi+=heat(.40)*vW*.4*(1.-smoothstep(0.,.3,v)); bounce(s); }
`;
// ───────── 尾鳍：绸子一样的长带
const tailVert = SP + /* glsl */`
out vec3 vX; out vec3 vT; flat out vec4 vH; uniform vec3 uWind; const float K=17.;
vec3 rib(int o,vec4 h,float id,float v,float x,float tm,out vec3 T,out vec3 Nn){ float fan=(id-(K-1.)*.5)/K*2., L=mix(110.,175.,h.x)*(1.-.25*abs(fan)), s0=mix(1900.,1992.,h.y); vec3 p[2]; Fr E=fr(2000.,o),R=fr(s0,o),F; vec3 tu,tb;
  for(int k=0;k<2;k++){ float u=clamp(v+float(k)*.02-.01,0.,1.02),s=s0+u*L,ex=max(s-2000.,0.); if(s<2000.) F=fr(s,o); else F=E; vec3 c=F.p+E.t*ex+.5*clamp(length(E.k),0.,.008)*normalize(E.k+1e-5)*ex*ex*.35; float a=fan*2.6; vec3 d=F.u*cos(a)+F.b*sin(a);
    float am=u*u*(3.-2.*u)*17., w=tm*1.05-u*L*.052+h.z*1.6; c+=d*(F.r*.9+(10.*u+22.*u*u)*(.35+abs(fan)))+F.b*sin(w)*am+F.u*cos(w*.83+h.x*4.)*am*.8+uWind*6.*u*u-lim(E.v*(ex*.014),38.)-vec3(0,7.*u*u,0); p[k]=c; if(k==0){ tu=F.u; tb=F.b; } }
  T=normalize(p[1]-p[0]); float tw=fan*1.2+u_tw(v,h,tm); vec3 d=normalize(tb*cos(tw)+tu*sin(tw)); d=normalize(d-T*dot(d,T)); float w=(2.2+4.6*h.z)*(.12+.88*smoothstep(0.,.35,v))*(1.-.80*smoothstep(.35,1.,v)); Nn=cross(T,d); return .5*(p[0]+p[1])+d*x*w+Nn*w*.28*sin(x*2.6+v*9.-tm*1.3+h.x*6.)*smoothstep(0.,.3,v); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ float id=float(gl_InstanceID); vec4 h=vec4(hash33(vec3(id,7.,3.)),0.); vec3 t1,n1; float x=position.x*2.-1.; Q=rib(4,h,id,position.y,x,uTime-uDt,t1,n1); P=rib(0,h,id,position.y,x,uTime,vT,N); vX=vec3(x,position.y,id); vH=h; }
`.replace('vec3 rib(', 'float u_tw(float v,vec4 h,float tm){ return sin(v*5.-tm*.8+h.x*6.)*.9*v; }\nvec3 rib(');
const tailCut = /* glsl */`
in vec3 vX; in vec3 vT; flat in vec4 vH;
bool cut(){ float x=vX.x*.5+.5,v=vX.y; float n=vnoise(vec3(x*7.+vH.x*40.,v*3.,vH.y*9.))*.7+vnoise(vec3(x*23.+vH.x*40.,v*5.,2.))*.3; return v>.50+.62*n||abs(vX.x)>1.02-.35*v*vnoise(vec3(v*30.,vX.x>0.?3.:8.,vH.z*30.)); }
`;
const tailFrag = SF + LAC + /* glsl */`
void shade(inout Surf s){ float v=vX.y; float st=vnoise(vec3(vX.x*13.+vH.x*40.,v*7.,1.)),st2=vnoise(vec3(vX.x*40.+vH.x*40.,v*9.,4.)); vec3 a=mix(vec3(.16,.007,.006),vec3(.52,.035,.018),smoothstep(0.,.4,v)); a=mix(a,vec3(.80,.27,.07),smoothstep(.45,1.,v+(st-.5)*.4)); a*=.55+.7*st*st2+.25*st2; float g=smoothstep(.80,.9,abs(vX.x))*step(.35,st); s.alb=mix(a,vec3(.75,.45,.14),g*.7); s.metal=g*.5; s.rough=.46; s.sheen=.08; s.tran=a*1.15; s.hair=vec3(0.); s.N=normalize(s.N+cross(s.N,normalize(vT))*(st2-.5)*.7); s.alb=mix(s.alb,vec3(.6,.7,.8),uMode.z*.5*st); bounce(s); }
`;
// ───────── 背上三百年攒的东西：苔草丛、碎石
const tuftVert = SP + MASK + /* glsl */`
out vec3 vX; flat out vec3 vH;
void vtx(out vec3 P,out vec3 Q,out vec3 N){ ivec2 ck=pick(112); int id=gl_InstanceID%112; vec4 h=vec4(hash33(vec3(float(ck.x),float(id),21.)),hash2(vec2(float(id)+3.,float(ck.x)))); vec4 R=rowAt(float(ck.x*8)+h.w*8.); P=Q=vec3(0.); N=vec3(0,1,0); vX=vec3(0.); vH=h.xyz; if(R.x>1700.) return; Fr F=fr(R.x,0); float th=(h.x*2.-1.)*1.35; vec4 m=mask(R.x,th,F.r); if(m.x<.42+.4*h.y) return; float d=distance(F.p,uCam); if(d>170.*(.5+.6*h.z)) return; Fr G=fr(R.x,4); F.r=skin(R.x,th,F.r); G.r=skin(R.x,th,G.r);
  vec3 dn=F.u*cos(th)+F.b*sin(th),e=-F.u*sin(th)+F.b*cos(th); float b=position.z,a=b*2.4+h.y*6.28,v=position.y; vec4 hb=vec4(hash33(vec3(b,float(id),float(ck.x))),0.); float L=(1.1+2.*h.z)*(.55+.7*hb.x)*smoothstep(.3,.7,m.x)*(1.+wvK*0.); vec3 dir=F.t*cos(a)+e*sin(a); float ln=.35+.9*hb.y; vec3 up=normalize(dn+vec3(0,.35,0));
  float wv=waveAt(R.x,uWave), sw=sin(uTime*(2.+hb.z)+R.x*.2+h.x*9.)*.10+wv*sin(uTime*31.+hb.z*9.)*.35; vec3 o=up*L*(v-.32*ln*v*v)+dir*L*(ln*v*v*.8+.12)+e*sw*L*v*v; vec3 sd=normalize(cross(dir,up)); o+=sd*(position.x-.5)*L*.16*(1.-v*v); vec3 rt=dn*(F.r+.62*F.r/22.); P=F.p+rt+o; vec3 dg=G.u*cos(th)+G.b*sin(th); Q=G.p+dg*(G.r+.62*G.r/22.)+o; N=normalize(up+dir*.5*(1.-v)); vX=vec3(position.xy,hb.x); }
`.replace('*(1.+wvK*0.)', '');
const tuftFrag = SF + LAC + /* glsl */`
in vec3 vX; flat in vec3 vH;
void shade(inout Surf s){ vec3 a=mix(vec3(.020,.034,.008),mix(vec3(.12,.15,.03),vec3(.22,.16,.05),vH.y),vX.y)*(.6+.8*vX.z); s.alb=mix(a,vec3(.6,.7,.78),uMode.z*.75*vX.y); s.tran=a*.9; s.rough=.75; s.ao=.35+.65*vX.y; s.snow=1.; bounce(s); }
`;
const rockVert = SP + MASK + /* glsl */`
out vec3 vO; flat out vec3 vH; out float vN2;
void vtx(out vec3 P,out vec3 Q,out vec3 N){ vec4 ck=pick4(14); int g=int(ck.x),id=gl_InstanceID%14; vec4 h=vec4(hash33(vec3(float(g),float(id),31.)),hash2(vec2(float(id)+5.,float(g)))); float rw=float(g*8+int(h.w*8.)); vec4 R=rowAt(rw); P=Q=vec3(0.); N=vec3(0,1,0); vO=P; vH=h.xyz; vN2=0.; if(R.x>1650.) return; Fr F=fr(R.x,0); float col=floor((h.x*2.-1.)*11.)+mod(rw,2.)*.5+.5, th=col*R.y/F.r; vec4 m=mask(R.x,th,F.r); if(abs(th)>1.25||m.x*.7+m.y*.4<.42+.35*h.y) return; float age=ck.z; if(age>9.||distance(F.p,uCam)>320.) return; Fr G=fr(R.x,4); F.r=skin(R.x,th,F.r); G.r=skin(R.x,th,G.r);
  float sz=(.35+1.35*h.z*h.z*h.z)*(1.-smoothstep(7.,9.,age)); vec3 p=position; float n=vnoise(p*1.6+h.xyz*30.); p*=.72+.6*n; p.y*=.68; vec3 dn=F.u*cos(th)+F.b*sin(th),e=-F.u*sin(th)+F.b*cos(th),dg=G.u*cos(th)+G.b*sin(th); float ja=waveAt(R.x,uWave)*.25*sin(uTime*37.+h.y*50.)*step(age,0.);
  mat3 B=mat3(e,dn,F.t); vec3 ow=vec3(0.),oq=vec3(0.); float sp=0.,sq=0.; if(age>0.){ vec3 v0=dn*(9.+16.*h.y)+e*sign(th)*6.*h.z+F.t*(h.x-.5)*8.; float ag=max(age-uDt,0.); ow=v0*age-vec3(0,7.*age*age,0); oq=v0*ag-vec3(0,7.*ag*ag,0); sp=age*(2.+4.*h.x); sq=ag*(2.+4.*h.x); }
  float a0=h.y*6.28; vec3 pp=p*sz; vec3 r1=pp,r2=pp; r1.xz*=rot(a0); r2=r1; r1.xy*=rot(sp); r2.xy*=rot(sq); P=F.p+dn*(F.r+(.32+ja)*F.r/22.+sz*.22)+B*r1+ow; Q=G.p+dg*(G.r+(.32+ja)*G.r/22.+sz*.22)+B*r2+oq; N=B*normalize(r1); vO=p; vN2=n; }
`;
const rockFrag = SF + LAC + /* glsl */`
in vec3 vO; flat in vec3 vH; in float vN2;
void shade(inout Surf s){ vec3 g=normalize(cross(dFdx(s.P),dFdy(s.P))); s.N=normalize(mix(s.N,g,.75)); float n=fbm(vO*4.+vH*20.); s.alb=mix(vec3(.075,.07,.066),vec3(.24,.215,.19),n)*(.7+.5*vH.x); float ms=smoothstep(.45,.62,n*.6+s.N.y*.45)*step(.35,vH.z); s.alb=mix(s.alb,vec3(.05,.065,.015),ms); s.rough=.93; s.snow=1.; s.alb=mix(s.alb,vec3(.62,.72,.8),uMode.z*.7*sat(s.N.y+.3)); bounce(s); }
`;
// ───────── 镇龙钉、断链、伤口
const IRON = /* glsl */`
uniform sampler2D tN2; uniform vec4 uNk; // 符光 裂光 抖 —
vec3 tri3(vec3 p,vec3 n,float k){ vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; return texture(tN2,p.zy*k).rgb*w.x+texture(tN2,p.xz*k).rgb*w.y+texture(tN2,p.xy*k).rgb*w.z; }
// 锻铁：黑皮、锈、磨亮的棱
void iron(inout Surf s,vec3 o,vec3 n,float cv,float seed){ vec3 a=tri3(o+seed*3.1,n,.11),b=tri3(o+seed*1.7,n,.43),c=tri3(o,n,1.7); float h=b.r*.45+c.r*.10+a.r*1.6; vec3 dp=vec3(dFdx(h),dFdy(h),0.); vec3 sx=dFdx(s.P),sy=dFdy(s.P); vec3 r1=cross(sy,s.N),r2=cross(s.N,sx); float dt=dot(sx,r1); s.N=normalize(abs(dt)*s.N-.22*sign(dt)*clamp(dp.x*r1+dp.y*r2,-abs(dt)*2.,abs(dt)*2.));
  float rust=smoothstep(.44,.62,a.r*.55+b.g*.45-cv*.18), wear=smoothstep(.12,.55,cv+(b.g-.5)*.5), pit=smoothstep(.55,.72,c.b*.5+b.b*.5);
  vec3 m=mix(vec3(.022,.022,.025),vec3(.060,.056,.056),b.r); m=mix(m,mix(vec3(.055,.018,.008),vec3(.20,.068,.022),c.r),rust*.85); m=mix(m,vec3(.20,.19,.18),wear*.7*(1.-rust*.5)); m*=1.-.5*pit; s.alb=m; s.metal=mix(.88,.15,rust); s.rough=mix(mix(.40,.55,b.g),.88,rust)-wear*.12; s.ao=sat(1.+min(cv,0.)*1.1); s.snow=.45*smoothstep(-.1,.5,s.N.y);
  float fz=uMode.z; if(fz>0.){ float f=smoothstep(1.-fz*.85,1.25-fz*.7,.5*sat(s.N.y*.7+.5)+.4*b.r+.2*wear); s.alb=mix(s.alb,vec3(.62,.72,.8),f*.85); s.metal*=1.-f; } bounce(s); }
`;
const nailVert = SF + /* glsl */`
in vec4 nr; in float sid; uniform mat4 uPM; uniform float uAge; uniform vec3 uCen[32]; out vec3 vO; out vec3 vON; out float vCv; flat out float vS;
vec3 ax(vec3 a,vec3 v,float t){ float c=cos(t),s=sin(t); return v*c+cross(a,v)*s+a*dot(a,v)*(1.-c); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ vec3 p=position,n=normalize(nr.xyz); vO=p; vON=n; vCv=nr.w; vS=sid;
#ifdef SHARD
  int i=int(sid+.5); vec3 c=uCen[i],h=hash33(vec3(sid,3.,1.)),q=p-c,q2=q; if(uAge>0.){ vec3 a=normalize(h-.5); float w=3.+9.*h.x,ag=max(uAge-uDt,0.); vec3 v0=(normalize(vec3(c.x,.0,c.z)+(h-.5)*1.2)*(9.+22.*h.y)+vec3(0.,6.+(c.y+3.)*2.2*h.z,0.)); float e1=(1.-exp(-uAge*.5))*2.,e2=(1.-exp(-ag*.5))*2.; float sh=1.-smoothstep(5.,8.,uAge); q=ax(a,q,w*e1)*sh; q2=ax(a,q2,w*e2)*sh; n=ax(a,n,w*e1);
    P=(modelMatrix*vec4(c+q+v0*e1,1.)).xyz-vec3(0,7.*uAge*uAge,0); Q=(uPM*vec4(c+q2+v0*e2,1.)).xyz-vec3(0,7.*ag*ag,0); } else { P=(modelMatrix*vec4(p,1.)).xyz; Q=(uPM*vec4(p,1.)).xyz; }
#else
  P=(modelMatrix*vec4(p,1.)).xyz; Q=(uPM*vec4(p,1.)).xyz;
#endif
  N=normalize(mat3(modelMatrix)*n); }
`;
const nailFrag = SF + LAC + IRON + /* glsl */`
in vec3 vO; in vec3 vON; in float vCv; flat in float vS; uniform sampler2D tRune; uniform float uSeed;
void shade(inout Surf s){ vec3 n=normalize(vON); iron(s,vO,n,vCv,uSeed); float y=vO.y; vec2 af=abs(vO.xz); bool fx=af.x>af.y; float la=fx?vO.z*sign(vO.x):-vO.x*sign(vO.z); float fi=fx?(vO.x>0.?0.:1.):(vO.z>0.?2.:3.);
  if(y>3.7&&y<9.1&&abs(la)<.84&&max(af.x,af.y)<1.6){ vec2 uv=vec2((la/.84*.5+.5+fi)*.25,(y-3.75)/5.3); vec2 r=texture(tRune,uv).rg; float fl=uNk.x*(.72+.28*sin(uTime*1.3+uSeed*7.-y*.8))*(1.+5.*smoothstep(80.,600.,length(uCam-s.P))); s.alb*=1.-r.r*.8; s.rough=mix(s.rough,.8,r.r); s.metal*=1.-r.r; vec3 c=mix(vec3(1.5,.045,.012),vec3(4.,.75,.08),sat(uNk.x*.22)); s.emi+=c*(r.r*1.25+r.g*.16)*fl; }
#ifdef SHARD
  // 碎块之间的缝：裂纹烧红
  vec3 g=normalize(cross(dFdx(s.P),dFdy(s.P)));
#endif
  float cr=smoothstep(.045,.0,abs(fbm(vO*vec3(1.1,.7,1.1)+uSeed*5.)-.47-.02*sin(y*3.)))*smoothstep(12.,2.,y); s.emi+=vec3(3.2,.42,.05)*cr*uNk.y*(.7+.3*sin(uTime*23.+y*4.)); s.alb*=1.-cr*sat(uNk.y);
  float bl=smoothstep(3.2,-.6,y); s.alb*=1.-bl*.55; s.emi+=vec3(1.1,.05,.01)*bl*(.10+uNk.y*.5)*(.6+.4*sin(uTime*2.+uSeed*3.)); }
`;
const linkVert = SF + /* glsl */`
in vec4 a0; in vec4 a1; in vec4 a2; in vec4 b0; in vec4 b1; in vec4 b2; out vec3 vO; out vec3 vON; flat out float vS;
void vtx(out vec3 P,out vec3 Q,out vec3 N){ vec3 c=cross(a1.xyz,a2.xyz),d=cross(b1.xyz,b2.xyz); P=a0.xyz+a1.xyz*position.x+a2.xyz*position.y+c*position.z; Q=b0.xyz+b1.xyz*position.x+b2.xyz*position.y+d*position.z; N=a1.xyz*normal.x+a2.xyz*normal.y+c*normal.z; if(a0.w<=0.) P=Q=vec3(0.); vO=position+a0.w*7.; vON=normal; vS=a0.w; }
`;
const linkFrag = SF + LAC + IRON + /* glsl */`
in vec3 vO; in vec3 vON; flat in float vS;
void shade(inout Surf s){ iron(s,vO,normalize(vON),dot(s.N,s.N)*.12,vS); }
`;
const woundVert = SP + /* glsl */`
out vec3 vX; out vec3 vT; flat out vec4 vG; const float RW=6.6;
vec3 wp(Fr F,vec4 n,vec2 p,float ht){ float a=p.x*6.2831853,r=p.y*RW*(.55+.45*n.z); vec2 q=vec2(cos(a),sin(a))*r; float th=n.y+q.x/F.r; F.r=skin(n.x+q.y,th,F.r+F.dr*q.y); float nn=vnoise(vec3(cos(a)*2.2,sin(a)*2.2,n.x+p.y*2.)); float h=(1.15*sin(PI*pow(p.y,.7))*(.55+.9*nn)-.35*smoothstep(.55,1.,p.y))*n.z-.55*(1.-n.z)+.12; vec3 d=F.u*cos(th)+F.b*sin(th); return F.p+F.t*q.y+d*(F.r+h*F.r/22.+.15); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ vec4 n=uNl[gl_InstanceID]; P=Q=vec3(0.); N=vec3(0,1,0); vX=vec3(0.); vT=N; vG=vec4(0.); if(n.z<=.02) return; Fr F=fr(n.x,0),G=fr(n.x,4); vec2 p=position.xy; P=wp(F,n,p,0.); Q=wp(G,n,p,0.); vec3 a=wp(F,n,p+vec2(.012,0.),0.)-wp(F,n,p-vec2(.012,0.),0.),b=wp(F,n,p+vec2(0.,.03),0.)-wp(F,n,p-vec2(0.,.03),0.); N=normalize(cross(a,b)); vec3 up=F.u*cos(n.y)+F.b*sin(n.y); if(dot(N,up)<0.) N=-N; vX=vec3(p,float(gl_InstanceID)); vT=normalize(b); vG=vec4(n.zw,uNg[gl_InstanceID].xz); }
`;
const woundFrag = SF + LAC + /* glsl */`
in vec3 vX; in vec3 vT; flat in vec4 vG; uniform sampler2D tN2;
void shade(inout Surf s){ float a=vX.x*6.2831853,r=vX.y; vec2 p=vec2(cos(a),sin(a))*r; vec4 n=texture(tN2,p*.21+vX.z*.17),m=texture(tN2,p*.75+vX.z*.31); vec2 fb=vec2(a*1.6+n.r*2.2+vX.z,r*.5); vec4 f=texture(tN2,vec2(fb.x*.35,fb.y*.16)),f2=texture(tN2,vec2(fb.x*1.1,fb.y*.3)+.4);
  float fib=f.g*.6+f2.r*.4, h=fib+m.r*.35; vec3 dp=vec3(dFdx(h),dFdy(h),0.),sx=dFdx(s.P),sy=dFdy(s.P),r1=cross(sy,s.N),r2=cross(s.N,sx); float dt=dot(sx,r1); s.N=normalize(abs(dt)*s.N-.9*sign(dt)*clamp(dp.x*r1+dp.y*r2,-abs(dt)*2.,abs(dt)*2.));
  float ch=smoothstep(.42,.62,m.g*.5+n.r*.3+r*.32); s.alb=mix(mix(vec3(.05,.003,.004),vec3(.30,.020,.016),smoothstep(.38,.62,fib)),vec3(.014,.008,.008),ch); s.rough=mix(.28,.62,ch); s.ao=mix(.35,1.,smoothstep(.38,.58,h*.7))*.8;
  float gap=smoothstep(.47,.36,fib)*smoothstep(.62,.45,n.b*.5+m.b*.4), in_=1.-smoothstep(.10,.75,r), pu=.75+.25*sin(uTime*2.4+vX.z*1.9); s.emi=heat(sat(.30+.35*in_+.15*vG.y))*gap*(.35+1.3*in_)*(pu+vG.y*1.8)+vec3(6.,2.6,.5)*vG.z*(in_*.6+gap); bounce(s); }
`;
// ───────── 光效：炸钉的金光、松动钉的火星、鳞波里喷出的火星
const burstVert = SF + /* glsl */`
uniform vec4 uB[8]; uniform vec3 uBp[8], uBd[8]; out vec2 vU; out vec4 vC; out float vZ;
void main(){ int id=gl_InstanceID/NP, i=gl_InstanceID%NP; vec4 b=uB[id]; vec3 p0=uBp[id],d=uBd[id]; vec3 h=hash33(vec3(float(i),float(id),1.)),h2=hash33(vec3(float(i)+.5,2.,float(id))); vec3 x=normalize(cross(d,vec3(.31,.2,.93))),y=cross(d,x); float age,life,wd,br; vec3 p,v; vec3 col;
  float ty=b.y; // 1 炸开 2 松动
  if(ty>1.5){ float per=1.2+1.6*h.x; age=fract(uTime/per+h.y); life=1.; float a=h.z*6.28,r=1.2+2.6*h2.x; vec3 q=x*cos(a)*r+y*sin(a)*r; v=d*(4.+9.*h2.y)+q*(.8+h2.z)+vec3(0,2.,0); p=p0+q+v*age*per+vec3(sin(age*9.+h.x*20.),0.,cos(age*8.+h.y*20.))*.5; br=(1.-age)*smoothstep(0.,.08,age)*b.z*step(h2.z,.36); wd=.07+.08*h2.x; col=mix(vec3(5.,.55,.06),vec3(8.,2.,.3),h2.y); v*=.35; }
  else { float t0=h2.z*h2.z*1.5; age=b.x-t0; life=.7+2.2*h.x*h.x; float a=h.z*6.28,sp=(.04+.30*h2.x*h2.x); float jet=step(.35,h.y); vec3 dir=normalize(d+(x*cos(a)+y*sin(a))*mix(1.6,sp,jet)); float v0=mix(34.,95.,h2.y)*mix(.55,1.,jet), k=1.5; float e=(1.-exp(-k*max(age,0.)))/k; p=p0+dir*(v0*e+1.)-vec3(0,5.*age*age*step(0.,age),0); v=dir*v0*exp(-k*age)-vec3(0,10.*age,0); float n=age/life; br=age<0.||n>1.?0.:pow(1.-n,1.6)*2.2; wd=.07+.13*h2.x*h2.x; col=mix(vec3(9.,3.2,.55),vec3(12.,7.,2.6),h2.x); }
  vec4 c0=viewMatrix*vec4(p,1.),c1=viewMatrix*vec4(p-v*(ty>1.5?.05:.06),1.); vec2 e=c0.xy/-c0.z-c1.xy/-c1.z; float l=length(e); e=l>1e-5?e/l:vec2(1.,0.); vec2 nn=vec2(-e.y,e.x); float mw=max(wd,-c0.z*.0011); br*=wd/mw; vec4 c=mix(c1,c0,uv.y); c.xy+=nn*(uv.x*2.-1.)*mw+e*(uv.y*2.-1.)*mw; vU=uv*2.-1.; vC=vec4(col*br,1.); if(br<=0.) c=vec4(0,0,1,1); gl_Position=projectionMatrix*c; vZ=gl_Position.w; }
`;
const burstFrag = /* glsl */`in vec2 vU; in vec4 vC; in float vZ; void main(){ float t=vU.y*.5+.5; float w=.15+.85*t*sqrt(max(1.-pow(t,6.),0.)); float k=exp(-vU.x*vU.x*4.5/(w*w))*smoothstep(0.,.75,t); o=vec4(vC.rgb*k*occl(vZ,1.),0.); }`;
const flareVert = SF + /* glsl */`
uniform vec4 uB[8]; uniform vec3 uBp[8], uBd[8]; out vec2 vU; out float vZ; flat out vec4 vB; flat out int vT;
void main(){ int id=gl_InstanceID/2; vT=gl_InstanceID%2; vB=uB[id]; vec3 p=uBp[id],d=uBd[id]; vec2 q=uv*2.-1.; vU=q; vec4 c; float ty=vB.y; if(vT==0){ float R=ty>2.5?13.+.014*min(distance(p,uCam),1200.):ty>1.5?11.+.02*distance(p,uCam):26.*(1.+vB.x*.5); c=viewMatrix*vec4(p+d*(ty>1.5?5.:2.),1.); c.xy+=q*R; } else { float L=ty>1.5?0.:75.*(1.-exp(-vB.x*5.)),W=9.; vec3 s=normalize(cross(d,uCam-p)); c=viewMatrix*vec4(p+d*L*uv.y+s*q.x*W*(.35+uv.y),1.); } gl_Position=projectionMatrix*c; vZ=gl_Position.w; }
`;
const flareFrag = /* glsl */`in vec2 vU; in float vZ; flat in vec4 vB; flat in int vT;
void main(){ float ty=vB.y; vec3 c; if(vT==0){ float r=length(vU); float g=exp(-r*r*5.)*.35+exp(-r*r*40.); g*=smoothstep(1.,.6,r); if(ty>2.5) c=vec3(.28,.013,.004)*(exp(-r*r*4.5)*smoothstep(1.,.6,r))*smoothstep(40.,260.,vZ)*(1.-.75*smoothstep(500.,1800.,vZ))*(.75+.25*sin(uTime*2.4+vB.w*1.9)); else if(ty>1.5) c=vec3(1.5,.16,.02)*g*vB.z*(.75+.25*sin(uTime*11.)); else { float e=exp(-vB.x*1.1)*(1.-smoothstep(3.,4.5,vB.x)); c=vec3(4.6,1.9,.42)*g*e*1.6; } }
  else { float y=vU.y*.5+.5; float n=fbm(vec3(vU.x*2.2,y*3.-uTime*6.,vB.w*7.+uTime*.7)),n2=fbm(vec3(vU.x*5.,y*7.-uTime*11.,3.)); float w=1.-smoothstep(.15,1.,abs(vU.x)/(.35+.65*n)); float e=exp(-max(vB.x-.9,0.)*1.5)*smoothstep(0.,.06,vB.x); c=mix(vec3(3.2,.8,.10),vec3(7.,3.6,1.1),w*(1.-y))*w*(n*.6+n2*.7)*pow(1.-y,1.3)*e*1.5; if(ty>1.5) c=vec3(0.); }
  o=vec4(c*occl(vZ,3.),0.); }`;
const emberVert = SP + /* glsl */`
out vec2 vU; out vec4 vC; out float vZ;
void main(){ vec3 h=hash33(vec3(float(gl_InstanceID),5.,2.)),h2=hash33(vec3(float(gl_InstanceID),1.,8.)); float per=.9+1.4*h.x,ph=uTime/per+h.y,age=fract(ph),cy=floor(ph); vec3 k=hash33(vec3(cy,float(gl_InstanceID),4.)); float s=uWave.x+(k.x*2.-1.)*uWave.y*.75; float w=waveAt(s,uWave); vec4 c=vec4(0,0,1,1); vC=vec4(0.); vU=uv*2.-1.; if(w>.05&&s>0.&&s<1960.){ Fr F=fr(s,0); float th=(k.y*2.-1.)*2.1; vec3 d=F.u*cos(th)+F.b*sin(th); vec3 v=d*(7.+15.*h2.x)*w+F.t*(k.z-.5)*10.+vec3(0,3.,0); vec3 p=F.p+d*(F.r+.3)+v*age*per+vec3(sin(age*7.+h.z*9.),cos(age*6.+h.x*9.),sin(age*5.+h.y*9.))*.9*age; float br=(1.-age)*(1.-age)*smoothstep(0.,.05,age)*w*2.; float wd=.09+.13*h2.y; vec4 c0=viewMatrix*vec4(p,1.),c1=viewMatrix*vec4(p-v*.045,1.); vec2 e=c0.xy/-c0.z-c1.xy/-c1.z; float l=length(e); e=l>1e-5?e/l:vec2(1.,0.); float mw=max(wd,-c0.z*.0011); br*=wd/mw; c=mix(c1,c0,uv.y); c.xy+=vec2(-e.y,e.x)*vU.x*mw+e*vU.y*mw; vC=vec4(mix(vec3(6.,.7,.07),vec3(9.,2.6,.4),h2.z)*br,1.); } gl_Position=projectionMatrix*c; vZ=gl_Position.w; }
`;

// 苔草：9 片叶；石头：细分二十面体；链环：方截面的长圆环
function tuftGeo() { const P = [], I = []; for (let b = 0; b < 9; b++) { const o = P.length / 3; for (let j = 0; j < 4; j++) { const v = j / 3; j < 3 ? P.push(0, v, b, 1, v, b) : P.push(.5, 1, b); } I.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 5, o + 2, o + 5, o + 4, o + 4, o + 5, o + 6); } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); return g; }
const inst = g => { const o = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(g.index); return o; };
function linkGeo(na, nb) { // 长 3.5 宽 2.1 料 .5
  const P = [], M = [], I = [], sr = .8, hl = .95; for (let i = 0; i < na; i++) { const a = i / na * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), cx = Math.sign(c) * hl * sst(0, .35, Math.abs(c)); for (let j = 0; j < nb; j++) { const b = (j + .5) / nb * 2 * Math.PI, k = 1 / Math.pow(Math.pow(Math.abs(Math.cos(b)), 4) + Math.pow(Math.abs(Math.sin(b)), 4), .25), w = .25 * (1 + .10 * Math.sin(i * 5.1 + j)), q = Math.cos(b) * k * w, z = Math.sin(b) * k * w; P.push(cx + c * (sr + q), s * (sr + q), z); const l = Math.hypot(Math.cos(b), Math.sin(b)); M.push(c * Math.cos(b) / l, s * Math.cos(b) / l, Math.sin(b) / l); const n = (i + 1) % na * nb, m = i * nb, jj = (j + 1) % nb; I.push(m + j, n + j, n + jj, m + j, n + jj, m + jj); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(M), 3)); g.setIndex(I); return g;
}
// 碑文：四条竖幅各五字，build/body-rune.py 烘的。R 刻痕 G 晕
async function runeTex(ctx) { const t = new THREE.Texture(await createImageBitmap(new Blob([await ctx.load('body-rune.png')]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })); t.flipY = false; t.needsUpdate = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t; }

export const NAILS = [[300, .55], [520, -1.0], [735, .95], [930, -.35], [1130, 1.25], [1320, -.8], [1500, .4], [1680, -.55]]; // [沿身米数, 角度]
export async function create(ctx, opt = {}) {
  const { E, scene, fx, U, mat, glow, air } = ctx, f = v => ({ value: v }), bake = bakeScales(E.r), nailBin = ctx.load('body-nail.bin');
  const set = { rage: 0, calm: 0, frost: 0, stone: 0, peel: { p: new V3(), r: -1e4 }, wave: { s: 0, w: 80, k: 0 } };
  // 行表：每行鳞的位置和宽度（细处鳞也小，但不会同比小下去）
  const rows = []; for (let s = -23; s < 1996;) { const r = radius0(s), w = Math.max(3.5 * Math.pow(r / 22, .62), .155 * r), ds = (.62 - .22 * (1 - sst(30, 110, s))) * w; rows.push([s, w, ds, 0]); s += ds; } while (rows.length % ROWS) rows.push([rows.at(-1)[0] + rows.at(-1)[2], rows.at(-1)[1], rows.at(-1)[2], 0]);
  const NR = rows.length, NG = NR / ROWS; const tRow = new THREE.DataTexture(new Float32Array([...rows, rows.at(-1)].flat()), NR + 1, 1, THREE.RGBAFormat, THREE.FloatType); tRow.needsUpdate = true;
  const sp = new Float32Array(NS * 8 * 4), tSp = new THREE.DataTexture(sp, NS, 8, THREE.RGBAFormat, THREE.FloatType);
  const NLIST = 40, list = new Float32Array(LISTW * NLIST * 4), tList = new THREE.DataTexture(list, LISTW, NLIST, THREE.RGBAFormat, THREE.FloatType);
  const [tA, tB] = bake.tex;
  const un = { tSp: f(tSp), tRow: f(tRow), tList: f(tList), uWave: f(new V3(0, 80, 0)), uWaveP: f(new V3(0, 80, 0)), uMode: f(new THREE.Vector4()), uModeP: f(new THREE.Vector4()), uNl: f(Array.from({ length: NL }, () => new THREE.Vector4())), uNg: f(Array.from({ length: NL }, () => new THREE.Vector4())), tN2: f(air.tN2), tA: f(tA), tB: f(tB), uGlowK: f(1), uStone: f(new THREE.Vector4(0, 0, 0, -1e4)), uStoneK: f(0) }, ink = (o, l) => { o.layers.disableAll(); l.forEach(k => o.layers.enable(k)); return o; };
  // ── 部件登记：每个部件一行可见列表
  const parts = [], part = (o) => { o.row = parts.length; const defs = { LROW: o.row, ...(o.lo !== undefined && o.fade ? { LO: o.lo.toFixed(1), HI: o.hi.toFixed(1) } : {}) }; const m = mat({ vert: o.vert, frag: stony(o.frag), cut: o.cut, uniforms: { ...un, ...o.un }, defines: { ...defs, ...o.def }, two: o.two, near: o.two ? [3, 10] : null }); const me = new THREE.Mesh(o.geo, m); me.frustumCulled = false; me.layers.disableAll(); o.layers.forEach(l => me.layers.enable(l)); me.renderOrder = o.order || 0; me.onBeforeRender = cull; o.geo.instanceCount = 0; o.mesh = me; scene.add(me); parts.push(o); return o; };
  const FR = (a, b) => ({ lo: a * 1, hi: b * 1, fade: 1 });
  [scaleGeo(10, 11, 3, 1), scaleGeo(4, 5, 1, 1), scaleGeo(2, 3, 1, 0), scaleGeo(2, 2, 0, 0)].forEach((geo, i) => part({ kind: 's', K: 64, geo, vert: scaleVert, frag: scaleFrag, layers: [0], order: i, ...FR(i ? RANGE[i - 1] : 0, RANGE[i]) }));
  part({ kind: 's', K: 64, geo: scaleGeo(2, 2, 0, 0), vert: scaleVert, frag: scaleFrag, layers: [2], sh: 1 });
  [plateGeo(40, 12), plateGeo(20, 7)].forEach((geo, i) => part({ kind: 'g', K: 2, geo, vert: bellyVert, frag: bellyFrag, layers: [0], order: i, ...FR(i ? 130 : 0, i ? RANGE[3] : 130) }));
  part({ kind: 'g', K: 2, geo: plateGeo(16, 4), vert: bellyVert, frag: bellyFrag, layers: [2], sh: 1 });
  part({ kind: 'g', K: 1, geo: gridGeo(48, 4), vert: tubeVert, frag: tubeFrag.replace('void shade', BELLY + 'void shade'), layers: [0], order: 5, lo: 0, hi: 1e9 });
  part({ kind: 'g', K: 1, geo: gridGeo(20, 2), vert: tubeVert, frag: tubeFrag.replace('void shade', BELLY + 'void shade'), layers: [2, 3, 4], all: 1 });

  [[gridGeo(10, 14), 0, 330], [gridGeo(4, 6), 330, 2600]].forEach(([geo, a, b], i) => part({ kind: 'g', K: 6, geo, vert: finVert, frag: finFrag, layers: i ? [0] : [0], order: 2, two: 1, m: 22, ...FR(a, b) }));
  part({ kind: 'g', K: 6, geo: gridGeo(5, 4), vert: finVert, frag: finFrag, layers: [2], sh: 1, two: 1, m: 22 }); part({ kind: 'g', K: 6, geo: gridGeo(4, 2), vert: finVert, frag: finFrag, layers: [3, 4], all: 1, two: 1 });
  [[gridGeo(1, 14), 0, 260], [gridGeo(1, 6), 260, 1600]].forEach(([geo, a, b]) => part({ kind: 'g', K: 128, geo, vert: hairVert, frag: hairFrag, layers: [0], order: 4, two: 1, m: 36, ...FR(a, b) }));
  part({ kind: 'g', K: 128, geo: gridGeo(1, 4), vert: hairVert, frag: hairFrag, layers: [2], sh: 1, two: 1, m: 36 });
  part({ kind: 'g', K: 112, geo: tuftGeo(), vert: tuftVert, frag: tuftFrag, layers: [0], order: 6, two: 1, m: 2, lo: 0, hi: 170 });
  part({ kind: 'g', K: 14, geo: inst(new THREE.IcosahedronGeometry(1, 1)), vert: rockVert, frag: rockFrag, layers: [0, 2], order: 6, m: 30, lo: 0, hi: 320 });
  const tail = part({ kind: 'x', K: 17, geo: gridGeo(4, 60), vert: tailVert, frag: tailFrag, cut: tailCut, layers: [0, 3, 4], order: 6, two: 1 });

  // ── 脊柱：三次 B 样条加密到 2.5 米一段，连同上一帧
  const cur = new Float32Array(603), cup = new Float32Array(603), lag = new Float32Array(NS * 3); let fresh = 2, ti = 0, phase = 0;
  for (let i = 0; i < N; i++) { cur[i * 3 + 2] = i * SEG; cup[i * 3 + 1] = 1; }
  const W = Array.from({ length: SUB }, (_, k) => { const t = k / SUB, t2 = t * t, t3 = t2 * t; return [(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6, (-1 + 2 * t - t2) / 2, (-4 * t + 3 * t2) / 2, (1 + 2 * t - 3 * t2) / 2, t2 / 2]; });
  const at4 = (a, i, c) => i < 0 ? 2 * a[c] - a[3 + c] : i >= N ? 2 * a[(N - 1) * 3 + c] - a[(N - 2) * 3 + c] : a[i * 3 + c];
  function dense(dt) {
    sp.copyWithin(NS * 16, 0, NS * 16); const kv = 1 - Math.exp(-dt * 2.6), o1 = NS * 4, o2 = NS * 8, o3 = NS * 12, pv = NS * 16;
    for (let j = 0; j < NS; j++) {
      const i = Math.min(N - 2, j / SUB | 0), k = j - i * SUB, w = k < SUB ? W[k] : [0, 1 / 6, 4 / 6, 1 / 6, 0, -.5, 0, .5], q = j * 4; let tl = 0, d = 0, ul = 0; const s = j * DS;
      for (let c = 0; c < 3; c++) { const a = at4(cur, i - 1, c), b = cur[i * 3 + c], e = cur[i * 3 + 3 + c], g = at4(cur, i + 2, c); sp[q + c] = a * w[0] + b * w[1] + e * w[2] + g * w[3]; const t = a * w[4] + b * w[5] + e * w[6] + g * w[7]; sp[o2 + q + c] = t; tl += t * t; const u = cup[i * 3 + c] * (1 - k / SUB) + cup[i * 3 + 3 + c] * k / SUB; sp[o1 + q + c] = u; }
      tl = 1 / Math.sqrt(tl); for (let c = 0; c < 3; c++) { sp[o2 + q + c] *= tl; d += sp[o2 + q + c] * sp[o1 + q + c]; } for (let c = 0; c < 3; c++) { const v = sp[o1 + q + c] -= d * sp[o2 + q + c]; ul += v * v; } ul = 1 / Math.sqrt(ul); for (let c = 0; c < 3; c++) sp[o1 + q + c] *= ul;
      sp[q + 3] = radius0(s) * (1 + .022 * Math.sin(phase - s * .011) + .010 * Math.sin(phase * 2.3 - s * .031));
      for (let c = 0; c < 3; c++) { const v = fresh ? 0 : (sp[q + c] - sp[pv + q + c]) / Math.max(dt, 1e-3); lag[j * 3 + c] += (v - lag[j * 3 + c]) * kv; sp[o3 + q + c] = lag[j * 3 + c]; }
    }
    if (fresh) { sp.copyWithin(NS * 16, 0, NS * 16); fresh--; } tSp.needsUpdate = true;
  }
  const FA = {}; const frame = s => { const x = clamp(s / DS, 0, NS - 1.001), i = x | 0, g = x - i, q = i * 4; for (const [n, o] of [['p', 0], ['u', NS * 4], ['t', NS * 8]]) { const a = FA[n] ||= new V3(), k = o + q; a.set(sp[k] + (sp[k + 4] - sp[k]) * g, sp[k + 1] + (sp[k + 5] - sp[k + 1]) * g, sp[k + 2] + (sp[k + 6] - sp[k + 2]) * g); } FA.r = sp[q + 3] + (sp[q + 7] - sp[q + 3]) * g; FA.t.normalize(); FA.u.addScaledVector(FA.t, -FA.u.dot(FA.t)).normalize(); (FA.b ||= new V3()).crossVectors(FA.t, FA.u); return FA; };
  const at = (s, th, P, Nn) => { const F = frame(s), c = Math.cos(th), k = Math.sin(th), h = .45 * Math.pow(F.r / 22, .62); Nn.copy(F.u).multiplyScalar(c).addScaledVector(F.b, k); P.copy(F.p).addScaledVector(Nn, skin(s, th, F.r) + h); return P; };
  const nr = { s: 0, d: 0, theta: 0 };
  function nearest(p) { let b = 1e9, bi = 0; for (let j = 0; j < NS; j += 8) { const q = j * 4, x = sp[q] - p.x, y = sp[q + 1] - p.y, z = sp[q + 2] - p.z, d = Math.sqrt(x * x + y * y + z * z) - sp[q + 3]; if (d < b) { b = d; bi = j; } }
    const a = Math.max(0, bi - 8), e = Math.min(NS - 1, bi + 8); let u = 0; b = 1e9; for (let j = a; j < e; j++) { const q = j * 4, dx = sp[q + 4] - sp[q], dy = sp[q + 5] - sp[q + 1], dz = sp[q + 6] - sp[q + 2], x = p.x - sp[q], y = p.y - sp[q + 1], z = p.z - sp[q + 2], t = clamp((x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz), 0, 1), d = Math.hypot(x - dx * t, y - dy * t, z - dz * t) - sp[q + 3]; if (d < b) { b = d; u = j + t; } }
    const F = frame(u * DS), x = p.x - F.p.x, y = p.y - F.p.y, z = p.z - F.p.z; nr.s = u * DS; nr.theta = Math.atan2(x * F.b.x + y * F.b.y + z * F.b.z, x * F.u.x + y * F.u.y + z * F.u.z); nr.d = b - .45 * Math.pow(F.r / 22, .62) + F.r - skin(nr.s, nr.theta, F.r); return nr; }

  // ── 可见块：视锥、背面、远近分级；170 米阴影另算一份
  let last = -1; const fz = new THREE.Frustum(), M = new THREE.Matrix4(), sph = new THREE.Sphere(), cP = new Float32Array(NG * 4 * 4), nk = new Int8Array(NG * 5).fill(-1), shed = new Float32Array(NG);
  function cull() {
    if (last === E.frame) return; last = E.frame; const c = E.cam, C = c.position; fz.setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); const fw = c.getWorldDirection(new V3()), L = U.uKeyDir.value, sc = C.clone().addScaledVector(fw, 170 * .72); for (const p of parts) p.n = 0;
    const put = (p, id, k, a = 0) => { const o = (p.row * LISTW + p.n++) * 4; list[o] = id; list[o + 1] = k; list[o + 2] = a; };
    const S = parts.filter(p => p.kind === 's'), Gg = parts.filter(p => p.kind === 'g'), inSh = (x, y, z, R) => { x -= sc.x; y -= sc.y; z -= sc.z; const t = x * L.x + y * L.y + z * L.z; return x * x + y * y + z * z - t * t < (175 + R) ** 2 && Math.abs(t) < 900; }, order = [];
    for (let g = 0; g < NG; g++) { const s0 = rows[g * 8][0], s1 = s0 + rows[g * 8][2] * 8, w = rows[g * 8][1], F = frame((s0 + s1) / 2), half = (s1 - s0) / 2, wk = Math.exp(-((((s0 + s1) / 2 - set.wave.s) / (set.wave.w * .5 + 12)) ** 2)) * set.wave.k;
      order.push([C.distanceToSquared(F.p), g, half, w, wk, F.p.x, F.p.y, F.p.z, F.u.x, F.u.y, F.u.z, F.b.x, F.b.y, F.b.z, F.r]); }
    order.sort((a, b) => a[0] - b[0]);
    for (const [d2, g, half, w, wk, px, py, pz, ux, uy, uz, bx, by, bz, r] of order) {
      const dc = Math.sqrt(d2), R = r + half + 8 * w / 3.5 + (g < 8 ? 26 : 0), ext = r * .75 + 14; sph.center.set(px, py, pz); sph.radius = R + ext; const vis = fz.intersectsSphere(sph), sh = inSh(px, py, pz, R);
      for (const p of Gg) { if (p.all) { put(p, g, nk[g]); continue; } if (p.K === 14 && !vis && !sh) continue; if (p.K !== 14) if (p.sh ? !sh : !vis) continue; if (p.lo !== undefined && (dc + R < p.lo || dc - R > p.hi)) continue; put(p, g, nk[g], shed[g]); }
      if (!vis && !sh) continue; const dth = w / r;
      for (let k = 0; k < 4; k++) { const a0 = (k * 8 - 16) * dth, a1 = (k * 8 - 8.5) * dth, lo = Math.max(a0, -THB - .24), hi = Math.min(a1, THB + .24); if (lo > hi) continue; const tm = (lo + hi) / 2, ha = (hi - lo) / 2, cs = Math.cos(tm), sn = Math.sin(tm), nx = ux * cs + bx * sn, ny = uy * cs + by * sn, nz = uz * cs + bz * sn, rr = g < 8 ? skin((rows[g * 8][0] + rows[g * 8 + 7][0]) / 2, tm, r) : r, x = px + nx * rr, y = py + ny * rr, z = pz + nz * rr, dx = C.x - x, dy = C.y - y, dz = C.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-3, rad = Math.hypot(half + 4 * w / 3.5, r * Math.sin(Math.min(ha, 1.5)) + w, r * (1 - Math.cos(ha))) + (g < 8 ? 14 : 1.6); sph.center.set(x, y, z); sph.radius = rad;
        const face = (dx * nx + dy * ny + dz * nz) / d, lim = -Math.sin(Math.min(1.5, ha + .25 + wk * .9 + rad / d * .6)), v = vis && face > lim && fz.intersectsSphere(sph);
        for (const p of S) { if (p.sh) { if (sh && inSh(x, y, z, rad)) put(p, g * 4 + k, nk[g]); continue; } if (v && d * 1.1 + rad >= p.lo && d * .9 - rad < p.hi) put(p, g * 4 + k, nk[g]); } }
    }
    for (const p of parts) p.geo.instanceCount = p.n * p.K; tail.geo.instanceCount = 17; tList.needsUpdate = true;
  }

  // ── 镇龙钉
  const nb = await nailBin, hl = new DataView(nb).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(nb, 4, hl))), base = 4 + hl;
  const ngeo = k => { const m = meta.m[k], q = new Uint16Array(nb, base + m.o, m.nv * 4), nn = new Int8Array(nb, base + m.o + m.nv * 8, m.nv * 4), P = new Float32Array(m.nv * 3), S = new Float32Array(m.nv); for (let i = 0; i < m.nv; i++) { for (let c = 0; c < 3; c++) P[i * 3 + c] = q[i * 4 + c] / 65535 * meta.ext + meta.lo[c]; S[i] = q[i * 4 + 3]; } const g = new THREE.BufferGeometry(), o = base + m.o + m.nv * 12; g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('nr', new THREE.BufferAttribute(nn, 4, true)); g.setAttribute('sid', new THREE.BufferAttribute(S, 1)); g.setIndex(new THREE.BufferAttribute(m.wide ? new Uint32Array(nb, o, m.ni) : new Uint16Array(nb, o, m.ni), 1)); g.boundingSphere = new THREE.Sphere(new V3(0, 4, 0), k === 'shard' ? 60 : 12); return g; };
  const G3 = [ngeo('whole'), ngeo('low'), ngeo('shard')], tRune = await runeTex(ctx), cen = meta.cen.map(c => new V3(...c)); while (cen.length < 32) cen.push(new V3());
  const Y = new V3(0, 1, 0), v1 = new V3(), v2 = new V3(), v3 = new V3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), lights = [], fxB = Array.from({ length: NL }, () => new THREE.Vector4()), fxP = Array.from({ length: NL }, () => new V3()), fxD = Array.from({ length: NL }, () => new V3(0, 1, 0));
  const LG = [linkGeo(18, 8), linkGeo(8, 4)];
  const nails = (opt.nails || NAILS).slice(0, NL).map(([s, theta], i) => {
    const uK = f(new THREE.Vector4()), uPM = f(new THREE.Matrix4()), uAge = f(0), mk = (g, def, l) => { const m = new THREE.Mesh(g, mat({ vert: nailVert, frag: stony(nailFrag), uniforms: { ...un, uNk: uK, uPM, uAge, uCen: f(cen), tRune: f(tRune), uSeed: f(i + .37) }, defines: def })); m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; scene.add(m); return ink(m, l); };
    const n = { i, s, theta, hp: 1, state: 'ok', pos: new V3(), dir: new V3(0, 1, 0), head: new V3(), age: 0, hit: 0, uK, uPM, uAge, tilt: [(h1(i * 3 + 1) - .5) * .5, (h1(i * 3 + 2) - .5) * .5 + .12, h1(i * 5) * 6.28], mesh: [mk(G3[0], {}, [0, 2, 4]), mk(G3[1], {}, [0, 2, 4]), mk(G3[2], { SHARD: 1 }, [0, 2])] };
    // 断链：一条从钉眼垂下来，两条勒在身上、断头垂着
    n.ch = [[0, 15, 0], [20, 10, 1], [9, 7, -1]].map(([wrap, free, dir], k) => ({ wrap, dir, n: wrap + free + 1, k, p: new Float32Array((wrap + free + 1) * 3), o: new Float32Array((wrap + free + 1) * 3), s: new Float32Array(wrap + free + 1).fill(s), hold: 1 })); n.nl = n.ch.reduce((a, c) => a + c.n - 1, 0);
    const buf = Array.from({ length: 6 }, () => new THREE.InstancedBufferAttribute(new Float32Array(n.nl * 4), 4).setUsage(THREE.DynamicDrawUsage)); n.buf = buf;
    n.lm = LG.map(g0 => { const g = inst(g0); ['a0', 'a1', 'a2', 'b0', 'b1', 'b2'].forEach((k, j) => g.setAttribute(k, buf[j])); g.instanceCount = n.nl; g.boundingSphere = new THREE.Sphere(new V3(), 60); const m = new THREE.Mesh(g, mat({ vert: linkVert, frag: stony(linkFrag), uniforms: { ...un, uNk: uK } })); m.frustumCulled = false; scene.add(m); return ink(m, [0, 2]); });
    lights.push(n.light = { pos: new V3(), color: new V3(), radius: 45 }); return n;
  });
  const waveLight = { pos: new V3(), color: new V3(), radius: 90 }; lights.push(waveLight);
  const wound = new THREE.Mesh(gridGeo(48, 10), mat({ vert: woundVert, frag: stony(woundFrag), uniforms: un, defines: { LROW: 0 }, two: true })); wound.geometry.instanceCount = nails.length; wound.frustumCulled = false; ink(wound, [0, 2]); scene.add(wound);
  const quad = () => inst(new THREE.PlaneGeometry(1, 1)), NP = 420, uB = { uB: f(fxB), uBp: f(fxP), uBd: f(fxD) }, fm = (vert, frag, d) => { const m = new THREE.Mesh(quad(), glow({ vert, frag, uniforms: { ...un, ...uB }, defines: { LROW: 0, ...d } })); m.frustumCulled = false; fx.add(m); return m; };
  const burst = fm(burstVert, burstFrag, { NP }), flare = fm(flareVert, flareFrag), ember = fm(emberVert, burstFrag, { LROW: 0 }); ember.geometry.instanceCount = 700;
  function placeNail(n) { const F = frame(n.s), c = Math.cos(n.theta), k = Math.sin(n.theta); n.dir.copy(F.u).multiplyScalar(c).addScaledVector(F.b, k); n.pos.copy(F.p).addScaledVector(n.dir, skin(n.s, n.theta, F.r) + .2); v1.copy(F.b).multiplyScalar(c).addScaledVector(F.u, -k); n.dir.addScaledVector(F.t, n.tilt[1]).addScaledVector(v1, n.tilt[0]).normalize();
    const sh = n.uK.value.z; if (sh > 0) n.dir.addScaledVector(v1, Math.sin(n.tm * 41 + n.i) * .02 * sh).addScaledVector(F.t, Math.sin(n.tm * 53) * .02 * sh).normalize(); v2.copy(F.t).addScaledVector(n.dir, -F.t.dot(n.dir)).normalize(); v3.crossVectors(v2, n.dir); const M4 = n.mesh[0].matrixWorld; n.uPM.value.copy(M4); M4.makeBasis(v3, n.dir, v2); q1.setFromRotationMatrix(M4); q2.setFromAxisAngle(Y, n.tilt[2]); q1.multiply(q2); v1.copy(n.pos).addScaledVector(n.dir, sh * .8); M4.compose(v1, q1, v2.set(1, 1, 1)); n.head.copy(v1).addScaledVector(n.dir, 11.1); }
  // 链子：Verlet。勒着的那段钉在身上，断头自由垂，碰到身子就贴着滑
  const PIT = 2.5, cp = new V3(), cn = new V3();
  function chains(n, dt, first) {
    const drop = n.state === 'broken' && n.age > .12; let li = 0; const [A0, A1, A2, B0, B1, B2] = n.buf.map(b => b.array); if (!first) { B0.set(A0); B1.set(A1); B2.set(A2); }
    for (const c of n.ch) { const { p, o } = c, F0r = radius0(n.s);
      const anchor = (i, out) => { if (c.k === 0) return out.copy(n.head); const j = i, th = n.theta + c.dir * (j + .9) * PIT / (F0r + 1.1), s = n.s + (c.dir > 0 ? .9 : -.7) * j * .55 + c.dir * 1.6; at(s, th, out, cn); return out.addScaledVector(cn, .35 + .25 * (j & 1)); };
      if (first) for (let i = 0; i < c.n; i++) { if (c.k && i <= c.wrap) anchor(i, cp); else if (c.k) { at(n.s + c.dir * 1.6 + (c.dir > 0 ? .9 : -.7) * c.wrap * .55, n.theta + c.dir * (c.wrap + .9) * PIT / (F0r + 1.1), cp, cn); cp.addScaledVector(cn, 1); cp.y -= (i - c.wrap) * PIT * .9; } else { cp.copy(n.head); cp.y -= i * PIT * .4; cp.addScaledVector(n.dir, i * .7); } p.set([cp.x, cp.y, cp.z], i * 3); o.set([cp.x, cp.y, cp.z], i * 3); }
      const h = Math.min(dt, .033) / 2, g = -14 * h * h, fixed = drop ? -1 : c.wrap, a0 = Math.max(0, fixed + 1);
      if (fixed >= 0) for (let i = 0; i <= fixed; i++) { anchor(i, cp); const k = i * 3; o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2]; p[k] = cp.x; p[k + 1] = cp.y; p[k + 2] = cp.z; }
      for (let it = 0; it < 2; it++) {
        for (let i = a0; i < c.n; i++) for (let k = i * 3; k < i * 3 + 3; k++) { const x = p[k]; p[k] += clamp((x - o[k]) * .992, -4, 4) + (k % 3 === 1 ? g : 0); o[k] = x; }
        for (let r = 0; r < 7; r++) for (let i = Math.max(1, fixed < 0 ? 1 : fixed); i < c.n; i++) { const a = (i - 1) * 3, b = i * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], l = Math.hypot(dx, dy, dz) + 1e-6, e = (l - PIT) / l, wa = i - 1 <= fixed ? 0 : .5, wb = i <= fixed ? 0 : 1 - wa; p[a] += dx * e * wa; p[a + 1] += dy * e * wa; p[a + 2] += dz * e * wa; p[b] -= dx * e * wb; p[b + 1] -= dy * e * wb; p[b + 2] -= dz * e * wb; }
        if (!drop || n.age < 4) for (let i = a0; i < c.n; i++) { const k = i * 3, F = frame(c.s[i]); let x = p[k] - F.p.x, y = p[k + 1] - F.p.y, z = p[k + 2] - F.p.z; const al = x * F.t.x + y * F.t.y + z * F.t.z; c.s[i] = clamp(c.s[i] + al * .5, 0, LEN); x -= al * F.t.x; y -= al * F.t.y; z -= al * F.t.z; const l = Math.hypot(x, y, z), m = F.r * 1.03 + 1.15; if (l < m) { const q = (m - l) / l; p[k] += x * q; p[k + 1] += y * q; p[k + 2] += z * q; const fr = .25; for (let u = 0; u < 3; u++) o[k + u] += (p[k + u] - o[k + u]) * fr; } }
      }
      const fade = drop ? clamp(1 - (n.age - 6) / 1.5, 0, 1) : 1;
      for (let i = 0; i < c.n - 1; i++, li++) { const a = i * 3, b = a + 3, q = li * 4; let dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2]; const l = Math.hypot(dx, dy, dz) + 1e-6; dx /= l; dy /= l; dz /= l; A0[q] = (p[a] + p[b]) / 2; A0[q + 1] = (p[a + 1] + p[b + 1]) / 2; A0[q + 2] = (p[a + 2] + p[b + 2]) / 2; A0[q + 3] = fade > 0 ? .1 + h1(li + n.i * 60) : 0;
        const F = frame(c.s[i]); let ux = A0[q] - F.p.x, uy = A0[q + 1] - F.p.y, uz = A0[q + 2] - F.p.z, d = ux * dx + uy * dy + uz * dz; ux -= d * dx; uy -= d * dy; uz -= d * dz; d = Math.hypot(ux, uy, uz) + 1e-6; ux /= d; uy /= d; uz /= d; const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux, t = (li & 1 ? .75 : -.8) + (h1(li * 7) - .5) * .3, cs = Math.cos(t), sn = Math.sin(t), S = fade;
        A1[q] = dx * S; A1[q + 1] = dy * S; A1[q + 2] = dz * S; A2[q] = (vx * cs + ux * sn) * S; A2[q + 1] = (vy * cs + uy * sn) * S; A2[q + 2] = (vz * cs + uz * sn) * S; }
    }
    if (first) { B0.set(A0); B1.set(A1); B2.set(A2); } for (const b of n.buf) b.needsUpdate = true;
  }
  const settle = n => { chains(n, 1 / 60, true); for (let i = 0; i < 150; i++) chains(n, 1 / 60); n.buf[3].array.set(n.buf[0].array); n.buf[4].array.set(n.buf[1].array); n.buf[5].array.set(n.buf[2].array); };
  function hitNail(i, dmg = .1) { const n = nails[i]; if (n.state === 'broken') return n; n.hp = Math.max(0, n.hp - dmg); n.hit = 1; if (n.hp <= .5) n.state = 'loose'; return n; } // 血量见底也只是松动：什么时候崩开由 dragon.js 的 breakNail 定，符文先爬满钉身，半秒后才炸
  function breakNail(i) { const n = nails[i]; if (n.state === 'broken') return; n.hp = 0; n.state = 'broken'; n.age = 0; }
  function nailStep(n, dt, t, first) {
    n.tm = t; n.hit *= Math.exp(-dt * 5); const k = n.uK.value, br = n.state === 'broken', lo = n.state === 'loose', cam = E.cam.position; if (br) { n.age += dt; n.uAge.value = n.age; } const w = un.uNl.value[n.i], g = un.uNg.value[n.i], a = n.age;
    k.x += ((lo ? 3.4 + Math.sin(t * 7 + n.i) * .9 : .55) + n.hit * 5 - k.x) * Math.min(1, dt * 9); k.y = clamp((.75 - n.hp) * 2.2, 0, 1.4) + n.hit * .8; k.z = lo ? .6 + n.hit : n.hit * .8; if (br) { k.x = 5 * Math.exp(-a * .9); k.y = 2.4 * Math.exp(-a * .7); k.z = 0; }
    if (!br || first) placeNail(n); else { n.uPM.value.copy(n.mesh[0].matrixWorld); const F = frame(n.s); at(n.s, n.theta, n.pos, n.dir); }
    const d = cam.distanceTo(n.pos), M0 = n.mesh[0].matrixWorld; n.mesh[1].matrixWorld.copy(M0); n.mesh[2].matrixWorld.copy(M0); const cr = br || n.hp < .74; n.mesh[0].visible = !cr && d < 320; n.mesh[1].visible = !cr && d >= 320; n.mesh[2].visible = cr && a < 8;
    const heal = br ? sst(1.6, 7, a) : 0; w.set(n.s, n.theta, 1 - heal, lo ? 1 : n.hit); g.set(br ? 1.6 * Math.exp(-Math.max(a - .5, 0) * .55) * sst(0, .15, a) : 0, br ? 62 * (1 - Math.exp(-a * .55)) : 0, br ? 2.2 * Math.exp(-a * .8) : 0, 0); 
    if (d < 1500 && !(br && a > 9)) chains(n, dt, first); n.lm[0].visible = d < 260 && !(br && a > 8); n.lm[1].visible = d >= 260 && d < 1500 && !(br && a > 8);
    const L = n.light, e = br ? Math.exp(-a * .9) * 26 * sst(0, .08, a) : 0; L.pos.copy(n.pos).addScaledVector(n.dir, br ? 9 : 5); if (br) { L.color.set(e, e * .52, e * .13); L.radius = 110; } else { const r = .35 * k.x; L.color.set(r, r * .10, r * .03); L.radius = 40; }
    return n;
  }
  function update(dt, t, first) {
    un.uStone.value.set(set.peel.p.x, set.peel.p.y, set.peel.p.z, set.peel.r); un.uStoneK.value = set.stone; const w = set.wave; un.uWaveP.value.copy(un.uWave.value); un.uWave.value.set(w.s, w.w, w.k); un.uModeP.value.copy(un.uMode.value); un.uMode.value.set(set.rage, set.calm, set.frost, phase); phase += dt * (.55 + set.rage * 1.4 - set.calm * .25); dense(dt);
    let nfx = 0; const push = (n, ty) => { fxB[nfx].set(n.age, ty, 1 + n.hit, n.i); fxP[nfx].copy(n.pos); fxD[nfx++].copy(n.dir); };
    for (const n of nails) { nailStep(n, dt, t, first); if (n.state === 'broken' ? n.age < 4.6 : n.state === 'loose') push(n, n.state === 'broken' ? 1 : 2); } const nb = nfx; for (const n of nails) if (n.state === 'ok') push(n, 3); burst.geometry.instanceCount = nb * NP; burst.visible = nb > 0; flare.geometry.instanceCount = nfx * 2; flare.visible = nfx > 0 && set.stone < .5; ember.visible = w.k > .04;
    for (let g = 0; g < NG; g++) { const s = rows[g * 8 + 4][0]; if (shed[g] > 0) shed[g] += dt; else if (w.k * Math.exp(-(((s - w.s) / (w.w * .5)) ** 2)) > .45) shed[g] = dt; nk[g] = -1; for (const n of nails) if (Math.abs(n.s - s) < 78 && !(n.state === 'broken' && n.age > 12)) { nk[g] = n.i; break; } }
    const F = frame(clamp(w.s, 0, LEN)); v1.copy(E.cam.position).sub(F.p); v1.addScaledVector(F.t, -v1.dot(F.t)).normalize(); waveLight.pos.copy(F.p).addScaledVector(v1, F.r + 42); const k = w.k * 3; waveLight.color.set(k, k * .24, k * .04); waveLight.radius = 90 + w.w;
  }
  update(1 / 60, 0, true); await bake.paint();
  return { N, seg: SEG, setSpine(p, u) { cur.set(p); cup.set(u); }, cut() { fresh = 2; dense(1 / 60); nails.forEach(n => { if (n.state !== 'broken') { placeNail(n); settle(n); } }); }, update, set, radius: s => frame(s).r, at, nearest, frame, nails, lights, hitNail, breakNail, resetNails() { nails.forEach(n => { n.hp = 1; n.state = 'ok'; n.age = 0; n.uAge.value = 0; placeNail(n); settle(n); }); shed.fill(0); }, parts, un };
}
