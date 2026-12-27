"""原创配乐《见日》。运行 .venv/bin/python build/audio-score.py [曲名 ...]。"""
import sys
import json
import zlib
from importlib import import_module
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy import signal

d = import_module('audio-dsp')
SR, T = d.SR, d.TAU
sin, exp = np.sin, np.exp

# 每分钟四分音符、每小节拍数、小节数、总线响度。分轨使用相同的拍钟。
CUES = {
    'title': (64,4,16,-18), 'flight': (100,4,32,-17), 'flight1': (100,4,32,-20),
    'body': (80,4,16,-18), **{f'body{i}': (80,4,16,-25 if i in (2,4,7) else -27) for i in range(1,9)},
    'gaze': (84,3.5,16,-16), 'winter': (150,4,32,-16), 'summer': (150,4,32,-16), 'dawn': (64,4,20,-16.8)
}


def string(r, t, f, kind, bend):
    # 拉弦位置和阻尼改变逐模态能量。吟猱在按弦后才起，泛音用触弦节点消掉低阶振型。
    fan, zheng = kind=='fan', kind=='zheng'
    stop = .5 if fan else r.uniform(.075,.125) if zheng else r.uniform(.135,.24)
    vib = d.ramp((t-.16)/.4)*sin(29*t+.35*sin(6*t))*(.001 if fan else .006)
    move = bend*exp(-t/.09)+vib+.004*exp(-t/.024)
    phase = d.phase(f*(1+move))
    y = np.zeros_like(t)
    for h in range(1, min(21, int(12500/f))):
        freq = h*f
        body = .72+.55*exp(-((freq-290)/111)**2)+.37*exp(-((freq-1030)/300)**2)
        weight = sin(np.pi*stop*h)/h**(1.6 if fan else 1.18)*body
        decay = .97+(.08 if zheng else .14)*h+.022*h*h
        y += weight*exp(-t*decay)*sin(phase*h*(1+.000047*h*h)+.3*h)
    # 琴腹、甲片触弦和左手走弦时的擦丝声。
    nail = d.noise(r,t,1300,5200)*(.055 if zheng else .025)*exp(-t*86)
    nail += d.noise(r,t,165,560)*.11*exp(-t*38)
    if bend:
        nail += d.noise(r,t,590,2350)*abs(bend)*.21*exp(-((t-.1)/.085)**2)
    return (y+nail)*d.gate(t,.0025,.09)


def pipe(r, t, f, bend):
    # 箫：唇压推动音准与奇次谐波，起音先有气，末端收唇下沉。
    length = t[-1]
    pressure = d.gate(t,min(.145,length*.27),min(.21,length*.3))**.55
    pressure *= .86+.13*d.drift(r,t,4)+.05*sin(t*29)
    vib = sin(t*r.uniform(27,33)+.87*sin(t*4))*d.ramp((t-.15)/.32)
    p = d.phase(f*(1+bend*exp(-t/.078)+.005*vib+.002*d.drift(r,t,14)-.018*(1-pressure)))
    y = sin(p)+.23*sin(p*2+.4)+(.13+.18*pressure)*sin(p*3+.9)+.045*sin(p*4)+.06*sin(p*5)
    breath = d.noise(r,t,730,3700)*.053+d.noise(r,t,1910,7300)*.022
    return y*pressure + breath*(.78+1.3*exp(-t*16)+.35*sin(p))*d.gate(t,.025,.085)


def bow(r, t, f, kind, bend):
    # 低胡琴的蛇皮膜共振，弦群的琴桥峰，铜管在强奏时打开高次泛音。
    solo, horn = kind=='hu', kind=='horn'
    a = .06 if horn else .095 if solo else .38
    env = d.gate(t,min(t[-1]*.35,a),min(t[-1]*.27,a+.09))**.65
    arc = .82+.12*sin(np.pi*t/t[-1])+.08*d.drift(r,t,3)
    motion = sin(t*r.uniform(27,35)+sin(4*t))*.006*d.ramp(t/.3)
    p = d.phase(f*(1+motion+bend*exp(-t/.109)+.003*d.drift(r,t,9)))
    y = np.zeros_like(t)
    for i in range(1,min(27,int(10400/f))):
        freq = i*f
        if horn:
            w = (1+1.5*exp(-((freq-545)/260)**2))/i**.93
        elif solo:
            w = (.8+.84*exp(-((freq-820)/290)**2)+.55*exp(-((freq-1960)/390)**2))/i**1.16
        else:
            w = (1+.85*exp(-((freq-2860)/550)**2))/i**1.29
        y += sin(p*i+r.uniform(0,6.28))*w
    if horn:
        y = np.tanh(y*1.67*arc)+.24*y
    return (y+d.noise(r,t,630,4120)*(.034 if solo else .017))*env*arc


def choir(r, t, f, bend):
    # 男声从闭口 m 向 o、a 展开。声门激励与元音滤波分离。
    vowel = d.gate(t,.55,.49)**.8
    p = d.phase(f*(1+.004*sin(r.uniform(24,33)*t)+.006*d.drift(r,t,5)+bend*exp(-t/.24)))
    pulse = np.tanh(3*sin(p))*exp(-.92*(1-np.cos(p))) + .018*d.noise(r,t,110,4600)
    y = .29*sin(p)
    scale = r.uniform(.91,1.09)
    for center, width, weight, shape in [(280,78,1.5,1-vowel),(614,105,2.6,vowel),(1020,128,1.9,vowel),
                                         (2440,198,1.4,1),(3430,218,.6,1)]:
        b, a = signal.iirpeak(center*scale,center/width,fs=SR)
        y += signal.lfilter(b,a,pulse)*weight*shape
    return y*d.gate(t,.22,.3)*(.92+.12*d.drift(r,t,2.5))


def drum(r, t, f, rim):
    y = np.zeros_like(t)
    for ratio, level, decay in [(1,1,3.8),(1.59,.45,6.2),(2.14,.26,8),(2.66,.24,12),(3.62,.18,17),(4.16,.15,25)]:
        y += level*sin(T*f*ratio*(t+.011*(1-exp(-t*26)))+r.uniform(-.22,.22))*exp(-t*decay)
    y += d.noise(r,t,130,660)*exp(-t*39)*.45+d.noise(r,t,800,4700)*exp(-t*66)*(.52 if rim else .22)
    return np.tanh(1.17*y)*d.gate(t,.0025,.055)


def chime(r, t, f):
    y = np.zeros_like(t)
    for ratio, level in [(1,1),(1.198,.13),(2.007,.66),(2.57,.18),(3.95,.21),(5.47,.085),(7.19,.08)]:
        p = T*f*ratio*t
        y += (sin(p)+.43*sin(p*1.0028))*level*exp(-t*(.76+.27*ratio))
    return (y+.06*d.noise(r,t,430,3500)*exp(-t*54))*d.gate(t,.0028,.15)


class Score:
    def __init__(self, name):
        self.name = name
        bpm, self.bar, self.bars, self.target = CUES[name]
        self.beat = 60/bpm
        self.x = d.stereo(self.beat*self.bar*self.bars)
        self.r = np.random.default_rng(zlib.crc32(name.encode()))
        self.notes = []
        self.dynamics = 1

    def play(self, kind, beat, midi, beats, volume, pan=0, slide=0):
        self.notes.append((kind,round(beat,4),midi,round(beats,4)))
        volume *= self.dynamics
        r = self.r
        start = beat*self.beat + r.uniform(-.012,.012)
        length = beats*self.beat
        f = d.hz(midi)
        bend = 2**(slide/12)-1
        if kind in ('qin','zheng','fan'):
            y = string(r,d.clock(min(4.8,length+.64)),f,kind,bend)
        elif kind == 'xiao':
            y = pipe(r,d.clock(length+.045),f,bend)
        elif kind in ('hu','strings','horn','choir'):
            n = {'hu':1,'strings':4,'horn':2,'choir':5}[kind]
            for i in range(n):
                t = d.clock(length*r.uniform(.985,1.019)+.087)
                freq = f*(1+(i-(n-1)/2)*.0033+r.uniform(-.0015,.0015))
                y = choir(r,t,freq,bend) if kind=='choir' else bow(r,t,freq,kind,bend)
                p = pan + (i-(n-1)/2)*.22
                d.put(self.x, start+i*.011, y, volume/np.sqrt(n), p)
            return
        elif kind == 'chime':
            y = chime(r,d.clock(4.7),f)
        else:
            y = drum(r,d.clock(1.7),f*r.uniform(.962,1.032),kind=='rim')
        d.put(self.x, start, y, volume*r.uniform(.91,1.06), pan)

    def phrase(self, kind, start, notes, offsets, length, volume, pan=0, slide=True):
        assert len(notes)==len(offsets) and offsets[-1] < length
        for i, (m,b,e) in enumerate(zip(notes,offsets,(*offsets[1:],length))):
            gap = e-b
            accent = [1,.71,.79,.96,1.04,.83,.65,.85][i%8]
            bend = (-1.63 if i==3 else -.67 if i==0 else .63 if i==5 else 0) if slide else 0
            self.play(kind, start+b, m, gap*(.92 if gap<2 else .87), accent*volume, pan, bend)

    def pad(self, kind, start, chord, length, volume):
        for i,m in enumerate(chord):
            self.play(kind, start+i*.022, m, length, volume*(1-.095*i), (i-1)*.19)

    def drums(self, start, rhythm, k, count=1):
        for b in rhythm:
            for i in range(count):
                low = i==0 and (b==0 or b==2 or b==2.5)
                self.play('drum' if low else 'rim',start+b+i*.052,32 if low else 39+i*4,1,
                          k*(1 if b==0 else .65 if b%1==0 else .42)/(1+i*.6),self.r.uniform(-.34,.34))

    def render(self):
        x = d.valley(self.x, .51 if self.name in ('title','gaze') else .36, 5.1)
        d.master(x, self.target)
        d.encode(self.name,d.guarded(x),96 if self.name.startswith('body') and self.name!='body' else 144)
        d.Path('/tmp/audio-'+self.name+'.json').write_text(json.dumps(self.notes))
        return f'{self.name:9} {len(self.notes):4} notes  {len(x)/SR:.2f}s  {d.lufs(x):.2f} LUFS  {d.db(abs(x).max()):.2f} dBFS'


# 八音母题，跃起五度，越过宫音再回到属音。回应句下行落羽。
A = [50,57,60,62,65,62,60,57]
B = [55,57,62,60,57,55,53,50]
C = [62,65,67,69,72,69,67,65]
D = [67,65,62,60,57,60,55,50]
DAY = [50,57,59,62,64,62,59,57]
PULSE = [0,1.5,2,3,4.5,5,6,6.5]
LONG = [0,3,4,6,9,10,12,13]
HARMONY = [(38,45,53),(36,43,50),(34,41,50),(38,45,53),(31,38,46),(36,43,52),(29,36,45),(33,40,50)]
LIGHT = [(38,45,54),(35,42,50),(31,38,47),(33,40,49),(35,42,50),(30,37,45),(31,38,47),(33,40,50)]


def up(notes, step=12):
    return [n+step for n in notes]


def title(s):
    s.phrase('qin',.16,A,[0,2.75,4,5.75,8.5,9.5,11.8,13],16,1,-.14)
    s.play('fan',15.7,69,3,.23,.13)
    s.phrase('qin',18,B,[0,1,2.5,4.5,5.5,8,10,11.5],14,.82,-.17)
    s.play('qin',33,38,5,.81,-.2)
    s.play('fan',34.75,69,3,.27,.18)
    s.phrase('xiao',36,[62,69,72,74,77,74,72,69],[0,2,3,4,6,6.8,8,9],11,.153,.34)
    s.play('qin',42,45,4,.58,-.17)
    s.play('fan',47.2,72,2,.24,.24)
    s.phrase('qin',50,[62,60,57,55,50],[0,1.7,3,5.5,8],12,.79,-.12)


def flight(s):
    extra = s.name=='flight1'
    for j, melody in enumerate([A,B,A,D,C,D,A,B]):
        b = 16*j
        s.dynamics = [.73,.89,.94,.69,1.17,1,.72,.83][j]
        if not extra:
            kind = 'qin' if j in (0,1,6) else 'xiao'
            s.phrase(kind,b,melody if kind=='qin' or j==4 else up(melody),LONG,16,
                     .97 if kind=='qin' else .43,-.18 if kind=='qin' else .17)
            if j in (0,1,6):
                s.phrase('xiao',b+10,up(melody[5:]),[0,1.8,3],5.6,.22,.24)
        else:
            if j not in (0,3,6):
                s.phrase('hu',b+2,[melody[i] for i in (0,2,1,3,7)],[0,3.5,5,8.5,11],14,.21,-.14)
        for k in range(2):
            chord = HARMONY[(2*j+k)%8]
            u = b+8*k
            if k and j in (3,7):
                s.play('fan',u+2,chord[1]+24,3,.21,.19)
                continue
            if extra:
                s.pad('strings',u,up(chord),8,.17)
                s.play('chime',u+3.5,chord[1]+24,2,.106,.39)
                for i in range(7):
                    s.play('zheng',u+6.5+i*.183,up(chord,24)[i%3],.62,.23+i*.022,.33)
            else:
                s.play('qin',u,chord[0],6,.75,-.23)
                for i,v in enumerate([.5,1.5,2.5,3,4.5,5.5,7]):
                    s.play('zheng',u+v,chord[(i+1)%3]+12,1,.33 if i%2 else .46,.29)
                s.drums(u,[0,2.5,4,5.5,7] if j<4 else [0,1.5,2,3.5,4,6,6.75,7.5],.283)


def body(s):
    layer = int(s.name[4:] or '0')
    for j,chord in enumerate(HARMONY):
        b = 8*j
        melody = [A,B,A,D,C,D,A,B][j]
        s.dynamics = [.88,.99,.81,1.12,.63,.84,1.06,.92][j]
        if j==4 and layer not in (0,2,4):
            continue
        if not layer:
            s.play('hu',b,chord[0],7.8,.41,-.21,-1)
            s.phrase('hu',b,up(melody,-12),PULSE,8,.29,.22)
            s.drums(b,[0,1.5,2.5,4,4.75,6] if j%2==0 else [0,2,3.5,4,6.5,7,7.5],.63,2)
        elif layer==1:
            s.phrase('qin',b,melody,[0,1,1.5,3,4,5.5,6,7],8,.72,-.34)
        elif layer==2:
            s.pad('strings',b,chord,8,.28)
        elif layer==3:
            s.drums(b,[.5,2,3,3.5,5.5,6.5,7.25,7.75],.65,2)
        elif layer==4:
            s.play('choir',b,chord[0]+12,7.4,.49,.12,-.45)
        elif layer==5:
            for i in range(16):
                s.play('zheng',b+i/2,chord[(i//4+i)%3]+24,.84,.71 if i%4==0 else .42,.33)
        elif layer==6:
            s.phrase('horn',b,[chord[0],chord[1],chord[0]],[0,2.5,4],7.5,.45,-.11)
        elif layer==7:
            s.phrase('hu',b,melody,PULSE,8,.36,.18)
        else:
            for i in (0,3.5,5.5,7):
                s.play('chime',b+i,melody[int(i)]+12,1,.37,.29)
            s.play('horn',b,chord[0]-12,4,.72)


def gaze(s):
    for j,root in enumerate([38,39,38,33,34,36,39,33]):
        b = 7*j
        s.dynamics = [1.16,.83,.96,.57,1.12,.91,1.17,.88][j]
        s.pad('choir',b,[root,root+7,root+12],5.6 if j%2 else 6.8,.4)
        s.play('horn',b,root-12,3.3,.51,-.17,-2.1)
        if j not in (3,7):
            s.play('horn',b+4.5,root,1.7,.45,.17,-1.2)
        s.drums(b,[0,1,2,3.5,5,6] if j%2==0 else [0,1.5,2.5,3.5,4,5.5,6.5],.92,3)
        s.play('chime',b+.05,A[j],4,.27,.28)
        s.play('strings',b+2,root+31,4.6,.12,.14,.56)


def boss(s):
    winter = s.name=='winter'
    for j,melody in enumerate([A,B,A,D,C,D,A,B,A,D,C,B,C,D,A,B]):
        b = j*8
        chord = HARMONY[j%8]
        s.dynamics = [1,.93,.86,1.1,.69,.82,.96,.9,.76,.8,1.08,1,.94,1.06,1.16,1][j]
        if j in (7,15):
            # 乐队齐收，留下鼓手接回强拍。
            s.phrase('horn',b,[50,45,38],[0,1,2.5],4,.67,-.14)
            s.drums(b,[0,1,2.5,5,5.5,6,6.5,7,7.33,7.67],1,3)
            continue
        if j in (4,8,9):
            s.phrase('horn',b,[chord[0],chord[1]],[0,4],6,.33,-.14)
        else:
            s.phrase('horn',b,up(melody,-12 if j<8 else 0),PULSE,8,.68,-.14)
            s.play('choir',b,chord[0]+12,6.4,.39,.11,-1)
        s.pad('strings',b,chord,7.6,.25)
        s.drums(b,[0,1.5,2,3,3.5,4,5,6,6.75,7.5] if j%4!=3 else [0,2,2.5,3.5,4,5.5,6,6.5,7,7.5,7.75],.89,3)
        if j not in (0,1,6,13):
            s.phrase('xiao' if winter else 'hu',b,up(melody) if winter else melody,PULSE,8,.39 if j in (4,8,9) else .24,.23)
        for i in range(16):
            s.play('zheng' if winter else 'qin',b+i*.5,chord[(i//2+i//3)%3]+(24 if winter else 12),
                   .84,.53 if i%4==0 else .28,.34)
        if winter:
            s.play('chime',b+.02,chord[2]+24,4,.25,.24)
            s.play('fan',b+5.5,chord[1]+24,2,.24,-.31)
        else:
            s.drums(b,[0,1,2.5,4,5.5,6.5,7],.67,2)
            s.play('horn',b,chord[0]-12,5.5,.45,.21,-1.2)


def dawn(s):
    for j,melody in enumerate([DAY,[55,57,62,64,66,64,59,57],[62,66,69,71,73,71,69,66],
                               [64,66,69,66,64,62,59,57], [62,69,71,74,76,74,71,69,66,64,62]]):
        b = j*16
        s.dynamics = [.71,.9,1.09,.97,.76][j]
        if j==0:
            s.phrase('qin',b+.15,melody,LONG,16,.51,-.21)
        timing = LONG if j<4 else [0,2,3,4,6,7,8,9,10.25,11,12]
        s.phrase('xiao',b+.27,up(melody) if j<2 else melody,timing,15.66,.28 if j==0 else .36,.17)
        if j<4:
            for k in range(2):
                u = b+k*8
                chord = LIGHT[j*2+k]
                s.pad('strings',u,chord,8,.095 if j==0 else .21)
                s.pad('strings',u+.45,up(chord),7.66,.07 if j==0 else .12)
                if j>=1:
                    s.phrase('zheng',u,up(chord,24),[0,.18,.39],4,.44,-.28,False)
                    s.play('hu',u+.52,chord[2],6,.145,-.22,-.65)
            if j==3:
                s.play('fan',b+13,74,2,.16,-.21)


def render(name):
    s = Score(name)
    {'title':title, 'flight':flight, 'body':body, 'gaze':gaze, 'winter':boss, 'summer':boss, 'dawn':dawn}[name.rstrip('12345678')](s)
    return s.render()


if __name__=='__main__':
    with ProcessPoolExecutor(4) as pool:
        for summary in pool.map(render,sys.argv[1:] or CUES):
            print(summary,flush=True)
