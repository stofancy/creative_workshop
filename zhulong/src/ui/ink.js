// 叠在画面上的一层 WebGL：毛笔大字、准星、剑意、钉子、金光、四周的墨与火。只画有东西的地方。
const VS = `#version 300 es
uniform vec2 uRes; uniform vec4 uQ; out vec2 p; void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1); p=uQ.xy+c*uQ.zw; gl_Position=vec4(p/uRes*2.-1.,0.,1.)*vec4(1,-1,1,1); }`;
const PRE = `#version 300 es
precision highp float; precision highp int; in vec2 p; out vec4 o; uniform vec2 uRes; uniform float uT, uA, uPx;
float h1(vec2 q){ uvec2 v=uvec2(ivec2(floor(q))+32768); v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; return float((v.x^(v.x>>16u))&0xffffffu)/16777215.; }
vec2 h2(vec2 q){ return vec2(h1(q),h1(q+vec2(137.,71.))); }
float vn(vec2 q){ vec2 i=floor(q),f=q-i; f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 q){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(q); q=mat2(1.6,1.2,-1.2,1.6)*q+7.3; a*=.5; } return s/.97; }
float fb3(vec2 q){ float a=.5,s=0.; for(int i=0;i<3;i++){ s+=a*vn(q); q=mat2(1.6,1.2,-1.2,1.6)*q+7.3; a*=.5; } return s/.875; }
float sm(float a,float b,float x){ return smoothstep(a,b,x); }
#define sat(x) clamp(x,0.,1.)
const vec3 GOLD=vec3(1.,.735,.33), JADE=vec3(.66,.88,1.), RED=vec3(.86,.17,.09), PAPER=vec3(.965,.945,.89); const float TAU=6.2831853;
// 三座小山的轮廓高度，宽约 44。准星被山挡住、眼睛被山挡住都用它
float mtn(float x){ float m=max(max(18.*pow(max(1.-abs(x+1.5)/11.,0.),1.4),11.5*pow(max(1.-abs(x-10.)/10.,0.),1.35)),8.5*pow(max(1.-abs(x+13.)/9.,0.),1.35)); return m+((vn(vec2(x*.6+30.,3.))-.5)*2.+(vn(vec2(x*1.7+30.,9.))-.5)*.9)*sm(.5,5.,m); }
vec4 over(vec4 s,vec3 c,float a){ return s*(1.-a)+vec4(c,1.)*a; }
`;
const F = {
  // 毛笔字：uR 字的像素框；uIn 落笔 0→1；uOut 化开 0→1；uTone 0 白字 1 墨字 2 朱字；uEye 眼的位置(uv)和半高；uOpen 眼张开；uSweep 金光走到哪
  word: `uniform sampler2D tex; uniform vec4 uR, uQ; uniform vec3 uEye, uTint; uniform float uIn,uOut,uTone,uOpen,uSweep,uGold,uWash,uRay,uLit; 
vec3 T0(vec2 u){ return any(greaterThan(abs(u-.5),vec2(.499)))?vec3(0.,1.,0.):textureGrad(tex,vec2(u.x,u.y*.5),dFdx(p)/uR.zw*vec2(1,.5),dFdy(p)/uR.zw*vec2(1,.5)).rgb; }
vec3 T1(vec2 u){ return any(greaterThan(abs(u-.5),vec2(.499)))?vec3(0.):textureGrad(tex,vec2(u.x,u.y*.5+.5),dFdx(p)/uR.zw*vec2(1,.5),dFdy(p)/uR.zw*vec2(1,.5)).rgb; }
void main(){ vec2 uv=(p-uR.xy)/uR.zw, as=vec2(uR.z/uR.w,1.), q=uv*as; vec2 ey=uEye.xy*as; float hh=max(uEye.z,.02);
  float n0=fb(q*6.+3.), n1=vn(q*70.), n2=fb3(q*22.);
  // 化开：从眼往外烧过去
  float od=uRay>0.?length((q-ey)*vec2(1.,.8))*.62:uv.y*.55+.1; float fr=uOut*1.75-od-(n0-.5)*.75-(n2-.5)*.22; float gone=uOut>0.?sm(.0,.16,fr):0., ember=uOut>0.?sm(-.055,.0,fr)*sm(.10,.01,fr):0.;
  vec2 w=vec2(fb3(q*9.+uT*.05)-.5,fb3(q*9.+40.-uT*.07)-.5); vec2 u=uv+w*.05*gone*vec2(1.,1.3)+vec2(0.,.045*gone);
  float tm=T0(uv).g, front=uIn*1.55-tm-(n2-.5)*.10; float r=sm(0.,.12,front), wet=sm(0.,.06,front)*sm(.62,.12,front);
  u+=w*.028*wet; vec3 a=T0(u), b=T1(u); float ed=(.5-a.b)*.2; // ed>0 在字外
  float cov=a.r*r; float fib=pow(n1*.45+n2*.75,1.5); float halo=exp(-max(ed,0.)*(26.+60.*fib)*mix(.55,2.2,1.-wet))*sm(.095,.05,ed)*r*wet*.85; /* 边距只存到 .1，光晕在那之前收完，不然浅底上露出方框 */
  cov*=1.-gone; halo*=1.-gone; float smoke=gone*sm(.7,.05,fr)*exp(-max(ed,0.)*22.)*sm(.35,.75,fb(q*5.+vec2(0.,uT*.12)+w*2.))*.55;
  // 金：笔毛里嵌着的金箔，越近眼越多
  float de=length((q-ey)*vec2(1.,.72)); float near=exp(-de*2.6)*uOpen*uRay; float leaf=sm(.60,.76,fb3(q*vec2(17.,21.)+b.g*1.7)*.62+n1*.16+b.g*.26+near*.12)*uGold; float gl=sat(leaf+near*1.05*(.5+.6*b.g));
  vec2 e=vec2(2.5)/uR.zw; vec2 g=vec2(T0(u+vec2(e.x,0.)).b-T0(u-vec2(e.x,0.)).b,T0(u+vec2(0.,e.y)).b-T0(u-vec2(0.,e.y)).b); vec2 toE=normalize(ey-q+1e-4); float gm=length(g); vec2 gn=gm>1e-4?-g/gm:vec2(0.);
  float rim=max(dot(gn,toE),0.)*sm(.012,.0,abs(ed+.004))*uRay*uOpen*exp(-de*1.7)*1.6;
  float sw=(uv.x*as.x+uv.y*.42)/(as.x+.42); float sp=exp(-pow((sw-uSweep)*11.,2.)), tw=.55+.45*sin(b.g*40.+q.x*30.);
  vec3 body=uTone<.5?mix(vec3(.50,.57,.70),PAPER,sat(uLit+sm(.30,.92,b.r+.12*(b.g-.5)))):uTone<1.5?mix(vec3(.17,.15,.17),vec3(.035,.032,.045),sat(b.r*1.3)):mix(vec3(.60,.10,.05),vec3(.93,.25,.13),sat(b.r*1.2-.1));
  body*=uTint; float gk=sat(b.g*.95-.12+.16*sin(q.x*46.-q.y*31.+b.g*14.)+near*.45+rim*.5); vec3 gc=gk<.5?mix(vec3(.36,.19,.05),vec3(.80,.52,.18),gk*2.):mix(vec3(.80,.52,.18),vec3(1.,.90,.62),gk*2.-1.); vec3 c=mix(body,gc,gl*(uTone>.5&&uTone<1.5?.8:.92)); c+=GOLD*rim+vec3(1.,.86,.55)*sp*(gl*1.1+.35)*tw;
  float al=sat(cov*(1.+uLit*.6))*(uTone<.5?mix(.74+uLit*.2,1.,sat(b.r*1.3)):mix(.80,1.,sat(b.r*1.3)));
  // 底下一层极淡的墨，把字从亮处托出来
  vec2 qq=(p-uQ.xy)/uQ.zw, zz=(uv-.5)*vec2(1.9,2.1); float ws=exp(-dot(zz,zz)*1.05)*sm(.12,.75,fb(q*2.3+5.)*.8+.35*exp(-dot(zz,zz)))*.62*sm(0.,.6,uIn)+exp(-max(ed,0.)*16.)*.34*r; ws*=uWash*(1.-uOut)*sm(0.,.3,qq.x)*sm(1.,.7,qq.x)*sm(0.,.25,qq.y)*sm(1.,.75,qq.y);
  vec3 wc=uTone>.5&&uTone<1.5?vec3(1.,.95,.88):vec3(.012,.018,.035);
  vec4 s=vec4(wc,1.)*ws; vec3 hc=uTone<.5?vec3(.55,.62,.74):body*1.3; s=s*(1.-halo*.42)+vec4(hc,1.)*halo*.42; s=s*(1.-smoke*.5)+vec4(mix(hc,GOLD,.25),1.)*smoke*.5; s=s*(1.-al)+vec4(c,1.)*al;
  vec3 L=GOLD*uTint*uLit*exp(-max(ed,0.)*34.)*.34*r+vec3(1.,.40,.08)*ember*(cov*.8+a.r*.7)*(.5+1.1*n2)*1.35;
  if(uRay>0.&&uOpen>.001){ // 竖眼：一道缝，光从笔画缝里漏出去
    vec2 d=q-ey; float y=d.y/hh, oh=uOpen; float ww=.0050*oh+.0075*max(oh-1.,0.); float al2=max(1.-y*y,0.); float wd=ww*al2*(.4+.6*al2); float sl=sm(wd+.0016,wd*.35,abs(d.x))*step(abs(y),1.); vec2 cl=vec2(0.,clamp(d.y,-hh*.8,hh*.8)); float ds=length(d-cl);
    float occ=0.; vec2 tg=ey+cl*.75; float j=h1(gl_FragCoord.xy+fract(uT)*61.); for(int i=0;i<26;i++){ float k=(float(i)+j)/26.; vec2 s2=mix(q,tg,k*.985)/as; occ+=any(greaterThan(abs(s2-.5),vec2(.499)))?0.:textureLod(tex,vec2(s2.x,s2.y*.5),1.).r*sm(0.,.1,uIn*1.55-.3); }
    float vis=exp(-occ*.30*(1.-sat(uOut*1.6))); vec2 an=d/max(length(d),1e-4); float st=.5+1.0*pow(fb3(an*4.2+uT*.05+3.),2.)+.9*pow(vn(an*15.+uT*.11+9.),3.); st=mix(st*1.12,mix(1.,st,sm(.03,.17,ds)),sat(uOut*6.)); float I=min(oh,1.)+max(oh-1.,0.)*.45;
    float fall=exp(-ds*2.3)*.40+exp(-ds*10.)*.46; vec3 lc=mix(vec3(1.,.50,.16),vec3(1.,.77,.38),exp(-ds*7.)); L+=lc*fall*vis*st*I*mix(1.,.55,cov); L+=vec3(1.,.72,.34)*exp(-abs(d.x)*(95.-38.*min(oh,1.2)))*exp(-y*y*1.5)*min(I,.9)*.85; L+=vec3(1.,.97,.86)*sl*1.4*min(I*1.5,1.6);
    L*=sm(0.,.10,min(min(qq.x,1.-qq.x),min(qq.y,1.-qq.y))); }
  float ds0=length(q-ey); L+=(h1(gl_FragCoord.xy)-.5)/255.; L=max(L,0.); L=1.-exp(-L*1.25); o=vec4(s.rgb+L*(1.-s.rgb*.5),s.a+(1.-s.a)*L.r*(uRay>0.?.5-.3*exp(-ds0*9.):.3))*uA; }`,
  // 四周：墨侵入、冰裂、寒气、火烧
  edge: `uniform float uHurt,uLow,uBurn,uBeat,uLid; uniform vec2 uDir;
vec2 vor(vec2 x){ vec2 n=floor(x),f=x-n,mg,mr; float md=9.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),r=g+h2(n+g)*.86+.07-f; float d=dot(r,r); if(d<md){ md=d; mr=r; mg=g; } } md=9.; for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(i,j),r=g+h2(n+g)*.86+.07-f; if(dot(mr-r,mr-r)>1e-5) md=min(md,dot(.5*(mr+r),normalize(r-mr))); } return vec2(md,h1(n+mg)); }
void main(){ vec2 as=vec2(uRes.x/uRes.y,1.), uv=p/uRes, q=uv*as; vec2 m=min(uv,1.-uv)*as; float e=-log(exp(-m.x*9.)+exp(-m.y*9.))/9.; e=max(e+.02,0.); vec2 c=(uv-.5)*2.;
  if(e>.40){ o=vec4(0.); return; } vec4 s=vec4(0.); vec3 L=vec3(0.);
  if(uLid>.002){ // 天黑：两片墨的眼睑从上下合过来，又退开
    float cu=c.x*c.x, l=(.085+.15*cu)*uLid, n=fb(q*3.2+3.), n2=fb3(q*vec2(9.,34.)); float x=min(uv.y,1.-uv.y)-l+(n-.5)*.085*uLid; float a=sm(.012,-.02,x+(n2-.5)*.035)*.94+sm(.11,-.01,x)*.34; s=over(s,vec3(.012,.014,.026),sat(a)*sat(uLid*2.5)); L+=vec3(.30,.42,.62)*sm(.007,.0,abs(x+(n2-.5)*.035))*.32*sm(.35,.7,n2)*sat(uLid*2.); }
  if(uLow>.002){ // 将尽：四周发冷，像哈在镜面上的寒气，随心跳收紧
    float f=fb3(q*2.6+uT*.03), k=uLow*(.66+.34*uBeat); float v=sm(.40,.0,e+(f-.5)*.14-.05*uBeat)*k; s=over(s,mix(vec3(.010,.030,.062),vec3(.045,.008,.012),sm(.45,.9,uLow)*.8),v*.90);
    vec2 w=vec2(fb3(q*7.),fb3(q*7.+19.))-.5; float hz=fb(q*8.+w*3.); float rim=sm(.13+.03*uBeat,.0,e+(hz-.5)*.15); float sp=pow(fb3(q*64.+w*6.),3.)*1.6; L+=vec3(.36,.60,.84)*rim*rim*(.20+.55*sm(.35,.8,hz)*(.35+sp))*k*(1.-.6*sm(.45,.9,uLow)); L+=vec3(.80,.075,.035)*rim*rim*(.15+.85*sm(.45,.80,hz))*sm(.45,.9,uLow)*(.18+.82*uBeat)*k*.40; }
  if(uHurt>.002){ // 受伤：墨从边上洇进来，墨里几道细裂
    vec2 w=vec2(fb(q*2.7+2.),fb(q*2.7+31.))-.5; float n=fb(q*6.+w*3.); float dep=(.008+.098*uHurt)*sm(0.,.2,uHurt); float x=e+w.x*.17+(n-.5)*.10-dep; float fib=fb3(q*31.+w*9.);
    float ink=sm(.002,-.040,x+(fib-.5)*.034), fe=sm(.055,-.01,x)*(.25+.75*sm(.40,.66,fib)); float a=max(ink*.93,fe*.36)*sat(uHurt*2.4); float lip=sm(.020,.0,abs(x+.004))*(.4+.6*fib);
    vec3 ic=mix(vec3(.016,.013,.020),vec3(.20,.016,.012),sat(lip*.7+fe*.22)); s=s*(1.-a)+vec4(ic,1.)*a;
    vec2 v=vor(q*5.2+w*1.5); float px=5.2/uRes.y; float wd=px*(.5+.6*uHurt*sm(.12,.0,e)); float mk=sm(.50,.60,fb3(q*3.1+13.))*sm(.05+.17*uHurt,.01+.05*uHurt,e+(v.y-.5)*.09); float cr=sm(wd+px*.8,wd-px*.3,v.x)*mk; L+=(mix(vec3(.62,.10,.04),GOLD,.40)*cr*.42+vec3(.55,.07,.03)*exp(-v.x*34.)*mk*.07)*sat(uHurt*1.5-.1); }
  if(uBurn>.002){ // 灼烧：像纸边烧进来，朝光那侧更深
    float big=sm(.45,.95,uBurn), kk=mix(42.,9.,big), eb=max(-log(exp(-m.x*kk)+exp(-m.y*kk))/kk+.02*big,0.); float dr=dot(normalize(c+1e-4),uDir)*(.25+.75*big); float dep=(.013*sm(0.,.4,uBurn)+.048*sm(.6,1.,uBurn))*(1.+.62*dr); float n=fb(q*4.6+vec2(0.,uT*.06)), n2=fb3(q*27.+vec2(uT*.05,uT*.16)); float x=eb-dep+(n-.5)*mix(.040,.085,big)+(n2-.5)*mix(.012,.026,big); float ch=sm(.0,-.013,x), sc=sm(mix(.014,.05,big),.0,x); float fl=.75+.5*vn(vec2(uT*7.,n*6.));
    float a=max(ch*.97,sc*.42)*sat(uBurn*3.); vec3 cc=mix(vec3(.13,.045,.014),vec3(.012,.008,.007),ch); s=s*(1.-a)+vec4(cc,1.)*a; float K=sat(uBurn*3.)*(.7+.3*sat(1.+dr))*mix(.72,1.,big);
    float brk=sm(.34,.62,fb3(q*13.+vec2(uT*.22,-uT*.13))); float rm=sm(.0052,.0,abs(x+.004)); L+=(mix(vec3(1.,.30,.05),vec3(1.,.80,.42),brk)*rm*(.25*big+1.3*brk)+vec3(1.,.34,.07)*exp(-abs(x+.004)*mix(130.,75.,big))*.34*(.3*big+brk))*fl*K; L+=vec3(.95,.15,.02)*sm(.60,.78,fb3(q*36.-uT*.1))*sm(-.05,-.004,x)*ch*brk*.55*K;
    L+=vec3(1.,.60,.26)*exp(-max(eb-dep,0.)*mix(22.,9.,big))*(1.-ch)*.13*(1.+.9*dr)*K;
    for(int k=0;k<2;k++){ float ks=k==0?19.:31.; vec2 g=q*ks+vec2(sin(uT*.8+q.y*7.)*.7,uT*(1.7+float(k))*1.5); vec2 i=floor(g), h=h2(i+float(k)*17.); vec2 z=g-i-.25-h*.5; float d=length(z*vec2(1.,.55)); L+=vec3(1.,.52,.16)*(sm(.05,.0,d)*1.5+exp(-d*16.)*.25)*step(.93,h.x)*sm(.34,.10,e)*K*(.5+.5*sin(uT*9.+h.y*40.)); } }
  L+=(h1(gl_FragCoord.xy)-.5)/255.; L=1.-exp(-max(L,0.)*1.3); o=vec4(s.rgb+L,s.a+(1.-s.a)*max(L.r,L.b)*.72)*uA; }`,
  // 准星。uS：瞄住、出剑、护身、半径；uB：隔着山、打中、这一下的跳、收紧；uRoll：翻身回到几成、刚好能翻的一闪
  cross: `uniform vec4 uS,uB; uniform vec2 uC,uRoll; uniform float uSpin;
void main(){ vec2 d=(p-uC)/uPx; float r=length(d), an=atan(d.y,d.x), w=.8/uPx; float K=uS.x, B=uB.x, H=uB.y, J=uB.z, R=uS.w; vec4 s=vec4(0.); vec3 L=vec3(0.);
  vec3 col=mix(mix(vec3(.92,.955,1.),vec3(1.,.83,.47),K),vec3(.56,.64,.75),B); float vis=mix(mix(.50,1.,K),.66,B);
  // 细环，四处断开；隔着山时只剩几截
  float seg=abs(mod(an+TAU/8.,TAU/4.)-TAU/8.); float gap=sm(.20,.27,seg)*mix(1.,sm(.40,.50,vn(vec2(abs(an)*4.6,2.))),B*.8); float th=mix(.46,.92,K)*(1.+.35*sin(an+2.2))+.5*H*J; s=over(s,vec3(.01,.015,.03),max(max(sm(4.4,.3,abs(r-R))*gap,sm(5.2,.5,r))*(.40+.16*K),exp(-r*r/(R*R*2.2))*.08)); s=over(s,col,sm(th+w,th-w*.4,abs(r-R))*gap*vis);
  // 四根针：瞄住就向里刺，打中一下往外弹一下
  float nd=0.; for(int i=0;i<4;i++){ float t=float(i)*TAU/4.; vec2 c=vec2(cos(t),sin(t)); vec2 q=vec2(dot(d,c)-R+mix(0.,1.8,K)-3.6*H*J,dot(d,vec2(-c.y,c.x))); nd=max(nd,sm(.30,-.15,abs(q.x)/mix(2.1,5.2,K)+abs(q.y)/mix(2.1,1.45,K)-1.)); }
  s=over(s,mix(col,vec3(1.,.97,.88),K*.55),nd*mix(.72,1.,K)*(1.-B)); s=over(s,mix(col,vec3(1.,.98,.92),.6),sm(1.1+w,1.1-w,r)*mix(.8,1.,K)*(1.-B)); L+=col*exp(-abs(r-R)*.34)*.13*K*(1.-B);
  // 打中：斜着四笔溅出去
  if(H*J>.01){ for(int i=0;i<4;i++){ float t=(float(i)+.5)*TAU/4.; vec2 c=vec2(cos(t),sin(t)); vec2 q=vec2(dot(d,c)-R-6.5-7.*(1.-J),dot(d,vec2(-c.y,c.x))); float k=(q.x+6.)/12.; float hw=1.9*sm(0.,.25,k)*(1.-k*.9); float a=sm(w,-w,abs(q.y)-hw)*step(0.,k)*step(k,1.)*H*sm(0.,.35,J); s=over(s,vec3(.02,.015,.02),sm(2.6,.0,abs(q.y)-hw)*sm(-.15,.1,k)*sm(1.15,.9,k)*.62*H*J); s=over(s,vec3(1.,.96,.86),a); L+=GOLD*exp(-max(abs(q.y)-hw,0.)*.5)*sm(-.3,.2,k)*sm(1.3,.7,k)*.3*H*J; } }
  // 出剑：三道剑气绕着环流
  if(uS.y>.004){ float A=uS.y*(1.-.75*B); for(int i=0;i<3;i++){ float t=mod(an-uSpin-float(i)*TAU/3.,TAU)/TAU; float tr=pow(t,3.)*sm(1.,.80,t); float rr=R+7.+(1.-t)*9.*A; float wd=.25+.8*tr; float x=abs(r-rr); L+=JADE*(sm(wd+w,0.,x)*tr*.62+exp(-x*.5)*tr*.12)*A; } }
  // 护身：八把小剑结轮
  if(uS.z>.004){ float G=uS.z, RR=R+27.-7.*G; float t=an+uSpin*.35; float k=floor(t/(TAU/8.)+.5)*(TAU/8.); float q=(t-k)*RR, y=r-RR; vec2 z=vec2(q*.96+y*.28,y*.96-q*.28); float L1=9.*G; float bl=sm(1.25,.35,abs(z.x)+max(abs(z.y)-L1*.72,0.)*.42)*step(abs(z.y),L1+2.); float gd=sm(.9,.2,abs(z.y+L1*.52))*sm(3.2,2.6,abs(z.x)); float sw=max(bl,gd); s=over(s,vec3(.01,.015,.03),sw*.35*G); L+=JADE*sw*G*.9; }
  // 翻身：环底一小撇，冷却时从左往右补满，补满亮一下再淡下去
  { float t=atan(d.x,d.y)/1.15+.5, rr=26.+max(R-17.,0.)*.8; if(t>0.&&t<1.){ float x=abs(r-rr-.9*sin(t*3.14)), hw=(1.75-1.25*t)*sm(0.,.14,t); float rd=sm(.985,1.,uRoll.x); s=over(s,vec3(.01,.015,.03),sm(hw+2.6,hw,x)*sm(0.,.1,t)*sm(1.,.9,t)*.30); s=over(s,vec3(.62,.69,.78),sm(hw*.4+w,hw*.4-w,x)*.32*(1.-rd)); float on=sm(uRoll.x+.02,uRoll.x-.02,t); s=over(s,mix(PAPER,vec3(1.,.90,.62),uRoll.y),sm(hw+w,hw-w,x)*on*mix(.95,mix(.52,1.,uRoll.y),rd)); L+=vec3(1.,.86,.55)*exp(-x*.32)*sin(t*3.14)*uRoll.y*.75; } }
  // 隔着山：一道墨山压在环前面
  if(B>.004){ float m=mtn(d.x*.76)*1.34*B, y=d.y-(13.-m), hz=sm(29.,19.,abs(d.x)); float in1=sm(-w,w,y)*sm(21.,10.,d.y)*hz; s=over(s,vec3(.01,.015,.03),exp(-max(-y,0.)*.35)*sm(24.,8.,d.y)*hz*.34*B); s=over(s,mix(vec3(.045,.06,.09),vec3(.10,.125,.17),sat(y*.07)),in1*.93*B); s=over(s,vec3(.80,.86,.94),sm(1.5,.2,abs(y-.4))*sm(.6,2.5,m)*hz*B); s=over(s,vec3(.62,.70,.80),sm(.62,.80,vn(vec2(d.x*.9+y*.25,y*.16+4.)))*in1*sm(1.,4.,y)*.28); }
  o=vec4(s.rgb+L,s.a+max(L.r,L.b)*.10)*uA; }`,
  // 钉子还剩多少：十二格连成一圈血弧，从正上方起，掉到哪儿哪儿烧着；空掉的格留浅痕。uF* 每格崩掉的进度；uCold 亮天封住打不动；uHit 正挨打；uBrk 断开那一下 0→1
  ring: `uniform vec2 uC; uniform vec4 uF0,uF1,uF2; uniform float uHp,uHit,uBrk,uSeed,uCold;
void main(){ vec2 d=(p-uC)/uPx; float w=.8/uPx, r0=length(d); vec4 s=vec4(0.); vec3 L=vec3(0.); const float R=38., H=4.3;
  if(uBrk<.999||uBrk<=0.){ float al=1.-uBrk; vec2 e=d+(h2(vec2(floor(uT*38.),3.))-.5)*2.6*uHit; float r=length(e), an=atan(e.x,-e.y); an+=an<0.?TAU:0.; float g=an/TAU*12., fi=fract(g), sep=sm(.028,.062,min(fi,1.-fi)), k=uHp*12., on=sm(.04,-.04,g-k), D=abs(r-R)-H;
    s=over(s,vec3(.010,.010,.018),sm(6.,.0,D)*.66*al); float band=sm(w,-w,D);
    s=over(s,vec3(.50,.46,.43),sm(1.1,.2,abs(r-R))*sep*(1.-on)*.60*al);
    vec3 c=mix(vec3(.72,.40,.13),vec3(1.,.90,.60),sat((R-r+H)/(2.*H)+.15*sin(an*3.+1.))); c=mix(c,vec3(1.,.97,.88),uHit*.45); float hz=step(.5,fract((e.x+e.y)*.13)); c=mix(c,mix(vec3(.30,.075,.05),vec3(.44,.13,.08),hz),uCold); s=over(s,c,band*on*sep*al);
    float da=(k-g)*R*TAU/12.; L+=vec3(1.,.60,.24)*exp(-abs(da)*.20)*exp(-max(D,0.)*.30)*(.30+1.5*uHit)*(1.-uCold)*al*step(.002,uHp)*step(uHp,.998); L+=GOLD*exp(-max(D,0.)*.32)*on*(.10+.30*uHit)*(1.-uCold)*al;
    // 崩下来的那一格
    for(int i=0;i<12;i++){ int j=i>>2; vec4 F=j==0?uF0:j==1?uF1:uF2; float f=max(F[i&3],uBrk*1.05); if(f<=0.||f>=1.) continue; float a=(float(i)+.5)/12.*TAU-TAU/4.; vec2 u=vec2(cos(a),sin(a)), hh=h2(vec2(float(i)*3.7+uSeed,uSeed*5.+2.))-.5; float z=1.-(1.-f)*(1.-f); vec2 q=e-u*(R+z*(26.+hh.x*22.)*(1.+uBrk))-vec2(hh.y*24.*f,50.*f*f*(1.-uBrk)); float ro=hh.x*11.*f; q=mat2(cos(ro),-sin(ro),sin(ro),cos(ro))*q; float b=max(abs(dot(q,u))-H*.9,abs(dot(q,vec2(-u.y,u.x)))-8.2*(1.-.4*f)); s=over(s,vec3(1.,.80,.46),sm(w,-w,b)*sm(1.,.5,f)); L+=vec3(1.,.55,.20)*exp(-max(b,0.)*.34)*(1.-f)*.8; } }
  // 断：墨环炸开，中间裂出一道金
  if(uBrk>0.&&uBrk<1.){ float k=1.-pow(1.-uBrk,3.), fd=1.-uBrk, an=atan(d.y,d.x), R1=R+k*74.; vec2 cs=vec2(cos(an),sin(an)); float br=fb3(cs*2.6+uSeed*3.), x=r0-R1+(br-.5)*16.*k; float st=vn(vec2(an*7.+uSeed*9.+x*.06,x*.75+uSeed*20.)); float th=mix(20.,9.,k)*sm(.26,.62,br+.12); float a=sm(1.2,-1.2,abs(x)-th*.5)*sm(.34,.66,st+fd*.24)*sm(.0,.35,fd); s=over(s,vec3(.02,.016,.022),a*.90); L+=vec3(1.,.72,.34)*exp(-abs(x+th*.55)*.55)*fd*fd*(.25+1.3*st)*.8; for(int i=0;i<9;i++){ vec2 h=h2(vec2(float(i)*2.3,uSeed*40.)); float g=(float(i)+h.x*.8)*TAU/9.; vec2 z=d-vec2(cos(g),sin(g))*(R1+(6.+26.*h.y)*k); float q=length(z*vec2(1.))-mix(3.4,.8,h.x)*fd; s=over(s,vec3(.02,.016,.022),sm(.8,-.8,q)*.9); } float ray=pow(vn(vec2(cos(an),sin(an))*13.+uSeed*3.),4.)*2.6; L+=vec3(1.,.80,.46)*ray*exp(-abs(r0-R1*.62)*.055)*fd*fd; float sy=d.y/(20.+66.*k); L+=(vec3(1.,.95,.80)*sm(1.1,.1,abs(d.x)/max(2.6*fd*(1.-sy*sy),.02))+GOLD*exp(-abs(d.x)*.22)*.5)*step(abs(sy),1.)*(1.-sy*sy)*fd*1.5; }
  L=1.-exp(-L*1.2); o=vec4(s.rgb+L,s.a+(1.-s.a)*L.r*.25)*uA; }`,
  // 来袭：准星外圈一撇浓墨，朱砂在芯里，笔锋指着敌人。uAng 朝上为 0，顺时针；uDot 是能弹回去的弹
  arc: `uniform vec2 uC; uniform float uAng,uK,uRad,uDot,uSeed,uIce;
void main(){ vec2 d=(p-uC)/uPx; float r=length(d), w=.8/uPx; float da=mod(atan(d.x,-d.y)-uAng+TAU*1.5,TAU)-TAU*.5; float HW=mix(.25,.44,uK), t=da/HW; vec4 s=vec4(0.); vec3 L=vec3(0.);
  // 一笔弯弧：起笔重、收笔枯，笔毛顺着弧走
  float al=da*uRad, x=r-uRad-1.6*sin(t*2.6+uSeed*6.); float h0=vn(vec2(al*.045+uSeed*19.,x*1.15+uSeed*31.)), h1n=vn(vec2(al*.16+uSeed*7.,x*.22)); float sh=t<-.55?pow(sat((t+1.)/.45),.55):pow(sat((1.-t)/1.55),.75); float th=mix(5.6,12.5,uK)*sh, D=abs(x)-th*.5+(h1n-.5)*2.2; float dry=sm(-.10,.34,h0-.62*sat(t*.75+.15)+.16*uK);
  float in0=step(abs(t),1.), a=sm(.9,-.9,D)*in0*dry; float P=mix(.80,1.,sm(.0,.5,uK)), fl=.88+.12*sin(uT*mix(5.,24.,sm(.7,1.,uK))); vec3 rc=mix(mix(vec3(.74,.10,.06),vec3(.98,.18,.08),uK),mix(vec3(.12,.40,.72),vec3(.30,.70,1.),uK),uIce)*fl; /* 冰蓝是寒息，朱红是扑过来 */
  s=over(s,vec3(.016,.010,.014),exp(-max(D,0.)*.20)*sm(1.12,.72,abs(t))*.52*P); s=over(s,vec3(.055,.012,.014),a*.94*P); s=over(s,rc*(.82+.36*h0),sm(-.2,-1.9,D+(h0-.5)*1.6)*in0*dry*sm(.98,.70,abs(t+.05))*P); s=over(s,vec3(1.,.90,.80),sm(.95,.25,abs(x-th*.5-.5+(h1n-.5)*1.2))*in0*sm(1.,.55,abs(t))*sm(.2,.5,h0+.35)*mix(.70,.90,uK)*P);
  // 笔锋：弧外一点，指着敌人
  { vec2 u=vec2(sin(uAng),-cos(uAng)); vec2 q=vec2(dot(d,u)-uRad-mix(7.5,11.,uK),dot(d,vec2(-u.y,u.x))); float H=mix(7.5,13.,uK), g=q.x/H; float hw=mix(3.8,6.2,uK)*pow(sat(1.-g),1.25)*sm(-.02,.10,g); float E=max(abs(q.y)-hw,max(-q.x,q.x-H)); s=over(s,vec3(.016,.010,.014),exp(-max(E,0.)*.34)*.60*P); s=over(s,mix(rc,mix(vec3(1.,.62,.42),vec3(.80,.95,1.),uIce),.35*uK*sat(1.-g)),sm(w,-w,E)*P); s=over(s,vec3(1.,.90,.80),sm(1.,.2,abs(E+.2))*mix(.45,.8,uK)*P); L+=mix(vec3(.95,.16,.05),vec3(.10,.42,.95),uIce)*exp(-max(min(D+step(1.,abs(t))*9.,E),0.)*.17)*.30*uK*uK*fl;
    if(uDot>.5){ float z=length(d-u*(uRad+mix(7.5,11.,uK)+H+8.)); s=over(s,vec3(.016,.010,.014),sm(7.8,3.8,z)*.75*P); s=over(s,rc*1.05,sm(4.2+w,4.2-w,z)*P); s=over(s,vec3(1.,.84,.70),sm(1.7,.5,z)*P); } }
  o=vec4(s.rgb+L,s.a+L.r*.12)*uA; }`,
  // 看不见的目标：绕着准星的笔锋，指往哪边转；在身后就几道叠着往外赶
  guide: `uniform vec2 uC,uDir; uniform vec3 uCol; uniform float uN,uK;
void main(){ vec2 d=(p-uC)/uPx, q=vec2(dot(d,uDir),dot(d,vec2(-uDir.y,uDir.x))); vec4 s=vec4(0.); vec3 L=vec3(0.); float w=.8/uPx;
  for(int i=0;i<3;i++){ float fi=float(i); if(fi>uN-.5) break; float pk=.42+.58*exp(-fract(uT*1.2-fi*.17)*2.6); vec2 e=vec2(q.x-fi*18.+(uN-1.)*9.,q.y); float y=abs(e.y)/26., n=vn(e*vec2(.42,.12)+fi*7.3), th=mix(6.2,1.1,y*y)*(1.+.22*uK), x=e.x+abs(e.y)*.60, D=max(abs(x)-th+(n-.5)*2.,abs(e.y)-26.);
    s=over(s,vec3(.014,.012,.020),exp(-max(D,0.)*.20)*.62*pk); s=over(s,uCol*(.80+.34*n),sm(w,-w,D)*pk); s=over(s,vec3(1.,.97,.90),sm(1.7,.2,abs(x-th*.35))*sm(w,-w,D)*.55*pk); L+=uCol*exp(-max(D,0.)*.16)*(.10+.22*uK)*pk; }
  o=vec4(s.rgb+L,s.a+L.r*.1)*uA; }`,
  // 做对了的一下。uKind 0 闪开：青白的一弯；1 弹回：金的两撇对着崩开
  pulse: `uniform vec2 uC; uniform float uK,uKind,uRad;
void main(){ vec2 d=(p-uC)/uPx; float r=length(d), w=.8/uPx, an=atan(d.y,d.x), k=1.-pow(1.-uK,2.6), fd=1.-uK; vec4 s=vec4(0.); vec3 L=vec3(0.); vec3 c=mix(vec3(.80,.94,1.),vec3(1.,.82,.46),uKind);
  for(int i=0;i<2;i++){ if(i==1&&uKind<.5) break; float a0=mix(2.5,-2.2+float(i)*TAU*.5,uKind), sw=mix(4.0,1.9,uKind); float t=mod(an-a0+TAU,TAU)/sw; float hd=k*1.12; if(t>1.) continue; float R=uRad+mix(-3.+10.*t,-2.+15.*k*(1.-abs(t-.5)*2.),uKind); float body=sin(sat(t)*3.14159); float th=mix(5.2,4.6,uKind)*pow(body,.8)*(.35+.65*fd); float x=r-R; float br=vn(vec2(t*5.+3.,x*1.1+9.)); float on=sm(hd,hd-.10,t)*sm(hd-1.15-.5*fd,hd-.55,t+.0)*sm(.20,.6,br+fd*.7); float a=sm(w*1.5,-w*1.5,abs(x+th*.3*(t-.5))-th*.5)*on*sqrt(fd); s=over(s,vec3(.01,.015,.03),sm(7.,0.,abs(x)-th*.4)*on*.34*fd); s=over(s,mix(c,vec3(1.),.45*(1.-abs(x)/max(th,.5))),a); L+=c*exp(-abs(x)*.20)*on*fd*.42*body; }
  if(uKind>.5){ float ray=pow(vn(vec2(cos(an),sin(an))*11.+4.),4.)*3.; L+=c*ray*exp(-abs(r-uRad*.55-26.*k)*.09)*fd*fd; } L=1.-exp(-L*1.2); o=vec4(s.rgb+L,s.a+(1.-s.a)*L.b*.2)*uA; }`,
  // 头顶悬着的巨剑：现在按 Q 劈得中。剑尖朝下指着准星
  giant: `uniform vec2 uC; uniform float uK;
void main(){ vec2 d=(p-uC)/uPx; float w=.8/uPx; vec4 s=vec4(0.); vec3 L=vec3(0.); float y=-d.y-6.*(.5+.5*sin(uT*3.4)), LEN=58.; float t=y/LEN; float hw=t>0.&&t<1.?mix(2.7,3.7,t)*min(y/9.,1.):0.; float a=sm(w,-w,abs(d.x)-hw)*step(0.,t)*step(t,1.);
  float gr=length(vec2(max(abs(d.x)-7.6,0.),y-LEN-1.5))-1.7, gp=max(abs(d.x)-1.7,abs(y-LEN-10.)-7.5), pm=length(vec2(d.x,y-LEN-19.5))-2.9; float D=min(min(gr,gp),pm), b=sm(w,-w,D); float all=min(D,max(abs(d.x)-hw,max(-y,y-LEN)));
  s=over(s,vec3(.012,.012,.02),exp(-max(all,0.)*.30)*.46); vec3 bl=mix(vec3(.80,.55,.22),vec3(1.,.94,.76),d.x<0.?.95:.45); bl=mix(bl,vec3(1.,.98,.90),sm(.9,.1,abs(d.x))*.7); s=over(s,bl,a); s=over(s,mix(vec3(.45,.27,.09),vec3(1.,.80,.44),sat(.5-d.x*.2)),b); float gl=fract(uT*.7)*1.6-.3; L+=vec3(1.,.93,.70)*exp(-pow(((1.-t)-gl)*7.,2.))*a*.9; L+=GOLD*exp(-max(all,0.)*.16)*.30*(.8+.2*sin(uT*3.4)); L+=GOLD*exp(-abs(d.x)*.9)*sm(-24.,-2.,y)*step(y,0.)*.5; o=vec4(s.rgb+L,s.a+L.r*.12)*uA*uK; }`,
  // 剑意：一笔圆相，满了变金
  enso: `uniform vec2 uC; uniform float uK,uFull,uFl;
void main(){ vec2 d=(p-uC)/uPx; float r=length(d), w=.8/uPx; float t=fract(atan(d.x,-d.y)/TAU+1.-.035); vec4 s=vec4(0.); vec3 L=vec3(0.); float R=35.+1.3*sin(t*TAU+.6)-1.6*t; float x=r-R, n=fb3(d*.16+4.); float th=mix(4.9,1.7,pow(t,.8))*sm(0.,.035,t)*sm(.965,.90,t)*(.86+.3*n); float br=vn(vec2(t*13.,x*1.25+7.)); float dry=sm(.12,.52,br+1.05-t*.95);
  s=over(s,vec3(.010,.014,.026),exp(-max(abs(x)-th*.5,0.)*.30)*sm(.99,.93,t)*.42+exp(-r*r*.0011)*.30); float a0=sm(.8,-.8,abs(x)-th*.5)*dry; s=over(s,vec3(.48,.55,.64),a0*.34);
  float on=uK>.004?sm(uK*.965+.006,uK*.965-.012,t):0.; vec3 c=mix(mix(vec3(.60,.80,.94),vec3(.93,.98,1.),sat(br*.8+.3)),mix(vec3(.95,.62,.22),vec3(1.,.93,.70),sat(br*1.1)),uFull); s=over(s,c,a0*on*.97); float hd=exp(-abs(t-uK*.965)*70.)*step(.004,uK)*(1.-uFull); L+=JADE*hd*exp(-abs(x)*.35)*.8; vec3 gc=mix(JADE,GOLD,uFull); L+=gc*exp(-abs(x)*.22)*on*(.10+.32*uFull*(.8+.2*sin(uT*3.2)));
  float sp=fract(uT*.34); L+=vec3(1.,.95,.78)*uFull*exp(-pow((t-sp)*13.,2.))*a0*.8; L+=vec3(1.,.90,.64)*uFl*(a0+exp(-abs(r-R-26.*(1.-uFl))*.22)*.8+exp(-r*.07)*.5); o=vec4(s.rgb+L,s.a+L.r*.12)*uA; }`,
  // 名牌正中的竖眼。uOpen 张开几成；uHot 正看着你；uSafe 被山挡住
  eye: `uniform vec2 uC; uniform float uOpen,uHot,uSafe,uUrge;
void main(){ vec2 d=(p-uC)/uPx; float w=.8/uPx, hh=27., y=d.y/hh, al=max(1.-y*y,0.); vec4 s=vec4(0.); vec3 L=vec3(0.); float wo=14.*uOpen*pow(al,.85); float D=(abs(y)<1.?abs(d.x)-wo:length(vec2(d.x,abs(d.y)-hh)));
  s=over(s,vec3(.012,.012,.022),exp(-max(D,0.)*.16)*.46); float in1=sm(w,-w,D)*step(abs(y),1.)*sm(.02,.10,uOpen); float rr=length(d*vec2(1.,.66)), an=atan(d.y,d.x); float fi=vn(vec2(cos(an),sin(an))*9.+rr*.06+3.); float lid=sm(0.,4.,wo-abs(d.x));
  vec3 ir=mix(vec3(1.,.86,.46),vec3(.86,.26,.06),sm(4.,17.,rr))*(.62+.62*fi); ir=mix(ir*.62,ir*1.15,uHot); s=over(s,ir*(.45+.55*lid),in1); float pw=mix(2.2,1.25,uHot)*pow(max(1.-(y*1.25)*(y*1.25),0.),.8); s=over(s,vec3(.035,.012,.01),sm(pw+w,pw-w,abs(d.x))*step(abs(y),.8)*in1); L+=vec3(1.,.80,.42)*exp(-rr*.17)*in1*uHot*.55;
  float ln=mix(.95,1.25,uOpen)*pow(al,.35); vec3 lc=mix(vec3(.93,.72,.38),vec3(1.,.52,.22),uUrge*(.6+.4*sin(uT*9.))); s=over(s,lc,sm(ln+w,ln-w,abs(D))*step(abs(y),1.)*.96); 
  // 眼角的勾
  for(int i=0;i<2;i++){ float g=i==0?1.:-1.; vec2 q=vec2(d.x*g,d.y*g)-vec2(0.,hh); float c=length(q-vec2(3.6,1.))-4.; s=over(s,lc,sm(.55+w,.55-w,abs(c))*step(q.y,2.4+q.x*.7)*step(-.4,q.y)*.9); }
  float st=.4+1.4*pow(vn(vec2(cos(an),sin(an))*7.+uT*.25),2.); L+=vec3(1.,.60,.22)*exp(-max(D,0.)*.085)*st*(uHot*.62+uUrge*.22*uOpen)*(1.-in1);
  if(uSafe>.004){ float m=mtn(d.x*.92+1.)*1.55*uSafe, yy=d.y-(21.-m); float hz=sm(23.,16.,abs(d.x)); float a=sm(-w,w,yy)*sm(31.,20.,d.y)*hz; L*=1.-.8*uSafe; s=over(s,mix(vec3(.035,.055,.085),vec3(.08,.13,.18),sat(yy*.05)),a*.96*uSafe); s=over(s,vec3(.62,.90,.96),sm(1.3,.2,abs(yy-.4))*sm(.8,3.,m)*hz*.95*uSafe); }
  L=1.-exp(-L*1.2); o=vec4(s.rgb+L,s.a+(1.-s.a)*L.r*.22)*uA; }`,
  // 余魇：一只一团墨，两道红眼。uK 0 在 →1 散掉
  foe: `uniform vec2 uC; uniform float uK,uSeed;
void main(){ vec2 d=(p-uC)/uPx; float k=uK; vec2 q=d; q.x+=sin(q.y*.35+uT*2.2+uSeed*20.)*.8*sm(0.,9.,q.y); float n=fb3(d*.22+vec2(uSeed*17.,uT*.35)); float yy=(q.y+7.)/19.; float hw=6.2*pow(sat(yy*2.6),.55)*pow(sat(1.-yy),.72); float D=max(abs(q.x)-hw,max(-yy,yy-1.)*19.)+(n-.5)*4.4-k*9.*(.3+n); float a=sm(1.,-1.,D)*sm(k*1.25-.25,k*1.25+.02,n+.12*(1.-k)); vec4 s=vec4(vec3(.50,.58,.68),1.)*exp(-max(D,0.)*.42)*.30*(1.-k); s=over(s,vec3(.022,.020,.032),a*.96); vec2 e=vec2(abs(q.x)-2.5,q.y+1.2); float ey=sm(1.25,.55,length(vec2(e.x*.75+e.y*.35,e.y*1.35-e.x*.3)))*(1.-sat(k*3.)); s=over(s,vec3(1.,.30,.13),ey); vec3 L=vec3(1.,.20,.07)*exp(-length(e)*.55)*.42*(1.-k); o=vec4(s.rgb+L,s.a)*uA; }`,
  // 余剑：剑有多长，命就有多长。uK 长短；uBrk 将尽时断口；uLow 发红；uBeat 心跳
  sword: `uniform vec2 uC; uniform float uK,uBrk,uLow,uBeat,uUp,uHit,uFly;
void main(){ vec2 d=(p-uC)/uPx; float w=.8/uPx; const float FULL=292.; float LEN=mix(26.,FULL,uK), x=d.x, y=d.y; vec4 s=vec4(0.); vec3 L=vec3(0.);
  float jag=(abs(fract(y*.21+.3)-.5)*2.-.5)*8.+y*.9; float end=LEN+jag*uBrk; float t=x/FULL; float hw=(4.2-1.1*t)*(1.-.12*sm(.05,.12,t)*sm(.2,.12,t))*mix(sat((LEN-x)/15.),1.,uBrk); float D=max(abs(y)-hw,x-end); float in1=x>0.?sm(w,-w,D):0.;
  s=vec4(vec3(.008,.012,.025),1.)*(exp(-max(abs(y)-3.,0.)*.20)*sm(-78.,-40.,x)*sm(LEN+24.,LEN-24.,x)*.42+exp(-abs(y)*.5)*sm(LEN,LEN+20.,x)*sm(FULL+8.,FULL-20.,x)*.22);
  s=over(s,vec3(.70,.77,.86),sm(.55+w,.55-w,abs(y))*sm(LEN+6.,LEN+16.,x)*sm(FULL,FULL-60.,x)*.30);
  float fc=y<0.?1.:0., gr=vn(vec2(x*.35,y*3.))*.5+vn(vec2(x*1.3,y*5.))*.5; vec3 st=mix(vec3(.42,.49,.58),vec3(.86,.91,.96),fc)*(.80+.34*gr); st=mix(st,vec3(1.,1.,.98),sm(1.1,.1,abs(y))*.6); st=mix(st,vec3(.96,.98,1.),sm(1.2,.2,hw-abs(y))*.6); st=mix(st,vec3(1.,.90,.62),uUp*.55); float gp=fract(uT*.16)*3.-.6; st+=vec3(.35)*exp(-pow((x-gp*FULL-y*2.)*.035,2.))*(1.-uLow);
  float nr=exp(-max(LEN-x,0.)*.030); st=mix(st,mix(vec3(.55,.09,.05),vec3(1.,.30,.13),fc*.6+.4*uBeat),uLow*(.35+.65*nr)); float ck=sm(.09,.02,abs(vn(vec2(x*.17+2.,y*.42+6.))-.5))*uBrk; st=mix(st,vec3(.05,.01,.01),ck*.85); s=over(s,st,in1*.98);
  L+=mix(JADE*.16,vec3(1.,.20,.06)*(.25+.55*uBeat)*(.35+nr),uLow)*exp(-max(D,0.)*.22)*step(0.,x)*(1.-in1); L+=vec3(1.,.86,.52)*uUp*exp(-max(D,0.)*.2)*.45*step(0.,x);
  // 挨打：断片从剑尖崩出去
  if(uFly<1.){ for(int i=0;i<6;i++){ float f=float(i); vec2 h=h2(vec2(f*3.1,7.))-.5; vec2 c=vec2(LEN-4.-f*3.+(26.+60.*(h.x+.5))*uFly,(h.y*50.-14.)*uFly+58.*uFly*uFly); float a=(h.y*14.)*uFly; vec2 q=d-c; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q; float ds=max(abs(q.y)-1.7+q.x*.22,abs(q.x)-3.6-h.x*2.); float fa=sm(1.,.5,uFly); s=over(s,vec3(.01,.012,.02),sm(2.2,0.,ds)*.4*fa); s=over(s,mix(vec3(.92,.95,1.),vec3(1.,.42,.22),.35+.5*uLow),sm(w,-w,ds)*fa); } }
  // 剑格：云头；剑柄缠绳；剑首
  vec3 br=mix(vec3(.38,.25,.10),vec3(.98,.80,.46),sat(.52-y*.085+.18*sin(x*2.4+y))); float g=length(vec2(max(abs(x+2.6)-1.1,0.),max(abs(y)-6.6,0.)))-1.5; g=min(g,length(vec2(x+.2,abs(y)-7.6))-2.1); g=min(g,length(vec2(x+5.,abs(y)-3.4))-1.9); s=over(s,br,sm(.6,-.4,g));
  float hx=(x+33.)/27.; float ghw=2.5+.55*(1.-hx*hx); vec3 wr=mix(vec3(.05,.055,.08),vec3(.30,.32,.40),pow(.5+.5*sin(x*1.55+y*1.1),3.)*sat(.8-y*.18)); s=over(s,wr,sm(.6,-.4,max(abs(y)-ghw,abs(x+33.)-27.)));
  float pm=length(vec2((x+63.5)*.9,y))-4.3; pm=min(pm,length(vec2(max(abs(x+59.6)-.4,0.),max(abs(y)-2.6,0.)))-1.2); s=over(s,br*(1.-.5*sm(1.9,1.2,length(vec2(x+63.5,y)))),sm(.6,-.4,pm));
  // 剑穗：从剑首垂下，被风带着
  float ty=y-3.; float k=ty/46.; if(k>0.&&k<1.15){ float cx=-66.-k*k*17.+sin(uT*1.7-k*3.2)*4.2*k; float dx=x-cx; if(k<.34) s=over(s,RED*.86,sm(1.1,.3,abs(dx+.8*sin(ty*1.4)))); s=over(s,mix(vec3(.30,.55,.47),vec3(.80,.95,.88),sat(.5-(ty-16.5)*.2-dx*.12)),sm(.6,-.3,length(vec2(dx,ty-16.5))-2.5)); if(k>.42){ float z=(k-.42)/.6; float ww=1.9+3.1*pow(z,.7); float hr=vn(vec2(dx/ww*7.+sin(ty*.16+uT*1.7)*.6,ty*.05)); s=over(s,RED*(.42+.85*hr),sm(ww+.5,ww-.7,abs(dx))*sm(1.02+.12*hr,.84,z)*.96); s=over(s,vec3(.95,.74,.38),sm(2.5,1.9,abs(dx))*sm(.13,.09,z)); } }
  s.rgb=mix(s.rgb,vec3(.9,.16,.08)*s.a,uHit*.45); o=vec4(s.rgb+L,s.a+L.r*.10)*uA; }`,
  // 数字。uD 格子(0..9)；uLow 发红
  num: `uniform sampler2D tex; uniform vec4 uR; uniform float uD,uUp,uHit,uLow; void main(){ vec2 u=(p-uR.xy)/uR.zw; if(any(greaterThan(abs(u-.5),vec2(.4995)))){ o=vec4(0.); return; } vec2 t=vec2((u.x+uD)*.1,u.y); float a=texture(tex,t).a; float b=0.; for(int i=0;i<8;i++){ float k=float(i)*.785398; b+=textureLod(tex,vec2((clamp(u.x+cos(k)*.05,.01,.99)+uD)*.1,u.y+sin(k)*.036),2.5).a; } b*=.125;
  vec3 c=mix(vec3(.95,.955,.93),GOLD*1.05,uUp*.8); c=mix(c,vec3(.97,.27,.14),max(uHit,uLow)); a=sat(a*1.22); float sh=b*(.62+.25*uLow); o=vec4(vec3(.008,.012,.025)*sh*(1.-a)+c*a+c*b*uUp*.6,a+sh*(1.-a))*uA; }`,
  // 镇龙钉。uK 0 在 →1 碎完；uIn 钉下来；uBig 额上那根
  nail: `uniform vec2 uC; uniform float uK,uIn,uSeed;
float hx(vec2 q,float r){ q=abs(q); return max(q.x*.866+q.y*.5,q.y)-r; }
void main(){ vec2 d=(p-uC)/uPx; vec4 s=vec4(0.); vec3 L=vec3(0.); float w=.7/uPx;
  // 钉孔：拔掉后是一道金缝
  float op=sm(.25,.9,uK); float sy=(d.y-6.)/11.; float sl=sm(1.05,.2,abs(d.x)/max(1.5*op*(1.-sy*sy),.001))*step(abs(sy),1.); 
  if(uK<1.){ // 裂成几块飞走
    vec2 c=vec2(0.); float A=1.; vec2 q=d; if(uK>0.){ float k=uK; float cell=floor((d.y+22.)/9.+vn(vec2(d.x*.3+uSeed*9.,1.))*1.2); 
      float best=9.; q=vec2(99.); for(int i=0;i<6;i++){ float f=float(i); vec2 h=h2(vec2(f+uSeed*31.,uSeed*7.))-.5; vec2 c0=vec2(h.x*3.,-14.+f*6.4); vec2 v=vec2(h.x*84.,-26.+h.y*46.)*k+vec2(0.,70.)*k*k; float a=h.x*9.*k; vec2 z=d-c0-v; z=mat2(cos(a),-sin(a),sin(a),cos(a))*z; float ds=max(abs(z.y+z.x*h.y*1.2)-3.3,abs(z.x)-9.); if(ds<best){ best=ds; q=z+c0; } } A=sm(.5,-.3,best)*sm(1.,.45,k); }
    q.y+=(1.-uIn)*(1.-uIn)*34.; 
    float hd=hx((q-vec2(0.,-15.5))*vec2(.92,1.25),5.3), nk=max(abs(q.x)-2.6,abs(q.y+9.8)-1.6); float yy=(q.y+8.)/29.; float sw=2.55*(1.-pow(max(yy,0.),1.7)); float sf=max(abs(q.x)-sw,max(-yy,yy-1.)*29.); float D=min(min(hd,nk),sf);
    float a=sm(w,-w,D)*A*uIn; float sh=exp(-max(D,0.)*.55)*.42*A*uIn; s=vec4(vec3(.008,.01,.02),1.)*sh; float lt=q.x<0.?1.:.0; vec3 fe=mix(vec3(.13,.15,.17),vec3(.42,.47,.50),lt*.8+.2*vn(q*1.3)); fe=mix(fe,vec3(.20,.42,.38),sm(.55,.8,vn(q*.7+uSeed*20.))*.6); fe=mix(fe,vec3(.86,.63,.30),sm(.9,-.1,abs(hd+1.5))*.75); fe+=vec3(.75,.70,.6)*sm(1.1,.0,abs(D+.5))*lt*.38; 
    s=s*(1.-a)+vec4(fe,1.)*a; float hot=uK>0.?sm(.5,.0,uK):0.; L+=GOLD*(exp(-max(D,0.)*.35)*.5+a)*hot*1.1*A; }
  L+=(vec3(1.,.84,.50)*sl*1.1+GOLD*exp(-length(vec2(d.x*.9,max(abs(d.y-6.)-9.,0.)))*.42)*.42*(.82+.18*sin(uT*1.9+uSeed*30.)))*op; float fl=uK>0.&&uK<.5?exp(-uK*11.):0.; L+=vec3(1.,.86,.55)*fl*exp(-length(d-vec2(0.,-2.))*.11)*1.5; float im=uIn>.0&&uIn<1.?sm(.75,1.,uIn):0.; o=vec4(s.rgb+L,s.a+max(L.r,0.)*.12)*uA; }`,
  // 一点金光。uDir 非零时是屏外指向；uDot 收成一个小点
  spark: `uniform vec2 uC,uDir; uniform vec3 uCol; uniform float uK,uStar,uDot; void main(){ vec2 d=(p-uC)/uPx; float r=length(d); float b=.86+.14*sin(uT*2.3); vec2 a=abs(d); float cr=exp(-a.x*.115)*exp(-a.y*a.y*1.1)+exp(-a.y*.085)*exp(-a.x*a.x*1.1); vec2 e=mat2(.7071,-.7071,.7071,.7071)*d; e=abs(e); cr+=.32*(exp(-e.x*.24)*exp(-e.y*e.y*1.8)+exp(-e.y*.24)*exp(-e.x*e.x*1.8));
  vec3 L=uCol*(cr*.62*b+exp(-r*.16)*.34)+vec3(1.,.96,.86)*sm(2.7,.9,r); L*=uStar; float ph=fract(uT*.38); L+=uCol*sm(1.0,.1,abs(r-6.-ph*20.))*(1.-ph)*(1.-ph)*.55*uStar; L*=1.-uDot; L+=uCol*(sm(2.6,1.3,r)*.95+exp(-r*.5)*.3)*uDot*uStar; float rg=sm(1.25,.35,abs(r-13.5+.5*sin(atan(d.y,d.x)*2.+1.))); L+=uCol*rg*.80*(1.-uDot)*uStar; float sh=(sm(31.,7.,r+(vn(d*.13+4.)-.5)*9.)*.66*(1.-uDot)+sm(5.5,1.5,r)*.6*uDot)*uStar;
  if(dot(uDir,uDir)>.1){ vec2 q=vec2(dot(d,uDir)-mix(19.,25.,uStar),dot(d,vec2(-uDir.y,uDir.x))); float t=max((q.x+1.6*abs(q.y)-4.)*.53,-(q.x+1.6+.45*abs(q.y))*.9); float c=sm(.9,-.3,t)*step(-12.,q.x); L+=uCol*c*.95; sh=max(sh,exp(-max(t,0.)*.4)*.35); }
  o=vec4(vec3(.01,.012,.02)*sh+L,sh)*uA*uK; }`,
};
export async function createInk(canvas, base) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  // 编译交给驱动的线程：先全部提交，不查任何状态，等 COMPLETION_STATUS 好了再取变量，主线程不等
  const par = gl.getExtension('KHR_parallel_shader_compile'), rest = () => new Promise(r => setTimeout(r)), sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const vs = sh(gl.VERTEX_SHADER, VS), P = {}; for (const k in F) { const g = gl.createProgram(), f = sh(gl.FRAGMENT_SHADER, PRE + F[k]); gl.attachShader(g, vs); gl.attachShader(g, f); gl.linkProgram(g); P[k] = { g, f, u: {} }; }
  const ready = async () => { for (const k in P) { const { g, f, u } = P[k]; while (par && !gl.getProgramParameter(g, par.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 12)); if (!gl.getProgramParameter(g, gl.LINK_STATUS)) console.error('ui shader ' + k, gl.getShaderInfoLog(f), gl.getProgramInfoLog(g)); const n = gl.getProgramParameter(g, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(g, i); u[a.name] = [gl.getUniformLocation(g, a.name), a.type]; } await rest(); } };
  gl.bindVertexArray(gl.createVertexArray()); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DITHER);
  const meta = await (await fetch(base + 'font-ink.json')).json(), tex = {};
  let turn = Promise.resolve(); const load = async n => { const im = await createImageBitmap(await (await fetch(`${base}font-ink-${n}.webp`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = gl.createTexture(); await (turn = turn.then(rest)); /* 一个任务只传一张 */ gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); im.close(); tex[n] = t; };
  await Promise.all([ready(), ...['num', ...Object.keys(meta).filter(k => k !== 'num')].map(load)]);
  let any = true, n = 0, T = 0, px = 1;
  const me = {
    meta, gl, count: 0, W: 1, H: 1,
    size(w, h, u) { canvas.width = me.W = w; canvas.height = me.H = h; px = u; gl.viewport(0, 0, w, h); any = true; },
    begin(t) { T = t; me.count = n; if (n || any) gl.clear(gl.COLOR_BUFFER_BIT); any = n > 0; n = 0; },
    // q=[x,y,w,h] 像素（左上原点）
    draw(k, q, U = {}, t, a = 1) {
      if (a <= .002) return; n++; const { g, u } = P[k]; gl.useProgram(g); const set = (m, v) => { const l = u[m]; if (!l) return; if (l[1] === gl.FLOAT) gl.uniform1f(l[0], v); else if (l[1] === gl.FLOAT_VEC2) gl.uniform2f(l[0], ...v); else if (l[1] === gl.FLOAT_VEC3) gl.uniform3f(l[0], ...v); else if (l[1] === gl.FLOAT_VEC4) gl.uniform4f(l[0], ...v); };
      set('uRes', [me.W, me.H]); set('uQ', q); set('uT', T); set('uA', a); set('uPx', px); for (const m in U) set(m, U[m]); if (t) gl.bindTexture(gl.TEXTURE_2D, tex[t]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    word(name, x, y, h, o = {}, a = 1) { // x,y 字框左上；h 高（像素）
      const m = meta[name], w = h * m.w / m.h, e = m.eye, g = (e ? .3 : .2) * h; me.draw('word', [x - g, y - g, w + 2 * g, h + 2 * g], { uR: [x, y, w, h], uEye: e || [.5, .5, .1], uTint: [1, 1, 1], uIn: 1, uOut: 0, uTone: 0, uOpen: 0, uSweep: -1, uLit: 0, uGold: .5, uWash: .4, uRay: e ? 1 : 0, ...o }, name, a); return w;
    },
  };
  return me;
}
