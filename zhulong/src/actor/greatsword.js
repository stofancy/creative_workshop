// 万剑归一：一把几百米长的汉剑。底下是一层实心暗钢剑体，面上一万把小剑像鳞片一样压着排。
// 剑的本地坐标和小剑一样：+Z 剑尖，X 剑宽，Y 剑面法线，原点在剑格，长度单位是「剑格到剑尖 = 1」。
import * as THREE from 'three';
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, sat = x => Math.min(1, Math.max(0, x)), lerp = (a, b, k) => a + (b - a) * k, PI = Math.PI;

// ———————————————— 剑形：JS 摆小剑、建模和 GLSL 逐像素求法线用的是同一套式子 ————————————————
const AR = .60, TL = .185, GRIP0 = -.034, GRIP1 = -.205; // 棱线在半宽的六成处；收锋长度；柄的两头
const tipK = z => 1 - Math.pow(1 - sat((1 - z) / TL), 1.75);
const hw = z => (.0450 - .0085 * z - .0026 * Math.sin(sat(z / .82) * PI)) * tipK(z);
const th = z => .0142 * (1 - .30 * z) * Math.pow(tipK(z), .85);
const full = (a, z) => ss(.075, .165, a) * ss(.565, .43, a) * ss(-.022, .0, .735 - z - .030 * Math.pow((a - .32) / .24, 2)); // 血槽：两壁陡，底平，尽头圆收
const sec = (a, z) => a < AR ? lerp(1, .60, a / AR) - .27 * full(a, z) : .60 * (1 - a) / (1 - AR);
const hgt = (x, z) => { const w = hw(z); return th(z) * Math.max(0, sec(Math.min(1, Math.abs(x) / Math.max(w, 1e-5)), z)); };
const along = z => z < 0 ? sat((z + .27) / .27) * .1 : .1 + .9 * z; // 成形的先后：剑首 0，剑格 .1，剑尖 1
// 剑格：两肩往剑尖微微抬起的厚板，正中鼓出兽面
const gz = s => -.012 + .026 * Math.pow(Math.abs(s), 2.2), GX = .083;
const grd = (s, a) => { const q = Math.abs(s), end = Math.pow(Math.max(0, 1 - Math.pow(q, 9)), .5), fl = Math.exp(-Math.pow((q - .86) * 7, 2)), rz = (.0225 - .0065 * q + .0050 * fl) * end, ry = (.0215 - .0090 * q + .0030 * fl + .0065 * Math.exp(-Math.pow(q * 4.6, 2))) * end, c = Math.cos(a), k = Math.sin(a), e = .42; return [s * GX, Math.sign(k) * Math.pow(Math.abs(k), e) * ry, gz(s) + Math.sign(c) * Math.pow(Math.abs(c), e) * rz]; };
// 柄和剑首：扁圆的旋转体
const PZ = [.046, .076]; // 刻铭文的一段，不铺剑鳞
const RING = [.035, .335, .665, .965], gr = u => { let r = .0170 + .0022 * Math.sin(u * PI) - .0008 * u; for (const c of RING) r += .0036 * ss(.024, .012, Math.abs(u - c)); return r; };
const PM = [[-.203, .0185], [-.210, .0195], [-.2155, .0245], [-.2215, .0330], [-.2270, .0385], [-.2335, .0405], [-.2400, .0392], [-.2445, .0350], [-.2440, .0300], [-.2405, .0262], [-.2405, .0215], [-.2465, .0150], [-.2490, .0070], [-.2495, 0]], FL = .74;

const SHAPE = /* glsl */`
float tipK(float z){ return 1.-pow(1.-sat((1.-z)/${TL}),1.75); }
float hwz(float z){ return (.0450-.0085*z-.0026*sin(sat(z/.82)*PI))*tipK(z); }
float thz(float z){ return .0142*(1.-.30*z)*pow(tipK(z),.85); }
float fulK(float a,float z){ float k=(a-.32)/.24; return smoothstep(.075,.165,a)*smoothstep(.565,.43,a)*smoothstep(-.022,0.,.735-z-.030*k*k); }
float hgt(vec2 p){ float a=min(1.,abs(p.x)/max(hwz(p.y),1e-5)); return thz(p.y)*(a<${AR.toFixed(2)}?mix(1.,.60,a/${AR.toFixed(2)})-.27*fulK(a,p.y):.60*(1.-a)/${(1 - AR).toFixed(2)}); }
float along(vec3 p){ return p.z<0.?sat((p.z+.27)/.27)*.1:.1+.9*p.z; }
/* 剑鳞：一排压一排的小剑身，尖朝前，从剑脊往两边排成人字。q 横向按列、纵向按排；返回 列 排 横-1..1 纵0..1，sh 是上面那片剑尖投下的暗 */
vec4 leaf(vec2 q,out float sh){ sh=1.; for(int k=2;k>=0;k--){ float r=floor(q.y)-float(k), v=(q.y-r)/2.5, x=q.x+.5*mod(r,2.); if(v>1.) continue; float u=(fract(x)-.5)*2., w=v<.70?.97:.97*pow((1.-v)/.30,.8); if(abs(u)<w||k==0) return vec4(floor(x),r,u/max(w,.02),v); sh=min(sh,smoothstep(-.02,.42,abs(u)-w)); } return vec4(0.); }
vec2 leafQ(vec3 p){ float x=abs(p.x)/.0025; return vec2(x+.02,p.z/.0076+100.-x*.20); }
`;

// ———————————————— 建模 ————————————————
function build() {
  const P = [], N = [], T = [], I = [], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  /* 参数曲面：us × vs 的格子，法线用差分，out 给一个点判朝外 */
  const patch = (us, vs, f, part, ref) => { const b = P.length / 3, n = vs.length, e = 1e-3; for (const u of us) for (const v of vs) { const p = f(u, v), r = ref(p); let m = crs(sub(f(Math.min(us.at(-1), u + e), v), f(Math.max(us[0], u - e), v)), sub(f(u, v + e), f(u, v - e))); const l = Math.hypot(...m); m = l > 1e-14 ? m.map(x => x / l) : [0, 0, Math.sign(p[2] - r[2]) || 1]; if (m[0] * (p[0] - r[0]) + m[1] * (p[1] - r[1]) + m[2] * (p[2] - r[2]) < 0) m = m.map(x => -x); P.push(...p); N.push(...m); T.push(part); }
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = b + i * n + j, q = [a, a + n, a + n + 1, a + 1], A = k => P.slice(q[k] * 3, q[k] * 3 + 3), g = crs(sub(A(1), A(0)), sub(A(3), A(0))), g2 = crs(sub(A(2), A(1)), sub(A(3), A(2))), s = N.slice(q[2] * 3, q[2] * 3 + 3), w = (g[0] + g2[0]) * s[0] + (g[1] + g2[1]) * s[1] + (g[2] + g2[2]) * s[2]; w > 0 ? I.push(q[0], q[1], q[2], q[0], q[2], q[3]) : I.push(q[0], q[2], q[1], q[0], q[3], q[2]); } };
  const rng = (n, f = x => x) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const zs = [...rng(26, u => -.012 + .70 * u), ...rng(10, u => .70 + .05 * u).slice(1), ...rng(26, u => .75 + .25 * (1 - Math.pow(1 - u, 1.6))).slice(1)], half = [0, .04, .075, .105, .135, .165, .25, .34, .43, .475, .52, .565, .60, .72, .86, 1], xs = [...half.slice(1).reverse().map(x => -x), ...half];
  for (const s of [1, -1]) patch(zs, xs, (z, a) => { const w = hw(z); return [a * w, s * hgt(a * w, z), z]; }, 0, p => [p[0] * .5, 0, p[2]]);
  patch(rng(48, u => { u = u * 2 - 1; return Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.5)); }), rng(28, u => u * 2 * PI), grd, 1, p => [p[0] * .96, 0, gz(p[0] / GX)]);
  const gu = [0]; for (const c of RING) gu.push(c - .024, c - .012, c + .012, c + .024); gu.push(1); for (const u of [.09, .14, .19, .24, .29, .42, .5, .58, .74, .80, .86, .91]) gu.push(u); gu.sort((a, b) => a - b);
  const an = rng(28, u => u * 2 * PI); patch(gu.map(sat), an, (u, a) => { const r = gr(u); return [Math.cos(a) * r, Math.sin(a) * r * FL, lerp(GRIP0 + .004, GRIP1, u)]; }, 2, p => [0, 0, p[2]]);
  patch(rng(39), an, (u, a) => { const k = Math.min(PM.length - 1.001, u * (PM.length - 1)), i = Math.floor(k), z = lerp(PM[i][0], PM[i + 1][0], k - i), r = lerp(PM[i][1], PM[i + 1][1], k - i); return [Math.cos(a) * r, Math.sin(a) * r * FL, z]; }, 3, () => [0, 0, -.226]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('pt', new THREE.Float32BufferAttribute(T, 1)); g.setIndex(I); return g;
}

// ———————————————— 铭文：错金「萬劍歸一」，刻在剑格前的两道血槽里 ————————————————
function script() {
  const c = document.createElement('canvas'), W = 128, H = 512; c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 7;
  /* 篆书笔画，每字 100×110 的格子 */
  const L = [
    ['M22 8V30', 'M12 18H42', 'M34 8V30', 'M66 8V30', 'M56 18H88', 'M78 8V30', 'M24 38H76V62H24Z', 'M24 50H76', 'M50 38V84', 'M14 104V74H86V104', 'M50 84Q32 88 32 98', 'M50 84Q68 88 68 98'],
    ['M30 6Q24 20 8 28', 'M30 6Q38 20 54 26', 'M20 32H42', 'M12 42H28V56H12Z', 'M36 42H52V56H36Z', 'M20 60Q20 82 8 102', 'M20 74Q28 90 30 102', 'M44 60Q44 82 34 100', 'M44 74Q52 90 54 102', 'M70 10V78', 'M90 6V88Q90 104 74 102'],
    ['M26 6V18', 'M12 18H42V34H12Z', 'M12 44H42V58H12Z', 'M12 34V62', 'M26 62V100', 'M26 78H44', 'M10 74V100H46', 'M56 22V10H92V22', 'M74 10V44', 'M58 34H92', 'M56 56V46H92V56', 'M74 46V102', 'M62 62V78', 'M86 62V78'],
    ['M12 54Q30 46 50 54T88 54'],
  ];
  L.forEach((s, i) => { g.setTransform(1.06, 0, 0, 1.06, 11, 8 + i * 126); s.forEach(p => g.stroke(new Path2D(p))); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t;
}

const VERT = /* glsl */`
uniform vec3 uGp[2]; uniform vec4 uGq[2]; uniform float uGl[2]; in float pt; out vec3 vL; flat out float vPt;
vec3 qrt(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void vtx(out vec3 P,out vec3 Q,out vec3 N){ vL=position; vPt=pt; vec3 p=position;
#ifdef DEPTH_PASS
  if(projectionMatrix[3][3]<.5){ if(pt<.5) p.xy*=1.3; else { p.xy*=1.15; p.z+=.03; } } /* 只有龙眼那张影图是透视的：剑正对着它，影子往前放宽一圈，剑身自己就不会蹭出火斑，也不会被烙上灼痕 */
#endif
  P=uGp[0]+qrt(uGq[0],p*uGl[0]); Q=uGp[1]+qrt(uGq[1],position*uGl[1]); N=qrt(uGq[0],normal); }`;
const CUT = /* glsl */`
in vec3 vL; flat in float vPt; uniform vec2 uK; uniform vec4 uHs; uniform vec4 uGq[2]; uniform float uGl[2],uPow; uniform sampler2D tSc; uniform vec4 uEye;
${SHAPE}
/* 每一小片有自己的先后：成形时参差地长上去，散开时一片片碎掉 */
float piece(){ float h; vec2 id; if(vPt<.5){ float s; vec4 l=leaf(leafQ(vL),s); id=l.xy+vec2(vL.x>0.?0.:31.,vL.y>0.?0.:57.); } else { float s; vec4 l=leaf(vPt>1.5?vec2(atan(vL.y,vL.x)*4.,vL.z/.0085+90.):vec2(vL.x/.0045+60.,vL.z/.0085+90.),s); id=l.xy+vPt*17.; } return hash2(id+3.); }
/* 碎的先后：从剑柄往剑尖剥，刺进去的那头留到最后，夹着成块的参差 */
float gone(float h){ return mix(mix(h,vnoise(vL*vec3(60.,60.,26.)),.5),along(vL),.5); }
bool cut(){ float h=piece(); if(uK.x-along(vL)<(h-.5)*.085) return true; if(uK.y>0.&&gone(h)<uK.y) return true;
  vec3 a=uHs.xyz-uCam; float L=length(a); a/=L; vec3 q=vP-uCam; float t=dot(q,a); q-=a*t; float k=smoothstep(1.5,7.,length(vP-uCam)); if(uHs.w>.5&&t<L) k*=smoothstep(1.1,2.6,length(q)*L/max(t,.3)); return ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.))>=k; } /* 贴着镜头的、挡在主角前面的化开 */`;
const FRAG = /* glsl */`
vec3 qri(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
/* 钢照见的东西：头上的天、脚下被照亮的云海、天边一圈暗山 */
vec3 steelEnv(vec3 R,float ro){ float w=.05+ro*.5; float sea=smoothstep(w,-w,R.y+.03); vec2 k=normalize(uKeyDir.xz+1e-4),q=normalize(R.xz+1e-4); vec3 c=uKeyCol*(.15+.36*(.62-.38*dot(k,q)))*sat(uKeyDir.y*1.6+.12)+uAmbDown*.45;
  float hz=exp(-pow((R.y-.10)/(.10+ro*.3),2.)); return c*sea*(.7+.6*vnoise(R*vec3(3.,9.,3.)+7.))+mix(vec3(lum(uSkyHor)),uSkyHor,.55)*1.5*hz*(1.-.7*exp(-pow((R.y-.015)/(.03+ro*.1),2.))); }
float ln(float d,float w){ return smoothstep(w,w*.35,abs(d)); }
/* 剑格的兽面：双目、眉、鼻、向外翻卷的角。x 高度，y 错金 */
vec2 mask(vec2 p){ vec2 q=vec2(abs(p.x),p.y-(-.012+.026*pow(abs(p.x)/${GX},2.2)))/.0225; float r2=max(abs(q.y)-.80,q.x-3.35), h=0.,g=0.;
  float rim=ln(abs(r2)-.05,.075); h+=rim*.7; g+=rim;
  vec2 e=q-vec2(.78,-.05-.12*(q.x-.78)); e.x*=.72; float de=length(e); float eye=ln(de-.30,.065); h+=eye+.9*smoothstep(.20,.0,de); g+=eye+smoothstep(.13,.09,de);
  float br=ln(q.y-.42-.18*sin((q.x-.2)*2.1),.085)*step(.16,q.x)*step(q.x,1.55); h+=br; g+=br; float no=ln(q.x-.12-.10*smoothstep(.1,-.6,q.y),.06)*step(q.y,.55)*step(-.62,q.y); h+=no; g+=no;
  for(int i=0;i<2;i++){ vec2 c=q-(i==0?vec2(1.92,.02):vec2(2.80,.10)); float R=i==0?.60:.46,r=length(c),a=atan(c.y,i==0?c.x:-c.x)/6.2832; float sp=ln((fract(r/.24-a)-.5)*.24,.062)*step(r,R)*step(.07,r); h+=sp*.8; g+=sp; }
  float tooth=ln(abs(fract(q.x*3.2)-.5)*.5-(q.y+.78)*.9,.05)*step(q.x,.75)*step(q.y,-.46)*step(-.80,q.y); h+=tooth*.6; g+=tooth*.8; return vec2(h,sat(g)); }
/* 柄上的缠带：两股扁带交叉，菱形孔里露出底下的鎏金 */
vec2 wrap(vec3 p){ float a=atan(p.y/${FL},p.x)/6.2832,z=p.z/.0145; float b1=abs(fract(z+a*2.)-.5)*2.,b2=abs(fract(z-a*2.)-.5)*2.; float w1=smoothstep(.62,.30,b1),w2=smoothstep(.62,.30,b2); float ov=step(.5,fract(floor(z+a*2.)*.5+floor(z-a*2.)*.5)); float h=max(w1*(.75+.25*ov),w2*(1.-.25*ov)); return vec2(h,sat(w1+w2)); }
float rel(vec3 p){ if(vPt<1.5) return mask(p.xz).x*.0009; if(vPt<2.5){ float u=(p.z-(${(GRIP0 + .004).toFixed(4)}))/(${(GRIP1 - GRIP0 - .004).toFixed(4)}); float rg=1.; ${RING.map(c => `rg=min(rg,smoothstep(.020,.028,abs(u-${c.toFixed(3)})));`).join('')} return wrap(p).x*.0016*rg; }
  float r=length(p.xy*vec2(1.,${(1 / FL).toFixed(3)})),a=atan(p.y/${FL},p.x); return p.z<-.2385?(.5+.5*cos(a*8.))*smoothstep(.013,.019,r)*smoothstep(.027,.022,r)*.0016+ln(r-.0335,.0012)*.0008:ln(fract(a*16./6.2832)-.5,.30)*ln(p.z+.2335,.0042)*.0012; }
void shade(inout Surf s){
  vec3 gn=vec3(0.); float px=length(fwidth(vL))*.7, al=along(vL); vec3 no,cold=vec3(.10,.46,1.),hot=vec3(.62,.93,1.); s.metal=1.; float glo=0.,sil=0.,hmn=0.,er=.3; /* er：照见天和云时用的粗糙度；打光用的 rough 要粗得多，不然月亮在几十米宽的平面上会烧成一片白 */
  bool back=!gl_FrontFacing;
  if(vPt<.5){ // 剑身
    float w=max(hwz(vL.z),1e-5), a=min(1.,abs(vL.x)/w), sx=sign(vL.x), sd=sign(vL.y), e=max(.00012,px*.5); float dx=(hgt(vL.xz+vec2(e,0.))-hgt(vL.xz-vec2(e,0.)))/(2.*e), dz=(hgt(vL.xz+vec2(0.,e))-hgt(vL.xz-vec2(0.,e)))/(2.*e); no=normalize(vec3(-dx,sd,-dz));
    float bev=smoothstep(${AR.toFixed(2)}-.012,${AR.toFixed(2)}+.012,a), rid=1.-smoothstep(.055,.080,a), ful=fulK(a,vL.z), mic=smoothstep(.945,.965,a);
    float sh; vec4 l=leaf(leafQ(vL),sh); vec2 id=l.xy+vec2(sx*31.,sd*57.); vec3 h=hash33(vec3(id,5.)); float lod=smoothstep(.0016,.0005,px), pan=(1.-rid)*smoothstep(.0,.006,min(vL.z-${PZ[0]},${PZ[1]}-vL.z))*step(a,.50), lay=(1.-rid)*(1.-bev)*(1.-pan), u=l.z, v=l.w;
    /* 每片小剑：中脊两坡、尖上的斜面朝前——迎着龙眼的那点金光就落在这里 */
    float tp=smoothstep(.66,.74,v); vec3 ln_=vec3(sx*(-sign(u)*smoothstep(.05,.16,abs(u))*(.26-.10*tp)+(h.x-.5)*.16),0.,(h.y-.5)*.06+.12*tp); gn=vec3(ln_.x,0.,.62*tp)*lay*lod*(.5+h.z); no=normalize(no+vec3(ln_.x,0.,ln_.z)*lay*lod);
    float dg=vnoise(vec3(vL.x*900.,vL.z*90.,sd*3.)), hz=vnoise(vec3(vL.x*2600.,vL.z*60.,9.));
    vec3 dark=vec3(.070,.075,.088), mid=mix(vec3(.070,.077,.092),vec3(.42,.44,.48),h.z*h.z*h.z); s.alb=mix(dark,mid*mix(.62,1.,smoothstep(.0,.55,v)),lod); s.rough=mix(.52,.42+.18*h.x,lod); er=mix(.5,.30+.2*h.x,lod);
    s.ao=mix(.80,(.30+.70*sh)*mix(.60,1.,smoothstep(.0,.45,v)),lod*lay)*(1.-.40*ful);
    /* 刃面：先是一层层折叠锻打的暗花纹钢，过了起伏的刃纹才是磨亮的硬钢，最外一线是开了锋的口 */
    { float wn=vnoise(vec3(vL.x*240.,vL.z*24.,sd*7.)), wg=mix(.5,.5+.5*sin((wn*2.4+vL.x*170.+hz*.05)*24.),smoothstep(.0007,.0002,px)); float hw_=.80+.09*(vnoise(vec3(vL.z*62.,sx*9.,sd))-.5)+.035*(vnoise(vec3(vL.z*230.,sx*5.,sd))-.5), hm=smoothstep(-.02,.03,a-hw_); 
    s.alb=mix(s.alb,mix(vec3(.070,.074,.085)*(.45+1.0*wg)*(.7+.6*dg),vec3(.50,.53,.58)*(.80+.35*hz),hm),bev); s.rough=mix(s.rough,mix(.50,.46,hm),bev); er=mix(er,mix(.34-.10*wg,.16+.08*dg,hm),bev); s.ao=mix(s.ao,1.,bev); no=normalize(no+vec3((hz-.5)*.10+(wg-.5)*.05*(1.-hm),0.,0.)*bev); s.alb=mix(s.alb,vec3(.95,.96,.98),mic); s.rough=mix(s.rough,.36,mic); hmn=hm; }
    /* 棱上磨出的亮线 */
    float ar=exp(-pow((a-${AR.toFixed(2)})/max(.012,px/w*.8),2.)); s.alb=mix(s.alb,vec3(.86,.88,.92),ar*.8); s.alb=mix(s.alb,vec3(.34,.37,.42),rid); s.rough=mix(s.rough,.42,rid); er=mix(er,.22,rid); s.ao=mix(s.ao,1.,rid);
    /* 错金铭文 */
    if(pan>0.){ float xr=-vL.x*sd; /* 从外面看，右手边是 -X */ vec2 t=vec2((abs(vL.x)-.0132)/.0112*sign(xr)+.5,(${PZ[1]}-.002-vL.z)/.0252); float k=t.x>0.&&t.x<1.&&t.y>0.&&t.y<1.?texture(tSc,vec2(t.x,t.y*.5+(xr>0.?0.:.5))).r:0.; s.alb=mix(s.alb,mix(vec3(.10,.11,.13)*(.7+.6*dg),vec3(.98,.70,.30),k),pan); s.rough=mix(s.rough,mix(.42,.22,k),pan); s.ao=mix(s.ao,1.,pan); }
    /* 剑意：沿脊线一段段往剑尖跑，槽壁上沾一点反光 */
    float z=vL.z, f1=fract(z*3.1-uTime*.62), run=pow(1.-f1,5.)*smoothstep(0.,.13,f1)+.55*pow(1.-fract(z*7.3-uTime*1.17+.37),7.); run*=.6+.8*vnoise(vec3(z*60.,uTime*2.,sd)); float line=exp(-pow(a/max(.016,px/w*.55),2.));
    glo=(line*(.16+2.6*run)+exp(-a*13.)*(.012+.22*run))*smoothstep(1.02,.93,z)+(.03+.22*uEye.z)*smoothstep(.62,1.,a)+(.30+.9*uEye.z)*smoothstep(1.-max(.05,px/w*1.6),1.,a);
    /* 远看时中间隔着一层金雾，刃面要翻出整片的银光才压得住 */
    sil=uEye.z*smoothstep(.00035,.0009,px)*(bev*(.40+.22*hmn)*mix(.5,1.35,smoothstep(.35,.7,vnoise(vec3(vL.z*9.-uTime*.25,sx*3.,sd+a*.7))))+lay*(.09+.26*h.z*h.z)*(1.-.6*ful)+pan*.13+rid*.36+ar*.45);
  } else { // 格、柄、首
    float e=max(.00016,px*.6); vec3 gN=normalize(qri(vec4(-uGq[0].xyz,uGq[0].w),s.N)); float h0=rel(vL); vec3 g=vec3(rel(vL+vec3(e,0,0))-h0,rel(vL+vec3(0,e,0))-h0,rel(vL+vec3(0,0,e))-h0)/e; no=normalize(gN-(g-gN*dot(g,gN))*smoothstep(.0022,.0006,px));
    float pat=vnoise(vL*420.),big=vnoise(vL*90.); vec3 bronze=mix(vec3(.070,.055,.040),vec3(.185,.130,.075),pat*.6+big*.4),gold=vec3(.80,.52,.21)*(.75+.35*pat); float gi=0.;
    if(vPt<1.5){ vec2 m=mask(vL.xz)*smoothstep(.35,.75,abs(gN.y)); gi=m.y; s.ao=mix(.42,1.,sat(m.x*1.1+smoothstep(.75,.35,abs(gN.y))*.5)); s.alb=mix(bronze,gold,gi); s.rough=mix(.50,.33,gi)+.12*(pat-.5); }
    else if(vPt<2.5){ float uu=(vL.z-(${(GRIP0 + .004).toFixed(4)}))/(${(GRIP1 - GRIP0 - .004).toFixed(4)}),rg=0.; ${RING.map(c => `rg=max(rg,smoothstep(.026,.021,abs(uu-${c.toFixed(3)})));`).join('')} vec2 q=wrap(vL); float cl=q.y*(1.-rg); float th=.5+.5*sin((vL.z*2.+atan(vL.y,vL.x)*.02)*3000.)*smoothstep(.0008,.0003,px); s.alb=mix(gold*mix(.55,1.,rg),mix(vec3(.030,.012,.013),vec3(.150,.030,.028),q.x*q.x)*(.75+.5*th),cl); s.metal=1.-cl; s.rough=mix(.30,.62,cl); s.sheen=.35*cl; s.ao=mix(1.,mix(.35,1.,q.x),1.-rg); }
    else { float r=length(vL.xy*vec2(1.,${(1 / FL).toFixed(3)})); float hi=smoothstep(.0002,.0009,h0); float k=max(hi,smoothstep(.0378,.0395,r)); s.alb=mix(bronze,gold,k); s.rough=mix(.42,.26,k); s.ao=mix(.55,1.,k); }
    sil=vPt<1.5?uEye.z*smoothstep(.00035,.0009,px)*(.25+2.2*sat(no.z)+.6*s.alb.r):0.;
  }
  s.N=normalize(qri(uGq[0],no)); if(dot(s.N,s.V)<.02) s.N=normalize(s.N+s.V*(.02-dot(s.N,s.V)));
  /* 反光 */
  vec3 R=reflect(-s.V,s.N), F=s.alb+(max(vec3(1.-s.rough),s.alb)-s.alb)*pow(1.-sat(dot(s.N,s.V)),5.); s.emi=steelEnv(R,vPt<.5?er:s.rough)*F*s.ao*s.metal*(vPt<.5?mix(.45,.8,hmn):1.);
  /* 龙眼的光自己算：剑尖正对着它，光贴着剑面掠过，引擎的影图在这种角度只会蹭出一片片火斑。剑身只在剑鳞的尖上接金光，格、柄、首正面受光 */
  if(uEye.z>0.){ vec3 L=normalize(uEyePos-s.P); float c=sat(dot(R,L)*.5+.5),c2=sat(dot(reflect(-s.V,normalize(s.N+qri(uGq[0],gn))),L)*.5+.5); vec3 g=F*s.ao*mix(.4,1.,s.metal)*(pow(c,14.)*.020+pow(c,4.)*.004+gn.z*pow(c2,8.)*.10); if(vPt>.5) g+=brdf(s,L,mix(vec3(.04),s.alb,s.metal))*.40*(vPt<1.5?1.:smoothstep(.021,.027,abs(vL.y))); s.emi+=uEyeCol*uEye.z*g; }
  s.emi+=mix(cold,hot,sat(glo*.6))*glo*uPow+(vPt<.5?vec3(.66,.82,1.):s.alb*vec3(2.,1.7,1.5))*sil*mix(.45,1.15,smoothstep(-.6,.5,s.N.y));
  /* 正在长出来的口子发亮，刚长好的还带着余温 */
  float f=uK.x-al, b=uK.y>0.?smoothstep(.06,0.,gone(piece())-uK.y):0.; s.emi+=mix(cold,hot,.6)*(exp(-max(f,0.)*34.)*1.1*step(f,.4)+b*.22)*uPow;
  if(back){ s.N=-s.N; s.alb=vec3(.02); s.metal=0.; s.rough=.9; s.emi=cold*(.02+.5*exp(-max(f,0.)*20.)*step(f,.4))*uPow; }
}`;

export function create({ mat, scene, U }, sh) { // sh：剑群里现成的 uniform，uGp/uGq/uGl 都是 [这一帧, 上一帧]
  const key = { value: new THREE.Vector3() }; // 月亮正好照进几十米宽的平面会烧成一片白，这把剑只收两成
  const uK = { value: new THREE.Vector2(-1, 0) }; // 长到哪 碎了多少
  const m = mat({ vert: VERT, cut: CUT, frag: FRAG, two: true, uniforms: { ...sh, uK, tSc: { value: script() }, uEyeP: { value: new THREE.Vector4() }, uEye: U.uEyeP, uKeyCol: key } }), mesh = new THREE.Mesh(build(), m); mesh.frustumCulled = false; mesh.layers.enable(2); mesh.layers.enable(3); mesh.layers.enable(4); mesh.visible = false; scene.add(mesh);
  return { mesh,
    /* a：巨剑阵摆开了几秒，不在阵里给 -1 */
    update(dt, a) { const k = uK.value; key.value.copy(U.uKeyCol.value).multiplyScalar(.22); if (a >= 0) { k.x = a - .8; k.y = -.25; /* 散之前先顿一下，刺中的那一刻剑还得是整的 */ } else if (k.x > -.05) { k.y += dt / .34; if (k.y > 1.05) k.x = -1; } mesh.visible = k.x > -.05; } };
}

// ———————————————— 小剑各就各位 ————————————————
// 格、柄、首是整铸的，不贴剑。d 三段：位置+先后 / 朝向+大小 / 面朝+亮度（负的是绕着剑身游的几把）
export function fill(n, d, CAP) {
  let st = Math.floor(n * .618) | 1, at = 0, k = 0; const gcd = (a, b) => b ? gcd(b, a % b) : a; while (gcd(st, n) > 1) st += 2;
  const rnd = i => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
  const add = (x, y, z, fx, fy, fz, ux, uy, uz, s, gl, al = along(z)) => { if (k >= n) return; k++; const o = at * 4, a = o + CAP * 4, b = o + CAP * 8, l = 1 / Math.hypot(fx, fy, fz), m = 1 / Math.hypot(ux, uy, uz); at = (at + st) % n; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = al; d[a] = fx * l; d[a + 1] = fy * l; d[a + 2] = fz * l; d[a + 3] = s; d[b] = ux * m; d[b + 1] = uy * m; d[b + 2] = uz * m; d[b + 3] = gl; };
  const q = Math.pow(9000 / Math.max(n, 300), .40), sc = 3.0 * q, U = .0059 * sc; // U：一把小剑的剑身在大剑上占多长
  const ne = Math.round(n * .10), no = Math.round(n * .012), nf = n - ne - no;
  // 剑面：一排压一排，尖微微翘起，剑格埋进剑体里
  { const R = Math.max(12, Math.round(.93 / (U * .52))), W = []; let S = 0; for (let r = 0; r < R; r++) { const z = lerp(.022, .955, r / (R - 1)); W.push([z, hw(z)]); S += hw(z); }
    const C = nf / 4 / S; let acc = 0; W.forEach(([z, w], r) => { acc += w * C; const c = Math.round(acc); acc -= c; for (let j = 0; j < c; j++) for (const sx of [1, -1]) for (const sy of [1, -1]) { const i = k, a = .10 + .47 * (j + .5 + (r & 1 ? .25 : -.25)) / c, zz = z + (rnd(i) - .5) * U * .12 - a * w * .18, ww = hw(zz), x = a * ww, y = hgt(x, zz), e = .0006, hx = (hgt(x + e, zz) - hgt(x - e, zz)) / (2 * e), hz = (hgt(x, zz + e) - hgt(x, zz - e)) / (2 * e), dx = a * (hw(zz + .004) - hw(zz - .004)) / .008, up = .11, yaw = (rnd(i + 9) - .5) * .05 + .02;
      const f = [dx + yaw, hz + hx * dx + up, 1], g = .2 * .0054 * sc; if (a < .52 && zz > PZ[0] - .002 - U * .55 && zz < PZ[1] + U * .3) continue; add(sx * (x - f[0] * g), sy * (y - f[1] * g + .00012 * sc), zz - g, sx * f[0], sy * f[1], f[2], sx * (-hx + (rnd(i + 5) - .5) * .5), sy, -up, sc * (.92 + .16 * rnd(i + 2)), .03); } }); }
  // 刃口：平躺着首尾相叠，尖略朝外，开出一道细齿的锋
  const edge = (s, z, i) => { const w = hw(z), dx = (hw(z + .004) - hw(z - .004)) / .008, g = .2 * .0054 * sc; add(s * (w - .00018 * sc - (dx + .03) * g), (rnd(i) - .5) * .0002 * sc, z - g, s * (dx + .03), 0, 1, s * .12 * (rnd(i + 3) - .5), i & 2 ? 1 : -1, 0, sc, .22); };
  for (let i = 0; i < ne; i++) edge(i & 1 ? 1 : -1, lerp(.012, .985, (Math.floor(i / 2) + .5) / (ne / 2)), i);
  // 几把绕着剑身游，零头补到刃上
  while (k < n - no) edge(k & 1 ? 1 : -1, lerp(.02, .97, rnd(k * 1.3)), k);
  while (k < n) { const i = k, z = lerp(.03, .97, rnd(i * 1.7)), a = rnd(i + 11) * 6.2832, r = hw(z) + .012 + .030 * rnd(i + 21) * rnd(i + 31); add(Math.cos(a) * r, Math.sin(a) * r, z, -Math.sin(a) * .55, Math.cos(a) * .55, 1, Math.cos(a), Math.sin(a), 0, sc * .62, -.25); }
}
