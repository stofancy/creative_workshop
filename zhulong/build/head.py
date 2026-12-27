# 烛龙的头：雕刻 → 减面 → 展开 → 烘焙。用法：../.venv/bin/python head.py [fast]
import sys, os, time, json, math, numpy as np, multiprocessing as mp
from numba import njit, prange
from PIL import Image
import head_sdf as S, head_mesh as M, head_parts as H
F = np.float32; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'); FAST = 'fast' in sys.argv; T0 = time.time()
def log(*a): print(f'[{time.time() - T0:6.1f}]', *a, flush=True)
def simp(v, t, n):
    import fast_simplification as fs; v, t = fs.simplify(v.astype(F), t.astype(np.int32), target_count=min(n, len(t) - 1), agg=4); u, i = np.unique(t, return_inverse=True); return v[u].astype(F), i.reshape(-1, 3).astype(np.int32)
def drop(v, t, bad): t = t[~bad(v[t].mean(1))]; u, i = np.unique(t, return_inverse=True); return v[u], i.reshape(-1, 3).astype(np.int32)
def unwrap(parts, res):  # 一组零件共用一张图；返回每件的 (顶点序号, 新三角, uv)
    import xatlas; a = xatlas.Atlas()
    for v, t, n in parts: a.add_mesh(v, t.astype(np.uint32), n)
    c = xatlas.ChartOptions(); c.max_iterations = 1 if FAST else 2; c.max_cost = 3.; c.normal_deviation_weight = 1.2; p = xatlas.PackOptions(); p.resolution = res; p.padding = 5; p.bilinear = True; p.create_image = False; p.bruteForce = False
    a.generate(c, p); log('展开', a.width, a.height, '片', a.chart_count, '利用率', round(a.utilization, 3), '每米像素', round(a.texels_per_unit, 2)); return [a[i] for i in range(len(parts))], a.width, a.height
@njit(fastmath=True)
def raster(uv, tri, V, w, h, P, I, id_):
    for k in range(len(tri)):
        a, b, c = tri[k]; x0, y0 = uv[a, 0] * w - .5, uv[a, 1] * h - .5; x1, y1 = uv[b, 0] * w - .5, uv[b, 1] * h - .5; x2, y2 = uv[c, 0] * w - .5, uv[c, 1] * h - .5; D = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(D) < 1e-9: continue
        for j in range(max(int(min(y0, y1, y2)) - 1, 0), min(int(max(y0, y1, y2)) + 2, h - 1) + 1):
            for i in range(max(int(min(x0, x1, x2)) - 1, 0), min(int(max(x0, x1, x2)) + 2, w - 1) + 1):
                u = ((i - x0) * (y2 - y0) - (x2 - x0) * (j - y0)) / D; v = ((x1 - x0) * (j - y0) - (i - x0) * (y1 - y0)) / D; q = 1 - u - v; m = min(u, v, q); L = -.75 / math.sqrt(abs(D))
                if m < L or (m < 0 and I[j, i] >= 0): continue
                I[j, i] = id_
                for e in range(3): P[j, i, e] = V[a, e] * q + V[b, e] * u + V[c, e] * v
@njit(parallel=True, fastmath=True)
def golds(part, P, G, EG):
    o = np.empty(len(P), F)
    for i in prange(len(P)): o[i] = S.goldf(part, float(P[i, 0]), float(P[i, 1]), float(P[i, 2]), G, EG)
    return o
@njit(parallel=True, fastmath=True)
def curv(kind, part, P, N, H_, EH, EO, CR, Sx, RN, LK, r):  # 沿法线、切向取样：凸为正，凹为负
    o = np.empty(len(P), F)
    for i in prange(len(P)):
        s = 0.; nx, ny, nz = N[i]; 
        for k in range(8):
            a = k * .7853982; h = abs(nz) < .9; tx, ty, tz = (-ny, nx, 0.) if h else (0., -nz, ny); l = math.sqrt(tx * tx + ty * ty + tz * tz); tx /= l; ty /= l; tz /= l; bx, by, bz = ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx; c, q = math.cos(a) * r, math.sin(a) * r
            x, y, z = float(P[i, 0]) + tx * c + bx * q, float(P[i, 1]) + ty * c + by * q, float(P[i, 2]) + tz * c + bz * q; s += M.f(part, x, y, z, H_, EH, EO, CR) if kind == 0 else H.q(kind - 1, Sx, RN, LK, x, y, z, 1)
        o[i] = s / 8 / r
    return o
# ---------- 光线：遮蔽、眼光可见度。多进程 ----------
_g = {}
def _init(V, T, Ve, Te):
    import trimesh; from trimesh.ray.ray_pyembree import RayMeshIntersector as RI; _g['a'] = RI(trimesh.Trimesh(V, T, process=False)); _g['e'] = RI(trimesh.Trimesh(Ve, Te, process=False))
EYEP = np.array([[S.ER[0] * math.sin(a) * math.cos(b), S.EC[1] + S.ER[1] * math.sin(b), S.EC[2] + S.ER[0] * math.cos(a) * math.cos(b)] for a in (-.42, -.14, .14, .42) for b in (-.55, -.2, .2, .55)])
def _rays(q):
    P, N, seed, K = q; rng = np.random.default_rng(seed); O = P + N * .07; ao = np.zeros(len(P), F)
    for k in range(K):
        d = rng.normal(size=(len(P), 3)); d /= np.linalg.norm(d, axis=1)[:, None]; d += N * 1.001; d /= np.linalg.norm(d, axis=1)[:, None]; t = np.full(len(P), 1e9); loc, ir, _ = _g['a'].intersects_location(O, d, multiple_hits=False); t[ir] = np.linalg.norm(loc - O[ir], axis=1); ao += np.clip(t / 40., 0, 1) ** .5
    ev = np.zeros(len(P), F)
    for e in EYEP: d = e + np.array([0, 0, .25]) - O; ev += ((d * N).sum(1) > -.15 * np.linalg.norm(d, axis=1)) * ~_g['e'].intersects_any(O + d * 0., d) if False else vis(O, d, N)
    return ao / K, ev / len(EYEP)
def vis(O, d, N):  # 到光点之间没有遮挡
    L = np.linalg.norm(d, axis=1); u = d / L[:, None]; ok = (u * N).sum(1) > -.05; t = np.full(len(O), 1e9); loc, ir, _ = _g['e'].intersects_location(O, u, multiple_hits=False); t[ir] = np.linalg.norm(loc - O[ir], axis=1); return ok & (t > L - .2)
def rays(P, N, pool, K):
    n = 40000; J = [(P[i:i + n], N[i:i + n], i, K) for i in range(0, len(P), n)]; R = pool.map(_rays, J); return np.concatenate([r[0] for r in R]), np.concatenate([r[1] for r in R])
def fill(img, ok):
    from scipy.ndimage import distance_transform_edt as edt; i = edt(~ok, return_distances=False, return_indices=True); return img[i[0], i[1]]

if __name__ == '__main__':
    C, E, K = S.face_chart(), S.ear_chart(), S.cracks(); Hf, Ef = C.h + C.f, E.h + E.f; S0, S1 = H.horn(), H.horn(True); S.topchart(K, E); Kf = K.h + K.f; RN, LK, CC = H.runes(), np.zeros((0, 12)), H.fracture(); log('图样')
    d = .3 if FAST else .2; W = [M.iso(p, d if p < 2 else d * .75, C, E, K) for p in range(4)]; log('等值面', [len(w[1]) for w in W])
    W[0] = drop(*W[0], lambda c: ((S.depth(c) < -4.4) & (c[:, 2] < 38) & (np.abs(c[:, 0]) < 29.6) & (c[:, 1] < -6.8) & (c[:, 1] > -21.9) & (c[:, 2] > 4.6)) | ((np.abs(c[:, 0]) < 13.5) & (np.abs(c[:, 1] - S.EC[1]) < 21) & (c[:, 2] > 20) & (c[:, 2] < 40)) | (c[:, 2] < 3.75) & (np.abs(c[:, 0]) < 36.5)); W[1] = drop(*W[1], lambda c: (S.depth(c) < -4.4) & (c[:, 2] < 38) & (c[:, 1] > -39) & (c[:, 2] > 6.5) & (c[:, 1] < -23.4) | (c[:, 2] < 5.75))
    W = [simp(*w, n) for w, n in zip(W, (128000, 24000, 3400, 3400))]; h0, h1 = [simp(*H.hornmesh(s, .28), 26000) for s in (S0, S1)]; nl = simp(*H.nailmesh(RN.f, LK, CC, -1, .1), 15000); ar = lambda v, t: float(np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1).sum() / 2); log('减面', [(len(w[1]), round(ar(*w))) for w in (*W, h0, h1, nl)])
    GA = [(0, p, *W[p]) for p in range(4)]; GB = [(1, 0, *h0), (1, 1, *h1), (2, 0, *nl)]; Z = np.zeros((1, 1)); names = ['upper', 'jaw', 'lidR', 'lidL', 'hornR', 'hornL', 'nail']
    prj = lambda k, p, P, it, eps, fine: M.project(p, P, Hf if fine else C.h, Ef if fine else E.h, E.o, Kf if fine else K.h, fine, it, eps) if k == 0 else H.projh(k - 1, (S0, S1)[p], RN.f, LK, P, it, eps, fine)
    mirror = lambda P: P * np.array([-1, 1, 1], F)
    # 光线用的合体网格（左角镜像、钉换到头部坐标）
    vv, tt, o = [], [], 0
    for v, t in [*W, h0, (mirror(h1[0]), h1[1][:, ::-1])]: vv.append(v); tt.append(t + o); o += len(v)
    nolid = len(W[0][0]) + len(W[1][0]); pool = mp.get_context('spawn').Pool(8, _init, (np.vstack(vv), np.vstack(tt), np.vstack([W[0][0], W[1][0], vv[4], vv[5]]), np.vstack([W[0][1], W[1][1] + len(W[0][0]), h0[1] + nolid, tt[5][:, ::1] - o + len(vv[5]) + nolid + len(h0[0])]))); log('光线场景')
    blob, meta = [], {'meshes': {}, 'np': list(S.NP), 'nu': H.NU.tolist(), 'nv': H.NV.tolist(), 'nax': H.NAX.tolist(), 'eye': [*S.EC, *S.ER], 'jaw': list(S.JAWP)}; off = 0
    def put(a):
        global off; b = a.tobytes(); b += b'\0' * (-len(b) % 4); blob.append(b); o = off; off += len(b); return o
    for tag, G, res in (('a', GA, 2048 if FAST else 3400), ('b', GB, 1024 if FAST else 2400)):
        nrm = [prj(k, p, v, 0, .1, 0)[1] for k, p, v, t in G]; at, w, h = unwrap([(v * (4. if k == 2 else 1), t, n) for (k, p, v, t), n in zip(G, nrm)], res)
        h2, w2 = (h + 1) // 2, (w + 1) // 2; P = np.zeros((h, w, 3), F); I = np.full((h, w), -1, np.int32); A = np.zeros((h, w, 4), np.uint8); B = np.zeros((h, w, 4), np.uint8)
        for i, ((k, p, v, t), (vm, tr, uv)) in enumerate(zip(G, at)): raster(uv.astype(np.float64), tr.astype(np.int64), v[vm].astype(np.float64), w, h, P, I, i)
        for i, (k, p, v, t) in enumerate(G):
            m = I == i; q, n = prj(k, p, P[m], 4, .03, 1); g0 = prj(k, p, q, 0, .12, 0)[1]
            cs = curv(k, p, q, n, Hf, Ef, E.o, Kf, (S0, S1)[p % 2], RN.f, LK, .28); cl = curv(k, p, q, g0, Hf, Ef, E.o, Kf, (S0, S1)[p % 2], RN.f, LK, 1.1)
            jj, ii = np.where(m); sub = (jj % 2 == 0) & (ii % 2 == 0); X, Nn = q[sub], g0[sub]
            if k == 1 and p == 1: X, Nn = mirror(X), mirror(Nn)
            if k == 2: X = H.toworld(X); Nn = Nn[:, :1] * H.NU + Nn[:, 1:2] * H.NV + Nn[:, 2:] * H.NAX
            ao, ev = rays(X.astype(np.float64), Nn.astype(np.float64), pool, 16 if FAST else 40); lo = np.zeros((h2, w2, 2), F); ok = np.zeros((h2, w2), bool); lo[jj[sub] // 2, ii[sub] // 2] = np.stack([ao, ev], 1); ok[jj[sub] // 2, ii[sub] // 2] = True
            from scipy.ndimage import gaussian_filter as gf, zoom; wt = gf(ok.astype(F), .9) + 1e-5; lo = np.stack([gf(lo[..., e] * ok, .9) / wt for e in (0, 1)], -1); b = np.stack([lo[np.clip((jj + dj) // 2, 0, h2 - 1), np.clip((ii + di) // 2, 0, w2 - 1)] * (wt > .05)[np.clip((jj + dj) // 2, 0, h2 - 1), np.clip((ii + di) // 2, 0, w2 - 1)][:, None] for dj in (0, 1) for di in (0, 1)]); ww = np.stack([(wt > .05)[np.clip((jj + dj) // 2, 0, h2 - 1), np.clip((ii + di) // 2, 0, w2 - 1)] for dj in (0, 1) for di in (0, 1)]); b = b.sum(0) / np.maximum(ww.sum(0), 1)[:, None]
            cav = np.clip(1 + np.minimum(cs, 0) * 1.5 + np.minimum(cl, 0) * (.42 if k == 0 else .8), .15, 1); edge = np.clip(.5 + cs * .9 + cl * .5, 0, 1)
            if k == 0: g = golds(p, q, C.g, E.g); cr_ = np.zeros(len(q), F)
            if k == 1: g = np.clip(.20 + .34 * n[:, 1] + .5 * (edge - .5), 0, 1) * np.clip((95 - np.linalg.norm(q - np.array([20, 50, 17.]), axis=1)) / 60, .0, 1); cr_ = 0 * g
            if k == 2: cr_, g = H.nailmask(q.astype(np.float64), RN.f, CC)
            if k == 0 and p == 0: f_ = (q[:, 2] > 26) & (q[:, 1] > 5); a_ = np.clip(((q[:, 1] - 5) / .025).astype(int), 0, 2110); b_ = np.clip(((q[:, 0] + 45) / .025).astype(int), 0, K.h.shape[1] - 1); cr_ = np.where(f_, np.clip(K.h[a_, b_] / .5, 0, 1), 0) * (np.abs(n[:, 2]) > -1)
            A[m] = np.c_[(n * .5 + .5) * 255 + .5, np.clip(b[:, 0] * 1.25, 0, 1) * cav * 255].astype(np.uint8); B[m] = np.c_[edge * 255, np.clip(g, 0, 1) * 255, b[:, 1] * 255, cr_ * 255].astype(np.uint8); log(tag, i, m.sum(), 'AO', round(float(b[:, 0].mean()), 3), '眼光', round(float(b[:, 1].mean()), 3))
        ok = I >= 0; Image.fromarray(fill(A, ok)).save(f'{OUT}/head-{tag}0.png'); Image.fromarray(fill(B, ok)).save(f'{OUT}/head-{tag}1.png'); log('贴图', tag)
        for i, ((k, p, v, t), (vm, tr, uv), n) in enumerate(zip(G, at, nrm)):
            nm = names[i + (4 if tag == 'b' else 0)]; tr = tr.astype(np.uint32); vs = v[vm]; meta['meshes'][nm] = dict(n=len(vm), t=len(tr), pos=put(vs.astype(F)), nor=put(np.c_[n[vm] * 127, 0 * vm].round().astype(np.int8)), uv=put((uv * 65535).round().astype(np.uint16)), idx=put(tr))
    # 碎块：每块自带中心
    vv, tt, cc, o = [], [], [], 0
    for c in range(len(CC)):
        v, t = H.nailmesh(RN.f, LK, CC, c, .16)
        if len(t) < 40: continue
        v, t = simp(v, t, 420); vv.append(v); tt.append(t + o); cc.append(np.repeat(np.r_[v.mean(0), c][None], len(v), 0)); o += len(v)
    v, t, c = np.vstack(vv), np.vstack(tt), np.vstack(cc); n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); vn = np.zeros_like(v); [np.add.at(vn, t[:, e], n) for e in range(3)]; vn /= np.linalg.norm(vn, axis=1)[:, None] + 1e-9
    meta['meshes']['shard'] = dict(n=len(v), t=len(t), pos=put(v), nor=put(np.c_[vn * 127, 0 * c[:, 0]].round().astype(np.int8)), cell=put(c.astype(F)), idx=put(t.astype(np.uint32)))
    open(f'{OUT}/head.bin', 'wb').write(b''.join(blob)); json.dump(meta, open(f'{OUT}/head.json', 'w')); log('完成', {k: v['t'] for k, v in meta['meshes'].items()}, off)
