# 主角雕刻：隐式曲面 → 网格 + 蒙皮权重 + 遮蔽。产物 assets/hero-body.bin / hero-body.json / hero-face.webp / hero-facen.webp
# 用法：.venv/bin/python build/hero-body.py        雕身体（约 1 分钟，读褶图）
#       .venv/bin/python build/hero-body.py face   只重画脸部贴图
#       .venv/bin/python build/hero-body.py cloth  重画褶图 assets/hero-drape.png、hero-crease.png
import numpy as np, json, time, sys
from scipy.interpolate import PchipInterpolator as Pch
from skimage.measure import marching_cubes
import fast_simplification as fs
from PIL import Image, ImageFilter
from scipy.ndimage import map_coordinates
from concurrent.futures import ThreadPoolExecutor
rng = np.random.default_rng(7); T0 = time.time()
A = lambda *v: np.array(v, float)
nz = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
sst = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def sph(p, c, r): return np.linalg.norm(p - c, axis=-1) - r
def ell(p, c, r, R=None):
    q = p - c; q = q @ R if R is not None else q; r = np.asarray(r, float)
    k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1); return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
def cone(p, a, b, ra, rb):  # 圆锥胶囊
    a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; t = np.clip(((p - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(p - a - t[:, None] * d, axis=-1) - (ra + (rb - ra) * t)
def torus(p, c, ax, R, r):
    q = p - c; ax = nz(np.asarray(ax, float)); h = q @ ax; l = np.linalg.norm(q - h[:, None] * ax, axis=-1); return np.hypot(l - R, h) - r
def box(p, c, b, r):
    q = np.abs(p - c) - np.asarray(b, float) + r; return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r
_tab = rng.random((64, 64, 64))
def noise(p):
    i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); g = lambda a, b, c: _tab[(i[:, 0] + a) & 63, (i[:, 1] + b) & 63, (i[:, 2] + c) & 63]; x, y, z = f.T
    return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), x), mix(g(0, 1, 0), g(1, 1, 0), x), y), mix(mix(g(0, 0, 1), g(1, 0, 1), x), mix(g(0, 1, 1), g(1, 1, 1), x), y), z) * 2 - 1
def grad(f, p, e=4e-4):
    o = np.eye(3) * e; return nz(np.stack([f(p + o[k]) - f(p - o[k]) for k in range(3)], -1))
def march(f, lo, hi, h, tris, B=8):  # 只在表面附近细算
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); n = np.ceil((hi - lo) / h / B).astype(int); N = n * B + 1
    ax = [lo[k] + (np.arange(n[k]) + .5) * B * h for k in range(3)]; C = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3); fc = f(C)
    G = np.repeat(np.repeat(np.repeat(fc.reshape(n), B, 0), B, 1), B, 2); G = np.pad(G, ((0, 1),) * 3, mode='edge').astype(np.float32); G = np.where(np.abs(G) < h, np.sign(G) * h, G)
    near = np.argwhere(np.abs(fc.reshape(n)) < B * h * 2.); r = np.arange(B + 1); O = np.stack(np.meshgrid(r, r, r, indexing='ij'), -1).reshape(-1, 3)
    def go(s): I = (near[s:s + 300, None] * B + O[None]).reshape(-1, 3); G[I[:, 0], I[:, 1], I[:, 2]] = f(lo + I * h)
    with ThreadPoolExecutor(6) as ex: list(ex.map(go, range(0, len(near), 300)))
    v, t, _, _ = marching_cubes(G, 0.0); v = v * h + lo; t = t[:, ::-1]
    if len(t) > tris: v, t = fs.simplify(v.astype(np.float32), t.astype(np.int64), target_count=int(tris), agg=3)
    v = np.asarray(v, float); nn = grad(f, v, h * .6); a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; fl = np.einsum('ij,ij->i', np.cross(b - a, c - a), nn[t].mean(1)).sum()
    if fl < 0: t = t[:, ::-1]
    return v, nn, t

# ---------- 褶图：一条一条折痕画成高度，再求斜率和遮蔽。RG 斜率 B 高 A 遮蔽 ----------
def cloth():
    from numba import njit; from scipy.ndimage import gaussian_filter; import trimesh; from trimesh.ray.ray_pyembree import RayMeshIntersector as RI
    @njit(fastmath=True)
    def lay(H, px, py, a, w, sk, wx, wy, per):  # 折线点列 px,py（米），逐点高 a、半宽 w、偏斜 sk；截面一侧陡一侧缓，柔性取大叠上去
        n, m = H.shape; D = np.full((n, m), 1e9); S = np.zeros((n, m)); A = np.zeros((n, m)); W = np.ones((n, m))
        for s in range(len(px) - 1):
            x0, y0, x1, y1 = px[s], py[s], px[s + 1], py[s + 1]; dx, dy = x1 - x0, y1 - y0; L2 = dx * dx + dy * dy + 1e-12; r = max(w[s], w[s + 1]) * 3.2
            i0, i1 = int(np.floor((min(y0, y1) - r) / wy * n)), int(np.ceil((max(y0, y1) + r) / wy * n)); j0, j1 = int(np.floor((min(x0, x1) - r) / wx * m)), int(np.ceil((max(x0, x1) + r) / wx * m))
            for i in range(i0, i1 + 1):
                if not per and (i < 0 or i >= n): continue
                y = (i + .5) / n * wy
                for j in range(j0, j1 + 1):
                    x = (j + .5) / m * wx; t = ((x - x0) * dx + (y - y0) * dy) / L2; t = 0. if t < 0 else 1. if t > 1 else t; ex, ey = x - x0 - t * dx, y - y0 - t * dy; d = np.sqrt(ex * ex + ey * ey); ii, jj = i % n, j % m
                    if d < D[ii, jj]: D[ii, jj] = d; S[ii, jj] = 1. if ex * dy - ey * dx > 0 else -1.; A[ii, jj] = a[s] + (a[s + 1] - a[s]) * t; W[ii, jj] = w[s] + (w[s + 1] - w[s]) * t
        for i in range(n):
            for j in range(m):
                if D[i, j] > 1e8 or A[i, j] <= 0: continue
                q = D[i, j] / W[i, j] * S[i, j]; q = abs(q / (1. + sk * (1 if q > 0 else -1))); h = A[i, j] * np.exp(-q ** 1.7 * 1.15); g = H[i, j]; k = .35 * A[i, j] + 1e-6; e = max(k - abs(h - g), 0.) / k; H[i, j] = max(h, g) + e * e * k * .25
    def wob(rng, t, a, f): return sum(a / (k + 1) * np.sin(t * f * (k + 1) * 2 * np.pi + rng.uniform(0, 6.3)) for k in range(3))
    def drape(seed=11, n=1024):  # 1 米宽（循环）× 1 米长，上端聚拢
        rng = np.random.default_rng(seed); H = np.zeros((n, n)); N = 13; c0 = np.cumsum(rng.uniform(.6, 1.5, N)); c0 = c0 / c0[-1]; t = np.linspace(0, 1, 26); tilt = lambda x: .05 * np.sin(x * 2 * np.pi + 1.)
        for k in range(N):  # 主褶：从顶到底，越往下越宽，深浅不一
            amp = rng.uniform(.55, 1.2) * .020; w = rng.uniform(.8, 1.35) * .017; x = c0[k] + tilt(c0[k]) * t + wob(rng, t, .010, .7) * t; f = rng.uniform(.0, .5)
            lay(H, x, t * 1.02 - .01, amp * (.45 + .55 * np.clip(t * 4, 0, 1)) * (1 - .55 * np.clip((t - f - .35) * 2, 0, 1) * (k % 3 == 0)), w * (.55 + .9 * t ** .7), rng.uniform(-.45, .45), 1., 1., False)
        for k in range(20):  # 次褶：半路生出、半路消失，斜着汇进主褶
            y0 = rng.uniform(.0, .7); L = rng.uniform(.18, .5); x0 = rng.random(); s = np.linspace(0, 1, 14); amp = rng.uniform(.4, 1.) * .010; x = x0 + tilt(x0) * s + rng.uniform(-.05, .05) * s + wob(rng, s, .006, .8)
            lay(H, x, y0 + L * s, amp * np.sin(np.pi * np.clip(s, .02, .98)) ** .7, .0085 * rng.uniform(.7, 1.5) * (.7 + .6 * s), rng.uniform(-.5, .5), 1., 1., False)
        for k in range(26):  # 顶上的碎褶
            x0 = (k + rng.uniform(-.3, .3)) / 26; L = rng.uniform(.06, .22); s = np.linspace(0, 1, 8); lay(H, x0 + rng.uniform(-.015, .015) * s, L * s - .01, .0065 * rng.uniform(.5, 1.2) * (1 - s) ** .6, .0055 * (1 + s), rng.uniform(-.4, .4), 1., 1., False)
        for k in range(16):  # 斜拉的细纹
            x0, y0 = rng.random(), rng.uniform(.05, .9); L = rng.uniform(.10, .26); an = rng.choice([-1, 1]) * rng.uniform(.35, .9); s = np.linspace(0, 1, 10); lay(H, x0 + np.sin(an) * L * s, y0 + np.cos(an) * L * s + wob(rng, s, .005, .6), rng.uniform(.4, 1.) * .0040 * np.sin(np.pi * s) ** .8, .0055 * rng.uniform(.7, 1.4) * np.ones(10), rng.uniform(-.6, .6), 1., 1., False)
        return gaussian_filter(H, 2.6, mode=('nearest', 'wrap')) * 1.35
    def crumple(seed=4, n=1024, w=.6):  # 60 厘米循环，两族斜纹为主
        rng = np.random.default_rng(seed); H = np.zeros((n, n))
        for A0, W0, L0, cnt in [(.0075, .0165, .30, 20), (.0045, .0110, .19, 34), (.0018, .0062, .13, 40)]:
            for k in range(cnt):
                x0, y0 = rng.random(2) * w; an = (rng.choice([-1, 1]) * rng.uniform(.30, .95) if rng.random() < .85 else rng.uniform(-1.57, 1.57)); L = L0 * rng.uniform(.5, 1.3); s = np.linspace(0, 1, 12); b = rng.uniform(-.5, .5); th = an + b * (s - .5); x = x0 + np.cumsum(np.sin(th)) * L / 12; y = y0 + np.cumsum(np.cos(th)) * L / 12
                lay(H, x, y, A0 * rng.uniform(.35, 1.) * np.sin(np.pi * np.clip(s ** rng.uniform(.6, 1.5), .02, .98)) ** .8, W0 * rng.uniform(.7, 1.4) * (.7 + .5 * np.sin(np.pi * s)), rng.uniform(-.6, .6), w, w, True)
        return gaussian_filter(H, 3., mode='wrap')
    def occ(h, w, per, dist, m=40):  # 四周接上邻块再打光线
        n = len(h); g = np.arange(n) / n * w; X = np.stack([np.broadcast_to(g, (n, n)), np.broadcast_to(-g[:, None], (n, n)), h], -1).astype(float); du = np.roll(X, -1, 1) - np.roll(X, 1, 1); du[:, [0, -1], 0] += w; dv = np.gradient(X, axis=0)
        if per: dv = np.roll(X, -1, 0) - np.roll(X, 1, 0); dv[[0, -1], :, 1] -= w
        nn = nz(np.cross(du, -dv)).reshape(-1, 3); i, j = np.meshgrid(np.arange(n - 1), np.arange(n - 1), indexing='ij'); a = (i * n + j).ravel(); f = np.concatenate([np.stack([a, a + n, a + 1], 1), np.stack([a + 1, a + n, a + n + 1], 1)]); T = [(X + np.array([a * w, b * w, 0])).reshape(-1, 3) for a in (-1, 0, 1) for b in ((-1, 0, 1) if per else (0,))]
        ri = RI(trimesh.Trimesh(np.concatenate(T), np.concatenate([f + k * n * n for k in range(len(T))]), process=False)); p = X.reshape(-1, 3); k = np.arange(m) + .5; ph = np.arccos(np.sqrt(1 - k / m)); th = np.pi * (1 + 5 ** .5) * k; t = nz(np.cross(nn, [0, 1., 0])); b = np.cross(nn, t); acc = np.zeros(len(p))
        for d in np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1): loc, ir, _ = ri.intersects_location(p + nn * .0006, t * d[0] + b * d[1] + nn * d[2], multiple_hits=False); acc[ir] += np.clip(1 - np.linalg.norm(loc - p[ir], axis=1) / dist, 0, 1)
        return (1 - acc / m).reshape(n, n)
    for H, w, per, f, sl, hs, dist in [(drape(), 1., False, 'drape', 3., .032, .05), (crumple(), .6, True, 'crease', 1.2, .010, .03)]:
        n = len(H); e = w / n; q = lambda x: np.clip(x, 0, 1); gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * e); gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / (2 * e) if per else np.gradient(H, e, axis=0); a = occ(H[::2, ::2], w, per, dist); a = (a - .8) / .2 if per else (a - .55) / .45
        al = np.asarray(Image.fromarray((q(a) * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC)); Image.fromarray(np.stack([q(gx / sl * .5 + .5) * 255, q(gy / sl * .5 + .5) * 255, q(H / hs) * 255, al], -1).round().astype(np.uint8), 'RGBA').save(f'assets/hero-{f}.png'); print('褶图', f, H.max())
if sys.argv[1:] == ['cloth']: cloth(); sys.exit()

# ---------- 骨架（绑定姿势，A 字站立，面朝 +Z，她的左手在 +X） ----------
B, Jn = {}, []
def bone(name, *p): B[name] = len(Jn); Jn.append([name, [float(x) for x in p]])
for n, p in [('pelvis', (0, .93, 0)), ('spine', (0, 1.045, 0)), ('chest', (0, 1.17, -.005)), ('neck', (0, 1.405, -.022)), ('head', (0, 1.478, -.008))]: bone(n, *p)
sho = A(.141, 1.364, -.016); da = nz(A(.62, -.78, .0)); df = nz(A(.60, -.78, .15)); elb = sho + .262 * da; wri = elb + .232 * df
hip, kne, ank = A(.080, .905, 0), A(.083, .490, .008), A(.085, .088, -.020)
HF = df; HT = nz(A(0, 0, 1) - HF * HF[2]); HD = np.cross(HT, HF)  # 手：指向、拇指侧、手背
HM = np.stack([HF, HD, HT], 1)
fdir = lambda a, c: nz(A(np.cos(a) * np.cos(c), -np.sin(c), np.sin(a) * np.cos(c)))
FING = {}  # 手局部坐标的关节点
def finger(n, base, ang, ls, curl=.07):
    p = [np.asarray(base, float)]; c = curl
    for l in ls: p.append(p[-1] + l * fdir(ang, c)); c += curl
    FING[n] = p
FING['thumb'] = [A(.018, -.007, .024)]
for d, l in [((.66, -.28, .70), .043), ((.83, -.22, .51), .031), ((.90, -.16, .40), .025)]: FING['thumb'].append(FING['thumb'][-1] + l * nz(A(*d)))
finger('index', (.088, .002, .0235), .055, (.041, .025, .020)); finger('middle', (.091, .0035, .006), .0, (.045, .029, .021)); finger('ring', (.086, .002, -.0115), -.055, (.042, .027, .020)); finger('pinky', (.077, -.002, -.0275), -.13, (.033, .020, .018))
SGN = {'L': 1, 'R': -1}; mir = lambda p, s: np.asarray(p, float) * A(SGN[s], 1, 1)
for s in 'LR':
    bone('clav' + s, *mir((.022, 1.375, -.005), s)); bone('uarm' + s, *mir(sho, s)); bone('farm' + s, *mir(elb, s)); bone('hand' + s, *mir(wri, s))
for s in 'LR': bone('thigh' + s, *mir(hip, s)); bone('shin' + s, *mir(kne, s)); bone('foot' + s, *mir(ank, s))
for s in 'LR':
    for n in FING:
        for k in range(3): bone(f'{n}{k}{s}', *mir(wri + HM @ FING[n][k], s))
for n in ('blade', 'jadeA', 'jadeB', 'beadA', 'beadB'): bone(n, 0, 0, 0)
J = {n: np.array(p) for n, p in Jn}

# ---------- 收集 ----------
P_, N_, F_, U_, W_, I_, M_, NM = [], [], [], [], [], [], [], []; cnt = 0; ID = dict(skin=0, hair=1, white=2, leather=3, metal=4, jade=5, boot=6, red=7, steel=8, sole=9, wrap=10, bronze=11)
grp = []
def add(name, v, n, f, id, w, uv=None, g=0, tone=None):  # w: (n,骨数) 稠密权重字典 {骨:数组}
    global cnt; W = np.zeros((len(v), len(Jn)), np.float32)
    for k, a in w.items(): W[:, B[k]] += a
    ix = np.argsort(-W, 1)[:, :4]; ww = np.take_along_axis(W, ix, 1); ww /= ww.sum(1, keepdims=True)
    NM.append(name); P_.append(v); N_.append(n); F_.append(f + cnt); U_.append(uv if uv is not None else np.zeros((len(v), 2))); W_.append(ww); I_.append(ix); M_.append(np.stack([np.full(len(v), ID[id]), np.zeros(len(v)), (np.zeros(len(v)) if tone is None else tone) * 255, np.zeros(len(v))], 1)); grp.extend([g] * len(v)); cnt += len(v)
    print(f'{time.time()-T0:6.1f}s {name}: 点 {len(v)} 面 {len(f)}', flush=True)
def flip(v, n, f): m = A(-1, 1, 1); return v * m, n * m, f[:, ::-1]
def chain(p, joints, bones, wid, axes=None):
    r, c = {}, np.ones(len(p)); pr = bones[0]
    for k, (j, w) in enumerate(zip(joints, wid)):
        s = sst(-w, w, (p - j) @ axes[k]); r[pr] = r.get(pr, 0) + c * (1 - s); c = c * s; pr = bones[k + 1]
    r[pr] = r.get(pr, 0) + c; return r

# ---------- 头：形状、贴图、睫毛都在 hero-face.py ----------
exec(compile(open('build/hero-face.py').read(), 'build/hero-face.py', 'exec'))

# ---------- 躯干 ----------
ty = [.80, .86, .93, 1.0, 1.06, 1.12, 1.18, 1.24, 1.30, 1.35, 1.39, 1.43]
T_w = Pch(ty, [.150, .152, .144, .121, .108, .113, .124, .132, .134, .122, .080, .052]); T_f = Pch(ty, [.080, .083, .085, .079, .074, .078, .090, .101, .092, .070, .044, .026]); T_b = Pch(ty, [-.110, -.118, -.105, -.082, -.075, -.080, -.089, -.096, -.099, -.092, -.080, -.068])
def torso(p, off=.0):
    y = np.clip(p[:, 1], .8, 1.43); w, zf, zb = T_w(y), T_f(y), T_b(y); zc = (zf + zb) * .5; D = (zf - zb) * .5; k = ((np.abs(p[:, 0]) / w) ** 2.25 + (np.abs(p[:, 2] - zc) / D) ** 2.25) ** (1 / 2.25); r = np.hypot(p[:, 0], p[:, 2] - zc); s = (r - r / np.maximum(k, 1e-6)) * .9
    m = p.copy(); m[:, 0] = np.abs(m[:, 0]); s = smin(s, ell(m, A(.055, 1.222, .060), (.050, .052, .047)), .05)
    s = smin(s, cone(m, A(.035, 1.412, -.034), A(.132, 1.358, -.018), .018, .0290), .055)
    s = smin(s, ell(m, A(.070, 1.29, -.062), (.055, .085, .030)), .10); return s - off
def armf(m): return cone(m, sho, elb, .0345, .0330)
_mp = [np.asarray(Image.open(f'assets/hero-{k}.png'))[:, :, 2].astype(float) / 255 for k in ('drape', 'crease')]
def tap(m, u, v): return map_coordinates(m, [np.mod(v, 1) * m.shape[0], np.mod(u, 1) * m.shape[1]], order=1, mode='wrap')
pl = [(0, 1.440, -.090), (.034, 1.432, -.070), (.056, 1.418, -.030), (.052, 1.395, .015), (.036, 1.355, .060), (.012, 1.300, .095), (-.022, 1.235, .105), (-.055, 1.165, .09), (-.074, 1.122, .074), (-.080, 1.102, .070)]; pr = [(-x, y, z) for x, y, z in pl]
def near(p, L):  # 到折线的距离
    d = np.full(len(p), 9.); L = np.asarray(L, float)
    for a, b in zip(L[:-1], L[1:]): e = b - a; t = np.clip((p - a) @ e / (e @ e), 0, 1); d = np.minimum(d, np.linalg.norm(p - a - t[:, None] * e, axis=1))
    return d
def folds(p, ph=0.):  # 和着色器用同一张褶图、同一套坐标：大形在网格上，细纹在法线里；领子底下压平
    y = p[:, 1]; s = .0140 * sst(1.35, 1.16, y) * (tap(_mp[0], np.arctan2(p[:, 0], p[:, 2] + .01) * .20, np.clip((y - 1.105) * 1.15, 0, .99)) - .35)
    s += .0050 * sst(1.38, 1.26, y) * (tap(_mp[1], (p[:, 0] + p[:, 2] * .8) / .6, -y / .6) - .25); d = np.minimum(near(p, PL), near(p, PR)); return s * sst(.028, .060, d) - .0025 * sst(.032, .021, d)
sleeve = lambda m: np.abs((m - sho) @ da)
def bodice(p):
    m = p.copy(); m[:, 0] = np.abs(m[:, 0]); s = smin(torso(p, .006), armf(m), .045); t = (m - sho) @ da; s = s - folds(p) - .0012 * np.sin(t * 90 + noise(p * 8) * 4) * sst(.05, .10, t) - .0110 * sst(.066, .100, t)
    s = smax(s, t - .122, .003); s = smax(s, .955 - p[:, 1], .004); s = smax(s, p[:, 1] + p[:, 2] * .30 - 1.418, .003); q = p - H; nk = np.minimum(cone(q, A(0, -.05, -.020), A(0, -.215, -.036), .0475, .0505), 1); V = np.maximum(np.maximum(vd(p) + .004, .02 - p[:, 2]), 1.262 - p[:, 1]); return smax(smax(s, -nk, .004), -V, .003)

vd = lambda p: (np.abs(p[:, 0]) - np.interp(p[:, 1], [1.27, 1.385, 1.412], [.000, .046, .090])) * .9  # V 领口
def skinf(p): return smin(headf(p), smax(smax(smax(torso(p, .0060) + .0060 * sst(-.008, .004, vd(p)), vd(p) - .011, .003), .05 - p[:, 2] - (p[:, 1] - 1.3) * .5, .003), p[:, 1] - 1.418, .030), .030)

# ---------- 头发底模 ----------
Y_h = Pch([-.12, -.07, -.05, -.030, -.018, .000, .012, .022, .034, .048, .062, .074, .084, .1], [-.055, -.060, -.052, -.030, .004, .010, -.006, -.018, -.004, .020, .041, .0545, .0605, .064])
def hline(q): return (q[:, 1] - Y_h(np.clip(q[:, 2], -.12, .1)) + (.0024 * np.exp(-(q[:, 0] / .0080) ** 2) - .0062 * np.exp(-(q[:, 0] / .034) ** 2)) * sst(.03, .06, q[:, 2]) + .0012) * .8  # 额头中间高、两鬓低，正中一点美人尖
if sys.argv[1:] == ['face']: paint(hline); sys.exit()
BUN, TIE = A(0, .1255, -.046), A(0, .094, -.071)
def cap(q, t=1.):
    g = hline(q); a = np.arctan2(q[:, 0], q[:, 2]); back = sst(.02, -.06, q[:, 2]); th = .0125 + .0075 * back * sst(.08, -.02, q[:, 1]) + .002 * sst(.02, .09, q[:, 1]) * sst(.03, .08, q[:, 2]) - .0045 * np.exp(-(q[:, 0] / .0032) ** 2) * sst(.0, .03, q[:, 2])
    o = -.004 + (.0045 + th) * sst(-.002, .046, g) ** .85; d = nz(q - A(0, .02, 0)); return skull(q) - o * t + .0008 * np.sin(a * 60 + 3 * noise(q * 40))
def rope(q, c, R, r, n=2.5, tw=26.):  # 盘髻：扭转的绳圈
    v = q - c; an = np.arctan2(v[:, 0], v[:, 2]); l = np.hypot(v[:, 0], v[:, 2]); h = v[:, 1] - .003 * np.sin(an * 1.); dl = l - R; ph = np.arctan2(h, dl) + an * 3.; return np.hypot(dl, h) - r - .0016 * np.cos(ph * 4)
def hairf(p):
    q = p - H; s = cap(q); s = smin(s, ell(q, TIE + A(0, .004, .010), (.024, .018, .022)), .02); b = rope(q, BUN + A(0, -.010, 0), .0185, .0125); b = np.minimum(b, rope(q, BUN + A(.001, .0060, .001), .0125, .0115)); b = smin(b, ell(q, BUN + A(0, .013, 0), (.0135, .0095, .0135)), .003); return smin(s, b, .006)
# 簪：细银杆横穿发髻，右头一朵白玉兰，左头收尖；花托下垂两粒小珠
PAX = nz(A(-1, .13, .05)); PO = H + BUN + A(0, -.004, .002); PU = nz(A(0, 1, 0) - PAX * PAX[1]); PV = np.cross(PAX, PU)
def pinf(p):
    q = p - PO; s = cone(q, -PAX * .070, PAX * .062, .0008, .0017); t = q @ PAX; r = np.linalg.norm(q - t[:, None] * PAX, axis=1)
    for z, R, w in ((.058, .0034, .0016), (.0625, .0050, .0013), (.050, .0025, .0010), (-.046, .0021, .0012)): s = smin(s, np.hypot(r - R * .5, t - z) - w - R * .25, .0008)
    for k, L in ((1, .020), (-1, .027)):
        a = PO + PAX * .0605 + PV * .0030 * k; s = np.minimum(s, cone(p, a, a - A(0, L, 0), .00055, .00055)); s = np.minimum(s, sph(p, a - A(0, L + .0022, 0), .0024)); s = np.minimum(s, ell(p, a - A(0, L + .0072, 0), (.0017, .0034, .0017)))
    return s
def flowf(p):
    q = p - PO - PAX * .064; s = ell(q, PAX * .0075, (.0042, .0042, .0042))
    for n, r0, tl, L, W, ph in ((6, .0062, .62, .0112, .0068, 0.), (5, .0036, .95, .0098, .0054, .5)):
        for k in range(n):
            a = 2 * np.pi * k / n + ph; d = PU * np.cos(a) + PV * np.sin(a); f = d * np.cos(tl) + PAX * np.sin(tl); nn = PAX * np.cos(tl) - d * np.sin(tl); sd = np.cross(f, nn); o = q - d * r0 * .35 - PAX * .0005
            x, y, z = o @ f, o @ sd, o @ nn; xc = x - L * .85; w_ = W * np.sqrt(np.clip(1 - (xc / (L * .98)) ** 2, 1e-4, 1)); cup = z - (y / W) ** 2 * .0030 - (np.clip(x / L, 0, 2) - .9) ** 2 * .0022; e = np.maximum(np.hypot(xc / L, y / W) - 1, -.9) * W * .75
            s = np.minimum(s, smax(e, np.abs(cup) - .00085, .0010))
    return s
def knotf(p):
    q = p - H - TIE; s = torus(q, A(0, .006, .018), (0, 1, -.55), .0245, .0042); s = smin(s, ell(q, A(0, -.001, -.012), (.0088, .0072, .0066)), .003); m = q.copy(); m[:, 0] = np.abs(q[:, 0])
    lp = q.copy(); lp[:, 0] = m[:, 0]; R = nz(A(.25, .9, .1)); l = torus(lp, A(.0175, -.0005, -.013), (.12, .92, -.35), .0115, .0022); s = smin(s, np.maximum(l, np.abs(lp[:, 1] + .001) - .006), .002); return s

# ---------- 手 ----------
def handf(q):
    M = {k: v[0] for k, v in FING.items()}; s = np.full(len(q), 9.)
    for n, r0, wz in [('index', .0098, .010), ('middle', .0102, .003), ('ring', .0098, -.004), ('pinky', .0090, -.011)]: s = smin(s, cone(q, A(-.004, .0, wz), M[n] - A(.004, .003, 0), .0135, r0), .014)
    s = smin(s, ell(q, A(.040, -.0095, .020), (.030, .0105, .0130)), .012); s = smin(s, ell(q, A(.040, -.0090, -.017), (.034, .0095, .0105)), .012); s = smin(s, ell(q, A(.072, -.0070, -.002), (.014, .0085, .026)), .010)
    s = smin(s, cone(q, A(-.055, 0, 0), A(.004, 0, 0), .0225, .0190) , .014); fs_ = []
    for n, rr in [('index', (.0086, .0079, .0072, .0056)), ('middle', (.0088, .0081, .0073, .0057)), ('ring', (.0084, .0077, .0070, .0054)), ('pinky', (.0075, .0068, .0062, .0048)), ('thumb', (.0125, .0100, .0090, .0066))]:
        p = FING[n]; f = np.full(len(q), 9.)
        for k in range(3): f = smin(f, cone(q, p[k], p[k + 1] - (nz(p[3] - p[2]) * rr[3] if k == 2 else 0), rr[k], rr[k + 1]), .003)
        f = smin(f, ell(q, p[3] - nz(p[3] - p[2]) * .0085 - A(0, .0015, 0), (.0085, .0050, .0056)), .002); fs_.append(f)
    fing = np.min(fs_[:4], 0); s = smin(s, fing, .005); s = smin(s, fs_[4], .010); return s
def handw(q, s):
    names = list(FING); best = np.full(len(q), 9.); own = np.zeros(len(q), int)
    for i, n in enumerate(names):
        for k in range(3): d = cone(q, FING[n][k], FING[n][k + 1], .008, .007); own = np.where(d < best, i, own); best = np.minimum(best, d)
    W = {}
    for i, n in enumerate(names):
        p = FING[n]; ax = [nz(p[1] - p[0]), nz(p[2] - p[0]), nz(p[3] - p[1])]; w = chain(q, p[:3], ['hand' + s] + [f'{n}{k}{s}' for k in range(3)], (.009, .006, .005) if n != 'thumb' else (.016, .008, .006), ax)
        for k, a in w.items(): W[k] = W.get(k, 0) + a * (own == i)
    return W

# ---------- 腿、靴 ----------
def legf(p): s = smin(cone(p, hip - A(0, .10, 0), kne, .066, .052), cone(p, kne, kne + (ank - kne) * .55, .050, .053), .03); return s - .0025 * np.sin(p[:, 1] * 95 + noise(p * 16) * 3.2) * sst(.30, .42, p[:, 1])
Fo = lambda p: p - A(.085, 0, -.020)
def bootf(p):
    q = Fo(p); y = q[:, 1]; s = cone(q, A(0, .041, -.034), A(.001, .038, .02), .0345, .034); s = smin(s, cone(q, A(.001, .036, .03), A(.004, .035, .088), .036, .0405), .03); s = smin(s, cone(q, A(.004, .032, .09), A(-.004, .036, .134), .0350, .0225), .03); s = smin(s, ell(q, A(-.004, .047, .147), (.012, .014, .012)), .018)
    s = smin(s, cone(q, A(0, .088, -.008), A(.002, .050, .075), .0405, .030), .035); sh = Pch([.05, .10, .16, .24, .31, .375], [.0405, .0400, .0455, .0540, .0565, .0590]); zz = Pch([.05, .10, .2, .30, .375], [-.006, .000, -.004, -.004, .004]); yc = np.clip(y, .05, .375)
    r = np.hypot(q[:, 0], q[:, 2] - zz(yc)); a = np.arctan2(q[:, 0], q[:, 2]); wr = .0030 * sst(.05, .10, y) * sst(.22, .13, y) * np.sin(y * 210 + 1.6 * np.sin(a + .6) + noise(q * 22) * 2.4) + .0014 * np.sin(y * 70 + a * 2 + noise(q * 12) * 3) * sst(.1, .2, y)
    sf = np.maximum((r - sh(yc) - wr) * .95, np.maximum(y - .376, .055 - y)); s = smin(s, sf, .028); s = smin(s, np.hypot(np.hypot(q[:, 0], q[:, 2] - .004) - .0590, y - .370) - .0042, .003)
    return smax(s, .011 - y, .003)
def solef(p):
    q = Fo(p); c = q.copy(); c[:, 1] = 0; s = cone(c, A(0, 0, -.034), A(.001, 0, .02), .0365, .0345); s = smin(s, cone(c, A(.001, 0, .03), A(.004, 0, .088), .0350, .0415), .03); s = smin(s, cone(c, A(.004, 0, .09), A(-.004, 0, .134), .0360, .0240), .03); up = .020 * sst(.10, .16, q[:, 2]) ** 2; return smax(s, np.abs(q[:, 1] - .0085 - up * .5) - .0088, .003)
# 内袖与护腕
def farmf(m): d = elb - nz(wri - elb) * .06; t = (m - elb) @ df; s = cone(m, elb - da * .07, elb, .029, .0280); s = smin(s, cone(m, elb, wri - df * .012, .0280, .0228), .02); s = s - .0018 * np.sin(t * 190 + noise(m * 20) * 3) * sst(.12, .06, t); return smax(smax(s, t - .219, .002), -(m - elb) @ da - .06, .003)
def bracf(m):
    t = (m - elb) @ df; r = cone(m, elb, wri - df * .012, .0280, .0228) - .0035; s = smax(r, np.abs(t - .168) - .046, .003); return np.minimum(s, np.minimum(smax(r - .0022, np.abs(t - .126) - .0035, .002), smax(r - .0022, np.abs(t - .211) - .0035, .002)))

# ---------- 剑：剑格先画平面轮廓再起浮雕，边线才利 ----------
GZ = -.56; YC = -.010
def spiral(u, v, a, r0, ph=0.): r = np.hypot(u, v); th = np.arctan2(v, u) + ph; L = 2 * np.pi * a; n = np.round((np.log(np.maximum(r, 1e-6) / r0) + a * th) / L); return np.abs(r - r0 * np.exp(-a * th + n * L)), r
c2 = lambda x, z, ax, az, bx, bz, ra, rb: (lambda t: np.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) - ra - (rb - ra) * t)(np.clip(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1))
rdg = lambda d, w: np.exp(-(d / w) ** 2)
def guard2(x, z):  # 平面：如意云头两翼，前面盾形吞口咬住剑身
    s = np.hypot(x / 1.35, z) - .0265; s = smin(s, c2(x, z, .02, -.001, .074, .006, .0125, .0095), .010); s = smin(s, np.hypot(x - .085, z - .016) - .0185, .008); s = smin(s, c2(x, z, .096, .004, .104, -.012, .0075, .0022), .006); s = smin(s, c2(x, z, .070, .024, .060, .040, .0065, .0020), .006)
    s = smin(s, c2(x, z, 0, .018, 0, .118, .0360, .0020), .006); s = smin(s, c2(x, z, .024, .030, .043, .062, .0085, .0018), .006); s = smin(s, c2(x, z, 0, -.02, 0, -.046, .0215, .0195), .010); return smax(s, .0055 - np.hypot(x - .086, z - .017), .0015)
def relief(x, z, s2):  # 0..1 的浮雕高度
    h = .95 * rdg(s2 + .0028, .0016); d1, r1 = spiral(x - .086, z - .017, .16, .0155); h = np.maximum(h, rdg(d1, .0012) * sst(.0165, .0150, r1)); d2, r2 = spiral(x - .038, z - .002, .18, .0100, 1.2); h = np.maximum(h, .9 * rdg(d2, .0012) * sst(.0115, .0100, r2))
    rr, th = np.hypot(x, z), np.arctan2(z, x); h = np.maximum(h, rdg(rr - .0125, .0013)); h = np.maximum(h, .85 * rdg(rr - .0190 - .0022 * np.abs(np.cos(th * 5)), .0012) * (rr < .025))
    v = z - .040 - x * 1.15; h = np.maximum(h, .8 * rdg((np.mod(v + .006, .012) - .006), .0014) * (z > .034) * (z < .104) * sst(-.0035, -.0060, s2)); return np.maximum(h, rdg(x, .0013) * (z > .030) * (z < .112))
def guardf(p, tone=False):
    q = p - A(0, YC, GZ); x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]; s2 = guard2(x, z); hy = .0215 * np.exp(-(np.hypot(x * .9, z * .8) / .040) ** 2) + .0085 + .0030 * rdg(np.hypot(x - .086, z - .017) - .012, .007) + .0055 * sst(.03, .05, z) * sst(.125, .06, z) + .010 * sst(-.02, -.045, z); rel = relief(x, z, s2)
    if tone: return np.clip(rel * sst(.5, .75, np.abs(tone_n[:, 1])) + sst(.7, .4, np.abs(tone_n[:, 1])) * .8, 0, 1)
    s = smax(s2 * .95, np.abs(y) - hy - .0022 * rel, .0035); m = np.stack([x, np.abs(y), z], 1); s = np.minimum(s, torus(m, A(0, .0300, 0), (0, 1, 0), .0088, .0016)); return s
def gemf(p): q = p - A(0, YC, GZ); m = q.copy(); m[:, 1] = np.abs(m[:, 1]); return ell(m, A(0, .0300, 0), (.0078, .0050, .0078))
HL = .285  # 柄长
def hiltf(p):
    q = p - A(0, YC, 0); z = q[:, 2] - GZ + .058; t = np.clip(-z / HL, 0, 1); r = np.hypot(q[:, 0] * .90, q[:, 1] * 1.12); a = np.arctan2(q[:, 1], q[:, 0]); R = .0148 + .0022 * np.sin(t * np.pi) ** 2 + .0012 * t; w1, w2 = np.sin(a + z * 95), np.sin(a - z * 95); c1, c2_ = np.maximum(1 - (np.abs(w1) / .42) ** 2, 0), np.maximum(1 - (np.abs(w2) / .42) ** 2, 0)
    s = r - R - .0021 * np.sqrt(np.maximum(c1, c2_ * .9)) - .0003 * np.sin(a * 60 + z * 900); return smax(s, np.abs(z + HL / 2) - HL / 2 - .004, .002) * .7
def lathe(z, pts): return Pch([k for k, _ in pts], [r for _, r in pts])(np.clip(z, pts[0][0], pts[-1][0]))
def ferr(p):  # 柄前后两道箍
    q = p - A(0, YC, 0); s = np.full(len(p), 9.)
    for z0, fl in ((GZ - .053, 1), (GZ - .058 - HL, -1)):
        z = q[:, 2] - z0; r = np.hypot(q[:, 0] * .92, q[:, 1] * 1.08); a = np.arctan2(q[:, 1], q[:, 0]); R = .0182 + .0030 * rdg(z - .0105, .0022) + .0030 * rdg(z + .0105, .0022) + .0011 * np.cos(a * 14) * sst(.008, .005, np.abs(z)); s = np.minimum(s, smax(r - R, np.abs(z) - .0140, .0015))
    return s * .8
PZ = GZ - .058 - HL - .012
def pommf(p, tone=False):  # 剑首：喇叭口托一面圆盘，盘心莲瓣，朝后
    q = p - A(0, YC, PZ); z = -q[:, 2]; r = np.hypot(q[:, 0], q[:, 1] * 1.03); a = np.arctan2(q[:, 1], q[:, 0]); pet = np.abs(np.cos(a * 4)); rel = np.maximum.reduce([rdg(r - .0310, .0018), .9 * rdg(r - .0120, .0014), .85 * rdg(r - .0165 - .0085 * pet ** .6, .0014) * (r > .0135), .7 * rdg(np.sin(a * 4) * r, .0009) * (r > .013) * (r < .0245)])
    if tone: return np.clip(np.where(tone_n[:, 2] < -.45, rel, .75), 0, 1)
    R = lathe(z, [(-.012, .0165), (.000, .0165), (.010, .0185), (.020, .0300), (.0255, .0345), (.0345, .0350), (.040, .0330)]); s = np.maximum(r - R - .0012 * np.cos(a * 24) * rdg(z - .030, .004), -.012 - z) * .75; s = smax(s, z - .0360 - .0024 * rel + .0035 * sst(.028, .013, r) - .0050 * sst(.0115, .004, r), .0015); return smin(s, torus(q, A(0, -.0400, -.029), (0, 0, 1), .0065, .0022), .0015)

ONLY = sys.argv[1:]; Q = 1.0
W1 = lambda b: (lambda v: {b: np.ones(len(v))})
# 头
v, n, f = march(skinf, H + A(-.092, -.31, -.112), H + A(.092, .125, .122), .0012, 40000)
axn = [A(0, 1, 0), nz(A(0, .9, .42))]; add('头颈', v, n, f, 'skin', chain(v, [J['neck'] + A(0, -.02, 0), J['head'] + A(0, -.012, 0)], ['chest', 'neck', 'head'], (.03, .022), axn), g=1)
v, n, f = march(hairf, H + A(-.1, -.075, -.128), H + A(.1, .165, .112), .0014, 14000); add('发底', v, n, f, 'hair', W1('head')(v), g=1, tone=np.clip(hline(v - H) / .03, 0, 1))
v, n, f = march(pinf, PO + A(-.080, -.050, -.02), PO + A(.080, .025, .02), .0005, 5000); add('玉簪', v, n, f, 'metal', W1('head')(v), g=14)
v, n, f = march(flowf, PO + PAX * .072 - .020, PO + PAX * .072 + .020, .0005, 9000); add('玉兰', v, n, f, 'jade', W1('head')(v), g=14)
v, n, f = march(knotf, H + TIE + A(-.04, -.03, -.03), H + TIE + A(.04, .035, .05), .001, 5000); add('发带结', v, n, f, 'red', W1('head')(v), g=1)
# 手
v, n, f = march(handf, (-.06, -.04, -.05), (.20, .035, .085), .0011, 11000); wl = {s: handw(v, s) for s in 'LR'}; hv, hn = wri + v @ HM.T, n @ HM.T
add('左手', hv, hn, f, 'skin', wl['L'], g=2); a, b, c = flip(hv, hn, f); add('右手', a, b, c, 'skin', wl['R'], g=3)
# 上衣
def under(p, off):  # 领子贴的面：上衣抹平褶子，再顺着脖子立起来
    m = p.copy(); m[:, 0] = np.abs(m[:, 0]); return smin(smin(torso(p, .006), armf(m), .045), cone(p - H, A(0, -.05, -.020), A(0, -.215, -.036), .0355, .0400) - .0015, .024) - off
def seat(P):  # 领子中线真正落在衣面上的位置，上衣沿它往里让一点
    from scipy.interpolate import CubicSpline; P = np.asarray(P, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; q = CubicSpline(d, P)(np.linspace(0, d[-1], 40)); f = lambda x: under(x, 0.)
    for _ in range(6): q = q - grad(f, q) * f(q)[:, None]
    return q
PL, PR = seat(pl), seat(pr)
def torso_w(v):
    m = v.copy(); m[:, 0] = np.abs(m[:, 0]); W = chain(v, [J['spine'], J['chest'], J['neck']], ['pelvis', 'spine', 'chest', 'neck'], (.06, .07, .02), [A(0, 1, 0)] * 3); a = sst(-.050, .045, (m[:, 0] - sho[0]) * .95 - (m[:, 1] - sho[1]) * .12) * np.maximum(sst(1.22, 1.33, m[:, 1]), sst(.165, .205, m[:, 0])); c = sst(.03, .12, m[:, 0]) * sst(1.24, 1.36, v[:, 1]) * .75; R = {}
    for k, x in W.items(): R[k] = x * (1 - a) * (1 - c)
    for s in 'LR': side = v[:, 0] * SGN[s] > 0; R['uarm' + s] = a * side; R['clav' + s] = (1 - a) * c * side
    return R
v, n, f = march(bodice, (-.32, .94, -.14), (.32, 1.45, .14), .0027, 24000); vm = v * A(1, 1, 1); vm[:, 0] = np.abs(vm[:, 0]); ta = (vm - sho) @ da; arm_ = (ta > .1362) & (vm[:, 0] > .14) & (np.linalg.norm(vm - sho - ta[:, None] * da, axis=1) < .062); aa = np.arctan2((vm - sho) @ np.cross(da, A(0, 0, 1)), vm[:, 2] - sho[2]) * .052
add('上衣', v, n, f, 'white', torso_w(v), np.stack([np.where(arm_, aa + .3, np.arctan2(v[:, 0], v[:, 2]) * .13), np.where(arm_, np.clip((ta - .1355) / .0225, 0, 1), v[:, 1])], 1), g=4, tone=arm_ * 1.)
# 带子：沿路径贴在躯干上
def band(name, path, width, thick, id, wf=torso_w, base=.007, closed=False, nseg=120, g=4, on=None, shift=0.):  # on 换贴的面；shift 往脖子那边挪
    from scipy.interpolate import CubicSpline
    path = np.asarray(path, float); path = np.vstack([path, path[:1]]) if closed else path; d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]; cs = CubicSpline(d, path, bc_type='periodic' if closed else 'natural'); t = np.linspace(0, d[-1], nseg + 1); c = cs(t)
    fn = on or (lambda p: torso(p, base))
    def pj(p):
        for _ in range(6): g_ = grad(fn, p); p = p - g_ * fn(p)[:, None]
        return p
    c = pj(c); tg = nz(np.gradient(c, axis=0)) if not closed else nz(np.roll(c[:-1], -1, 0)[np.r_[0:nseg, 0]] - np.roll(c[:-1], 1, 0)[np.r_[0:nseg, 0]]); nn = grad(fn, c); bb = np.cross(tg, nn)
    if shift: c = pj(c + bb * np.sign(bb[nseg // 6, 1]) * shift); tg = nz(np.gradient(c, axis=0)); nn = grad(fn, c); bb = np.cross(tg, nn)
    ws = np.array([-.5, -.5, -.485, -.455, -.40, -.2, 0, .2, .40, .455, .485, .5, .5]) if not on else np.array([-.485, -.5, -.497, -.485, -.465, -.43, -.36, -.18, 0, .18, .36, .43, .465, .485, .497, .5, .485]); hs = np.array([-.6, .3, .75, .97, 1, 1, 1, 1, 1, .97, .75, .3, -.6]) if not on else np.array([-1.2, -.3, .35, .80, 1.05, 1.08, .92, .86, .84, .86, .92, 1.08, 1.05, .80, .35, -.3, -1.2]); V = []; L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    from scipy.ndimage import gaussian_filter1d as g1; sm = lambda x: g1(x, 4., axis=0, mode='nearest') if on else x; bb = nz(sm(bb))  # 贴面时相邻两点会落到不同的坡上，顺着长度抹匀才没有锯齿
    for w, h in zip(ws, hs): q = sm(pj(sm(c) + bb * w * width)); V.append(q + nz(sm(grad(fn, q))) * ((h + (.12 * np.sin(L * 61 + w * 3) + .08 * np.sin(L * 137 + w * 7) if on and h > .5 else 0)) * thick)[..., None] if on and h > .5 else q + nz(sm(grad(fn, q))) * h * thick)
    V = np.stack(V, 1); m, k = V.shape[:2]; du = np.gradient(V, axis=0) if not closed else np.roll(V[:-1], -1, 0)[np.r_[0:nseg, 0]] - np.roll(V[:-1], 1, 0)[np.r_[0:nseg, 0]]; dv = np.gradient(V, axis=1); N = nz(np.cross(dv, du)); o = np.sign(np.einsum('ij,ij->', N[:, k // 2], nn)); N = N * o
    i, j = np.meshgrid(np.arange(m - 1), np.arange(k - 1), indexing='ij'); a = (i * k + j).ravel(); F = np.concatenate([np.stack([a, a + 1, a + k], 1), np.stack([a + 1, a + k + 1, a + k], 1)]); F = F if o > 0 else F[:, ::-1]
    V = V.reshape(-1, 3); uv = np.stack([np.repeat(L, k), np.tile(ws + .5, m)], 1); add(name, V, N.reshape(-1, 3), F, id, wf(V), uv, g=g, tone=np.ones(len(V)))
ring = lambda y, n=40: np.stack([.12 * np.sin(np.arange(n) / n * 2 * np.pi), np.full(n, y), .1 * np.cos(np.arange(n) / n * 2 * np.pi)], 1)
band('腰封', ring(1.066), .086, .0060, 'leather', closed=True, base=.0125, nseg=160); band('腰封上沿', ring(1.112), .009, .0050, 'metal', closed=True, base=.0135, nseg=140); band('腰封下沿', ring(1.020), .009, .0050, 'metal', closed=True, base=.0145, nseg=140)
col = lambda nm, P, w, th, id, off, sh=0.: band(nm, [(-P[1][0] * .7, P[1][1] + .003, P[1][2] - .010)] + P, w, th, id, wf=collar_w, on=lambda p: under(p, off(p)), shift=sh, nseg=220)  # 起头绕过颈后正中，两片叠着
def collar_w(v): R = torso_w(v); k = R['neck'] * .72; R['neck'] = R['neck'] - k; R['chest'] = R['chest'] + k; return R  # 领子跟着胸走，脖子在里面转
lift = lambda p: .0090 * np.maximum(sst(.050, .020, p[:, 0]) * sst(1.40, 1.35, p[:, 1]), sst(-.045, -.070, p[:, 2]))  # 左襟只在压过右襟和颈后的地方垫高
for nm, sh, wd, th, id, off in (('领', 0., .038, .0024, 'white', .0074), ('中衣领', .0140, .018, .0014, 'white', .0046), ('里领', .0195, .018, .0012, 'red', .0022)): col('右' + nm, pr[:None if not sh else 8], wd, th, id, lambda p, o=off: o, sh); col('左' + nm, pl[:None if not sh else 8], wd, th, id, lambda p, o=off: o + lift(p), sh)
# 腰封的牌饰
def plq(p): u, w, d = p.T; s = box(p, A(0, 0, 0), (.021, .027, .0035), .003); s = smax(s, (np.abs(u) / .021 + np.abs(w) / .034 - 1.02) * .013, .002); a = np.abs(u) - .0085; d1, r = spiral(a, w, .2, 3, .010); s = s - .0016 * np.exp(-(d1 / .0014) ** 2) * sst(.014, .009, r); return smin(s, ell(p, A(0, 0, .003), (.0055, .0070, .0040)), .001)
pv, pn, pf = march(plq, (-.026, -.032, -.008), (.026, .032, .011), .0009, 2600)
for a in [0, .62, -.62, 1.35, -1.35, 2.25, -2.25, np.pi]:
    c = A(np.sin(a) * .2, 1.066, np.cos(a) * .2); d = nz(A(-c[0], 0, -c[2])); q = c[None].copy()
    for _ in range(60): q = q + d * np.maximum(torso(q, .0185), 0)[:, None] * .9
    nn = grad(lambda x: torso(x, .0185), q)[0]; ux = nz(np.cross(A(0, 1, 0), nn)); R = np.stack([ux, np.cross(nn, ux), nn], 1); v = q[0] + pv @ R.T; add('牌饰', v, pn @ R.T, pf, 'metal', torso_w(v), g=4)
# 臂
def armw(v, s): m = v * A(SGN[s], 1, 1); return chain(m, [elb, wri], ['uarm' + s, 'farm' + s, 'hand' + s], (.028, .014), [nz(da + df), df])
for nm, fn, id, k in [('内袖', farmf, 'white', 7000), ('护腕', bracf, 'metal', 6000)]:
    v, n, f = march(fn, elb + A(-.11, -.25, -.06), elb + A(.20, .10, .09), .0016, k); t = (v - elb) @ df; uv = np.stack([np.arctan2((v - elb) @ HD, (v - elb) @ HT) * .03, t], 1); add('左' + nm, v, n, f, id, armw(v, 'L'), uv, g=5); a, b, c = flip(v, n, f); add('右' + nm, a, b, c, id, armw(a, 'R'), uv, g=6)
# 腿靴
def legw(v, s): m = v * A(SGN[s], 1, 1); return chain(m, [hip - A(0, 0, 0), kne, ank], ['pelvis', 'thigh' + s, 'shin' + s, 'foot' + s], (.04, .045, .030), [A(0, -1, 0), A(0, -1, 0), nz(A(0, -.8, .6))])
for nm, fn, id, k, lo, hi, h in [('裤', legf, 'white', 7000, (.0, .24, -.09), (.17, .90, .09), .003), ('靴', bootf, 'boot', 11000, (.01, .0, -.12), (.16, .39, .17), .0017), ('靴底', solef, 'sole', 3000, (.01, -.005, -.12), (.16, .05, .17), .0017)]:
    v, n, f = march(fn, lo, hi, h, k); q = v - A(.085, 0, -.02); uv = np.stack([np.arctan2(q[:, 0], q[:, 2]) * .05, q[:, 1]], 1); w = legw(v, 'L') if id != 'sole' else W1('footL')(v); add('左' + nm, v, n, f, id, w, uv, g=7); a, b, c = flip(v, n, f); add('右' + nm, a, b, c, id, legw(a, 'R') if id != 'sole' else W1('footR')(a), uv, g=8)
# 剑身：直接铺网格
ZT, ZB = 1.62, 1.22; zs = np.r_[np.linspace(GZ + .03, ZB, 150), np.linspace(ZB + .008, ZT, 60)]; tq = lambda z: np.clip((z - ZB) / (ZT - ZB), 0, 1); hw = lambda z: (.0530 - .0110 * sst(-.55, 1.25, z)) * (1 - tq(z) ** 1.75) + .0003
us = np.array([-1, -.93, -.80, -.55, -.32, -.285, -.25, -.12, 0, .12, .25, .285, .32, .55, .80, .93, 1.]); us = np.sign(us) * np.abs(us)
def prof(u, z): a = np.abs(u); tip = sst(1.0, 1.24, z); h = np.interp(a, [0, .25, .285, .32, .80, .93, 1], [.0072, .0072, .0095, .0100, .0072, .0050, .0004]); h2 = np.interp(a, [0, .8, .93, 1], [.0105, .0062, .0044, .0004]); return mix(h, h2, tip) * (1 - .65 * tq(z) ** 1.3)
V = []; 
for side in (1, -1):
    Z, Uu = np.meshgrid(zs, us, indexing='ij'); Y = side * prof(Uu, Z) - .0102; V = np.stack([Uu * hw(Z), Y, Z], -1); m, k = V.shape[:2]; du = np.gradient(V, axis=0); dv = np.gradient(V, axis=1); N = nz(np.cross(du, dv)) * side
    i, j = np.meshgrid(np.arange(m - 1), np.arange(k - 1), indexing='ij'); a = (i * k + j).ravel(); F = np.concatenate([np.stack([a, a + k, a + 1], 1), np.stack([a + 1, a + k, a + k + 1], 1)]); VV = V.reshape(-1, 3); fn = np.cross(VV[F[0, 1]] - VV[F[0, 0]], VV[F[0, 2]] - VV[F[0, 0]]); F = F if fn[1] * side > 0 else F[:, ::-1]; NN = N.reshape(-1, 3); NN = NN * np.sign(NN[k // 2 + k][1] * side)
    add('剑身', VV, NN, F, 'steel', W1('blade')(VV), np.stack([Uu.ravel(), Z.ravel()], 1), g=9)
for nm, fn, id, k, lo, hi, h in [('剑格', guardf, 'bronze', 30000, (-.118, -.052, GZ - .058), (.118, .034, GZ + .124), .0009), ('剑格玉', gemf, 'jade', 1500, (-.010, -.048, GZ - .01), (.010, .028, GZ + .01), .0007), ('剑柄', hiltf, 'wrap', 16000, (-.026, -.036, GZ - .070 - HL), (.026, .016, GZ - .045), .0009), ('剑箍', ferr, 'bronze', 12000, (-.028, -.038, GZ - .078 - HL), (.028, .018, GZ - .035), .0009), ('剑首', pommf, 'bronze', 18000, (-.042, -.062, PZ - .044), (.042, .032, PZ + .014), .0009)]:
    v, n, f = march(fn, lo, hi, h, k); tone_n = n; add(nm, v, n, f, id, W1('blade')(v), g=9, tone=fn(v, True) if fn in (guardf, pommf) else np.full(len(v), .7))
# 佩玉、珠子（各自原点，挂在链上，Y 轴沿链）
def ringj(p): q = p; r = np.hypot(q[:, 0], q[:, 1]); s = smax(np.abs(r - .0195) - .0105, np.abs(q[:, 2]) - .0036, .003); a = np.arctan2(q[:, 1], q[:, 0]); return s - .0008 * np.cos(a * 12) * np.exp(-((r - .0195) / .005) ** 2)
v, n, f = march(ringj, (-.034, -.034, -.008), (.034, .034, .008), .0010, 5000); add('玉璧', v, n, f, 'jade', W1('jadeA')(v), g=10); add('剑穗玉环', v * A(.8, .8, 1), n, f, 'jade', W1('jadeB')(v), g=11)
def bead(p): return smin(smin(ell(p, A(0, 0, 0), (.0075, .0066, .0075)), ell(p, A(0, -.020, 0), (.0068, .0060, .0068)), .001), np.maximum(np.hypot(p[:, 0], p[:, 2]) - .0072 - .0006 * np.cos(np.arctan2(p[:, 0], p[:, 2]) * 12), np.abs(p[:, 1] + .036) - .008), .001)
v, n, f = march(bead, (-.012, -.048, -.012), (.012, .012, .012), .0009, 2600)
for b, g in (('beadA', 12), ('beadB', 13)): add('珠', v, n, f, 'bronze', W1(b)(v), g=g)

P, N, F, U = np.concatenate(P_), np.concatenate(N_), np.concatenate(F_), np.concatenate(U_); W, I, M = np.concatenate(W_), np.concatenate(I_), np.concatenate(M_); G = np.array(grp)
# ---------- 遮蔽：只算同组附近 ----------
import trimesh; from trimesh.ray.ray_pyembree import RayMeshIntersector as RI
n = 48; i = np.arange(n) + .5; ph = np.arccos(1 - i / n); th = np.pi * (1 + 5 ** .5) * i; D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1); ao = np.ones(len(P))
for gs, dist in [((1, 4), .10), ((2,), .05), ((3,), .05), ((5,), .05), ((6,), .05), ((7,), .10), ((8,), .10), ((9,), .06), ((10,), .02), ((11,), .02), ((12,), .02), ((13,), .02), ((14,), .012)]:
    k = np.isin(G, gs); fk = np.isin(G[F[:, 0]], gs); mp = np.cumsum(k) - 1; tm = trimesh.Trimesh(P[k], mp[F[fk]], process=False); ri = RI(tm); p, nn = P[k], N[k]; t = nz(np.cross(nn, np.where(np.abs(nn[:, :1]) > .8, [[0, 1., 0]], [[1., 0, 0]]))); b = np.cross(nn, t); acc = np.zeros(len(p))
    for d in D:
        w = t * d[0] + b * d[1] + nn * d[2]; loc, ir, _ = ri.intersects_location(p + nn * .0008, w, multiple_hits=False); h = np.linalg.norm(loc - p[ir], axis=1); acc[ir] += np.clip(1 - h / dist, 0, 1) * d[2]
    ao[k] = np.clip(1 - acc / D[:, 2].sum(), 0, 1)
M[:, 1] = ao * 255; print(f'{time.time()-T0:6.1f}s 遮蔽完', len(P), len(F))

# ---------- 头发引导线 ----------
def surf(d, f=lambda q: cap(q), c=A(0, .015, -.008)):  # 从颅心沿方向找发面
    t = np.full(len(d), .15)
    for _ in range(26): t = t - f(c + d * t[:, None]) * .9
    return c + d * t[:, None]
C0 = A(0, .015, -.008); sl = lambda a, b, t: (lambda w: (np.sin((1 - t) * w) * a + np.sin(t * w) * b) / np.sin(w))(np.arccos(np.clip((a * b).sum(-1, keepdims=True), -1, .9999)))
K = 10; S = []; tie = nz(TIE + A(0, .006, .004) - C0)
def comb(start, lift, spread, n):  # 从发际/头皮梳向发髻根
    e = nz(tie + rng.normal(0, 1, (n, 3)) * spread); L = []
    for k in range(K): t = k / (K - 1); te = t ** .92; d = sl(start, e, te); q = surf(d); g = nz(q - C0); q = q + g * (lift * np.sin(np.pi * min(t * 1.15, 1)) ** .8 + .0008)[:, None]; L.append(q)
    return np.stack(L, 1)
q = nz(rng.normal(size=(60000, 3))); s0 = surf(q); hl = hline(s0); up = s0[:, 1] - np.interp(s0[:, 2], [-.09, -.05, 0, .1], [.048, .034, .006, -.03])  # 上半头发收进髻里
edge = (hl > -.0012) & (hl < .013) & (s0[:, 2] > -.02) & (np.abs(s0[:, 0]) > .045); inn = (hl > .012) & (up > 0) & ((s0 - TIE) @ A(0, 1, 1) > -.01) & (s0[:, 2] < .012)
q1 = q[edge][:700]; q2 = q[inn & (np.linalg.norm(s0 - TIE, axis=1) > .03)][:1000]; S += [comb(q1, rng.uniform(.0004, .0040, len(q1)), .055, len(q1)), comb(q2, rng.uniform(.0008, .0065, len(q2)), .06, len(q2))]
# 中分：从头路两侧起，鼓起来绕过额角、压住发际，再收到脑后
def part(n, lift, mess=1.):
    s = rng.choice([-1, 1], n); t = rng.random(n) ** 1.25; z = .083 - t * .085; x = s * (.0012 + rng.random(n) * .010 * (1 - .5 * t)); a = nz(np.stack([x, np.interp(z, [-.01, .03, .06, .075, .083], [.113, .110, .090, .073, .062]), z], 1) - C0)
    h = rng.random(n); m = nz(np.stack([s * mix(.060, .070, h), mix(mix(.047, .012, h), .070, t ** 1.3) + rng.normal(0, .004, n), mix(mix(.052, .038, h), .000, t)], 1) - C0); e = nz(tie + rng.normal(0, 1, (n, 3)) * .06 + np.stack([s * .10, np.zeros(n), np.zeros(n)], 1)); L = []; jt = rng.normal(0, .010 * mess, (n, 3))
    for k in range(K): u = k / (K - 1); u = u[None] if np.ndim(u) else u; d = sl(sl(a, m, u ** .85), sl(m, e, u), u ** 1.1); d = nz(d + jt * np.sin(np.pi * u)); q = surf(d); L.append(q + nz(q - C0) * (lift * np.sin(np.pi * min(u * .92 + .06, 1)) ** .7 + .0006)[:, None])
    return np.stack(L, 1)
S += [part(3600, rng.uniform(.0010, .0085, 3600)), part(60, rng.uniform(.006, .015, 60), 2.2)]; np_ = 3660
# 盘髻的发丝：沿绳圈扭转
nb = 700; a0 = rng.uniform(0, 2 * np.pi, nb); lay = rng.random(nb) < .55; R0 = np.where(lay, .0185, .0125); r0 = np.where(lay, .0125, .0115) + rng.uniform(.0002, .0022, nb); cy = np.where(lay, -.010, .006); p0 = rng.uniform(0, 2 * np.pi, nb); L = []
for k in range(K): t = k / (K - 1); an = a0 + t * 2.4; ph = p0 - t * 2.4 * 3.; rr = R0 + r0 * np.cos(ph); L.append(np.stack([np.sin(an) * rr, BUN[1] + cy + r0 * np.sin(ph) + .003 * np.sin(an), BUN[2] + np.cos(an) * rr], 1))
S.append(np.stack(L, 1))
# 发际的绒发：根在发际外一线，细、短，顺着往后梳；脸和头发之间才没有一条硬边
q = nz(rng.normal(size=(40000, 3)) + A(0, 0, .8)); s0 = surf(q, skull); hl = hline(s0); q3 = q[(hl > -.0040) & (hl < .0030) & (s0[:, 2] > -.005)][:900]; s1 = surf(q3, skull); sd = np.sign(s1[:, 0]); e3 = nz(np.stack([sd * .068, s1[:, 1] * .55 + .004, s1[:, 2] - .055], 1) - C0); e3 = nz(e3 + rng.normal(0, .06, e3.shape)); ln = rng.uniform(.18, .55, len(q3)); lf = rng.uniform(.0003, .0022, len(q3)); L = []
for k in range(K): t = k / (K - 1); w = surf(sl(q3, e3, (t * ln)[:, None]), skull); w2 = surf(sl(q3, e3, (t * ln)[:, None])); in_ = sst(.004, .014, hline(w))[:, None]; w = mix(w, w2, in_); L.append(w + nz(w - C0) * (.0003 + lf * np.sin(np.pi * t * .9))[:, None])
S.append(np.stack(L, 1)); ls, lk = lashes(K); S.append(ls)
st = np.concatenate(S) + H; kind = np.r_[np.zeros(len(q1)), np.ones(len(q2)), np.ones(np_), np.full(nb, 2.), np.full(len(q3), 5.), lk]
# 垂发引导：头皮一点 → 贴着后脑下来 → 颈后
GR = []
for lv, ny, na in [(.045, .55, 9), (.0, .15, 13), (-.03, -.2, 14)]:
    for k in range(na):
        u = k / (na - 1) * 2 - 1; az = np.pi + u * (1.62 if lv < .04 else 1.35); d0 = nz(A(np.sin(az), ny, np.cos(az)))
        ez = np.pi + u * 1.28; d1 = nz(A(np.sin(ez) * .9, -.62, np.cos(ez) * 1.0)); pts = [surf(sl(d0[None], d1[None], t), lambda q: skull(q, .016))[0] for t in (0, .33, .66, 1)]; e = pts[-1] + A(pts[-1][0] * .10, -.030, -.006); pts = np.array(pts); ln = np.linalg.norm(np.diff(pts, axis=0), axis=1).sum(); GR.append(dict(p=(pts + H).round(5).tolist(), u=round(u, 4), lv=lv))
# 鬓发
for s in (1, -1):
    for a, b in [(0, 0), (.008, -.012)]: p = [np.array(k) * A(s, 1, 1) for k in [(.026 + a, .073 + b * .3, .067 + b), (.053 + a * .6, .049 + b * .5, .064 + b), (.0715, .010, .053 + b), (.0745, -.026, .046 + b)]]; GR.append(dict(p=(np.array(p) + H).round(5).tolist(), u=s, lv=9))

if "nopaint" not in sys.argv: paint(hline)
# ---------- 写出 ----------
# 投影用的粗模：小件不投，其余减到两成
from scipy.spatial import cKDTree
SP, SI, SW, SF, c0 = [], [], [], [], 0
for nm, v, f, ix, ww in zip(NM, P_, F_, I_, W_):
    if nm in ('牌饰', '珠', '剑格玉', '玉簪', '玉兰', '发带结', '玉璧', '剑穗玉环', '头颈') or '领' in nm or '沿' in nm or '护腕' in nm or '底' in nm: continue
    f = f - f.min(); sv, sf = fs.simplify(v.astype(np.float32), f.astype(np.int64), target_count=max(int(len(f) * .13), 500), agg=5); k = cKDTree(v).query(sv)[1]; SP.append(sv); SI.append(ix[k]); SW.append(ww[k]); SF.append(sf + c0); c0 += len(sv)
SP, SI, SW, SF = map(np.concatenate, (SP, SI, SW, SF)); print('投影粗模', len(SP), len(SF))
# 位置、贴图坐标、发丝都压成 16 位（误差不到 0.04 毫米），索引按件存相对号也只要 16 位：体积省四成
def w8(w): q = (w * 255).round().astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1); return q.astype(np.uint8).tobytes()  # 四个权重加起来必须正好 255：差一格，一米四高的领口就错开五毫米，边缘全是锯齿
def q16(x): lo, st_ = x.min(0), np.maximum(np.ptp(x, 0), 1e-9) / 65535; return ((x - lo) / st_).round().astype('<u2').tobytes(), [lo.tolist(), st_.tolist()]
(qP, rP), (qU, rU), (qS, rS), (qT, rT) = q16(P), q16(U), q16(st.reshape(-1, 3)), q16(SP); part_ = [[int(f.min()), len(f)] for f in F_]; assert max(np.ptp(f) for f in F_) < 65536 and len(SP) < 65536
buf = [qP, qU, (np.clip(np.c_[N, np.zeros(len(N))], -1, 1) * 127).round().astype(np.int8).tobytes(), I.astype(np.uint8).tobytes(), w8(W), M.astype(np.uint8).tobytes(), np.concatenate([f - f.min() for f in F_]).astype('<u2').tobytes(), qS, qT, SI.astype(np.uint8).tobytes(), w8(SW), SF.astype('<u2').tobytes()]
open('assets/hero-body.bin', 'wb').write(b''.join(buf)); json.dump(dict(quant=dict(p=rP, u=rU, s=rS, t=rT), part=part_, sverts=len(SP), stris=len(SF), verts=len(P), tris=len(F), strands=len(st), K=K, kind=kind.astype(int).tolist(), bones=Jn, hand=dict(F=HF.tolist(), D=HD.tolist(), T=HT.tolist()), fing={k: [(HM @ x).tolist() for x in v] for k, v in FING.items()}, guides=GR, H=H.tolist(), tie=(H + TIE).tolist(), bun=(H + BUN).tolist()), open('assets/hero-body.json', 'w'), ensure_ascii=False)
print(f'{time.time()-T0:6.1f}s 完成 点 {len(P)} 面 {len(F)} 发丝 {len(st)}')
