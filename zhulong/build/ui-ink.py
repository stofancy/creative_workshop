# 把字体轮廓还原成一笔一笔的毛笔字：抽骨架→认笔画→每个像素得到(沿笔 s, 横笔 t)→按笔毛方向长出飞白、枯笔、溅墨。
# 产物 assets/font-ink-<名>.webp（无损）：上半 RGB = 墨、落笔时刻、到边距离；下半 RGB = 浓淡、笔毛纹、糊开的墨（眼下没用上；溅墨已经并进墨和时刻）。另有 font-ink.json 记尺寸。
import numpy as np, json, sys, os
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ni
from scipy.spatial import cKDTree
from scipy.interpolate import splprep, splev
from skimage.morphology import skeletonize
F = os.environ.get('ZLF', 'build/fonts') + '/'
LJ, MS = F + 'liujianmaocao/LiuJianMaoCao-Regular.ttf', F + 'mashanzheng/MaShanZheng-Regular.ttf'
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
N8 = [(-1, 0), (0, 1), (1, 0), (0, -1), (-1, 1), (1, 1), (1, -1), (-1, -1)]
def mask(font, ch, S, pad):
    f = ImageFont.truetype(font, S); b = f.getbbox(ch); w, h = b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad
    im = Image.new('L', (w, h)); ImageDraw.Draw(im).text((pad - b[0], pad - b[1]), ch, font=f, fill=255); return np.asarray(im) > 127
def segs(sk, dist):
    P = {tuple(p) for p in np.argwhere(sk)}
    nb = lambda p: [q for q in ((p[0] + a, p[1] + b) for a, b in N8) if q in P]
    # 对角邻居若已被直角邻居连着就不算，避免假岔口
    def nbs(p):
        n = nb(p); o = [q for q in n if q[0] == p[0] or q[1] == p[1]]
        return o + [q for q in n if q not in o and not any(abs(q[0] - r[0]) + abs(q[1] - r[1]) == 1 for r in o)]
    node = {p for p in P if len(nbs(p)) != 2}; out, seen = [], set()
    for p in node:
        for q in nbs(p):
            if (p, q) in seen: continue
            path = [p, q]; seen.add((p, q))
            while path[-1] not in node:
                n = [r for r in nbs(path[-1]) if r != path[-2]]
                if not n: break
                path.append(n[0])
            seen.add((path[-1], path[-2])); out.append(path)
    rest = P - node - {q for s in out for q in s}
    while rest:  # 封闭的圈
        p = next(iter(rest)); path = [p]; rest.discard(p)
        while True:
            n = [r for r in nbs(path[-1]) if r in rest]
            if not n: break
            path.append(n[0]); rest.discard(n[0])
        if len(path) > 20: out.append(path + [path[0]])
    return out
def strokes(m, S):
    dist = ni.distance_transform_edt(m); sk = skeletonize(m); sg = segs(sk, dist); R = max(3., S * .012)
    ends = lambda sg: [(s[0], s[-1]) for s in sg]
    # 近处的岔口并成一个
    def clusters(sg):
        pts = [e for a in ends(sg) for e in a]; A = np.array(pts, float); lab = -np.ones(len(A), int); k = 0
        for i in range(len(A)):
            if lab[i] < 0:
                st = [i]; lab[i] = k
                while st:
                    j = st.pop(); 
                    for u in np.where((lab < 0) & (np.hypot(*(A - A[j]).T) < max(R, dist[pts[j]] * .55)))[0]: lab[u] = k; st.append(u)
                k += 1
        return lab.reshape(-1, 2), k
    for _ in range(3):  # 剪掉比笔画还短的毛刺
        lab, k = clusters(sg); c = np.bincount(lab.ravel(), minlength=k); keep = []
        for s, (a, b) in zip(sg, lab):
            L = len(s)
            if a == b and L < 2.2 * dist[s[0]]: continue
            free = (c[a] == 1) or (c[b] == 1); j = s[-1] if c[a] == 1 else s[0]
            if free and not (c[a] == 1 and c[b] == 1) and L < 1.25 * dist[j]: continue
            keep.append(s)
        if len(keep) == len(sg): break
        sg = keep
    lab, k = clusters(sg)
    def tang(s, e):
        q = np.array(s if e == 0 else s[::-1], float); n = min(len(q) - 1, int(S * .05)); a = min(n // 3, int(S * .012)); v = q[a] - q[n]; return v / (np.hypot(*v) + 1e-9)
    link = {}
    for c in range(k):
        L = [(i, e) for i in range(len(sg)) for e in (0, 1) if lab[i][e] == c]
        pr = sorted((tang(sg[a[0]], a[1]) @ tang(sg[b[0]], b[1]), a, b) for x, a in enumerate(L) for b in L[x + 1:] if a[0] != b[0])
        for d, a, b in pr:
            if d < -.55 and a not in link and b not in link: link[a] = b; link[b] = a
    used, out = set(), []
    for i in list(range(len(sg))):
        if i in used: continue
        a = (i, 0); st = {i}
        while a in link and link[a][0] not in st: n = link[a]; a = (n[0], 1 - n[1]); st.add(n[0])
        path, cur = [], a
        while True:
            used.add(cur[0]); s = sg[cur[0]]; path += s if cur[1] == 0 else s[::-1]; nx = (cur[0], 1 - cur[1])
            if nx in link and link[nx][0] not in used: cur = link[nx]
            else: break
        out.append(np.array(path, float)[:, ::-1])  # x,y
    return out, dist
if __name__ == '__main__' and sys.argv[1] == 'skel':
    font, txt = {'LJ': LJ, 'MS': MS}[sys.argv[2]], sys.argv[3]; ims = []
    for ch in txt:
        S = 700; m = mask(font, ch, S, 40); st, d = strokes(m, S); im = Image.fromarray(np.where(m[..., None], [70, 78, 96], [12, 16, 26]).astype(np.uint8)); dr = ImageDraw.Draw(im); rng = np.random.default_rng(3)
        for i, p in enumerate(st):
            c = tuple(int(v) for v in rng.integers(110, 255, 3)); dr.line([tuple(q) for q in p], fill=c, width=5); dr.ellipse([*(p[0] - 8), *(p[0] + 8)], fill=c); dr.text(tuple(p[len(p) // 5] + [6, -20]), str(i), font=ImageFont.truetype(MS, 50), fill=c)
        ims.append(im)
    W = sum(i.width for i in ims); o = Image.new('RGB', (W, max(i.height for i in ims))); x = 0
    for i in ims: o.paste(i, (x, 0)); x += i.width
    o.save('/tmp/zl-ui/skel.png')
def noise(shape, sig, rng):  # 均匀分布 0..1 的各向异性噪声
    a = ni.gaussian_filter(rng.standard_normal(shape), sig, mode='wrap'); r = np.empty(a.size); r[a.ravel().argsort()] = np.linspace(0, 1, a.size); return r.reshape(shape)
def smooth(p, S, step=1.5):
    p = np.asarray(p, float); d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; keep = np.r_[True, np.diff(d) > 1e-6]; p, d = p[keep], d[keep]
    if len(p) > 60: p = np.stack([np.interp(np.linspace(0, d[-1], max(6, int(d[-1] / (S * .03)))), d, c) for c in p.T], 1)
    k = min(3, len(p) - 1); tck, _ = splprep(p.T, s=len(p) * (S * .003) ** 2, k=k); L = np.hypot(*np.diff(np.array(splev(np.linspace(0, 1, 400), tck)), axis=1)).sum()
    return np.stack(splev(np.linspace(0, 1, max(8, int(L / step))), tck), 1)
def paint(m, st, S, seed=1, bold=.004, dry=1., splash=1., opts={}):
    """m 轮廓；st 按笔顺排的中心线；返回 墨、时刻、边距、浓淡、纹"""
    H, W = m.shape; rng = np.random.default_rng(seed); u = S / 700.
    din, dout = ni.distance_transform_edt(m), ni.distance_transform_edt(~m); sdf = din - dout + bold * S
    grain = noise((H, W), .8 * u, rng) * .5 + noise((H, W), 2.6 * u, rng) * .5; blot = noise((H, W), 26 * u, rng)
    ink = np.zeros((H, W)); tim = np.full((H, W), 9.); den = np.zeros((H, W)); tex = np.zeros((H, W)); yy, xx = np.mgrid[:H, :W]; xy = np.c_[xx.ravel(), yy.ravel()]
    lens = [np.hypot(*np.diff(smooth(p, S), axis=0).T).sum() for p in st]; tot = sum(l ** .75 for l in lens) * 1.18; clock = 0.; near = np.full((H, W), 1e9); own = []
    C = []
    for p in st:
        c = smooth(p, S); ix = np.clip(c.round().astype(int), 0, [W - 1, H - 1]); w = din[ix[:, 1], ix[:, 0]]; n = len(w); k = max(3, int(S * .09 / 1.5) | 1)
        w = ni.minimum_filter1d(ni.median_filter(w, k, mode='nearest'), max(1, k // 3)); w = ni.gaussian_filter1d(np.maximum(w, S * .008), k / 4, mode='nearest') * 1.08
        # 两头伸到轮廓外
        a, b = c[0] - c[min(n - 1, 12)], c[-1] - c[max(0, n - 13)]; a /= np.hypot(*a) + 1e-9; b /= np.hypot(*b) + 1e-9; ea, eb = w[0] * 1.6, w[-1] * 1.6 + S * .07
        na, nb = int(ea / 1.5), int(eb / 1.5)
        c = np.r_[c[0] + a * np.arange(na, 0, -1)[:, None] * 1.5, c, c[-1] + b * np.arange(1, nb + 1)[:, None] * 1.5]; w = np.r_[np.full(na, w[0]), w, np.full(nb, w[-1])]; C.append((c, w, na, n, nb))
    for c, w, *_ in C:  # 每像素到最近笔画的归一距离
        d, _i = cKDTree(c).query(xy, distance_upper_bound=S * .16); g = np.where(np.isfinite(d), d / w[np.minimum(_i, len(w) - 1)], 1e9).reshape(H, W); own.append(g); near = np.minimum(near, g)
    for k, (c, w, na, n, nb) in enumerate(C):
        o = opts.get(k, {}); d, i = cKDTree(c).query(xy, distance_upper_bound=S * .16); ok = np.isfinite(d); i = np.minimum(i, len(c) - 1); g = np.gradient(c, axis=0); g /= np.hypot(*g.T)[:, None] + 1e-9
        v = xy - c[i]; t = (g[i, 0] * v[:, 1] - g[i, 1] * v[:, 0]) / w[i]; s = (i - na) * 1.5 + (g[i] * v).sum(1); L = n * 1.5; T = t.reshape(H, W); SS = s.reshape(H, W); ok = ok.reshape(H, W)
        # 笔毛：横向很细、纵向很长
        nt, ns = 300, max(64, int((L + S * .2) / (2.2 * u))); br = noise((nt, ns), (1.5, 17), rng) * .62 + noise((nt, ns), (4.5, 40), rng) * .38; r = br.ravel().argsort(); q = np.empty(br.size); q[r] = np.linspace(0, 1, br.size); br = q.reshape(br.shape)
        B = ni.map_coordinates(br, [np.clip((T.ravel() * .5 + .5) * .92 + .04, 0, 1) * (nt - 1), np.clip((SS.ravel() + S * .08) / (2.2 * u), 0, ns - 1)], order=1).reshape(H, W)
        x = np.clip(SS / L, 0, 1); long = sm(.12, .7, L / S)
        D = o.get('dry', long) * dry; d0, d1 = o.get('at', (.25, .8)); side = o.get('side', rng.choice([-1, 1]))
        dr = D * (sm(d0, d0 + .25, x) * (1 - .75 * sm(d1, 1., x)) * .54 + .04) * (1 + .62 * T * side) + D * .16 * sm(.55, 1., np.abs(T))
        dr = dr * (.65 + .7 * blot)
        body = near >= own[k] - .35  # 这一笔管的像素（交叉处两笔都画）
        e = sdf + (B - .5) * 7 * u * (.35 + dr * 2.2) + (grain - .5) * 2.6 * u
        over = np.maximum(np.maximum(-SS - w[0] * .5, SS - L - w[-1] * .5), 0) / w[i].reshape(H, W); cap = np.hypot(over, np.clip(np.abs(T), 0, 1.6) * (over > 0)) + (B - .5) * .35  # 笔头笔尾收圆
        a = sm(-1.1, 1.1, e / u * 1.0) * body * ok * sm(1.12, .92, cap) * (np.abs(T) < 1.9)
        fb = sm(-.09, .09, B + (grain - .5) * .55 - dr * 1.28 + .16 * (1 - dr) - .02)
        a = a * (1 - (1 - fb) * sm(.02, .12, dr))
        # 枯尾：笔锋提起后几根毛继续扫
        tl = o.get('tail', .0) * S
        if tl > 0:
            z = np.clip((SS - L + w[-1] * .2) / tl, 0, 1.2); a2 = (SS > L - w[-1] * .6) * ok * sm(1.02, .9, np.abs(T) / (1 - .35 * np.clip(z, 0, 1))) * sm(-.08, .08, B + (grain - .5) * .5 - .42 - z * .62) * (z < 1); a = np.maximum(a, a2)
        t0 = clock; dt = lens[k] ** .75 / tot; clock += dt * 1.0 + .18 / 1.18 / len(st); tt = np.clip(t0 + dt * np.clip(SS / L, -.02, 1.1), 0, 1)
        take = a > .02; tim = np.where(ok & (own[k] < 2.2) & ((tim > 8) | (take & (tt < tim))), np.minimum(tim, tt), tim)
        dk = .62 + .2 * (B - .5) + .30 * sm(.2, .0, x) + .28 * sm(.82, 1., x) - .35 * dr + .2 * (blot - .5) + .16 * sm(.55, .98, np.abs(T)) * (1 - dr)
        den = np.where(a > ink, dk, den); tex = np.where(a > ink, B, tex); ink = 1 - (1 - ink) * (1 - a)
        # 溅墨：顺着笔势飞出去的点
        if splash > 0 and o.get('spl', long > .5):
            for _ in range(int(o.get('spl', 7) if not isinstance(o.get('spl', 7), bool) else 7)):
                f = rng.uniform(.35, 1.02); j = int(na + f * (n - 1)); z = c[j] + np.array([-g[j, 1], g[j, 0]]) * rng.choice([-1, 1]) * w[j] * rng.uniform(1.25, 3.2) + g[j] * rng.uniform(0, .06) * S; r = S * .0011 * rng.pareto(1.7) * splash + S * .0011; r = min(r, S * .0075); el = rng.uniform(1, 2.2)
                X, Y = xx - z[0], yy - z[1]; p1, p2 = X * g[j, 0] + Y * g[j, 1], -X * g[j, 1] + Y * g[j, 0]; q = np.hypot(p1 / el, p2) + (grain - .5) * r * .5; b = sm(r + .8, r - .8, q); ink = np.maximum(ink, b * .95); den = np.where(b > .1, .7, den); tim = np.where(q < r * 3, np.minimum(1, t0 + dt * f + .015), tim)
    far = tim > 8; idx = ni.distance_transform_edt(far, return_distances=False, return_indices=True); tim = tim[tuple(idx)]; tim = ni.gaussian_filter(tim, 1.2 * u)
    ed = ni.distance_transform_edt(ink < .4) - ni.distance_transform_edt(ink >= .4); return ink, tim, ed / S, np.clip(den, 0, 1), tex
# 标题「燭龍」：坐标取自骨架图（字号 700 的拼图，显示缩放 1.0166）
def title():
    K = 1594 / 1568; S = 1500; k = S / 700; pad = 40
    A = [[(116, 312), (128, 360), (150, 405), (174, 434)], [(282, 294), (320, 298), (333, 330), (310, 370), (270, 398), (214, 386)], [(170, 193), (200, 208), (216, 250), (219, 310), (212, 386), (208, 440), (222, 490), (232, 545), (242, 596), (258, 606), (292, 588), (322, 543), (352, 474)],
         [(427, 46), (432, 100), (430, 170), (427, 230), (430, 270), (446, 302)], [(440, 115), (470, 88), (510, 70), (540, 85), (551, 140), (549, 220), (532, 270), (505, 303), (470, 308)],
         [(470, 308), (450, 350), (418, 410), (414, 440), (440, 440), (520, 412), (572, 406), (620, 412), (655, 445), (672, 510), (660, 575), (620, 620), (560, 650), (505, 661), (460, 652), (413, 630)], [(354, 537), (390, 568), (450, 573), (500, 556), (538, 535), (545, 512), (533, 492)], [(480, 474), (462, 495), (460, 550), (468, 610), (460, 655)]]
    B = [[(1038, 97), (1068, 122), (1086, 155), (1098, 188)], [(855, 366), (900, 388), (945, 365), (1040, 290), (1110, 250), (1136, 250), (1132, 280), (1080, 360), (1034, 425), (1040, 450), (1080, 455), (1108, 462), (1130, 510), (1125, 570), (1095, 630), (1060, 646), (1030, 610), (1028, 560), (1050, 500), (1086, 462)],
         [(1086, 462), (1108, 458), (1180, 395), (1255, 345), (1320, 305), (1370, 290), (1412, 294)], [(1245, 43), (1275, 60), (1287, 100), (1284, 160), (1268, 250), (1256, 310), (1260, 338), (1280, 364), (1315, 377), (1325, 408), (1300, 480), (1272, 550), (1268, 590), (1285, 635), (1330, 658), (1395, 659), (1450, 635), (1490, 590), (1496, 560), (1483, 495)], [(1393, 144), (1418, 154), (1438, 174), (1455, 186)]]
    w0 = mask(LJ, '烛', 700, pad).shape[1]; out = []
    for ch, P, ox, op in (('烛', A, 0, {0: dict(dry=.35), 1: dict(dry=.5), 2: dict(dry=.8, at=(.15, .75), tail=.03), 3: dict(dry=.5), 4: dict(dry=.75, at=(.2, .8)), 5: dict(dry=1.0, at=(.3, .86), tail=.05, spl=16, side=-1), 6: dict(dry=.8, at=(.2, .8), tail=.02), 7: dict(dry=.6)}),
                          ('龙', B, w0, {0: dict(dry=.3), 1: dict(dry=.8, at=(.08, .9), spl=8), 2: dict(dry=.9, at=(.2, .9), tail=.07, spl=8), 3: dict(dry=.95, at=(.12, .86), tail=.05, spl=18, side=1), 4: dict(dry=.35)})):
        f = ImageFont.truetype(LJ, S); m0 = mask(LJ, ch, 700, pad); m = np.asarray(Image.fromarray(mask(LJ, ch, S, int(pad * k)))); q = 130; m = np.pad(m, q)
        sx, sy = (m.shape[1] - 2 * q) / m0.shape[1], (m.shape[0] - 2 * q) / m0.shape[0]; st = [np.array([((x * K - ox) * sx + q, y * K * sy + q) for x, y in p]) for p in P]
        if ch == '烛':  # 掏空「目」，留给光
            cx, cy = (491 * K) * sx + q, 190 * K * sy + q; hy, hx = 108 * k, 43 * k; yy, xx = np.mgrid[:m.shape[0], :m.shape[1]]; m = m & ~(np.abs(xx - cx) < hx * (1 - np.clip(np.abs(yy - cy) / hy, 0, 1) ** 2.4)); eye = (cx, cy)
        out.append(paint(m, st, S, seed=11 if ch == '烛' else 7, bold=.006 if ch == '烛' else .0105, opts=op)); print(ch, m.shape)
    a, b = out; dx, dy = int(a[0].shape[1] * .715), int(S * .2); W, H = dx + b[0].shape[1], max(a[0].shape[0], dy + b[0].shape[0]); r = []
    def put(i, fill, f): z = np.full((H, W), fill, float); h, w = a[i].shape; z[:h, :w] = a[i]; h, w = b[i].shape; z[dy:dy + h, dx:dx + w] = f(z[dy:dy + h, dx:dx + w], b[i]); return z
    r = [put(0, 0, np.maximum), None, None, put(3, 0, np.maximum), put(4, 0, np.maximum)]
    # 时刻：两字接着写；归属看谁近
    ea, eb = np.full((H, W), 9.), np.full((H, W), 9.); h, w = a[2].shape; ea[:h, :w] = a[2]; h, w = b[2].shape; eb[dy:dy + h, dx:dx + w] = b[2]
    ta, tb = np.zeros((H, W)), np.zeros((H, W)); h, w = a[1].shape; ta[:h, :w] = a[1] * .56; h, w = b[1].shape; tb[dy:dy + h, dx:dx + w] = .5 + b[1] * .5; r[1] = np.where(ea < eb, ta, tb); ed = np.minimum(ea, eb); ed[ed > 8] = .5; r[2] = ed
    return r, eye, W, H
def save(name, r, W, H, w, meta):
    h = round(H * w / W / 2) * 2; rs = lambda a: np.asarray(Image.fromarray(np.asarray(a, np.float32)).resize((w, h), Image.LANCZOS)); ink, tim, ed, den, tex = [rs(x) for x in r]
    t = np.stack([ink, tim, .5 - ed * 5, ], -1); b = np.stack([den, tex, rs(ni.gaussian_filter(r[0], W * .012))], -1); im = (np.clip(np.r_[t, b], 0, 1) * 255 + .5).astype(np.uint8); Image.fromarray(im).save(f'assets/font-ink-{name}.webp', lossless=True, quality=60, method=5)
    meta[name] = {**meta.get(name, {}), "w": w, "h": h}; print(name, w, h, os.path.getsize(f'assets/font-ink-{name}.webp') // 1024, 'KB')
def meta(): 
    try: return json.load(open('assets/font-ink.json'))
    except FileNotFoundError: return {}
if __name__ == '__main__' and sys.argv[1] == 'title':
    r, eye, W, H = title(); M = meta(); M['title'] = dict(eye=[eye[0] / W, eye[1] / H, 100 * 1500 / 700 / H]); save('title', r, W, H, 2048, M); json.dump(M, open('assets/font-ink.json', 'w'))
    a = np.clip(r[0], 0, 1)[..., None]; d = (.45 + .55 * r[3])[..., None]; Image.fromarray(((1 - a) * [12, 16, 28] + a * d * [240, 232, 210]).astype(np.uint8)).resize((1600, int(1600 * H / W)), Image.LANCZOS).save('/tmp/zl-ui/title.png')
def order(st):  # 大致笔顺：先上后下、先左后右；每笔从左上起
    o = [p if (p[0] @ [1, .9] <= p[-1] @ [1, .9]) else p[::-1] for p in st]; return sorted(o, key=lambda p: p[0] @ [.55, 1])
def dots(m, st):  # 太圆的点抽不出骨架，会整块消失（「避」右边那一点）：沿它的长轴补一小笔
    lab, n = ni.label(m, np.ones((3, 3))); hit = {int(lab[int(y), int(x)]) for p in st for x, y in p}
    for i in set(range(1, n + 1)) - hit: q = np.argwhere(lab == i)[:, ::-1].astype(float); c = q.mean(0); e, v = np.linalg.eigh(np.cov((q - c).T)); a = v[:, 1] * (1 if v[:, 1] @ [1, .9] > 0 else -1); st.append(c + a * np.linspace(-1, 1, 8)[:, None] * np.sqrt(e[1]))
    return st
def glyph(font, ch, S, seed, **k):
    m = np.pad(mask(font, ch, S, 0), int(S * .13)); st, _ = strokes(m, S); return paint(m, order(dots(m, [p for p in st if len(p) > S * .02])), S, seed=seed, **k)
def word(txt, S, seed, vert=True, gap=.0, font=MS, bold=.001, dry=.62, sizes=None):
    g = [glyph(font, c, int(S * (sizes[i] if sizes else 1)), seed + i, bold=bold, dry=dry[i] if isinstance(dry, tuple) else dry) for i, c in enumerate(txt)]; n = len(g); step = [int(x[0].shape[0 if vert else 1] - S * (.26 - gap)) for x in g]
    W = max(x[0].shape[1] for x in g) if vert else sum(step) + int(S * .26) + 4; H = sum(step) + int(S * .26) + 4 if vert else max(x[0].shape[0] for x in g); f = [np.zeros((H, W)), np.zeros((H, W)), np.full((H, W), 9.), np.zeros((H, W)), np.zeros((H, W))]; p = 0
    for i, x in enumerate(g):
        h, w = x[0].shape; X, Y = ((W - w) // 2, p) if vert else (p, (H - h) // 2); sl = np.s_[Y:Y + h, X:X + w]; p += step[i]
        for j in (0, 3, 4): f[j][sl] = np.maximum(f[j][sl], x[j])
        near = x[2] < f[2][sl]; f[1][sl] = np.where(near, i / n * .92 + x[1] * (1 / n), f[1][sl]); f[2][sl] = np.where(near, x[2], f[2][sl])
    f[2][f[2] > 8] = .5; return f, W, H
if __name__ == '__main__' and sys.argv[1] == 'words':
    M = meta(); sh = []
    for i, (n, t, S, w, v) in enumerate([('ch1', '长夜', 760, 512, 1), ('ch2', '拔钉', 760, 512, 1), ('ch3', '睁眼', 760, 512, 1), ('ch4', '天亮', 760, 512, 1), ('fail', '剑尽', 900, 768, 1), ('end', '天亮了', 900, 640, 1), ('bi', '避', 560, 256, 1), ('safe', '安', 560, 192, 1), ('slip', '闪', 560, 192, 1), ('parry', '返', 560, 192, 1), ('snap', '断', 560, 192, 1), ('ult', '归', 560, 192, 1), ('cut', '斩', 560, 192, 1), ('blink', '瞑', 900, 640, 1)]):
        if len(sys.argv) > 2 and n not in sys.argv[2].split(','): continue
        r, W, H = word(t, S, 31 + i * 7, bool(v), dry={'bi': .35, 'safe': .5, 'slip': .5, 'parry': .5, 'snap': .5, 'ult': .55, 'cut': .5, 'blink': .66, 'fail': (.9, 1.5)}.get(n, .66)); save(n, r, W, H, w, M); a = r[0] * (.45 + .55 * r[3]); im = Image.fromarray((12 + a * 225).astype(np.uint8)); sh.append(im.resize((int(im.width * 620 / im.height), 620) if v else (int(620 * im.width / im.height * .5), 310)))
    # 数字：一条 10 格透明图
    c = 160; h = 240; st = np.zeros((h, c * 10)); 
    for d in range(10):
        r = glyph(LJ, str(d), 620, 90 + d, bold=.021, dry=.5, splash=0); a = r[0] * (.62 + .38 * r[3]); k = h / 760; im = Image.fromarray((a * 255).clip(0, 255).astype(np.uint8)); im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS); b = np.asarray(im) / 255.; x = d * c + (c - b.shape[1]) // 2; y = h - b.shape[0]
        y = max(0, y // 2); ys, xs = max(0, -y), max(0, d * c - x); hh, ww = min(h - y, b.shape[0]), min(c - max(0, x - d * c), b.shape[1] - xs); st[y:y + hh, x + xs:x + xs + ww] = b[:hh, xs:xs + ww]; M.setdefault('num', {})[str(d)] = round(im.width / h, 3)
    L = np.full((h, c * 10, 4), 255, np.uint8); L[..., 3] = (st * 255).clip(0, 255); Image.fromarray(L).save('assets/font-ink-num.webp', lossless=True, exact=True); sh.append(Image.fromarray((12 + st * 225).astype(np.uint8)))
    json.dump(M, open('assets/font-ink.json', 'w')); W = sum(i.width for i in sh[:-1]); o = Image.new('L', (max(W, 1700), 1200), 12); x = 0
    for i in sh[:-1]: o.paste(i, (x, 0)); x += i.width
    o.paste(sh[-1], (0, 950)); o.save('/tmp/zl-ui/words.png')
