"""周期岩壁。RG：坡度，B：带微遮蔽的明度，A：沉积/渗水。"""
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter


def texture(size,detail):
    rng=np.random.default_rng(109+detail)
    y,x=np.mgrid[:size,:size].astype('f')/size
    def sat(a): return a.clip(0,1)
    def rand(h,w): return rng.uniform(-1,1,(h,w)).astype('f')
    def n(w,h=None,u=x,v=y):
        h=h or w
        return map_coordinates(rand(h,w),[v*h,u*w],order=1,mode='grid-wrap')
    def fbm(w,h,steps=5,k=.54):
        return sum(n(w<<i,h<<i)*k**i for i in range(steps))
    def blur(a,s): return gaussian_filter(a,s,mode='wrap')
    def cracks(u,v,w,h):
        # 断面之间的切缝。在每个单元里找两条最近的破裂前沿。
        u=u*w; v=v*h
        X=u//1; Y=v//1
        ax,ay,color=rand(h,w),rand(h,w),rand(h,w)
        p=np.full_like(x,30); q=p.copy(); c=p.copy()
        for i in [-1,0,1]:
            for j in [-1,0,1]:
                ix=(X.astype(int)+i)%w; iy=(Y.astype(int)+j)%h
                dx=u-X-i-.5+ax[iy,ix]*.42; dy=v-Y-j-.5+ay[iy,ix]*.42
                d=dx*dx+dy*dy
                q=np.minimum(q,np.maximum(p,d))
                c=np.where(p>d,color[iy,ix],c)
                p=np.minimum(p,d)
        return np.sqrt(q)-np.sqrt(p),c
    rough=fbm(34,42,6,.71)
    grit=fbm(173,167,4,.81)+rand(size,size)*.68
    w=fbm(9,13,6,.58)
    u=x+.012*n(4,5)+.0042*w+.0006*rough+.00018*grit
    v=y+.006*n(5,4)+.002*fbm(11,7)+.00032*rough+.0001*grit
    d1,c1=cracks(u,v,9 if detail else 16,8 if detail else 6)
    d2,c2=cracks(u*2-v,u+v,14,16)
    rake=n(67,14,u,v)+.36*n(212,53,u,v)
    m1=sat((.18+n(10,6)+.3*w)*1.55)
    m2=sat(.04+fbm(13,14)+.55*c1)
    b1=sat(1-d1*12)**2*m1
    b2=sat(1-d2*12)**2*m2
    # 微倾的硬岩片；层间呈锯齿状剥落。
    layer=n(3,24,u,v)+.52*n(9,72,u,v)+.34*n(17,160,u,v)
    ledge=sat(1-abs(layer-.24)*6)*sat(.48+n(5,5))
    veins=sat(1-abs(fbm(12,26,5,.4)+layer*.24)*14)*sat(w*.93)
    cut=b1+b2*.62+ledge*.63
    face=.27*c1*m1+.16*c2*m2+.34*layer+.5*n(16,7,u,v)+.28*fbm(23,14)
    H=face*5+rough*1.23+grit*.48-8.2*cut
    H+=.86*veins+.79*n(109,223,u,v)+1.27*rake
    plate=sat(3.2*(face+.38*rough+.12*grit-.33))
    H+=plate*2.36
    # 差分高度的尺度是纹素，不依赖运行时图像分辨率。
    H=blur(H,.68)
    dx,dy=[(np.roll(H,1,axis=i)-np.roll(H,-1,axis=i)) for i in (1,0)]
    occ=sat((H-blur(H,5))*.114+.89)
    wet=fbm(28,4,5,.7)+.4*n(350,11,u,v)+.32*rough+.18*grit
    bloom=sat((w+.32*grit+.64*n(28,22)-.84)*4.)
    val=.49+.12*face+.074*rough+.067*grit+.052*layer+.21*veins+.17*bloom-.34*cut+.14*plate+.07*rake
    val=sat(val)*(.17+.92*occ)
    data=np.stack([.5+dx*.115,.5+dy*.115,val,.48+wet*.23],-1)
    data=(sat(data)*255+.5).astype('u1')
    data.tofile('assets/terrain-'+('grain' if detail else 'slabs')+'.bin')

def streaks():
    # 水从节理和层面溢出，在陡壁上形成不连续的暗色雨痕与石灰白华。
    h,w=1536,2048
    rng=np.random.default_rng(921)
    y,x=np.mgrid[:h,:w].astype('f')
    y/=h; x/=w
    def n(X,Y,u=x,v=y):
        return map_coordinates(rng.normal(0,.56,(Y,X)).astype('f'),[v*Y,u*X],order=1,mode='grid-wrap')
    def sat(a): return a.clip(0,1)
    fine=n(123,211)+.75*n(413,639)+.53*n(832,873)
    u=x+.005*n(13,7)+.0017*n(49,24)+.0005*fine
    v=y+.009*n(7,9)+.004*n(21,15)+.0008*fine
    flow=n(34,6,u,v)+.66*n(86,11,u,v)+.65*n(231,14,u,v)+.45*n(553,43,u,v)
    sheet=n(9,14,u,v)+.34*n(36,36,u,v)
    run=sat((sheet+.79*flow+.32*fine+.21)*1.52)
    salt=sat(2.3*(flow*.48-.76*sheet+.49*fine-.6))
    # 两组细节理。与层理正交，错开倾斜；部分被苔藓和矿物填平。
    planes=u*26+n(13,8)*.37
    cuts=sat(1-abs(planes-np.round(planes))/.044)*sat(.79+n(15,7,u,v))
    band=v*18+n(2,14)*.42
    lam=sat(1-abs(band-np.round(band))/.068)*sat(.38+n(27,9,u,v))
    drip=.57-.27*run-.42*cuts-.23*lam+.26*salt+.065*fine
    moss=sat(.39+.37*n(24,13,u,v)+.24*sheet+.32*fine+.23*run)
    (255*sat(np.stack([drip,moss],axis=-1))).astype('u1').tofile('assets/terrain-karst.bin')

def crag(size=1536,span=8.):
    # 贴脸看的石面，一块 8 米见方。RG：负坡度（±2.5），B：高度（满量程 0.62 米），A：缝里的暗。
    # 凿痕是许多斜面取最高：面是平的，交线是利的；层理、裂隙、剥落的浅坑再刻上去。
    rng=np.random.default_rng(417)
    y,x=np.mgrid[:size,:size].astype('f')/size
    def sat(a): return a.clip(0,1)
    def n(w,h,u=x,v=y): return map_coordinates(rng.uniform(-1,1,(h,w)).astype('f'),[v*h,u*w],order=1,mode='grid-wrap')
    def soft(w,h,u=x,v=y): return map_coordinates(rng.uniform(-1,1,(h,w)).astype('f'),[v*h,u*w],order=3,mode='grid-wrap')
    def blur(a,s): return gaussian_filter(a,s,mode='wrap')
    def facets(u,v,w,h,tilt,bow):
        # 返回 高度、离交线多远、块号
        u=u*w; v=v*h; X=u//1; Y=v//1
        jx,jy,a,gx,gy,c=[rng.uniform(-1,1,(h,w)).astype('f') for _ in range(6)]
        p=np.full_like(x,-9); q=p.copy(); k=p.copy()
        for i in range(-2,3):
            for j in range(-2,3):
                ix=(X.astype(int)+i)%w; iy=(Y.astype(int)+j)%h
                dx=u-X-i-.5-.36*jx[iy,ix]; dy=v-Y-j-.5-.36*jy[iy,ix]
                t=.5*a[iy,ix]+tilt*(gx[iy,ix]*dx+gy[iy,ix]*dy)-bow*(dx*dx+dy*dy)
                q=np.maximum(q,np.minimum(p,t)); k=np.where(t>p,c[iy,ix],k); p=np.maximum(p,t)
        return p,p-q,k
    warp=soft(7,9); fray=n(61,53)*.5+n(127,139)*.3
    u=x+.013*warp+.0016*fray; v=y+.011*soft(5,6)+.0021*fray
    # 层理：厚薄不一，一层进一层出，上棱崩缺
    edges=np.cumsum(rng.choice([.05,.09,.14,.22,.31],40)*rng.uniform(.7,1.3,40)); edges=edges[edges<4.6]; edges/=edges[-1]+.17
    lv=(v+.014*soft(9,3)+.004*n(33,7))%1
    k=np.searchsorted(edges,lv); lo=np.concatenate([[edges[-1]-1],edges])[k]; hi=np.concatenate([edges,[edges[0]+1]])[k]
    k%=len(edges); depth=rng.uniform(-1,1,len(edges)).astype('f')[k]; t=((lv-lo)/(hi-lo)).astype('f')
    bed=.55*depth*sat(.75+.6*soft(4,11))+.5*(t-.5)*rng.uniform(-.6,1,len(edges)).astype('f')[k]
    seam=np.minimum(lv-lo,hi-lv).astype('f')*span
    cut=sat(1-seam/.05)*sat(.35+n(13,31)+.5*fray)
    big,gap1,id1=facets(u,v,5,7,.62,.5); mid,gap2,id2=facets(u+.013*fray,v,13,19,.72,.5); small,gap3,_=facets(u,v,41,53,.85,.55)
    # 剥落：成片揭掉一层，留下台阶边
    peel=sat((soft(6,7,u,v)+.45*id1+.3*n(37,29,u,v)-.12)*9); scale=sat((soft(15,19,u,v)+.5*id2+.35*n(83,71,u,v)-.2)*8)
    # 裂隙近乎竖直，每过一层岩就错开一截，时断时续
    shift=rng.uniform(-1,1,len(edges)).astype('f')[k]
    def crack(a,b,phase,wide,on):
        f=a*u+b*v+phase+.07*soft(6,8)+.02*soft(17,23)+.016*n(39,43)+.21*shift; f=np.abs(f-np.round(f))/np.hypot(a,b)*span
        return sat(1-f/wide)*sat(on)
    cr=np.maximum.reduce([crack(2,0,.2,.06,.25+soft(4,7)*1.5),crack(-3,1,.61,.036,.05+soft(5,8)*1.6),crack(7,-1,.37,.024,soft(9,11)*1.6),crack(5,4,.1,.02,-.15+soft(7,7)*1.5)])
    joints=sat(1-gap1*5.5)*.5+sat(1-gap2*7)*.23*sat(.6+soft(8,8))
    sand=blur(rng.normal(size=(size,size)).astype('f'),.8)*.9+blur(rng.normal(size=(size,size)).astype('f'),2.1)*1.6
    pits=sat(blur(rng.normal(size=(size,size)).astype('f'),2.6)*7.5-1.15)
    H=.125*bed+.15*big+.052*mid*(1-.4*peel)+.0165*small*sat(.5+soft(9,9))-.034*peel-.013*scale
    H+=.012*n(23,31,u,v)+.005*n(87,101,u,v)+.0026*n(211,190)+.0017*sand-.008*pits
    H-=.042*cut+.085*cr**1.5+.036*joints
    H=blur(H,.55); lo,hi=np.percentile(H,[.3,99.7]); print('石面起伏',round(float(hi-lo),3),'米')
    px=span/size
    gx,gy=[(np.roll(H,1,axis=i)-np.roll(H,-1,axis=i))/(2*px) for i in (1,0)]
    cavity=.62+(H-blur(H,4))*9+(H-blur(H,17))*4.6+(H-blur(H,60))*1.9
    data=np.stack([.5+gx*.2,.5+gy*.2,(H-lo)/(hi-lo),cavity-.3*cr-.17*cut],-1)
    (sat(data)*255+.5).astype('u1').tofile('assets/terrain-crag.bin')

if __name__=='__main__':
    crag()
    streaks()
    texture(2048,False)
    texture(1536,True)
