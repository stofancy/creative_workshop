# 主角的头：颅骨曲线定大形，五官用位移和隐式体雕上去；再从隐式面直接烘脸部法线图。由 hero-body.py 读入，也可单独预览
H = A(0, 1.592, .012)
# 横截面：半宽、前缘、后缘随高度变化（米，相对头心）
_y = [-.125, -.1085, -.1015, -.0945, -.0868, -.0740, -.060, -.045, -.030, -.012, .006, .025, .045, .065, .085, .100, .109, .114]
def Sm(x, y, w=.0045):  # 分段曲线再抹一遍，光滑到看不出接点
    g = np.linspace(x[0] - .03, x[-1] + .03, 600); f = Pch(x, y)(np.clip(g, x[0], x[-1])); d = g[1] - g[0]; k = np.exp(-(np.arange(-30, 31) * d / w) ** 2 * .5); f = np.convolve(np.pad(f, 30, mode='edge'), k / k.sum(), 'valid'); return lambda t: np.interp(t, g, f)
S_w = Sm(_y, [.0110, .0142, .0182, .0238, .0306, .0408, .0508, .0572, .0613, .0642, .0660, .0668, .0662, .0615, .0498, .0335, .0180, .004])
S_f = Sm(_y, [.050, .066, .0775, .0850, .0878, .0864, .0862, .0868, .0866, .0858, .0856, .0874, .0870, .0790, .0600, .0380, .0180, .001])
S_b = Sm(_y, [-.03, -.035, -.038, -.041, -.044, -.050, -.058, -.068, -.078, -.0880, -.0945, -.0970, -.0940, -.0840, -.0650, -.0430, -.0230, -.006])
S_c = Pch([-.125, .04, .085, .114], [.016, .012, 0., -.003]); S_j = Sm([-.12, -.06, -.02, .004, .030, .055, .075, .088, .1], [-.02, -.042, -.057, -.067, -.0785, -.0900, -.0978, -.1000, -.1005])
def skull(q, off=0.):
    y = np.clip(q[:, 1], -.125, .1138); w, zf, zb, zc = S_w(y), S_f(y), S_b(y), S_c(y); dz = q[:, 2] - zc; D = np.where(dz > 0, zf - zc, zc - zb); w = np.maximum(w, 1e-3); D = np.maximum(D, 1e-3)
    p = np.where(dz > 0, 2.16, 2.05); k = (np.abs(q[:, 0] / w) ** p + np.abs(dz / D) ** p) ** (1 / p); r = np.hypot(q[:, 0], dz); s = r - r / np.maximum(k, 1e-6); s = s * .86
    return smax(s, q[:, 1] - .1105, .02) - off
EX, EW = .0318, .0172  # 眼心、半宽
_tl = lambda x: (x + .013) * .120 - .0018 + .9 * np.maximum(x - .004, 0) ** 2 * 6  # 眼尾上挑
almU = lambda x: .0076 * np.maximum(1 - np.abs((x + .0008) / EW) ** 2.25, 0) ** .92 + _tl(x)
almL = lambda x: -.0040 * np.maximum(1 - np.abs((x - .0028) / EW) ** 2.5, 0) + _tl(x)
# 唇线：中线、上缘（唇峰唇谷）、下缘
LW = .0192
lipM = lambda a: -.0572 - .0006 * np.exp(-(a / .0035) ** 2) + .0007 * np.exp(-((a - .0085) / .005) ** 2) - .0002 * (a / LW) ** 2 + .0010 * sst(.013, LW, a)
lipU = lambda a: lipM(a) + (.0063 - .0013 * np.exp(-(a / .0026) ** 2)) * np.maximum(1 - (a / LW) ** 1.9, 0) ** .9 + .0004 * np.exp(-((a - .0042) / .0022) ** 2)
lipL = lambda a: lipM(a) + .0006 * np.exp(-(a / .0035) ** 2) - .0084 * np.maximum(1 - (a / (LW * .95)) ** 2.7, 0) ** .66
def disp(m):  # 沿面往外的软位移：肌肉、脂肪、凹陷。m 的 x 已取绝对值
    a, y, z = m.T; g = lambda x0, y0, sx, sy: np.exp(-((a - x0) / sx) ** 2 - ((y - y0) / sy) ** 2); fr = sst(.025, .055, z)
    d = .0030 * g(.0385, -.0145, .0150, .0125) + .0018 * g(.0270, -.0240, .0130, .0130) + .0014 * g(.0380, -.0480, .0170, .0180)  # 颧、苹果肌、颊
    d += .0012 * g(.0250, .0200, .0180, .0055) - .0009 * g(0, .0300, .0100, .0100) + .0010 * g(.022, .046, .018, .014)  # 眉弓、眉间上、额结节
    d -= .0042 * g(.0150, .0030, .0070, .0080) + .0016 * g(.0300, .0100, .0150, .0060) + .0012 * g(.0300, -.0110, .0140, .0050)  # 内眼角、上眶、泪沟
    d -= .0010 * g(.0530, .0300, .0100, .0160)  # 颞窝
    d += .0044 * np.exp(-(a / .0215) ** 2.4 - ((y + .0560) / .0160) ** 2)  # 口轮匝肌
    d -= .0030 * np.exp(-(a / .0150) ** 2 - ((y + .0722) / .0055) ** 2) * .62 - .0026 * np.exp(-(a / .0120) ** 2 - ((y + .0865) / .0085) ** 2)  # 颏唇沟、下巴
    k = np.clip((-.0420 - y) / .024, 0, 1); d -= .0009 * np.exp(-((a - .0195 - .0085 * k) / .0050) ** 2) * sst(-.036, -.044, y) * sst(-.070, -.058, y)  # 法令，很淡
    d -= .0010 * g(.0222, -.0590, .0030, .0040)  # 嘴角
    return d * fr
def lips(m):
    a, y, z = m.T; M, Uu, L = lipM(a), lipU(a), lipL(a); e = np.maximum(1 - (a / LW) ** 2.2, 0) ** .5; u = np.clip((y - M) / np.maximum(Uu - M, 1e-4), -.2, 1.6); l = np.clip((M - y) / np.maximum(M - L, 1e-4), -.2, 1.6)
    up = (np.clip(u, 0, 1) ** .42 * np.clip(1 - u, 0, 1) ** .62 * 1.75) * (.0024 + .0007 * np.exp(-(a / .0032) ** 2)) * e; lo = (np.clip(l, 0, 1) ** .40 * np.clip(1 - l, 0, 1) ** .72 * 1.85) * (.0031 + .0004 * np.exp(-((a - .0050) / .0040) ** 2)) * e
    r = .00022 * np.exp(-((y - Uu - .0002) / .0009) ** 2) * e  # 唇缘一道亮棱
    c = .0022 * np.exp(-((y - M) / .00075) ** 2) * sst(LW + .0012, LW - .002, a) + .0007 * np.exp(-((y - M) / .0022) ** 2) * e
    ph = .0005 * np.exp(-((a - .0045) / .0022) ** 2) - .0006 * np.exp(-(a / .0024) ** 2); ph = ph * sst(-.0400, -.0440, y) * sst(-.0525, -.0500, y)  # 人中
    return (np.where(y > M, up, lo) + r - c + ph) * sst(.05, .07, z)
def headf(p, full=True):
    q = p - H; s = skull(q); jaw = (S_j(np.clip(q[:, 2], -.12, .1)) - q[:, 1]) * .86; s = smax(s, jaw, .020); m = q.copy(); m[:, 0] = a = np.abs(q[:, 0]); s = s - disp(m)
    # 鼻：鼻根收、鼻背直、鼻头小而圆，鼻翼薄
    s = smin(s, cone(q, A(0, -.0020, .0800), A(0, -.0290, .0885), .0060, .0082), .010)
    s = smin(s, cone(q, A(0, .0125, .0828), A(0, -.0120, .0930), .0030, .0031), .0085); s = smin(s, cone(q, A(0, -.0110, .0930), A(0, -.0275, .1012), .0031, .0040), .0085)
    s = smin(s, sph(q, A(0, -.0288, .1008), .0050), .0080); s = smin(s, sph(m, A(.0024, -.0292, .1002), .0040), .004)
    s = smin(s, ell(m, A(.0076, -.0312, .0905), (.0042, .0047, .0076)), .0060); s = smin(s, cone(q, A(0, -.0325, .1000), A(0, -.0390, .0895), .0033, .0036), .0045)
    s = smax(s, -cone(m, A(.0129, -.0290, .0905), A(.0118, -.0370, .0890), .0007, .0005), .0028)  # 鼻翼沟
    s = smax(s, -ell(m, A(.0047, -.0368, .0935), (.0023, .0018, .0040)), .0022)  # 鼻孔
    s = s - lips(m)
    # 眼：眼球放大放平，眼皮贴着它，内外角不露洞；上睑一道折，下睑一条卧蚕
    s0 = s; e = m - A(EX - .001, .0003, .0600); bal = np.linalg.norm(e, axis=-1) - .0190; dx = a - EX; yu, yl = almU(dx), almL(dx); y = m[:, 1]; wx = sst(.0215, .0130, np.abs(dx - .001))
    lt = .00135 + (.0010 * np.exp(-((y - yu - .0048) / .0022) ** 2) - .0007 * np.exp(-((y - yu - .0024 - .0006 * sst(-.012, .012, dx)) / .00065) ** 2) + .0009 * np.exp(-((y - yl + .0030) / .0016) ** 2)) * wx
    lid = bal - lt; al = np.maximum(np.maximum(y - yu, yl - y) * .8, (np.abs(dx) - EW) * .9)
    lid = smax(lid, np.linalg.norm((m - A(EX, .0005, .077)) / A(1.25, 1., 1.), axis=-1) - .0165, .005); lid = smax(lid, -al, .0008); s = smin(s, lid, .0045); s = np.where(q[:, 2] > .05, smax(s, -np.maximum(al, -(s0 + .0042)) - .0003, .0008), s); s = np.minimum(s, np.where(m[:, 2] > .055, bal, 9))
    s = smin(s, ell(m, A(EX - EW - .0002, -.0026, .0735), (.0020, .0014, .0020)), .0012)  # 泪阜
    # 耳
    R = np.array([[np.cos(.26), 0, np.sin(.26)], [0, 1, 0], [-np.sin(.26), 0, np.cos(.26)]]); eq = m - A(.0668, -.012, -.010)
    er = ell(eq, A(.004, .004, 0), (.0062, .0285, .0170), R); er = smax(er, -ell(eq, A(.0125, .006, .003), (.0068, .0185, .0100), R), .003); er = smin(er, cone(eq, A(.0055, .010, -.006), A(.0050, -.008, -.004), .0022, .0026), .003); er = smin(er, ell(eq, A(.0045, -.006, .0095), (.0026, .0050, .0032)), .003); er = smin(er, ell(eq, A(.002, -.0235, .004), (.0045, .0085, .0075)), .006); s = smin(s, er, .006)
    # 颈：两条胸锁乳突肌、喉部微起
    s = smin(s, cone(q, A(0, -.050, -.020), A(0, -.215, -.036), .0355, .0400), .022); s = smin(s, cone(m, A(.040, -.045, -.022), A(.010, -.196, .010), .0065, .0075), .024); s = smin(s, ell(q, A(0, -.150, .012), (.0100, .0150, .0080)), .024)
    return s

# ---------- 脸部贴图：正面投影 x∈±.085, y∈[-.12,.09]。hero-face.webp 颜色+湿处（.95 眼 .45 唇），hero-facen.webp 头空间法线 xy + 细处遮蔽 ----------
Wt, Ht = 1024, 1264
def face_surface(hl=None):  # 每个像素沿 -z 找到脸面；左右对称只算一半
    from scipy.ndimage import zoom; from concurrent.futures import ThreadPoolExecutor as TP
    def run(fn, P):  # 分块并行
        o = np.empty(len(P)); go = lambda s: o.__setitem__(slice(s, s + 20000), fn(P[s:s + 20000])); list(TP(6).map(go, range(0, len(P), 20000))); return o
    x = (np.arange(Wt // 2) + .5) / Wt * .17; y = .09 - (np.arange(Ht) + .5) / Ht * .21; xs, ys_ = x[2::4], y[2::4]; X, Y = np.meshgrid(xs, ys_); P = np.stack([X.ravel(), Y.ravel(), np.full(X.size, .112)], 1) + H; al = np.ones(len(P), bool)
    for _ in range(70): d = np.where(al, run(headf, P), 0); P[:, 2] -= np.clip(d, -.003, .02) * .8; al &= P[:, 2] > H[2] - .03
    Z = zoom((P[:, 2] - H[2]).reshape(X.shape), 4, order=1)[:Ht, :Wt // 2]; Z = np.maximum(Z, -.03); X, Y = np.meshgrid(x, y); P = np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1) + H
    for _ in range(9): P[:, 2] -= np.clip(run(headf, P), -.0015, .0015) * .8
    e = 2.2e-4; o = np.eye(3) * e; N = nz(np.stack([run(headf, P + o[k]) - run(headf, P - o[k]) for k in range(3)], -1)); return X, Y, (P[:, 2] - H[2]).reshape(X.shape), N.reshape(*X.shape, 3)
def paint(hline):
    from PIL import ImageDraw; from scipy.ndimage import gaussian_filter as gf
    r = np.random.default_rng(5); Xh, Yh, Zh, Nh = face_surface(); X = np.concatenate([-Xh[:, ::-1], Xh], 1); Y = np.concatenate([Yh, Yh], 1); Z = np.concatenate([Zh[:, ::-1], Zh], 1); N = np.concatenate([Nh[:, ::-1] * A(-1, 1, 1), Nh], 1); a = np.abs(X); px = .17 / Wt
    G = lambda x0, y0, sx, sy: np.exp(-((a - x0) / sx) ** 2 - ((Y - y0) / sy) ** 2); fn = lambda s: (lambda q: q / q.std())(gf(r.normal(size=(Ht, Wt)), s, mode='wrap'))
    # 细处遮蔽：比四周低的地方暗
    cav = np.clip(1 - sum(k * np.clip(gf(Z, s) - Z, 0, None) / s / px for s, k in ((3, .55), (8, .55), (20, .5))), 0, 1); cav = gf(cav, .8)
    # 纹理起伏：唇纹、极浅的皮纹
    dx = a - EX; yu, yl = almU(dx), almL(dx); M, Uu, L = lipM(a), lipU(a), lipL(a); lip = sst(-.0006, .0007, Uu - Y) * sst(-.0006, .0008, Y - L) * sst(LW + .0004, LW - .0010, a)
    lu = np.clip((Y - M) / np.maximum(np.where(Y > M, Uu - M, M - L), 1e-4), -1, 1); w = X + .0009 * gf(r.normal(size=(Ht, Wt)), 14) * 14 * 1.2 + X * np.abs(lu) * .25; crk = sum(k * np.abs(np.sin(w * f + p)) ** .7 for f, p, k in ((2600, .3, .5), (4300, 1.7, .3), (1500, 2.2, .5))); h = lip * crk * -7e-5 * sst(1.02, .55, np.abs(lu))
    h += (1 - lip) * (fn(1.3) * 2.2e-6 + fn(3.5) * 5e-6 + fn(11) * 1.1e-5); gx = np.gradient(h, px, axis=1); gy = -np.gradient(h, px, axis=0); n = nz(np.stack([N[..., 0] - gx * N[..., 2], N[..., 1] - gy * N[..., 2], N[..., 2]], -1))
    Image.fromarray((np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, cav], -1) * 255 + .5).clip(0, 255).astype(np.uint8)).save('assets/hero-facen.webp', lossless=True, quality=100, method=6)
    # 底色：额头偏黄、面中偏红、下颌偏冷；再加深浅不一的斑驳，活人的皮肤没有一块是匀的
    col = np.ones((Ht, Wt, 3)) * A(.800, .655, .575); blend = lambda c, m: col.__setitem__(slice(None), mix(col, np.asarray(c, float), np.clip(m, 0, 1)[..., None]))
    blend((.815, .690, .600), .6 * sst(.018, .05, Y)); blend((.800, .600, .530), .45 * np.exp(-((Y + .018) / .022) ** 2)); blend((.770, .650, .585), .5 * sst(-.055, -.09, Y))
    blend((.820, .500, .450), .20 * G(.0400, -.0170, .0190, .0140) + .10 * G(.025, -.024, .024, .016)); blend((.790, .500, .440), .34 * G(0, -.0300, .0095, .0075)); blend((.800, .540, .480), .22 * G(0, -.0880, .013, .007)); blend((.700, .480, .430), .26 * G(.0115, -.0345, .0030, .0060))
    blend((.640, .455, .420), .34 * G(.0150, .0040, .0060, .0090) + .20 * G(.030, -.0105, .012, .0028)); blend((.760, .480, .420), .30 * np.exp(-(dx / .017) ** 2 - ((Y - yu - .0040) / .0035) ** 2))  # 眼窝、泪沟、上睑
    col += sum(fn(s)[..., None] * A(*c) for s, c in ((26, (.0050, .0095, .0085)), (9, (.0035, .0080, .0075)), (2.6, (.0040, .0070, .0070)), (1., (.0035, .0050, .0050))))
    for x0, y0, s in ((.0285, -.0405, .00042), (-.0212, .0312, .00030), (.0465, -.0080, .00028)): blend((.33, .19, .15), .75 * np.exp(-(((X - x0) ** 2 + (Y - y0) ** 2) / s ** 2) ** 1.5))  # 三颗小痣
    # 眼妆：眼尾一抹红，眼线压在睫毛根上
    blend((.690, .300, .270), .32 * np.exp(-((dx - .0090) / .0130) ** 2 - ((Y - yu - .0022) / .0040) ** 2) + .42 * np.exp(-((dx - .0175) / .0070) ** 2 - ((Y - .0030) / .0045) ** 2) + .22 * np.exp(-((dx - .007) / .012) ** 2 - ((Y - yl + .0016) / .0018) ** 2))
    blend((.40, .22, .18), .60 * np.exp(-((Y - yu - .0025 - .0006 * sst(-.012, .012, dx)) / .00055) ** 2) * sst(.0185, .011, np.abs(dx - .001)))  # 双眼皮
    ins_ = np.minimum(np.minimum(yu - Y, Y - yl) * .9, EW - np.abs(dx)); eye = sst(-.00012, .00016, ins_); blend((.690, .640, .625), eye); blend((.30, .22, .21), eye * sst(.0042, -.0002, yu - Y) * .72); blend((.45, .33, .31), eye * sst(.0014, 0, Y - yl) * .5); blend((.66, .40, .37), eye * sst(.0115, .0168, np.abs(dx)) * .7)
    blend((.76, .46, .42), np.exp(-((Y - yl + .00035) / .00042) ** 2) * sst(EW, EW - .003, np.abs(dx)) * .8)  # 下睑的湿边
    lt = .00075 + .0008 * sst(-.012, .014, dx); wing = sst(EW + .0040, EW + .0002, dx) * sst(-EW - .0004, -EW + .003, dx); yw = np.where(dx > EW - .0012, almU(np.full_like(dx, EW - .0012)) + (dx - EW + .0012) * .42, yu); lt = lt * np.where(dx > EW - .0012, np.clip(1 - (dx - EW + .0012) / .0050, .05, 1), 1)
    blend((.050, .026, .024), np.exp(-(np.abs(Y - yw - lt * .45) / lt) ** 2.6) * wing * .96); blend((.22, .10, .085), np.exp(-((Y - yw - .0014) / .0016) ** 2) * wing * .40); blend((.20, .10, .09), np.exp(-((Y - yl + .0007) / .0005) ** 2) * sst(EW - .0005, .008, np.abs(dx - .004)) * .42)
    # 唇：里深外浅，下唇中间亮一点
    blend((.600, .245, .225), lip * .86); blend((.43, .085, .085), lip * .70 * np.exp(-(lu / .42) ** 2)); blend((.70, .30, .28), lip * .40 * np.exp(-(a / .0080) ** 2 - ((Y - M + .0048) / .0022) ** 2)); blend((.10, .018, .020), np.exp(-((Y - M) / .00055) ** 2) * sst(LW + .0006, LW - .003, a) * .92); blend((.55, .33, .30), .30 * np.exp(-((a - LW) / .0022) ** 2 - ((Y - M) / .0022) ** 2))
    blend((.17, .060, .050), np.exp(-(((a - .0046) / .0022) ** 2 + ((Y + .0368) / .0012) ** 2) ** 1.3) * .85)  # 鼻孔
    # 眉：先薄薄一层底，再一根一根画；眉头朝上，过了眉峰往下撇
    K3 = 3; im = Image.new('L', (Wt * K3, Ht * K3), 0); dr = ImageDraw.Draw(im); to = lambda x, y: ((x + .085) / .17 * Wt * K3, (.09 - y) / .21 * Ht * K3)
    bc = lambda t: (.0118 + .0400 * t, .0186 + .0052 * np.sin(np.clip(t / .72, 0, 1) * np.pi / 2) - .0044 * np.clip((t - .66) / .34, 0, 1) ** 1.6); bh = lambda t: .0026 * sst(-.12, .22, t) * (1 - .82 * np.clip((t - .30) / .70, 0, 1) ** 1.25)
    def hair(pts, w0, v): n_ = len(pts); [dr.line([to(*pts[i]), to(*pts[i + 1])], fill=int(v * (1 - .3 * i / n_)), width=max(1, int(round(w0 * (1 - .75 * i / n_) / px * K3)))) for i in range(n_ - 1)]
    for s in (-1, 1):
        for k in range(330):
            t = r.random() ** .9; v = r.uniform(-1, 1); cx, cy = bc(t); y0 = cy + v * bh(t); th = mix(1.15, .16, sst(-.02, .30, t)) - .50 * sst(.60, 1., t) - .42 * v * sst(.1, .4, t) + r.normal(0, .10); Lh = r.uniform(.0042, .0075) * (1 - .30 * t); c = r.uniform(-.5, .1); p_ = [(cx, y0)]
            for i in range(6): p_.append((p_[-1][0] + np.cos(th + c * i / 6) * Lh / 6, p_[-1][1] + np.sin(th + c * i / 6) * Lh / 6))
            hair([(s * x_, y_) for x_, y_ in p_], r.uniform(.00022, .00036), r.uniform(130, 245) * (.62 + .38 * sst(0, .3, t)))
    brow = np.asarray(im.resize((Wt, Ht), Image.LANCZOS)) / 255.; t_ = np.clip((a - .0118) / .0400, -.2, 1.2); by = bc(t_)[1]; soft = np.exp(-(np.abs(Y - by) / np.maximum(bh(t_) * 1.15, 3e-4)) ** 2.4) * sst(-.06, .22, t_) * sst(1.05, .9, t_); blend((.300, .205, .180), soft * .66); blend((.085, .058, .052), np.clip(brow * 1.15, 0, 1) * .93)
    # 发际：皮肤上先透出发根的青，再长出一层细绒毛
    hl = hline(np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)).reshape(X.shape); hl = hl + fn(9) * .0006; im = Image.new('L', (Wt * K3, Ht * K3), 0); dr = ImageDraw.Draw(im); iy, ix = np.where((hl > -.0050) & (hl < .0060) & (Z > .012)); pk = r.choice(len(ix), 4200); g0, g1 = np.gradient(gf(hl, 10))
    for k in pk:
        x_, y_ = X[iy[k], ix[k]], Y[iy[k], ix[k]]; d = hl[iy[k], ix[k]]
        if r.random() > sst(-.0055, .0015, d) ** 1.6: continue
        up = nz(A(g1[iy[k], ix[k]], -g0[iy[k], ix[k]])); th = np.arctan2(up[1], up[0]) + np.sign(x_) * r.uniform(-1.40, -.85) + r.normal(0, .16); Lh = r.uniform(.004, .011); c = r.normal(0, .5); p_ = [(x_, y_)]
        for i in range(6): p_.append((p_[-1][0] + np.cos(th + c * i / 6) * Lh / 6, p_[-1][1] + np.sin(th + c * i / 6) * Lh / 6))
        hair(p_, r.uniform(.00014, .00028), r.uniform(60, 190))
    root = np.asarray(im.resize((Wt, Ht), Image.LANCZOS)) / 255.; blend((.30, .235, .215), sst(-.0030, .0050, hl) * .80); blend((.080, .060, .055), np.clip(root * 1.1, 0, 1) * .85)
    blend((.60, .055, .050), np.exp(-(np.abs(X) / (.0013 * np.clip(1 - np.abs(Y - .0370) / .0078, .02, 1))) ** 2) * (np.abs(Y - .0370) < .0078) * .92)  # 眉心一点朱砂
    wetl = np.exp(-((Y - yl + .0001) / .00035) ** 2) * sst(EW, EW - .003, np.abs(dx)); al = np.clip(np.maximum(eye * .95, np.maximum(lip * .45, wetl * .45)), 0, 1); Image.fromarray((np.concatenate([np.clip(col, 0, 1), al[..., None]], -1) * 255 + .5).astype(np.uint8), 'RGBA').save('assets/hero-face.webp', quality=93, method=6, exact=True)
# 睫毛：一簇簇长在睑缘上，先探出去再往上翘；返回 (根数, K, 3) 与种类 3 上 / 4 下
def lashes(K, r=np.random.default_rng(9)):
    S, kd = [], []; t = np.linspace(0, 1, K)[:, None]
    for sg in (1, -1):
        for up, nc, per in ((1, 24, 4), (0, 17, 2)):
            for c in range(nc):
                u0 = mix(-.86, .97, (c + .5 + r.uniform(-.25, .25)) / nc)
                for _ in range(per):
                    u = u0 + r.normal(0, .020); x = u * EW; y = (almU(x) + .0002 if up else almL(x) - .0003) + r.normal(0, .00012); dx_, dy_ = x + .001, y - .0003; z = .0600 + np.sqrt(max((.0190 + .0009) ** 2 - dx_ ** 2 - dy_ ** 2, 1e-6)); fan = mix(-.30, .95, (u0 + 1) / 2) + r.normal(0, .06) + (u0 - u) * 3
                    L = (mix(.0054, .0088, sst(-.7, .75, u)) if up else .0031) * r.uniform(.78, 1.08); fw = nz(A(fan * .8, 0, 1.)); p = A(EX + x, y, z) + fw * L * (t * .92 - .22 * t ** 3) + A(0, 1, 0) * L * ((-.10 * t + .80 * t ** 2.2) if up else (-.55 * t + .05 * t ** 2)); S.append(p * A(sg, 1, 1)); kd.append(3 if up else 4)
    return np.array(S), np.array(kd)
