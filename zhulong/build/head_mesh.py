# 等值面、法线、预览渲染
import numpy as np, math, time
from numba import njit, prange
from skimage.measure import marching_cubes
import head_sdf as S
F = np.float32
@njit(parallel=True, fastmath=True)
def grid(part, x0, y0, z0, d, nx, ny, nz, H, EH, EO, CR):
    o = np.empty((nx, ny, nz), F)
    for i in prange(nx):
        for j in range(ny):
            for k in range(nz): o[i, j, k] = f(part, x0 + i * d, y0 + j * d, z0 + k * d, H, EH, EO, CR)
    return o
@njit(fastmath=True)
def f(part, x, y, z, H, EH, EO, CR):
    if part == 0: return S.upper(x, y, z, H, EH, EO, CR)
    if part == 1: return S.jaw(x, y, z, H)
    if part == 2: return S.lid(x, y, z, 1.)
    if part == 3: return S.lid(x, y, z, -1.)
    return S.eyeball(x, y, z)
@njit(fastmath=True)
def rough3(x, y, z):  # 铸造、锤打、锈坑：毫不规则的表面起伏
    p = S.fbm(x * .16, y * .16, z * .16, 3) - .5; q = S.fbm(x * .7 + 9, y * .7, z * .7, 3) - .5
    a, b, c = S.voro(x * .55, y * .55, z * .55); pit = S.ss(.24, .05, a) * (1. if c > .72 else 0.)
    e = S.fbm(x * 2.6, y * 2.6, z * 2.6 + 4, 2) - .5
    return p * .55 + q * .15 - pit * .10 + e * .02
@njit(parallel=True, fastmath=True)
def project(part, P, H, EH, EO, CR, fine, it, eps):  # 贴到真曲面上，返回点与法线；fine>0 时法线带细纹
    n = len(P); Q = np.empty((n, 3), F); N = np.empty((n, 3), F)
    for i in prange(n):
        x, y, z = float(P[i, 0]), float(P[i, 1]), float(P[i, 2]); gx = gy = gz = 0.
        for k in range(it + 1):
            e = .06 if k < it else eps
            gx = f(part, x + e, y, z, H, EH, EO, CR) - f(part, x - e, y, z, H, EH, EO, CR); gy = f(part, x, y + e, z, H, EH, EO, CR) - f(part, x, y - e, z, H, EH, EO, CR); gz = f(part, x, y, z + e, H, EH, EO, CR) - f(part, x, y, z - e, H, EH, EO, CR)
            if k == it: break
            g2 = (gx * gx + gy * gy + gz * gz) / (4 * e * e) + 1e-6; v = f(part, x, y, z, H, EH, EO, CR) / g2 / (2 * e); l = .3 / (2 * e); v = max(-l, min(l, v)) if g2 > .3 else 0.    # 一步最多挪 30 厘米
            x -= gx * v * .9; y -= gy * v * .9; z -= gz * v * .9
        if fine > 0:
            e = eps; gx /= 2 * e; gy /= 2 * e; gz /= 2 * e; e2 = .05
            gx -= fine * (rough3(x + e2, y, z) - rough3(x - e2, y, z)) / (2 * e2); gy -= fine * (rough3(x, y + e2, z) - rough3(x, y - e2, z)) / (2 * e2); gz -= fine * (rough3(x, y, z + e2) - rough3(x, y, z - e2)) / (2 * e2)
        l = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9; Q[i, 0] = x; Q[i, 1] = y; Q[i, 2] = z; N[i, 0] = gx / l; N[i, 1] = gy / l; N[i, 2] = gz / l
    return Q, N
BOX = {0: (-90, -30, -26, 90, 60, 88), 1: (-44, -51, 0, 44, -14, 62), 2: (-1, 14, 28, 15, 52, 59), 3: (-15, 14, 28, 1, 52, 59)}
def iso(part, d, C, E, K):
    a = BOX[part]; n = [int((a[i + 3] - a[i]) / d) + 1 for i in range(3)]; g = grid(part, *[float(v) for v in a[:3]], d, *n, C.h, E.h, E.o, K.h)
    v, t, _, _ = marching_cubes(g, 0., method='lewiner', step_size=1); v = (v * d + np.array(a[:3])).astype(F); return v, t.astype(np.int32)
def look(eye, at, fov, w, h):
    eye, at = np.array(eye, float), np.array(at, float); z = at - eye; z /= np.linalg.norm(z); x = np.cross(z, [0, 1, 0]); x /= np.linalg.norm(x); y = np.cross(x, z); t = math.tan(math.radians(fov) / 2)
    u, v = np.meshgrid((np.arange(w) + .5) / w * 2 - 1, 1 - (np.arange(h) + .5) / h * 2); d = z + x * (u * t * w / h)[..., None] + y * (v * t)[..., None]; d /= np.linalg.norm(d, axis=-1, keepdims=True); return eye, d.reshape(-1, 3)
def render(parts, eye, at, fov=35, w=900, h=620, path='/tmp/zl-h.png', shade=None, sun=(-.45, .55, .7)):  # parts: [(part, v, t)]
    import trimesh; from trimesh.ray.ray_pyembree import RayMeshIntersector as RI; from PIL import Image
    vs, ts, ids, o = [], [], [], 0
    for p, v, t in parts: vs.append(v); ts.append(t + o); ids.append(np.full(len(t), p)); o += len(v)
    V, T, I = np.vstack(vs), np.vstack(ts), np.concatenate(ids); m = trimesh.Trimesh(V, T, process=False); r = RI(m); e, D = look(eye, at, fov, w, h); O = np.tile(e, (len(D), 1)); tri = r.intersects_first(O, D); hit = tri >= 0
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; c = np.zeros((len(D), 3)); c[:] = (.09, .12, .18); idx = np.where(hit)[0]; tr = tri[idx]
    t = np.einsum('ij,ij->i', V[T[tr, 0]] - O[idx], n[tr]) / np.einsum('ij,ij->i', D[idx], n[tr]); P = O[idx] + D[idx] * t[:, None]; N = n[tr].copy(); alb = np.full((len(idx), 3), .5)
    if shade: N, alb = shade(I[tr], P, N)
    L = np.array(sun, float); L /= np.linalg.norm(L); nl = np.clip(N @ L, 0, 1); sh = ~r.intersects_any(P + n[tr] * .05, np.tile(L, (len(P), 1))); H = L - D[idx]; H /= np.linalg.norm(H, axis=1)[:, None]; sp = np.clip(np.einsum('ij,ij->i', N, H), 0, 1) ** 40
    a = np.zeros(len(P)); rng = np.random.default_rng(1); K = 12
    for _ in range(K): q = rng.normal(size=(len(P), 3)); q /= np.linalg.norm(q, axis=1)[:, None]; q += n[tr] * 1.02; a += ~r.intersects_any(P + n[tr] * .05, q)
    a /= K; c[idx] = alb * (nl * sh)[:, None] * 1.5 + (alb * 1.5 + .1) * (sp * sh)[:, None] + alb * (a * (.55 + .3 * N[:, 1]))[:, None] * np.array([.7, .8, 1.]); Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8).reshape(h, w, 3)).save(path)
