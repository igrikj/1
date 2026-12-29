"""One skin over folded legs. Linear skinning leaves hard creases where a thigh is pressed to the belly; here the posed cat is turned
into a solid, its creases are filled the way loose skin fills them, and every point of the coat learns how far it has to move.
usage: python melt.py dump.json out.json [what cat.py wrote] [pouch, metres]   (dump: refined skin and bone matrices of a pose, see tools/blender/README)"""
import sys, json, numpy as np, igl
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter, map_coordinates
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree

def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

LEGS = [[f'{b}{s}' for b in B] for s in 'LR' for B in (('tibia', 'mtars', 'htoe'), ('radius', 'mcarp', 'ftoe'))]; SINK = .015
def hops(C, seed, X, lim):
    """length of the way along the skin from the seed, up to lim"""
    G = C.tocoo(); E = coo_matrix((np.linalg.norm(X[G.row] - X[G.col], axis=1) + 1e-7, (G.row, G.col)), shape=G.shape).tocsr(); s = np.where(seed)[0]; d = np.full(len(X), 9.); d[s] = 0
    G = E.tocoo()
    for _ in range(60):
        c = d[G.col] + G.data; n = d.copy(); np.minimum.at(n, G.row, c)
        if np.allclose(n, d): break
        d = n
    return np.minimum(d, 9.)

def melt(D, pose, R=.030, vox=.0025, verbose=True, pouch=0.):
    S = D['scale']; P = np.array(D['pos'], float).reshape(-1, 3) / 1e5; Nn = np.array(D['nor'], float).reshape(-1, 3); Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-9)
    F = np.array(D['idx']).reshape(-1, 3); si = np.array(D['si']).reshape(-1, 4); sw = np.array(D['sw'], float).reshape(-1, 4); sw /= sw.sum(1, keepdims=True); n = len(P)
    M = np.array(D['poses'][pose]).reshape(-1, 3, 4); A = np.einsum('ij,ijkl->ikl', sw, M[si]); X = np.einsum('ikl,il->ik', A, np.c_[P, np.ones(n)]); L = A[:, :, :3]
    nx = np.einsum('ikl,il->ik', np.linalg.inv(L).transpose(0, 2, 1), Nn); nx /= np.maximum(np.linalg.norm(nx, axis=1, keepdims=True), 1e-9)
    names = [b['n'] for b in D['bones']]; w_of = lambda *ks: sum((sw * (si == names.index(k))).sum(1) for k in ks); head = w_of('head', 'jaw', 'earL', 'earR'); tail = w_of(*[f'tail{i}' for i in range(1, 10)]); foot = w_of('mcarpL', 'mcarpR', 'ftoeL', 'ftoeR', 'htoeL', 'htoeR')
    # a lean cat has loose skin under a tucked belly: when she sits it hangs down and forward and shuts the window behind the elbows
    push = np.zeros_like(X)
    if pouch:
        torso = (1 - ss(.02, .30, w_of(*[b for b in names if b[:-1] in ('humer', 'humerus', 'radius', 'mcarp', 'ftoe', 'tibia', 'mtars', 'htoe')]))) * (1 - ss(.1, .4, head)) * (1 - ss(.05, .3, tail)); at = lambda *ks: X[w_of(*ks) > .6].mean(0)
        a = at('radiusL', 'radiusR'); b = at('tibiaL', 'tibiaR'); mid = a * .5 + b * .5; J = np.where((torso > .9) & (nx[:, 1] < -.35) & (np.abs(X[:, 2] - mid[2]) < .03))[0]; B = X[J[np.abs(X[J, 0] - mid[0]).argsort()[:60]]].mean(0) + [.018, 0, 0]; go = np.array([.42, -1., 0]); go /= np.linalg.norm(go)
        r = X - B; push = pouch * np.exp(-((r[:, 0] / .055) ** 2 + (r[:, 1] / .060) ** 2 + (r[:, 2] / .045) ** 2) / 2)[:, None] * (ss(-.35, .55, nx @ go) * torso)[:, None] * go; print('pouch at', B.round(3).tolist(), 'mid', mid.round(3).tolist(), 'points', int((np.linalg.norm(push, axis=1) > .004).sum())); X = X + push
    # the solid: inside or out by winding number, so open lips and ears do no harm; head, tail and paws are left out of the filling
    pad = .035; lo = X.min(0) - pad; hi = X.max(0) + pad; nn = np.ceil((hi - lo) / vox).astype(int); ax = [lo[i] + np.arange(nn[i]) * vox for i in range(3)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    W = igl.fast_winding_number(X, F.astype(np.int64), G).reshape(nn); solid = W > .5
    d0 = np.where(solid, -(edt(solid) - .5), edt(~solid) - .5) * vox
    fat = d0 < R; d1 = edt(fat) * vox; closed = np.minimum(d0, R - d1 + vox * .5); R2 = .011; low = np.minimum(d0, R2 - edt(d0 < R2) * vox + vox * .5)                     # out by R, back by R: creases narrower than R fill up, everything else stays
    y0 = X[:, 1].min(); Y = (ax[1] - y0)[None, :, None] / S; k = ss(.050, .105, Y); phi = low + (closed - low) * k; phi = gaussian_filter(phi, .0070 / vox) * k + gaussian_filter(phi, .0018 / vox) * (1 - k)
    smp = lambda a, p: map_coordinates(a, ((p - lo) / vox).T, order=1, mode='nearest'); g = np.gradient(phi, vox); base = gaussian_filter(d0, .0018 / vox)
    # how deep each point now lies under the filled surface; what is folded far inside stays where it is
    use = (1 - ss(.15, .6, head)) * (1 - ss(.2, .7, tail)) * (1 - ss(.3, .8, foot)); q = X.copy(); cap = .030 * S
    lev = -.09 * np.maximum(-smp(phi, X) - .0015 * S, 0)                                          # two skins pressed together keep their order: the deeper one stays a little below
    for _ in range(25):
        v = smp(phi, q) - lev; gg = np.stack([smp(a, q) for a in g], 1); l = np.linalg.norm(gg, axis=1, keepdims=True) + 1e-6; q -= np.clip(v[:, None], -.002, .002) * gg / np.maximum(l, .35)
    e = q - X; el = np.linalg.norm(e, axis=1); deep = -smp(phi, X); k = use * (1 - ss(.020, .034, deep / S)) * (1 - ss(cap, cap * 1.4, el)); e *= k[:, None]
    ed = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); C = coo_matrix((np.ones(len(ed) * 2), (np.r_[ed[:, 0], ed[:, 1]], np.r_[ed[:, 1], ed[:, 0]])), shape=(n, n)).tocsr(); C = diags(1 / np.maximum(np.asarray(C.sum(1)).ravel(), 1)) @ C
    for i in range(14):                                                                           # no point moves without its neighbours, yet the surface is kept
        e = e * .5 + (C @ e) * .5; e *= (use[:, None] ** .3 if i % 4 == 3 else 1)
        if i in (5, 10, 13):
            q = X + e; v = smp(phi, q) - lev; gg = np.stack([smp(a, q) for a in g], 1); l = np.linalg.norm(gg, axis=1, keepdims=True) + 1e-6; e -= np.clip(v[:, None], -.004, .004) * gg / np.maximum(l, .4) * (k * use)[:, None] * .8
    # belly and flank give way to a leg that lies against them: their coat would otherwise show through the coat of the leg in patches
    g0 = X[(w_of('htoeL', 'htoeR') > .5), 1].min()
    for ks in LEGS:
        wl = w_of(*ks); I = np.where(wl > .55)[0]; far = hops(C, wl > .12, X, .075 * S); J = np.where((wl < .02) & (far > .025 * S) & (tail < .1) & (head < .1))[0]; q = X + e; dj, ij = cKDTree(q[I]).query(q[J], k=6); w = 1 / (dj + 1e-4); w /= w.sum(1, keepdims=True)
        nl = (nx[I][ij] * w[:, :, None]).sum(1); nl /= np.maximum(np.linalg.norm(nl, axis=1, keepdims=True), 1e-6); s = (((q[J][:, None] - q[I][ij]) * nx[I][ij]).sum(2) * w).sum(1); low = (1 - ss(.055, .095, (q[J, 1] - g0) / S)) if ks[0][0] == 't' else 0.; near = 1 - ss((.012 + .012 * low) * S, (.030 + .018 * low) * S, dj[:, 0]); go = np.clip(s + (SINK + .009 * low) * S, 0, (.034 + .012 * low) * S) * near * ss(.025 * S, .060 * S, far[J]); p = np.zeros((n, 3)); p[J] = -nl * go[:, None]
        for _ in range(3): p = p * .6 + (C @ p) * .4
        p[wl > .10] = 0; e += p
    X = X - push; e = e + push; q = X + e; gg = np.stack([smp(a, q) for a in g], 1); gn = gg / (np.linalg.norm(gg, axis=1, keepdims=True) + 1e-9); el = np.linalg.norm(e, axis=1); m = (ss(.0008, .004, el / S) * use)[:, None]
    ok = (gn * nx).sum(1, keepdims=True) > -.2; N2 = np.where(ok, nx * (1 - m) + gn * m, nx)
    for _ in range(3): N2 = N2 * (1 - .5 * m) + (C @ N2) * .5 * m
    N2 /= np.maximum(np.linalg.norm(N2, axis=1, keepdims=True), 1e-9)
    db = np.linalg.solve(L, e[:, :, None])[:, :, 0]; nb = np.einsum('ikl,ik->il', L, N2); nb /= np.maximum(np.linalg.norm(nb, axis=1, keepdims=True), 1e-9); dn = (nb - Nn) * (el > 1e-5)[:, None]
    if verbose: print(pose, 'grid', nn.tolist(), 'moved', int((el > .001).sum()), 'of', n, 'mean mm', round(el[el > .001].mean() * 1000, 1), 'max mm', round(el.max() * 1000, 1), 'normals turned', int(((N2 * nx).sum(1) < .8).sum()))
    return db, dn, dict(X=X, q=q, F=F, nx=nx, N2=N2)

if __name__ == '__main__':
    D = json.load(open(sys.argv[1])); db, dn, V = melt(D, 'sit', pouch=float(sys.argv[4]) if len(sys.argv) > 4 else 0.); out = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else {}    # argv[3]: what cat.py wrote; its skin is replaced by the refined one
    for k in ('pos', 'nor', 'idx', 'si', 'sw', 'fur', 'comb', 'lay', 'mask'): out[k] = [round(x) for x in D[k]]
    out.update(pre=1, dp=np.round(db * 1e5).astype(int).ravel().tolist(), dn=np.round(dn * 1e3).astype(int).ravel().tolist()); json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':')); np.savez(sys.argv[2] + '.npz', **V)
