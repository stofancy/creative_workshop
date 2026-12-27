"""在峰顶和窄缝采样，布置山群，打包运行时数据。"""
import json
from math import cos, sin, pi, hypot, sqrt
import numpy as np
from scipy.ndimage import distance_transform_edt, maximum_filter, minimum_filter
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh
from terrain import TOWERS, cache

rng=np.random.default_rng(1827)
models=[]
meta=[]
world=[]
horizon=[]
flats=[]
graves=[]
bridges=[]
falls=[]
WIDTHS=[5.15, 3.77, 7.07, 7.19, 5.04, 6.36, 6.84, 7.36] # 瀑布宽


def unit(a): return a/np.maximum(1e-8,np.linalg.norm(a,axis=-1,keepdims=True))


def platforms(scene,i):
    # 从天顶投影 1m 高度栅格，在落差小于 80cm 的区域内找最大内切圆。
    x,z=np.mgrid[-164:165,-164:165].reshape(2,-1)
    eye=np.stack([x,x*0+810,z],1).astype('f')
    drop=scene.run(eye,np.tile(np.float32([0,-1,0]),(len(x),1)),query='DISTANCE')
    H=(810-drop).reshape(329,329)
    stable=(H>10)&(maximum_filter(H,5)-minimum_filter(H,5)<.8)
    pts=[]
    for _ in range(8):
        D=distance_transform_edt(stable)
        a,b=np.unravel_index(D.argmax(),D.shape); r=float(D[a,b])
        if r<4: break
        pts.append(([float(a-164),float(H[a,b]),float(b-164)],r))
        stable[(x.reshape(H.shape)-a+164)**2+(z.reshape(H.shape)-b+164)**2<(r+12)**2]=False
    pts.sort(key=lambda a:-a[0][1])
    if not i: pts=[([0,760,0],30)]
    return pts


def plants(scene,v,f,kind):
    # 按三角形真实面积播种，再测生长方向净空。植被与山群布局分开取种。
    rng=np.random.default_rng(2851+kind)
    a,b,c=v[f].transpose(1,0,2)
    cross=np.cross(b-a,c-a); N=unit(cross)
    area=np.linalg.norm(cross,axis=1)
    area[(N[:,1]<.23)|(a[:,1]<-35)]=0
    idx=rng.choice(len(f),20000,p=area/area.sum(dtype='d'))
    u,w=rng.random((2,len(idx),1)); u=np.sqrt(u)
    p=(a[idx]*(1-u)+u*(b[idx]*(1-w)+c[idx]*w)).astype('f'); n=N[idx]
    dir=unit(n*.25+np.float32([0,1,0]))
    free=scene.run(p+n*.17,dir,query='DISTANCE')
    patches=np.sin(p[:,0]*.21+p[:,2]*.11)+np.sin(p[:,1]*.29-p[:,2]*.126)
    out=[]
    for cnt,sy,space,cell in [(510,.43,8,4.6),(1150,.3,1.9,1.7),(2650,.62,.55,.63)]:
        ids=np.flatnonzero((free>space)&(n[:,1]>sy)&(patches+rng.normal(size=len(p))>-.8))
        _,k=np.unique(np.floor(p[ids]/cell),axis=0,return_index=True)
        ids=ids[k]; rng.shuffle(ids)
        ids=ids[:cnt*(2 if not kind else 1)]
        size=np.clip(rng.lognormal(-.06,.34,len(ids)),.45,2.1)
        out.append(np.column_stack([p[ids],n[ids],size]))
    return out


def order_faces(v,f):
    # 与运行时 BVH 的中点划分一致，叶子直接引用 index buffer。
    c=v[f].sum(axis=1)
    idx=np.arange(len(f))
    def split(i):
        if len(i)<=12: return
        mid=len(i)//2; p=c[i]; axis=np.ptp(p,axis=0).argmax()
        i[:]=i[np.argpartition(p[:,axis],mid)]
        split(i[:mid]); split(i[mid:])
    split(idx)
    return f[idx]


def put(a,fmt):
    raw.write(a.astype(fmt).tobytes())
    raw.write(b'\0'*(-raw.tell()%4))


def pack(i):
    src=np.load(cache(i)); v=src['v0']; f=src['f0']
    scene=EmbreeScene(); mesh=TriangleMesh(scene,v,f)
    platform=platforms(scene,i)
    models.append((v,platform,scene,mesh))
    lo,hi=v.min(axis=0)-2,v.max(axis=0)+2
    data=dict(lo=lo.tolist(),span=(hi-lo).tolist(),lod=[],plants=[],top=platform[0][0] if i<=10 else None)
    for j in range(5):
        V,N,F,A,C=[src[key+str(j)] for key in ('v','n','f','ao','c')]
        if not j: F=order_faces(V,F)
        if j and i==0:
            V[:,1]=np.clip(V[:,1],-266,760)
            V[:,::2]*=np.minimum(1,(169.94-.13*V[:,1])/np.maximum(.01,np.linalg.norm(V[:,::2],axis=1)))[:,None]
        data['lod'].append([len(V),F.size])
        put(np.rint(((V-lo)/(hi-lo)).clip(0,1)*65535),'u2')
        put(np.rint(N*127),'i1')
        put(np.rint(np.stack([A,C*.5+.5],1)*255),'u1')
        put(F,'u4' if len(V)>65535 else 'u2')
    for points in plants(scene,v,f,i):
        data['plants'].append(len(points))
        put(np.rint((points[:,:3]-lo)/(hi-lo)*65535),'u2')
        put(np.rint(points[:,3:6]*127),'i1')
        put(np.rint(points[:,6]*112),'u1')
    meta.append(data)


def transform(m,p):
    i,x,y,z,s,h,t=m
    a,b,c=p
    return [x+s*(a*cos(t)+c*sin(t)),y+h*b,z+s*(c*cos(t)-a*sin(t))]


def route(z): return np.interp(z,[450,880,1510,2250,2900,3400],[0,-14,85,-82,77,0])


def shore(i,s,h,t,side,z):
    v=models[i][0]; a=v[(v[:,1]+260)*h>240]
    offset=s*(a[:,0]*cos(t)+a[:,2]*sin(t)); dz=s*(a[:,2]*cos(t)-a[:,0]*sin(t))
    return (route(z+dz)*side-offset*side).max()


def place(i,x,z,top,s,t):
    h=(top+260)/660; y=top-400*h
    m=[i,float(x),y,float(z),s,h,t]
    world.append(m)
    for p,r in models[i][1]:
        if r*s>4.2: flats.append(dict(p=transform(m,p),r=r*s,yaw=t))
    return m


def approach():
    world.append([0,0,0,0,1,1,0]); flats.append(dict(p=[0,760,0],r=30,yaw=0))
    # 从南向北：高低交替留出钟山视廊。表内顺序为原型、Z、高度、横向比例、朝向、半谷宽、剑冢。
    banks=[[
        (4,3240,375,.92,-.72,87,0),(1,3000,196,.83,.3,106,1),(8,2800,231,.62,.8,90,0),
        (5,2530,367,.82,-.2,91,0),(7,2290,262,.65,1.6,88,0),(9,2070,202,.92,-.75,91,1),
        (6,1740,335,1.02,1.58,80,0),(2,1480,151,.68,.6,91,0),(4,1210,332,.83,.3,90,1),
        (10,910,367,.98,.6,98,0),(5,665,218,.66,1.4,106,0)],
       [(2,3300,247,.78,.4,108,0),(7,3070,388,.8,.87,112,0),(10,2830,168,.82,1.7,76,0),
        (4,2570,257,.89,-.26,86,1),(1,2320,222,.86,-2,94,0),(8,2140,157,.73,.37,97,0),
        (3,1850,282,.87,1.19,86,0),(7,1550,293,.94,2.23,79,1),(9,1300,392,.78,1.75,95,0),
        (2,1050,173,.77,1.7,73,0),(1,756,255,.97,-.7,110,0)]]
    for side,row in zip([-1,1],banks):
        for i,z,top,s,t,gap,grave in row:
            h=(top+260)/660
            x=side*(gap+shore(i,s,h,t,side,z))
            m=place(i,x,z,top,s,t)
            if grave:
                p,r=models[i][1][0]; graves.append(dict(p=transform(m,p),r=r*s))
    graves.sort(key=lambda g:-g['p'][2])


def groups():
    # 峡谷两岸不是整齐的阵列：沿几条断裂线成簇，簇间是开阔云海。
    for x,z in [(-540,2880),(570,2540),(-720,1660),(535,1330),(-725,441),(780,430),
                (-615,-670),(285,-940),(1430,-610),(-1820,-540),(1690,1340),(-1550,2310),
                (1810,2660),(2350,-1510),(-1710,-2130),(710,-2560),(-2560,270)]:
        a=rng.uniform(-pi,pi); height=rng.integers(332,598)
        for k in range(4):
            i=int(rng.integers(1,11)); s=rng.uniform(.53,1.22) if k else rng.uniform(.95,1.39)
            X=x+cos(a)*k*204+rng.uniform(-49,49); Z=z+sin(a)*k*204+rng.uniform(-58,58)
            if abs(X)<339 and Z>200 or hypot(X,Z)<518: continue
            if any(hypot(X-m[1],Z-m[3])<134 for m in world): continue
            top=float(height if not k else rng.integers(135,height))
            place(i,X,Z,top,s,rng.uniform(-pi,pi))
    for k,(x,y,z,s) in enumerate([(-342,407,92,.88),(-265,498,112,.48),(385,546,-113,1.25),
            (475,502,-97,.56),(-132,323,-351,1.18),(112,673,-314,.58),(285,255,251,.79),(-375,575,-255,.53)]):
        world.append([11+k%2,x,y,z,s,s*rng.uniform(.87,1.53),rng.uniform(-pi,pi)])


def outer():
    # 主角最远飞到半径 4300，外圈的山没有碰撞，都放在外面。分两层：近的一圈用和谷里一样的比例，会长树、会有人家；
    # 远的一层放大成连绵的山脊，山脊中段最高、两头没进云里。
    rng=np.random.default_rng(5021)
    dawn=np.arctan2(.42,-.89)
    def far(i,x,z,top,s): horizon.append([i,float(x),float(top-400*(top+260)/660),float(z),float(s),float((top+260)/660),float(rng.uniform(-pi,pi))])
    def off(a): return abs((a-dawn+pi)%(2*pi)-pi)
    for k in range(34):
        a=(k+rng.uniform(-.34,.34))*2*pi/34; d=rng.uniform(4720,5650); b=a+pi/2+rng.uniform(-.7,.7)
        # 日出的方向留个豁口，太阳要能贴着云海升起来
        lead=rng.uniform(290,560) if off(a)>.17 else rng.uniform(90,170)
        for j in range(int(rng.integers(3,7))):
            side=(j+1)//2*(1 if j%2 else -1)
            s=rng.uniform(.95,1.42) if not j else rng.uniform(.58,1.18)
            x=d*sin(a)+side*188*sin(b)+rng.uniform(-60,60); z=d*cos(a)+side*188*cos(b)+rng.uniform(-60,60)
            if hypot(x,z)-128*s<4430 or any(hypot(x-m[1],z-m[3])<118*(s+m[4])*.72 for m in horizon): continue
            i=int(rng.integers(1,11)); top=lead if not j else lead*rng.uniform(.36,.93)
            far(i,x,z,top,s)
            p,r=models[i][1][0]
            if r*s>7 and top>150 and k%2==0 and len(horizon)%3!=1: flats.append(dict(p=transform(horizon[-1],p),r=r*s,yaw=horizon[-1][6]))
    for k in range(64):
        a=k*2.39996+rng.uniform(-.2,.2); d=6300+2700*sqrt((k*.618)%1); b=a+pi/2+rng.uniform(-.55,.55)
        n=int(rng.integers(6,12)); crest=rng.uniform(300,820) if off(a)>.2 else rng.uniform(110,260)
        for j in range(n):
            q=(j-(n-1)/2)/(n/2); s=rng.uniform(1.5,3.5)
            x=d*sin(a)+q*n*108*sin(b)+rng.uniform(-170,170); z=d*cos(a)+q*n*108*cos(b)+rng.uniform(-170,170)
            if hypot(x,z)<5900: continue
            far(int(rng.integers(1,11)),x,z,60+crest*(1-.8*q*q)*rng.uniform(.38,1.),s)


def features():
    # 桥头选在等高台地靠谷一侧。瀑口选在朝向航道、下方不再有岩架的崖沿。
    pairs=[]
    anchors=[transform(m,meta[m[0]]['top']) for m in world if m[0]<=10]
    for j,a in enumerate(anchors[1:],1):
        for k in range(j+1,len(anchors)):
            b=anchors[k]; d=hypot(a[0]-b[0],a[2]-b[2])
            if not (135<d<384 and abs(a[1]-b[1])<.14*d): continue
            # 索桥避开剑冢，弧垂下方不能有别的山峰。
            if any(g['p'] in (a,b) for g in graves): continue
            ab=np.linspace(a,b,23)[2:-2]
            ab[:,1]-=np.sin(np.linspace(.3,pi-.3,len(ab)))*d*.092
            if any(n!=j and n!=k and np.any((ab[:,1]<p[1]+4)&(np.linalg.norm(ab[:,::2]-p[::2],axis=1)<105*world[n][4])) for n,p in enumerate(anchors)): continue
            pairs.append((d+abs(a[1]-b[1])*5+j*1.8,j,k))
    used=set()
    for _,j,k in sorted(pairs):
        if j in used or k in used: continue
        a,b=[np.array(transform(world[n],models[world[n][0]][1][0][0])) for n in (j,k)]
        delta=unit((b-a)*[1,0,1]); ends=[]
        for endpoint,direction,n in [(a,delta,j),(b,-delta,k)]:
            i,x,y,z,s,h,t=world[n]
            start=np.array(meta[i]['top'])
            dx,_,dz=direction
            offset=np.arange(0,74,.5)
            origins=(start+[0,15,0]+offset[:,None]*np.array([dx*cos(t)-dz*sin(t),0,dz*cos(t)+dx*sin(t)])/s).astype('f')
            height=15-models[i][2].run(origins,np.tile(np.float32([0,-1,0]),(len(offset),1)),query='DISTANCE')
            end=np.flatnonzero(np.abs(height)>1.25/h)
            last=max(0,int(end[0])-4) if len(end) else len(offset)-1
            pos=endpoint+direction*offset[last]
            pos[1]+=height[last]*h
            ends.append(pos.tolist())
        bridges.append(dict(a=ends[0],b=ends[1])); used.update((j,k))
        if len(bridges)==7: break
    for j in [1,13,4,16,7,19,10,22,8,15,21,6,18]:
        m=world[j]; i,x,y,z,s,h,t=m; v,_,scene,_=models[i]
        # 由谷底向上看见的外轮廓；寻找数米宽、出水点高、梯度小的台地。
        a=np.linspace(-1.22,1.22,69)+(pi*.5 if x<route(z) else -pi*.5)-t
        rad=np.arange(5.,161.,1,dtype='f')
        u,w=np.sin(a),np.cos(a)
        O=np.stack([u[:,None]*rad,np.full((len(a),len(rad)),465),w[:,None]*rad],-1).reshape(-1,3).astype('f')
        H=465-scene.run(O,np.tile(np.float32([0,-1,0]),(len(O),1)),query='DISTANCE').reshape(len(a),-1)
        H=H*h+y
        best=None
        for row in range(3,len(a)-3):
            last=np.flatnonzero(H[row]>30)
            if not len(last): continue
            peak=last[-1]
            for edge in range(peak,max(5,peak-14),-1):
                patch=H[row-1:row+2,edge-3:edge+1]
                if patch.min()<137 or np.ptp(patch)>7 or H[row,edge+5]>patch.min()-25: continue
                rank=patch.min()-np.ptp(patch)*4-abs(row-34)*2-(peak-edge)*9
                if best is None or rank>best[0]: best=(rank,row,edge,peak)
        if best:
            _,row,edge,peak=best; Y=H[row,edge]; angle=a[row]+t
            top=[x+s*sin(angle)*rad[edge],float(Y),z+s*cos(angle)*rad[edge]]
            out=(rad[peak]+12)*s
            falls.append(dict(top=top,bottom=[x+sin(angle)*out,-42,z+cos(angle)*out],w=WIDTHS[len(falls)],yaw=angle))
            if len(falls)==8: break


with open('assets/terrain-massif.bin','wb') as raw:
    for i in range(len(TOWERS)): pack(i)
    print('网格 MB',round(raw.tell()/1e6,2))
approach(); groups(); features(); outer()
print('峰数',len(world),'远山',len(horizon),'桥',len(bridges),'瀑',len(falls),'平台',len(flats),'剑冢',graves)
with open('assets/terrain-map.json','w') as file:
    json.dump(dict(meta=meta,world=world,horizon=horizon,spots=dict(flat=flats,grave=graves,bridge=bridges,fall=falls)),file,separators=(',',':'),default=float)
