"""钟山的离线声场。波形以秒计，旋律以 MIDI 音高计；输出为双声道。"""
from pathlib import Path
import subprocess as sp
import numpy as np
from scipy import signal, ndimage

ROOT = Path(__file__).resolve().parents[1]
SR = 32000
TAU = 2*np.pi
GUARD = SR//4


def clock(sec):
    return np.arange(round(sec*SR))/SR


def hz(m):
    return 440*2**((m-69)/12)


def phase(f):
    return np.cumsum(f)*(TAU/SR)


def ramp(x):
    y = np.clip(x, 0, 1)
    return y*y*(3-2*y)


def gate(t, attack, release):
    return ramp(t/attack)*ramp((t[-1]-t)/release)


def filt(x, lo, hi):
    if lo and hi:
        sos = signal.butter(2, (lo, hi), 'bandpass', fs=SR, output='sos')
    else:
        sos = signal.butter(2, lo or hi, 'highpass' if lo else 'lowpass', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)


def noise(r, t, lo, hi):
    x = filt(r.standard_normal(len(t)), lo, hi)
    return x / np.sqrt(np.mean(x*x))


def drift(r, t, rate):
    u = t*rate
    i = np.int32(u)
    z = r.uniform(-1, 1, i[-1]+2)
    return z[i] + ramp(u-i)*(z[i+1]-z[i])


def stereo(sec):
    return np.zeros((round(sec*SR), 2), dtype=np.float32)


def put(out, start, wave, volume=1, pan=0):
    # 环形写入：最后一小节的琴弦可以在下一遍开头自然消失。
    i = round(start*SR) % len(out)
    angle = (pan+1)*np.pi/4
    while len(wave):
        n = min(len(wave), len(out)-i)
        out[i:i+n, 0] += wave[:n]*(volume*np.cos(angle))
        out[i:i+n, 1] += wave[:n]*(volume*np.sin(angle))
        wave, i = wave[n:], 0


def valley(x, amount, rt=4.2, loop=True):
    # 离散山壁反射先于漫反射；高频比谷底的低频早两秒消失。
    dry = x.mean(axis=1)
    t = clock(rt)
    for ch in range(2):
        r = np.random.default_rng(998+ch)
        h = noise(r, t, 135, 1620)*np.exp(-6.9*t/rt)
        h += noise(r, t, 1690, 6800)*np.exp(-13*t/rt)*.58
        h *= ramp((t-.073)/.14)
        h /= np.linalg.norm(h)
        for ms, k in [(41,.33), (79,-.26), (142,.23), (238,.17), (403,-.14)]:
            h[round((ms+r.uniform(-9, 9))*.001*SR)] += k
        tail = signal.oaconvolve(dry, h.astype('f'))
        x[:, ch] += amount*tail[:len(x)]
        if loop:
            for j in range(len(x), len(tail), len(x)):
                v = tail[j:j+len(x)]
                x[:len(v), ch] += amount*v
    return x


def db(x):
    return 20*np.log10(np.maximum(1e-10, x))


def power(x):
    # ITU-R BS.1770，400 ms 窗，100 ms 步进。
    def biquad(f, q, gain):
        k = np.tan(np.pi*f/SR)
        a = 1+k/q+k*k
        b = [1, -2, 1]
        if gain:
            v = 10**(gain/20)
            m = v**.4996667741545416
            b = np.array([v+m*k/q+k*k, 2*(k*k-v), v-m*k/q+k*k])/a
        return [*b, 1, 2*(k*k-1)/a, (1-k/q+k*k)/a]
    y = signal.sosfilt([biquad(1681.97445, .707175, 3.999844), biquad(38.13547, .500327, 0)], x, axis=0)
    e = np.cumsum(np.r_[0., np.sum(y*y, axis=1)])
    n = SR*2//5
    return (e[n::n//4]-e[:-n:n//4])/n if len(x) >= n else np.array([e[-1]/n])


def lufs(x):
    p = power(x)
    p = p[p>1.1725e-7]
    return -.691+10*np.log10(p[p >= p.mean()*.1].mean())


def master(x, target, limit=.78, loop=True):
    # 素材预留叠加余量，5 ms 前瞻，缓释；关键瞬态不做硬裁剪。
    x *= 10**((target-lufs(x))/20)
    mode = 'wrap' if loop else 'nearest'
    for _ in range(2):
        peak = np.max(np.abs(x), axis=1)
        p = ndimage.maximum_filter1d(peak, SR//24, origin=SR//80, mode=mode)
        x *= ndimage.uniform_filter1d(np.minimum(1, limit/np.maximum(1e-6, p)), SR//90, mode=mode)[:, None]
        if target-lufs(x) < .2:
            break
        x *= min(1.32, 10**((target-lufs(x))/20))
    return x


def guarded(x):
    return np.concatenate((x[-GUARD:], x, x[:GUARD]))


def asset(name):
    return ROOT/'assets'/('audio-'+name+'.ogg')


def encode(name, x, rate=128):
    sp.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-',
            '-c:a','libopus','-ar','48000','-b:a',f'{rate}k','-vbr','constrained',str(asset(name))],
           input=x.astype('<f', copy=False).tobytes(), check=True)


def decode(name):
    data = sp.check_output(['ffmpeg','-v','error','-i',str(asset(name)),'-f','f32le','-ar',str(SR),'-'])
    return np.frombuffer(data, '<f').reshape(-1, 2)
