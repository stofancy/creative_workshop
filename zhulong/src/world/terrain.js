// 烘焙资产：build/terrain{,_world,_rock}.py。约定 +Y 朝上、yaw=0 朝 +Z。
import { COMMON } from '../gfx/glsl.js'; import { Sky } from './mood.js';
// ———— 近处石面的两张图，开场在显卡上现算，不占下载 ————
// 每格用整数散列，四边接得上。单位是米。
const bakeLib = /* glsl */`
in vec2 vUv; layout(location=0) out vec4 o;
vec4 cellRnd(ivec2 c,ivec2 per,int salt){ c=((c%per)+per)%per; uint n=uint(c.x)*0x8da6b343u^uint(c.y)*0xd8163841u^uint(salt)*0xcb1ab31fu; n^=n>>13; n*=0x5bd1e995u; n^=n>>15; n*=0x27d4eb2fu; n^=n>>14; return vec4(n&255u,(n>>8)&255u,(n>>16)&255u,n>>24)/255.; }
float vn(vec2 p,ivec2 per,int salt){ p*=vec2(per); ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(cellRnd(i,per,salt).x,cellRnd(i+ivec2(1,0),per,salt).x,f.x),mix(cellRnd(i+ivec2(0,1),per,salt).x,cellRnd(i+ivec2(1,1),per,salt).x,f.x),f.y)*2.-1.; }
float fb(vec2 p,ivec2 per,int salt,int oct,float gain){ float s=0.,a=1.; for(int i=0;i<oct;i++){ s+=a*vn(p,per,salt+i*7); per*=2; a*=gain; } return s; }
// 离最近两粒的距离差、最近距离、粒号、这条边的号
vec4 grains(vec2 p,ivec2 per,int salt,float jit){ p*=vec2(per); ivec2 c=ivec2(floor(p)); float a=9.,b=9.,e=0.; float id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=c+ivec2(x,y); vec4 r=cellRnd(q,per,salt); vec2 d=vec2(q)+.5+(r.xy-.5)*jit-p; float l=dot(d,d); if(l<a){ b=a; e=id; a=l; id=r.z; } else if(l<b){ b=l; e=r.z; } } a=sqrt(a); b=sqrt(b); return vec4(b-a,a,id,fract((id+e)*7.31)); }
// 崩开的茬口：每格一片斜平面，谁近归谁，片与片之间是硬的台阶。返回 高、离交线多近
vec2 facets(vec2 p,ivec2 per,int salt,float tilt,float step_){ p*=vec2(per); ivec2 c=ivec2(floor(p)); float a=9.,b=9.,h=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=c+ivec2(x,y); vec4 r=cellRnd(q,per,salt); vec2 d=p-vec2(q)-.5-(r.xy-.5)*.95; float l=dot(d,d); if(l<a){ vec4 g=cellRnd(q,per,salt+91); b=a; a=l; h=(r.z-.5)*step_+tilt*dot(g.xy-.5,d); } else b=min(b,l); } return vec2(h,sqrt(b)-sqrt(a)); }
// 一层压一层的薄片，厚薄不一，顺着走时进时退。返回 进退、离层面多远(米)、第几层的随机数
vec3 lamina(vec2 p,int rows,int cols,float size,int salt){ ivec2 one=ivec2(1,rows); float y=p.y*float(rows); int j=int(floor(y)); float a=float(j)+.8*cellRnd(ivec2(0,j),one,salt).x, b; if(y<a){ b=a; j--; a=float(j)+.8*cellRnd(ivec2(0,j),one,salt).x; } else b=float(j)+1.+.8*cellRnd(ivec2(0,j+1),one,salt).x;
    vec4 r=cellRnd(ivec2(0,j),one,salt+3); ivec2 pr=ivec2(cols,rows); float x=p.x*float(cols)+r.y*9.; int i=int(floor(x)); float h=mix(cellRnd(ivec2(i,j),pr,salt+6).x,cellRnd(ivec2(i+1,j),pr,salt+6).x,smoothstep(.3,.7,fract(x)));
    return vec3((r.x-.5)*.8+(h-.5)*1.1+(r.z-.5)*.8*((y-a)/(b-a)-.5),min(y-a,b-y)*size/float(rows),r.w); }
`;
const SLAB=6.4, SAND=1.35;
const bakeSlab = bakeLib+/* glsl */`
void main(){
    // 边线只许细抖，不许大弯：石头是直着裂的
    vec2 u=vUv; float fray=fb(u,ivec2(60,64),41,4,.62), slow=fb(u,ivec2(3,3),53,4,.5); vec2 w=vec2(fb(u,ivec2(31,33),11,4,.6),fb(u,ivec2(33,31),29,4,.6)), v=u+w*.0011;
    float rough=smoothstep(-.35,.4,slow+.1*fray);                     // 这一片是新崩的茬还是老平面
    float thin=smoothstep(-.1,.3,fb(u,ivec2(2,4),67,3,.55)+.12*fray); // 层理露不露
    // 大茬口：几片斜面相交，每片上再一阶一阶地崩，阶沿又薄又直
    vec2 z=u+w*.0022; vec2 A=facets(vec2(z.x+z.y,z.y),ivec2(3,4),101,1.,.12), B=facets(vec2(z.x-z.y,2.*z.y+z.x),ivec2(7,6),131,1.,.5), C=facets(vec2(z.x+z.y,z.y-z.x),ivec2(23,21),151,1.,.6), D=facets(z,ivec2(79,97),171,1.,.8);
    float H=.24*A.x+(.022+.07*rough)*B.x+(.004+.026*rough)*C.x+(.001+.0075*rough)*D.x;
    float f=A.x*4.+B.x*1.5+.03*fray, k=floor(f), t=f-k; H+=(k+.2*t)*.016*rough;
    // 层理：硬层凸、软层凹；每层里头还有一组斜着的细纹（交错层理，砂岩才有）
    vec3 L=lamina(v,23,5,${SLAB.toFixed(2)},201), M=lamina(v,71,6,${SLAB.toFixed(2)},223); vec3 O=lamina(v+vec2(0.,v.x*floor(L.z*5.-2.)*14./211.),211,7,${SLAB.toFixed(2)},239);
    float nick=.5+.5*fray;
    H+=(.3+.7*thin)*(.026*L.x-.014*(1.-smoothstep(0.,.014,L.y))*sat(nick*1.6))+(.25+.75*thin)*(1.-.6*rough)*(.0085*M.x-.003*(1.-smoothstep(0.,.005,M.y))*nick)+(1.-.8*rough)*.0024*O.x;
    // 裂隙：细，断断续续，两头收尖
    vec2 c=u+w*.0032; vec4 K=grains(c,ivec2(4,3),251,.95), K2=grains(c,ivec2(11,8),271,.95); float on=sat(1.6*fb(u,ivec2(7,8),283,3,.5)+.45), on2=sat(1.8*fb(u,ivec2(13,12),293,3,.5));
    H-=.05*step(.6,K.w)*pow(1.-smoothstep(0.,.013*on+1e-4,K.x),1.5)*sat(on*3.)+.02*step(.6,K2.w)*(1.-smoothstep(0.,.022*on2+1e-4,K2.x))*sat(on2*3.);
    // 风化的坑，顺着软层成串；大坑套小坑
    float soft=smoothstep(.12,.6,fb(u,ivec2(3,11),311,3,.55));
    vec4 P=grains(v+.0015*fray,ivec2(71,89),331,.85), Q=grains(v+.001*fray,ivec2(25,34),353,.9);
    H-=soft*(.016*(1.-smoothstep(.08,.42,P.y))*step(.35,P.z)+.042*(1.-smoothstep(.06,.4,Q.y))*step(.64,Q.z));
    o=vec4(H+.0032*fb(u,ivec2(140,140),371,3,.75)); }`;
const bakeSand = bakeLib+/* glsl */`
void main(){ vec2 u=vUv;
    vec2 w=vec2(fb(u,ivec2(9,9),401,4,.6),fb(u,ivec2(9,9),431,4,.6))*.006; float n=fb(u,ivec2(14,15),451,5,.66);
    vec4 g=grains(u+w,ivec2(150,150),461,.95), h=grains(u,ivec2(67,71),479,.95), p=grains(u+w,ivec2(26,28),499,.95); vec2 F=facets(u+w,ivec2(17,19),521,1.,.4);
    // 石英粒一颗颗拱着，掉了的留个小坑
    o=vec4(.0016*(1.-smoothstep(.1,.62,g.y))*(.5+g.z)-.0032*(1.-smoothstep(.15,.45,h.y))*step(.72,h.z)-.007*(1.-smoothstep(.1,.36,p.y))*step(.74,p.z)+.0034*n+.0065*F.x); }`;
// 第二遍：高度减去周围的平均，凹的黑、棱的亮；顺手把地衣和石英斑点画上
const bakePack = bakeLib+/* glsl */`
uniform float uMicro,uSize,uSpan; uniform sampler2D tH;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=ivec2(int(uSize)-1); vec4 h=vec4(0.,0.,texelFetch(tH,p,0).r,0.); h.x=(h.b-texelFetch(tH,(p+ivec2(1,0))&m,0).r)*uSize/uSpan; h.y=(h.b-texelFetch(tH,(p+ivec2(0,1))&m,0).r)*uSize/uSpan; float d2=h.b-textureLod(tH,vUv,2.5).r, d4=h.b-textureLod(tH,vUv,4.5).r, d6=h.b-textureLod(tH,vUv,6.5).r;
    if(uMicro<.5){ o=vec4(.5+h.xy*.22,.5+h.b*3.2,.62+d2*15.+d4*9.+d6*4.5); return; }
    // 地衣：一团团往外长，边上一圈浅，中间老的灰
    vec2 w=vec2(fb(vUv,ivec2(17,17),601,4,.62),fb(vUv,ivec2(17,17),631,4,.62)); float L=0.; for(int i=0;i<3;i++){ int n=i==0?4:i==1?9:21; vec4 g=grains(vUv+w*(i==0?.016:i==1?.009:.005),ivec2(n),661+i*17,.9); float r=.12+.36*g.w, k=(r-g.y)/r; L=max(L,step(.5,g.z)*sat(k*2.6)*(.72+.28*vn(vUv,ivec2(180),691))); }
    vec4 q=grains(vUv,ivec2(190,190),701,.95);
    o=vec4(.5+h.xy*.3,L,.5+d2*40.+d4*22.+.2*(q.z-.5)*(1.-smoothstep(.2,.6,q.y))+.1*fb(vUv,ivec2(11,12),721,4,.6)); }`;
// ———— 近处的岩体（75 米内）：两组竖节理和层面把它切成块，每块进退、倾斜各不相同 ————
// 顶点拿它顶出真轮廓，像素再沿视线走几格找到真正的面，所以棱是直的、断口是平的。
// 以山面为零，最多凸出 TOP、凹进 LOW：碰撞用的还是原来的山面，人和镜头都不会嵌进去。
const blocks = /* glsl */`
const float TOP=.25, LOW=.95; const vec3 UNIT=vec3(3.3,2.9,3.9);
const mat2 JOINT=mat2(.9131,-.4078,.4078,.9131);
vec3 toJ(vec3 v){ v.xz=JOINT*v.xz; return v; } vec3 toW(vec3 v){ v.xz=v.xz*JOINT; return v; }
uint mash(int a,int b,int c){ uint n=uint(a)*0x8da6b343u^uint(b)*0xd8163841u^uint(c)*0xcb1ab31fu; n^=n>>13; n*=0x5bd1e995u; n^=n>>15; n*=0x27d4eb2fu; return n^(n>>14); }
uint again(uint n){ n=n*0x9e3779b1u+0x7f4a7c15u; return n^(n>>15); }
vec4 four(uint n){ return vec4(n&255u,(n>>8)&255u,(n>>16)&255u,n>>24)/255.; }
// 不用 v[ax]：变下标在 D3D 里要落到慢内存，一像素几十次，差出半毫秒
float at(vec3 v,int ax){ return ax==0?v.x:ax==1?v.y:v.z; }
vec3 put(vec3 v,int ax,float a){ return vec3(ax==0?a:v.x,ax==1?a:v.y,ax==2?a:v.z); }
struct Cell{ ivec3 i; vec3 lo,hi,wl,wh,tilt,tilt2; float h,h2; vec4 r; }; // i 是块号，lo、hi 是两头缝的位置，wl、wh 是缝的宽窄
// 第 i 条缝的位置和宽窄（0 是没有）。偶数条里有一半从上到下贯通，别的每层各错各的；奇数条时有时无，块就有大有小
vec2 seam(int i,int ax,int bed){ uint n=mash(i,ax,-7); vec4 g=four(n), b=four(again(n^uint(bed)*0xd8163841u)); float odd=float(i&1), thru=ax==1?1.:(1.-odd)*step(.5,g.y);
    vec2 a=ax==1?vec2(.66*g.x,(.6+g.z)*(1.-odd*step(g.y,.42))):mix(vec2(.3*g.x+.36*b.x,(.5+b.z)*(1.-odd*step(b.y,.45))),vec2(.2+.26*g.x,2.2+2.*g.z),thru); return vec2(float(i)+a.x,a.y); }
// 找 q 落在哪一块。ax=1 全找；跨过一道竖缝时层没变，只重找那一个方向。写成一个循环是为了编译快：展开着写 FXC 要编二十几秒
void find(inout Cell c,vec3 q,int ax){
    for(int k=0;k<3;k++){ int x=k==0?1:k==1?0:2; if(ax!=1&&x!=ax) continue; float u=at(UNIT,x), p=at(q,x)/u; int b=x==1?0:c.i.y, i=int(floor(p*.5))*2; if(p<seam(i,x,b).x) i-=2;
        vec2 s0=seam(i,x,b), s1=seam(i+1,x,b), s2=seam(i+2,x,b); if(s1.y>0.){ if(p<s1.x) s2=s1; else { s0=s1; i++; } }
        c.i=ivec3(x==0?i:c.i.x,x==1?i:c.i.y,x==2?i:c.i.z); c.lo=put(c.lo,x,s0.x*u); c.hi=put(c.hi,x,s2.x*u); c.wl=put(c.wl,x,s0.y); c.wh=put(c.wh,x,s2.y); }
    ivec3 i=c.i, k=i>>1; uint n=mash(i.x*31+i.z,i.y,11), m=mash(k.x*57+k.z,k.y,15); c.r=four(n); n=again(n); vec4 t=four(n), e=four(again(n)), g=four(m), u=four(again(m)), col=four(mash(k.x,k.z,14));
    // 八块一组，同组里一半的块齐平（只剩一道细缝），另一半才进退：大面和碎块掺着来，不像砌的砖
    float thick=c.hi.y-c.lo.y, own=step(.6,t.w); vec3 lean=(u.xyz-vec3(.5,.42,.5))*vec3(.13,.1,.13);
    c.tilt=lean+own*(t.xyz-vec3(.5,.42,.5))*vec3(.2,.16,.2);
    c.h=clamp(-.17+.42*(col.y-.5)+.16*(g.x-.5)+own*(.4*(c.r.x-.58))-(c.r.y<.07?.22+c.r.z*.34:0.)*smoothstep(1.3,2.4,min(thick,min(c.hi.x-c.lo.x,c.hi.z-c.lo.z)))-.24*(1.-smoothstep(.7,1.6,thick))+dot(lean,.5*(c.lo+c.hi)-(vec3(k)*2.+1.)*UNIT),-.8,.2);
    // 六成的块崩掉一角，露出一个斜的断面
    c.tilt2=c.tilt+(e.xyz-.5)*vec3(1.1,.9,1.1); c.h2=c.h+(e.w<.62?.12+.45*c.r.w:9.); }
float face(Cell c,vec3 q){ vec3 d=q-.5*(c.lo+c.hi); return clamp(min(c.h+dot(c.tilt,d),c.h2+dot(c.tilt2,d)),-LOW,TOP); }
// 三维的噪声图，比现算便宜得多
uniform highp sampler3D tJit;
vec4 jit(vec3 p){ return textureLod(tJit,p/32.,0.); }
vec3 frame(vec3 P,out vec4 big){ big=jit(P*vec3(.23,.12,.23)); return toJ(beds(P))+(big.xyz-.5)*vec3(.9,.36,.9)+(jit(P*.61+9.).xyz-.5)*vec3(.3,.16,.3); }
float cliff(vec3 N){ return 1.-smoothstep(.42,.76,abs(N.y)); }
`;
const crag = /* glsl */`
uniform sampler2D tCrag;
// 层面随山势起伏，不会一条水平线拉到底
vec3 beds(vec3 P){ P.y+=1.9*sin(P.x*.037+P.z*.029)+.7*sin(P.x*.113-P.z*.087); return P; }
`;
const vert = crag+blocks+/* glsl */`
uniform float uRim;
#ifdef NEAR_ROCK
in vec4 a0,a1,b0,b1,c0,c1;
#endif
in vec2 relief;
out vec2 vRelief; out float vH;
void vtx(out vec3 P,out vec3 Q,out vec3 N){
    #ifdef NEAR_ROCK
        // 镜头周围的山面细分后按块顶出高低，边上收回到零，和外面的山面接上
        vec3 k=position;
        P=a0.xyz*k.x+b0.xyz*k.y+c0.xyz*k.z; N=normalize(a1.xyz*k.x+b1.xyz*k.y+c1.xyz*k.z);
        vRelief=vec2(a0.w,a1.w)*k.x+vec2(b0.w,b1.w)*k.y+vec2(c0.w,c1.w)*k.z;
        float rim=smoothstep(uRim,uRim*.7,length(P-uCam))*cliff(N);
        #ifdef BACKING
            vH=-1.15*rim-.02; // 衬在后面的一层，细分缝里漏出来的也是石头
        #else
            vec4 big; vec3 q=frame(P,big); Cell c; find(c,q,1); vH=face(c,q)*rim+.012;
        #endif
        P+=N*vH; Q=P; return;
    #endif
    mat4 m=modelMatrix;
    vec3 local=position;
    #ifdef USE_INSTANCING
        // 最外层连成山脊：平顶收成尖峰。近的一圈和谷里的山同一个样子，不动。
        m=m*instanceMatrix;
        float top=smoothstep(115.,461.,position.y)*smoothstep(5900.,6700.,length(m[3].xz));
        local.xz*=1.-.38*top;
        local.y-=.46*length(position.xz)*top;
    #endif
    P=(m*vec4(local,1.)).xyz; Q=P;
    vec3 scales=vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz));
    N=normalize(mat3(m)*(normal/scales));
    vRelief=relief; vH=0.;
}`;
// 镜头周围这一圈换成细分的那张，原来的面挖掉
const cut = /* glsl */`uniform float uRim; bool cut(){ return distance(vP,uCam)<uRim; }`;
const frag = crag+blocks+/* glsl */`
uniform sampler2D tSlabs,tGrain,tKarst,tFace,tSand; uniform vec3 uWind; uniform float uSun;
in vec2 vRelief; in float vH;
// 投影坡度在同一世界基底相加，不在投影交界处翻转切线。
vec2 stone(sampler2D tex,vec3 P,vec3 w,inout vec3 slope,float strength,float blur){
    vec4 a=texture(tex,P.zy,blur),b=texture(tex,P.xz,blur),c=texture(tex,P.xy,blur);
    slope+=strength*(vec3(0.,a.gr-.5)*w.x+vec3(b.r-.5,0.,b.g-.5)*w.y+vec3(c.rg-.5,0.)*w.z);
    return a.ba*w.x+b.ba*w.y+c.ba*w.z;
}
struct Near{ vec3 N; float ao,dark,fresh,cav,tone,lich,crack,ledge,wear,dust; vec2 r; vec4 big,mid,fine; float flow,iron; };
// 沿一条线走出这块要多远、撞的是哪一面缝
float leave(Cell c,vec3 q,vec3 d,out int ax){ vec3 t=(mix(c.lo,c.hi,step(0.,d))-q)/(d+vec3(lessThan(abs(d),vec3(1e-5)))*1e-5); ax=t.x<t.y?(t.x<t.z?0:2):(t.y<t.z?1:2); return max(min(t.x,min(t.y,t.z)),0.); }
// 这里只能用 textureLod：带自动级别的采样进了循环，ANGLE 会把外层的 if 全摊平，远处也得白算一遍近处
float moonlit(vec3 P){ int c=distance(P,uShC[1].xyz)<uShC[1].w*.94?1:2; vec3 q=(uShM[c]*vec4(P,1.)).xyz; return textureLod(uShadow,vec3(clamp(q.xy,.001,.999)*.5+TILE[c],q.z),0.); }
// 眼下最亮的那盏灯和它占的分量：月、日、龙眼，或者飞过身边的剑光
vec4 strongest(vec3 P,vec3 N,float away){
    vec4 b=vec4(uKeyDir,0.); float key=lum(uKeyCol)*sat(dot(N,uKeyDir)+.1), all=lum(uAmbHor)*3.+1e-3; if(key>0.) key*=moonlit(P+N*.6); b.w=key; all+=key;
    if(uEyeP.z>0.){ float k=eyeCone(P); if(k>.02){ vec3 L=normalize(uEyePos-P); k*=lum(uEyeCol)*.46*sat(dot(N,L)+.1); all+=k; if(k>b.w) b=vec4(L,k); } }
    if(away<34.) for(int i=0;i<8;i++){ if(uPt[i].w<=0.) continue; vec3 v=uPt[i].xyz-P; float d2=dot(v,v),R=uPt[i].w*uPt[i].w,f=sat(1.-d2*d2/(R*R)); if(f<=0.) continue; v/=sqrt(d2); f=lum(uPtC[i])*f*f/(d2/R*24.+1.)*sat(dot(N,v)+.1); all+=f; if(f>b.w) b=vec4(v,f); }
    b.w/=all; return b;
}
Near nearRock(vec3 P,vec3 Nw,vec3 Vw,float z0,float away,float K,float A,vec3 px,vec3 py,vec3 L,float lit,float turn){
    Near o; vec3 N=toJ(Nw), D=-toJ(Vw), q=frame(P,o.big); float pix=away*.0009;
    // 缝边崩得参差
    o.mid=jit(P*2.6); o.fine=jit(P*8.7); q+=((o.mid.xyz-.5)*.17+(o.fine.zxy-.5)*.065)*A; vec3 sway=q-toJ(P); // 贴图坐标不跟着抖，纹理才不会扭
    float dz=min(dot(D,N),-.07), back=min((TOP*A-z0)/-dz,1.5), z=z0-dz*back; q-=D*back;
    int ax=-1, wall=-1; Cell c; float f=0.; bool fresh=false, roof=false;
    for(int i=0;i<5;i++){ find(c,q,i>0?ax:1); f=face(c,q)*A; if(i>0&&z<f){ wall=ax; break; }
        float t=leave(c,q,D,ax); vec3 d=q-.5*(c.lo+c.hi); float f1=(c.h+dot(c.tilt,d))*A, f2=(c.h2+dot(c.tilt2,d))*A, k1=dot(c.tilt,D)*A-dz, k2=dot(c.tilt2,D)*A-dz, s1=k1>1e-4?(z-f1)/k1:z<f1?-1.:1e9, s2=k2>1e-4?(z-f2)/k2:z<f2?-1.:1e9, s=max(s1,s2); if(s<=t){ fresh=s2>s1; s=max(s,0.); q+=D*s; z+=dz*s; f=z; break; }
        q=put(q+D*t,ax,at(D,ax)>0.?at(c.hi,ax)+.002:at(c.lo,ax)-.002); z+=dz*t; } // 过了缝要实实在在站到那边，不然掠着缝走会原地打转
    vec3 Y=vec3(0.,1.,0.), T, B, n; o.crack=o.ledge=o.wear=o.fresh=0.; o.ao=1.; 
    if(wall<0){
        // 正面：朝向归到十六个方位里的一个，一块就是一个平面；换方位的地方是一道棱
        float ph=atan(N.z,N.x)*2.5465+.5+.7*(c.r.w-.5)+((o.mid.x-.5)*.16+(o.fine.y-.5)*.1+(jit(P*31.).x-.5)*.035)*turn, k=floor(ph)*.3927; roof=abs(N.y)+.1*(o.mid.w-.5)>.72;
        // 两片朝向相接的地方贴图对不上，就当它是一道裂缝
        if(!roof){ float t=(.5-abs(fract(ph)-.5))/max(turn,.004); float wide=.001+.009*o.fine.x; o.crack=max((1.-smoothstep(wide*.5,wide+pix*1.2,t))*min(1.,wide*1.4/pix)*.9,.3*exp(-t/(wide*3.5))); } T=vec3(-sin(k),0.,cos(k)); vec3 flat_=normalize(vec3(cos(k)*sqrt(max(1.-N.y*N.y,0.)),N.y*.7,sin(k)*sqrt(max(1.-N.y*N.y,0.)))); 
        vec3 tl=fresh?c.tilt2:c.tilt; n=normalize(mix(N,flat_,.8*A)-A*(tl-N*dot(tl,N))); o.fresh=fresh?A:0.;
        if(roof){ T=vec3(1.,0.,0.); B=vec3(0.,0.,1.); } else B=Y;
        // 四边：邻块高就挡光，邻块低就是一道崩过的棱
        vec3 S=normalize(cross(Y,N)); float occ=0., own=face(c,q); vec3 bend=vec3(0.);
        for(int i=0;i<4;i++){ vec3 d=i==0?S:i==1?-S:i==2?Y:-Y; int e; float t=leave(c,q,d,e); if(t>1.4) continue; /* 离缝远的地方什么也不受影响，省下一半 */ float nigh=smoothstep(1.4,.9,t); vec3 p=q+d*t; p=put(p,e,at(d,e)>0.?at(c.hi,e)+.01:at(c.lo,e)-.01); Cell m=c; find(m,p,e); float g=(face(m,p)-own)*A*nigh, u=max(g,0.), w=(at(d,e)>0.?at(c.wh,e):at(c.wl,e))*mix(.35,1.,sat(abs(g)*12.));
            occ+=sat(g*2.4)*exp(-t/(.12+u))*(i==2?1.15:.8); float lip=sat(-g*7.)*exp(-t/.05); o.wear=max(o.wear,lip); bend+=d*(lip*1.1-.5*sat(g*6.)*exp(-t/.06));
            float wide=w*.011; o.crack=max(o.crack,(1.-smoothstep(wide,wide*1.6+pix*1.2,t))*min(1.,wide*2./pix)); o.crack=max(o.crack,.42*exp(-t/(wide*4.)));
            if(i==3) o.ledge=sat(g*4.+.25)*exp(-t/(.07+u*.5))*A; }
        o.crack*=A; bend*=A; n=normalize(n+bend); o.ao=exp(-1.5*occ)*(1.-.8*o.crack);
    } else {
        // 断口：顺着缝的平面
        n=put(vec3(0.),wall,-sign(at(D,wall))); T=wall==0?vec3(0.,0.,1.):vec3(1.,0.,0.); B=wall==1?vec3(0.,0.,1.):Y; float deep=(face(c,q)*A-z); o.ao=1./(1.+2.2*deep*(wall==1&&n.y<0.?2.2:1.)); o.ledge=wall==1&&n.y>0.?1.:0.;
    }
    // 细部：每块用图里不同的一处，不会看出重复
    q-=sway; vec3 mid_=q-.5*(c.lo+c.hi); vec2 uv=vec2(dot(mid_,T),dot(mid_,B)), sg=vec2(fract(c.r.x*37.)>.5?1.:-1.,fract(c.r.w*41.)>.5?1.:-1.), off=c.r.zw*7.31+c.r.yx*3.7; vec2 gx=vec2(dot(px,T),dot(px,B)), gy=vec2(dot(py,T),dot(py,B));
    float grow=roof?${(.42/SLAB).toFixed(4)}:${(1/SLAB).toFixed(4)}; // 山顶上放大一倍多，成一块块的石坪
    vec3 v=-D; float vn_=max(dot(v,n),.22); vec2 vt=vec2(dot(v,T),dot(v,B))/vn_;
    #define SLAB(u) ((u)*sg*grow+off)
    if(wall>=0){ float dn=min(dot(D,n),-.12); px-=D*(dot(px,n)/dn); py-=D*(dot(py,n)/dn); gx=vec2(dot(px,T),dot(px,B)); gy=vec2(dot(py,T),dot(py,B)); } // 断口立着，邻像素差多远要按断口这个面算，按山面算会取错级别
    // 擦着看的面不挖深，挖了会拉成一道道毛
    float deepK=(1.-smoothstep(9.,20.,away))*smoothstep(.2,.6,dot(v,n)); vec2 steep=vec2(0.); float at_=0.;
    if(deepK>0.){ float lod=max(log2(pix*${(2048/SLAB).toFixed(1)})-.5,0.), h=.09, s=h/5.; vec2 st=vt*s*deepK; uv+=vt*h*.5*deepK; at_=h*.5; float gap; for(int i=0;i<6;i++){ gap=at_-(textureLod(tFace,SLAB(uv),lod).b-.5)*.3125; if(gap<0.) break; at_-=s; uv-=st; }
        for(int i=0;i<4;i++){ s*=.5; st*=.5; float k=gap<0.?1.:-1.; at_+=s*k; uv+=st*k; gap=at_-(textureLod(tFace,SLAB(uv),lod).b-.5)*.3125; } steep=st*3.*smoothstep(.0008,.004,abs(gap)); } // 对半再找四次；还对不上的是直上直下的陡沿，取图放宽些，不然叠出一层层条纹
    vec4 a=textureGrad(tFace,SLAB(uv),(gx*.7+steep)*grow,(gy*.7+vec2(-steep.y,steep.x))*grow); vec2 sl=(a.rg-.5)*sg/.18; o.cav=a.a; o.tone=.5; o.lich=0.;
    float mic=1.-smoothstep(6.,16.,away); { vec4 m=textureGrad(tSand,(uv+vec2(1.,-.6)*at_*deepK)/${SAND.toFixed(2)}+off,gx/${SAND.toFixed(2)},gy/${SAND.toFixed(2)}); sl+=(m.rg-.5)/.3*mic*1.35; o.tone=mix(.5,m.a,.35+1.05*mic); o.lich=m.b; }
    o.N=normalize(n+(T*sl.x+(B-n*dot(B,n))*sl.y)*mix(.8*K,1.,A)); o.dust=n.y; o.r=c.r.xw;
    // 三维采样不便宜，几张噪声都在这里取齐，外面只混
    { vec3 G=P+(o.mid.xyz-.5)*vec3(.3,1.2,.3); o.flow=jit(G*vec3(2.7,.1,2.7)).x*.5+jit(G*vec3(11.,.3,11.)).y*.36+o.fine.w*.18; o.iron=smoothstep(.42,.72,jit(P*vec3(.13,.7,.13)+c.r.w*.6).w*.75+o.mid.w*.3)*.65; }
    // 掠射光：先看邻块挡不挡，再看石面上的茬口
    o.dark=0.; float dl=dot(L,N), nl=dot(L,n); L=toJ(L);
    dl=dot(L,N); nl=dot(L,n); if(lit>.02&&nl>0.){
        vec3 p=q+sway; float h=z+.004; if(wall>=0){ p-=D*.01; h-=dz*.01; }
        int e=1; for(int i=0;i<4;i++){ if(i>0||wall>=0) find(c,p,e); if(i>0){ float k=face(c,p)*A-h; if(k>0.){ o.dark=smoothstep(0.,.05,k); break; } } float t=leave(c,p,L,e); p=put(p+L*t,e,at(L,e)>0.?at(c.hi,e)+.002:at(c.lo,e)-.002); h+=dl*t; if(h>TOP*A) break; }
        float rk=1.-smoothstep(16.,28.,away); if(rk>0.){ vec2 lt=vec2(dot(L,T),dot(L,B)); float len=max(length(lt),1e-3), rise=nl/len, oc=0., j0=ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.)), lod=max(log2(pix*${(2048/SLAB).toFixed(1)}),0.); lt/=len; float h0=textureLod(tFace,SLAB(uv),lod).b*.3125;
        for(int i=0;i<5;i++){ float d=.012*exp2(float(i)+j0); oc=max(oc,(textureLod(tFace,SLAB(uv+lt*d),lod).b*.3125-h0-d*rise)/(.006+d*.12)); }
        o.dark=max(o.dark,sat(oc)*rk*smoothstep(0.,.3,nl)); }
        o.dark*=lit; }
    return o;
}
void shade(inout Surf s){
    vec3 P=s.P; float away=length(P-uCam);
    float bold=1.-smoothstep(60.,150.,away);
    #ifdef CLOSE
        float near=1.-smoothstep(34.,56.,away);
    #else
        const float near=0.; // 远处的山不背这份代码
    #endif
    vec3 px=toJ(dFdx(P)), py=toJ(dFdy(P));
    vec3 facet=normalize(cross(dFdx(P),dFdy(P)));
    vec3 N=normalize(mix(s.N,facet,.18*(1.-bold)));
    float ao=vRelief.x, edge=vRelief.y-.5;
    vec3 w=N*N; w*=w; w/=w.x+w.y+w.z;
    vec3 bump=vec3(0.);
    { float flat_=1.-.86*smoothstep(.5,.82,N.y); bold*=flat_; } // 岩层只露在崖面上，山顶是土和苔
    vec2 block=stone(tSlabs,P/56.,w,bump,5.6*(1.-.45*bold),0.); float farK=1.-near;
    float cavity=.62; vec3 B=beds(P);
    if(bold>0.&&farK>0.) cavity=mix(cavity,stone(tCrag,B/31.+.37,w,bump,4.4*bold,0.).y,bold*.8);
    float nearK=1.-smoothstep(60.,240.,away);
    vec2 detail=vec2(.5);
    if(nearK>0.&&farK>0.) detail=mix(detail,stone(tGrain,P/8.2,w,bump,nearK*4.55,0.),nearK);
    vec3 nx=dFdx(s.N), ny=dFdy(s.N); float turn=2.5465*max(abs(s.N.x*nx.z-s.N.z*nx.x)/max(length(px),1e-5),abs(s.N.x*ny.z-s.N.z*ny.x)/max(length(py),1e-5))/max(dot(s.N.xz,s.N.xz),.05); // 山面每米转过几个方位
    Near n; float A=near*cliff(s.N); if(near>0.){ vec4 L=strongest(P,s.N,away); n=nearRock(P,normalize(s.N),s.V,vH,away,near,A,px,py,L.xyz,L.w,min(turn,3.)); cavity=mix(cavity,n.cav,near); detail=mix(detail,vec2(n.tone,.5),near); block=mix(block,.5+(block-.5)*.5+vec2(.12*(n.r.x-.5),0.),near); }
    vec2 rainX=texture(tKarst,P.zy/vec2(91.,133.)).rg;
    vec2 rainZ=texture(tKarst,P.xy/vec2(103.,141.)).rg;
    vec2 rain=rainX*w.x+rainZ*w.z+texture(tKarst,P.xz/vec2(46.,59.)).rg*w.y;
    if(near>0.) rain=mix(rain,vec2(.56,.5)+(rain-vec2(.56,.5))*.55,near*smoothstep(30.,9.,away)); // 贴近了这张图是糊的，只留个大概
    vec2 seams=texture(tSlabs,vec2(P.x*.81+P.z*.59,P.y*.48)/345.).ba;
    vec2 wash=texture(tGrain,vec2(P.z*.85-P.x*.52,P.y*.33)/157.).ba;
    float moisture=wash.g*.42+block.g*.32+(.95-rain.x)*.26;
    float stain=smoothstep(.38,.68,moisture);
    float lichen=smoothstep(.59,.78,rain.y+.55*(block.g-.5)+.87*(detail.r-.5));
    float streak=0.;
    if(near>0.){
        // 水痕从层缝里渗出来往下淌，窄、直、断断续续；石衣一团团，青灰的多，锈黄的少
        float m=n.big.w; streak=smoothstep(.52,.72,n.flow+.62*(m-.5)+.35*(rain.g-.5)+.2*(n.cav-.62)-.03)*(1.-.8*n.fresh)*near;
        stain=mix(stain,sat(stain*.5+streak*.9),near); lichen=mix(lichen,sat(n.lich*smoothstep(.5,.72,m+.5*(rain.y-.5))*(1.-.7*n.fresh)*1.1),near);
    }
    float value=1.+1.53*(block.r-.5)+1.52*(detail.r-.5)+.81*(seams.r-.5)+.56*(wash.r-.5)+edge*.62;
    vec3 base=mix(vec3(.398,.405,.4),vec3(.142,.14,.148),stain);
    if(near>0.){ // 含铁的块发黄发红，新崩的断面浅而暖
        vec3 iron=mix(vec3(1.),mix(vec3(1.13,1.,.83),vec3(1.12,.93,.86),n.big.z),n.iron); base*=mix(vec3(1.),iron*(.93+.14*n.r.y)*mix(vec3(1.),vec3(1.2,1.12,1.),n.fresh*(1.-stain)),near); }
    // 天亮时颜色从朝阳的山头往下洇开；front 是洇到一半的那道金边
    float spring=0., front=0., gold=0.;
    if(uSpring>0.){
        float late=.5-.5*clamp(dot(P.xz,normalize(uKeyDir.xz+1e-4))/2600.,-1.,1.);
        late=late*.42+.38*(1.-sat(P.y/460.))+.3*(wash.g-.5)+.24*(rain.g-.5);
        spring=smoothstep(0.,.12,uSpring*1.24-late-.06);
        front=spring*(1.-spring)*4.;
        // 山头石青，山腰石绿，脚下露赭石；大块换色，边缘顺着水痕洇
        float big=vnoise(P*vec3(.0061,.0036,.0061)+7.), rib=vnoise(P*vec3(.031,.0052,.031)+11.);
        float rise=P.y/330.+1.5*(big-.5)+.55*(rib-.5)+.34*(seams.g-.5)+.3*(wash.g-.5);
        float cover=smoothstep(-.3,.24,rise+.4*(rain.g-.5)-.12*sat(edge))*(.72+.28*smoothstep(.25,.6,rain.r));
        vec3 azure=mix(vec3(.016,.108,.262),vec3(.085,.315,.485),rain.r), jade=mix(vec3(.016,.178,.122),vec3(.098,.415,.262),rain.r);
        vec3 ochre=mix(vec3(.3,.268,.208),vec3(.1,.098,.092),stain);
        vec3 pigment=mix(jade,azure,smoothstep(.5,.92,rise))*mix(1.2,.62,stain*.8);
        // 近看：棱上颜料磨掉露出石头，凹处颜料积得厚
        if(near>0.) cover*=mix(1.,1.08-.95*smoothstep(.6,.84,cavity+.35*(detail.r-.5)+.22*(rib-.5)+.2*n.wear),near);
        pigment=mix(pigment,vec3(dot(pigment,vec3(.2126,.7152,.0722))),.14);
        base=mix(base,mix(ochre,pigment,cover*.94),spring);
        gold=smoothstep(.1,.36,edge+.16*(detail.r-.5))*(.3+.7*block.r)*spring*smoothstep(-.1,.55,dot(N,uKeyDir));
        base=mix(base,vec3(.86,.56,.2),gold*.42);
    }
    float soil=smoothstep(.22,.62,N.y+.55*(moisture-.5)+.39*(block.r-.5));
    float roots=smoothstep(.36,.59,block.g*.47+rain.y*.53+.46*(detail.r-.5));
    float moss=0.; if(near>0.){ float wet=smoothstep(.34,.66,rain.y+.5*(moisture-.5)+.35*(n.mid.x-.5)); moss=near*wet*sat(1.25*n.ledge+.9*n.crack+smoothstep(.3,.8,n.dust)*1.1)*smoothstep(.95,.35,n.cav+.3*(n.tone-.5)); }
    moss=max(moss,(near>0.?mix(1.,smoothstep(1.,.35,n.cav+.6*(n.tone-.5)),A):1.)*sat(soil*(.24+.73*roots)+stain*lichen*.91+sat(.81-ao)*.52*(1.-.7*near)));
    vec3 growth=mix(vec3(.036,.048,.028),vec3(.042,.128,.043),spring);
    growth*=.65+.66*lichen+.4*rain.y;
    // 岩石结壳从裂缝边缘蔓延，苔芯保持湿润，浅色灰绿地衣盖住边缘。
    float crust=smoothstep(.68,.81,detail.g*.62+rain.g*.45+(block.r-.5)*.4)*nearK; if(near>0.) crust=mix(crust,lichen*(.25+.75*cliff(s.N)),near);
    base=mix(base,growth,moss);
    base=mix(base,vec3(.378,.374,.245),crust*.65);
    s.alb=base*clamp(value,.075,1.88)*clamp(.21+1.62*rain.r,.18,1.61);
    s.rough=.85-.26*stain+.12*soil;
    s.N=normalize(N+(bump-N*dot(N,bump))*(1.-.42*soil)); if(near>0.) s.N=normalize(mix(s.N,toW(n.N),near));
    s.ao=(.12+.88*ao*ao)*(.83+.17*ao)*(.72+.28*sat(2.*block.r))*mix(1.,sat(.2+1.3*cavity),bold);
    s.alb*=mix(1.,clamp(.22+1.26*cavity,.2,1.35),bold);
    if(near>0.){ s.ao*=mix(1.,n.ao,near); s.alb*=mix(1.,1.12*(.5+.5*n.ao)*(1.-.6*n.crack)*(1.-.85*n.dark),near); }
    s.emi+=vec3(1.5,.72,.2)*front*front*(.12+.88*rain.g)*(.3+block.r);
    // 红天：靠龙眼那半边天是烧着的，另半边只剩冷紫。山影里照不到目光，棱和块全靠这一暖一冷分出来
    float red=uEyeP.z*sat((uEyeCol.r-4.)*.25);
    if(red>0.){
        vec3 e=uEyePos-P; e.y=length(e.xz)*.16; e=normalize(e); vec3 c=normalize(vec3(e.z*.75-e.x*.5,.7,-e.x*.75-e.z*.5)); float a=sat(dot(s.N,e)*.6+.4), b=sat(dot(s.N,c));
        s.emi+=s.alb*s.ao*red*(vec3(.27,.078,.026)*a*a+vec3(.040,.044,.092)*b*b);
        s.ao*=1.-.35*red;
    }
    // 雪：凸台积厚，岩面的细棱挂霜，迎风墙结一层，背风面和缝里露出黑石头
    if(uSnow>0.){
        vec2 wind=normalize(uWind.xz+1e-4);
        float gale=-dot(N.xz,wind), lay=max(s.N.y,N.y*near)*.62+N.y*.62+.3*(block.r-.5)+.36*(detail.r-.5);
        float rime=smoothstep(.15,.95,gale)*(.18+.95*smoothstep(.42,.62,rain.r+.5*(block.r-.5)));
        // 岩层的搁板成条积雪，远看也有横一道竖一道的骨架
        float shelf=vnoise(vec3(P.x*.021,P.y*.085+.4*block.r,P.z*.021))*.62+vnoise(P*vec3(.055,.024,.055)+5.)*.5+.3*(rain.r-.5)+.5*N.y;
        shelf=smoothstep(.6,.74,shelf)*.86;
        float k=max(max(smoothstep(.62-.42*uSnow,.86-.4*uSnow,lay+.13*edge),shelf*uSnow),rime*.8*uSnow)*sat(uSnow*2.5);
        // 近处：每道台阶上积一条，层理和茬口的小棱上挂霜；竖面上雪先塞进裂缝和坑里，迎风的结成一片也还透着石头的茬
        if(near>0.){ float j=n.mid.y-.5, j2=n.fine.y-.5; k=mix(k,max(smoothstep(.26,.8,k*.78+1.1*(.6-n.cav)+.9*n.crack+.5*j+.4*j2+.3*(n.tone-.5)),max(smoothstep(.2,.5,n.ledge*1.25+.5*j+.2*j2),max(smoothstep(.45,.8,n.dust+.3*j2),.85*smoothstep(.3,.62,n.N.y-.15*n.dust+.35*j+.25*j2)))*sat(uSnow*2.)),near); }
        k*=smoothstep(.12,.55,ao+.35*max(N.y,0.));
        float lee=sat(.5-.62*gale-.35*N.y)*sat(1.25-ao*.55);
        s.alb*=mix(1.,.5,uSnow*(1.-.4*max(gale,0.)));
        s.alb=mix(s.alb,mix(vec3(.9,.93,.97),vec3(.56,.74,.98),lee),k);
        s.rough=mix(s.rough,.66,k); s.ao=mix(s.ao,sqrt(s.ao),k*.6); s.N=normalize(mix(s.N,N,k*.45));
    }
    // 天亮后的背光面：朝日出那半边天的石面收着暖光，另一半沉下去，云海从下往上返一层粉；对着太阳看，棱边透一道金
    if(uSun>0.){
        float wrap=.5+.5*dot(s.N,normalize(vec3(uKeyDir.x,.22,uKeyDir.z))); wrap*=wrap;
        s.emi+=uSun*s.ao*(s.alb*(uSkyHor*(.62*wrap)+uKeyCol*.05*sat(.5-.6*s.N.y)*exp(-max(P.y,0.)/240.))
            +uKeyCol*(.05*pow(1.-sat(dot(s.N,s.V)),4.)*pow(sat(-dot(s.V,uKeyDir)),4.)));
        s.ao*=1.-uSun*.42*(1.-wrap);
    }
    // 越远越淡，山脚先没进云气
    float haze=1.-exp(-max(away-2600.,0.)*.000105*(1.+1.7*exp(-max(P.y,0.)/110.)));
    s.alb*=1.-haze; s.emi=mix(s.emi,fogColor(-s.V)*.82,haze);
}`;

function unpack(T, raw, meta) {
    let cursor = 0;
    function read(Type, n) {
        const a = new Type(raw, cursor, n);
        cursor = (cursor + a.byteLength + 3) & ~3;
        return a;
    }
    return meta.map(({ lo, span, lod, plants, top }) => {
        const geos = lod.map(([nv, ni]) => {
            const g = new T.BufferGeometry();
            const v = read(Uint16Array, nv * 3), p = new Float32Array(v.length);
            for (let i = 0; i < p.length; i++) p[i] = lo[i % 3] + span[i % 3] * v[i] / 65535;
            g.setAttribute('position', new T.BufferAttribute(p, 3));
            g.setAttribute('normal', new T.BufferAttribute(read(Int8Array, nv * 3), 3, true));
            g.setAttribute('relief', new T.BufferAttribute(read(Uint8Array, nv * 2), 2, true));
            g.setIndex(new T.BufferAttribute(read(nv > 65535 ? Uint32Array : Uint16Array, ni), 1));
            g.computeBoundingBox(); g.computeBoundingSphere();
            return g;
        });
        const seeds=plants.map(n=>({
            count:n, position:read(Uint16Array,n*3), normal:read(Int8Array,n*3), size:read(Uint8Array,n)
        }));
        return { geos, seeds, lo, span, top, tree: buildTree(geos[0]) };
    });
}

// 面已按最长轴中位数递归重排。只存一份原型树，叶节点直接索引渲染网格。
function buildTree(g) {
    const v = g.attributes.position.array, ix = g.index.array;
    const count = ix.length / 3, depth = Math.ceil(Math.log2(count / 12));
    const nodes = new Float32Array((2 << depth) * 6);
    function build(i, a, b) {
        const k = i * 6;
        if (b - a > 12) {
            const m = (a + b) >> 1;
            build(i * 2, a, m); build(i * 2 + 1, m, b);
            for (let j = 0; j < 3; j++) {
                nodes[k + j] = Math.min(nodes[2 * k + j], nodes[2 * k + 6 + j]);
                nodes[k + j + 3] = Math.max(nodes[2 * k + 3 + j], nodes[2 * k + 9 + j]);
            }
        } else {
            let x = Infinity, y = Infinity, z = Infinity, X = -Infinity, Y = -Infinity, Z = -Infinity;
            for (let j = a * 3; j < b * 3; j++) {
                const u = ix[j] * 3;
                x = Math.min(x, v[u]); y = Math.min(y, v[u + 1]); z = Math.min(z, v[u + 2]);
                X = Math.max(X, v[u]); Y = Math.max(Y, v[u + 1]); Z = Math.max(Z, v[u + 2]);
            }
            nodes[k] = x; nodes[k+1] = y; nodes[k+2] = z; nodes[k+3] = X; nodes[k+4] = Y; nodes[k+5] = Z;
        }
    }
    build(1, 0, count);
    return { v, ix, count, nodes };
}

const noise3=(()=>{ const d=new Uint8Array(32**3*4); let s=20260; for (let i=0;i<d.length;i++) { s=Math.imul(s^s>>>15,0x2c1b3c6d)+0x9e3779b9|0; d[i]=(s^s>>>13)>>>24; } return d; })();
function jitter(T) { const t=new T.Data3DTexture(noise3,32,32,32); t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping; t.minFilter=t.magFilter=T.LinearFilter; t.needsUpdate=true; return t; }
// blocks 里 frame/find/face 的同一套算式，给种在崖上的草木用：石面凹进去多少，根就跟进去多少，不然树悬在空中。改了那边这里要跟着改
const carve=(()=>{
    const U=[3.3,2.9,3.9], {imul,floor,sin,min,max}=Math, ss=(a,b,x)=>{ x=min(1,max(0,(x-a)/(b-a))); return x*x*(3-2*x); };
    const mash=(a,b,c)=>{ let n=imul(a,0x8da6b343)^imul(b,0xd8163841)^imul(c,0xcb1ab31f); n^=n>>>13; n=imul(n,0x5bd1e995); n^=n>>>15; n=imul(n,0x27d4eb2f); return n^n>>>14; };
    const again=n=>{ n=imul(n,0x9e3779b1)+0x7f4a7c15|0; return n^n>>>15; }, f=(n,k)=>(n>>>8*k&255)/255;
    const jit=(x,y,z,out)=>{ x-=.5; y-=.5; z-=.5; const X=floor(x), Y=floor(y), Z=floor(z); x-=X; y-=Y; z-=Z; out[0]=out[1]=out[2]=0;
        for (let i=0;i<8;i++) { const w=(i&1?x:1-x)*(i&2?y:1-y)*(i&4?z:1-z)/255, o=((X+(i&1)&31)+(Y+(i>>1&1)&31)*32+(Z+(i>>2)&31)*1024)*4; out[0]+=w*noise3[o]; out[1]+=w*noise3[o+1]; out[2]+=w*noise3[o+2]; } return out; };
    let at=0, on=0; const seam=(i,ax,bed)=>{ const n=mash(i,ax,-7), odd=i&1; if (ax===1) { at=i+.66*f(n,0); on=!(odd&&f(n,1)<=.42); return; }
        if (!odd&&f(n,1)>=.5) { at=i+.2+.26*f(n,0); on=true; return; } const b=again(n^imul(bed,0xd8163841)); at=i+.3*f(n,0)+.36*f(b,0); on=!(odd&&f(b,1)<=.45); };
    const a=[0,0,0], b=[0,0,0], I=[0,0,0], lo=[0,0,0], hi=[0,0,0], q=[0,0,0];
    return (x,y,z,ny)=>{
        const k=1-ss(.42,.76,Math.abs(ny)); if (k===0) return 0; jit(x*.23,y*.12,z*.23,a); jit(x*.61+9,y*.61+9,z*.61+9,b);
        q[0]=.9131*x+.4078*z+(a[0]-.5)*.9+(b[0]-.5)*.3; q[1]=y+1.9*sin(x*.037+z*.029)+.7*sin(x*.113-z*.087)+(a[1]-.5)*.36+(b[1]-.5)*.16; q[2]=.9131*z-.4078*x+(a[2]-.5)*.9+(b[2]-.5)*.3;
        for (const c of [1,0,2]) { const p=q[c]/U[c], bed=c===1?0:I[1]; let i=floor(p*.5)*2; seam(i,c,bed); if (p<at) { i-=2; seam(i,c,bed); } let l=at; seam(i+2,c,bed); let h=at; seam(i+1,c,bed); if (on) { if (p<at) h=at; else { l=at; i++; } } I[c]=i; lo[c]=l*U[c]; hi[c]=h*U[c]; }
        const [i,j,l]=I, m=mash((i>>1)*57+(l>>1),j>>1,15), u=again(m), n=mash(i*31+l,j,11), t=again(n), e=again(t), col=mash(i>>1,l>>1,14), own=f(t,3)>=.6?1:0, thick=hi[1]-lo[1], mid=c=>.5*(lo[c]+hi[c]);
        const L=[(f(u,0)-.5)*.13,(f(u,1)-.42)*.1,(f(u,2)-.5)*.13], S=[L[0]+own*(f(t,0)-.5)*.2,L[1]+own*(f(t,1)-.42)*.16,L[2]+own*(f(t,2)-.5)*.2], E=[(f(e,0)-.5)*1.1,(f(e,1)-.5)*.9,(f(e,2)-.5)*1.1];
        let h=-.17+.42*(f(col,1)-.5)+.16*(f(m,0)-.5)+own*.4*(f(n,0)-.58)-(f(n,1)<.07?.22+f(n,2)*.34:0)*ss(1.3,2.4,min(thick,hi[0]-lo[0],hi[2]-lo[2]))-.24*(1-ss(.7,1.6,thick)); for (let c=0;c<3;c++) h+=L[c]*(mid(c)-((I[c]>>1)*2+1)*U[c]);
        h=max(-.8,min(.2,h)); let h2=h+(f(e,3)<.62?.12+.45*f(n,3):9); for (let c=0;c<3;c++) { const d=q[c]-mid(c); h+=S[c]*d; h2+=(S[c]+E[c])*d; }
        return k*max(-.95,min(.25,h,h2)); };
})();
async function bakeRock(ctx) {
    const { THREE:T, E }=ctx, r=E.r, tri=new T.BufferGeometry(); tri.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3)); tri.setAttribute('uv',new T.Float32BufferAttribute([0,0,2,0,0,2],2));
    const quad=new T.Mesh(tri), stage=new T.Scene(), eye=new T.OrthographicCamera(), out=[]; quad.frustumCulled=false; stage.add(quad);
    // 下载山体时并行编译。两张图的打包程序相同，第二遍画完再一起释放。
    const jobs=[];
    const run=(frag,un,target)=>{ quad.material=new T.ShaderMaterial({ glslVersion:T.GLSL3, uniforms:{ ...ctx.U, ...un }, vertexShader:'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader:COMMON+frag, depthTest:false, depthWrite:false }); jobs.push({m:quad.material,target,ready:r.compileAsync(stage,eye)}); };
    for (const [micro,size] of [[0,2048],[1,1024]]) {
        const o={ wrapS:T.RepeatWrapping, wrapT:T.RepeatWrapping, minFilter:T.LinearMipmapLinearFilter, magFilter:T.LinearFilter, generateMipmaps:true, depthBuffer:false };
        const raw=new T.WebGLRenderTarget(size,size,{ ...o, type:T.FloatType }), done=new T.WebGLRenderTarget(size,size,{ ...o, type:T.UnsignedByteType, anisotropy:8 });
        run(micro?bakeSand:bakeSlab,{},raw); run(bakePack,{ uMicro:{ value:micro }, uSize:{ value:size }, uSpan:{ value:micro?SAND:SLAB }, tH:{ value:raw.texture } },done); out.push({ value:done.texture });
    }
    for (const {m,target,ready} of jobs) { await ready; quad.material=m; r.setRenderTarget(target); r.render(stage,eye); m.dispose(); }
    r.setRenderTarget(null); for (const {target} of jobs) if (target.texture.type===T.FloatType) target.dispose(); tri.dispose(); return out;
}

// 镜头 30 米内的山面：从包围盒树里捞出三角形，长边对半切到 3.4 米以下（只看边长，邻面切法一致，不裂），
// 每片作为一个实例细分，近的 256 小片、远的 64 小片；背后再衬一层没细分的，接缝漏不了光。切好的叶子留着，下次直接拷。
function closeup(T, pieces, material, backing, rim) {
    const LONG=3.4**2, R=30, W=24, last=new T.Vector3(1e9,0,0), cache=new Map(), group=new T.Group();
    function sheet(SEG,cap,material,data) {
        const grid=[], ix=[], at=(i,j)=>i*(SEG+1)-i*(i-1)/2+j;
        for (let i=0;i<=SEG;i++) for (let j=0;j<=SEG-i;j++) grid.push(1-(i+j)/SEG,i/SEG,j/SEG);
        for (let i=0;i<SEG;i++) for (let j=0;j<SEG-i;j++) { ix.push(at(i,j),at(i+1,j),at(i,j+1)); if (i+j<SEG-1) ix.push(at(i+1,j),at(i+1,j+1),at(i,j+1)); }
        const g=new T.InstancedBufferGeometry(); data||=new T.InstancedInterleavedBuffer(new Float32Array(cap*W),W).setUsage(T.DynamicDrawUsage);
        g.setAttribute('position',new T.Float32BufferAttribute(grid,3)); g.setIndex(ix);
        ['a0','a1','b0','b1','c0','c1'].forEach((n,i)=>g.setAttribute(n,new T.InterleavedBufferAttribute(data,4,i*4)));
        const m=new T.Mesh(g,material); m.frustumCulled=false; m.visible=false; group.add(m); return Object.assign(m,{data,cap,n:0});
    }
    const fine=sheet(16,1500,material), rough=sheet(8,6000,material), back=[fine,rough].map(m=>sheet(1,0,backing,m.data));
    for (const m of [fine,rough]) { m.layers.enable(1); m.layers.enable(2); m.renderOrder=-2; } for (const m of back) m.renderOrder=2;
    let item, eye, reach, full;
    function split(a,b,c,out) {
        const l=(u,v)=>(u[0]-v[0])**2+(u[1]-v[1])**2+(u[2]-v[2])**2, x=l(a,b), y=l(b,c), z=l(c,a);
        if (x<=LONG&&y<=LONG&&z<=LONG) { out.push(...a,...b,...c); return; }
        const m=(u,v)=>u.map((q,i)=>(q+v[i])*.5);
        // 三条边各自决定切不切
        const X=x>LONG&&m(a,b), Y=y>LONG&&m(b,c), Z=z>LONG&&m(c,a), n=!!X+!!Y+!!Z;
        if (n===3) { split(a,X,Z,out); split(X,b,Y,out); split(Z,Y,c,out); split(X,Y,Z,out); }
        else if (n===1) { if (X) { split(a,X,c,out); split(X,b,c,out); } else if (Y) { split(b,Y,a,out); split(Y,c,a,out); } else { split(c,Z,b,out); split(Z,a,b,out); } }
        else if (!X) { split(c,Z,Y,out); split(Z,a,b,out); split(Z,b,Y,out); }
        else if (!Y) { split(a,X,Z,out); split(X,b,c,out); split(X,c,Z,out); }
        else { split(b,Y,X,out); split(Y,c,a,out); split(Y,a,X,out); }
    }
    function leaf(a,b) {
        const m=item, key=m.index*1e6+a; let out=cache.get(key); if (out) return out;
        const {ix}=m.model.tree, {position:P,normal:N,relief:E}=m.model.geos[0].attributes, tri=[]; out=[];
        for (let j=a*3;j<b*3;j++) {
            const i=ix[j], u=P.getX(i), v=P.getZ(i), x=N.getX(i), y=N.getY(i)*m.sx/m.sy, z=N.getZ(i), k=1/Math.hypot(x,y,z);
            tri.push([m.x+m.sx*(u*m.c+v*m.s),m.y+m.sy*P.getY(i),m.z+m.sx*(v*m.c-u*m.s),E.getX(i),(x*m.c+z*m.s)*k,y*k,(z*m.c-x*m.s)*k,E.getY(i)]);
            if (tri.length===3) { split(...tri,out); tri.length=0; }
        }
        out=new Float32Array(out); cache.set(key,out); return out;
    }
    function gather(i,a,b,x,y,z) {
        const v=item.model.tree.nodes, k=i*6, s=item.sx, h=item.sy;
        const dx=Math.max(v[k]*s-x,0,x-v[k+3]*s), dy=Math.max(v[k+1]*h-y,0,y-v[k+4]*h), dz=Math.max(v[k+2]*s-z,0,z-v[k+5]*s);
        if (dx*dx+dy*dy+dz*dz>reach*reach) return;
        if (b-a>12) { const m=(a+b)>>1; gather(i*2,a,m,x,y,z); gather(i*2+1,m,b,x,y,z); return; }
        const q=leaf(a,b), far=(reach+2)**2;
        for (let j=0;j<q.length;j+=W) {
            const d=((q[j]+q[j+8]+q[j+16])/3-eye.x)**2+((q[j+1]+q[j+9]+q[j+17])/3-eye.y)**2+((q[j+2]+q[j+10]+q[j+18])/3-eye.z)**2; if (d>far) continue;
            const m=d<144&&fine.n<fine.cap?fine:rough; if (m.n===m.cap) { full=true; return; }
            const t=m.data.array; for (let c=0,o=m.n*W;c<W;c++) t[o+c]=q[j+c]; m.n++;
        }
    }
    pieces.forEach((m,i)=>{ m.index=i; });
    // 返回这一圈的半径，圈里原来的面不画
    group.userData.follow=p=>{
        if (last.distanceToSquared(p)<4) return; last.copy(p); eye=p; if (cache.size>6000) cache.clear();
        for (let r=R;;r*=.8) { // 装不下就把圈收小一点重来
            full=false; reach=r+2; fine.n=rough.n=0; rim.value=r;
            for (const m of pieces) {
                if (eye.x<m.x0-reach||eye.x>m.x1+reach||eye.y<m.y0-reach||eye.y>m.y1+reach||eye.z<m.z0-reach||eye.z>m.z1+reach) continue;
                item=m; const x=eye.x-m.x, z=eye.z-m.z; gather(1,0,m.model.tree.count,x*m.c-z*m.s,eye.y-m.y,z*m.c+x*m.s); if (full) break;
            }
            if (!full) break;
        }
        [fine,rough].forEach((m,i)=>{ const n=m.n; m.visible=back[i].visible=n>0; m.geometry.instanceCount=back[i].geometry.instanceCount=n; if (n) { m.data.clearUpdateRanges(); m.data.addUpdateRange(0,n*W); m.data.needsUpdate=true; } });
    };
    return group;
}

function queries(T, pieces) {
    const tri = new T.Triangle(), ray = new T.Ray(), p = ray.origin, d = ray.direction;
    const hit = new T.Vector3(), diff = new T.Vector3(), n = new T.Vector3(), best = new T.Vector3();
    let tree, item, scaleY, invX, invY, invZ, limit, signed, found, facing, back; const up = new T.Vector3(0,1,0), nh = new T.Vector3();
    function enter(o, m) {
        item = m; tree = item.model.tree;
        const x = o.x - m.x, z = o.z - m.z;
        p.set(x*m.c-z*m.s, o.y-m.y, z*m.c+x*m.s);
        scaleY = m.sy / m.sx; p.multiplyScalar(1/m.sx);
    }
    function triangle(j) {
        const { v, ix } = tree;
        tri.a.fromArray(v, ix[j] * 3); tri.b.fromArray(v, ix[j+1] * 3); tri.c.fromArray(v, ix[j+2] * 3);
        tri.a.y *= scaleY; tri.b.y *= scaleY; tri.c.y *= scaleY;
    }
    function cast(i, a, b) {
        const v = tree.nodes, k = 6 * i;
        const x = (v[k]-p.x)*invX, X = (v[k+3]-p.x)*invX;
        const y = (v[k+1]*scaleY-p.y)*invY, Y = (v[k+4]*scaleY-p.y)*invY;
        const z = (v[k+2]-p.z)*invZ, Z = (v[k+5]-p.z)*invZ;
        const near = Math.max(0,Math.min(x,X),Math.min(y,Y),Math.min(z,Z));
        if (near > Math.min(limit / item.sx, Math.max(x,X),Math.max(y,Y),Math.max(z,Z))) return;
        if (b - a > 12) {
            const m = (a+b)>>1;
            cast(i*2,a,m); cast(i*2+1,m,b);
        } else for (let j = 3*a; j < 3*b; j+=3) {
            triangle(j);
            if (ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit)) {
                const t=hit.distanceTo(p)*item.sx;
                if (t<=limit) { limit=t; found=true; back=tri.getNormal(nh).dot(d)>0; }
            }
        }
    }
    function trace(o, dir, max = Infinity) {
        limit=max; found=false;
        const inv=1/Math.sqrt(dir.x*dir.x+dir.y*dir.y+dir.z*dir.z);
        const dx=dir.x*inv, dy=dir.y*inv, dz=dir.z*inv;
        for (const m of pieces) {
            const x=m.cx-o.x, y=m.cy-o.y, z=m.cz-o.z;
            const t=Math.max(0,Math.min(limit,x*dx+y*dy+z*dz));
            if ((x-t*dx)**2+(y-t*dy)**2+(z-t*dz)**2 > m.r2) continue;
            enter(o,m);
            d.set(dx*m.c-dz*m.s,dy,dz*m.c+dx*m.s);
            invX=1/(d.x||1e-25); invY=1/(d.y||1e-25); invZ=1/(d.z||1e-25);
            cast(1,0,tree.count);
        }
        return found ? limit : Infinity;
    }
    function box(i) {
        const v=tree.nodes,k=i*6;
        const x=Math.max(v[k]-p.x,0,p.x-v[k+3]), y=Math.max(v[k+1]*scaleY-p.y,0,p.y-v[k+4]*scaleY), z=Math.max(v[k+2]-p.z,0,p.z-v[k+5]);
        return (x*x+y*y+z*z)*item.sx*item.sx;
    }
    function nearest(i,a,b) {
        if (b-a > 12) {
            const m=(a+b)>>1, l=box(2*i), r=box(2*i+1);
            if (l<=r && l<=limit) nearest(i*2,a,m);
            if (r<=limit) nearest(i*2+1,m,b);
            if (l>r && l<=limit) nearest(i*2,a,m);
        } else for(let j=3*a; j<3*b; j+=3) {
            triangle(j);
            tri.closestPointToPoint(p,hit);
            const d2=diff.subVectors(p,hit).lengthSq()*item.sx*item.sx;
            if (d2<=limit*1.00001+1e-9) {
                // 最近点落在棱或顶点上时几张面等距，取最正对的那张定内外，否则符号会翻
                tri.getNormal(n);
                const q=diff.dot(n)*item.sx/Math.sqrt(d2+1e-12), aq=Math.abs(q);
                if (d2>=limit*.99999-1e-9 && aq<=facing) continue;
                facing=aq; limit=Math.min(limit,d2);
                signed=q<0 ? -1 : 1;
                if (d2>1e-8) n.copy(diff).multiplyScalar(signed);
                best.set(n.x*item.c+n.z*item.s,n.y,n.z*item.c-n.x*item.s);
            }
        }
    }
    // 先解最近包围盒，避免按地图顺序从数公里外的山开始搜。
    const last=new T.Vector3(Infinity,Infinity,Infinity), bounds=new Float64Array(pieces.length);
    let distance;
    function dist(o) {
        if (last.equals(o)) return distance;
        last.copy(o);
        let first=0;
        for (let i=0;i<pieces.length;i++) {
            const m=pieces[i];
            const dx=Math.max(m.x0-o.x,0,o.x-m.x1), dy=Math.max(m.y0-o.y,0,o.y-m.y1), dz=Math.max(m.z0-o.z,0,o.z-m.z1);
            bounds[i]=dx*dx+dy*dy+dz*dz;
            if (bounds[i]<bounds[first]) first=i;
        }
        limit=Infinity; facing=0;
        enter(o,pieces[first]); nearest(1,0,tree.count);
        for (let i=0;i<pieces.length;i++) {
            if (i===first || bounds[i]>=limit) continue;
            enter(o,pieces[i]);
            if (box(1)<limit) nearest(1,0,tree.count);
        }
        distance=signed*Math.sqrt(limit);
        // 网格有细小破口，深处的负号要核对：真在石头里，朝上打一定先碰到背面
        if (distance < -3) { const keep=distance; trace(o,up,1500); distance=keep; if (!found || !back) { distance=-keep; best.negate(); } }
        return distance;
    }
    return { dist, normal(o,out) { dist(o); return out.copy(best).normalize(); }, ray: trace };
}

// 外圈的山只留顶上的树，够远看出毛茸茸的山头就行
function scatter(spots, pieces, outer) {
    const all=[...pieces,...outer];
    const p = ['tree','bush','grass'];
    for (let k=0;k<3;k++) {
        const count=pieces.reduce((a,m)=>a+m.model.seeds[k].count,0)+(k<2?outer.length*400:0), data=new Float32Array(count*7), up=new Float32Array(k<2?count:0);
        let j=0;
        for (const m of k<2?all:pieces) {
            const {seeds,lo,span}=m.model, {position,normal,size}=seeds[k];
            for (let i=0;i<position.length;i+=3) {
                const y=m.y+m.sy*(lo[1]+position[i+1]*span[1]/65535);
                if (y<8) continue;
                if (m.outer) { const h=y/m.peak; if ((i/3*.618034)%1>(k?(h>.78?.3:0):.12+.62*h*h)) continue; }
                const u=lo[0]+position[i]*span[0]/65535, v=lo[2]+position[i+2]*span[2]/65535;
                const x=m.x+m.sx*(u*m.c+v*m.s), z=m.z+m.sx*(v*m.c-u*m.s);
                if (m.id===0 && y>752 && x*x+z*z<1024) continue;
                let clear=true;
                for (const g of spots.grave) {
                    if (Math.abs(y-g.p[1])<4 && (x-g.p[0])**2+(z-g.p[2])**2 < g.r*g.r) { clear=false; break; }
                }
                if (!clear) continue;
                const a=normal[i], b=normal[i+1]*m.sx/m.sy, c=normal[i+2], r=1/Math.sqrt(a*a+b*b+c*c);
                if (k<2) up[j/7]=y/m.peak;
                // 崖上的根跟着石面进退；树还有一截主干埋在下面的崖壁里，那里凹多少就往山里挪多少，不然露出来悬着
                const X=(a*m.c+c*m.s)*r, Y=b*r, Z=(c*m.c-a*m.s)*r; let sink=0, back=0;
                if (!m.outer) { sink=carve(x,y,z,Y); const h=Math.hypot(X,Z); if (k===0&&h>.1) back=Math.min(0,carve(x,y-.9,z,0),carve(x+.3,y-.5,z,0),carve(x,y-1.3,z+.3,0))*Math.min(1,h*3)/h; }
                data[j++]=x+(sink+back)*X; data[j++]=y+sink*Y; data[j++]=z+(sink+back)*Z;
                data[j++]=(a*m.c+c*m.s)*r; data[j++]=b*r; data[j++]=(c*m.c-a*m.s)*r;
                data[j++]=size[i/3]/112*(m.outer?1.22:1);
            }
        }
        spots[p[k]]=data.subarray(0,j);
        if (k<2) spots[p[k]+'Up']=up.subarray(0,j/7);
    }
}

export async function create(ctx) {
    const { scene, cam, mat, THREE:T, load, json }=ctx;
    const [{meta,world,horizon,spots},raw,slabs,grain,karst,face,[tFace,tSand]]=await Promise.all([
        json('terrain-map.json'),load('terrain-massif.bin'),load('terrain-slabs.bin'),load('terrain-grain.bin'),load('terrain-karst.bin'),load('terrain-crag.bin'),bakeRock(ctx)]);
    function tile(bytes,size,height=size,format=T.RGBAFormat) {
        const t=new T.DataTexture(new Uint8Array(bytes),size,height,format);
        t.wrapS=t.wrapT=T.RepeatWrapping;
        t.minFilter=T.LinearMipmapLinearFilter; t.magFilter=T.LinearFilter;
        t.generateMipmaps=true; t.needsUpdate=true;
        return {value:t};
    }
    const uniforms={uSun:Sky.uSun,tFace,tSand,uRim:{value:0},tJit:{value:jitter(T)},tSlabs:tile(slabs,2048),tGrain:tile(grain,1536),tKarst:tile(karst,2048,1536,T.RGFormat),tCrag:tile(face,1536)};
    uniforms.tCrag.value.anisotropy=8;
    const material=mat({vert,frag,uniforms});
    const models=unpack(T,raw,meta), peaks=[], group=new T.Group(); scene.add(group);
    const pieces=world.map(([id,x,y,z,sx,sy,yaw])=>{
        const model=models[id], { geos }=model;
        const mesh=new T.Mesh(geos[3],material);
        mesh.position.set(x,y,z); mesh.scale.set(sx,sy,sx); mesh.rotation.y=yaw; mesh.updateMatrix(); mesh.matrixAutoUpdate=false;
        mesh.layers.enable(2); group.add(mesh);
        const proxy=new T.Mesh(geos[3],material);
        proxy.matrix.copy(mesh.matrix); proxy.matrixAutoUpdate=false; proxy.layers.set(3); proxy.layers.enable(4); group.add(proxy);
        const box=geos[0].boundingBox.clone().applyMatrix4(mesh.matrix);
        const {min:a,max:b}=box, center=box.getCenter(new T.Vector3());
        if (id<=10) {
            const summit=new T.Vector3(...model.top).applyMatrix4(mesh.matrix);
            peaks.push({x:summit.x,z:summit.z,top:summit.y,r:id===0?170:Math.max(b.x-a.x,b.z-a.z)*.5});
        }
        return {id,peak:model.top?y+sy*model.top[1]:b.y,x,y,z,sx,sy,c:Math.cos(yaw),s:Math.sin(yaw),mesh,proxy,model,lod:3,
            cx:center.x,cy:center.y,cz:center.z,r2:center.distanceToSquared(a),x0:a.x,x1:b.x,y0:a.y,y1:b.y,z0:a.z,z1:b.z};
    });
    // 外圈：每座按距离挑精度，只画镜头里的。batch[原型][级别]
    const tmp=new T.Object3D(), batch=[], frustum=new T.Frustum(), view=new T.Matrix4(), ball=new T.Sphere();
    const far=horizon.map(([id,x,y,z,s,h,t])=>{
        tmp.position.set(x,y,z); tmp.scale.set(s,h,s); tmp.rotation.y=t; tmp.updateMatrix();
        const b=models[id].geos[4].boundingSphere, c=b.center.clone().applyMatrix4(tmp.matrix);
        return {id,x,y,z,sx:s,sy:h,c:Math.cos(t),s:Math.sin(t),model:models[id],matrix:tmp.matrix.clone(),center:c,
            r:b.radius*Math.max(s,h),k:1/Math.sqrt(s*h),outer:Math.hypot(x,z)<5900,peak:y+400*h};
    });
    function instanced(geometry,n) { const m=new T.InstancedMesh(geometry,material,n); m.frustumCulled=false; group.add(m); return m; }
    for (let i=1;i<=10;i++) {
        const mine=far.filter(m=>m.id===i);
        batch[i]=[1,2,3,4].map(l=>Object.assign(instanced(models[i].geos[l],mine.length),{slots:[]}));
        const near=mine.filter(m=>m.outer), shade=instanced(models[i].geos[3],near.length);
        near.forEach((m,k)=>shade.setMatrixAt(k,m.matrix)); shade.layers.set(3);
    }
    scatter(spots,pieces,far.filter(m=>m.outer));
    function outskirts(p) {
        cam.updateMatrixWorld(); cam.updateProjectionMatrix();
        frustum.setFromProjectionMatrix(view.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
        for (let i=1;i<=10;i++) for (const m of batch[i]) m.count=0;
        for (const m of far) {
            ball.center.copy(m.center); ball.radius=m.r;
            if (!frustum.intersectsSphere(ball)) continue;
            const d=Math.max(0,Math.hypot(m.x-p.x,m.z-p.z)-95*m.sx)*m.k;
            const b=batch[m.id][d<560?0:d<1700?1:d<6500?2:3], n=b.count++;
            if (b.slots[n]===m) continue;
            b.slots[n]=m; b.setMatrixAt(n,m.matrix); b.instanceMatrix.needsUpdate=true;
        }
        for (let i=1;i<=10;i++) for (const m of batch[i]) m.visible=m.count>0;
    }
    const CLOSE=1, close=mat({vert,frag,uniforms,defines:{CLOSE}}), holed=mat({vert,frag,cut,uniforms,defines:{CLOSE}}), patch=closeup(T,pieces,mat({vert,frag,uniforms,defines:{CLOSE,NEAR_ROCK:1}}),mat({vert,frag,uniforms,defines:{NEAR_ROCK:1,BACKING:1}}),uniforms.uRim); group.add(patch);
    // 这两种近景在 update 才换上。用真山的法线布局预热，不能拿无 normal 的屏幕三角形代替。
    ctx.E.prime(group, pieces[0].mesh, [holed, close]);
    function update() {
        const p=cam.position;
        outskirts(p); patch.userData.follow(p);
        for (const m of pieces) {
            const x=Math.max(m.x0-p.x,0,p.x-m.x1), y=Math.max(m.y0-p.y,0,p.y-m.y1), z=Math.max(m.z0-p.z,0,p.z-m.z1);
            const raw=x*x+y*y+z*z, d2=raw/Math.max(.45,m.sx*m.sy);
            m.mesh.material=raw<1100?holed:raw<3300?close:material; m.mesh.renderOrder=raw<3300?-1:0; // 材质一换，three 就不按远近排了，近的要先画，不然远山白算一遍
            // 退远时延后 8% 切换，防止相机在分界线上抖动。钟台始终保留山肩。
            const lod=d2<(m.lod===0?185:171)**2 ? 0 :
                d2<(m.lod<=1?600:555)**2 ? 1 :
                d2<(m.lod<=2?1620:1500)**2 || m.id===0 ? 2 : 3;
            if (lod===m.lod) continue;
            m.lod=lod;
            const g=m.model.geos;
            m.mesh.geometry=g[lod];
            m.proxy.geometry=g[lod<2 || m.id===0 ? 2 : 3];
        }
    }
    return { update, peaks, spots, carve, ...queries(T,pieces) };
}
