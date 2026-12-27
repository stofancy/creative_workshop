""".venv/bin/python build/terrain.py  生成原型缓存，接着跑 terrain_world.py 和 terrain_rock.py。"""
import sys, time
from math import sqrt, sin, cos, floor, pi
import numpy as np
import numba as nb
from scipy import ndimage as ndi
from skimage.measure import marching_cubes
from fast_simplification import simplify
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh

# (中心 x,z，崖顶，两个半径)。同一断裂带，崩落到不同层位。第一项是最高台地。
TOWERS = [
    [], # 钟山
    [(0,0,400,47,40),(-35,6,378,22,26),(24,24,335,29,25),(38,-27,241,38,28),(-40,-24,165,32,37),(3,65,128,25,33)],
    [(0,0,400,32,27),(17,-14,365,26,23),(-25,-6,207,18,27),(-7,20,160,27,22),(32,22,155,20,17)],
    [(-54,0,400,42,35),(-77,13,344,27,33),(59,7,354,34,38),(77,-21,244,29,28),(-26,-32,223,23,31),(0,22,76,60,25)],
    [(0,0,400,49,45),(-46,4,355,27,41),(27,-44,318,37,35),(50,2,239,38,39),(80,17,227,28,26),(-35,50,180,61,38),(26,65,127,26,32),(-75,14,106,36,45)],
    [(0,0,400,37,31),(20,20,345,24,25),(-15,32,351,19,18),(-45,18,291,23,18),(33,-35,271,19,26),(48,-53,153,26,35),(-28,-37,186,34,29)],
    [(-78,0,400,39,34),(-78,26,316,24,27),(76,-7,361,44,39),(95,13,298,31,25),(-103,-17,190,36,22),(57,-32,135,43,27)], # 天生桥
    [(0,0,400,41,41),(34,-6,394,25,31),(-39,-8,372,22,26),(0,-30,322,48,29),(-18,36,191,34,29),(-68,4,151,30,34),(35,14,132,40,39)],
    [(0,0,400,28,32),(28,6,279,16,19),(-24,14,241,13,17),(52,6,223,16,18),(-35,-14,141,22,22),(-57,-14,116,23,19)],
    [(0,0,400,44,30),(0,-32,377,38,25),(38,-47,212,23,32),(44,16,197,47,43),(-45,-11,173,35,23),(-46,21,122,30,30),(63,-37,96,44,27)],
    [(-35,0,400,30,31),(33,4,391,29,26),(-60,14,330,19,17),(0,-22,300,28,22),(41,28,218,25,21),(-13,-22,108,30,39)],
    [(0,0,46,29,26),(-18,12,36,19,20),(20,3,19,22,18)],
    [(-8,0,56,18,20),(12,4,41,20,15),(13,-9,21,21,19)],
]

def cache(i): return f'/tmp/terrain-{i}.npz'

@nb.njit(inline='always')
def sat(x): return min(1.,max(0.,x))

@nb.njit(inline='always')
def smooth(x): return x*x*(3-2*x)

@nb.njit(inline='always')
def mix(a,b,t): return a+(b-a)*t

@nb.njit(fastmath=True)
def noise(x,y,z,R):
    i,j,k=floor(x),floor(y),floor(z)
    a,b,c=smooth(x-i),smooth(y-j),smooth(z-k)
    n=(i+317*j+8177*k)&262143
    return mix(mix(mix(R[n],R[n+1],a),mix(R[n+317],R[n+318],a),b),
               mix(mix(R[n+8177],R[n+8178],a),mix(R[n+8494],R[n+8495],a),b),c)

@nb.njit(fastmath=True)
def joint(x,y,z,R):
    # 节理组有倾角。裂隙宽度、方向随层位变化，但可连续追踪数十米。
    w=x+.29*z+.025*y+2.6*noise(x/39,y/88,z/42,R)
    t=z-.14*x-.019*y+2.1*noise(x/42,y/68,z/30+12,R)
    cut=0.
    for u,v in ((w,t),(t,w)):
        a=floor(u/26+.5)
        i=(a*197+int(v==w)*9547)&262143
        d=abs(u-26*a+R[i]*7+v*R[i+1]*.09)
        if d<9.:
            cut+=max(0.,1-d/8)**3*(10+10*noise(a+27,y/102,v/57,R))
        d=abs(u-9*floor(u/9+.5)+2*noise(u/34,y/56,v/14,R))
        cut+=max(0.,1-d*.42)**2*(2.2+1.8*noise(v/20,u/21,y/39,R))
    return cut

@nb.njit(fastmath=True)
def bedding(h,x,z,R):
    # 硬砂岩与薄软层交替，薄层后退，在层底留下阴刻线和挑檐。
    s=h+1.3*noise(x/77,h/68,z/72,R)
    k=floor(s/36+.5)
    j=(k*29)&262143
    u=s-k*36+R[j]*11
    depth=(1.3+R[j+1])*(.9+.55*noise(x/43,z/68,k+7,R))
    notch=max(0.,1.-abs(u)*.22)**2*2.8+max(0.,1.-abs(u+2)*.1)*.65
    return notch*depth+1.8*noise(x/72,s/17,z/81,R)+.7*noise(x/42,s/5,z/37,R)

@nb.njit(fastmath=True)
def field(x,y,z,kind,B,R):
    r=sqrt(x*x+z*z)
    main=kind==0
    shard=kind>10
    if main:
        wall=r-170+.13*y
        if wall>10 or (wall<-62 and y<688): return wall+7
    elif not shard and y>407: return y-400
    # 大断块：分段后退，靠近崖顶圆蚀，折角保留棱线。
    strength=.57 if shard else 1.
    h=y+.034*x-.018*z
    X=x+strength*(3.5*noise(x/80,y/155,z/82,R)+1.2*noise(x/24,y/50,z/27,R))
    Z=z+strength*(4*noise(x/75,y/132,z/90+15,R)+1.3*noise(x/28+23,y/60,z/32,R))
    d=1e4
    if not main:
        for i in range(len(B)):
            cap=B[i,2]-y
            if cap < -10: continue
            a,b=B[i,3],B[i,4]
            if abs(x-B[i,0])>a+b+66 or abs(z-B[i,1])>a+b+66: continue
            u=X-B[i,0]+cap*B[i,7]
            v=Z-B[i,1]+cap*B[i,8]
            U=abs(B[i,5]*u+B[i,6]*v)/a
            V=abs(B[i,5]*v-B[i,6]*u)/b
            shape=max(U,V,(U+V)*.737,(U*1.9+V)*.45,(U+V*1.9)*.447)
            taper=.012*cap+max(0.,52-y)*.058
            if shard: taper=-max(0.,20-y)*.22-max(0.,-10-y)*.46
            else:
                taper+=B[i,9]*sat((cap-B[i,10]-.02*x)/3.5)
                taper+=B[i,11]*sat((cap-B[i,12]+.03*z)/5)
            w=(shape-1)*min(a,b)-taper
            if w>35: continue
            crown=max(0.,shape-.39)**2*min(a,b)*(.62+.46*B[i,5]*B[i,6])
            up=crown-cap
            d=min(d,max(w,up,.72*(w+up)+min(a,b)*.16))
        if kind==6:
            # 拱洞岩梁，中部薄，两端插入双峰。
            d=min(d,max(abs(X)-79,abs(Z+.12*X)-17,y-297-.003*X*X,267-y-.012*X*X))
        if d>29 or d<-43: return d
    fiss=joint(x,y,z,R)
    bed=bedding(h,x,z,R)
    flake=2.7*noise(X/15,y/62,Z/14,R)+1.25*noise(X/6,y/32,Z/6,R)
    flake+=1.05*noise(x/11,h/13,z/9,R)+.87*noise(x/4,h/5,z/4,R)+.78*noise(x/2,h/2,z/2,R)
    # 硬层错动，酥软的岩板成片剥落。
    block=noise(x/33+17,h/49,z/27,R)+.21*noise(x/11,h/18,z/13,R)
    flake+=3.9*sat((block-.23)*12)-2.4*sat((-.4-block)*13)
    # 小块解理面，上下共用同一组裂缝，避免各向同性肿块。
    shardline=abs(noise(.097*x,.009*y,.103*z,R))
    flake+=max(0.,1.-shardline*4.2)**2*3.3
    level=h+.53*noise(x/22,h/12,z/18,R)
    step=floor(level/19)
    ledge=sat(1-abs(level%19-4)*.54)
    bed+=ledge*(1.2+R[(int(step)*41)&262143])*sat(noise(x/77,step,z/83,R)+.58)*2.6
    bed+=1.9*sat((noise(x/43,h/14+12,z/38,R)-.2)*9)
    if main:
        # 龙盘绕的包络内侧：缓斜断柱与退台。约束只用来留空，不直接以圆锥作表面。
        u=X*110/max(40.,r); v=Z*110/max(40.,r)
        slot=abs(noise(u/25+7,y/300,v/25,R))
        # 同一岩层在断块之间错动数十米，台阶不能整圈相接。
        fault=noise(u/52,y/196,v/48,R)
        stair=(h+33*noise(u/60,y/173,v/60,R)+14*noise(u/17,y/120,v/17,R)+49*sat(fault*5+.23))/106
        phase=stair-floor(stair)
        shelf=(10+6*noise(u/60,y/117,v/67,R))*max(0.,sat(phase*21)-phase)
        erosion=shelf+4.8*noise(u/21,y/156,v/21,R)+max(0.,1.-slot*4)**3*12
        gully=sat((noise(u/33+13,y/180,v/32,R)-.31)*7)*sat((noise(u/66,y/65+7,v/63,R)+.27)*8)
        cut=erosion+flake+.83*fiss+bed+17*gully-5.35
        d=wall+(.5*(cut+sqrt(cut*cut+5)))
        # 钟台外面是被削掉的几圈阶坡，沿断裂带有高有低。
        broken=r+11*noise(x/14,17,z/19,R)+.68*flake-.22*x+.14*z
        crown=max(0.,r-32)*.34+sat((broken-44)*.36)*13+sat((broken-57)*.33)*16
        crown+=sat(.72+fault*4)*12+fiss*.58+flake*.82
        d=max(d,y-760+sat((r-31)*.17)*max(0.,crown))
    else:
        # 崖顶的层状剥蚀向下逐渐变为直立的柱状解理。
        d+=(flake+1.1*bed+1.07*fiss-3.9)*strength
        if shard: d=max(d,-52-y+3*flake+.4*r)
        # 最高台地留整岩；接近边缘渐次碎裂。
        for i in range(min(3,len(B))):
            a,b=B[i,3],B[i,4]
            dr=sqrt(((x-B[i,0])/a)**2+((z-B[i,1])/b)**2)
            if dr<.83 and y>B[i,2]-18:
                f=smooth(sat((.83-dr)/.39))*smooth(sat((y-B[i,2]+18)/10))
                if i==0 or y-B[i,2]>d-5: d=mix(d,y-B[i,2],f)
        if not shard:
            a,b=B[0,3],B[0,4]
            r0=sqrt(((x-B[0,0])/a)**2+((z-B[0,1])/b)**2)
            crest=max(0.,.33+noise(x/21,7,z/23,R))*(3+12*(kind%4)/3)
            d=max(d,y-B[0,2]+crest*sat((r0-.53)*3.6))
        else: d=max(d,y-B[0,2])
    return d

@nb.njit(parallel=True,fastmath=True)
def carve(A,x0,y0,z0,dx,dy,kind,B,R):
    for i in nb.prange(A.shape[0]):
        x=x0+i*dx
        for j in range(A.shape[1]):
            y=y0+j*dy
            for k in range(A.shape[2]):
                z=z0+k*dx
                A[i,j,k]=field(x,y,z,kind,B,R)


def stone(i):
    rng=np.random.default_rng(74+i)
    B=[]
    for x,z,h,a,b in TOWERS[i]:
        t=rng.uniform(-.48,.55)
        B.append([x,z,h,a,b,cos(t),sin(t),*rng.uniform(-.032,.032,2),rng.uniform(1,11),rng.uniform(22,93),rng.uniform(3,15),rng.uniform(105,260)])
    if 0<i<11:
        # 主崖两侧保留下来的残柱，沿原有大节理走向。
        for j in range(6):
            x,z,h,a,b=TOWERS[i][j%len(TOWERS[i])]
            t=rng.uniform(-pi,pi)
            B.append([x+a*1.24*cos(t),z+b*1.22*sin(t),h*rng.uniform(.58,.96),
                      rng.uniform(9,18),rng.uniform(10,20),cos(t),sin(t),
                      *rng.uniform(-.021,.021,2),rng.uniform(0,4),rng.uniform(35,122),rng.uniform(1,7),rng.uniform(95,223)])
        # 崖前一层风化成细窄的石笋，脚下连成扇面。
        for j in range(6):
            x,z,h,a,b=TOWERS[i][j%len(TOWERS[i])]
            t=.73*j+.48*i
            B.append([x+a*1.34*cos(t),z+b*1.29*sin(t),h*rng.uniform(.33,.83),
                      rng.uniform(5,11),rng.uniform(7,13),cos(t),sin(t),
                      *rng.uniform(-.015,.015,2),rng.uniform(0,3),rng.uniform(16,84),rng.uniform(1,7),rng.uniform(77,145)])
    B=np.array(B).reshape(-1,13)
    R=rng.uniform(-1,1,271000).astype('f')
    x,y,z,top,dx,dy=(221,-266,221,772,1.54,1.68) if i==0 else (204,-266,175,415,1.3,1.5)
    if i==6: x+=13
    if i>10: x,y,z,top,dx,dy=67,-67,67,69,.93,1.03
    A=np.empty((int(2*x/dx)+1,int((top-y)/dy)+1,int(2*z/dx)+1),'f')
    carve(A,-x,y,-z,dx,dy,i,B,R)
    A[:,0,:]=4
    # 清除悬点和岩心内部的封闭气泡。
    labels,n=ndi.label(A<0)
    keep=np.bincount(labels.ravel()); keep[0]=0
    inside=ndi.binary_fill_holes(keep[labels]>keep.max()*.035)
    A[(A<0)&~inside]=1
    A[(A>=0)&inside]=-1
    del labels,inside
    A=ndi.gaussian_filter(A,.405)
    v,f,*_=marching_cubes(A,0,spacing=(dx,dy,dx),gradient_direction='ascent',allow_degenerate=False)
    v+=(-x,y,-z)
    # 显式固定外法线，与图像轴向无关。
    p,q,r=v[f[::19]].transpose(1,0,2)
    if np.sum(np.cross(q-p,r-p)*p)<0: f=f[:,::-1].copy()
    return v,f


def normals(v,f):
    a,b,c=v[f].transpose(1,0,2)
    n=np.cross(b-a,c-a)
    n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1.e-7)**.65
    N=np.zeros_like(v)
    C=np.zeros_like(v)
    for i in range(3):
        np.add.at(N,f[:,i],n)
        np.add.at(C,f[:,i],v[f[:,(i+1)%3]]-v[f[:,i]])
    N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1.e-7)
    curve=np.tanh(-.1*np.sum(N*C,axis=1))
    return N,curve


def bake(v,f,N):
    scene=EmbreeScene(); mesh=TriangleMesh(scene,v,f)
    O=(v+N*.21).astype('f')
    vis=np.zeros(len(v)); total=np.zeros(len(v))
    D=np.empty_like(O)
    for j in range(80):
        h=(j+.5)/40-1
        t=j*2.399963; a=sqrt(1-h*h)
        D[:]=[a*cos(t),h,a*sin(t)]
        w=np.maximum(np.sum(N*D,axis=1),0)*(.83+h*.5)
        mask=w>0
        depth=scene.run(O[mask],D[mask],query='DISTANCE')
        vis[mask]+=w[mask]*np.minimum(1.,np.sqrt(depth*.018))
        total+=w
    return (vis/np.maximum(total,.01)).astype('f')


def build(i):
    t=time.monotonic()
    v,f=stone(i)
    lod={}
    for k,base in enumerate([121000,33700,8900,2170,530]):
        count=int(base*(2.25 if i==0 else .22 if i>10 else 1))
        v,f=simplify(v,f,target_count=min(count,len(f)-1),agg=6.5)
        v=v.astype('f')
        if i==0:
            r=np.linalg.norm(v[:,::2],axis=1)
            v[:,::2]*=np.minimum(1,(169.94-.13*v[:,1])/np.maximum(.01,r))[:,None]
            v[:,1]=np.minimum(v[:,1],760)
            v[(r<32)&(v[:,1]>750),1]=760
        N,curve=normals(v,f)
        if k==0: ao=bake(v,f,N)
        else:
            from scipy.spatial import cKDTree
            _,nn=cKDTree(lod['v0']).query(v,k=4)
            ao=lod['ao0'][nn].mean(axis=1)
            curve=lod['c0'][nn].mean(axis=1)
        lod.update({key+str(k):a for key,a in zip(['v','f','n','ao','c'],[v,f,N,ao,curve])})
    np.savez(cache(i),**lod)
    print(i,len(lod['f0']),lod['v0'].min(0).round(1),lod['v0'].max(0).round(1),round(time.monotonic()-t,2),flush=True)

if __name__=='__main__':
    nb.set_num_threads(min(7,nb.get_num_threads()))
    for i in (map(int,sys.argv[1:]) if len(sys.argv)>1 else range(len(TOWERS))): build(i)
