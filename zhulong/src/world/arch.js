// 山城。+Z 为外檐，长度用米；立面、屋坡和梁架共用局部坐标。
import * as T from 'three';
const { PI, sin, cos, tan, hypot, abs, max, min, ceil, floor } = Math, tau = PI * 2;
const v = (x,y,z) => new T.Vector3(x,y,z);
const tile=0, wood=1, red=2, ink=3, stone=4, gold=5, brass=6, iron=7, paper=8, silk=9, face=10, lime=11, jade=12, cord=13, brocade=14;
const mix = (a,b,k) => a+(b-a)*k;
const random = i => { const n = sin(i*74.33+3.7)*45721.34; return n-floor(n); };
const inscription=15,plaque=16;
const textures = ['tile','stone','wood','bronze','shadow','script','plaque'];

const vert = /*glsl*/`
in vec4 aKind; in vec2 aSwing;
uniform float aRing;
out vec4 wKind; out vec2 wUv;
#ifdef ARCH_BELL
out vec3 wLocal;
vec3 swing(vec3 p,float t,inout vec3 n){
  float k=max(0.,t);
  if(aSwing.x>1.5){
    float seed=aSwing.y;
    k=max(0.,t-seed*.045);
    float a=aSwing.x-2.;
    vec3 pivot=vec3(sin(a)*6.,aKind.w,cos(a)*6.);
    vec3 q=p-pivot;
    mat2 r=rot(k*(seed*3.-4.)),s=rot(k*(seed*2.+2.));
    q.xy=r*q.xy;q.yz=s*q.yz;n.xy=r*n.xy;n.yz=s*n.yz;
    pivot.xz*=1.+(.92+.29*seed)*k;
    pivot.y+=k*(3.+seed*1.21-10.8*k);
    float scale=smoothstep(.87,3.5,pivot.y);
    return pivot+scale*q;
  }
  if(aSwing.x>.5){
    mat2 R=rot(.235*sin(k*1.02)*exp(-.2*k)+.021*sin(k*6.)*exp(-1.3*k));
    p.xy=R*(p.xy-vec2(0.,24.))+vec2(0.,24.); n.xy=R*n.xy;
  }
  return p;
}
#endif
void vtx(out vec3 P,out vec3 Q,out vec3 N){
  vec3 p=position,q=p; N=normal;
  #ifdef ARCH_BELL
    wLocal=p;
    vec3 m=N; q=swing(p,aRing-uDt,m); p=swing(p,aRing,N);
  #else
    if(aSwing.x>0.){
      float phase=aSwing.y+instanceMatrix[3].x;
      float a=1.83*uTime+phase;
      vec2 amp=vec2(.135,.062)*aSwing.x;
      p.xz+=amp*sin(vec2(a,a*1.38)); q.xz+=amp*sin(vec2(a-1.83*uDt,(a-1.83*uDt)*1.38));
    }
  #endif
  P=(instanceMatrix*vec4(p,1.)).xyz; Q=(instanceMatrix*vec4(q,1.)).xyz;
  #ifdef ARCH_BRIDGE
    // 每一跨用矩阵第三列拉伸并剪切；法线作相应逆转置。
    vec3 axis=instanceMatrix[2].xyz;
    float len=length(axis.xz);
    N.z=(N.z-N.y*axis.y)/len;
    axis.y=0.;
    N=normalize(instanceMatrix[0].xyz*N.x+instanceMatrix[1].xyz*N.y+axis*N.z/len);
  #else
    N=normalize(mat3(instanceMatrix)*N);
  #endif
  wKind=aKind; wUv=uv;
  wKind.w+=fract(instanceMatrix[3].z*.417+instanceMatrix[3].x*.121);
}`;
const frag = /*glsl*/`
uniform sampler2D a_tile,a_stone,a_wood,a_bronze,a_shadow,a_script,a_plaque;
#ifdef ARCH_BELL
in vec3 wLocal;
#endif
uniform float aNight,aRing;
in vec4 wKind; in vec2 wUv;
vec3 bump(vec3 n,vec3 p,vec2 uv,vec2 slope){
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec2 a=dFdx(uv),b=dFdy(uv);
  vec3 t=cross(dy,n),u=cross(n,dx);
  vec3 X=t*a.x+u*b.x,Y=t*a.y+u*b.y;
  return normalize(n+X*inversesqrt(dot(X,X)+1e-23)*slope.x+Y*inversesqrt(dot(Y,Y)+1e-23)*slope.y);
}
float bar(float v,float w){float a=.5*fwidth(v)+.001;return 1.-smoothstep(w-a,w+a,abs(fract(v+.5)-.5));}
void shade(inout Surf s){
  int k=int(wKind.x+.5); float ao=wKind.y, light=wKind.z, seed=wKind.w;
  vec2 uv=wUv; vec3 p=s.P; float t=uTime;
  float flick=1.+.053*sin(t*6.4+seed*34.)+.024*cos(15.5*t+seed*95.);
  // 远了灯火收成一点琥珀色，屋面借天光提亮，好让一层层翘檐显出剪影
  float away=smoothstep(110.,620.,distance(p,uCam));
  vec3 lamp=mix(vec3(1.,.351,.071),vec3(1.,.44,.12),away)*aNight*flick;
  s.snow=.12; s.ao=ao;s.rough=.68;
  if(k==0){
    vec4 f=texture(a_tile,uv);
    s.N=bump(s.N,p,uv,(f.rg-.5)*1.95);s.snow=1.;
    s.alb=mix(vec3(.091,.144,.18)*f.b,vec3(.089,.135,.041),f.a);
    s.emi+=vec3(.004,.007,.012)*f.b*s.ao*aNight;
    s.alb*=1.+.9*away; s.emi+=uAmbUp*vec3(.3,.42,.5)*away*aNight*(.45+.55*max(s.N.y,0.))*(.6+.8*f.b);
    s.rough=.59+.25*f.a-.17*f.b; s.ao*=.61+.51*f.b;
  }else if(k==4||k==11){
    vec4 f=texture(a_stone,uv*.34);
    s.N=bump(s.N,p,uv,(f.rg-.5)*(k==4?1.32:.36));
    s.alb=mix(k==4?vec3(.31,.338,.34)*f.b:vec3(.68,.59,.458)*(.4+f.b),vec3(.083,.125,.041),f.a*(k==4?.82:.25));
    s.rough=.91;s.snow=.96;
  }else if(k==8){
    float id=fract(seed*7.51);
    if(light>1.6){
      s.alb=vec3(.48,.32,.17);
      // 远处的一面窗也分成五间，檐下暗、窗台亮
      float bay=mix(1.,.16+.84*smoothstep(.5,.3,abs(fract(uv.x*5.)-.5)),.35+.65*away);
      s.emi=lamp*(.71+.69*id)*(.84+.19*sin(uv.x*22.))*(1.-.62*uv.y)*bay*(1.-.45*away);
      s.snow=0.;return;
    }
    vec2 h=uv-vec2(.17+.65*fract(seed*8.19),.12+.29*id);
    float warm=.081+1.01/(1.+dot(h,h)*11.);
    float shadow=texture(a_shadow,vec2((uv.x+min(3.,floor(id*6.))+.041*sin(t*.58+seed*12.))*.25,1.-uv.y)).r;
    float silk=texture(a_wood,uv*.49).b;
    warm*=.82+.28*silk;
    float a=bar(uv.x*4.,.06),b=bar(uv.y*7.,.049);
    float lattice=max(a,b);
    if(uv.y>.72||uv.y<.16) lattice=max(lattice,max(bar(uv.x*4.+uv.y*7.,.068),bar(uv.x*4.-uv.y*7.,.068)));
    lattice=mix(lattice,.19,smoothstep(.13,.52,fwidth(uv.x)));
    s.alb=mix(vec3(.62,.465,.26),vec3(.089,.023,.007),lattice);s.rough=.96;
    light*=1.-.52*away;
    s.emi=lamp*(1.-lattice*.998)*warm*(1.-1.15*shadow)*(.22+1.88*id)*mix(vec3(.91,.61,.39),vec3(1.12,1.48,2.07),warm)*light;
    s.snow=0.;return;
  }else if(k==9){
    float a=1.-pow(abs(uv.y-.5)*2.,1.6);
    float q=(1.-.54*bar(uv.x*12.,.055))*(.82+.18*sin(uv.y*148.));
    s.alb=vec3(.75,.063,.014)*q;
    s.emi=lamp*q*mix(mix(vec3(.68,.036,.016),vec3(1.1,.42,.3),away),vec3(4.3,1.98,1.16),pow(a,1.5))*light*(1.-.35*away);
    s.snow=0.;return;
  }else if(k==5||k==6||k==7||k==10||k==15){
    #ifdef ARCH_BELL
      vec2 tex=wLocal.xz+vec2(.33,.85)*wLocal.y;
    #else
      vec2 tex=p.xz+vec2(.33,.85)*p.y;
    #endif
    vec4 dust=texture(a_stone,tex*.141);
    vec4 grit=texture(a_wood,tex*.55);
    float g=k==5?1.:0.;float etched=1.;
    if(k==10||k==15){
      vec4 f=k==10?texture(a_bronze,uv):texture(a_script,uv);
      s.N=bump(s.N,p,uv,(f.rg-.5)*1.9);
      g=f.a;etched=f.b;s.ao*=.29+.75*f.b;
      #ifdef ARCH_BELL
        float pulse=max(0.,aRing-.026*abs(wLocal.y-8.94));
        s.emi+=vec3(2.6,.68,.107)*g*exp(-.74*pulse)*smoothstep(.0,.27,pulse);
      #endif
    }
    float rust=smoothstep(.39,.88,.51*dust.a+(1.-dust.b)*.92+.41*(1.-etched)+grit.a*.22-.28*g);
    vec3 base=k==7?vec3(.089,.073,.064):mix(vec3(.185,.136,.074),vec3(.79,.39,.076),g);
    s.alb=mix(base*(.53+grit.b)*etched,k==7?vec3(.101,.039,.019):vec3(.029,.167,.133)*(.48+dust.b),rust);
    s.metal=.91-.58*rust;s.rough=.34+.32*rust+.18*(grit.b-.5);s.snow=(k==10||k==15)?0.:.43;
    s.N=bump(s.N,p,tex,.31*(grit.rg-.5));
  }else if(k==14||k==16){
    vec4 f=k==14?texture(a_bronze,uv):texture(a_plaque,uv);
    s.N=bump(s.N,p,uv,(f.rg-.5)*.82);
    s.alb=mix(vec3(.021,.132,.13),vec3(.69,.32,.071),f.a)*(.47+.58*f.b);
    s.metal=.44*f.a;s.rough=.55;
  }else{
    vec4 f=texture(a_wood,uv*vec2(.83,.32)+seed);
    vec3 paint=k==1?vec3(.129,.047,.018):k==2?vec3(.229,.021,.008):k==3?vec3(.036,.016,.009):k==12?vec3(.018,.109,.103):vec3(.58,.018,.007);
    s.alb=mix(paint,vec3(.107,.052,.029),f.a*.82)*max(.12,1.48*f.b-.04);
    s.N=bump(s.N,p,uv,(f.rg-.5)*1.25);s.rough=.52+.33*f.a; s.snow=k==1?.67:.18;
  }
  light*=1.-.8*away;
  float side=.37+.47*max(0.,-s.N.y)+.18*sin(seed*19.);
  s.emi+=lamp*light*(.019+s.alb*.73)*ao*side;
}`;

// 静态构件合进同一组索引缓冲；局部框架只需平移、转向及等比缩放。
class Joinery {
  constructor(lod){
    this.lod=lod; this.near=lod===0; this.far=lod===2;
    this.pos=[]; this.nor=[]; this.uv=[]; this.kind=[]; this.swing=[]; this.ix=[];
    this.origin=[0,0,0]; this.yaw=0; this.scale=1; this.c=1; this.s=0;
    this.motion=0; this.phase=0; this.ao=1; this.light=0; this.seed=0;
  }
  frame(x,y,z,yaw,fn,scale=1){
    const o=this.origin,a=this.yaw,k=this.scale;
    this.origin=this.at(x,y,z);this.yaw+=yaw;this.scale*=scale;
    this.c=cos(this.yaw);this.s=sin(this.yaw);fn();
    this.origin=o;this.yaw=a;this.scale=k;this.c=cos(a);this.s=sin(a);
  }
  at(x,y,z){const [a,b,c]=this.origin,k=this.scale;return [a+k*(this.c*x+this.s*z),b+k*y,c+k*(this.c*z-this.s*x)];}
  vertex(p,n,u,w,m){
    const [x,y,z]=p,[a,b,c]=this.origin,k=this.scale;
    this.pos.push(a+k*(this.c*x+this.s*z),b+k*y,c+k*(this.c*z-this.s*x));
    this.nor.push(this.c*n[0]+this.s*n[2],n[1],this.c*n[2]-this.s*n[0]);
    if(m===brocade||m===plaque)this.uv.push(u,-w);else this.uv.push(u,w);
    this.kind.push(m,this.ao,this.light,this.seed);
    this.swing.push(this.motion<0?max(0,-this.motion-y):this.motion,this.phase);
  }
  patch(a,b,c,d,m,u=1,w=1){
    const i=this.pos.length/3;
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],r=d[0]-a[0],s=d[1]-a[1],t=d[2]-a[2];
    const n=[y*t-z*s,z*r-x*t,x*s-y*r];
    if(u>w&&(m===wood||m===red||m===ink||m===jade)){
      this.vertex(a,n,0,0,m);this.vertex(b,n,0,u,m);this.vertex(c,n,w,u,m);this.vertex(d,n,w,0,m);
    }else{
      this.vertex(a,n,0,0,m);this.vertex(b,n,u,0,m);this.vertex(c,n,u,w,m);this.vertex(d,n,0,w,m);
    }
    this.ix.push(i,i+1,i+2,i,i+2,i+3);
  }
  box(x,y,z,w,h,l,m){
    const X=w*.5,Y=h*.5,Z=l*.5;
    this.block([x-X,y-Y,z-Z],[x+X,y-Y,z-Z],[x+X,y-Y,z+Z],[x-X,y-Y,z+Z],h,m,w,l);
  }
  block(a,b,c,d,h,m,w,l){
    const up=p=>[p[0],p[1]+h,p[2]],A=up(a),B=up(b),C=up(c),D=up(d);
    this.patch(d,c,C,D,m,w,h);this.patch(b,a,A,B,m,w,h);this.patch(c,b,B,C,m,l,h);this.patch(a,d,D,A,m,l,h);
    this.patch(A,D,C,B,m,l,w);this.patch(d,a,b,c,m,l,w);
  }
  // 任意方向圆杆；截面局部基底满足 U × V = 轴向。
  pole(a,b,r,m,n=6,r2=r,caps=false){
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],l=hypot(dx,dy,dz),h=hypot(dx,dz);
    const u=h?[dz/h,0,-dx/h]:[1,0,0],q=[u[2]*dy/l,h/l,-u[0]*dy/l];
    const i=this.pos.length/3;
    for(let j=0;j<=n;j++){
      const t=tau*j/n,c=cos(t),s=sin(t),N=[u[0]*c+q[0]*s,q[1]*s,u[2]*c+q[2]*s];
      for(let o=0;o<2;o++){
        const p=o?b:a,R=o?r2:r;
        this.vertex([p[0]+R*N[0],p[1]+R*N[1],p[2]+R*N[2]],N,j/n*r*tau,l*o,m);
      }
      const f=i+j*2;if(j) this.ix.push(f-2,f,f+1,f-2,f+1,f-1);
    }
    if(caps){
      for(const sign of [-1,1]){
        const top=sign===1?1:0,k=this.pos.length/3,N=[sign*dx/l,sign*dy/l,sign*dz/l];
        for(let j=0;j<n;j++){
          const t=tau*j/n,c=cos(t),s=sin(t),R=top?r2:r,p=top?b:a;
          this.vertex([p[0]+R*(u[0]*c+q[0]*s),p[1]+R*q[1]*s,p[2]+R*(u[2]*c+q[2]*s)],N,c*R,s*R,m);
          if(j>1)this.ix.push(k,k+j-top,k+j-1+top);
        }
      }
    }
  }
  // 旋体截面 [高度,半径,材质]。青铜纹饰沿圆周连续拼接。
  turn(x,y,z,profile,n,repeat=1){
    const lo=profile[0][0],hi=profile.at(-1)[0];
    for(let j=1;j<profile.length;j++){
      const [a,r,m]=profile[j-1],[b,R]=profile[j],i=this.pos.length/3;
      const d=hypot(b-a,r-R),s=(b-a)/d,t=(r-R)/d;
      for(let f=0;f<=n;f++){
        const u=f/n,X=sin(tau*u),Z=cos(tau*u),N=[s*X,t,s*Z];
        const q=m===inscription?4:repeat,engraved=m===face||m===inscription;
        this.vertex([x+X*r,y+a,z+Z*r],N,u*q,engraved?1:(a-lo)/(hi-lo),m);
        this.vertex([x+X*R,y+b,z+Z*R],N,u*q,engraved?0:(b-lo)/(hi-lo),m);
        const k=i+2*f;if(f) this.ix.push(k-2,k,k+1,k-2,k+1,k-1);
      }
    }
  }
  finish(){
    const g=new T.BufferGeometry();
    for(let i=0;i<this.nor.length;i+=3){
      const n=127/hypot(this.nor[i],this.nor[i+1],this.nor[i+2]);
      for(let j=0;j<3;j++)this.nor[i+j]=Math.round(this.nor[i+j]*n);
    }
    g.setAttribute('normal',new T.Int8BufferAttribute(this.nor,3,true));
    for(const [attr,arr,n] of [['position',this.pos,3],['uv',this.uv,2],['aKind',this.kind,4],['aSwing',this.swing,2]])g.setAttribute(attr,new T.Float32BufferAttribute(arr,n));
    g.setIndex(this.ix);g.computeBoundingSphere();return g;
  }
}

function finial(g,x,y,z,k){
  g.frame(x,y,z,0,()=>g.turn(0,0,0,[[0,.19,brass],[.2,.32,gold],[.25,.32,brass],[.46,.105,gold],[.59,.215,gold],[.72,.14,gold],[1.2,.008]],g.far?5:12),k);
}
function hanging(g,x,y,z,k,bell=false){
  g.frame(x,y,z,0,()=>{
    g.motion=-.001;g.phase=x+z+g.yaw;
    if(bell){
      g.pole([0,0,0],[0,-1.16,0],.016,iron,4);
      g.turn(0,0,0,[[-.64,.16,gold],[-.59,.135,brass],[-.36,.09,gold],[-.29,.015]],10);
      g.turn(0,0,0,[[-.722,.009,brass],[-.68,.042,gold],[-.627,.016]],7);
      g.box(0,-1,0,.103,.44,.015,cord);
    }else{
      if(!g.far) g.pole([0,0,0],[0,-1.3,0],.022,ink,5);
      const l=g.light;g.light=1;
      g.turn(0,0,0,g.far?[[-1.08,.19,silk],[-.68,.32,silk],[-.27,.17]]:[[-1.07,.135,gold],[-1,.156,silk],[-.92,.246,silk],[-.78,.297,silk],[-.52,.297,silk],[-.38,.246,silk],[-.30,.156,gold],[-.22,.133]],g.far?5:12);
      g.light=l;
      if(!g.far){
        g.turn(0,0,0,[[-1.62,.058,cord],[-1.17,.018,gold],[-1.119,.056,gold],[-1.064,.022,brass],[-1.063,.135]],8);
        if(g.near)for(const s of [-1,1])g.pole([s*.011,-1.17,0],[s*.081,-1.58,0],.015,cord,4,.022);
      }
    }
    g.motion=g.phase=0;
  },k);
}

// 举折：t 从檐口走向脊。翼角沿对角线上翘，中央出檐略向前探。
function roof(g,y,w,d,rise,n=4,lantern=true){
  const half=PI/n, reach=n===4?max(0,w-d):0,k=min(1.65,d/4.3),edge=.17*k;
  const nu=g.near?22:g.far?4:10,nv=g.near?10:g.far?3:5;
  for(let side=0;side<n;side++) g.frame(0,y,0,side*tau/n,()=>{
    const end=n===4&&side%2, W=n===4?(end?d:w):d*tan(half),D=end?w:d,top=end?reach:0,head=end?0:reach;
    function at(u,t,dy=0){
      const a=abs(u),f=1-t,bend=k*(.31*u*u+.86*a**5)*f**2.1;
      return [mix(W,head,t)*u,rise*(.23*t+.77*t*t)+bend+dy,mix(D,top,t)+k*.12*(1-u*u)*f];
    }
    const rows=2*ceil(W/.344);
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
      const u=i*2/nu-1,v=u+2/nu,t=j/nv,b=(j+1)/nv;
      const a=at(u,t),B=at(v,t),C=at(v,b),D0=at(u,b),start=g.pos.length/3;
      for(const [p,side,h] of [[a,u,t],[B,v,t],[C,v,b],[D0,u,b]]){
        const a=min(.999,h),origin=h===1?at(side,a):p;
        const N=vNormal(origin,at(side+.0005,a),at(side,a+.0005));
        g.vertex(p,N,(p[0]/W)*rows/16,h*d/1.64,tile);
      }
      g.ix.push(start,start+1,start+2,start,start+2,start+3);
      g.ao=.61;g.light=.32;
      g.patch(at(v,t,-edge),at(u,t,-edge),at(u,b,-edge),at(v,b,-edge),wood,2*W/nu,d/nv);
      g.ao=1;g.light=0;
      if(!j){
        g.patch(at(u,0,-edge),at(v,0,-edge),B,a,ink,2*W/nu,edge);
        if(!g.far)g.pole(at(u,0,-edge*.68),at(v,0,-edge*.68),.035*k,red,4);
      }
    }
    if(g.near)for(let j=1;j<rows;j++){
      const u=2*j/rows-1,wear=random(j+y*32+side*13);
      g.light=.2;
      if(j%2)for(let s=0;s<3;s++){
        const low=-edge-.04*k;
        g.pole(at(u,s*.162,low),at(u,(s+1)*.162,low),.066*k,wood,5,.071*k,s===0);
      }
      if(wear<.034)continue;
      const p=at(u,0,.011);p[2]+=.058;
      const start=at(u,.062,.007);start[0]=p[0];
      g.pole(start,p,.068,tile,8,.088,true);
      if(wear>.12)g.pole(p,[p[0],p[1],p[2]+.014],.043,brass,6,.037,true);
      const x=p[0]-W/rows,Y=p[1]-.052,Z=p[2]-.026;
      g.patch([x-.084,Y,Z],[x,Y-.132,Z],[x+.084,Y,Z],[x,Y+.023,Z],tile,.14,.14);
    }
    g.light=0;
    for(let j=0;j<nv;j++){
      const t=j/nv,b=(j+1)/nv;
      const r=g.far?4:7;
      g.pole(at(1,t,.045*k),at(1,b,.045*k),.158*k,ink,r);
      if(!g.far)g.pole(at(1,t,.188*k),at(1,b,.188*k),.054*k,brass,6);
      if(g.near)g.pole(at(1,t,-edge),at(1,b,-edge),.099*k,wood,6);
    }
    const [x,h,z]=at(1,0),dx=sin(half),dz=cos(half);
    const tip=(q,a)=>[x+dx*k*q,h+k*a,z+dz*k*q];
    g.pole(tip(-.22,-.11),tip(.29,.31),.198*k,brass,7,.107*k);
    g.pole(tip(.29,.31),tip(.47,.81),.116*k,gold,7,.009*k);
    if(!g.far){
      g.pole(tip(.09,.11),tip(.435,.26),.089*k,brass,6,.058*k);
      g.pole(tip(.435,.26),tip(.58,.49),.059*k,gold,6,.014*k);
      if(g.near){
        g.pole(tip(-.095,.059),tip(.133,.365),.069*k,brass,6,.043*k);
        g.pole(tip(.133,.365),tip(-.086,.469),.043*k,gold,6,.019*k);
      }
    }
    if(g.near){
      for(let j=1;j<=3;j++){
        const t=j*.079,[a,b,c]=at(1,t,.226*k);
        g.frame(a,b,c,half,()=>{
          g.pole([0,.018,-.097],[0,.123,.079],.077,brass,6,.086,true);
          g.pole([0,.111,.077],[0,.236,.141],.068,brass,6,.057,true);
          g.pole([0,.208,.146],[0,.212,.247],.044,gold,5,.024);
          g.pole([0,.041,-.078],[0,.184,-.158],.045,gold,5,.009);
          g.pole([0,.196,.084],[0,.27,.033],.045,gold,5,.01);
        },k*(1.32-.145*j));
      }
      hanging(g,x*.978,h-.094,z*.978,k,true);
    }
    if(lantern)hanging(g,x*.765,at(.765,0)[1]-.124*k,z*.979,min(1.18,k*1.1)*(g.far?1.12:1));
  });
  if(reach>.1){
    g.box(0,y+rise,0,reach*2,.36*k,.34*k,ink);
    g.pole([-reach,y+rise+.18*k,0],[reach,y+rise+.18*k,0],.107*k,brass,7);
    for(const h of [-1,1])g.frame(reach*h,y+rise,0,h*PI/2,()=>{
      g.pole([0,0,-.31],[0,.32,.29],.26,brass,8,.167);
      g.pole([0,.32,.29],[0,.65,.57],.172,brass,7,.083);
      g.pole([0,.65,.57],[0,.95,.62],.083,gold,6,.015);
      if(!g.far)g.pole([0,.21,.15],[0,.39,.65],.101,gold,6,.029);
    },k);
  }else finial(g,0,y+rise,0,k);
}
function vNormal(p,a,b){
  const x=a[0]-p[0],y=a[1]-p[1],z=a[2]-p[2],u=b[0]-p[0],s=b[1]-p[1],t=b[2]-p[2];
  return [y*t-z*s,z*u-x*t,x*s-y*u];
}

function sides(g,w,d,n,fn){
  for(let j=0;j<n;j++){
    const end=n===4&&j%2;
    g.frame(0,0,0,tau*j/n,()=>fn(n===4?(end?d:w):d*tan(PI/n),end?w:d,j));
  }
}
function rail(g,w,d,y,n,gate=false,rock=false,landing=false){
  if(g.far)return;
  const m=rock?stone:wood;
  sides(g,w,d,n,(a,b,j)=>{
    const count=ceil(a/1.45)*2,step=2*a/count;
    for(let i=0;i<count;i++){
      if(!j&&((gate&&i>=count/2-1&&i<count/2+1)||(landing&&i===1)))continue;
      const x=-a+i*step;
      g.box(x,y+.55,b,.135,1.1,.135,m);
      g.box(x+step*.5,y+.85,b,step,.101,.128,m);
      if(g.near){
        g.box(x+step*.5,y+.24,b,step,.095,.093,m);
        for(let q=1;q<4;q++)g.box(x+q*step/4,y+.521,b,.058,.573,.059,m);
        g.turn(x,y,b,[[1.05,.115,m],[1.128,.133,rock?stone:brass],[1.248,.026]],6);
      }
    }
  });
}
function terrace(g,w,d,n,hang){
  g.light=.17;
  if(n===4){
    g.box(0,hang?.11:-.41,0,2*w-.3,hang?.79:1.82,2*d-.3,hang?wood:stone);
    g.box(0,.6,0,2*w,.25,2*d,stone);
    if(hang){
      g.box(0,-.21,0,2*w,.23,2*d,ink);
      g.box(0,-1.73,-d*.58,2*w-.49,3.1,d*.71,stone);
    }
    if(!g.far)g.box(0,.29,0,2*w-.17,.135,2*d-.17,ink);
  }else{
    const r=d/cos(PI/n);
    g.frame(0,0,0,PI/n,()=>g.pole([0,-.87,0],[0,.72,0],r,stone,n,r,true));
  }
  if(hang){
    for(let j=-2;j<=2;j++){
      const x=j*(w-.52)/2;
      g.pole([x,-7.6,d-.46],[x,.25,d-.46],.252,wood,7);
      g.box(x,-.46,0,.37,.46,d*2+.76,wood);
      g.pole([x,-5.6,d-.46],[x,-.48,d-6.94],.185,wood,6);
      if(!g.far){
        g.pole([x,-.65,d-.46],[x,-5.1,d-6.94],.143,wood);
        for(const y of [-5.6,-2.13,-.96])g.box(x,y,d-.46,.51,.19,.51,iron);
      }
    }
    for(const y of [-5.6,-2.13])g.box(0,y,d-.46,w*2,.195,.274,wood);
    if(!g.far)for(let j=0;j<4;j++){
      const x=(j-2)*(w-.52)/2;
      g.pole([x,-5.58,d-.46],[x+(w-.52)/2,-1.15,d-.46],.11,wood);
    }
  }
  rail(g,w-.13,d-.13,.73,n,!hang,false,hang);g.light=0;
}
function bracket(g,x,y,z,k){
  g.frame(x,y,z,0,()=>{
    g.box(0,0,0,.49,.21,.52,red);
    g.box(0,.205,.11,.31,.21,.92,jade);
    g.box(0,.31,0,1.14,.19,.24,red);
    if(g.near){
      for(const h of [-1,1]){
        g.box(h*.454,.45,0,.247,.22,.29,red);
        g.box(h*.454,.57,.24,.208,.17,.92,jade);
        g.box(h*.454,.57,.69,.217,.191,.06,gold);
        g.pole([h*.41,.38,0],[h*.72,.67,0],.108,red,4);
      }
      g.box(0,.31,.55,.36,.22,.28,red);
      g.box(0,.51,.416,.203,.18,1.24,wood);
      g.box(0,.51,1.03,.229,.2,.072,brass);
      g.box(0,.683,.67,1.48,.169,.213,red);
      g.box(0,.756,.81,.92,.158,.195,jade);
    }
  },k);
}
function doors(g,x,y,z,width,height){
  g.light=.29;g.box(x,y+height*.5,z,width,height,.146,red);
  for(const s of [-1,1]){
    const X=x+s*width*.248,hw=width*.205,Z=z+.093,lo=y+height*.36,hi=y+height*.91;
    g.box(X,y+.44,z+.082,hw*1.68,.68,.087,wood);
    g.light=.93;g.patch([X-hw,lo,Z],[X+hw,lo,Z],[X+hw,hi,Z],[X-hw,hi,Z],paper);
    g.light=.27;
    g.box(X,lo,Z,hw*2,.086,.106,wood);
    if(g.near){
      g.pole([x+s*.115,y+1.13,Z],[x+s*.115,y+1.13,Z+.081],.072,brass,9,.054,true);
      for(let j=0;j<3;j++)g.pole([X+(j-1)*hw*.61,y+.51,Z+.03],[X+(j-1)*hw*.61,y+.51,Z+.053],.029,brass,6,.029,true);
    }
  }
  g.box(x,y+height*.5,z+.087,.048,height,.083,ink);
}
function storey(g,y,w,d,h,n,open,upper=false){
  const k=min(d/3.6,1.12),inset=open?0:.71*k;
  if(upper&&!g.far){
    if(n===4)g.box(0,y-.17,0,2*w+.78,.35,2*d+.78,wood);
    else g.frame(0,0,0,PI/n,()=>g.pole([0,y-.26,0],[0,y,0],(d+.37)/cos(PI/n),red,n,undefined,true));
    rail(g,w+.29,d+.29,y,n);
  }
  g.light=open?.39:.59;
  sides(g,w-inset,d-inset,n,(a,b,j)=>{
    if(open)return;
    const low=y+.83,high=y+h-.93*k;
    const entry=!g.far&&!upper&&j===0;
    const panes=g.far?1:max(3,Math.round(a/.95)|1);
    if(!entry)g.box(0,y+.412,b,a*2,.834,.19,wood);
    for(let i=0;i<panes;i++){
      const x=(i*2/panes-1)*a,X=x+2*a/panes;
      g.seed=random(8*i+12*j+55*y);
      if(entry&&i===(panes-1)/2){
        doors(g,0,y,b,X-x,high-y);
        g.box(x,(y+high)/2,b,.138,high-y,.231,ink);
        continue;
      }
      if(entry){
        g.light=.45;
        g.box((x+X)/2,y+.412,b,X-x,.834,.19,wood);
        g.box((x+X)/2,low,b+.02,X-x,.14,.264,red);
      }
      g.light=g.far?1.76:(i===0&&j===1?.13:.98);
      g.patch([x,low,b],[X,low,b],[X,high,b],[x,high,b],paper);
      if(!g.far){
        g.light=.46;g.box(x,(low+high)/2,b,.126,high-low,.184,ink);
        if(g.near){
          g.box((x+X)/2,(low+high)/2,b+.022,.063,high-low,.092,wood);
          for(const q of [.154,.724])g.box((x+X)/2,mix(low,high,q),b+.03,X-x,.063,.071,wood);
        }
      }
    }
    g.light=.6;g.box(0,(high+y+h)/2,b,a*2,y+h-high,.162,red);
    if(!g.far&&!entry)g.box(0,low,b+.02,2*a,.14,.264,red);
  });
  sides(g,w,d,n,(a,b)=>{
    const count=g.far?1:ceil(a/1.81),R=.155*k;
    for(let i=0;i<count;i++){
      const x=(2*i/count-1)*a;
      g.seed=random(y+x*2.4);g.light=.43;
      g.pole([x,y,b],[x,y+h-.37*k,b],R,red,g.near?12:6,R*.9);
      if(g.far)continue;
      g.turn(x,y,b,[[0,R*1.65,stone],[.18,R*1.35,brass],[.269,R*1.13,wood],[.36,R]],8);
      bracket(g,x,y+h-.94*k,b,k);
      if(g.near){
        for(const side of [-1,1]){
          if(!i&&side<0)continue;
          const low=y+h-1.36*k;
          g.pole([x,low,b],[x+side*.69*k,low+.51*k,b],.073*k,red,6);
          g.pole([x,low+.27*k,b],[x+side*.35*k,low+.51*k,b],.053*k,brass,6);
        }
        const X=x+a/count;
        g.box(X,y+h-.73*k,b,2*a/count,.367*k,.245,red);
        const r=a/count*.91,Y=y+h-.737*k,Z=b+.127;
        g.patch([X-r,Y-.137*k,Z],[X+r,Y-.137*k,Z],[X+r,Y+.137*k,Z],[X-r,Y+.137*k,Z],brocade,3,1);
        g.box(X,y+h-.92*k,b,2*a/count,.045*k,.296,brass);
      }
    }
    g.box(0,y+h-.406*k,b,a*2+.58*k,.34*k,.34*k,wood);
    if(!g.far)g.box(0,y+h-.168*k,b+.59*k,a*2+.75*k,.19*k,.23*k,red);
  });
  g.light=0;
}
function stairs(g,z,h,w,num){
  for(let i=0;i<num;i++){
    g.box(0,h*(i+.5)/num,z-.393*i,w,h/num+.02,.403,stone);
    if(!g.far)for(const s of [-1,1])g.box(s*w*.5,h*(i+.5)/num+.09,z-.393*i,.19,h/num+.23,.4,stone);
  }
}
function pavilion(g,n){
  const d=n===4?2.38:3.18;
  terrace(g,d+1,d+1,n,false);stairs(g,d+2.41,.72,2.4,4);
  storey(g,.73,d,d,3.88,n,true);
  roof(g,4.61,d+1.25,d+1.25,n===4?2.39:1.66,n);
  if(n===6){
    waist(g,4.82,6.53,2.16,6);
    roof(g,6.53,3.2,3.2,2.8,n,false);
  }
}
// 两层檐之间的小额枋、透光的花窗与倚柱。
function waist(g,y,top,d,n){
  sides(g,d,d,n,(a,b)=>{
    const h=top-y;
    g.light=.38;
    g.box(0,y+h*.15,b,a*2,.32*h,.26,wood);
    g.box(0,top-h*.125,b,a*2,.26*h,.29,red);
    g.light=.6;
    const u=y+h*.305,V=top-h*.23;
    g.patch([-a,u,b],[a,u,b],[a,V,b],[-a,V,b],paper);
    if(!g.far){
      g.pole([a,y,b],[a,top,b],h*.114,red,9);
      g.box(0,(V+u)*.5,b+.05,.092*h,V-u,.133*h,wood);
      g.box(0,u,b,.19+2*a,.09*h,.25*h,red);
      g.box(0,V,b,.23+2*a,.085*h,.25*h,brass);
      g.box(0,top-h*.09,b,.24+2*a,h*.15,.39*h,jade);
      if(g.near)bracket(g,a,top-.42*h,b,.48*h);
    }
    g.light=0;
  });
}
function tower(g,pagoda){
  const n=pagoda?8:4,levels=pagoda?7:3;
  const d=pagoda?5.03:4.12,w=pagoda?d:5.24;
  terrace(g,w+1.39,d+1.39,n,!pagoda);
  if(pagoda)stairs(g,d+3.09,.72,3.28,5);
  let y=.73;
  for(let i=0;i<levels;i++){
    const h=i===0?4.8:pagoda?3.76:4.36,a=w-i*(pagoda?.39:.73),b=d-i*(pagoda?.39:.54);
    if(i>0){
      const lift=pagoda?.32:.48;
      if(n===4)g.box(0,y+lift*.39,0,2*a-.4,lift+.18,2*b-.4,red);
      else g.frame(0,0,0,PI/n,()=>g.pole([0,y-.07,0],[0,y+lift,0],(b-.2)/cos(PI/n),red,n));
      y+=lift;
    }
    storey(g,y,a,b,h,n,false,i>0);
    y+=h;
    roof(g,y,a+1.73,b+1.73,i===levels-1?(pagoda?3.7:3.24):2.78,n,!pagoda||i%2===0);
  }
  if(pagoda){
    for(let i=0;i<8;i++)g.turn(0,y+3.78+i*.44,0,[[0,.29,gold],[.07,.79-i*.061,brass],[.27,.29,gold],[.52,.124]],10);
    finial(g,0,y+7.3,0,1.4);
  }
}
function gate(g){
  for(const s of [-1,1])for(const j of [0,1]){
    const x=s*(2.19+2.71*j),h=5.51-j*1.44;
    g.pole([x,0,0],[x,h,0],.24,red,10,.208);
    g.box(x,.172,0,.88,.35,1.84,stone);
    for(const b of [-1,1])g.pole([x,.12,b*.91],[x,1.68,0],.143,wood);
    if(!g.far)bracket(g,x,h-.89,0,1.05);
    if(!j)g.frame(s*3.71,0,0,0,()=>{
      g.box(0,4.13,0,3.3,.27,.38,wood);
      g.box(0,4.28,0,3.03,.27,.98,red);
      roof(g,4.24,1.99,1.35,1.08,4,false);
    });
  }
  g.light=.44;g.box(0,3.67,0,11,.369,.341,wood);g.box(0,4.937,0,6.37,.38,.37,red);
  g.box(0,4.44,0,2.81,.97,.23,brass);g.box(0,4.44,0,2.67,.86,.26,jade);
  for(const s of [-1,1])g.frame(0,0,0,s>0?0:PI,()=>{
    g.patch([-1.326,4.021,.135],[1.326,4.021,.135],[1.326,4.86,.135],[-1.326,4.86,.135],plaque);
    g.pole([1.32,3.83,.01],[2.18,4.91,.01],.104,red);
    if(s>0)g.box(0,5.28,0,4.82,.49,.37,wood);
    if(!g.far)g.patch([-2.28,5.08,.189],[2.28,5.08,.189],[2.28,5.45,.189],[-2.28,5.45,.189],brocade,6,1);
  });
  g.light=0;
  for(const s of [-1,1])hanging(g,s*1.57,3.55,0,1.23);
  roof(g,5.52,3.47,2.02,1.6);
}
function house(g,w,d){
  g.box(0,.08,0,w*2+.81,.58,d*2+.73,stone);
  storey(g,.35,w,d,3.57,4,false);
  roof(g,3.92,w+.96,d+.88,1.83);
}
function compound(g){
  terrace(g,6.88,4.82,4,false);
  storey(g,.73,5.89,3.88,5.1,4,false);
  roof(g,5.83,7.71,5.61,3.18);
  stairs(g,6.45,.73,3.54,5);
  for(const s of [-1,1]){
    g.frame(0,0,0,s*PI/2,()=>wall(g,17,8.71));
    g.frame(5.37*s,0,8.44,0,()=>wall(g,6.84,0));
  }
  wall(g,17,-8.36);
  g.frame(0,0,8.6,0,()=>gate(g),.61);
  stairs(g,11.89,.32,3.72,7);
}
function wall(g,len,z){
  g.box(0,.86,z,len,1.91,.396,lime);g.box(0,.29,z,len,.61,.55,stone);
  g.box(0,1.85,z,len+.14,.24,.68,tile);
  for(const s of [-1,1])g.box(s*len*.5,1,z,.39,2,.52,red);
}
function village(g){
  for(const [x,z,r,k] of [[-5.1,-4.55,.19,1.08],[5.21,-4.2,-.3,.88],[6.77,3.45,-.99,.72],[-5,4,.28,.66]])
    g.frame(x,0,z,r,()=>house(g,3.79,2.43),k);
  wall(g,13,-9.37);
  g.box(0,.035,4.47,2.14,.177,9.47,stone);
  g.box(0,.051,-.64,8.64,.168,2.96,stone);
  for(const s of [-1,1])g.frame(s*5.43,0,7.9,0,()=>wall(g,5.1,0));
  if(!g.far){
    // 井台、辘轳、晒柴和瓦罐。
    g.turn(2.65,0,2.14,[[0,1.06,stone],[.69,1.06,stone],[.72,1.13,stone],[.89,1.13,stone],[.89,.73,ink],[0,.73]],12);
    g.pole([1.67,2.21,2.14],[3.81,2.21,2.14],.128,wood,8);
    for(const s of [-1,1])g.box(2.65+s*.93,1.46,2.14,.12,1.78,.12,wood);
    g.pole([2.65,0,2.14],[2.65,2.21,2.14],.034,ink);
    for(let i=0;i<5;i++)g.pole([-5.35,.19,6.22+.18*i],[-3.76,.19,6.22+.18*i],.122,wood,7,.117,true);
    for(const x of [-2.05,-2.65])g.turn(x,0,1.8,[[0,.18,ink],[.47,.29,jade],[.61,.14,ink],[.69,.145,brass],[.71,.18]],10);
  }
  g.frame(0,-.19,10.78,0,()=>stairs(g,0,.32,2.81,5));
  for(const x of [-1,1])g.frame(x*2,0,7.4,0,()=>lampPost(g),.69);
}
function lampPost(g){
  g.box(0,.2,0,.61,.51,.61,stone);g.pole([0,.4,0],[0,3.86,0],.119,red,8,.086);
  g.box(0,3.5,.33,.161,.126,1.48,wood);g.pole([0,2.91,0],[0,3.5,.62],.076,wood);
  hanging(g,0,3.5,.86,1.14);finial(g,0,3.73,0,.44);
}
function walkway(g){
  // 栈道在底层转折，绕过吊脚柱折入崖壁。
  for(let i=0;i<16;i++){
    const x=i*.55-4.2,y=.12-i*.242;
    g.box(x,y,0,.56,.32,2.21,stone);
    if(i%3===0){
      g.pole([x,y-3.4,-1.61],[x,y,.89],.137,wood);
      g.pole([x,y-.24,.94],[x,y+1.2,.94],.083,red);
    }
  }
  g.pole([-4.2,1.22,.94],[4.05,-2.41,.94],.085,wood);
  g.box(5.57,-3.51,0,2.54,.39,2.21,stone);
  g.box(7.81,-3.51,-4.36,2.11,.39,10.98,stone);
  for(const x of [5.13,6.62,8.64]){
    g.pole([x,-3.74,.94],[x,-2.34,.94],.094,wood);
    g.pole([x,-3.94,.94],[x,-6.65,-2.62],.196,wood);
  }
  g.pole([4.05,-2.41,.94],[8.64,-2.41,.94],.09,wood);
  g.pole([8.64,-2.41,.94],[8.64,-2.41,-9.64],.09,wood);
  for(let j=0;j<6;j++){
    const z=-.82-j*1.76;
    g.pole([8.64,-3.74,z],[8.64,-2.34,z],.094,wood);
    g.pole([8.64,-3.78,z],[4.32,-6.29,z],.17,wood);
  }
  g.frame(7.74,-3.34,-8.08,PI,()=>lampPost(g),.71);
}

function belfry(g){
  g.frame(0,0,0,PI/8,()=>{
    g.pole([0,-1,0],[0,.9,0],24.3,stone,8,24,true);
    g.pole([0,.9,0],[0,1.23,0],19.83,stone,8,19.83,true);
    g.pole([0,1.23,0],[0,1.53,0],13.6,stone,8,13.6,true);
    g.pole([0,1.53,0],[0,1.61,0],9.6,brass,24,9.6,true);
  });
  rail(g,22,22,.9,8,true,true);stairs(g,24.96,.91,6.76,7);
  if(!g.far){
    g.turn(0,0,0,[[1.615,9.34,gold],[1.615,9.58,brass],[1.628,9.65,ink],[1.628,9.75,gold],[1.628,9.85]],80);
    const trigrams=[7,6,2,4,0,1,5,3];
    for(let i=0;i<8;i++)g.frame(0,1.545,0,tau*i/8,()=>{
      for(let j=0;j<3;j++){
        const z=10.33+j*.55;
        if(trigrams[i]&(1<<j))g.box(0,0,z,3.61,.042,.308,brass);
        else for(const x of [-1,1])g.box(x,0,z,1.54,.042,.308,brass);
      }
    });
  }
  sides(g,14,14,8,(a,b)=>{
    g.light=.34;
    g.pole([a,1.15,b],[a,28,b],.91,red,g.near?24:10,.78);
    g.turn(a,1.13,b,[[0,1.46,stone],[.53,1.46,stone],[.78,1.24,stone],[1.13,1.07,brass],[1.46,1.07,gold],[1.52,.92]],14);
    for(const y of [4.1,20.18,22.57,24.51])g.turn(a,y,b,[[0,.97,gold],[.092,.97,brass],[.38,.97,gold],[.472,.97]],12);
    g.box(0,24.71,b,2*a+1,.99,1.16,red);g.box(0,25.96,b,2*a+1,1.16,1.26,jade);
    for(const s of [-1,1]){
      g.pole([a*s,20.32,b],[a*s*.34,24.39,b],.42,wood,8);
      g.pole([a*s,22.64,b],[a*s*.21,24.39,b],.25,red,8);
      g.pole([a*s*.79,21.61,b],[a*s*.73,21.61,b+.85],.104,brass,7);
      hanging(g,a*s*.73,21.61,b+.76,s===1?2.1:1.71);
    }
    if(!g.far){
      for(let i=-1;i<2;i++) bracket(g,i*a*.578,26.31,b,2.76);
      bracket(g,a,25.35,b,3.96);
      g.box(0,25.28,b+.61,a*2,.11,.21,gold);
      g.box(0,27.31,b,2*a+2,.86,1.47,red);
    }
    g.light=0;
  });
  g.frame(0,0,0,PI/8,()=>{
    g.pole([0,26.14,0],[0,27.82,0],15.47,wood,8,15.47,true);
    if(!g.far)for(let j=0;j<5;j++){
      const r=12.7-2.07*j;
      g.turn(0,0,0,[[25.75,r-.38,gold],[25.72,r,jade],[25.72,r+.45,red],[26.29,r+.45]],8);
    }
  });
  for(let i=0;i<2;i++)g.frame(0,0,0,PI*i/2,()=>{
    g.box(0,25.21,0,28.88,1.62,1.48,wood);
    for(const s of [-1,1])g.box(s*1.27,25.21,0,.35,1.76,1.7,iron);
  });
  g.frame(0,27.53,0,0,()=>roof(g,0,6.94,6.94,2.98,8,false),2.78);
  waist(g,28,34.52,10.96,8);
  g.frame(0,34.26,0,0,()=>roof(g,0,5.39,5.39,4.24,8,false),2.78);
  for(let i=0;i<4;i++)g.frame(0,0,0,PI*(i+.5)/2,()=>{
    g.pole([0,1.1,19],[0,7,19],.164,iron,9);
    g.box(0,6.92,19,3.39,.199,.24,red);
    for(const x of [-1.4,1.4])hanging(g,x,6.86,19,1.65);
  });
}
// 链节在柱坐标中嵌套，断裂按段释放；相邻节的穿插角相差九十度。
function link(g,radius,y,theta,pitch,roll,width,size,m){
  const fine=g.near&&width>.1,n=fine?12:8,l=fine?6:4;
  const center=g.pos.length/3;
  for(let j=0;j<=n;j++){
    const a=j*tau/n,ca=cos(a),sa=sin(a);
    for(let i=0;i<=l;i++){
      const b=i*tau/l,s=sin(b),c=cos(b);
      function basis(x,Y,Z){
        const yy=Y*cos(roll)-Z*sin(roll),z=Y*sin(roll)+Z*cos(roll);
        return [x*cos(pitch)-yy*sin(pitch),yy*cos(pitch)+x*sin(pitch),z];
      }
      const [x,Y,z]=basis((size+width*c)*ca,(size*.53+width*c)*sa,width*s);
      const a0=theta+x/radius,C=cos(a0),S=sin(a0);
      const [dx,dy,dz]=basis(ca*c,sa*c,s);
      g.vertex([(radius+z)*S,y+Y,(radius+z)*C],[C*dx+S*dz,dy,C*dz-S*dx],j/n,i/l,m);
      const q=center+j*(l+1)+i;
      if(i&&j)g.ix.push(q-l-2,q-1,q,q-l-2,q,q-l-1);
    }
  }
}
function bellBody(g){
  g.motion=1;
  const steps=g.near?112:g.far?24:56;
  g.turn(0,0,0,[
    [18.8,.01,iron],[18.31,3.81,iron],[16.68,4.49,iron],[6.45,5.72,iron],[3.42,6.39,brass],
    [3.21,6.94,gold],[3.36,7.18,brass],[3.77,7.02,gold],[3.91,6.76,inscription],[6.37,6.14,gold],[6.54,6.35,brass],
    [6.89,6.26,brass],[7.01,6.01,face],[10.95,5.66,gold],[11.06,5.86,gold],[11.21,5.86,brass],[11.37,5.58,face],
    [16.13,5.21,brass],[16.26,5.45,gold],[16.5,5.45,brass],[16.66,5.15,inscription],[18.86,4.89,gold],
    [19.17,4.98,brass],[19.51,4.68,brass],[20.37,3.67,face],[21.13,2.34,gold],[21.26,2.39,brass],[21.56,.04]
  ],steps,8);
  for(let j=0;j<8;j++)g.frame(0,0,0,tau*j/8,()=>{
    g.pole([0,6.81,6.12],[0,19.27,4.94],.116,brass,8);
    if(g.far)return;
    for(const s of [-1,1])for(let i=0;i<3;i++){
      const y=12.11+i*1.47,z=5.49-.082*(y-12.1);
      g.pole([s*.564,y,z-.13],[s*.564,y,z+.27],.363,brass,10,.219,true);
      g.pole([s*.564,y,z+.26],[s*.564,y,z+.3],.205,gold,9,.18,true);
    }
    g.pole([0,8.94,5.84],[0,8.94,6.06],.82,brass,18,.68,true);
    g.pole([0,8.94,6.06],[0,8.94,6.14],.53,gold,18,.46,true);
  });
  for(const s of [-1,1]){
    g.pole([s*2,20.8,0],[s*1.77,22.72,0],.65,brass,12,.42);
    g.pole([s*1.77,22.72,0],[s*.77,23.89,0],.427,gold,12,.37);
  }
  g.pole([-.77,23.89,0],[.77,23.89,0],.381,brass,12);
  g.motion=0;g.pole([0,23.61,0],[0,25.37,0],.511,iron,10);
  for(let h=0;h<3;h++){
    const count=40;
    for(let i=0;i<count;i++){
      const a=i*tau/count,alt=2.74*h+4.97,b=h%2===0?1:-1,t=alt+2.77+b*2.37*sin(a*2.0+h*1.4);
      const R=6.41-.091*(t-6.47)+.147*h;
      const arc=tau*(floor(i/4)*4+1.5)/count;
      g.motion=2+arc;g.phase=random(h*29+floor(i/4))*3.5;
      g.seed=alt+2.77+b*2.37*sin(arc*2+h*1.4);
      if(!g.far)link(g,R,t,a,Math.atan(b*4.74*cos(a*2+h*1.4)/R),PI*(i%2)*.5,.134,.631,iron);
      else{
        const c=a+tau/count;
        g.pole([R*sin(a),t,R*cos(a)],[R*sin(c),alt+2.77+b*2.37*sin(c*2+h*1.4),R*cos(c)],.227,iron,4);
      }
    }
  }
  g.motion=g.phase=0;
}

function bridgeChain(g,x,y,z,h,b){
  // 细锁链每隔一跨落到木桩，中垂约两掌。
  const count=2*ceil((b-z)/.46);
  for(let j=0;j<count;j++){
    const t=(j+.5)/count;
    const angle=Math.atan2(h-y+.74*(2*t-1),b-z);
    g.frame(x,mix(y,h,t)-.74*t*(1-t),mix(z,b,t),-PI/2,()=>{
      const R=3.2;
      g.frame(0,0,-R,0,()=>link(g,R,0,0,angle,PI*(j%2)*.5,.024,.146,iron));
    });
  }
}
// 所有桥共用 16 米标准跨。桥线按索的弧垂和两端高差分段定形。
const span=16;
function bridge(g){
  const length=span,at=t=>[0,.27,t*length];
  const count=g.far?1:ceil(length/.56);
  for(let i=0;i<count;i++){
    const [,y,z]=at(i/count),[,h,b]=at((i+1)/count),w=1.34+.068*random(i);
    g.seed=random(i*2.71);
    const gap=g.far?0:.032;
    g.block([-w,y-.2,z],[w,y-.2,z],[w,h-.2,b-gap],[-w,h-.2,b-gap],.2,wood,2*w,b-z);
    if(g.near)for(const x of [-1.07,1.07])g.pole([x,(y+h)*.5-.033,(z+b)*.5],[x,(y+h)*.5+.02,(z+b)*.5],.051,iron,6,.038,true);
  }
  const sections=g.far?1:ceil(length/3.22);
  for(let j=0;j<sections;j++){
    const [,y,z]=at(j/sections),[,h,b]=at((j+1)/sections);
    for(const x of [-1.12,1.12]){
      g.pole([x,y-.19,z],[x,h-.19,b],.151,iron,5);
      g.pole([x,y+1.17,z],[x,h+1.17,b],.067,wood,5);
      g.pole([x,y-.28,z],[x,y+1.26,z],.097,wood,6);
      if(g.near){
        bridgeChain(g,x,y+.79,z,h+.79,b);
        g.pole([x,y+1.06,z],[x,y+1.27,z],.121,iron,7,.099,true);
      }
      if(!g.far&&j%5===0){
        g.pole([x,y+1.23,z],[x*1.4,y+1.23,z],.065,wood);
        hanging(g,x*1.34,y+1.24,z,.8);
      }
    }
  }
}

const builders={
  ting:g=>pavilion(g,4),hex:g=>pavilion(g,6),lou:g=>tower(g,false),ta:g=>tower(g,true),
  gate,compound,village,lampPost,walkway,belfry,bellBody,bridge
};
function choose(r,q){
  if(r>14)return q<.28?'ta':q<.52?'village':q<.78?'compound':'lou';
  if(r>=6)return q<.42?'lou':q<.79?'hex':q<.9?'gate':'ting';
  return r<3.6?'lampPost':'ting';
}
const sizes={ting:4.65,hex:5.2,lou:8.24,ta:8,gate:5.73,compound:13.8,village:13.8,lampPost:2};
const bounds={ting:9,hex:11,lou:21,ta:42,gate:8,compound:15,village:14,lampPost:5,walkway:7,belfry:51,bellBody:27};

export async function create(ctx,sites){
  const {scene,cam}=ctx;
  const uniforms={aNight:{value:1},aRing:{value:-1}};
  const loader=new T.TextureLoader();
  await Promise.all(textures.map(async name=>{
    const tex=await loader.loadAsync('assets/arch-'+name+'.png');
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.flipY=false;tex.anisotropy=4;
    uniforms['a_'+name]={value:tex};
  }));
  const material=ctx.mat({vert,frag,uniforms});
  const bronze=ctx.mat({vert,frag,uniforms,defines:{ARCH_BELL:1}});
  const plank=ctx.mat({vert,frag,uniforms,defines:{ARCH_BRIDGE:1}});
  const groups=new Map(),lamps=[],graves=sites.grave||ctx.world?.spots.grave;
  // 可用半径只保证平地，不等于崖口。找第一处急落，保持背面石础落地。
  const probe=v(),down=v(0,-1,0);
  function ledge(x,y,z,yaw,r,k){
    const offset=r-2.52*k;
    if(!ctx.world)return offset;
    const s=sin(yaw),c=cos(yaw);
    function drop(d){
      probe.set(x+s*d,y+3*k,z+c*d);
      return ctx.world.ray(probe,down,12*k)/k-3;
    }
    let out=offset;
    for(let j=0;j<12;j++){
      const d=offset+1.32*k*j;
      const back=drop(d-3.95*k);
      if(back>2.8||back<-.45)break;
      out=d;
      if(drop(d+4.13*k)>5.94)break;
    }
    return out;
  }
  function put(name,x,y,z,yaw,k){
    const m=new T.Matrix4().makeRotationY(yaw).scale(v(k,k,k)).setPosition(x,y,z);
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push({m,k});
    return m;
  }
  for(let i=0;i<sites.flat.length;i++){
    const {p:[x,y,z],r,yaw}=sites.flat[i],q=random(i*4.7+x+z*.67);
    if(random(x*.053+z*.067+i)>.681)continue;
    if(hypot(x-sites.bell.p[0],z-sites.bell.p[2])<sites.bell.r+r)continue;
    if(graves?.some(a=>{
      const [aX,aY,aZ]=a.p;
      return hypot(x-aX,y-aY,z-aZ)<a.r+r;
    }))continue;
    const name=choose(r,q),k=min(r/sizes[name],.89+random(x+78*z)*.31+(r>14?.23:0));
    const out=name==='lou'?ledge(x,y,z,yaw,r,k):0,X=x+sin(yaw)*out,Z=z+cos(yaw)*out;
    put(name,X,y,Z,yaw,k);
    if(name==='lou'&&r>8)put('walkway',X+sin(yaw)*6.52*k,y+.44*k,Z+cos(yaw)*6.52*k,yaw,k);
    const front=name==='lou'?4.04:name==='gate'?0:1.89;
    lamps.push({p:v(X+sin(yaw)*front*k,y+3.26*k,Z+cos(yaw)*front*k),r:k*11,color:v(5.6,1.91,.45)});
  }
  for(const {a,b} of sites.bridge){
    const dx=b[0]-a[0],dz=b[2]-a[2],length=hypot(dx,dz);
    const count=ceil(length/span),yaw=Math.atan2(dx,dz);
    const level=t=>mix(a[1],b[1],t)-4*t*(1-t)*min(length*.085,16);
    for(let j=0;j<count;j++){
      const t=j/count,u=(j+1)/count,h=level(t);
      const m=put('bridge',a[0]+dx*t,h,a[2]+dz*t,yaw,1);
      m.elements[8]=dx/(count*span);
      m.elements[9]=(level(u)-h)/span;
      m.elements[10]=dz/(count*span);
    }
  }
  const [bx,by,bz]=sites.bell.p;
  put('belfry',bx,by,bz,0,1);put('bellBody',bx,by,bz,0,1);
  lamps.push({p:v(bx,by+9,bz+8.4),r:22,color:v(18,6,1.5)});
  const bell={pos:v(bx,by+11.35,bz),ring(){uniforms.aRing.value=0;}};
  const batches=[];
  for(const [name,objects] of groups){
    const build=builders[name],mats=name==='bellBody'?bronze:name==='bridge'?plank:material;
    const levels=[];
    for(let i=0;i<3;i++){
      const g=new Joinery(i);build(g);
      const geometry=g.finish(),mesh=new T.InstancedMesh(geometry,mats,objects.length);
      mesh.name='arch.'+name+'.'+i;
      mesh.frustumCulled=false;mesh.count=0;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if(i===0)mesh.layers.enable(1);
      if(i===1){mesh.layers.enable(2);mesh.layers.enable(4);}
      if(i===2){mesh.layers.enable(3);mesh.layers.enable(4);}
      scene.add(mesh);levels.push(mesh);
    }
    // 近处投向第二层阴影不必再画一遍瓦当、椽子和链节。
    const proxy=new T.InstancedMesh(levels[1].geometry,mats,objects.length);
    proxy.name='arch.'+name+'.shadow';proxy.layers.set(2);proxy.layers.enable(4);
    if(name==='ta'||name==='bridge'){
      levels[0].layers.disable(1);proxy.layers.enable(1);
    }
    proxy.frustumCulled=false;proxy.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(proxy);
    const sphere=levels[0].geometry.boundingSphere;
    for(const a of objects){a.center=sphere.center.clone().applyMatrix4(a.m); a.radius=a.k*sphere.radius;}
    for(const m of levels)m.slots=[];
    proxy.slots=[];
    batches.push({name,objects,levels,proxy});
  }
  const look=v(),delta=v();
  function append(mesh,entry){
    const i=mesh.count++;
    if(mesh.slots[i]===entry)return;
    mesh.slots[i]=entry;
    mesh.setMatrixAt(i,entry.m);
    mesh.instanceMatrix.needsUpdate=true;
  }
  function update(dt){
    if(uniforms.aRing.value>=0)uniforms.aRing.value+=dt;
    cam.getWorldDirection(look);
    const cut=Math.cos(Math.atan(Math.tan(cam.fov*PI/360)*hypot(1,cam.aspect)));
    for(const {objects,levels,proxy,name} of batches){
      for(const mesh of levels)mesh.count=0;
      proxy.count=0;
      for(const a of objects){
        delta.subVectors(a.center,cam.position);
        const dist=delta.length();
        if(dist>260+a.radius&&delta.dot(look)<-a.radius+cut*dist)continue;
        const d=(dist-a.radius)/a.k;
        const level=d<(name==='bridge'?31:57)?0:d<205+(bounds[name]||10)*2?1:2,mesh=levels[level];
        append(mesh,a);
        if(level===0)append(proxy,a);
      }
      proxy.visible=proxy.count!==0;
      for(const mesh of levels)mesh.visible=mesh.count!==0;
    }
  }
  return {update,lamps,bell,setNight(k){
    if(uniforms.aNight.value===k)return;
    uniforms.aNight.value=k;
    for(const l of lamps)l.color.set(5.6*k,1.91*k,.45*k);
    lamps.at(-1).color.set(18*k,6*k,1.5*k);
  }};
}
