# 双角、镇龙钉、铁链
import numpy as np, math
from numba import njit, prange
from head_sdf import vn, fbm, voro, ss, smin, smax, NP, ND, _h
F = np.float32
def frames(P):  # 平行移动标架，沿枝条不打扭
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; n = np.cross(T[0], [0, 0, 1.]); n /= np.linalg.norm(n); N = [n]
    for i in range(1, len(P)): n = N[-1] - T[i] * (N[-1] @ T[i]); N.append(n / np.linalg.norm(n))
    return T, np.array(N)
def cr(p, n):
    p = np.array(p, float); q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); o = []
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False): o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(o + [p[-1]])
# 每枝：控制点 x y z 半径。角先向外后，再一根根向上挑
def horn(broken=False):
    main = [(20, 50, 17, 7.0), (24.5, 60, 13, 6.3), (33, 68, 7, 5.5), (45, 73, 0, 5.0), (57, 78, -7, 4.5), (67, 87, -13, 3.9), (74, 99, -17, 3.1), (82, 109, -23, 2.2), (92, 116, -31, 1.2), (102, 121, -38, .25)]
    B = [main, [(30, 65, 9.5, 3.6), (34, 73, 14, 2.9), (35.5, 82, 17, 2.2), (33.5, 91, 17, 1.3), (30, 98, 14, .2)],
        [(46, 73.5, -.5, 3.6), (48, 84, 1.5, 3.1), (46.5, 95, 1.5, 2.6), (48.5, 107, -3, 2.0), (54, 117, -9, 1.2), (58, 125, -12, .2)], [(47.2, 98, .5, 1.9), (42, 104, 4.5, 1.5), (39.5, 111, 6, .9), (39.5, 118, 4.5, .15)],
        [(60, 80, -8.5, 3.0), (69, 80, -4, 2.6), (79, 84, -1, 2.0), (87, 91, -1.5, 1.2), (92, 99, -4, .2)],
        [(73, 97, -16.5, 2.5), (71, 107, -17, 2.1), (72.5, 117, -20, 1.5), (77, 126, -25, .8), (80, 132, -29, .15)], [(27, 62.5, 11, 3.), (20, 66.5, 9, 2.2), (15.5, 73, 6, 1.3), (14, 80, 3.5, .2)]]
    if broken: B[1] = B[1][:3]; B[4] = [(60, 80, -8.5, 3.0), (68, 81, -5, 2.6), (77, 88, -5, 1.9), (82, 97, -8, 1.1), (84, 106, -12, .2)]
    S, off = [], 0.
    for k, b in enumerate(B):
        b = np.array(b, float); o0 = np.array([20, 50, 17.]); b[:, :3] = o0 + (b[:, :3] - o0) * (1.26, 1.22, 1.3); b[:, 3] *= 1.02; c = cr(b, 8); P, R = c[:, :3], np.maximum(c[:, 3], .12); T, N = frames(P); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        cut = 1. if broken and k == 1 else 0.
        for i in range(len(P) - 1): S.append([*P[i], R[i], *P[i + 1], R[i + 1], *N[i], L[i], *N[i + 1], L[i + 1], k, cut if i == len(P) - 2 else 0.])
    return np.array(S)
@njit(fastmath=True)
def hornf(S, x, y, z, fine):  # 返回距离；fine 时带树皮样的纵沟
    d = 1e9; bd = 1e9; last = -1.; cur = 1e9; bi, bt = 0, 0.
    for i in range(len(S)):
        s = S[i]; ax, ay, az = s[0], s[1], s[2]; ex, ey, ez = s[4] - ax, s[5] - ay, s[6] - az; wx, wy, wz = x - ax, y - ay, z - az
        t = (wx * ex + wy * ey + wz * ez) / (ex * ex + ey * ey + ez * ez); t = 0. if t < 0 else 1. if t > 1 else t
        q = math.sqrt((wx - ex * t) ** 2 + (wy - ey * t) ** 2 + (wz - ez * t) ** 2) - (s[3] + (s[7] - s[3]) * t)
        if s[16] != last: d = smin(d, cur, 3.2) if cur < 1e8 else d; cur = 1e9; last = s[16]
        cur = min(cur, q)
        if q < bd: bd = q; bi = i; bt = t
    d = smin(d, cur, 3.2)
    if d > 2.5: return d
    s = S[bi]; t = bt; r = s[3] + (s[7] - s[3]) * t; L = s[11] + (s[15] - s[11]) * t
    tx, ty, tz = s[4] - s[0], s[5] - s[1], s[6] - s[2]; l = math.sqrt(tx * tx + ty * ty + tz * tz); tx /= l; ty /= l; tz /= l
    nx, ny, nz = s[8] + (s[12] - s[8]) * t, s[9] + (s[13] - s[9]) * t, s[10] + (s[14] - s[10]) * t; bx, by, bz = ty * nz - tz * ny, tz * nx - tx * nz, tx * ny - ty * nx
    px, py, pz = x - s[0] - tx * l * t, y - s[1] - ty * l * t, z - s[2] - tz * l * t; a = math.atan2(px * bx + py * by + pz * bz, px * nx + py * ny + pz * nz) + L * .018 * (1 if s[16] % 2 == 0 else -1) + s[16] * 2.
    ca, sa = math.cos(a), math.sin(a); k = min(r / 3., 1.6); w = fbm(ca * 1.1, sa * 1.1, L * .05 + s[16] * 7., 2) - .5
    g = fbm(ca * 2.9 * k + w * 2, sa * 2.9 * k + w, L * .055 + 3. * s[16], 3); g = 1. - abs(g * 2. - 1.) * 2.; g = max(g, 0.)          # 脊状纵沟
    amp = min(r * .16, .62); h = -g * g * amp + (fbm(x * .16, y * .16, z * .16, 3) - .5) * min(r * .5, 1.7)
    if s[16] == 0.: 
        h += 1.5 * math.exp(-((L - 7.4) / 1.5) ** 2) * (.72 + .5 * abs(math.sin(a * 5.5 + math.sin(a * 2.) * .8))) + .8 * math.exp(-((L - 11.6) / .8) ** 2) * (.6 + .5 * abs(math.sin(a * 7.)))   # 角根的花盘
    kn, _, c = voro(x * .3, y * .3, z * .3); h += (.55 * max(0., .42 - kn) * 2. if c > .74 else 0.) * min(r * .3, 1.)
    if fine:
        g2 = fbm(ca * 9. * k, sa * 9. * k, L * .22 + s[16] * 5., 3); h -= max(0., 1. - abs(g2 * 2. - 1.) * 3.) * min(r * .05, .16); h += (fbm(x * 1.7, y * 1.7, z * 1.7, 3) - .5) * .12
        rg = math.sin(L * 2.4 + fbm(ca * 2., sa * 2., L * .3, 2) * 7.); h -= max(0., rg - .75) * .18 * ss(2.6, 1.4, r)
    if s[17] > 0.: tt = (px + tx * l * t) * tx + (py + ty * l * t) * ty + (pz + tz * l * t) * tz; d = max(d, tt - l * .5 - fbm(x * .8, y * .8, z * .8, 2) * 2.2 + 1.4)
    return d - h
# ---------- 钉：局部坐标 (u, v, t)，t 沿钉身朝外，0 在额面 ----------
NAX = np.array(ND) / np.linalg.norm(ND); NU = np.cross([0, 1., 0], NAX); NU /= np.linalg.norm(NU); NV = np.cross(NAX, NU)
RD = .0125  # 刻文图每格多少米
TEXT = ('敕鎮鐘山之神', '閉其目為永夜', '八釘貫其脊骨', '一釘封其天眼', '日月不得復明', '風雨不得復謁', '後世敢拔此者', '身與燭龍同滅'); SEAL = '敕鎮燭龍永不得視'  # 钉身八面、钉帽八面，自右向左读
def carve(ch, w, h, dep, rng):  # 一个字的阴文：V 形刀口，深浅随笔画粗细；边上崩口，局部磨浅。w h 是图上的宽高
    from PIL import Image, ImageDraw, ImageFont; from scipy.ndimage import distance_transform_edt as edt, gaussian_filter as gf; import os
    ft = ImageFont.truetype(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts/yujiboku/YujiBoku.ttf'), 512); im = Image.new('L', (700, 700)); ImageDraw.Draw(im).text((90, 60), ch, font=ft, fill=255); b = im.getbbox(); k = max(b[2] - b[0], b[3] - b[1]); mx, my = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
    kx, ky = k * .37 + (b[2] - b[0]) * .13, k * .30 + (b[3] - b[1]) * .20; m = np.asarray(im.crop((int(mx - kx), int(my - ky), int(mx + kx), int(my + ky))).resize((int(w / RD), int(h / RD)), Image.LANCZOS), F)[::-1] / 255  # 扁字、窄字往方里撑一点
    m = np.pad(m, 8); nz = gf(rng.normal(size=m.shape), 2.2); nz /= nz.std(); wr = gf(rng.normal(size=m.shape), 22); wr /= wr.std(); e = (edt(m > .5) - edt(m <= .5)) * RD + nz * .006 - np.maximum(np.abs(nz) - 1.7, 0) * .03; return (dep * (1 - np.exp(-np.maximum(e + .012, 0) / .055)) * (1 - .5 * ss_(.7, 1.9, wr))).astype(F)
def ss_(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def runes(seed=3):  # x 0..16 绕身八面（钉身与钉帽侧面共用纵轴 t）；x 16..25 是钉帽顶面的符阵
    from head_sdf import Chart
    rng = np.random.default_rng(seed); c = Chart(0, 25, -7, 23, RD); L = lambda P, w=.23: c.line(P, w, .3, .07, 1, .6)
    def put(q, x, y): i, j = int(round((x - c.x0) / RD)) - q.shape[1] // 2, int(round((y - c.y0) / RD)) - q.shape[0] // 2; i0 = max(-i, 0); o = c.f[j:j + q.shape[0], i + i0:i + q.shape[1]]; np.maximum(o, q[:, i0:i0 + o.shape[1]], out=o)
    for i in range(8):  # 面心在 x=2i+1；角度往右涨，字往左排
        for j, ch in enumerate(TEXT[-i % 8]): put(carve(ch, 1.70, 2.22, .36, rng), i * 2 + 1., 11.75 - 2.62 * j)
        put(carve(SEAL[-i % 8], 1.44, 2.36, .46, rng), i * 2 + 1., 19.15)
        for s in (-1, 1): L([(i * 2 + 1. + s * .955, -2.7), (i * 2 + 1. + s * .955, 13.1)], .05)  # 碑上的界栏
    ox, oy = 20.5, -2.5; t = np.linspace(0, 6.2832, 60)
    for R, w in ((3.3, .17), (2.17, .13), (1.24, .15)): L(np.stack([ox + R * np.cos(t), oy + R * np.sin(t)], 1), w)
    for i, b in enumerate((0b111, 0b011, 0b010, 0b001, 0b000, 0b100, 0b101, 0b110)):  # 先天八卦，乾在上，顺时针；高位是初爻，靠圆心
        a = math.pi / 2 - i * math.pi / 4; n, m = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)]); at = lambda r, k: tuple(np.array([ox, oy]) + n * r + m * k)
        for k in range(3):
            r = 2.42 + .29 * k; h = .56 + .07 * k
            if b >> (2 - k) & 1: L([at(r, -h), at(r, h)], .165)
            else: L([at(r, -h), at(r, -.15)], .165); L([at(r, .15), at(r, h)], .165)
        a -= math.pi / 8; n, m = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)]); L([at(2.36, 0), at(3.12, 0)], .1)
    for i in range(10):  # 内圈云雷纹：一圈方螺旋
        a = i / 10 * 6.2832; n, m = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)]); at = lambda x, y: tuple(np.array([ox, oy]) + n * (1.71 + y) + m * x * (1 + y * .35))
        L([at(.42, -.30), at(-.36, -.30), at(-.36, .30), at(.30, .30), at(.30, -.08), at(-.10, -.08), at(-.10, .10)], .105)
    q = np.linspace(-.95, .95, 24); e = .42 * (1 - (q / .95) ** 2); L(np.stack([ox + e, oy + q], 1), .13); L(np.stack([ox - e, oy + q], 1), .13); L([(ox, oy - .5), (ox, oy + .5)], .16); return c  # 正中一只竖眼
@njit(fastmath=True)
def link(x, y, z, L, W, r):  # 链环，长轴 x，环面 xy
    a = max(abs(x) - L, 0.); q = math.sqrt(a * a + y * y) - W if abs(x) > L else abs(y) - W; return math.sqrt(q * q + z * z) - r
@njit(fastmath=True)
def octa(u, v): a, b = abs(u), abs(v); return max(max(a, b), (a + b) * .70711)
@njit(fastmath=True)
def runem(u, v, t, RN):  # 刻文深度（米），烘焙时也当发光遮罩
    r = math.sqrt(u * u + v * v); j = int((t + 7.) / RD); ca, sa = math.cos(.35), math.sin(.35); hu, hv = u * ca - v * sa, u * sa + v * ca
    if t > 20.5 and r < 3.5: return RN[min(max(int((hv + 4.5) / RD), 0), RN.shape[0] - 1), 1280 + min(max(int((hu + 4.5) / RD), 0), 719)]
    if 17.9 < t < 20.4 and r > 2.9: a = math.atan2(hv, hu)
    elif -3.2 < t < 13.2 and r < 2.8: a = math.atan2(v, u)
    else: return 0.
    return RN[min(j, RN.shape[0] - 1), int((a / 6.283185 + 1.0625) % 1. * 1280) % 1280]
@njit(fastmath=True)
def nailf(u, v, t, RN, LK, fine):
    a = math.atan2(v, u); r = math.sqrt(u * u + v * v); R0 = 2.2 + .012 * t - (max(0., -t - 2.6) * .42)
    d = smax(octa(u, v) - R0, t - 17.6, .3); d = max(d, -7. - t)
    d = smin(d, max(octa(u, v) - 2.75, abs(t - 14.3) - .5), .18); d = smin(d, max(octa(u, v) - 2.95, abs(t - 16.3) - .75), .3)
    # 锻打的钉帽：八边削角，侧面收腰，顶面微凸
    k = t - 19.15; ca, sa = math.cos(.35), math.sin(.35); hu, hv = u * ca - v * sa, u * sa + v * ca; o = octa(hu, hv); hd = max(o - 4.1, abs(k) - 1.95 + .022 * r * r * (1 if k > 0 else 0)); hd = max(hd, (o + abs(k)) * .7071 - 3.86)
    p, q, c = voro(u * .55 + 7, v * .55, t * .55); hd += (fbm(u * .5, v * .5, t * .5 + 5, 3) - .5) * .30 - max(0., .5 - p) * .22; d = smin(d, hd, .25)
    d += (fbm(u * .5 + 3, v * .5, t * .5, 3) - .5) * .22
    if fine: d += runem(u, v, t, RN) * .8 + (fbm(u * 2.3, v * 2.3, t * 2.3, 3) - .5) * .10
    for i in range(len(LK)):
        q = LK[i]; x, y, z = u - q[0], v - q[1], t - q[2]
        if x * x + y * y + z * z < 9.: d = min(d, link(x * q[3] + y * q[4] + z * q[5], x * q[6] + y * q[7] + z * q[8], x * q[9] + y * q[10] + z * q[11], .95, .72, .36))
    return d
@njit(parallel=True, fastmath=True)
def nailmask(P, RN, C):  # 符文遮罩、裂纹（与碎块的分界吻合，1=正在缝上）
    a = np.empty(len(P), F); b = np.empty(len(P), F)
    for i in prange(len(P)):
        x, y, z = float(P[i, 0]), float(P[i, 1]), float(P[i, 2]); a[i] = min(runem(x, y, z, RN) / .40, 1.); m = 9.; k = 0
        jx = (vn(x * .7, y * .7, z * .7) - .5) * 1.1; X, Y = x + jx, y - jx
        for c in range(len(C)):
            d = (X - C[c, 0]) ** 2 + (Y - C[c, 1]) ** 2 + (z - C[c, 2]) ** 2
            if c == 0 or d < m: m = d; k = c
        b[i] = max(0., 1. + cellf(C, k, x, y, z) / .32)
    return a, b
def wrap():  # 绕两圈半的链，环面一正一侧
    o = []; R = 3.05; n = 25
    for i in range(n):
        a = i * 2 * math.pi / 10.2 + 1.2; t = 10.9 - i * .19 + .35 * math.sin(i * .7); X = np.array([-math.sin(a), math.cos(a), -.19 / 1.9]); X /= np.linalg.norm(X); O = np.array([math.cos(a), math.sin(a), 0]); Z = np.cross(X, O); w = .35 + (i % 2) * math.pi / 2; Y = O * math.sin(w) + Z * math.cos(w); o.append([R * math.cos(a), R * math.sin(a), t, *X, *Y, *np.cross(X, Y)])
    return np.array(o, float)
def fracture(n=54, seed=8):  # 碎块中心
    rng = np.random.default_rng(seed); t = np.r_[rng.uniform(-6, 17, n - 16), rng.uniform(17, 21.3, 16)]; r = np.where(t > 17, 3.6, 1.9) * np.sqrt(rng.random(n)); a = rng.random(n) * 6.283; return np.stack([r * np.cos(a), r * np.sin(a), t], 1)
@njit(parallel=True, fastmath=True)
def gridh(S, o0, o1, o2, d, nx, ny, nz):  # 先粗后细，远处直接跳
    o = np.full((nx, ny, nz), F(5.), F); B = 8
    for bi in prange((nx + B - 1) // B):
        for bj in range((ny + B - 1) // B):
            for bk in range((nz + B - 1) // B):
                c = (B * .5) * d; q = hornf(S, o0 + bi * B * d + c, o1 + bj * B * d + c, o2 + bk * B * d + c, 0)
                if abs(q) > B * d * .9 + 2.6:
                    if q < 0: o[bi * B:bi * B + B, bj * B:bj * B + B, bk * B:bk * B + B] = -5.
                    continue
                for i in range(bi * B, min(bi * B + B, nx)):
                    for j in range(bj * B, min(bj * B + B, ny)):
                        for k in range(bk * B, min(bk * B + B, nz)): o[i, j, k] = hornf(S, o0 + i * d, o1 + j * d, o2 + k * d, 0)
    return o
@njit(parallel=True, fastmath=True)
def gridn(RN, LK, C, cell, o0, o1, o2, d, nx, ny, nz):  # 钉（局部坐标），cell>=0 时只要那一块
    o = np.empty((nx, ny, nz), F)
    for i in prange(nx):
        for j in range(ny):
            for k in range(nz):
                x, y, z = o0 + i * d, o1 + j * d, o2 + k * d; q = nailf(x, y, z, RN, LK, 0)
                if cell >= 0 and q < 1.: q = max(q, cellf(C, cell, x, y, z))
                o[i, j, k] = q
    return o
@njit(fastmath=True)
def cellf(C, c, x, y, z):
    m = -1e9; ax, ay, az = C[c]; jx = (vn(x * .7, y * .7, z * .7) - .5) * 1.1; x += jx; y -= jx
    for i in range(len(C)):
        if i == c: continue
        dx, dy, dz = C[i, 0] - ax, C[i, 1] - ay, C[i, 2] - az; l = math.sqrt(dx * dx + dy * dy + dz * dz); m = max(m, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / l - l * .5)
    return m
@njit(parallel=True, fastmath=True)
def projh(kind, S, RN, LK, P, it, eps, fine):  # kind 0 角，1 钉（局部坐标）
    n = len(P); Q = np.empty((n, 3), F); N = np.empty((n, 3), F)
    for i in prange(n):
        x, y, z = float(P[i, 0]), float(P[i, 1]), float(P[i, 2]); gx = gy = gz = 0.
        for k in range(it + 1):
            e = .06 if k < it else eps; fi = fine if k == it else 0
            gx = q(kind, S, RN, LK, x + e, y, z, fi) - q(kind, S, RN, LK, x - e, y, z, fi); gy = q(kind, S, RN, LK, x, y + e, z, fi) - q(kind, S, RN, LK, x, y - e, z, fi); gz = q(kind, S, RN, LK, x, y, z + e, fi) - q(kind, S, RN, LK, x, y, z - e, fi)
            if k == it: break
            v = q(kind, S, RN, LK, x, y, z, 0) / ((gx * gx + gy * gy + gz * gz) / (4 * e * e) + 1e-3) / (2 * e); l = .2 / (2 * e); v = max(-l, min(l, v)); x -= gx * v; y -= gy * v; z -= gz * v
        l = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9; Q[i, 0] = x; Q[i, 1] = y; Q[i, 2] = z; N[i, 0] = gx / l; N[i, 1] = gy / l; N[i, 2] = gz / l
    return Q, N
@njit(fastmath=True)
def q(kind, S, RN, LK, x, y, z, fine): return hornf(S, x, y, z, fine) if kind == 0 else nailf(x, y, z, RN, LK, fine)
def hornmesh(S, d=.3):
    from skimage.measure import marching_cubes
    a = np.array([6., 44, -62]); b = np.array([128., 154, 28]); n = ((b - a) / d).astype(int) + 1; v, t, _, _ = marching_cubes(gridh(S, *a, d, *n), 0.); return (v * d + a).astype(F), t.astype(np.int32)
def nailmesh(RN, LK, C, cell=-1, d=.11):
    from skimage.measure import marching_cubes
    if cell < 0: a, b = np.array([-5.2, -5.2, -7.4]), np.array([5.2, 5.2, 22.4])
    else: a, b = np.maximum(C[cell] - 4.6, [-5.2, -5.2, -7.4]), np.minimum(C[cell] + 4.6, [5.2, 5.2, 22.4])
    n = ((b - a) / d).astype(int) + 1; g = gridn(RN, LK, C, cell, *a, d, *n); v, t, _, _ = marching_cubes(np.pad(g, 1, constant_values=5.), 0.); return ((v - 1) * d + a).astype(F), t.astype(np.int32)
def toworld(P): return (np.array(NP) + P[:, :1] * NU + P[:, 1:2] * NV + P[:, 2:] * NAX).astype(F)
