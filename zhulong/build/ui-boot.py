# 载入画面的闭眼：青铜浮雕的竖眼，只被眼缝里那线光照亮。高度场 → 法线 → 线光源积分。单位：半眼高 = 1
# 出两张带透明的图：near 光刚漏出来，wide 光够到眼睑和眶。写到 /tmp，再由 ui-font.py 内嵌
import numpy as np; from PIL import Image; from scipy import ndimage as ni
H, W, X, Y = 1920, 1030, .67, 1.25; y, x = np.mgrid[:H, :W]; y = (y + .5) / H * 2 * Y - Y; x = (x + .5) / W * 2 * X - X; px = 2 * Y / H; rng = np.random.default_rng(5); sm = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def N(*s): a = ni.gaussian_filter(rng.standard_normal((H, W)), s, mode='wrap'); return a / a.std()
fbm = N(90, 90) * .5 + N(36, 36) * .28 + N(14, 14) * .15 + N(5, 5) * .08; fine = N(1.6, 1.6); cast = N(7, 7)
x0 = x; x = x + .006 * fbm  # 手工錾刻，不是正的
b = .40; R = (1 + b * b) / (2 * b); d = np.hypot(np.abs(x) + R - b, y) - R  # 两段圆弧合成的眼形，d<0 在眼内
seam = .0045 + .004 * np.abs(N(60, 1.5) * 0 + ni.gaussian_filter1d(rng.standard_normal(H), 24)[:, None] * 6) * .4; w = np.maximum(-d + np.abs(x), 1e-3); r = np.clip(np.abs(x) / w, 0, 1)  # r：缝 0 → 眶 1
g = lambda c, s: np.exp(-((d - c) / s) ** 2); inn = sm(.004, -.012, d)
lid = .030 * sm(.0, .10, np.abs(x)) * inn  # 眼睑是平板，不鼓；贴着缝略低
h = lid + .060 * g(.026, .017) + .026 * g(.078, .010) + .012 * g(.108, .006) - .016 * g(-.006, .008)  # 眶的三道棱
# 太阳纹：錾线从缝往外放射，长短相间
fan = np.arctan2(y, np.abs(x) + .20) * 58 / np.pi; fr = np.abs(fan % 1 - .5); odd = np.floor(fan) % 2; h -= .0075 * sm(.13, .03, fr) * sm(.050 + .035 * odd, .075 + .035 * odd, np.abs(x)) * sm(-.030, -.045, d)
h -= .006 * g(-.034, .0032)
# 眶外：一圈短线，两道弦纹，再外面方折的回纹
an = np.arctan2(y, np.abs(x)) * 64 / np.pi; h -= .006 * sm(.14, .04, np.abs(an % 1 - .5)) * sm(.128, .136, d) * sm(.182, .174, d); h += .008 * g(.196, .005)
cu = .105; mx, my = np.abs((x0 / cu) % 1 - .5) * 2, np.abs((y / cu) % 1 - .5) * 2; sq = np.maximum(mx, my); cut = ((x0 / cu) % 1 > .5) & (np.abs((y / cu) % 1 - .5) < .09); h -= .006 * sm(.22, .10, np.abs(sq * 3.2 % 1 - .5)) * ~cut * sm(.225, .245, d)
h += .0016 * cast + .0003 * fine + .003 * fbm; pit = sm(1.5, 2.2, N(5, 5) + .35 * fbm); h -= .0025 * pit
gy, gx = np.gradient(h, px); n = np.stack([-gx, -gy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
# 材质：青铜底，錾金剥落，棱上留得多
gold = sm(.15, .75, fbm * .75 + .55 * g(.026, .03) + .5 * g(.078, .012) + .15 * inn - .45 + .18 * N(9, 9)); gold *= 1 - .8 * pit
alb = np.array([.20, .215, .185]) * (1 + .22 * fbm[..., None]) * (1 - gold[..., None]) + np.array([.98, .66, .26]) * gold[..., None]; rough = .55 - .27 * gold
def lit(L, z, fall, n_s=40):
    D = np.zeros((H, W)); S = np.zeros((H, W))
    for t in np.linspace(-L, L, n_s):
        k = (1 - (t / L) ** 2) ** .8; v = np.stack([-x0, t - y, z - h * .55], -1); q = (v ** 2).sum(-1); l = v / np.sqrt(q)[..., None]; nl = np.clip((n * l).sum(-1), 0, None); hv = l + np.array([0, 0, 1.]); hv /= np.linalg.norm(hv, axis=-1, keepdims=True); p = 2 / rough ** 3; a = k / (q + .0016) * np.exp(-np.sqrt(q) * fall); D += nl * a; S += np.clip((n * hv).sum(-1), 0, 1) ** p * (p + 2) / 14 * nl * a
    return (alb * D[..., None] * .9 + (alb * .75 + .04) * S[..., None]) * np.array([1., .56, .20]) / n_s
fade = sm(.30, .10, d) * sm(X, X * .8, np.abs(x0)) * sm(1.235, 1.06, np.abs(y))
for name, L, z, f, e in (('near', .45, .055, 6.5, .16), ('wide', .92, .15, 1.9, .50)):
    c = lit(L, z, f) * e * (.22 + .78 * sm(.012, .13, np.abs(x0)))[..., None]; c = 1 - np.exp(-c * 1.5); c = np.clip(c, 0, 1) ** (1 / 2.2) * fade[..., None]; c = np.clip(c - .035, 0, 1) / .965
    c = np.stack([c[::2, ::2, i] * .25 + c[1::2, ::2, i] * .25 + c[::2, 1::2, i] * .25 + c[1::2, 1::2, i] * .25 for i in range(3)], -1)
    a = c.max(-1, keepdims=True); rgb = np.where(a > .004, c / np.maximum(a, .004), [1, .6, .25]); im = Image.fromarray((np.concatenate([rgb, a], -1) * 255 + rng.random(c.shape[:2] + (1,))).clip(0, 255).astype(np.uint8), 'RGBA'); im.save(f'/tmp/ui-boot-{name}.webp', quality=34, alpha_quality=38, method=6)
    import os; print(name, im.size, os.path.getsize(f'/tmp/ui-boot-{name}.webp') // 1024, 'KB'); Image.fromarray((c * 255).clip(0, 255).astype(np.uint8)).save(f'/tmp/zl-ui/eye-{name}.png')
