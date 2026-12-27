# 烛龙的头：面具的形体（SDF）与展开图上的浮雕、纹样、金箔分布
import numpy as np, math
from numba import njit, prange
F = np.float32
# ---------- 噪声 ----------
@njit(fastmath=True, inline='always')
def _h(i, j, k):
    n = (i * 374761393 + j * 668265263 + k * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffffff) / 16777215.0
@njit(fastmath=True)
def vn(x, y, z):
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z); fx, fy, fz = x - ix, y - iy, z - iz
    fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10); fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10); ix, iy, iz = int(ix), int(iy), int(iz)
    a = _h(ix, iy, iz) * (1 - fx) + _h(ix + 1, iy, iz) * fx; b = _h(ix, iy + 1, iz) * (1 - fx) + _h(ix + 1, iy + 1, iz) * fx
    c = _h(ix, iy, iz + 1) * (1 - fx) + _h(ix + 1, iy, iz + 1) * fx; d = _h(ix, iy + 1, iz + 1) * (1 - fx) + _h(ix + 1, iy + 1, iz + 1) * fx
    return (a * (1 - fy) + b * fy) * (1 - fz) + (c * (1 - fy) + d * fy) * fz
@njit(fastmath=True)
def fbm(x, y, z, o):
    s, a, t = 0., .5, 0.
    for _ in range(o): s += a * vn(x, y, z); t += a; a *= .5; x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; z = z * 2.03 + 7.9
    return s / t
@njit(fastmath=True)
def voro(x, y, z):  # 最近、次近距离与格子随机数
    ix, iy, iz = int(math.floor(x)), int(math.floor(y)), int(math.floor(z)); a, b, c = 9., 9., 0.
    for i in range(ix - 1, ix + 2):
        for j in range(iy - 1, iy + 2):
            for k in range(iz - 1, iz + 2):
                dx = i + _h(i, j, k) - x; dy = j + _h(i + 57, j, k) - y; dz = k + _h(i, j + 91, k) - z; d = dx * dx + dy * dy + dz * dz
                if d < a: b = a; a = d; c = _h(i, j, k + 33)
                elif d < b: b = d
    return math.sqrt(a), math.sqrt(b), c
@njit(fastmath=True, inline='always')
def ss(a, b, x):
    t = (x - a) / (b - a); t = 0. if t < 0 else 1. if t > 1 else t
    return t * t * (3 - 2 * t)
@njit(fastmath=True, inline='always')
def smin(a, b, k):
    h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25
@njit(fastmath=True, inline='always')
def smax(a, b, k): return -smin(-a, -b, k)
@njit(fastmath=True)
def interp(xs, ys, x):  # 单调三次太讲究，用平滑的线性插值
    n = len(xs)
    if x <= xs[0]: return ys[0]
    if x >= xs[n - 1]: return ys[n - 1]
    i = 0
    while x > xs[i + 1]: i += 1
    h = xs[i + 1] - xs[i]; t = (x - xs[i]) / h
    m0 = (ys[i + 1] - ys[i - 1]) / (xs[i + 1] - xs[i - 1]) if i > 0 else (ys[i + 1] - ys[i]) / h
    m1 = (ys[i + 2] - ys[i]) / (xs[i + 2] - xs[i]) if i < n - 2 else (ys[i + 1] - ys[i]) / h
    t2, t3 = t * t, t * t * t
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m1

# ---------- 二维图形 ----------
@njit(parallel=True, fastmath=True)
def polydist(P, closed, x0, y0, d, nx, ny, far):  # 折线/多边形到每个像素的距离，闭合时内部为负
    o = np.full((ny, nx), F(far), F); n = len(P); m = n if closed else n - 1
    bx0, bx1, by0, by1 = P[:, 0].min() - far, P[:, 0].max() + far, P[:, 1].min() - far, P[:, 1].max() + far
    for j in prange(ny):
        y = y0 + j * d
        if y < by0 or y > by1: continue
        for i in range(nx):
            x = x0 + i * d
            if x < bx0 or x > bx1: continue
            b, ins = 1e9, False
            for k in range(m):
                ax, ay = P[k, 0], P[k, 1]; q = (k + 1) % n; ex, ey = P[q, 0] - ax, P[q, 1] - ay; wx, wy = x - ax, y - ay
                t = (wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12); t = 0. if t < 0 else 1. if t > 1 else t
                dx, dy = wx - ex * t, wy - ey * t; b = min(b, dx * dx + dy * dy)
                if closed and ((ay > y) != (P[q, 1] > y)) and x < ex * (y - ay) / (ey if ey != 0 else 1e-12) + ax: ins = not ins
            b = math.sqrt(b); o[j, i] = -b if ins else min(b, far)
    return o
def spline(pts, n=12, closed=False):  # Catmull-Rom；点第三个分量=1 表示尖角
    p = np.array([q[:2] for q in pts], float); c = [len(q) > 2 for q in pts]; N = len(p); out = []
    for i in range(N if closed else N - 1):
        a, b = p[i], p[(i + 1) % N]; pa = p[(i - 1) % N] if (closed or i > 0) else a; pb = p[(i + 2) % N] if (closed or i < N - 2) else b
        ma = (b - pa) * .5 if not c[i] else (b - a); mb = (pb - a) * .5 if not c[(i + 1) % N] else (b - a)
        for t in np.linspace(0, 1, n, endpoint=False): t2, t3 = t * t, t ** 3; out.append((2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * b + (t3 - t2) * mb)
    if not closed: out.append(p[-1])
    return np.array(out)
def spiral(n):  # 方形回纹，单位格，n 圈
    k = 1 / (2 * n + 1); p = [(0, 0), (1, 0), (1, 1), (0, 1)]; a = 0
    for i in range(1, n + 1): q = i * k; p += [(a, q), (1 - q, q), (1 - q, 1 - q), (q, 1 - q)]; a = q
    return p[:-1]
def coons(Q, u, v):  # 四边形双线性：左下 右下 右上 左上
    Q = np.array(Q, float); return (Q[0] * (1 - u) + Q[1] * u) * (1 - v) + (Q[3] * (1 - u) + Q[2] * u) * v

class Chart:
    def __init__(s, x0, x1, y0, y1, d=.025):
        s.x0, s.y0, s.d = x0, y0, d; s.nx = int(round((x1 - x0) / d)); s.ny = int(round((y1 - y0) / d))
        s.X = (x0 + np.arange(s.nx) * d).astype(F)[None]; s.Y = (y0 + np.arange(s.ny) * d).astype(F)[:, None]
        s.h = np.zeros((s.ny, s.nx), F); s.f = np.zeros_like(s.h); s.g = np.zeros_like(s.h)   # 大形、细纹、金
    def poly(s, P, far=30, closed=True): return polydist(np.asarray(P, float), closed, s.x0, s.y0, s.d, s.nx, s.ny, float(far))
    def win(s, P, far):  # 只算折线附近的一小块
        P = np.asarray(P, float); a, b = [np.clip(((q - o) / s.d).astype(int), 0, n) for q, o, n in ((np.array([P[:, 0].min() - far, P[:, 0].max() + far]), s.x0, s.nx), (np.array([P[:, 1].min() - far, P[:, 1].max() + far]), s.y0, s.ny))]
        w = (slice(b[0], b[1]), slice(a[0], a[1])); return w, polydist(P, False, s.x0 + a[0] * s.d, s.y0 + b[0] * s.d, s.d, a[1] - a[0], b[1] - b[0], float(far)) if a[1] > a[0] and b[1] > b[0] else np.zeros((b[1] - b[0], a[1] - a[0]), F)
    def line(s, P, w, h, bev=.16, gold=.0, far=3.):  # 凸线
        o, d = s.win(P, far); k = np.clip((w * .5 - d) / bev + .5, 0, 1); k = k * k * (3 - 2 * k); s.f[o] = np.maximum(s.f[o], k * h); s.g[o] = np.maximum(s.g[o], k * gold)
    def rivets(s, P, step, r, h, gold=.7):
        P = np.asarray(P, float); L = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; n = max(2, int(L[-1] / step)); t = (np.arange(n) + .5) / n * L[-1]
        for x, y in zip(np.interp(t, L, P[:, 0]), np.interp(t, L, P[:, 1])):
            m = int(r * 1.5 / s.d); i, j = int((x - s.x0) / s.d), int((y - s.y0) / s.d); a, b, c, e = max(j - m, 0), min(j + m, s.ny), max(i - m, 0), min(i + m, s.nx)
            if b <= a or e <= c: continue
            q = np.hypot(s.X[:, c:e] - x, s.Y[a:b] - y) / r; k = np.sqrt(np.clip(1 - q * q, 0, 1)) * h; ring = -np.exp(-((q - 1.16) / .13) ** 2) * .07
            s.f[a:b, c:e] = np.where(q < 1, k, s.f[a:b, c:e] + ring); s.g[a:b, c:e] = np.maximum(s.g[a:b, c:e], (q < 1) * gold)
    def panel(s, Q, nu, nv, turns=2, w=.8, h=.58, gold=.70, frame=True, m=.09, flip=0):  # 回纹板：四边形里排 nu×nv 个方螺旋
        d = s.poly(Q, 8); k = ss_(.5, -.1, d); s.f -= k * .28     # 板底沉下去一点
        if frame: s.line(np.vstack([Q, Q[:1]]), w * 1.15, h * 1.15, gold=gold * 1.2)
        sp = np.array(spiral(turns), float)
        for i in range(nu):
            for j in range(nv):
                p = sp.copy(); p = p * (1 - m * 1.1) + m * .55
                if (i + j + flip) % 2: p[:, 0] = 1 - p[:, 0]
                if j % 2: p[:, 1] = 1 - p[:, 1]
                e = m * .55; a = np.array([coons(Q, e / nu * .5 + (i + x) / nu * (1 - e / nu), e / nv * .5 + (j + y) / nv * (1 - e / nv)) for x, y in dense(p)])
                s.line(a, w, h, gold=gold, far=1.6)
def dense(p, n=4): p = np.asarray(p, float); return np.vstack([p[:-1] + (p[1:] - p[:-1]) * t for t in [0]] ) if n == 0 else np.array([a + (b - a) * t for a, b in zip(p[:-1], p[1:]) for t in np.linspace(0, 1, n, endpoint=False)] + [p[-1]])
def ss_(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def zof(a): return np.where(a < A1, FZ, np.where(a < A2, FZ - R + R * np.cos(np.clip((a - A1) / R, 0, 1.5708)), FZ - R - (a - A2)))
def botof(a): return BOT + RISE * ss_(40, 4, zof(a)) ** 1.15
# ---------- 脸的展开图：横轴=绕脸一圈的弧长 a（0 在正中），纵轴=y ----------
BX, FZ, R = 40., 50., 17.; A1 = BX - R; A2 = A1 + R * math.pi / 2      # 半宽、前脸、转角半径
BOT, RISE = -47., 11.  # 下颌底：前沿高度、往后抬多少
SEAM = (np.array([0., 8, 18, 26, 31, 37, 50, 84]), np.array([-21.7, -22.3, -23.0, -23.7, -24.0, -24.2, -23.6, -21.4]))
EYE = [(9.6, 4.6, 1), (15, 1.6), (26, 1.), (39, 5.2), (49, 12.4), (55, 21.6, 1), (44, 21.6), (33, 21.6), (21, 18.8), (13, 12)]
BROW = [(8.2, 17.2, 1), (9.6, 24), (15, 30.4), (25, 34), (38, 35.6), (54, 36.8), (66, 39.6), (78.6, 49, 1), (74, 34.5), (66, 30.4), (52, 28.6), (38, 27.2), (27, 25.4), (18, 21.6), (12, 16.8)]
def face_chart():
    c = Chart(0, 86, -50, 60); X, Y = c.X, c.Y; h = c.h
    seam = interp_np(SEAM, X)
    # 眉骨：整条眉弓从额头推出来，越往后越高，末端飞出去
    br = c.poly(spline(BROW, closed=True), 30); hb = 5.2 + ss_(40, 85, X) * 6.5 - ss_(16, 7, X) * 1.6
    h += np.where(br < 0, 0, 0); k = ss_(.35, -.55, br); base = 2.2 * np.exp(-np.maximum(br, 0) / 5.) * ss_(9, 17, Y)
    # 眼窝：三级台阶收进去
    ey = c.poly(spline(EYE, closed=True), 30)
    h += base * (1 - ss_(1.5, -1, ey)); h -= ss_(.1, -.7, ey) * 1.7 + ss_(-1.7, -2.4, ey) * 1.3 + ss_(-2.4, -9, ey) * 5.4
    rim = ss_(.75, .3, np.abs(ey - .95)); h += rim * 1.15; c.g = np.maximum(c.g, rim * .95)
    h += 1.7 * np.exp(-((ey - 5.5) / 3.6) ** 2) * ss_(14, 2, Y) * ss_(12, 22, X) * ss_(62, 48, X)       # 下眼睑的鼓包
    # 眉弓盖上去；顶面微凹，两道金边
    c.h = h = np.where(k > 0, h * (1 - k) + k * np.maximum(h, hb - 1.1 * ss_(-.9, -3.4, br)), h)
    e = ss_(.55, .25, np.abs(br + .75)); c.f += e * .45 * k; c.g = np.maximum(c.g, e * .95)
    c.g = np.maximum(c.g, .8 * ss_(-1., -2., br) * (np.exp(-((X - 24) / 9.) ** 2) + .55 * np.exp(-((X - 70) / 7.) ** 2)))
    # 眉弓中段的回纹带
    up = spline(BROW[1:8], 16); lo = spline(BROW[7:15][::-1], 16)
    def band(u, v): return at(lo, u) * (1 - v) + at(up, u) * v
    sp = np.array(spiral(1), float) * .9 + .05
    for i in range(9):
        u0, u1 = .40 + i * .056, .40 + (i + .92) * .056; q = sp.copy(); q[:, 0] = 1 - q[:, 0] if i % 2 else q[:, 0]
        c.line(np.array([band(u0 + (u1 - u0) * x, .27 + .46 * y) for x, y in dense(q)]), .55, .36, .13, .5, 1.5)
    # 唇：上下两道薄棱，唇角上挑
    bow = .55 * np.exp(-((X - 6.5) / 4.5) ** 2) - .35 * np.exp(-(X / 2.6) ** 2)
    for sgn, off, w, ht in ((1, 2.0, 2.15, 4.3), (-1, -2.45, 2.7, 4.9)):
        fade = ss_(30.5, 5, X) ** .75; end = ss_(31.5, 28.5, X); wd = w * (.24 + .76 * fade) + (bow if sgn > 0 else .25 * np.exp(-(X / 8.) ** 2)); y = seam + sgn * (.28 + wd); q = (Y - y) / wd; b = np.clip(1 - np.abs(q) ** 4, 0, 1) ** .5 * (.80 - .20 * q * sgn); h += b * ht * (.25 + .75 * fade) * end
        c.g = np.maximum(c.g, (np.abs(q) < 1) * end * (.60 + .40 * ss_(.35, .8, np.abs(q))))
    h -= 1.7 * np.exp(-((X - 31.2) / 2.) ** 2 - ((Y + 24.) / 2.) ** 2); fo = c.poly(spline([(15.5, -9.5), (23, -13.8), (30, -17.6), (34.5, -22), (35, -28)]), 10, False); yf = np.interp(X, [15.5, 23, 30, 34.5], [-9.5, -13.8, -17.6, -22.]); h += 1.5 * np.exp(-np.maximum(fo, 0) / 4.) * ss_(-2.6, 1.2, np.where((Y > yf) & (Y > -27) | (X > 34.8), fo, -fo)) * ss_(13, 20, X) * ss_(-29, -24, Y) * ss_(60, 40, X)   # 嘴角的窝
    h -= .8 * np.exp(-(X / 1.9) ** 2) * ss_(-19.5, -18, Y) * ss_(-11, -14, Y); h += .5 * np.exp(-((X - 3.1) / .8) ** 2) * ss_(-19.5, -18, Y) * ss_(-11, -14, Y)      # 人中
    # 颧骨：从眼尾斜下来的一道棱，下面颊窝陷进去
    ck = c.poly(spline([(68, 23), (58, 10.5), (49.5, 1.5), (42, -4.), (31, -6.5)]), 26, False); tent = np.clip(1 - np.sqrt((ck / 8.5) ** 2 + .012), 0, 1); yr = np.interp(X, [31, 42, 49.5, 58, 68], [-6.5, -4., 1.5, 10.5, 23]); low = ss_(.5, -1.5, Y - yr); far_ = ss_(29, 46, X) * ss_(74, 62, X)
    h += (tent * 3.3) * (1 - low) * far_ * ss_(-1, 2.5, ey) + (tent * 3.3 * ss_(7, 0, ck)) * low * far_; h -= 3.9 * np.exp(-((X - 50) / 11.) ** 2 - ((Y + 9.5) / 7.5) ** 2)
    e = ss_(.5, .2, ck) * far_ * ss_(.5, 2, ey); c.g = np.maximum(c.g, e * .5)
    jl = c.poly(spline([(41, -25), (38.5, -31), (36.5, -38), (35.5, -46)]), 14, False); h += 2.1 * np.clip(1 - np.sqrt((jl / 6.) ** 2 + .02), 0, 1) * ss_(-45, -42, Y + 0 * X)                 # 嘴角直落到下巴角的一道棱，把下颌撑方
    h += 1.6 * np.exp(-((Y - seam) / 7.) ** 2) * ss_(46, 30, X)                                        # 口轮的鼓起
    # 下颌缝（嘴角之后只剩一道缝）与下巴
    h -= ss_(31, 34, X) * .5 * np.exp(-((Y - seam) / .5) ** 2)
    h += 1.2 * ss_(27, 23.5, X) * ss_(-31, -32.6, Y)                                                    # 颏板：一块平的
    bt = Y - botof(X); e = ss_(3.1, 2.6, bt); h += e * 1.0; c.g = np.maximum(c.g, e * .75)                             # 下沿包边
    e = ss_(79.4, 79.9, X) * ss_(31, 30.5, Y); h += e * 1.1; c.g = np.maximum(c.g, e * .8)
    e = ss_(52.6, 53., Y); h += e * .8; c.g = np.maximum(c.g, e * .55)
    # 竖眼外框：两圈台阶的杏仁形
    V = vesica(); al = c.poly(np.vstack([V, [(-2, 17.5), (-2, 45.5)]]), 20)
    h[:] = np.where(al < 5, h * ss_(-.5, 4, al) + (1 - ss_(-.5, 4, al)) * 1.4, h)
    r1 = ss_(.35, -.1, al - 1.9) * 1.5; r2 = ss_(.35, -.1, al - .5) * 1.1; h += r1 + r2; c.g = np.maximum(c.g, ss_(1.0, .4, np.abs(al - .7)) * 1. + 0 * X); c.g = np.maximum(c.g, .6 * ss_(.3, .1, np.abs(al - 1.9)))
    for i in range(4, len(V) - 4, 5): t = V[i + 1] - V[i - 1]; n = np.array([-t[1], t[0]]) / np.hypot(*t) * (1 if t[1] < 0 else -1) * 1.; n *= np.sign(n[0]); o, d = c.win(np.array([V[i] + n * 2.5, V[i] + n * (3.7 + 1.1 * (i // 5 % 2))]), 1.5); c.f[o] -= .3 * ss_(.3, .1, d)
    # 回纹板
    panels = [([(14.5, 36.6), (36, 39.4), (34.5, 50.6), (13.5, 50.6)], 2, 1, 2), ([(39.5, 40), (61, 42.4), (60, 50.6), (38.5, 50.6)], 2, 1, 2), ([(64, 43), (77, 46), (77, 50.6), (63.5, 50.6)], 2, 1, 1),
        ([(26., -12.8), (41, -13.4), (41.5, -4.), (25., -4.8)], 2, 1, 2), ([(44, -14.6), (57.5, -14.6), (58, 8.), (45, -4.)], 1, 1, 3), ([(60, -14.5), (77, -14.5), (77, 4.), (60, 4.)], 2, 2, 2), ([(62, 6.6), (77, 6.6), (77, 25.6), (62, 23)], 2, 2, 2),
        ([(1.5, -43.2), (21.5, -43.), (22.3, -33.2), (1.5, -33.4)], 1, 1, 3), ([(43.5, -41), (56.5, -38), (58, -25.5), (46.5, -26.6)], 1, 1, 3), ([(60, -36.6), (77, -31.6), (77, -24.8), (61, -25)], 2, 1, 1)]
    for i, (Q, a, b, t) in enumerate(panels): c.panel(np.array(Q, float), a, b, t, flip=i)
    q = np.hypot(X - 17.6, Y + 15.4); h += ss_(2.9, 2.5, q) * 1.3 - ss_(1.75, 1.5, q) * 1.6; c.g = np.maximum(c.g, ss_(2.9, 2.6, q) * .85)   # 须根的箍
    # 铆钉
    xx = np.linspace(3, 79, 60); c.rivets(np.stack([xx, botof(xx) + 1.5], 1), 3.6, .4, .32); c.rivets(np.array([(80.9, -27), (80.9, 26)]), 3.6, .42, .34); c.rivets(np.array([(9, 54.), (79, 54.)]), 3.6, .42, .34)
    # 金：脸颊上一大片斜着剥落的金箔，顺着原先贴金的走势
    st = c.poly(spline([(35, -45), (37, -36), (43, -27), (50, -17), (54, -4), (58, 9), (62, 22)]), 12, False); c.g = np.maximum(c.g, .72 * np.exp(-(st / 3.4) ** 2))
    c.g = np.maximum(c.g, .55 * np.exp(-(X / 13.) ** 2 - ((Y + 37) / 5.) ** 2)); c.g = np.maximum(c.g, .42 * np.exp(-((ey - 3.5) / 2.5) ** 2) * (Y < 12))
    return c
def vesica(w=6.9, h=14., n=72): q = (h * h - w * w) / (2 * w); t = np.linspace(1, -1, n) * math.asin(h / (q + w)); return np.stack([(q + w) * np.cos(t) - q, 31.5 + (q + w) * np.sin(t)], 1)
def interp_np(t, x): return np.array([interp(t[0], t[1], float(v)) for v in np.ravel(x)], F).reshape(np.shape(x))
def at(P, u): L = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; return np.array([np.interp(u * L[-1], L, P[:, 0]), np.interp(u * L[-1], L, P[:, 1])])

EAR = [(-5.4, -27.5, 1), (-3, -8), (-1, 15, 1), (10, 20.5), (26, 27.5), (47, 40, 1), (44.5, 24), (39.5, 10), (31, 1.5), (28.6, -8), (27, -16.5, 1), (13.5, -20.5, 1), (12.6, -24.6, 1), (-5.4, -27.5)]
def ear_chart():
    c = Chart(-6, 52, -32, 44); P = spline(EAR[:-1], closed=True); d = c.poly(P, 30); c.o = d
    k = ss_(-3.3, -3.9, d); c.h -= k * 1.9; c.g = np.maximum(c.g, (1 - k) * .74); e = ss_(.4, .15, np.abs(d + .55)); c.f += e * .35; c.g = np.maximum(c.g, e)
    e = ss_(.3, .1, np.abs(d + 2.9)); c.f += e * .3; c.g = np.maximum(c.g, e)
    for L, w in (([(1, 1.), (6.2, 8.4), (10.4, 15.4), (33.4, 25.2), (30.6, 7.6), (12.4, 1.6), (14.6, 11.6), (24.4, 15.2), (22.9, 10.4), (18.2, 8.6)], 2.7), ([(-1, -13.6), (7.4, -11.6), (6.4, -18.4), (12.6, -16.8), (14.4, -7.6), (25, -4.6)], 2.6)):
        q = c.poly(np.array(L, float), 12, False); k = ss_(w * .5 + .3, w * .5 - .15, q); c.h += k * 1.75; c.g = np.maximum(c.g, k * .72); e = ss_(.36, .12, np.abs(q - w * .5 + .35)); c.f += e * .25; c.g = np.maximum(c.g, e * .95)
    c.rivets(P[10:62] * .0 + inset(P, 1.75)[10:62], 3.4, .4, .32); c.rivets(inset(P, 1.75)[84:150], 3.4, .4, .32)
    return c
def inset(P, r): t = np.roll(P, -1, 0) - np.roll(P, 1, 0); n = np.stack([-t[:, 1], t[:, 0]], 1); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9; s = np.sign(np.sum((P - P.mean(0)) * n, 1).mean()); return P - n * s * r

# ---------- 三维 ----------
WY = np.array([-47., -40, -30, -18, -5, 12, 35, 50, 60]); WV = np.array([32., 33.2, 35., 37.4, 40., 40.6, 40.8, 40., 39.2]); WB = np.array([34., 35., 36.6, 38.6, 40.2, 40.6, 40.8, 40., 39.2])   # 前脸半宽、后沿半宽
ZY = np.array([-46., -37, -29.5, -22, -12, 0, 14, 28, 42, 60]); ZV = np.array([3.4, 3.8, .8, 2.4, .2, -1.4, -.8, .4, -.9, -6.5]); CY = np.array([-46., -36, -22, -10, 4, 60]); CV = np.array([.0075, .0078, .0082, .0060, .0042, .0042])
NY = np.array([-17., -14., -10, -3, 4, 11, 16, 20]); NR = np.array([69.6, 71.8, 72.6, 70.6, 65.4, 59.6, 54.6, 50.6]); NF = np.array([1.0, 1.9, 3.0, 4.2, 4.4, 4.0, 3.8, 3.6]); NB = np.array([11.4, 11.6, 11.4, 9.8, 8.2, 7.2, 6.6, 5.8])
EC = (0., 31.5, 38.9); ER = (11., 17.)            # 竖眼：中心、横半径、竖半径
PU = (21.2, 10.8, 5.9, 80.)                    # 纵目：x y 半径 端面 z
NP = (6., 50.6, 47.6); ND = (.2063, .5570, .8045)   # 钉根与钉的方向（朝外）
JAWP = (-21., 10.)                             # 颌轴 y z
PHI = math.radians(33); EO = (36.6, 0., 13.)      # 耳板朝外后偏的角、根部
@njit(fastmath=True)
def samp(H, x0, y0, d, x, y):  # 双三次 B 样条太糊，用 Catmull-Rom
    ny, nx = H.shape; u, v = (x - x0) / d, (y - y0) / d; i, j = int(math.floor(u)), int(math.floor(v)); fu, fv = u - i, v - j; s = 0.
    wx = (-.5 * fu + fu * fu - .5 * fu ** 3, 1 - 2.5 * fu * fu + 1.5 * fu ** 3, .5 * fu + 2 * fu * fu - 1.5 * fu ** 3, -.5 * fu * fu + .5 * fu ** 3)
    wy = (-.5 * fv + fv * fv - .5 * fv ** 3, 1 - 2.5 * fv * fv + 1.5 * fv ** 3, .5 * fv + 2 * fv * fv - 1.5 * fv ** 3, -.5 * fv * fv + .5 * fv ** 3)
    for a in range(4):
        q = min(max(j + a - 1, 0), ny - 1); r = 0.
        for b in range(4): r += wx[b] * H[q, min(abs(i + b - 1) if x0 == 0. else max(i + b - 1, 0), nx - 1)]
        s += wy[a] * r
    return s
@njit(fastmath=True)
def body(x, y, z):  # 圆角方筒：返回 (距离, a)
    k = ss(8., 44., z); s = (interp(WY, WV, y) * k + interp(WY, WB, y) * (1 - k)) / BX; X = abs(x) / s; X0 = min(X, 30.); Z = z - interp(ZY, ZV, y) * (1. - ss(10., 34., X)) + interp(CY, CV, y) * X0 * X0
    if X > A1 and Z > FZ - R: dx, dz = X - A1, Z - FZ + R; l = math.sqrt(dx * dx + dz * dz); return l - R, A1 + R * math.atan2(dx, dz)
    if Z - FZ > X - BX: return Z - FZ, min(X, A1)
    return X - BX, A2 + min(FZ - R - Z, 60.)
@njit(fastmath=True)
def nose(x, y, z):
    X = abs(x); yy = min(max(y, -17.), 20.); r, f, b = interp(NY, NR, yy), interp(NY, NF, yy), interp(NY, NB, yy); f *= .62
    ex, ez = b - f, 46. - r; l = math.hypot(ex, ez); side = ((X - f) * -ez + (z - r) * ex) / l       # 两片侧面夹一条平脊
    d = smax(side, (z - r + .05 * X * X) * .8, .95); d = smax(d, y - 21., 3.); under = -16.4 + (71.5 - z) * .36; d = smax(d, under - y, 1.6)
    vx, vy, vz = (X - 7.6) / 6.1, (y + 7.8 + (z - 55.) * .12) / 5.6, (z - 55.) / 11.; t = math.sqrt(vx * vx + vy * vy + vz * vz); w = (t - 1.) * 5.6; w = smax(w, -11.6 + (62. - z) * .05 - y, 1.2)
    d = smin(d, w, 3.4)
    h = math.sqrt(((X - 6.1 - (62. - z) * .1) / 2.5) ** 2 + ((y + 13.) / 4.4) ** 2 + ((z - 58.5) / 5.4) ** 2); return smax(d, -(h - 1.) * 2.5, .6)
@njit(fastmath=True)
def pupil(x, y, z):  # 圆柱瞳：略朝外、朝下；箍两道环，端面有一圈凹线
    X = abs(x) - PU[0]; k = z - 45.; X -= k * .035; Y = y - PU[1] + k * .02; r = math.sqrt(X * X + Y * Y); rr = PU[2]
    rr += .55 * ss(52.6, 52.2, z) + .5 * ss(56.9, 57.2, z) * ss(59.4, 59.1, z) + .55 * ss(76.2, 76.5, z) - .12 * ss(79.2, 79.9, z)
    e = PU[3] - .55 * ss(5.4, 5.1, r) + .35 * ss(3.4, 3.2, r) * 1. - .25 * ss(1.2, 1.0, r); a, b = r - rr, z - e
    return smax(smax(a, b, .8), 30. - z, .5)
@njit(fastmath=True)
def ear(x, y, z, EH, EOd, fine):
    X = abs(x) - EO[0]; Z = z - EO[2]; u = X * math.cos(PHI) - Z * math.sin(PHI); n = X * math.sin(PHI) + Z * math.cos(PHI); v = y + 0.
    n += u * u * .0042 if u > 0 else 0.
    if u < -5.9 or u > 51.9 or v < -31.9 or v > 43.9: return max(max(-5.9 - u, u - 51.9), max(max(-31.9 - v, v - 43.9), abs(n) - 2.)) + 1.
    o = samp(EOd, -6., -32., .025, u, v); h = samp(EH, -6., -32., .025, u, v); f = n - 1.9 - h; bk = -n - 1.7 + 1.2 * ss(-2.2, -3.4, o)
    return smax(smax(f, bk, .3), o, .7)
@njit(fastmath=True, inline='always')
def rbox(x, z, bx, bz, r): a, b = abs(x) - bx + r, z - bz + r; return math.hypot(max(a, 0.), max(b, 0.)) + min(max(a, b), 0.) - r
@njit(fastmath=True)
def upper(x, y, z, H, EH, EOd, CR):
    d, a = body(x, y, z); d0 = d; d -= samp(H, 0., -50., .025, min(a, 85.9), y)
    if z > 26. and y > 5.: d += samp(CR, -45., 5., .025, x, y)
    top = 56.8 - .0032 * x * x - max(0., 26. - z) * .10; d = smax(d, y - top - (samp(CR, -45., 5., .025, x, 60. + z) if y > 48. else 0.), 1.1)
    d = max(d, 3.5 - z + max(0., -y - 10) * 0.)
    d = smin(d, nose(x, y, z), 1.6)
    ex = x; ey = (y - EC[1]) * ER[0] / ER[1]; ez = z - EC[2]; e = math.sqrt(ex * ex + ey * ey + ez * ez)
    d = smax(d, -(e - 13.), .3); vq = (14. * 14. - 6.9 * 6.9) / 13.8; va = math.hypot(abs(x) + vq, y - EC[1]) - vq - 6.9; d = smax(d, -max(va, 36. - z), .35)                                         # 眼球坑
    nx, ny, nz = x - NP[0], y - NP[1], z - NP[2]; q = nx * ND[0] + ny * ND[1] + nz * ND[2]; r = math.sqrt(max(nx * nx + ny * ny + nz * nz - q * q, 0.)); d = smin(d, max(abs(r - 3.7) - .9, abs(q) - 1.7 - .5 * math.sin(math.atan2(ny, nx) * 5.)), 1.2); d = smax(d, -max(r - 2.75, -5. - q), .3)
    d = smin(d, pupil(x, y, z), .5); d = min(d, ear(x, y, z, EH, EOd, 0))
    s = interp(SEAM[0], SEAM[1], a); q = s + .22 - y
    d = smax(d, q, .5)
    # 口腔：唇后挖空
    m = max(rbox(x, z, 29., 44.2, 13.), max(y + 7.5 + .009 * x * x, 5. - z)); m = max(m, d0 + 5.4) if z > 8. else m; d = max(d, -m)
    hx = abs(x) - 35.; hy, hz = y - JAWP[0], z - JAWP[1]; r = math.hypot(hy, hz); k = 41.6 + .9 * ss(4.6, 4.3, r) - .7 * ss(3.5, 3.3, r) + 1.3 * ss(2.2, 1.6, r)    # 颌轴的圆轴头
    d = min(d, smax(r - 5.4, abs(x) - k, .5) if abs(x) > 30 else 9.)
    return d
@njit(fastmath=True)
def jaw(x, y, z, H):
    d, a = body(x, y, z); d0 = d; d -= samp(H, 0., -50., .025, min(a, 85.9), y)
    bot = BOT + RISE * ss(40., 4., z) ** 1.15; d = smax(d, bot - y, 1.3); s = interp(SEAM[0], SEAM[1], a); d = smax(d, y - s + .22, .5); d = max(d, 5.5 - z)
    m = max(rbox(x, z, 28., 43.4, 13.), max(-38.5 + 12.5 * ss(40., 4., z) + .012 * x * x - y, 7. - z)); m = max(m, d0 + 5.4) if z > 8. else m; d = max(d, -m)
    hy, hz = y - JAWP[0], z - JAWP[1]; r = math.hypot(hy, hz); return max(d, 6.0 - r)
@njit(fastmath=True)
def lid(x, y, z, side):  # 眼皮：椭球壳的一半，绕竖轴转开
    x *= side; ey = (y - EC[1]) * ER[0] / ER[1]; ez = z - EC[2]; e = math.sqrt(x * x + ey * ey + ez * ez); th = math.atan2(x, ez) * 57.2958; rr = math.hypot(x, ez)
    w = rr * th / 57.3; t = 12.5 + .5 * ss(1.15, .8, w) - .22 * math.exp(-((w - 1.6) / .16) ** 2)    # 金口沿、一道细槽
    d = max(e - t, 11.45 - e); return smax(d, -x, .35) if ez > 0 else max(d, max(-x, -ez - 5.))
@njit(fastmath=True)
def eyeball(x, y, z): ey = (y - EC[1]) * ER[0] / ER[1]; return math.sqrt(x * x + ey * ey + (z - EC[2]) ** 2) - 11.

def cracks(seed=5):  # 钉子打进去时崩开的裂：x -45..45, y 5..58
    rng = np.random.default_rng(seed); c = Chart(-45, 45, 5, 58); c.x0 = -45
    def go(p, a, L, w, dep):
        P = [np.array(p, float)]; n = int(L / 1.1)
        for i in range(n):
            a += rng.normal(0, .42); a -= .25 * math.sin(a - a0); P.append(P[-1] + 1.1 * np.array([math.cos(a), math.sin(a)]))
            if dep < 2 and rng.random() < .16: go(P[-1], a + rng.choice([-1, 1]) * rng.uniform(.5, 1.1), (L - i * 1.1) * .55, w * (1 - i / n) * .8, dep + 1)
        P = np.array(P); L_ = np.linspace(1, .12, len(P) - 1)
        for i in range(len(P) - 1): o, d = c.win(P[i:i + 2], 1.2); ww = w * L_[i]; c.h[o] = np.maximum(c.h[o], .75 * min(1, ww * 3) * ss_(ww, ww * .35, d))
    for a0, L, w in ((.35, 26, .34), (-.5, 17, .3), (1.2, 7, .3), (2.35, 9, .3), (3.35, 24, .36), (-1.25, 12, .22), (2.95, 14, .24)): go((NP[0] + 3.4 * math.cos(a0), NP[1] + 3.4 * math.sin(a0)), a0, L, w, 0)
    return c

@njit(fastmath=True)
def goldf(part, x, y, z, G, EG):  # 每个位置原先贴了多少金
    if part >= 2: ez = z - EC[2]; w = math.hypot(x, ez) * math.atan2(abs(x), ez); return .95 * ss(1.35, 1.1, w) + .30
    X = abs(x)
    if part == 0:
        if z > 49. and nose(x, y, z) < .25: return max(.95 * ss(6.2, 2.6, X) * ss(19., 13., y), .62 * ss(-7., -11., y) + .3 * ss(.5, .9, ss(4., 9., X)) * .4)
        if z > 46. and pupil(x, y, z) < .3: return .97 if z > PU[3] - 2.2 else .85 if 56.9 < z < 59.4 else .22
        if X > 36.:
            Xx = X - EO[0]; Z = z - EO[2]; u = Xx * math.cos(PHI) - Z * math.sin(PHI); n = Xx * math.sin(PHI) + Z * math.cos(PHI) + (u * u * .0042 if u > 0 else 0.)
            if u > 1.2 and abs(n) < 5.: return samp(EG, -6., -32., .025, u, y) if n > -.6 else .2
            r = math.hypot(y - JAWP[0], z - JAWP[1])
            if r < 5.8 and X > 38.: return .8 if r > 3.6 or r < 2. else .3
    if y > 54.6 - .0032 * x * x - max(0., 26. - z) * .10 and body(x, y, z)[0] < -1.: return samp(EG, -6., -32., .025, X - 6., 46. + z)
    d, a = body(x, y, z)
    if part == 1 and y < BOT + RISE * ss(40., 4., z) ** 1.15 + .7 and d < -1.2: return .08    # 下颌底面没贴过金
    return samp(G, 0., -50., .025, min(a, 85.9), y)

@njit(parallel=True, fastmath=True)
def depth(P):
    o = np.empty(len(P), F)
    for i in prange(len(P)): o[i] = body(float(P[i, 0]), float(P[i, 1]), float(P[i, 2]))[0]
    return o

def topchart(K, E):  # 头顶：中脊、角座的箍、回纹板、包边。浮雕接在裂纹图下面（y'=60+z），金接在耳图下面（46+z）
    c = Chart(0, 45, 0, 54); X, Z = c.X, c.Y; z = Z + .0042 * X * X; qx, qz = X - 22., z - 27.; o = np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - 17.
    g = lambda m: np.maximum(c.g, m, out=c.g); b = lambda q, w, s=.3: ss_(w + s, w - s, np.abs(q))
    e = b(o + 3.1, .75); c.h += e * .8; g(e * .8); e = b(o + 5.0, .22, .14); c.f += e * .4; g(e * .85)                                     # 沿边两道棱
    r = np.hypot(X - 20.5, Z - 17.); e = b(r - 10.2, 1.0); c.h += e * 1.5; g(e * .7); e = b(r - 12.6, .35, .2); c.h += e * .7; g(e * .9); c.h -= .5 * ss_(9.2, 8.6, r)
    for i in range(18): a = i / 18 * 6.283; c.rivets(np.array([(20.5 + 10.2 * math.cos(a) - .01, 17 + 10.2 * math.sin(a)), (20.5 + 10.2 * math.cos(a) + .01, 17 + 10.2 * math.sin(a))]), 9, .42, .4)
    st = .5 + .5 * np.cos(np.clip(((Z + 1.) % 4.6) / 4.6, 0, 1) * 6.283); sp = ss_(2.9, 1.7, X); c.h += sp * (1.5 + .7 * (1 - st) - .30 * np.abs(X)) * ss_(43, 40, z); g(sp * (.35 + .5 * ss_(.55, .9, 1 - st))); e = b(X - 3.7, .28, .15); c.h += e * .6 * ss_(43, 40, z); g(e * .85)   # 中脊一节一节
    free = ss_(12.9, 13.4, r)
    e = b(np.abs(X - 20.5 - (Z - 17) * .0) , .45) * ss_(-5.5, -6, o) * free; c.h += e * .7; g(e * .5); e = b(Z - 17., .45) * free * ss_(-5.5, -6, o) * ss_(3.9, 4.3, X); c.h += e * .7; g(e * .5)                       # 十字筋
    for i in range(7): q = Z - 4 - i * 4.6 + (X - 4) * .75; e = b(q, .42, .2) * ss_(3.9, 4.3, X) * ss_(8.2, 7.6, X) * free * ss_(-7, -7.6, o); c.h += e * .6; g(e * .7)
    a = np.arctan2(Z - 17, X - 20.5); e = b(np.sin(a * 12) * r / 12, .3, .2) * free * ss_(16.4, 15.8, r) * ss_(-6.4, -7, o) * ss_(3.9, 4.3, X) * ss_(31, 30, z); c.h += e * .5; g(e * .6)
    for i in range(12): z0 = 3. + i * 2.4; c.rivets(np.array([(34.3, z0), (34.32, z0)]), 9, .5, .5)
    for Q, m, k in (([(5, 32.4), (19.4, 32.4), (19.4, 38), (5, 38.6)], 0, 2), ([(21.9, 32.4), (28.4, 30.8), (27.2, 34.8), (21.9, 36.9)], 1, 1)): c.panel(np.array(Q, float), k, 1, 2 if k > 1 else 1, w=.7, h=.4, gold=.7, flip=m)
    H = np.concatenate([c.h[:, :0:-1], c.h], 1); Hf = np.concatenate([c.f[:, :0:-1], c.f], 1); n = int(round(55 / .025)); w = K.h.shape[1]; Z0 = np.zeros((n + c.ny, w), F); Z0[:K.h.shape[0]] = K.h; Zf = np.zeros_like(Z0); m = min(w, H.shape[1]); Z0[n:, 1:m + 1] = H[:, :w - 1]; Zf[n:, 1:m + 1] = Hf[:, :w - 1]; K.h, K.f = Z0, Zf
    n = int(round(78 / .025)); G = np.zeros((n + c.ny, E.g.shape[1]), F); G[:E.g.shape[0]] = E.g; G[n:, :c.nx] = c.g[:, :G.shape[1]]; E.g = G; return c
