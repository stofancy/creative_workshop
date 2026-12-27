"""音效库。运行 .venv/bin/python build/audio-fx.py；不使用任何采样素材。"""
from concurrent.futures import ProcessPoolExecutor
from importlib import import_module
import json
import sys
import zlib
import numpy as np
from scipy import signal

d = import_module('audio-dsp')
SR, T = d.SR, d.TAU
sin, exp = np.sin, np.exp

# 秒数、变体数、响度。短促撞击以真峰为先。共用名称另有可持续的声床。
ONCE = {
    'sword':(1.35,5,-24), 'recall':(1.72,4,-23), 'wheel':(1.75,3,-23), 'hit':(.99,6,-24),
    'shatter':(2.18,4,-22), 'draw':(4.2,3,-20), 'whisper':(3.8,3,-25), 'pounce':(1.88,4,-22),
    'slay':(2.43,4,-22), 'bolt':(1.2,4,-24), 'breath':(5.4,3,-22), 'growl':(5.6,3,-20),
    'pain':(6.1,3,-17), 'roar':(7.6,3,-16), 'burn':(2.34,3,-24), 'cold':(5.6,3,-20),
    'fire':(3.84,4,-20), 'thunder':(6.5,3,-18), 'loosen':(2.5,4,-22), 'break':(5.22,3,-17),
    'bell':(21.6,2,-16), 'lantern':(2.65,4,-24), 'charge':(3.67,3,-19), 'slash':(5.34,3,-16),
    'click':(.48,4,-29), 'hurt':(1.42,4,-22), 'fall':(5.65,3,-21), 'boost':(.93,4,-21)
}
LOOPS = {'wind':13,'boost':9,'swords':14,'chimes':15,'stream':8,'wheel':6,'gather':8,
         'burn':7,'breath':11,'cold':10,'fire':8,'heartbeat':6.25,'whisper':10}


class Sound:
    def __init__(self, name, seconds, loop, index):
        self.r = np.random.default_rng(zlib.crc32(name.encode())+index+loop*12345)
        self.loop = loop
        self.name = name
        self.x = d.stereo(seconds)
        self.t = d.clock(seconds)
        self.length = seconds
        self.wet, self.rt = (.22,3) if loop else (.31,3.6)
        self.pitch = self.r.uniform(.94,1.06)

    def add(self, y, vol=1, pan=0, at=0):
        if not self.loop:
            y = y[:max(0,len(self.x)-round(at*SR))]
        d.put(self.x,at,y,vol,pan)

    def gust(self, at, time, low, high, level, pan=0, crest=.3, shape=1):
        t = d.clock(time)
        a = crest*time
        bent = d.ramp(t/a)*d.ramp((t[-1]-t)/(time-a))
        wind = d.noise(self.r,t,low,high)*(.91+.18*d.drift(self.r,t,18))
        self.add(wind*bent**shape,level,pan,at)

    def sweep(self, at, time, f0, f1, level, pan=0, crest=.13, roughness=.01):
        t = d.clock(time)
        p = d.phase(f0*(f1/f0)**(t/time)*(1+roughness*d.drift(self.r,t,17)))
        y = (sin(p)+.17*sin(2.01*p)+.066*sin(3.16*p))*d.gate(t,time*crest,time*(1-crest))
        self.add(y,level,pan,at)

    def metal(self, at, time, f, volume, pan, damping=1):
        t = d.clock(time)
        y = np.zeros_like(t)
        for ratio, k in ((1,1),(1.008,.46),(2.76,.32),(5.41,.21),(8.93,.12),(10.51,.07)):
            if ratio*f<13000:
                p = T*t*f*ratio*self.r.uniform(.998,1.002)
                y += sin(p)*exp(-t/time*(3.3+ratio)*damping)*k
        self.add(y*d.gate(t,.0014,min(.14,time*.23)),volume,pan,at)

    def scatter(self, at, span, n, lo, hi, level, mode='glass'):
        r = self.r
        for _ in range(n):
            u = r.random()**1.55
            start = at+u*span
            pan = r.uniform(-.94,.94)
            f = r.uniform(lo,hi)
            vol = r.uniform(.27,1)*level*(1-.53*u)
            if mode=='glass':
                self.metal(start,r.uniform(.16,.81),f,vol,pan)
            elif mode=='chips':
                self.gust(start,r.uniform(.034,.175),f*.31,f,vol,pan,.043,2)
            else:
                self.sweep(start,r.uniform(.09,.44),f*(.6 if mode=='rise' else 1.7),f,vol,pan,.38,.025)

    def impact(self, at, k, pitch=1):
        self.sweep(at,.63,104*pitch,32*pitch,k,0,.022)
        self.gust(at,.42,44*pitch,185*pitch,.53*k,0,.021,1.7)
        self.gust(at,.157,290,3690,.32*k,.08,.026,2.1)

    def sky(self):
        name,t,r = self.name,self.t,self.r
        if name=='heartbeat':
            for b in (0,1.26,2.49,3.76,5.01):
                self.gust(b,.243,37,93,.75,0,.14,1.7)
                self.sweep(b,.237,67,39,1,0,.11)
                self.gust(b+.216,.179,38,124,.47,-.035,.12,2)
                self.sweep(b+.216,.166,88,52,.63,0,.18)
            self.wet = .081
            return
        bands = {
            'wind':[(63,225,.65),(210,710,.34),(690,1760,.13),(3200,7100,.024)],
            'boost':[(42,135,.84),(130,480,.57),(870,1850,.28),(2400,8700,.11)],
            'cold':[(140,540,.38),(840,1440,.21),(1880,7100,.14)],
            'fire':[(65,230,.72),(130,480,.43),(1330,4240,.19)],
            'breath':[(29,135,.89),(195,530,.54),(1010,2430,.24)],
            'burn':[(78,310,.72),(530,970,.42),(2600,4200,.13)]
        }[name]
        for side in (-.79,.79):
            for lo,hi,v in bands:
                swell = .76+.21*d.drift(r,t,.71)+.13*d.drift(r,t,5)+.065*d.drift(r,t,35)
                self.add(d.noise(r,t,lo,hi)*swell,v,side)
        if name in ('wind','boost','cold'):
            for i in range(5):
                f = (180 if name=='wind' else 540 if name=='boost' else 960)*r.uniform(.76,1.88)
                self.sweep(r.uniform(0,self.length),r.uniform(2.2,6),f,f*r.uniform(.55,1.6),
                           .074 if name=='wind' else .26,r.uniform(-.84,.84),.54,.009)
            if name=='boost':
                for i in range(6):
                    self.gust(i*1.4,.84,63,270,.91,(-1)**i*.73,.53,1.8)
                    self.sweep(i*1.4,.93,510,155,.49,(-1)**i*.65,.46)
            self.x *= (.81+.38*d.drift(r,t,.44))[:,None]
        if name=='cold':
            self.scatter(0,self.length,71,1240,3900,.19)
        if name=='breath':
            self.x *= (.68+.36*sin(T*t/self.length*2+1.6))[:,None]
        if name=='fire':
            self.scatter(0,self.length,114,600,7300,.53,'chips')
            for i in range(9):
                self.gust(r.random()*self.length,1.13,44,144,.61,r.uniform(-.57,.57),.07)
        if name=='burn':
            for i,f in enumerate([1316,1323,2637,2661,3460]):
                p = d.phase(f*(1+.005*d.drift(r,t,4)))
                self.add(sin(p)*(.67+.28*sin(t*17+i)),.128 if i<2 else .073,.33*(-1)**i)
            self.scatter(0,self.length,96,2700,8500,.22,'chips')
        if not self.loop:
            self.x *= d.gate(t,.23 if name=='cold' else .067,self.length*.71)[:,None]
            if name in ('burn','fire'):
                self.impact(0,1.28)
            elif name=='cold':
                self.sweep(.037,3.23,143,44,.91,-.09,.3)
                self.gust(.1,3,1660,7940,.26,.02,.41)
        self.wet = .32

    def swarm(self):
        t, r, name = self.t,self.r,self.name
        if name in ('swords','gather'):
            chord = [38,45,50,57,62,69,74] if name=='gather' else [50,57,62,69,74,81]
            # 每个模态有一对频差非常小的伴音，左右拆开，避免齐相成一台振荡器。
            for m in chord:
                f = d.hz(m)
                for i in range(4):
                    p = d.phase(f*(1+.003*d.drift(r,t,.66))+r.uniform(-.96,.96))
                    env = .51+.36*d.drift(r,t,.46)+.12*d.drift(r,t,4)
                    self.add((sin(p)+.22*sin(2.76*p)+.14*sin(5.4*p))*env,(145/f)**.59,r.uniform(-.88,.88))
            if name=='gather':
                for i in range(24):
                    f = d.hz(50+12*(i%4))
                    self.sweep(i*.36,1.7,f*.63,f,.45,(-1)**i*.7,.8,.003)
            self.wet = .5
        if name in ('chimes','stream','wheel'):
            n = {'chimes':334,'stream':149,'wheel':85}[name]
            for i in range(n):
                pos = r.random()*self.length
                midi = r.choice([62,65,69,72,74,77,81,84,86,89,93,98])
                f = d.hz(midi)*r.uniform(.991,1.009)
                vol = r.uniform(.15,.85)*(620/f)**.35
                angle = T*pos*2.5
                pan = sin(angle) if name=='wheel' else r.uniform(-.94,.94)
                if name=='stream':
                    self.sweep(pos,.32,f*1.74,f*.53,vol,pan,.34)
                else:
                    self.metal(pos,r.uniform(.44,2.18),f,vol,pan,.83)
            if name=='wheel':
                for side in (-.8,.8):
                    env = (.58+.46*sin(5*np.pi*t+side*1.8))**2
                    self.add(d.noise(r,t,175,970)*env,.78,side)
                    self.add(sin(T*280*t+9*sin(5*np.pi*t))*env,.45,side)

    def dragon(self):
        name, r = self.name, self.r
        length = {'growl':3.61,'pain':3.95,'roar':5.17}[name]
        t = d.clock(length)
        # 两片不同步的声带与胸腔，痛吼上翻，怒吼有一次断气再爆发。
        knots = {
            'growl':[48,53,45,49,42,33,31], 'pain':[56,129,162,113,126,71,46],
            'roar':[39,71,91,61,103,79,35]
        }[name]
        f = np.interp(t/length,[0,.11,.28,.55,.64,.81,1],knots)*self.pitch
        env = d.gate(t,.47 if name=='growl' else .12,.87)*(.9+.12*d.drift(r,t,5))
        if name=='roar':
            env *= 1-.66*exp(-((t-2.8)/.27)**2)
        for j,ratio in enumerate([1,.509,1.46]):
            p = d.phase(f*ratio*(1+.069*d.drift(r,t,29)+.024*sin(43*t)+.048*d.drift(r,t,129)))
            source = np.tanh(4.4*sin(p+.36*sin(.49*p))+.38*d.noise(r,t,58,1520))
            y = source*.54+sin(p)*.47
            for freq,width,vol in [(238,148,1.14),(496,170,.99),(1230,310,.85),(2390,530,.58)]:
                b,a = signal.iirpeak(freq*r.uniform(.88,1.14),freq/width,fs=SR)
                y += signal.lfilter(b,a,source)*vol
            self.add(y*env*(.73+.26*sin(p*.326)),1/(1+j*.22),[0,-.42,.44][j],j*.084)
        self.add(sin(d.phase(f*.22+27))*env,1.46)
        self.add(d.noise(r,t,71,260)*env,.38)
        self.add(d.noise(r,t,470,2410)*env**2,.15 if name=='growl' else .27)
        if name=='pain':
            # 痛吼时气流冲过面具上窄缝，高音破裂。
            p = d.phase(f*3.91*(1+.013*d.drift(r,t,27)))
            self.add((sin(p)+.33*sin(2*p))*env*(.5+.5*sin(39*t)),.86,-.15)
        elif name=='roar':
            self.gust(2.94,1.58,37,128,1.38,0,.08)
            self.sweep(3.1,1.86,88,28,1.36,0,.11)
        for i in range(6):
            self.metal(r.uniform(.066,.46),length*1.22,r.choice([72,111,146,217,301,479])*self.pitch,.62,r.uniform(-.61,.61),.49)
        # 面具受撞的一声短响；余下的共振跟着咆哮的气压动，不一直悬一根纯音。
        self.metal(.03,length*.68,585*self.pitch,.52,-.12,.72)
        self.add(sin(d.phase((496+f*1.12)*self.pitch))*env**2,.27,-.11)
        if name!='growl':
            self.impact(.024,1.35,.78)
        self.wet,self.rt = .68,5.71

    def ghost(self):
        name,r = self.name,self.r
        if name=='whisper':
            # 无字气音，按元音共振峰的顺序移动。
            for i in range(15 if self.loop else 6):
                start = i*.56+r.uniform(0,.15)
                pan = sin(i*1.4)*.86
                vowel = r.uniform(.25,.79)
                for j,f in enumerate(r.choice([[320,2110,3110],[680,1290,2630],[440,890,2660]])):
                    self.gust(start,vowel,f*.86,f*1.14,[.54,.36,.21][j],pan,.32)
                self.gust(start+.017,.19,2590,7130,.21,pan,.27)
                self.sweep(start,vowel,155,75,.23,pan,.47,.07)
        elif name=='bolt':
            self.gust(0,.31,1200,5310,.43,-.11,.14)
            self.sweep(0,.42,1290,166,.94,.09,.06)
            self.sweep(.044,.39,720,114,.56,-.19,.14)
            self.metal(0,.56,932,.24,.21)
        else:
            falling = name=='slay'
            self.gust(.015,1.23,250,3100,.37,0,.14)
            for i in range(6):
                f = r.uniform(240,580)*self.pitch
                self.sweep(i*.037,1.22 if falling else .67,f if falling else f*.23,f*.15 if falling else f,
                           .37,r.uniform(-.55,.55),.095 if falling else .62,.093)
            if falling:
                self.impact(0,.91,1.2)
                self.scatter(.03,.62,34,1040,5980,.31,'chips')
            else:
                # 面具吸气，窄缝里两股哨音收束到一起；比扑到身前的风早半拍。
                self.sweep(.012,.39,560*self.pitch,1740,.78,-.12,.4,.021)
                self.sweep(.074,.34,835*self.pitch,1760,.51,.12,.53,.018)
                self.gust(0,.62,65,460,.82,.035,.73,2)
        self.wet = .5

    def bell(self):
        r,t = self.r,self.t
        # 青铜钟的嗡音、主音、小三度、五度与钟口音。铸壁不匀使每一模态裂为两支。
        modes = [(1,.51,29), (2.002,.82,28), (2.393,.56,21), (2.989,.49,18), (4.023,.88,26),
                 (5.345,.48,13), (6.02,.38,12), (7.947,.51,18), (9.413,.38,9), (11.672,.31,7),
                 (14.27,.28,6), (17.574,.23,5), (22.56,.19,4), (29.44,.14,3), (46.1,.109,2.8)]
        for ratio,k,rt in modes:
            f = d.hz(26)*ratio
            p = T*f*t
            beat = r.uniform(.11,.21)*ratio**.67
            env = d.gate(t,.006+.083/ratio,.85)*exp(-6.91*t/rt)
            pan = r.uniform(-.47,.47)
            self.add(sin(p)*env,k,pan)
            self.add(sin(p+T*beat*t+r.uniform(-1,1))*env,k*.69,-pan)
        self.gust(0,.36,32,182,1.04,0,.046)
        self.gust(0,.191,530,2700,.26,.1,.044)
        self.metal(.006,2.96,1020*self.pitch,.46,-.14)
        self.wet,self.rt = .62,7.82

    def fracture(self):
        r,n = self.r,self.name
        if n=='thunder':
            self.gust(0,.23,144,4210,1,0,.032)
            for i in range(23):
                a = (i/23)**1.53
                self.gust(3.56*a,r.uniform(.55,2.4),28,r.uniform(93,420),.82*(1-a*.75),r.uniform(-.91,.91),.07)
            self.sweep(.03,3.1,82,26,1,0,.079,.051)
            self.wet,self.rt = .51,5.63
        elif n=='loosen':
            for i in range(5):
                at = i**1.32*.146
                self.metal(at,1.11,135*self.pitch*(1+i*.12),.68,.15)
                self.sweep(at,.29,310,137,.41,-.19,.51,.084)
                self.gust(at,.24,83,1040,.76,.02,.082)
            self.scatter(0,1.42,53,560,3450,.43,'chips')
        elif n in ('break','slash'):
            slash = n=='slash'
            self.impact(.012,1.68,.77)
            self.sweep(.02,2.43,97,32,1.34,0,.023)
            self.gust(.014,2.46,32,143,.65,0,.037)
            self.scatter(.03,1.34,105,440,6600,.38,'chips')
            self.scatter(.053,1.55,69,245,2300,.26,'glass')
            if slash:
                self.sweep(0,.293,2350,103,1.23,-.11,.12)
                self.scatter(0,.32,70,131,1230,.29,'fall')
                self.metal(.1,4.23,293.66,1.3,.14,.48)
            else:
                self.gust(.06,.55,211,2400,1.2,-.21,.053)
                self.metal(.037,4.15,93.4,1.35,.19,.61)
                self.metal(.053,3.57,137,.88,-.14,.66)
                # 钉帽先飞脱，留下一道向上弹开的短颤；与龙的低吼分开。
                self.sweep(.043,.28,665*self.pitch,2040,1.12,.14,.29,.038)
                self.metal(.159,1.87,1136*self.pitch,.77,-.17,.85)
            self.wet,self.rt = .57,5.37
        elif n=='hurt':
            self.impact(0,1.24,.88)
            self.gust(.02,.57,150,707,.23,-.24,.167)
            self.sweep(.03,.613,223,64,.45,.15,.03,.084)
            self.scatter(.016,.21,9,630,1940,.18)
        else:
            self.impact(0,.8)
            self.sweep(0,4.72,402,58,.68,0,.31,.013)
            for pan in (-.85,.85):
                self.gust(.2,4.72,88,974,.85,pan,.51)
                self.gust(.35,4.2,810,5540,.23,pan,.61)
            self.scatter(.06,3.51,16,280,884,.23,'fall')

    def blade(self):
        r,n,p = self.r,self.name,self.pitch
        if n=='sword':
            self.gust(0,.31,238,2380,.82,0,.23,1.9)
            self.gust(.025,.25,2470,8110,.31,-.19,.17)
            self.sweep(0,.34,906*p,133*p,.71,.08,.13)
            self.scatter(.012,.143,17,220,840,.21,'fall')
            self.metal(.028,1.1,1290*p,.18,.31)
        elif n=='recall':
            self.gust(0,.621,371,2500,.68,-.04,.67)
            self.scatter(0,.47,23,360,1370,.31,'rise')
            self.metal(.384,1.32,587*p,.74,.19)
            self.gust(.4,.28,85,200,.94,.03,.14)
        elif n=='boost':
            # 翻身擦过剑刃的前后两股风。成功闪开时游戏会把它加速到 1.3～1.5 倍。
            side = r.choice([-1,1])
            self.gust(0,.34,430,5200,.77,side*.6,.24,1.7)
            self.gust(.052,.42,103,870,.78,-side*.66,.23,1.9)
            self.sweep(.018,.26,1570*p,360,.71,side*.24,.13)
            self.sweep(.091,.31,510*p,1290,.51,-side*.25,.32)
            self.metal(.17,.68,965*p,.43,-side*.38)
            self.wet,self.rt = .18,1.35
        elif n=='wheel':
            # 弹回的一碰一挑，与持续旋转的剑轮声床分开。
            self.metal(.001,.91,1320*p,1.02,0,.91)
            self.metal(.052,.73,1760*p,.79,.15)
            self.gust(.003,.074,1070,6500,.63,-.16,.08,2)
            for i in range(16):
                self.metal(.041*i,1,293.66*(1+i%4)*p,.43,sin(i*1.04)*.82)
                self.gust(.041*i,.22,300,1570,.46,sin(i*1.04)*.85,.26)
        elif n=='hit':
            self.impact(0,.71,1.58)
            self.metal(0,.74,r.uniform(345,643),.65,.12)
            self.metal(.016,.54,r.uniform(1220,2380),.31,-.23)
            self.gust(0,.093,1500,8120,.52,0,.024)
        elif n=='shatter':
            self.metal(0,.88,661*p,.91,0)
            self.scatter(.015,.81,62,730,5100,.3)
            self.scatter(.012,.73,40,1280,8200,.38,'chips')
            self.impact(0,.66)
        elif n=='draw':
            self.impact(0,.74)
            self.gust(.03,1.96,54,377,.58,0,.32)
            self.scatter(.04,1.71,181,300,2800,.22,'chips')
            self.scatter(.12,1.8,151,374,2310,.19,'rise')
            for i in range(143):
                m = r.choice([50,57,60,62,65,69,72,74,81,84,86])
                self.metal(.09+2.13*r.random(),1.87,d.hz(m)*r.uniform(.98,1.02),.19,r.uniform(-1,1))
        elif n=='charge':
            for i in range(12):
                f = d.hz([38,45,50,57,62,69][i%6])
                self.sweep(i*.092,3.31-i*.092,.47*f,f,.47,r.uniform(-.68,.68),.85,.003)
            self.gust(0,3.39,50,520,.64,0,.88)
            self.gust(.83,2.57,1620,6300,.27,.03,.89)
            self.scatter(.21,2.74,82,492,2150,.17,'rise')
        elif n=='lantern':
            for i,m in enumerate([69,74,77,81]):
                self.metal(.077*i,2.37,d.hz(m),.94-i*.157,i*.14-.09,.69)
            self.gust(.018,.68,750,4800,.076,.19,.34)
            self.wet = .52
        else:
            self.gust(0,.049,660,4440,.5,0,.057)
            self.metal(.002,.25,933*p,.81,0,1.44)
            self.metal(0,.19,430*p,.73,0,1.63)
            self.wet = .1

    def render(self, target):
        n = self.name
        if self.loop and n in ('swords','chimes','stream','wheel','gather'):
            self.swarm()
        elif n in ('heartbeat','wind','cold','fire','burn','breath') or n=='boost' and self.loop:
            self.sky()
        elif n in ('whisper','pounce','slay','bolt'):
            self.ghost()
        elif n in ('growl','pain','roar'):
            self.dragon()
        elif n=='bell':
            self.bell()
        elif n in ('thunder','loosen','break','slash','hurt','fall'):
            self.fracture()
        else:
            self.blade()
        x = self.x
        if self.loop and n!='heartbeat':
            # 连续噪声的收尾交叠，先做环形干声，再卷积和动态处理。
            cut = SR//2
            a = d.ramp(np.arange(cut)/(cut-1))*np.pi/2
            x[:cut] = x[:cut]*sin(a[:,None])+x[-cut:]*np.cos(a[:,None])
            x = x[:-cut]
        d.valley(x,self.wet,self.rt,self.loop)
        if not self.loop:
            x *= d.gate(self.t,.001,min(.41,self.length*.14))[:,None]
        d.master(x,target,.76,self.loop)
        return d.guarded(x) if self.loop else x


def render(spec):
    key,i,seconds,target = spec
    loop = key.startswith('@')
    sound = Sound(key.lstrip('@'),seconds,loop,i)
    return sound.render(target)


def main():
    tasks = [(key,i,length,level) for key,(length,count,level) in ONCE.items() for i in range(count)]
    tasks.extend(('@'+key,0,length,-21) for key,length in LOOPS.items())
    # 指定音效名时，仅重算这些片段，供调音时快速看波形。
    selected = set(sys.argv[1:])
    render_list = [task for task in tasks if not selected or task[0] in selected]
    entries, pieces = {}, []
    gap = d.stereo(.12)
    offset = 0
    with ProcessPoolExecutor(4) as pool:
        for (key,i,_,_), x in zip(render_list,pool.map(render,render_list)):
            loop = key.startswith('@')
            samples = x[d.GUARD:-d.GUARD] if loop else x
            pos = (offset+(d.GUARD if loop else 0))/SR
            # 离线算响度包络。战斗时同帧数次打击，共享一次动态余量。
            envelope = [] if loop else np.rint(d.power(samples)*1000).astype(int).tolist()
            entries.setdefault(key,[]).append([pos,len(samples)/SR,int(loop),envelope])
            pieces.extend((x,gap))
            offset += len(x)+len(gap)
    print(len(render_list),'voices',offset/SR,'seconds',flush=True)
    if selected:
        for key, x in zip(render_list,pieces[::2]):
            np.save('/tmp/audio-'+key[0]+str(key[1]),x)
    else:
        d.encode('fx',np.concatenate(pieces),144)
        (d.ROOT/'assets/audio-fx.json').write_text(json.dumps(entries,indent=1))


if __name__=='__main__':
    main()
