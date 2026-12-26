"""Builds every forest mesh (trees, saplings, shrubs, spruce, fern, grass, log, stump, rocks, debris) and packs them to models.bin/json."""
import sys, json, numpy as np, bpy, bmesh
from mathutils import Vector, noise as mn
from mathutils.bvhtree import BVHTree
from PIL import Image
OUT, BARKDISP = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(3)
D = np.asarray(Image.open(BARKDISP).convert('F').resize((1024, 1024))).astype('f4'); D = D / max(1, D.max()); D = np.clip((D - np.median(D)) / (np.percentile(D, 99.5) - np.percentile(D, 1)), -.5, 1)
def samp(u, v): return D[((1 - v) * 1024).astype(int) % 1024, (u * 1024).astype(int) % 1024]
nrmz = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-9)

class Mesh:
    def __init__(s): s.P, s.N, s.U, s.C, s.I, s.n = [], [], [], [], [], 0
    def add(s, P, N, U, C, I):
        P = np.asarray(P, 'f4').reshape(-1, 3); k = len(P); C = np.broadcast_to(np.asarray(C, 'f4'), (k, 4))
        s.P.append(P); s.N.append(np.asarray(N, 'f4').reshape(-1, 3)); s.U.append(np.asarray(U, 'f4').reshape(-1, 2)); s.C.append(C); s.I.append(np.asarray(I, 'i8').reshape(-1, 3) + s.n); s.n += k
    def get(s): return [np.concatenate(x) for x in (s.P, s.N, s.U, s.C, s.I)] if s.n else None

def frames(P):
    T = nrmz(np.gradient(P, axis=0)); a = np.array([1., 0, 0]) if abs(T[0][0]) < .8 else np.array([0, 0, 1.]); n = nrmz(np.cross(T[0], a)); Ns = []
    for t in T: n = nrmz(n - t * np.dot(n, t)); Ns.append(n)
    Ns = np.array(Ns); return T, Ns, np.cross(T, Ns)

def tube(M, P, R, seg, tile=(1., 1.), wrap=None, disp=0., rfun=None, col=(1, 0, 0, 0), ao=None, v0=0., cap=False):
    """swept tube with analytic-ish normals from the displaced surface; tangent-space bark comes from the texture"""
    P = np.asarray(P, float); R = np.asarray(R, float); n = len(P); T, A, B = frames(P); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    th = np.linspace(0, 2 * np.pi, seg + 1); k = wrap or max(1, round(2 * np.pi * R.mean() / tile[0])); u = np.broadcast_to(th / (2 * np.pi) * k, (n, seg + 1)); v = np.broadcast_to((L / tile[1] + v0)[:, None], (n, seg + 1))
    r = np.broadcast_to(R[:, None], (n, seg + 1)).copy()
    if rfun is not None: r = rfun(r, L[:, None], th[None, :])
    if disp: r = r + disp * samp(u, v)
    r[:, -1] = r[:, 0]
    dirs = A[:, None] * np.cos(th)[None, :, None] + B[:, None] * np.sin(th)[None, :, None]; Q = P[:, None] + dirs * r[..., None]
    dv = np.gradient(Q, axis=0); du = np.roll(Q[:, :-1], -1, 1) - np.roll(Q[:, :-1], 1, 1); du = np.concatenate([du, du[:, :1]], 1); N = nrmz(np.cross(du, dv)); N = np.where((N * dirs).sum(-1, keepdims=True) < 0, -N, N)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing='ij'); a = i * (seg + 1) + j; b = a + 1; c = a + seg + 1; d = c + 1
    C = np.tile(np.array(col, 'f4'), (n * (seg + 1), 1))
    if ao is not None: C[:, 0] = np.clip(ao(Q.reshape(-1, 3)), 0, 1)
    M.add(Q, N, np.stack([u, v], -1), C, np.stack([np.stack([a, b, c], -1), np.stack([b, d, c], -1)], 2))
    if cap:
        for e, s_ in ((0, -1), (-1, 1)):
            ring = Q[e, :-1]; cc = ring.mean(0); PP = np.r_[[cc], ring]; I = [[0, 1 + q, 1 + (q + 1) % seg] if s_ > 0 else [0, 1 + (q + 1) % seg, 1 + q] for q in range(seg)]
            M.add(PP, np.tile(T[e] * s_, (seg + 1, 1)), np.r_[[[.5, .5]], np.c_[np.cos(th[:-1]) * .5 + .5, np.sin(th[:-1]) * .5 + .5]], (1, 0, 0, 1), I)

def path(p, d, L, n, wob, up=0., droop=0.):
    d = nrmz(np.array(d, float)); P = [np.array(p, float)]; w = rng.normal(0, 1, 3)
    for i in range(n - 1): w = .7 * w + .7 * rng.normal(0, 1, 3); d = nrmz(d + wob * w + np.array([0, 0, up - droop * i / n])); P.append(P[-1] + d * L / (n - 1))
    return np.array(P)

def leafcard(M, p, d, size, cells):
    """one hanging dead leaf: 2x3 bent strip in the leaf atlas"""
    c = rng.choice(cells); j, k = divmod(c, 4); d = nrmz(d + rng.normal(0, .5, 3) + [0, 0, -.6]); s = nrmz(np.cross(d, rng.normal(0, 1, 3))); n = np.cross(s, d); b = rng.uniform(-.8, .8); cu = rng.uniform(-.4, .4)
    gx, gy = np.meshgrid([-1, 0, 1], [0, .5, 1]); gx = gx.ravel(); gy = gy.ravel(); h = b * gy**2 * .5 + cu * np.abs(gx) * .3
    P = p + (s * (gx * .5)[:, None] + d * gy[:, None] + n * h[:, None]) * size; N = nrmz(n + s * (-cu * np.sign(gx) * .5)[:, None] - d * (b * gy)[:, None])
    U = np.c_[(k + .5 + gx * .49) / 4, 1 - (j + .01 + gy * .98 * 1.0) / 4]; U[:, 1] = 1 - (j + 1 - (.005 + gy * .99)) / 4
    I = [[r * 3 + q + a, r * 3 + q + b_, r * 3 + q + c_] for r in range(2) for q in range(2) for a, b_, c_ in ((0, 1, 3), (1, 4, 3))]
    M.add(P, N, U, (1, 0, 1, 0), I)

def branchy(M, Lf, p, d, L, r, lvl, maxl, up, wob, leaves=0, cells=(4, 5, 7, 13), dens=1., droop=0.):
    n = max(4, int(L / (.22 if lvl == 0 else .14))); n = min(n, 16); P = path(p, d, L, n, wob, up, droop); R = np.linspace(r, max(r * .28, .0014), n); seg = 8 if r > .045 else 5 if r > .012 else 3
    tube(M, P, R, seg, (.5, .5), col=(1, 0, min(1, lvl * .35), 0))
    if lvl < maxl:
        for i in range(int(rng.integers(3, 7) * dens * (1 if lvl else 1.4))):
            t = rng.uniform(.22, .97); k = min(n - 2, int(t * (n - 1))); base = P[k] + (P[k + 1] - P[k]) * (t * (n - 1) - k); T = nrmz(P[k + 1] - P[k]); side = nrmz(np.cross(T, rng.normal(0, 1, 3)))
            branchy(M, Lf, base, T * .75 + side * rng.uniform(.6, 1.1), L * rng.uniform(.30, .55) * (1.15 - t * .5), max(R[k] * .6, .0018), lvl + 1, maxl, up * .6, wob * 1.15, leaves, cells, dens, droop)
    if leaves and lvl >= maxl - 1:
        for i in range(rng.poisson(leaves)): k = rng.integers(1, n); leafcard(Lf, P[k], nrmz(P[k] - P[k - 1]), rng.uniform(.06, .105), cells)

def ease(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def collar(M, axis, R, H, r0, lod, k, flare, reach, ph, uk, vtile, disp, dark=0):
    """Trunk and surface roots as ONE sheet. The trunk is cut into k sectors; low down each sector bends outwards, narrows into a ridge and runs on
    as a root, while the borders between sectors dive straight into the soil. Nothing is stuck into anything, so there is no seam to see."""
    m = 14 if lod == 0 else 4; zt = 1.15; nt = 30 if lod == 0 else 7; nr = 26 if lod == 0 else 5
    ta = np.sort((2 * np.pi * np.arange(k) / k + ph[0] + rng.normal(0, .20, k)) % (2 * np.pi)); mid = (ta + np.r_[ta[1:], ta[0] + 2 * np.pi]) / 2; strong = rng.uniform(.45, 1., k)
    up = np.r_[np.arange(zt, 3.2, .075 if lod == 0 else .5), np.arange(3.2, axis[-1, 2], .45 if lod == 0 else 1.1)]
    x = np.linspace(-1, 1, m + 1); x = np.sign(x) * np.abs(x)**.92; rows_Q, rows_U, rows_V = [], [], []
    ax2 = lambda h: np.stack([np.interp(np.clip(h, 0, None), axis[:, 2], axis[:, j]) for j in (0, 1)], -1)
    def lobes(th):
        q = 0
        for i in range(k): q = q + strong[i] * np.exp(-((th - ta[i] + np.pi) % (2 * np.pi) - np.pi)**2 / (.62 * np.pi / k)**2)
        return q
    def skin(th, h):   # plain trunk surface at height h: slightly fluted, spreading towards the roots
        hh = np.clip(h, 0, None); r = np.interp(hh, axis[:, 2], R) * (1 + flare * np.exp(-hh / .55) * (.20 + .62 * lobes(th)) + .035 * np.sin(2 * th + hh * 1.1 + ph[2]) + .02 * np.sin(3 * th - hh * 2.3 + ph[3]))
        return np.concatenate([ax2(h) + np.stack([np.cos(th), np.sin(th)], -1) * r[..., None], h[..., None]], -1)
    out = []; forks = []; fr = np.random.default_rng(int(ph[0] * 1e6))   # own generator: both LODs must grow the same main roots
    for i in range(k):
        lo, hi = mid[i - 1] - (2 * np.pi if i == 0 else 0), mid[i]; th = np.where(x < 0, ta[i] + x * (ta[i] - lo), ta[i] + x * (hi - ta[i])); L = reach * r0 / .2 * strong[i] * rng.uniform(.75, 1.25); s0 = strong[i]
        # the ridge line: down the trunk, round the knee, out along the ground
        rt = np.interp(zt, axis[:, 2], R); d0 = float(np.linalg.norm(skin(np.array(ta[i]), np.array(zt))[:2] - ax2(np.array(zt)))); kn = r0 * (1.5 + 1.5 * flare * s0); top = r0 * (.30 + .28 * s0 * min(flare, 1.2))
        B = np.array([[d0, zt], [d0 * 1.02, .55 * zt], [r0 * (1.05 + .55 * flare * s0), .19 * zt], [kn, top]]); t = np.linspace(0, 1, 60)[:, None]; bz = (1 - t)**3 * B[0] + 3 * t * (1 - t)**2 * B[1] + 3 * t * t * (1 - t) * B[2] + t**3 * B[3]
        w1, w2, w3 = rng.uniform(0, 6.28, 3); q = np.linspace(0, 1, 90)[1:]; slope0 = (B[3] - B[2]) / np.linalg.norm(B[3] - B[2])
        rz = top * (1 - q)**2.6 + .035 * (1 - q) - .075 * q**1.6 + .020 * (np.sin(q * 8 + w1) - np.sin(w1)) * np.minimum(1, q * 4) * (1 - q * .5); rz += (top - rz[0])
        ridge = np.r_[bz, np.c_[kn + L * q, rz]]; head = np.r_[np.zeros(60), (.36 * np.sin(q * 3.1 + w2) - .36 * np.sin(w2) + .16 * np.sin(q * 8.3 + w3) - .16 * np.sin(w3)) * np.minimum(1, q * 2)]
        dd = np.diff(ridge[:, 0], prepend=ridge[0, 0]); px = np.cumsum(dd * np.cos(ta[i] + head)) + ridge[0, 0] * np.cos(ta[i]); py = np.cumsum(dd * np.sin(ta[i] + head)) + ridge[0, 0] * np.sin(ta[i])
        G = np.c_[px, py, ridge[:, 1]]; G[:, :2] += ax2(ridge[:, 1]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=1))]; sk = s[59]
        rows = np.r_[np.linspace(0, 1, nt)**.9 * sk, sk + np.linspace(0, 1, nr + 1)[1:]**1.12 * (s[-1] - sk)]; g = np.stack([np.interp(rows, s, G[:, j]) for j in range(3)], -1); hd = np.interp(rows, s, ta[i] + head)
        T = nrmz(np.gradient(g, axis=0)); side = np.stack([-np.sin(hd), np.cos(hd), 0 * hd], -1); nor = nrmz(np.cross(T, side)); nor = np.where((nor * np.stack([np.cos(hd), np.sin(hd), 0 * hd + 1], -1)).sum(-1, keepdims=True) < 0, -nor, nor)
        e = ease(.25, 1., rows / sk); tt = np.clip((rows - sk) / (s[-1] - sk), 0, 1); w0 = r0 * (.30 + .16 * s0); rho = np.interp(g[:, 2], axis[:, 2], R) * (1 - e) + e * (w0 * (1 - tt)**.72 + .007); rho *= 1 + .16 * np.sin(rows * 11 + w1) * e * np.minimum(1, 4 * tt)
        half = np.where(x < 0, ta[i] - lo, hi - ta[i]); A = half * (1 - e[:, None]) + e[:, None] * 2.25; phi = x[None] * A; tall = 1 + .25 * e * (1 - tt)
        C = g[:, None] + side[:, None] * (np.sin(phi) * rho[:, None])[..., None] - nor[:, None] * ((1 - np.cos(phi)) * (rho * tall)[:, None])[..., None]
        zv = zt - (zt + .42) * np.minimum(1, rows / (sk * .93)); hc = zv[:, None] * np.abs(x)[None]**1.0 + np.maximum(g[:, 2], -.42)[:, None] * (1 - np.abs(x)[None]); S_ = skin(np.broadcast_to(th, hc.shape), hc)
        gg = ease(.06, .80, rows / sk)[:, None] * (1 - ease(.55, 1., np.abs(x))[None]); Q = S_ + (C - S_) * gg[..., None]
        u = np.broadcast_to(th / (2 * np.pi) * uk, Q.shape[:2]); out.append((Q, u, rows, e))
        if lod == 0 and L > .45:
            for sg in fr.permutation([-1, 1])[:fr.integers(1, 3)]:
                f = fr.uniform(.12, .5); j = 60 + int(f * 80); forks.append((G[j], ta[i] + head[j] + sg * fr.uniform(.45, .8), sg, L * (1 - f) * fr.uniform(.5, .9), w0 * (1 - f)**.72 * fr.uniform(.45, .7)))
    n0 = nt + nr; nup = len(up) - 1; cols = []
    for i, (Q, u, rows, e) in enumerate(out):
        th = u[0] / uk * 2 * np.pi; hi_ = skin(np.broadcast_to(th, (nup, m + 1)), np.broadcast_to(up[1:][::-1, None], (nup, m + 1))); Q = np.r_[hi_, Q]; v = np.r_[-(up[1:][::-1] - zt), rows]; V = np.r_[np.zeros((1, m + 1)), np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=-1), axis=0)]; V = -(V - V[nup:nup + 1]) / vtile; U = np.broadcast_to(u[0], Q.shape[:2])
        cols.append([Q, U, V, np.r_[np.zeros(nup), e]])
    # bark relief, then normals that are shared across the sector borders
    raw = [c[0].copy() for c in cols]
    def normals(q): du = np.gradient(q, axis=1); dv = np.gradient(q, axis=0); return nrmz(np.cross(du, -dv))
    if disp:
        for c in cols: c[0] = c[0] + normals(c[0]) * (samp(c[1] % 1, c[2] % 1) * disp * (1 - .55 * c[3][:, None]))[..., None]
        for i in range(k): a_, b_ = cols[i][0], cols[(i + 1) % k][0]; mm = (a_[:, -1] + b_[:, 0]) / 2; a_[:, -1] = mm; b_[:, 0] = mm
    Ns = []
    for i in range(k):
        q = cols[i][0]; l, r = cols[i - 1][0], cols[(i + 1) % k][0]; Ns.append(normals(np.concatenate([l[:, -2:-1], q, r[:, 1:2]], 1))[:, 1:-1])
    for (Q, U, V, e), N in zip(cols, Ns):
        n = len(Q); a_, b_ = np.meshgrid(np.arange(n - 1), np.arange(m), indexing='ij'); a = a_ * (m + 1) + b_; b = a + 1; c = a + m + 1; d = c + 1
        ao = np.clip(.50 + .5 * ease(-.02, .30, Q[..., 2]) - .30 * ease(.45, 1., np.abs(x))[None] * ease(.75, .05, Q[..., 2]), .2, 1); C = np.stack([ao, .5 * np.broadcast_to(e[:, None], ao.shape), 0 * ao, dark * ease(.75, .05, Q[..., 2] + .12 * np.sin(9 * U * 6.28 / uk + 3 * i)) if dark else 0 * ao], -1).reshape(-1, 4)
        M.add(Q, N, np.stack([U, V], -1), C, np.stack([np.stack([a, c, b], -1), np.stack([b, c, d], -1)], 2))
    for p, a, sg, l, r in forks:
        n = 11; t = np.linspace(0, 1, n); a2 = a + sg * .25 * np.sin(t * 3); dx = l / (n - 1); z = p[2] * (1 - t)**1.5 - r * .85 - .07 * t**1.5; q = np.c_[p[0] + np.cumsum(np.cos(a2)) * dx - np.cos(a) * dx, p[1] + np.cumsum(np.sin(a2)) * dx - np.sin(a) * dx, z]
        tube(M, q, r * (1 - t)**.75 + .006, 9, (.5, .6), disp=disp * .3, col=(.85, .5, 0, 0))

def tree(kind, H, r0, lod, seed):
    global rng; rng = np.random.default_rng(seed); M, Lf = Mesh(), Mesh(); CUT = min(H, 11.); k = 5 + seed % 3; ph = rng.uniform(0, 6.28, 4); lean = rng.normal(0, .035 if kind != 'pine' else .012, 2); ben = rng.normal(0, .10, (3, 2))
    z = np.r_[np.arange(0, 3.2, .1), np.arange(3.2, CUT, .45)]
    P = np.c_[lean[0] * z + sum(ben[i, 0] * np.sin(z * (.35 + .3 * i) + ph[i]) - ben[i, 0] * np.sin(ph[i]) for i in range(3)), lean[1] * z + sum(ben[i, 1] * np.sin(z * (.33 + .3 * i) + ph[i]) - ben[i, 1] * np.sin(ph[i]) for i in range(3)), z]
    R = r0 * np.clip(1 - z / H, .05, 1)**.8; at = lambda h: np.array([np.interp(h, z, P[:, i]) for i in range(3)]); rad = lambda h: np.interp(h, z, R)
    dsp = {'oak': .030, 'pine': .012, 'birch': .006}[kind] * (r0 / .2); fl, re = {'oak': (1.25, 1.25), 'pine': (.75, .95), 'birch': (.85, 1.1)}[kind]
    collar(M, P, R, H, r0, lod, k, fl, re, ph, max(1, round(2 * np.pi * r0 / 1.0)) if kind != 'birch' else 1, 1.35 if kind == 'oak' else 1.1, dsp if lod == 0 else 0, .85 if kind == 'birch' else 0)
    rng = np.random.default_rng(seed + 1000 * (lod + 1))
    ml = 2 if lod == 0 else 1
    if kind == 'oak' or kind == 'birch':
        for i in range(int(H * (1.0 if lod == 0 else .8))):
            h = rng.uniform(2.6, CUT - .3); a = rng.uniform(0, 6.28); sl = rng.uniform(-.1, .5); L = rng.uniform(1.2, 3.2) * (1.05 - h / H * .5); b = np.array([np.cos(a), np.sin(a), sl])
            branchy(M, Lf, at(h) + b * [1, 1, 0] * rad(h) * .7, b, L, rad(h) * rng.uniform(.16, .34), 0, ml, .05 if kind == 'oak' else -.02, .16, 2.2 if kind == 'oak' and lod == 0 else 0, (0, 1, 2, 3) if kind == 'oak' else (11, 12), .9, .06 if kind == 'birch' else 0)
    for i in range(16 if kind == 'pine' else 4):   # dead snags
        h = rng.uniform(1.0, 6.5 if kind == 'pine' else 3.2); a = rng.uniform(0, 6.28); b = np.array([np.cos(a), np.sin(a), rng.uniform(-.35, .15)])
        branchy(M, Lf, at(h) + b * [1, 1, 0] * rad(h) * .75, b, rng.uniform(.15, 1.3), rng.uniform(.006, .016), 1, 2 if lod == 0 else 1, -.02, .2, dens=.7)
    return M, Lf

def sapling(seed, H, leaves, cells):
    global rng; rng = np.random.default_rng(seed); M, Lf = Mesh(), Mesh(); n = 16; P = path((0, 0, -.1), (rng.normal(0, .1), rng.normal(0, .1), 1), H, n, .05, .08); r = .006 + .005 * H; tube(M, P, np.linspace(r, .002, n), 6, (.35, .5), wrap=1)
    for i in range(int(H * 7)): k = rng.integers(3, n - 1); a = rng.uniform(0, 6.28); branchy(M, Lf, P[k], (np.cos(a), np.sin(a), rng.uniform(.1, .7)), (H - P[k, 2]) * rng.uniform(.25, .5) + .15, r * .45 * (1 - k / n) + .0018, 1, 2, .03, .16, leaves, cells)
    return M, Lf
def shrub(seed, H, leaves, cells):
    global rng; rng = np.random.default_rng(seed); M, Lf = Mesh(), Mesh()
    for i in range(9): a = rng.uniform(0, 6.28); branchy(M, Lf, (np.cos(a) * .08, np.sin(a) * .08, -.08), (np.cos(a) * .45, np.sin(a) * .45, 1), H * rng.uniform(.6, 1.05), rng.uniform(.006, .013), 0, 2, .02, .12, leaves, cells, .8)
    return M, Lf
def spruce(seed, H):
    global rng; rng = np.random.default_rng(seed); M, Lf = Mesh(), Mesh(); n = 12; P = path((0, 0, -.1), (0, 0, 1), H, n, .015, .1); tube(M, P, np.linspace(.012 + .012 * H, .003, n), 6, (.35, .5), wrap=1); h = .12
    while h < H - .05:
        L = (H - h) * .42 * rng.uniform(.8, 1.1) + .12
        for a in np.linspace(0, 6.28, rng.integers(5, 8))[:-1] + rng.uniform(0, 6.28):
            l = L * rng.uniform(.75, 1.1); a += rng.normal(0, .15); o = np.array([np.cos(a), np.sin(a), 0]); s = np.array([-np.sin(a), np.cos(a), 0]); m = 4; t = np.linspace(0, 1, m); z = h + l * (.12 * t - .34 * t**2) + rng.normal(0, .02); w = l * .55
            for tilt in (.0, .9):
                up = np.array([0, 0, 1.]) * np.sin(tilt) + s * np.cos(tilt); Pp = np.concatenate([o * (l * t)[:, None] + [0, 0, 1] * z[:, None] + up * (w * q * .5) for q in (-1, 1)]); N = np.tile(nrmz(np.cross(o, up) * (1 if np.cross(o, up)[2] >= 0 else -1) + [0, 0, .4]), (2 * m, 1))
                Lf.add(Pp + P[0] * [1, 1, 0], N, np.r_[np.c_[np.full(m, .08), t], np.c_[np.full(m, .92), t]], (1, 0, 1, 0), [[q, q + 1, q + m] for q in range(m - 1)] + [[q + 1, q + m + 1, q + m] for q in range(m - 1)])
        h += rng.uniform(.10, .2)
    return M, Lf
def blade(M, p, d, L, w, bend, col, n=4):
    t = np.linspace(0, 1, n); d = np.array(d, float); o = nrmz(np.array([d[0], d[1], 0]) + 1e-6); s = np.array([-o[1], o[0], 0]); q = p + np.outer(t * L, d) + np.outer(bend * L * t**2, o) - np.outer(bend * L * .55 * t**2.5, [0, 0, 1]); W = w * (1 - t**1.6) + .0004
    P = np.r_[q - s * W[:, None], q + s * W[:, None]]; N = np.tile(nrmz(np.cross(s, d) + o * .3), (2 * n, 1)); M.add(P, N, np.zeros((2 * n, 2)), np.r_[[col] * (2 * n)], [[i, i + n, i + 1] for i in range(n - 1)] + [[i + 1, i + n, i + n + 1] for i in range(n - 1)])
def grass(seed, k, L):
    global rng; rng = np.random.default_rng(seed); M = Mesh()
    for i in range(k):
        a = rng.uniform(0, 6.28); r = rng.uniform(0, .05); sp = rng.uniform(.15, .75); c = np.array([.42, .33, .19]) * rng.uniform(.45, 1.15) if rng.random() < .75 else np.array([.13, .15, .05])
        blade(M, np.array([np.cos(a) * r, np.sin(a) * r, -.01]), nrmz(np.array([np.cos(a) * sp, np.sin(a) * sp, 1])), L * rng.uniform(.45, 1.1), rng.uniform(.0014, .0030), rng.uniform(.1, .9), (*c, 1))
    return M
def fern(seed, k, L):
    """dead bracken: every pinna is modelled"""
    global rng; rng = np.random.default_rng(seed); M = Mesh()
    for i in range(k):
        a = rng.uniform(0, 6.28); o = np.array([np.cos(a), np.sin(a), 0]); s = np.array([-o[1], o[0], 0]); l = L * rng.uniform(.7, 1.1); n = 22; t = np.linspace(0, 1, n); lift = rng.uniform(.35, .8); q = np.outer(l * t, o * .8) + np.outer(l * (lift * t - (lift + rng.uniform(.0, .25)) * t**2.2), [0, 0, 1]) + np.outer(rng.normal(0, .08) * l * t**2, s)
        c = np.array([.24, .125, .05]) * rng.uniform(.55, 1.25); T = nrmz(np.gradient(q, axis=0)); R = .0028 * (1 - .8 * t); th = np.linspace(0, 6.283, 4)
        for sd in (-1, 1):
            for j in range(3, n):
                w = l * .30 * np.sin(np.pi * min(1, (t[j] - .08) / .95))**.7 * (1 - .35 * t[j]) + .012; cur = rng.normal(0, .35)
                for u in np.linspace(.12, 1, 7):   # pinnules
                    b = q[j] + s * sd * w * u + T[j] * w * u * .25 + [0, 0, -cur * w * u * u * .6]; pl = w * .16 * (1.15 - u); e = nrmz(T[j] + s * sd * .25); nn = nrmz(np.cross(s * sd, T[j]) * sd + rng.normal(0, .25, 3)); g = nrmz(np.cross(nn, e))
                    M.add([b - e * pl, b + e * pl, b + s * sd * w * .11 - e * pl * .3, b + s * sd * w * .11 + e * pl * .5], np.tile(nn, (4, 1)), np.zeros((4, 2)), (*(c * rng.uniform(.75, 1.2)), .7), [[0, 1, 2], [1, 3, 2]])
        tube(M, q, R, 3, col=(*(c * .6), .5))
    return M

def bpy_to(me, M, uvs, col):
    me.calc_loop_triangles(); co = np.array([v.co for v in me.vertices]); no = np.array([v.normal for v in me.vertices]); tri = np.array([t.vertices for t in me.loop_triangles])
    # box-projected uv, split per dominant axis
    fn = nrmz(np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]])); ax = np.abs(fn).argmax(1); P, N, U, I = [], [], [], []; n = 0
    for a in range(3):
        f = tri[ax == a]
        if not len(f): continue
        u, inv = np.unique(f, return_inverse=True); q = co[u]; P.append(q); N.append(no[u]); U.append(np.delete(q, a, 1) * uvs + a * .37); I.append(inv.reshape(-1, 3) + n); n += len(u)
    P = np.concatenate(P); M.add(P, np.concatenate(N), np.concatenate(U), col(P, np.concatenate(N)), np.concatenate(I))
def rock(seed, size, faces):
    r = np.random.default_rng(seed); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1); off = Vector(r.uniform(-50, 50, 3)); planes = [(Vector(nrmz(r.normal(0, 1, 3))), r.uniform(.55, .85)) for _ in range(9)]; sc = r.uniform(.7, 1.25, 3) * [1, 1, .62]
    for v in bm.verts:
        p = v.co.copy()
        for n, d in planes:
            e = p.dot(n) - d
            if e > 0: p -= n * e * .88
        q = p * 1.0 + off; p *= 1 + .20 * mn.fractal(q * 1.3, 1, 2, 5) + .045 * mn.ridged_multi_fractal(q * 3.1, 1, 2, 5, 1, 2) - .04; v.co = Vector((p.x * sc[0], p.y * sc[1], p.z * sc[2])) * size
    me = bpy.data.meshes.new('r'); bm.to_mesh(me); bm.free(); return reduce(me, faces), Mesh()
def reduce(me, faces):
    o = bpy.data.objects.new('o', me); bpy.context.scene.collection.objects.link(o); me.calc_loop_triangles(); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, faces / len(me.loop_triangles)); dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me2.shade_smooth(); M = Mesh()
    bpy_to(me2, M, 1.1, lambda P, N: np.c_[np.clip(.45 + P[:, 2] * 3 + .5 * N[:, 2], .2, 1), np.clip(N[:, 2] * 1.1, 0, 1), P[:, 2] * 0, P[:, 2] * 0]); bpy.data.objects.remove(o); return M
def log(seed, L, r):
    global rng; rng = np.random.default_rng(seed); M, Lf = Mesh(), Mesh(); n = 70; x = np.linspace(-L / 2, L / 2, n); P = np.c_[x, .12 * np.sin(x * 1.1), r * .62 + .05 * np.sin(x * .9 + 1)]
    ph = rng.uniform(0, 6, 3); tube(M, P, np.linspace(r, r * .72, n), 40, (.9, 1.2), disp=.03, rfun=lambda q, l, th: q * (1 + .05 * np.sin(2 * th + l) + .04 * np.sin(3 * th - l * 2 + ph[0]) - .16 * np.exp(-((l - L * .35) / .25)**2) * np.exp(-((np.cos(th) - .6) / .4)**2)), col=(.9, 1, 0, 0), cap=True)
    for i in range(9): k = rng.integers(8, n - 8); a = rng.uniform(.3, 2.8); branchy(M, Lf, P[k], (rng.normal(0, .3), np.cos(a), np.sin(a)), rng.uniform(.2, 1.4), rng.uniform(.010, .028), 1, 2, 0, .2, dens=.7)
    return M, Lf
def stump(seed, r, h):
    global rng; rng = np.random.default_rng(seed); M = Mesh(); ph = rng.uniform(0, 6, 4); z = np.r_[np.linspace(-.3, h, 26)]; jag = lambda th: .10 * np.sin(3 * th + ph[0]) + .05 * np.sin(9 * th + ph[1]) + .035 * np.sin(23 * th + ph[2])
    seg = 56; th = np.linspace(0, 6.2832, seg + 1); P = np.zeros((26, seg + 1, 3)); 
    for i, zz in enumerate(z): f = (zz + .3) / (h + .3); R = r * (1 + .9 * np.exp(-max(zz, 0) / .16) * np.abs(np.cos(2.5 * th + ph[3]))**2) * (1 + .05 * np.sin(4 * th)); P[i] = np.c_[R * np.cos(th), R * np.sin(th), zz + f**3 * jag(th)]
    u = np.broadcast_to(th / 6.2832 * 2, (26, seg + 1)); v = np.broadcast_to(z[:, None] / 1.1, u.shape); q = nrmz(P * [1, 1, 0]); P += q * (.03 * samp(u, v))[..., None]; P[:, -1] = P[:, 0]; N = nrmz(q + [0, 0, .15]); i, j = np.meshgrid(np.arange(25), np.arange(seg), indexing='ij'); a = i * (seg + 1) + j; I = np.stack([np.stack([a, a + 1, a + seg + 1], -1), np.stack([a + 1, a + seg + 2, a + seg + 1], -1)], 2)
    C = np.ones((26 * (seg + 1), 4)) * [1, .8, 0, 0]; C[:, 0] = np.clip(.35 + P[..., 2].ravel() * 2.4, 0, 1); M.add(P, N, np.stack([u, v], -1), C, I)
    top = [P[-1]] + [P[-1] * [f, f, 1] + [0, 0, -.05 * (1 - f) + 0] + rng.normal(0, .012, (seg + 1, 3)) * [0, 0, 1] for f in (.8, .55, .3, .05)]; Q = np.array(top); Q[:, -1] = Q[:, 0]; i, j = np.meshgrid(np.arange(4), np.arange(seg), indexing='ij'); a = i * (seg + 1) + j; I = np.stack([np.stack([a, a + 1, a + seg + 1], -1), np.stack([a + 1, a + seg + 2, a + seg + 1], -1)], 2)
    M.add(Q, np.tile([0, 0, 1.], (Q[..., 0].size, 1)), Q[..., :2] / (2 * r) + .5, (.8, .5, 0, 1), I); return M, Mesh()
def debris(seed, L, r):
    global rng; rng = np.random.default_rng(seed); M, Lf = Mesh(), Mesh(); d = np.array([1, 0, .01]); branchy(M, Lf, (-L / 2, 0, r * 1.2), d, L, r, 0, 2, 0, .10, dens=.7)
    for k in range(len(M.P)): M.P[k][:, 2] = np.maximum(M.P[k][:, 2], 0) * .35 + .004
    return M, Lf

def lathe(M, prof, seg, col, at=(0, 0, 0), rot=None):
    prof = np.array(prof, float); th = np.linspace(0, 2 * np.pi, seg + 1); Q = np.stack([prof[:, :1] * np.cos(th), prof[:, :1] * np.sin(th), np.broadcast_to(prof[:, 1:2], (len(prof), seg + 1))], -1); T = np.gradient(prof, axis=0); N = np.stack([T[:, 1:2] * np.cos(th), T[:, 1:2] * np.sin(th), np.broadcast_to(-T[:, :1], (len(prof), seg + 1))], -1)
    if rot is not None: Q, N = Q @ np.array(rot).T, N @ np.array(rot).T
    i, j = np.meshgrid(np.arange(len(prof) - 1), np.arange(seg), indexing='ij'); a = i * (seg + 1) + j; b = a + 1; c = a + seg + 1; d = c + 1; M.add(Q.reshape(-1, 3) + at, nrmz(N.reshape(-1, 3)), np.zeros((Q[..., 0].size, 2)), (*np.sqrt(col), 1), np.stack([np.stack([a, b, c], -1), np.stack([b, d, c], -1)], 2))
def battery():   # two fat cells held together with blue tape, lying on their side
    M = Mesh(); X = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]
    for y in (-.018, .018):
        for prof, col in (([(0, 0), (.0165, 0), (.017, .002), (.017, .013)], (.35, .35, .33)), ([(.0171, .013), (.0171, .050)], (.62, .30, .02)), ([(.017, .050), (.017, .058), (.0165, .060), (.006, .060), (.006, .064), (0, .064)], (.02, .02, .02))): lathe(M, prof, 14, col, (-.03, y, .017), X)
    a = np.linspace(0, 2 * np.pi, 25)[:-1]; ring = np.c_[np.sign(np.cos(a)) * .018 + .0178 * np.cos(a), .017 + .0178 * np.sin(a)]; P = np.r_[np.c_[np.full(24, -.012), ring], np.c_[np.full(24, .008), ring]]; N = np.tile(np.c_[np.zeros(24), np.cos(a), np.sin(a)], (2, 1)); M.add(P, N, np.zeros((48, 2)), (.12, .35, .75, 1), [[q, (q + 1) % 24, q + 24] for q in range(24)] + [[(q + 1) % 24, (q + 1) % 24 + 24, q + 24] for q in range(24)]); return M, Mesh()
def pinecone():
    r = np.random.default_rng(5); M = Mesh(); lathe(M, [(.002, -.045), (.012, -.03), (.014, 0), (.008, .03), (.001, .04)], 8, (.03, .016, .008)); n = 96
    for i in range(n):
        t = i / n; a = i * 2.39996; z = -.042 + .082 * t; R = .024 * np.sin(np.pi * (t * .86 + .10))**.7 + .003; o = np.array([np.cos(a), np.sin(a), 0]); s = np.array([-np.sin(a), np.cos(a), 0]); u = nrmz(o * .8 + np.array([0, 0, .55 - .9 * t])); w = .0085 * (.6 + .6 * np.sin(np.pi * t)); b = o * R * .35 + [0, 0, z]; e = b + u * R * .95; k = nrmz(np.cross(s, u)); c = np.array([.085, .042, .018]) * r.uniform(.7, 1.3)
        P = [b - s * w * .4, b + s * w * .4, e - s * w * .9, e + s * w * .9, e + u * .004 + k * .0015]; M.add(P + [q - k * .0016 for q in P], [k] * 5 + [-k] * 5, np.zeros((10, 2)), [(*np.sqrt(c * f), 1) for f in (.4, .4, 1, 1, 1.9)] * 2, [[0, 1, 2], [1, 3, 2], [2, 3, 4], [5, 7, 6], [6, 7, 8], [7, 9, 8]])
    return M, Mesh()
def ball():
    M = Mesh(); r = np.random.default_rng(2); lathe(M, [(.036 * np.sin(a) * r.uniform(.93, 1.05), -.036 * np.cos(a)) for a in np.linspace(0, np.pi, 9)], 12, (.78, .80, .84)); return M, Mesh()
def speaker():   # telegraph pole with a rusty street loudspeaker and a lamp cage under it
    global rng; rng = np.random.default_rng(8); M = Mesh(); z = np.linspace(-.3, 3.9, 16); tube(M, np.c_[.012 * z, .02 * np.sin(z * .5), z], .088 - .008 * z, 14, (.5, .7), wrap=1, col=(*np.sqrt([.060, .046, .034]), 1))
    c, s = np.cos(1.75), np.sin(1.75); Ry = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); lathe(M, [(0, 0), (.05, 0), (.055, .10), (.045, .12), (.05, .20), (.085, .32), (.145, .42), (.215, .49), (.222, .495), (.205, .485), (.13, .40), (.07, .30), (.035, .20), (0, .18)], 26, (.16, .165, .155), (.10, 0, 3.45), Ry); lathe(M, [(0, .15), (.026, .16), (.030, .30), (0, .315)], 10, (.10, .10, .095), (.10, 0, 3.45), Ry)
    tube(M, np.array([(.03, 0, 3.55), (.10, 0, 3.60), (.16, 0, 3.52), (.18, 0, 3.46)]), np.full(4, .011), 6, (.5, .5), col=(*np.sqrt([.05, .04, .03]), 1)); tube(M, np.array([(.09, .03, 3.4), (.12, .05, 2.9), (.10, .04, 1.6), (.16, .06, .7), (.30, .15, .12), (.42, .3, .02), (.46, .6, -.05)]), np.full(7, .0055), 5, (.5, .5), col=(.12, .12, .12, 1))
    lathe(M, [(0, .0), (.045, 0), (.045, .02), (.012, .035)], 12, (.12, .10, .08), (.13, 0, 2.62)); return M, Mesh()

SP = [('oak0', 'oak', 17, .24, 1), ('oak1', 'oak', 19, .32, 4), ('oak2', 'oak', 13, .15, 9), ('pine0', 'pine', 20, .21, 12), ('pine1', 'pine', 18, .165, 17), ('birch0', 'birch', 15, .125, 21)]
MOD = {}
for n, k, H, r, s in SP:
    for l in (0, 1): MOD[f'{n}_l{l}'] = tree(k, H, r, l, s)
MOD.update(sap0=sapling(31, 1.7, 1.6, (4, 5, 7, 4)), sap1=sapling(32, 2.8, 1.3, (13, 14, 5)), sap2=sapling(33, 2.2, .15, (0, 1)), shrub0=shrub(41, 1.5, .5, (13, 14, 11)), shrub1=shrub(42, 2.1, .12, (13,)), spruce0=spruce(51, 1.1), spruce1=spruce(52, 2.3),
  grass0=(grass(61, 34, .34), Mesh()), grass1=(grass(62, 22, .22), Mesh()), grass2=(grass(63, 60, .46), Mesh()), fern0=(fern(71, 5, .62), Mesh()), fern1=(fern(72, 7, .8), Mesh()),
  log0=log(81, 5.2, .24), stump0=stump(82, .27, .55), rock0=rock(91, .42, 2600), rock1=rock(92, .24, 1500), rock2=rock(93, .7, 3600), rock3=rock(94, .13, 700), deb0=debris(101, 1.6, .016), deb1=debris(102, .8, .009), deb2=debris(103, 2.6, .028), deb3=debris(104, .45, .006), bat=battery(), cone=pinecone(), ball=ball(), pole=speaker())
J = {}; blob = b''
def put(a):
    global blob; blob += b'\0' * (-len(blob) % 4); o = len(blob); blob += a.tobytes(); return o
for name, (M, L) in MOD.items():
    J[name] = {}
    for part, m in (('solid', M), ('leaf', L)):
        g = m.get()
        if g is None: continue
        P, N, U, C, I = g; P = P[:, [0, 2, 1]] * [1, 1, -1]; N = N[:, [0, 2, 1]] * [1, 1, -1]; lo, hi = P.min(0), P.max(0); umax = max(1., float(np.abs(U).max()))
        # drop degenerate triangles, quantise
        q = np.round((P - lo) / (hi - lo + 1e-9) * 65535).astype('<u2'); I = I[(I[:, 0] != I[:, 1])]
        J[name][part] = dict(n=len(P), t=len(I), lo=lo.tolist(), hi=hi.tolist(), um=umax, p=put(np.c_[q, q[:, :1] * 0]), nr=put(np.c_[np.clip(np.round(N * 127), -127, 127), N[:, 0] * 0].astype('i1')), uv=put(np.round(np.clip(U / umax, -1, 1) * 32767).astype('<i2')), c=put(np.clip(np.round(C * 255), 0, 255).astype('u1')), i=put(I.astype('<u4' if len(P) > 65535 else '<u2')), i32=len(P) > 65535)
    print(name, {k: (v['n'], v['t']) for k, v in J[name].items()})
open(OUT + '/models.bin', 'wb').write(blob); json.dump(J, open(OUT + '/models.json', 'w')); print('MB', len(blob) / 1e6)
