"""Characters: CC0 MakeHuman body + own clothing. Jacket, sleeves, trousers and vest are grids draped with a small PBD cloth solver
against the body, so the creases are simulated. Output: people.bin/json (skinned, 21 bones)."""
import sys, json, gzip, struct, numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, gaussian_filter1d
import bpy  # noqa: registers mathutils
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from PIL import Image
A, OUT = sys.argv[1] + '/', sys.argv[2]
nz = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-9)
def load(f):
    b = gzip.decompress(open(A + f, 'rb').read()); n = struct.unpack('<I', b[4:8])[0]; j = json.loads(b[8:8 + n]); base = (8 + n + 3) // 4 * 4
    T = {'Uint32Array': '<u4', 'Uint8Array': 'u1', 'Float32Array': '<f4', 'Uint16Array': '<u2'}
    return j['meta'], {a['name']: np.frombuffer(b, T[a['type']], a['length'], base + a['offset']).copy() for a in j['arrays']}
BM, BA = load('base.pack'); TM, TA = load('targets.pack')
def target(V, name, w):
    o, n, s = TM['targets'][name]; i = np.cumsum(TA['idx'][o:o + n].astype(int)) & 0xffff   # indices and deltas are both stored as running differences
    d = np.stack([np.cumsum((TA[k + 'lo'][o:o + n].astype('u2') | (TA[k + 'hi'][o:o + n].astype('u2') << 8)).astype(int)).astype('u2').astype('i2') for k in 'xyz'], 1) * s; V[i] += d * w
RB = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'clavR', 'uarmL', 'uarmR', 'larmL', 'larmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'toeL', 'toeR']; RI = {n: i for i, n in enumerate(RB)}
names = [b['name'] for b in BM['bones']]; par = {b['name']: b['parent'] for b in BM['bones']}
def red(n):
    s = n[-1] if n[-2:-1] == '.' else ''; b = n.split('.')[0]
    for k, v in (('upperarm', 'uarm'), ('lowerarm', 'larm'), ('wrist', 'hand'), ('metacarpal', 'hand'), ('finger', 'hand'), ('clavicle', 'clav'), ('shoulder', 'clav'), ('upperleg', 'thigh'), ('lowerleg', 'shin'), ('foot', 'foot'), ('toe', 'toe')):
        if b.startswith(k): return RI[v + s]
    if b in ('root', 'pelvis', 'spine05'): return 0
    if b == 'spine04': return 1
    if b.startswith('spine') or b == 'breast': return 2
    if b.startswith('neck'): return 3
    return 4
RED = np.array([red(n) for n in names]); F4 = BA['faceVerts'].reshape(-1, 4); FU = BA['faceUVs'].reshape(-1, 4); UVB = BA['uvs'].reshape(-1, 2); NB = len(BA['regions'])
WO = np.zeros((NB, len(names)), 'f4'); vi = np.repeat(np.arange(NB), np.diff(BA['wOff'].astype(int))); np.add.at(WO, (vi, BA['wBone']), BA['wVal']); WO /= WO.sum(1, keepdims=True) + 1e-9
W = np.zeros((NB, 21), 'f4'); [np.add.at(W.T, RED[i], WO[:, i]) for i in range(len(names))]; DOM = W.argmax(1); BODY = BA['regions'] != 255

def cloth(X, stretch, body, thick, pins, it=170, grav=-.0011, seed=0, shear=.35, closed=True):
    """X: (rows, cols, 3); stretch: extra length along rows, extra width around"""
    r = np.random.default_rng(seed); tree, bp, bn = body; m, n, _ = X.shape; X = X + gaussian_filter(r.normal(0, 1, X.shape), (1.6, 2.2, 0), mode=('nearest', 'wrap', 'nearest')) * .012; V = np.zeros_like(X); P0 = X.copy()
    ax = lambda k, a: np.roll(X0, -k, a); X0 = P0; Ls = np.linalg.norm(X0[1:] - X0[:-1], axis=2) * (1 + stretch[0]); Lt = np.linalg.norm(np.roll(X0, -1, 1) - X0, axis=2) * (1 + stretch[1]); Lb = Ls[:-1] + Ls[1:]; Ld = np.linalg.norm(np.roll(X0, -1, 1)[1:] - X0[:-1], axis=2) * (1 + .5 * sum(stretch)); w = np.ones((m, n, 1)); w[pins] = 0
    def solve(X, a, b, L, wa, wb, k):
        d = X[b] - X[a]; l = np.linalg.norm(d, axis=2, keepdims=True) + 1e-9; c = k * (l - L[..., None]) / l * d / (wa + wb + 1e-9); X[a] += wa * c; X[b] -= wb * c
    for t in range(it):
        V *= .965; V[..., 1] += grav * .04; Y = X; X = X + V * w
        for sub in range(5):
            for o in (0, 1): a, b = np.s_[o:-1:2], np.s_[o + 1::2]; solve(X, a, b, Ls[o::2], w[a], w[b], 1.)
            for o in (0, 1):
                ja = np.arange(o, n, 2); jb = (ja + 1) % n; a, b = np.s_[:, ja], np.s_[:, jb]; Xa, Xb = X[a], X[b]; d = Xb - Xa; l = np.linalg.norm(d, axis=2, keepdims=True) + 1e-9; c = (l - Lt[:, ja][..., None]) / l * d / (w[a] + w[b] + 1e-9); X[a] = Xa + w[a] * c; X[b] = Xb - w[b] * c
            Xr = np.roll(X, -1, 1); d = Xr[1:] - X[:-1]; l = np.linalg.norm(d, axis=2, keepdims=True) + 1e-9; c = shear * .5 * (l - Ld[..., None]) / l * d; X[:-1] += c * w[:-1]; Xr2 = np.zeros_like(X); Xr2[1:] -= c; X += np.roll(Xr2, 1, 1) * w
            d = X[2:] - X[:-2]; l = np.linalg.norm(d, axis=2, keepdims=True) + 1e-9; k_ = np.where(l < Lb[..., None] * .86, .22, 0) * (l - Lb[..., None] * .86) / l * d; X[2:] -= k_ * w[2:] * .5; X[:-2] += k_ * w[:-2] * .5
            d2 = np.roll(X, -2, 1) - X; X = X + 0
        _, q = tree.query(X.reshape(-1, 3), k=3); q = q.reshape(m, n, 3); g = nz(bn[q].mean(2)); dist = ((X - bp[q].mean(2)) * g).sum(-1); pen = np.clip(thick - dist, 0, .05)[..., None]; X = X + g * pen * w; V = (X - Y) * np.where(pen > 0, .5, 1.)
    return gaussian_filter(X, (.45, .45, 0), mode=('nearest', 'wrap', 'nearest'))

class Out:
    def __init__(s): s.parts = {}
    def add(s, name, P, U, C, W, tris, tris1=None, mat='cloth', N=None):
        P = np.asarray(P, float).reshape(-1, 3); U = np.asarray(U, float).reshape(-1, 2); k = len(P); C = np.broadcast_to(np.asarray(C, float), (k, 4)); tris = np.asarray(tris, int).reshape(-1, 3)
        if N is None:
            _, uq, inv = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); fn = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]]); N = np.zeros((len(uq), 3)); [np.add.at(N, inv[tris[:, i]], fn) for i in range(3)]; N = nz(N)[inv]
        o = np.argsort(-W, 1)[:, :4]; ww = np.take_along_axis(W, o, 1); ww = ww / ww.sum(1, keepdims=True); q = np.round(ww * 255).astype(int); q[:, 0] += 255 - q.sum(1)
        s.parts[name] = dict(P=P, N=N, U=U, C=C, B=o, W=q, I=tris, I1=tris if tris1 is None else np.asarray(tris1, int).reshape(-1, 3), mat=mat)
def grid(m, n, flip=False, step=1, mask=None):
    ii = list(range(0, m - 1, step)); jj = list(range(0, n, step)); T = []
    for i in ii:
        for j in jj:
            if mask is not None and not mask[min(i, m - 2), min(j, n - 1)]: continue
            a, b = i * (n + 1) + j, i * (n + 1) + min(j + step, n); c, d = min(i + step, m - 1) * (n + 1) + j, min(i + step, m - 1) * (n + 1) + min(j + step, n); T += [[a, b, c], [b, d, c]] if not flip else [[a, c, b], [b, c, d]]
    return np.array(T)
def close(X): return np.concatenate([X, X[:, :1]], 1)

def person(tag, sex, tall):
    V = BA['positions'].reshape(-1, 3).astype(float).copy(); target(V, f'macrodetails/caucasian-{sex}-young', 1.)
    if TM['targets'][f'macrodetails/universal-{sex}-young-averagemuscle-averageweight'][1]: target(V, f'macrodetails/universal-{sex}-young-averagemuscle-averageweight', 1.)
    if tall: target(V, f'macrodetails/height/{sex}-young-averagemuscle-averageweight-' + ('maxheight' if tall > 0 else 'minheight'), abs(tall))
    V *= .1; bodyF = F4[BODY[F4].all(1)]; V[:, 1] -= V[np.unique(bodyF)][:, 1].min(); J = {k: V[v].mean(0) for k, v in BM['joints'].items()}; H = lambda b: J[b + '____head']; Tl = lambda b: J[b + '____tail']
    print(tag, 'height', V[np.unique(bodyF)][:, 1].max(), 'hand', H('wrist.L'), 'upperarm', H('upperarm01.L'), 'hip', H('upperleg01.L'), 'ankle', H('foot.L'))
    tri = np.concatenate([bodyF[:, [0, 1, 2]], bodyF[:, [0, 2, 3]]]); dom = DOM[tri]; O = Out()
    def bvh(bones): s = np.isin(dom, bones).any(1); return BVHTree.FromPolygons([Vector(v) for v in V], tri[s].tolist()), tri[s]
    def cloud(tr, P=V):
        a, b, c = P[tr[:, 0]], P[tr[:, 1]], P[tr[:, 2]]; n = nz(np.cross(b - a, c - a)); return (lambda Q, N: (cKDTree(Q), Q, N))(np.concatenate([(a + b + c) / 3, a * .6 + b * .2 + c * .2, a * .2 + b * .6 + c * .2]), np.concatenate([n] * 3))
    def far(B, o, d):
        best = np.nan; p = Vector(o); acc = 0; d = Vector(d)
        for _ in range(8):
            h = B.ray_cast(p, d); 
            if h[0] is None: break
            acc = (h[0] - Vector(o)).length; best = acc; p = h[0] + d * 1e-4
        return best
    def fill(R):
        for i in range(R.shape[0]):
            b = np.isnan(R[i])
            if b.any() and not b.all(): x = np.arange(R.shape[1]); R[i, b] = np.interp(x[b], x[~b], R[i, ~b], period=R.shape[1])
        for j in range(R.shape[1]):
            b = np.isnan(R[:, j]); x = np.arange(R.shape[0]); R[b, j] = np.interp(x[b], x[~b], R[~b, j])
        return R
    kd = cKDTree(V[BODY]); WB = W[BODY]
    def weights(X, allow, sm=(2, 2)):
        d, q = kd.query(X.reshape(-1, 3), k=12); w = (WB[q] * (1 / (d + .01))[..., None]).sum(1); m = np.zeros(21); m[allow] = 1; w = w * m + 1e-6 * m; w /= w.sum(1, keepdims=True); w = w.reshape(*X.shape[:2], 21); w = gaussian_filter(w, (*sm, 0), mode=('nearest', 'wrap', 'nearest')); return w / w.sum(-1, keepdims=True)
    # ---- torso ------------------------------------------------------------------------------------------------
    TB = [RI[k] for k in ('hips', 'spine', 'chest', 'neck', 'clavL', 'clavR', 'thighL', 'thighR')]; Bt, trt = bvh(TB); yh = H('upperleg01.L')[1]; hem = yh - .16; arm = H('upperarm01.L')[1] - .045; m, n = 72, 72; th = np.linspace(0, 2 * np.pi, n, endpoint=False); mid = lambda y: np.interp(y, [H('spine05')[1], H('spine03')[1], H('spine01')[1], H('neck01')[1]], [H('spine05')[2] + .03, H('spine03')[2] + .03, H('spine01')[2] + .035, H('neck01')[2] + .02])
    s = np.linspace(0, 1, m); k = .72; Y = np.where(s < k, hem + (arm - hem) * s / k, arm + .02 * (s - k) / (1 - k)); ph = np.where(s < k, 0, ((s - k) / (1 - k))**1.0 * 1.17); org = np.c_[Y * 0, Y, [mid(y) for y in Y]]; dirs = np.stack([np.sin(th)[None] * np.cos(ph)[:, None], np.broadcast_to(np.sin(ph)[:, None], (m, n)), np.cos(th)[None] * np.cos(ph)[:, None]], -1)
    R = fill(np.array([[far(Bt, org[i], dirs[i, j]) for j in range(n)] for i in range(m)])); R = gaussian_filter(R, (2.2, 2.2), mode=('nearest', 'wrap')); up = np.clip((s - .8) / .2, 0, 1)
    R = R + (.040 - .018 * up)[:, None]; R[:int(m * .3)] = np.maximum(R[:int(m * .3)], gaussian_filter1d(R[int(m * .12)], 6, mode='wrap') * .985); X = org[:, None] + dirs * R[..., None]; bod = cloud(trt); X[0] = X[0].mean(0) + (X[0] - X[0].mean(0)) * [.97, 1, .97]; C = cloth(X, (.17, .05), bod, .016, np.s_[[0, -1, -2]], seed=1, it=200)
    # waist drawcord + collar
    cn = C[-1].mean(0); ring = []; 
    for q, (dy, sc) in enumerate(((.018, .93), (.040, .90), (.056, .93), (.060, 1.0), (.045, 1.07), (.020, 1.10))): p = cn + (C[-1] - cn) * [sc, .35, sc] + [0, dy, .004]; ring.append(p)
    CT = np.concatenate([C, np.array(ring)]); mt = len(CT); wt = weights(CT, [0, 1, 2, 3, 5, 6, 13, 14], (3, 2)); wt[mt - 6:] = wt[mt - 7]; 
    # the skirt of the jacket rides on the thighs, otherwise a raised knee pushes through it
    drop = np.clip((yh + .03 - CT[..., 1]) / .15, 0, 1)**.8 * .84; lr = np.clip(.5 + CT[..., 0] / .20, 0, 1); wt[..., 13:15] = 0; wt /= wt.sum(-1, keepdims=True); wt *= (1 - drop)[..., None]; wt[..., 13] += drop * lr; wt[..., 14] += drop * (1 - lr); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(CT, axis=0), axis=2).mean(1))]; uv = lambda X_, L_, r_: np.stack(np.meshgrid(np.linspace(0, r_, X_.shape[1] + 1), L_), -1)
    O.add('jacket', close(CT), uv(CT, L, 1.15), (1, 0, 0, 0), close(wt).reshape(-1, 21), grid(mt, n), grid(mt, n, step=3), 'cloth')
    jac = cloud(grid(m, n), close(C).reshape(-1, 3))
    # ---- vest: draped over the jacket -------------------------------------------------------------------------
    a, b = int(m * .20), int(m * .965); Xv = C[a:b].copy(); Xv = gaussian_filter(Xv, (3, 3, 0), mode=('nearest', 'wrap', 'nearest')); cen = Xv.mean(1, keepdims=True); Xv = cen + (Xv - cen) * [1.05, 1, 1.06]; Cv = cloth(Xv, (.07, .03), jac, .006, np.s_[[-1]], it=120, seed=2); mv = len(Cv); wv = weights(Cv, [0, 1, 2, 5, 6], (3, 2)); g = np.linspace(0, 1, mv)[:, None]; tt = np.abs(np.angle(np.exp(1j * th)))[None]; side = np.abs(np.abs(np.angle(np.exp(1j * (th - np.pi / 2)))) - 0)[None]; side = np.minimum(np.abs(np.angle(np.exp(1j * (th - np.pi / 2)))), np.abs(np.angle(np.exp(1j * (th + np.pi / 2)))))[None]
    hole = (side < .52 * np.clip((g - .60) / .10, 0, 1)) & (g > .60); neck = (tt < .62 * np.clip((g - .55) / .45, 0, 1)**.9); mask = ~(hole | neck); O.add('vest', close(Cv), np.stack(np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, mv)), -1), (1, 0, 0, 0), close(wv).reshape(-1, 21), grid(mv, n), grid(mv, n, step=2), 'vest')
    # ---- limbs ------------------------------------------------------------------------------------------------
    def limb(name, pts, bones, seg, ease, stretch, rows, r0, seed, allow, cuff):
        B, tr = bvh([RI[k] for k in bones]); pts = np.array(pts); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; t = np.linspace(0, d[-1], rows); Pc = np.stack([np.interp(t, d, pts[:, i]) for i in range(3)], 1); Pc = gaussian_filter1d(Pc, rows * .05, axis=0, mode='nearest'); T = nz(np.gradient(Pc, axis=0)); ref = np.array([0, 0, 1.]); Bn = nz(np.cross(T, ref)); Nn = np.cross(Bn, T); a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
        D_ = Bn[:, None] * np.cos(a)[None, :, None] + Nn[:, None] * np.sin(a)[None, :, None]; R = np.array([[far(B, Pc[i], D_[i, j]) for j in range(seg)] for i in range(rows)]); R[R > r0 * 2.2] = np.nan; R = fill(R); R = gaussian_filter(R, (2, 2), mode=('nearest', 'wrap')); x = t / t[-1]; R = R + np.interp(x, [0, .5, .93, 1], ease)[:, None]; X = Pc[:, None] + D_ * R[..., None]; c = cloth(X, stretch, cloud(tr), .008, np.s_[[0, 1, -2, -1]], seed=seed, it=190)
        w = weights(c, [RI[k] for k in allow], (2.5, 2)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=2).mean(1))]; O.add(name, close(c), uv(c, L, 2 * np.pi * r0), (1, 0, 0, 0), close(w).reshape(-1, 21), grid(rows, seg), grid(rows, seg, step=3), 'pants' if 'leg' in name else 'cloth'); return c
    for S in 'LR':
        sgn = 1 if S == 'L' else -1; ua, la, wr = H('upperarm01.' + S), H('lowerarm01.' + S), H('wrist.' + S); st = ua + (H('clavicle.' + S) - ua) * .16 + [0, -.012, 0]; en = wr + nz(wr - la) * .012
        limb('sleeve' + S, [st, ua + (la - ua) * .25, la, en], ['uarm' + S, 'larm' + S, 'clav' + S], 30, [.034, .026, .020, .010], (.17, .04), 54, .062, 5 + sgn, ['clav' + S, 'uarm' + S, 'larm' + S], 1)
        hp, kn, an = H('upperleg01.' + S), H('lowerleg01.' + S), H('foot.' + S); limb('leg' + S, [hp + [0, .05, 0], kn, an + [0, .015, 0]], ['thigh' + S, 'shin' + S], 34, [.020, .030, .034, .026], (.13, .03), 66, .085, 9 + sgn, ['hips', 'thigh' + S, 'shin' + S], 1)
    # ---- hands: curl the fingers with the original finger weights, then collapse to one bone --------------------
    info = {}
    for S in 'LR':
        P = V.copy(); wr = H('wrist.' + S); fd = nz(Tl('finger3-1.' + S) - H('metacarpal2.' + S)); ac = nz(H('finger2-1.' + S) - H('finger5-1.' + S)); pn = nz(np.cross(fd, ac)) * (1 if S == 'R' else -1); 
        if np.dot(pn, nz(H('finger1-3.' + S) - H('finger2-1.' + S))) < 0 and False: pn = -pn
        if pn[1] > 0: pn = -pn    # palms face down/in for the A-pose
        ang = {'R': (1.05, 1.25, .8), 'L': (.35, .45, .3)}[S]; Mx = {n: (np.eye(3), np.zeros(3)) for n in names}
        def rot(ax, a): K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
        for f in range(1, 6):
            for q in (1, 2, 3):
                b = f'finger{f}-{q}.{S}'; p = f'finger{f}-{q - 1}.{S}' if q > 1 else None; dr = nz(Tl(b) - H(b)); ax = nz(np.cross(dr, pn)); a = ang[q - 1]
                if f == 1: ax = nz(np.cross(dr, nz(pn * .9 - ac * .8))); a *= (.45, .45, .5)[q - 1]
                R0, t0 = Mx[p] if p else (np.eye(3), np.zeros(3)); Rl = rot(ax, a); h = H(b); R1 = R0 @ Rl; t1 = R0 @ (h - Rl @ h) + t0; Mx[b] = (R1, t1)
        hv = np.where((DOM == RI['hand' + S]) & BODY)[0]; Q = np.zeros((len(hv), 3))
        for i, nme in enumerate(names): w_ = WO[hv, i]; s_ = w_ > 0; R1, t1 = Mx[nme]; Q[s_] += w_[s_, None] * (P[hv][s_] @ R1.T + t1)
        P[hv] = Q; s_ = (DOM[bodyF] == RI['hand' + S]).any(1); f = bodyF[s_]; u, inv = np.unique(f, return_inverse=True); inv = inv.reshape(-1, 4); T_ = np.concatenate([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]]); p = P[u]
        fn = np.cross(p[T_[:, 1]] - p[T_[:, 0]], p[T_[:, 2]] - p[T_[:, 0]]); vn = np.zeros_like(p); [np.add.at(vn, T_[:, i], fn) for i in range(3)]; p = p + nz(vn) * .0025; ww = np.zeros((len(u), 21)); ww[:, RI['hand' + S]] = 1; O.add('hand' + S, p, p[:, [0, 2]], (1, 0, 0, 0), ww, T_, None, 'glove')
        pc = (H('finger2-1.' + S) + H('finger5-1.' + S)) / 2 * .62 + wr * .38; info['grip' + S] = dict(c=(pc + pn * .030).tolist(), a=ac.tolist(), palm=pn.tolist(), f=fd.tolist())
    # ---- head -------------------------------------------------------------------------------------------------
    s_ = np.isin(DOM[bodyF], [3, 4]).any(1); f = bodyF[s_]; fu = FU[BODY[F4].all(1)][s_]; key = f.astype('i8') * 100000 + fu; u, inv = np.unique(key, return_inverse=True); inv = inv.reshape(-1, 4); p = V[u // 100000]; T_ = np.concatenate([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]]); O.add('head', p, UVB[u % 100000], (1, 0, 0, 0), W[u // 100000], T_, None, 'skin')
    em, ea = load('proxies/eyes_low-poly.pack'); rf = ea['refs'].reshape(-1, 3); wg = ea['weights'].reshape(-1, 3); sc = np.array([abs(V[a_][i] - V[b_][i]) / d_ for i, (a_, b_, d_) in enumerate(em['scale'])]); ep = (V[rf] * wg[..., None]).sum(1) + ea['offsets'].reshape(-1, 3) * sc; fs = ea['faceSizes']; q0 = np.r_[0, np.cumsum(fs)][:-1]; fv = ea['faceVerts']; T_ = [[fv[o], fv[o + i], fv[o + i + 1]] for o, z in zip(q0, fs) for i in range(1, z - 1)]
    ei = np.asarray(Image.open(A + 'textures/eyes_brown.png').convert('RGB').resize((256, 256))) / 255.; ec = np.zeros((len(ep), 4)); eu = ea['uvs'].reshape(-1, 2)[ea['faceUVs']]; ec[fv, :3] = ei[np.clip(((1 - eu[:, 1]) * 256).astype(int), 0, 255), np.clip((eu[:, 0] * 256).astype(int), 0, 255)]**2.2; ww = np.zeros((len(ep), 21)); ww[:, 4] = 1; O.add('eyes', ep, ep[:, :2], ec, ww, T_, None, 'eye')
    # beanie: grid over the skull
    hc = V[(DOM == 4) & BODY]; Bh, _ = bvh([4, 3]); top = hc[:, 1].max(); c = np.array([0, top - .105, hc[:, 2].min() + (hc[:, 2].max() - hc[:, 2].min()) * .46]); mh, nh = 26, 48; a = np.linspace(0, 2 * np.pi, nh, endpoint=False); e = np.linspace(-.10, 1.53, mh); d = np.stack([np.sin(a)[None] * np.cos(e)[:, None], np.broadcast_to(np.sin(e)[:, None], (mh, nh)), np.cos(a)[None] * np.cos(e)[:, None]], -1); o0 = c + np.stack([0 * a, -.028 * (1 - np.cos(a)) * .5 * 1.3, 0 * a], -1)[None] * np.exp(-np.clip(e, 0, 9) * 2)[:, None, None]
    R = fill(np.array([[far(Bh, o0[i, j], d[i, j]) for j in range(nh)] for i in range(mh)])); R = np.minimum(R, .135); R = gaussian_filter(R, (1.5, 2), mode=('nearest', 'wrap')); x = np.linspace(0, 1, mh)[:, None]; R = R + .007 + .009 * (x < .24) + .012 * np.sin(x * np.pi)**2 + .0016 * np.sin(a * 24)[None] * (1 - x) + .003 * gaussian_filter(np.random.default_rng(3).normal(0, 1, R.shape), 2, mode='wrap') * 4; bx = o0 + d * R[..., None]; ww = np.zeros((mh * (nh + 1), 21)); ww[:, 4] = 1; O.add('beanie', close(bx), uv(bx, np.linspace(0, .25, mh), .56), (1, 0, 0, 0), ww, grid(mh, nh), None, 'knit')
    # hood lying on the shoulders
    nc = C[-1].mean(0); mm, nn = 14, 44; a = np.linspace(0, 2 * np.pi, nn, endpoint=False); q = np.linspace(0, 2 * np.pi, mm); bk = .5 - .5 * np.cos(a); hx = []
    for t_ in q: rr = .020 + .050 * bk**1.5; ra = .078 + .030 * bk; hx.append(np.c_[np.sin(a) * (ra + rr * np.cos(t_)), nc[1] + .012 - .035 * bk + rr * np.sin(t_) * (.75 + .25 * np.cos(3 * a)), nc[2] + np.cos(a) * (ra + rr * np.cos(t_)) - .01])
    hx = np.array(hx); hx += gaussian_filter(np.random.default_rng(8).normal(0, 1, hx.shape), (1.3, 2.2, 0), mode='wrap') * .028; hx[-1] = hx[0]; O.add('hood', close(hx), uv(hx, np.linspace(0, .3, mm), .6), (1, 0, 0, 0), close(np.broadcast_to(np.eye(21)[2] * .8 + np.eye(21)[3] * .2, (mm, nn, 21))).reshape(-1, 21), grid(mm, nn, flip=True), None, 'cloth')
    # boots from a CC0 shoe proxy
    sm, sa = load('proxies/shoes_shoes03.pack'); rf = sa['refs'].reshape(-1, 3); wg = sa['weights'].reshape(-1, 3); sc = np.array([abs(V[a_][i] - V[b_][i]) / d_ for i, (a_, b_, d_) in enumerate(sm['scale'])]); sp = (V[rf] * wg[..., None]).sum(1) + sa['offsets'].reshape(-1, 3) * sc; fv = sa['faceVerts'].reshape(-1, 4); fu = sa['faceUVs'].reshape(-1, 4); key = fv.astype('i8') * 100000 + fu; u, inv = np.unique(key, return_inverse=True); inv = inv.reshape(-1, 4); p = sp[u // 100000]; cen = np.where(p[:, :1] > 0, 1, -1); d, q = kd.query(p, k=6); w = WB[q].mean(1); m_ = np.zeros(21); m_[13:] = 1; w = w * m_ + 1e-6; w /= w.sum(1, keepdims=True); O.add('boots', p, sa['uvs'].reshape(-1, 2)[u % 100000], (1, 0, 0, 0), w, np.concatenate([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]]), None, 'boot')
    # backpack
    mb, nb = 40, 56; a = np.linspace(0, 2 * np.pi, nb, endpoint=False); e = np.linspace(-np.pi / 2, np.pi / 2, mb); pw = lambda x, k: np.sign(x) * np.abs(x)**k; bw = np.stack([.150 * pw(np.cos(e), .35)[:, None] * pw(np.sin(a), .55)[None], np.broadcast_to(.235 * pw(np.sin(e), .55)[:, None], (mb, nb)), .095 * pw(np.cos(e), .4)[:, None] * pw(np.cos(a), .5)[None]], -1); y = bw[..., 1] / .235; bw[..., 2] *= 1 - .22 * np.clip(y, 0, 1)**2; bulge = np.where(bw[..., 2] < 0, 1, 0); bw[..., 2] -= bulge * .028 * np.exp(-((y + .35) / .42)**4) * np.exp(-(bw[..., 0] / .105)**6); bw += gaussian_filter(np.random.default_rng(4).normal(0, 1, bw.shape), (2, 2, 0), mode='wrap') * .022; back = C[int(m * .62), n // 2]; bc = np.array([0, back[1] - .02, back[2] - .088]); bp_ = bw + bc; O.add('pack', close(bp_), np.stack(np.meshgrid(np.linspace(0, 1, nb + 1), np.linspace(0, 1, mb)), -1), (1, 0, 0, 0), np.tile(np.eye(21)[2] * .85 + np.eye(21)[1] * .15, (mb * (nb + 1), 1)), grid(mb, nb), None, 'pack')
    sv, si = [], []; ss = 26
    for sd in (-1, 1):
        for i, t_ in enumerate(np.linspace(0, 1, ss)):   # shoulder straps follow the jacket surface
            j_ = th[None] * 0; ix = np.interp(t_, [0, .45, 1], [m * .60, m - 1.5, m * .56]); an_ = np.interp(t_, [0, .45, 1], [.55, 1.35, 2.75]) * sd; i0 = int(ix); jx = int(round((an_ % (2 * np.pi)) / (2 * np.pi) * n)) % n; c0 = C[min(i0, m - 1), jx]; nn_ = nz(c0 - np.array([0, c0[1] - .05, mid(c0[1])])); w_ = nz(np.cross(nn_, [0, 1, 0.01])); sv += [c0 + nn_ * .016 - w_ * .024, c0 + nn_ * .020, c0 + nn_ * .016 + w_ * .024]
            if i: k0 = len(sv) - 6; si += [[k0 + q_, k0 + q_ + 1, k0 + q_ + 3] for q_ in (0, 1)] + [[k0 + q_ + 1, k0 + q_ + 4, k0 + q_ + 3] for q_ in (0, 1)]
    sv = np.array(sv).reshape(2, ss, 3, 3); sv = gaussian_filter1d(sv, 1.6, axis=1, mode='nearest').reshape(-1, 3); O.add('straps', sv, sv[:, [1, 0]], (1, 0, 0, 0), np.tile(np.eye(21)[2], (len(sv), 1)), si, None, 'strap')
    JN = dict(hips='spine05', spine='spine04', chest='spine02', neck='neck01', head='head'); hd = {}
    for b in RB:
        s_ = b[-1]; q = JN.get(b) or {'clav': 'clavicle.', 'uarm': 'upperarm01.', 'larm': 'lowerarm01.', 'hand': 'wrist.', 'thigh': 'upperleg01.', 'shin': 'lowerleg01.', 'foot': 'foot.', 'toe': 'toe1-1.'}[b[:-1]] + s_; hd[b] = H(q).tolist()
    info.update(joints=hd, headtop=float(top), brow=[0, float(top - .115), float(hc[:, 2].max() - .012)]); return O, info

J = {}; blob = b''
def put(a):
    global blob; blob += b'\0' * (-len(blob) % 4); o = len(blob); blob += a.tobytes(); return o
if __name__ == '__main__':
    from multiprocessing import Pool
    with Pool(2) as pool: res = pool.starmap(person, [('m', 'male', .15), ('f', 'female', 0)])
    for tag, (O, info) in zip('mf', res):
        J[tag] = dict(info=info, bones=RB, parts={})
        for n, p in O.parts.items():
            lo, hi = p['P'].min(0), p['P'].max(0); um = max(1., float(np.abs(p['U']).max())); q = np.round((p['P'] - lo) / (hi - lo + 1e-9) * 65535).astype('<u2'); i1 = p['I1']; i1 = i1[(i1[:, 0] != i1[:, 1]) & (i1[:, 1] != i1[:, 2])]
            J[tag]['parts'][n] = dict(mat=p['mat'], n=len(q), t=len(p['I']), t1=len(i1), lo=lo.tolist(), hi=hi.tolist(), um=um, p=put(np.c_[q, q[:, :1] * 0]), nr=put(np.c_[np.round(p['N'] * 127), p['N'][:, 0] * 0].astype('i1')), uv=put(np.round(p['U'] / um * 32767).astype('<i2')), c=put(np.clip(np.round(p['C'] * 255), 0, 255).astype('u1')), b=put(p['B'].astype('u1')), w=put(p['W'].astype('u1')), i=put(p['I'].astype('<u2')), i1=put(i1.astype('<u2')))
        print(tag, {k: v['t'] for k, v in J[tag]['parts'].items()}, 'total', sum(v['t'] for v in J[tag]['parts'].values()))
    open(OUT + '/people.bin', 'wb').write(blob); json.dump(J, open(OUT + '/people.json', 'w')); print('MB', len(blob) / 1e6)
