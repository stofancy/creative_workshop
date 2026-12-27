// 所有材质共用的 GLSL
export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DShadow; precision highp sampler2DArray; precision highp usampler2D;
#define PI 3.14159265
#define sat(x) clamp(x,0.,1.)
uniform float uTime, uDt, uFrame; uniform vec3 uCam; uniform mat4 uVP, uPVP; uniform vec2 uRes;
float hash1(float n){ return fract(sin(n*127.1)*43758.5453); }
float hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hash3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 hash33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec2 hash22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float vnoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
float remap(float v,float a,float b,float c,float d){ return c+(v-a)/(b-a)*(d-c); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec2 octE(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); return n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.); }
vec3 octD(vec2 e){ vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); if(n.z<0.) n.xy=(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.); return normalize(n); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
`;

// 天色、雾：天空、远山、反射、半透明都用同一套
export const AIR = /* glsl */`
uniform vec3 uKeyDir, uKeyCol, uSkyZen, uSkyMid, uSkyHor, uSkyGlow, uFogCol, uFogGlow; uniform vec4 uFog; // 密度,高度衰减,基准高,最远
uniform vec3 uEyePos, uEyeDir, uEyeCol; uniform vec4 uEyeP; // cos外,cos内,开,射程
vec3 skyBase(vec3 d){
  float h=max(d.y,0.); vec3 c=mix(uSkyHor,uSkyMid,1.-exp(-h*7.)); c=mix(c,uSkyZen,1.-exp(-max(h-.06,0.)*2.4));
  float mu=max(dot(d,uKeyDir),0.), hz=exp(-h*3.2);
  c+=uSkyGlow*(pow(mu,3.)*.22*(.35+.65*hz)+pow(mu,18.)*.45+pow(mu,160.)*.9);
  return c;
}
float fogAmt(vec3 ro,vec3 P){ // 沿视线积分的高度雾
  vec3 v=P-ro; float L=length(v), k=uFog.y, a=(ro.y-uFog.z)*k, b=(P.y-uFog.z)*k;
  float e=abs(b-a)>1e-3?(exp(-a)-exp(-b))/(b-a):exp(-a);
  return 1.-exp(-min(uFog.x*L*(min(e,9.)+.12),40.));
}
vec3 fogColor(vec3 d){
  float mu=max(dot(d,uKeyDir),0.); vec3 c=mix(uFogCol,skyBase(vec3(d.x,max(d.y,0.)+.02,d.z)),.45);
  return c+uFogGlow*(pow(mu,4.)*.5+pow(mu,24.)*.8);
}
float eyeCone(vec3 P){ vec3 v=P-uEyePos; float L=length(v); float c=dot(v/L,uEyeDir); return uEyeP.z*smoothstep(uEyeP.x,uEyeP.y,c)*(1.-smoothstep(uEyeP.w*.7,uEyeP.w,L)); }
`;

export const LIGHT = AIR + /* glsl */`
uniform sampler2DShadow uShadow; uniform mat4 uShM[3]; uniform vec4 uShC[3]; uniform mat4 uEyeM;
uniform vec3 uAmbUp, uAmbHor, uAmbDown; uniform vec4 uPt[8]; uniform vec3 uPtC[8]; uniform float uSnow, uSpring;
const vec2 TILE[4]=vec2[4](vec2(0.,0.),vec2(.5,0.),vec2(0.,.5),vec2(.5,.5));
float shTap(int c,vec3 q){ vec2 u=clamp(q.xy,.001,.999)*.5+TILE[c]; return texture(uShadow,vec3(u,q.z)); }
float shPCF(int c,vec3 q,float r,float n,int cnt){ float s=0.,a=n*6.2832; for(int i=0;i<cnt;i++){ float t=sqrt((float(i)+.5)/float(cnt)); vec2 o=vec2(cos(a),sin(a))*t*r; a+=2.39996; s+=shTap(c,vec3(q.xy+o,q.z)); } return s/float(cnt); }
float keyShadow1(vec3 P);
float keyShadow(vec3 P,vec3 N,float n,int cnt){
  float nl=1.-sat(dot(N,uKeyDir));
  for(int c=0;c<3;c++){ vec3 d=P-uShC[c].xyz; float R=uShC[c].w; if(dot(d,d)<R*R*(.9-.12*n)){
    float tx=2.*R/2048.; vec3 q=(uShM[c]*vec4(P+N*tx*(1.+2.2*nl)+uKeyDir*tx*1.2,1.)).xyz; float r=c==0?2.6/2048.:c==1?2.2/2048.:1.6/2048.; float s=shPCF(c,q,r,n,cnt); if(c==0&&s>.01) s*=keyShadow1(P+uKeyDir*6.+N); /* 贴身那级不含山，山影从下一级借 */ return s; } }
  return 1.; }
float keyShadow1(vec3 P){ for(int c=1;c<3;c++){ vec3 d=P-uShC[c].xyz; float R=uShC[c].w; if(dot(d,d)<R*R*.9){ vec3 q=(uShM[c]*vec4(P,1.)).xyz; return shTap(c,q); } } return 1.; }
float eyeShadow(vec3 P,vec3 N,float n,int cnt){ vec4 h=uEyeM*vec4(P+N*max(1.,length(P-uEyePos)*.0016),1.); if(h.w<=0.) return 0.; vec3 q=h.xyz/h.w; if(any(greaterThan(abs(q.xy-.5),vec2(.5)))) return 0.; return cnt>1?shPCF(3,q,2.4/2048.,n,cnt):shTap(3,q); }
vec3 ambient(vec3 N){ float u=N.y; vec3 a=u>0.?mix(uAmbHor,uAmbUp,u):mix(uAmbHor,uAmbDown,-u); vec2 k=normalize(uKeyDir.xz+1e-4); return a*(1.+.35*dot(normalize(N.xz+1e-4),k)*(1.-abs(u))); }
float D_GGX(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float V_S(float nl,float nv,float a){ float k=a*.5; return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k)); }
vec3 F_S(vec3 f0,float vh){ return f0+(1.-f0)*pow(1.-vh,5.); }
struct Surf{ vec3 P,N,V,alb,emi,tran; float rough,metal,ao,sheen,snow; vec3 hair; };
vec3 brdf(Surf s,vec3 L,vec3 f0){
  float nl=dot(s.N,L), nv=max(dot(s.N,s.V),1e-3); vec3 H=normalize(L+s.V); float nh=sat(dot(s.N,H)),vh=sat(dot(s.V,H)),a=max(s.rough*s.rough,.003);
  vec3 r=vec3(0.); float l=max(nl,0.);
  r+=(s.alb*(1.-s.metal)/PI+min(D_GGX(nh,a),4e3)*V_S(l,nv,a)*F_S(f0,vh))*l;
  if(s.sheen>0.) r+=s.sheen*pow(1.-nv,3.)*.25*max(nl*.6+.4,0.)*mix(vec3(1.),s.alb*2.,.5);
  if(s.tran.x+s.tran.y+s.tran.z>0.) r+=s.tran*(max(-nl,0.)*.55+pow(sat(dot(-s.V,L)),6.)*.9)/PI;
  if(dot(s.hair,s.hair)>.1){ float th=dot(s.hair,H); float sp=sqrt(max(1.-th*th,0.)); r+=(pow(sp,90.)*.55+pow(sp,18.)*s.alb*1.6)*sat(nl*.7+.4)*.5; }
  return r; }
vec4 lightAll(Surf s,vec2 px){ // rgb 颜色，a 环境光占比
  float n=ign(px+5.588238*mod(uFrame,64.)); vec3 f0=mix(vec3(.04),s.alb,s.metal), c=vec3(0.);
  float sh=keyShadow(s.P,s.N,n,8); c+=brdf(s,uKeyDir,f0)*uKeyCol*sh*mix(1.,s.ao,.35);
  if(uEyeP.z>0.){ float k=eyeCone(s.P); if(k>0.){ vec3 L=normalize(uEyePos-s.P); c+=brdf(s,L,f0)*uEyeCol*(k*.46)*eyeShadow(s.P,s.N,n,8); } }
  for(int i=0;i<8;i++){ if(uPt[i].w<=0.) continue; vec3 v=uPt[i].xyz-s.P; float d2=dot(v,v),R=uPt[i].w; float f=sat(1.-d2*d2/(R*R*R*R)); if(f<=0.) continue; c+=brdf(s,v/sqrt(d2),f0)*uPtC[i]*f*f/(d2/(R*R)*24.+1.); }
  vec3 R=reflect(-s.V,s.N); float nv=sat(dot(s.N,s.V)); vec3 Fr=f0+(max(vec3(1.-s.rough),f0)-f0)*pow(1.-nv,5.);
  vec3 env=mix(R.y>-.05?skyBase(normalize(vec3(R.x,max(R.y,0.)+.01,R.z))):uAmbDown,ambient(R),sat(s.rough*1.4)); env=mix(env,uAmbDown,smoothstep(.0,-.35,R.y));
  vec3 am=ambient(s.N)*s.alb*(1.-s.metal)+env*Fr*(1.-.6*s.rough); if(s.tran.x>0.) am+=ambient(-s.N)*s.tran*.35; am*=s.ao;
  float r=lum(am)/(lum(am)+lum(c)+1e-5); return vec4(c+am+s.emi,r); }
`;

export const VERT = /* glsl */`
#ifdef DEPTH_PASS
out vec3 vP; out vec3 vN;
void main(){ vec3 P,Q,N; vtx(P,Q,N); vP=P; vN=N; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }
#else
out vec3 vP; out vec3 vN; out vec4 vNow; out vec4 vPrev;
void main(){ vec3 P,Q,N; vtx(P,Q,N); vP=P; vN=N; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); vNow=uVP*vec4(P,1.); vPrev=uPVP*vec4(Q,1.); }
#endif
`;
export const FRAG_HEAD = /* glsl */`
in vec3 vP; in vec3 vN;
#ifndef DEPTH_PASS
in vec4 vNow; in vec4 vPrev; layout(location=0) out highp uvec4 oG; // 只许一个输出：两个的话 D3D 要等第一次画时才同步重编，每个材质卡几百毫秒
#endif
`;
export const FRAG_MAIN = /* glsl */`
#ifdef DEPTH_PASS
void main(){
#ifdef NEARPRE
  if(ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.))>=smoothstep(NEARCUT,length(vP-uCam))) discard;
#endif
#ifdef CUT
  if(cut()) discard;
#endif
}
#else
void main(){
#ifdef CUT
  if(cut()) discard;
#endif
#ifdef NEARCUT
  if(ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.))>=smoothstep(NEARCUT,length(vP-uCam))) discard;
#endif
  Surf s; s.P=vP; s.V=normalize(uCam-vP); s.N=normalize(vN);
#ifdef TWO
  if(!gl_FrontFacing) s.N=-s.N;
#endif
  s.alb=vec3(.5); s.emi=vec3(0.); s.tran=vec3(0.); s.hair=vec3(0.); s.rough=.8; s.metal=0.; s.ao=1.; s.sheen=0.; s.snow=0.;
  shade(s);
  if(uSnow>0.&&s.snow>0.){ float k=smoothstep(.75-uSnow*.75,1.05-uSnow*.6,s.N.y*.6+.42+(fbm(s.P*.35)-.5)*.5)*s.snow*sat(uSnow*2.); s.alb=mix(s.alb,vec3(.86,.9,.96),k); s.rough=mix(s.rough,.62,k); s.metal*=1.-k; }
  vec4 c=max(lightAll(s,gl_FragCoord.xy),0.); c.rgb=min(c.rgb,vec3(900.));
  vec2 a=vNow.xy/vNow.w,b=vPrev.xy/vPrev.w; oG=uvec4(packHalf2x16(c.rg),packHalf2x16(c.ba),packHalf2x16((a-b)*.5),packSnorm2x16(octE(s.N)));
}
#endif
`;
