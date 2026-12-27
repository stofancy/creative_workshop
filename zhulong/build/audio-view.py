"""解码后的分轨与音效质检。例：build/audio-view.py title flight+flight1 boss bell"""
import sys
import json
from importlib import import_module
from functools import lru_cache
import numpy as np
from PIL import Image, ImageFont, ImageDraw
from scipy import signal

d = import_module('audio-dsp')
score = import_module('audio-score')
SR = d.SR


@lru_cache(1)
def bank():
    return d.decode('fx'),json.loads((d.ROOT/'assets/audio-fx.json').read_text())


def sealed(x, at, end):
    # 与播放器一致：尾部恢复到紧挨首样本的前卷，保证循环点连续。
    y = x[at:end].copy()
    n = round(SR*.02)
    y[-n:] += (x[at-n:at]-y[-n:])*d.ramp(np.linspace(0,1,n))[:,None]
    return y


def wave(name):
    if name in score.CUES:
        bpm, beat, bars, _ = score.CUES[name]
        x = sealed(d.decode(name),d.GUARD,-d.GUARD)
        assert len(x)==round(60*beat*bars/bpm*SR)
        return x, True
    if name=='boss':
        return (wave('winter')[0]+wave('summer')[0])*.5**.66, True
    if name=='nails':
        return sum(wave('body'+str(i or ''))[0] for i in range(9))*.81, True
    if '+' in name:
        return sum(wave(n)[0] for n in name.split('+'))*.88, True
    samples, entries = bank()
    key, _, i = name.partition(':')
    p, sec, loop, _ = entries[key][int(i or 0)]
    at,end = round(p*SR),round((p+sec)*SR)
    return (sealed(samples,at,end) if loop else samples[at:end]),loop


def metrics(x, loop):
    # 四倍过采样分块测真峰。与开头附近的正常一阶差分相比，接缝跨多少个标准差？
    peak = max(abs(signal.resample_poly(x[max(0,i-32):i+SR+32],4,1,axis=0)).max() for i in range(0,len(x),SR))
    edge = np.r_[x[-1600:],x[:1600]]
    seam = np.max(abs(x[0]-x[-1])) / max(1e-7,np.std(np.diff(edge,axis=0)))
    attack = np.argmax(np.max(abs(x),axis=1)>peak*.1)*1000/SR
    return f'{d.lufs(x):5.1f} LUFS   {d.db(peak):5.1f} dBTP   ' + (f'seam {seam:4.1f}σ' if loop else f'rise {attack:5.1f}ms')


def graph(names, path):
    w,h = 1230,270
    sheet = Image.new('RGB',(w+100,h*len(names)+36),'#091421')
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype('/usr/share/fonts/win11/consola.ttf',18)
    small = ImageFont.truetype('/usr/share/fonts/win11/consola.ttf',14)
    palette = np.array([(6,14,26),(14,42,65),(20,102,126),(138,208,198),(255,200,113),(251,95,68)])
    for row,name in enumerate(names):
        x, loop = wave(name)
        y = row*h+17
        label = metrics(x,loop)
        secs = len(x)/SR
        print(name, round(secs,4),label,flush=True)
        draw.text((68,y),name+'    %.2fs'%secs,'#f2d4a4',font)
        draw.text((w-484,y),label,'#95c1d8',font)
        left = 69
        n = min(4096,2**int(np.log2(len(x)//3)))
        centers = np.linspace(0,len(x)-1,w,dtype=int)
        frames = np.lib.stride_tricks.sliding_window_view(np.pad(x.mean(axis=1),n//2),n)[centers]
        spec = abs(np.fft.rfft(frames*np.hanning(n),axis=1))/(n/4)
        freqs = np.geomspace(13000,28,161)
        idx = np.int32(np.round(freqs*n/SR))
        values = np.stack([spec[:,a:max(a+1,b)].max(axis=1) for a,b in zip(idx[1:],idx)])
        s = np.clip((d.db(values)+86)/15.8,0,4.999)
        k = np.int32(s)
        heat = palette[k]+(palette[k+1]-palette[k])*(s-k)[:,:,None]
        sheet.paste(Image.fromarray(np.uint8(heat)),(left,y+86))
        for f in (40,125,500,2000,8000):
            top = int(y+86+160*np.log(13000/f)/np.log(13000/28))
            draw.text((14,top-7),str(f),'#86a4bb',small)
            draw.line((left-6,top,left,top),'#86a4bb')
        a = x[:len(x)//w*w].reshape(w,-1)
        for i,(low,high) in enumerate(zip(a.min(axis=1),a.max(axis=1))):
            draw.line((left+i,y+55-high*29,left+i,y+55-low*29),'#d4bd99')
        for i in range(11):
            x0 = left+round(i*w/10)
            draw.text((x0-13,y+247),'%.1f'%(i*secs/10),'#729ab3',small)
    sheet.save(path)


if __name__=='__main__':
    graph(sys.argv[2:],d.ROOT/'shots'/('audio-'+sys.argv[1]+'.png'))
