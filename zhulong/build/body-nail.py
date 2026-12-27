# 镇龙钉：体素里雕整根钉，再按带噪声的 Voronoi 切成碎块。输出 assets/body-nail.bin
import numpy as np, json, fast_simplification as fs
from scipy.ndimage import gaussian_filter, map_coordinates
from skimage.measure import marching_cubes
rng = np.random.default_rng(7); H = .075
lo = np.array([-3.3, -5.6, -3.3]); hi = np.array([3.3, 13.9, 3.3]); n = np.ceil((hi - lo) / H).astype(int)
X, Y, Z = np.meshgrid(*[lo[i] + np.arange(n[i]) * H for i in range(3)], indexing='ij'); X, Y, Z = [a.astype(np.float32) for a in (X, Y, Z)]
def noise(sig): a = gaussian_filter(rng.standard_normal(n).astype(np.float32), sig / H, mode='wrap'); return a / a.std()
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def box2(x, z, w, r): qx, qz = np.abs(x) - w + r, np.abs(z) - w + r; return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r
def octa(x, z, w): ax, az = np.abs(x), np.abs(z); return np.maximum(np.maximum(ax, az) - w, (ax + az) * .7071 - w * 1.04)
def slab(d, y, a, b): return np.maximum(d, np.maximum(a - y, y - b))
n1, n2, n3 = noise(.9), noise(.32), noise(.13)
# 钉身：方钉，中段拧了半圈，往下收尖
w = np.interp(Y, [-5.4, -4, 0, 3.4, 9.6], [.06, .5, .98, 1.12, 1.2]); tw = ss(.4, 3.2, Y) * np.pi; c, s = np.cos(tw), np.sin(tw)
bx, bz = X + n1 * .05, Z + np.roll(n1, 9, 1) * .05; tx, tz = bx * c - bz * s, bx * s + bz * c
shaft = slab(box2(tx, tz, w, .16) * .8, Y, -5.4, 11)
fx, fz = np.abs(X), np.abs(Z); face = np.maximum(fx, fz); lat = np.minimum(fx, fz)
panel = np.maximum(np.maximum(lat - .82, np.maximum(3.75 - Y, Y - 9.05)), -(face - (w - .10))); shaft = np.maximum(shaft, -panel) # 刻符的凹板
d = shaft
for y, h, r in [(3.45, .22, 1.42), (9.35, .26, 1.52), (.15, .3, 1.36)]: d = smin(d, slab(box2(X, Z, r, .3), Y, y - h, y + h), .12)
# 钉帽：八棱，锤打过，上面起一个矮锥
hw = np.interp(Y, [9.7, 10.4, 12.2, 12.75, 13.5], [1.45, 2.25, 2.55, 2.2, 1.0]); head = slab(octa(X + n1 * .10, Z - n1 * .10, hw), Y, 9.7, 13.35 + .06 * n1); d = smin(d, head, .15)
groove = np.maximum(-(octa(X, Z, hw) + .13), np.abs(Y - 11.95) - .12); d = np.maximum(d, -np.maximum(np.abs(octa(X, Z, hw)) - .12, np.abs(Y - 11.95) - .10))
eye = np.hypot(X, (Y - 11.1)) - .62; d = np.maximum(d, -eye) # 穿链的眼
# 锈蚀、锤痕、崩口
d += .035 * n2 + .016 * n3 + .05 * np.maximum(np.abs(n1) - 1.3, 0)
chips = [(rng.uniform(-1, 1, 3), rng.uniform(.35, .9)) for _ in range(16)]
for u, r in chips:
    y = rng.uniform(4, 13.2); ww = np.interp(y, [4, 9.6, 10.4, 12.5, 13.3], [1.2, 1.25, 2.5, 2.7, 1.5]); a = rng.integers(4) * np.pi / 2 + np.pi / 4 + rng.normal() * .12; q = np.array([np.cos(a), 0, np.sin(a)]) * ww * 1.33
    d = np.maximum(d, -(np.sqrt((X - q[0]) ** 2 + ((Y - y) / 1.5) ** 2 + (Z - q[2]) ** 2) - r * .62 + .06 * n2))
curv = np.clip((gaussian_filter(d, 2.6) - d) / H * .9 - .05, -1, 1) # 正=棱 负=凹
def mesh(f, target):
    v, t, *_ = marching_cubes(f, 0, spacing=(H,) * 3); t = t[:, ::-1]
    if len(t) > target: v, t = fs.simplify(v.astype(np.float32), t.astype(np.int32), target_reduction=1 - target / len(t), agg=4)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    if np.einsum('ij,ij->i', a, np.cross(b, c)).sum() < 0: t = t[:, ::-1]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); vn = np.zeros_like(v); [np.add.at(vn, t[:, k], fn) for k in range(3)]; vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9
    return v + lo, vn, t, map_coordinates(curv, v.T / H, order=1)
def out(parts):
    V, M, T, C, K = [], [], [], [], []; o = 0
    for i, (v, vn, t, k) in enumerate(parts): K.append(k); V.append(v); M.append(vn); T.append(t + o); C.append(np.full(len(v), i)); o += len(v)
    return np.concatenate(V), np.concatenate(M), np.concatenate(T), np.concatenate(C), np.concatenate(K)
whole = out([mesh(d, 11000)]); low = out([mesh(d, 900)])
# 碎块
seeds = [np.array([rng.uniform(-.9, .9), y, rng.uniform(-.9, .9)]) for y in np.linspace(.4, 9.6, 17)] + [np.array([1.5 * np.cos(a), rng.uniform(10.3, 13), 1.5 * np.sin(a)]) for a in np.linspace(0, 6.28, 9)[:-1] + .3] + [np.array([0, 12.2, 0.]), np.array([0., -2.4, 0.])]
wx, wy, wz = X + .16 * n1 + .07 * n2, Y + .16 * np.roll(n1, 17, 0) + .07 * np.roll(n2, 17, 0), Z + .16 * np.roll(n1, 31, 2) + .07 * np.roll(n2, 23, 2)
D = np.stack([np.sqrt((wx - q[0]) ** 2 + ((wy - q[1]) * .8) ** 2 + (wz - q[2]) ** 2) for q in seeds]).astype(np.float32); parts, cen = [], []
for i in range(len(seeds)):
    o = np.min(np.delete(D, i, 0), 0); f = np.maximum(d, (D[i] - o) * .5 + .012)
    if (f < 0).sum() < 60: continue
    p = mesh(f, 620); parts.append(p); cen.append(p[0].mean(0))
shard = out(parts); print('整根', len(whole[2]), '低模', len(low[2]), '碎块', len(parts), len(shard[2]))
blob, meta = b'', {'lo': (lo - .5).tolist(), 'ext': float((hi - lo).max() + 1), 'cen': np.array(cen).round(3).tolist(), 'm': {}}
for k, (v, vn, t, c, cu) in dict(whole=whole, low=low, shard=shard).items():
    q = np.concatenate([np.round((v - (lo - .5)) / meta['ext'] * 65535), c[:, None]], 1).astype('<u2').tobytes(); nn = np.concatenate([np.round(vn * 127), np.round(cu * 127)[:, None]], 1).astype('i1').tobytes(); ii = t.astype('<u2' if len(v) < 65536 else '<u4').tobytes(); ii += b'\0' * (-len(ii) % 4)
    meta['m'][k] = dict(o=len(blob), nv=len(v), ni=t.size, wide=len(v) >= 65536); blob += q + nn + ii
h = json.dumps(meta).encode(); h += b' ' * (-(len(h) + 4) % 4); open('assets/body-nail.bin', 'wb').write(len(h).to_bytes(4, 'little') + h + blob); print(len(blob) // 1024, 'KB')
