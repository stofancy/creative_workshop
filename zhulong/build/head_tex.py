# 细部平铺贴图（金箔碎裂、铜锈、砂眼）、发丝贴图、鬃毛走势
import numpy as np, math, os, sys
from numba import njit, prange
from PIL import Image
F = np.float32; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
def spec(n, lo, hi, p, seed):  # 可平铺的分形噪声，按名次拉平到 0..1
    r = np.random.default_rng(seed); f = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n)); a = np.where((f >= lo) & (f <= hi), np.maximum(f, 1) ** -p, 0); z = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * a).real; return z / z.std()
def rank(z): o = np.empty(z.size, F); o[np.argsort(z, None)] = np.linspace(0, 1, z.size, dtype=F); return o.reshape(z.shape)
@njit(parallel=True, fastmath=True)
def vor(n, c, seed, wx, wy, jit):  # 平铺 Voronoi：格子随机数、到边界距离（格为单位）
    a = np.empty((n, n), F); b = np.empty((n, n), F); np.random.seed(seed)
    def h(i, j, k): q = math.sin((i % c) * 127.1 + (j % c) * 311.7 + k * 74.7 + seed * 13.7) * 43758.5453; return q - math.floor(q)
    for y in prange(n):
        for x in range(n):
            u, v = (x + wx[y, x]) / n * c, (y + wy[y, x]) / n * c; i0, j0 = int(math.floor(u)), int(math.floor(v)); m = 9.; bi = bj = 0; px = py = 0.
            for j in range(j0 - 1, j0 + 2):
                for i in range(i0 - 1, i0 + 2):
                    qx, qy = i + .5 + (h(i, j, 1) - .5) * jit - u, j + .5 + (h(i, j, 2) - .5) * jit - v; d = qx * qx + qy * qy
                    if d < m: m = d; bi, bj, px, py = i, j, qx, qy
            e = 9.
            for j in range(bj - 2, bj + 3):
                for i in range(bi - 2, bi + 3):
                    if i == bi and j == bj: continue
                    qx, qy = i + .5 + (h(i, j, 1) - .5) * jit - u, j + .5 + (h(i, j, 2) - .5) * jit - v; dx, dy = qx - px, qy - py; l = math.sqrt(dx * dx + dy * dy) + 1e-9; e = min(e, (.5 * (px + qx) * dx + .5 * (py + qy) * dy) / l)
            a[y, x] = h(bi, bj, 3); b[y, x] = e
    return a, b
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def detail(n=1024):
    wx, wy = spec(n, 3, 60, 1.6, 1) * 7, spec(n, 3, 60, 1.6, 2) * 7
    a, e = vor(n, 15, 3, wx, wy, .95); a2, e2 = vor(n, 38, 5, wx * .6, wy * .6, .95); patch = rank(spec(n, 1.5, 9, 1.4, 7)); keep = rank(.36 * a + .22 * a2 + .5 * patch)       # 大片连着掉，边上碎成小块
    border = np.minimum(e / 15, e2 / 38 * 1.0 + .012) * 15.; pat = rank(spec(n, 2, 200, 1.35, 11)); fine = rank(spec(n, 24, 420, .9, 13))
    p, pe = vor(n, 44, 17, wx * .3, wy * .3, .9); pit = np.where(p > .8, ss(.12, .4, pe), 0); pit = np.asarray(pit, F)
    ck, ce = vor(n, 26, 23, wx, wy, .95); crack = 1 - ss(.0, .06, ce); crack *= ss(.45, .7, rank(spec(n, 1.5, 6, 1.2, 29)))
    wr = spec(n, 8, 120, 1.5, 31); h = rank(spec(n, 6, 300, 1.5, 37)) * 2.2 + fine * .55 - pit * 1.6 - crack * 1.2 + np.abs(wr) * .25
    gx, gy = [(np.roll(h, -1, k) - np.roll(h, 1, k)) * .5 for k in (1, 0)]; k = 3.2; sv = lambda q, nm: Image.fromarray((np.clip(np.dstack(q), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/head-{nm}.png')
    sv([keep, np.clip(border * 2.2, 0, 1), pat, fine], 'd0'); sv([.5 + gx * k, .5 + gy * k, pit, crack], 'd1')
@njit(fastmath=True)
def strands(W, H, S, A, B, D, I, x0w):  # S: 每根 x0 xm x1 起 止 半宽 亮度 深浅 波相 波幅 编号 收尖
    for s in S:
        x0, xm, x1, L0, L, w, sh, dp, ph, am, id_, tp = s
        for y in range(int(L0 * H), int(L * H)):
            t = y / H; q = t / L; x = (1 - q) ** 2 * x0 + 2 * q * (1 - q) * xm + q * q * x1 + (math.sin(t * 7. + ph) * am + math.sin(t * 19. + ph * 3.) * am * .28) * q; ww = w * (1 - q ** tp) + .30; c = x * W
            for i in range(max(int(c - ww * 1.6 - 1), 0), min(int(c + ww * 1.6 + 2), W)):
                d = abs(i + .5 - c) / ww; a = min(max(1.35 - d, 0.) / .7, 1.)
                if a <= 0: continue
                z = dp + (1 - min(d, 1.) ** 2) * .10; k = x0w + i
                if a > .5 and z > D[y, k]: D[y, k] = z; B[y, k] = sh * (1 - .45 * min(d, 1.) ** 2); I[y, k] = id_
                elif B[y, k] == 0: B[y, k] = sh * .8; I[y, k] = id_
                A[y, k] = max(A[y, k], a)
# 八种发片。先分簇、簇里再分丝：隔远了丝糊掉，簇的明暗和缝还在，才不像一条塑料带
#        丝数 簇数 簇宽 半宽      铺开 收拢 起长  波幅
KIND = ((230, 9, .060, (.8, 1.7), .40, .55, .42, .020),   # 0 厚绺，梢分三四股
        (190, 7, .055, (.8, 1.8), .38, .80, .50, .026),   # 1 厚绺，收成一两股
        (130, 8, .040, (.8, 1.6), .42, .45, .38, .034),   # 2 疏绺，缝多
        (34, 6, .050, (.9, 1.5), .44, .30, .40, .040),    # 3 散丝
        (150, 5, .055, (.9, 1.9), .30, .93, .60, .030),   # 4 收成一个尖
        (9, 9, .010, (1.0, 1.7), .44, .10, .45, .075),    # 5 飘出来的几根
        (80, 13, .045, (2.0, 4.2), .42, .22, .25, .018),  # 6 短绒，密
        (30, 10, .045, (1.8, 3.6), .44, .10, .30, .030))  # 7 短绒，疏
def hair(H=2048, W=256):
    r = np.random.default_rng(4); A, B, D, I = [np.zeros((H, W * 8), F) for _ in range(4)]
    for v, (n, cl, cw, (w0, w1), sp, conv, l0, am) in enumerate(KIND):
        c0 = np.linspace(-1, 1, cl) * sp * .92 + r.normal(0, .035, cl); nt = max(1, int(round(cl * (1 - conv)))); tips = np.linspace(-1, 1, nt) * sp * (1 - conv * .75) * .85 + r.normal(0, .03, nt) if nt > 1 else np.array([r.normal(0, .04)]); S = []
        ct = np.array([tips[np.argmin(np.abs(tips - c + r.normal(0, .10)))] for c in c0]) * (.35 + .65 * conv) + c0 * (1 - conv) * .5; cz = r.permutation(cl) / cl; tone = .30 + .70 * r.permutation(np.linspace(0, 1, cl)) ** 1.2; cl_ = l0 + (1 - l0) * r.random(cl) ** (.38 if v < 6 else .55); cl_[np.argsort(-cl_)[:max(1, cl // 4)]] = r.uniform(.93, .99, max(1, cl // 4)); ph = r.uniform(0, 6.28, cl); ca = am * r.uniform(.5, 1.3, cl)
        for i in range(n):
            k = i % cl; u = np.clip(r.normal(0, .55), -1, 1); fly = r.random() < (.07 if v < 5 else .16); wd = cw * (2.2 if fly else 1); x0 = .5 + c0[k] + u * cw * 1.35; x1 = .5 + ct[k] + u * cw * (.42 if v < 6 else 1.1) + (r.normal(0, .07) if fly else 0); xm = (x0 + x1) * .5 + (c0[k] - ct[k]) * .22 + u * wd * .5 + r.normal(0, .012)
            L = cl_[k] * (1 - .24 * r.random() ** 1.5 if v < 6 else r.uniform(.45, 1.)); sh = np.clip((tone[k] * (1 - .55 * u * u)) * r.uniform(.45, 1.) + (r.random() < .06) * .45, .05, 1)   # 簇当圆柱打明暗，零星几根发亮
            S.append([np.clip(x0, .03, .97), xm, np.clip(x1, .04, .96), 0., min(L, .995), r.uniform(w0, w1) * (.7 if fly else 1), sh, np.clip(cz[k] * .72 + (1 - u * u) * .16 + r.random() * .12, 0, 1), ph[k] + (r.normal(0, .9) if fly else r.normal(0, .12)), ca[k] * (1.8 if fly else 1), r.random(), 3. if v < 6 else 1.6])
        strands(W, H, np.array(sorted(S, key=lambda s: s[7])), A, B, D, I, v * W)
    from scipy.ndimage import distance_transform_edt as edt; i = edt(~(B > 0), return_distances=False, return_indices=True); q = [M[i[0], i[1]] for M in (B, D)] + [A, I[i[0], i[1]]]; Image.fromarray((np.clip(np.dstack(q), 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/head-hair.png'); print('发丝', [round(float((A[:, k * W:k * W + W] > .4)[:H // 3].mean()), 2) for k in range(8)])   # 亮度 深浅 镂空 编号
# ---------- 头皮：贴着面具后口鼓起来的颅顶，往后收到脖子。src/actor/head.js 的 scalpGeo 用同一个式子 ----------
def scalp(phi, z):
    c, s = math.cos(phi), math.sin(phi); q = (abs(c / (36.5 if s > 0 else 33.5)) ** 4 + abs(s / (51. if s > 0 else 31.)) ** 4) ** -.25 * .97; k = ss(16, 92, -z); R = (q + 13.5 * max(s, 0) ** 1.5 * ss(-4, 21, -z) + 1.6 * ss(0, 14, -z)) * (1 - k) + 21.5 * k; return np.array([c * R, s * R + 3 * (1 - ss(0, 60, -z)), z])
def scalpn(phi, z): n = np.cross(scalp(phi, z - .5) - scalp(phi, z + .5), scalp(phi + .02, z) - scalp(phi - .02, z)); n /= np.linalg.norm(n); return n if n @ np.array([math.cos(phi), math.sin(phi), 0]) > 0 else -n
def lid(x, z): return 56.8 - .0032 * x * x - max(0., 26. - z) * .10 + (2.6 if abs(x) < 4 else 1.3)   # 面具顶面，连浮雕一起让开
# ---------- 鬃毛：一绺绺先定大势，再撒开成片 ----------
def mane(seed=12, NP=14):
    r = np.random.default_rng(seed); cards = []; ph = r.uniform(0, 6.28, (4, 3)); fq = r.uniform(.012, .03, (4, 3))
    def flow(p, sd): return np.array([sum(math.sin(p @ (fq[k] * [1, 1.3, 1.1]) + ph[k][a] * (a + 1) + sd * (.6 + .3 * k)) * .6 / (1 + k * .5) for k in range(4)) for a in range(3)])
    def env(phi, z):  # 从正面看不许越出去的界：两侧、颊下藏在面具后面，只有头顶拱起一道火脊，往后都收到颈上
        s = math.sin(phi); k = ss(0., 95., -z); return (45 + 58 * max(s, 0) ** 1.7) * (1 - k) + (40 + 62 * max(s, 0) ** 1.3) * k
    S01 = np.linspace(0, 1, NP)
    def clump(path, li, row, L, m, fan, wd, free=0., cr=0., tuft=0., kinds=(0, 1, 2, 4), hue=None):  # 沿一条走势撒开成一绺细发片；free=1 不跟着脖子弯；cr 头顶那块；tuft=1 近处才画
        path = np.array(path)
        for _ in range(6 if cr and not tuft and L > 100 else 2): path[1:-1] = path[1:-1] * .5 + (path[:-2] + path[2:]) * .25   # 抹掉硬折
        T = np.gradient(path, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; O = path * [1, 1, 0]; O /= np.linalg.norm(O, axis=1)[:, None] + 1e-6; Sx = np.cross(T, O); Sx /= np.linalg.norm(Sx, axis=1)[:, None] + 1e-6; O = np.cross(Sx, T); hue = r.random() if hue is None else hue; s = S01; cv = np.where(s > .22, np.maximum(1.25 * np.exp(-((s - .22) / .42) ** 2), .05), .95 + .3 * s / .22) if not tuft else .9 + .5 * s - .55 * s ** 3   # 长绺收成尖，短撮的梢散开，不然像叶子
        for c in range(m):
            fly = c >= m - (2 if cr and m > 6 else 1) and m > 3; a, b = r.uniform(-1, 1) * fan * (1.25 if fly else 1), r.uniform(-.7, 1) * fan * .62; wob = np.sin(s * r.uniform(4, 9) + r.uniform(0, 6)) * r.uniform(.3, 1.5) * min(1, L / 60) * s * (1 - .7 * s) * (2.2 if fly else 1); ln = r.uniform(.70, 1.04) if c else 1.; u = s * ln
            it = lambda A: np.stack([np.interp(np.minimum(u, 1), s, A[:, k]) for k in range(3)], 1); Pc = it(path) + it(T) * np.maximum(u - 1, 0)[:, None] * L + it(Sx) * (a * cv + wob)[:, None] + it(O) * (b * cv + wob * .5)[:, None]; tw = r.uniform(-.6, .6) + r.uniform(-.8, .8) * s; Wd = it(Sx) * np.cos(tw)[:, None] + it(O) * np.sin(tw)[:, None]
            var = r.choice((5, 3)) if fly else 3 if c == m - 2 and m > 5 and r.random() < .5 else r.choice(kinds); w = r.uniform(.72, 1.25) * wd * (1.5 if var in (3, 5) else 1.); dep = np.clip((b / fan * 3.8 + 2.5) / 6., 0, 1); cards.append((Pc, Wd, w, var, dep, np.clip(hue * .72 + r.random() * .28, 0, 1), li, L * ln, row, free, cr, tuft))
    n0 = 0
    def grow(root, n, d, tgt, L, rate, amp, lo=.5, keep=None):  # 从头皮出去，慢慢拐向 tgt，梢上打弯；贴着头皮走，不扎进去
        ds = L / (NP - 1); p = np.array(root, float) - n * .5; d = np.array(d, float) / np.linalg.norm(d); path = [p.copy()]; wv, sd = r.uniform(0, 6.28), r.uniform(0, 40); sx = np.cross(d, [0, 1., .3]); sx /= np.linalg.norm(sx); sy = np.cross(sx, d)
        for i in range(NP - 1):
            t = i / (NP - 1); g = np.array(tgt, float) + flow(p, sd) * .22 + (sx * math.sin(wv + t * 6.6) + sy * math.cos(wv * 1.7 + t * 5.4)) * amp * (.25 + t); k = rate[0] + rate[1] * t; d = d * (1 - k) + g / np.linalg.norm(g) * k; d /= np.linalg.norm(d); p = p + d * ds
            if 4 > p[2] > -90: q = math.hypot(p[0], p[1]); h = np.linalg.norm(scalp(math.atan2(p[1], p[0]), p[2])[:2]) + lo * min(1, i / 3); p[:2] *= max(q, h) / max(q, 1e-3)
            if keep: keep(p)
            path.append(p.copy())
        return path
    # 主鬃：一圈圈从头皮上长出来往后甩。头顶那几圈让出最前面一条，留给发际的碎发
    locks = []
    for row, n in ((0., 58), (.10, 50), (.22, 44), (.38, 36), (.58, 28), (.82, 18)):
        for i in range(n):
            phi = -math.pi / 2 + (i + r.uniform(-.4, .4) + .5) / n * 2 * math.pi; locks.append((phi, min(1, max(0, row + r.uniform(-.04, .05)))))
    for i in range(30): locks.append((math.pi / 2 + r.uniform(-1.05, 1.05), r.uniform(0, .20)))  # 头顶正面再密一层
    for li, (phi, row) in enumerate(locks):
        up = math.sin(phi); top = ss(.25, .8, up); row = row * (1 - .22 * top) + .22 * top; z0 = 3. - 50 * row; root = scalp(phi, z0); rn = scalpn(phi, z0); rad = np.array([math.cos(phi), up, 0]); big = r.random() < .28; L = (142 + 46 * max(up, 0) - 24 * max(-up, 0) ** .8) * (r.uniform(1., 1.34) if big else r.uniform(.60, 1.02)) * (1 - .10 * row); sd = r.uniform(0, 40); lift = r.uniform(.6, 1.25 - .35 * top)
        ds = L / (NP - 1); p = root - rn * .6; d = rad * [.50, 1.05 if up > 0 else .30, 0] * (1 - .5 * row) * lift + np.array([0, .45 * max(up, 0) ** 2, -.66 - .5 * row]); d /= np.linalg.norm(d); path = [p.copy()]; wv = r.uniform(0, 6.28); side = np.cross(rad, [0, 0, 1.]); amp = r.uniform(.35, .85)
        for i in range(NP - 1):
            t = i / (NP - 1); tgt = np.array([rad[0] * .12, rad[1] * .16 + .22 * max(up, 0) - .10 * max(up, 0) * t, -1.]) + flow(p, sd) * .34 + (side * math.sin(wv + t * 7.4) * .9 + rad * math.cos(wv * 1.7 + t * 6.2) * .8) * amp * (.40 + 1.0 * t)
            d = d * (1 - (.20 + .22 * t)) + tgt / np.linalg.norm(tgt) * (.20 + .22 * t); d /= np.linalg.norm(d); d[2] = min(d[2], -.12 - .3 * min(t * 3, 1) - .22 * top * min(t * 8, 1)); d /= np.linalg.norm(d); p = p + d * ds; q = math.hypot(p[0], p[1])
            lo = np.linalg.norm(scalp(math.atan2(p[1], p[0]), p[2])[:2]) + 1. if p[2] > -80 else 24.5; hi = env(phi, p[2]) * (1 + .20 * (1 - .65 * top) * math.sin(sd * 3 + t * 5.) * min(1, t * 2.5)); hi = max(hi, lo + 2 + 8 * t); f_ = lo if q < lo else hi + (q - hi) * .3 if q > hi else q
            if p[2] < 0: p[:2] *= f_ / max(q, 1e-3)
            path.append(p.copy())
        clump(path, li, row, L, int(round((r.integers(6, 9) if big else r.integers(4, 7)) * 1.3)), 5.8 if big else 4.0, (3.7 if big else 3.3) * (1 - .34 * top), cr=top)
    n0 = len(locks)
    def sweep(root, d, tgt, L, rate, amp, big, fan, free): nonlocal n0; clump(grow(root, np.zeros(3), d, tgt, L, rate, amp), n0, 0., L, int(round((r.integers(6, 9) if big else r.integers(4, 7)) * 1.7)), fan, 3.4 if big else 2.9, free); n0 += 1
    # 颊后、耳后：每边七大缕，先往外张再往后甩，越往下越长
    for sg in (1, -1):
        for y0, L0, out, dy in ((38, 66, 40, .16), (27, 88, 47, .08), (15, 100, 55, .0), (3, 132, 56, -.06), (-9, 124, 55, -.18), (-19, 158, 52, -.30), (-28, 140, 44, -.46)):
            L0 *= r.uniform(1.16, 1.42); a0 = math.radians(out + r.uniform(-5, 5)); dy += r.uniform(-.05, .05)
            for k in range(6): e = r.uniform(-1, 1); L = L0 * (1.05 if k == 0 else r.uniform(.48, .95)); a = a0 + e * .09; sweep((sg * (33 - abs(e) * 2), y0 + e * 5.5, 1.5 - r.uniform(0, 7)), (sg * math.sin(a), dy + e * .08, -math.cos(a)), (sg * .56, dy * .9 + .08, -1.), L, (.02, .17), .42, k == 0, 5.2 if k == 0 else 3.6, .85)
    # 颏下一把须：根藏在下颌后沿里，先垂下来再往后飘
    for k in range(34): x = (k + .5) / 34 * 2 - 1 + r.uniform(-.04, .04); L = (138 - 52 * abs(x) ** 1.5) * r.uniform(.60, 1.08); sweep((x * 24, -33 + 2 * x * x, 7 - r.uniform(0, 8)), (x * .20, -1., .10), (x * .06 - .12 * math.sin(k * 1.9), -.95, -.62), L, (.05, .14), .40, k % 5 == 0, 3.8, .9)
    # ── 头顶：发际往后一级级长高。z 越靠前越短，最后才接上主鬃
    def spot(x, z): phi = math.pi / 2 - math.atan2(x, 52.); [phi := phi + (scalp(phi, z)[0] - x) / 56 for _ in range(4)]; return phi, scalp(phi, z), scalpn(phi, z)
    for k in range(34): x = 21 * (2 * ((k * .618034) % 1) - 1); z = -9 - 17 * r.random(); L = (r.uniform(34, 62) if k % 3 else r.uniform(66, 98)) * (1 - .25 * abs(x) / 21); phi, p, n = spot(x, z); clump(grow(p, n, (x * .018 + r.uniform(-.35, .35), 1., -.25 - r.uniform(0, .45) - (0 if k % 3 else .25)), (x * .008 + r.uniform(-.3, .3), .10, -1.), L, (.03, .18), .5), n0, 0., L, 9 if k % 3 else 13, 2.6 if k % 3 else 3.6, 2.1, cr=1., hue=r.uniform(.5, 1)); n0 += 1
    for k in range(22):  # 火舌：根宽梢尖的大绺，立得比别处高，梢往后勾，把头顶的轮廓撕开
        x = 27 * (2 * ((k * .618034 + .2) % 1) - 1); z = -6 - 15 * r.random(); L = r.uniform(34, 50) * (1.25 if k % 4 == 0 else 1) * (1 - .22 * abs(x) / 27); phi, p, n = spot(x, z); lean = x * .020 + r.normal(0, .22)
        clump(grow(p, n, (lean, 1., -.10), (lean * .5 - .15 * math.sin(k * 2.4), .62, -.80), L, (.03, .15), .75), n0, 0., L, 13, r.uniform(3.2, 4.6), 2.1, cr=1., kinds=(2, 4, 4, 1), hue=r.uniform(.45, 1)); n0 += 1
    for k in range(84):  # 中间层：一撮撮往上挑、往后倒的火苗
        x = 31 * (2 * ((k * .618034 + .37) % 1) - 1); z = -1.5 - 15 * r.random() ** 1.1; h = ss(0, 14, -z); L = r.uniform(11, 17) + 20 * h * r.uniform(.6, 1.2); phi, p, n = spot(x, z); clump(grow(p, n, n * r.uniform(.8, 1.3) + np.array([r.uniform(-.3, .3), .35, -.45]), (x * .012 + r.uniform(-.3, .3), .12, -1.), L, (.03, .20), .5), n0, 0., L, 9, 1.55, 1.45, cr=1., tuft=1., kinds=(0, 2, 2, 3, 1)); n0 += 1
    def over(p):  # 翻到面具顶上的：别扎进青铜，绕开两只角
        if p[2] > 2.5: p[1] = max(p[1], lid(p[0], p[2]) + .3)
        qx, qz = p[0] - math.copysign(20, p[0]), p[2] - 17; q = math.hypot(qx, qz)
        if q < 11 and p[1] < 66: p[0] += qx / max(q, 1e-3) * (11 - q); p[2] += qz / max(q, 1e-3) * (11 - q)
    for k in range(64):  # 额发：一撮撮从发际翻过来，搭在青铜沿上，长短不齐；正中最长，角根两边从缝里挤出来
        x = 34 * (2 * ((k * .618034 + .11) % 1) - 1); c = math.exp(-(x / 8.5) ** 2); L = (r.uniform(6., 13.) + 15 * c * r.random() ** .8) * (1.3 if abs(x) > 29 else 1); phi, p, n = spot(x, 2.6 - 5. * r.random() ** 1.5); sw = r.normal(0, .30) + x * .006
        clump(grow(p, n, np.array([sw, r.uniform(.6, 1.1), .9]), (sw * 1.6, -.80, 1.), L, (.15, .16), .36, .4, over), n0, 0., L, r.integers(5, 8), r.uniform(.8, 1.5), 1.25, cr=1., tuft=1., kinds=(2, 4, 4, 1)); n0 += 1
    for k in range(17):  # 正中几缕长的，顺着中脊两边淌到额前，走得弯弯曲曲
        x = 9.5 * (2 * ((k * .618034 + .3) % 1) - 1); L = r.uniform(17, 27) if k % 3 else r.uniform(30, 40); phi, p, n = spot(x, 2.4 - 5. * r.random()); sw = r.normal(0, .16) - x * .012
        clump(grow(p, n, np.array([sw, .75, 1.]), (sw, -.85, 1.), L, (.16, .12), .55, .4, over), n0, 0., L, 6 if k % 3 else 8, r.uniform(1.1, 1.7), 1.3, cr=1., tuft=1., kinds=(2, 4, 4, 1)); n0 += 1
    for k in range(150):  # 发际的散丝：细细几根，朝前、朝上乱翘
        x = 35 * (2 * ((k * .618034 + .23) % 1) - 1); L = r.uniform(5, 15); phi, p, n = spot(x, 2.4 - 9. * r.random() ** 1.3); f = r.uniform(-.7, 1.); clump(grow(p, n, np.array([r.normal(0, .45), 1., .8 * f]), (r.normal(0, .5), -.35 * max(f, 0) + .1, f), L, (.04, .16), .7, .4, over), n0, 0., L, 1, .1, 1.1, cr=1., tuft=1., kinds=(5, 7, 3)); n0 += 1
    for k in range(1400):  # 贴头皮的短绒：越靠前越短越密，从正中铺到两鬓，再顺着耳后下去
        u = ((k * .7548777) % 1) ** 1.4; z = 2.6 - 25 * u + r.uniform(-.5, .5); side = k >= 1050
        if side: phi = math.radians(r.uniform(-38, 52)); phi = phi if k % 2 else math.pi - phi; p, n = scalp(phi, z), scalpn(phi, z); x = p[0]
        else: x = 35.5 * (2 * ((k * .618034) % 1) - 1); phi, p, n = spot(x, z)
        L = r.uniform(2.6, 5.4) + 8.5 * u * r.uniform(.6, 1.3) + 4 * side; fwd = 0 if side else ss(.20, .05, u) * (r.random() < .75); d = n * r.uniform(.55, 1.15) + np.array([r.uniform(-.45, .45) + x * .008, .15, mixf(-.75, .55, fwd)])
        path = np.array(grow(p, n, d, (r.uniform(-.4, .4), mixf(-.05, -.75, fwd), mixf(-1., .8, fwd)), L, (.04, .22), .35, .25, over if fwd else None)); T = path[6] - path[3]; T /= np.linalg.norm(T); W = np.cross(T, n); W /= np.linalg.norm(W); tw = r.uniform(-.6, .6); W = W * math.cos(tw) + n * math.sin(tw); cards.append((path, np.repeat(W[None], NP, 0), r.uniform(1.3, 2.5) * (.8 + .5 * u + .5 * side), r.choice((6, 6, 7)), r.uniform(.35, 1), r.random(), k, L, 3., 0., 1. - .3 * side, 1.))
    # 内衬：两侧、颔下贴着后口的短毛，填住主鬃根上的空
    for i in range(300): tier = i % 3; phi = math.pi / 2 + r.choice((-1, 1)) * r.uniform(.75, 2.4); up = math.sin(phi); z = 2. - 3 * tier - r.uniform(0, 3); rn = scalpn(phi, z); L = r.uniform(16, 27) + 11 * tier; path = np.array(grow(scalp(phi, z), rn, rn * .55 + np.array([0, 0, -.50 - .16 * tier]), (0, 0, -1.), L, (.03, .16), .3)); side = np.array([-math.sin(phi), math.cos(phi), 0]); tw = r.uniform(-.5, .5); cards.append((path, np.repeat((side * math.cos(tw) + rn * math.sin(tw))[None], NP, 0), r.uniform(2.6, 4.2), r.integers(0, 3), r.uniform(.3, .9), r.random(), i, L, 2., 0., 0., 0.))
    cards = [cards[i] for i in r.permutation(len(cards))]; M, N = [c for c in cards if c[11] < .5], [c for c in cards if c[11] > .5]; k = int(len(M) * .4); o = lambda q: sorted(q, key=lambda c: (c[8] == 2, -c[4])); cards = sorted(N, key=lambda c: -c[4]) + o(M[:k]) + o(M[k:])  # 头一段是头顶细活，近处才画，先画好替后面的挡掉；接着四成远处也画。每段里外层先画，里层好被深度挡掉
    A = np.zeros((len(cards), NP * 2 + 2, 4), F)
    for i, (P, W, w, var, dep, hue, li, L, row, free, cr, tuft) in enumerate(cards): A[i, :NP, :3] = P; A[i, :NP, 3] = w; A[i, NP:2 * NP, :3] = W; A[i, NP:2 * NP, 3] = dep; A[i, 2 * NP] = var, hue, (li * .618034) % 1, L; A[i, 2 * NP + 1] = row, dep, free, cr + 2 * tuft
    A.tofile(f'{OUT}/head-mane.bin'); print('发片', len(M), '+', len(N), A.shape)
def mixf(a, b, t): return a + (b - a) * t
if __name__ == '__main__':
    w = sys.argv[1:] or ['d', 'h', 'm']
    if 'd' in w: detail()
    if 'h' in w: hair()
    if 'm' in w: mane()
