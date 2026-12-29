"""Bites pieces out of a cat's ears: cuts the finished skin along a curve and closes the edge between the two walls of the ear.
usage: python tear.py in.json out.json   (after melt.py, before pack.py; the same curve stands in src/fur.js as tornAt)"""
import json, sys, numpy as np
D = json.load(open(sys.argv[1])); n = len(D['pos']) // 3; W = dict(pos=3, nor=3, fur=1, comb=3, lay=1, mask=1, si=4, sw=4, dp=3, dn=3)
A = {k: np.array(D[k], float).reshape(n, w) for k, w in W.items() if k in D}; F = np.array(D['idx']).reshape(-1, 3); E = D['ear']; names = [b['n'] for b in D['bones']]
P = A['pos'] / 1e5; b, a, sd = (np.array(E[k]) for k in 'bas'); q = np.c_[np.abs(P[:, 0]), P[:, 1:]] - b; t = q @ a / E['L']; s = q @ sd / E['w']; onear = (A['sw'] * np.isin(A['si'], [names.index('earL'), names.index('earR')])).sum(1) / A['sw'].sum(1) > .5
def bite(left, t, s):   # above 0: gone
    return np.where(left, np.maximum(t - (.745 - .16 * s + .013 * np.sin(s * 9 + .6) + .006 * np.sin(s * 23 + 2)), (s - .36) * .52 - np.abs(t - .47)), np.maximum((-s - .40) * .55 - np.abs(t - .60), t - (.845 - .7 * s * s)))   # the other ear only lost its very tip
left = P[:, 0] > 0; g = np.where(onear & (t > .2), bite(left, t, s), -1.); g = np.where(np.abs(g) < 1e-3, -1e-3, g)
new = {}; rows = {k: [v] for k, v in A.items()}; cnt = n; out = []; rim = []
def cut(i, j):   # i stays, j goes
    global cnt
    k = (i, j)
    if k not in new:
        u = 0., 1.
        lo, hi = 0., 1.
        for _ in range(18):
            m = (lo + hi) / 2; lo, hi = (m, hi) if bite(left[i], t[i] + (t[j] - t[i]) * m, s[i] + (s[j] - s[i]) * m) < 0 else (lo, m)
        for c, v in A.items(): rows[c].append((v[i] if c in ('si', 'sw', 'mask') else v[i] + (v[j] - v[i]) * lo)[None])
        new[k] = cnt; cnt += 1
    return new[k]
for f in F.tolist():
    o = [g[v] > 0 for v in f]; c = sum(o)
    if c == 0: out.append(f)
    elif c == 1:
        r = o.index(True); x, y, z = f[r], f[(r + 1) % 3], f[(r + 2) % 3]; p1, p2 = cut(y, x), cut(z, x); out += [[p1, y, z], [p1, z, p2]]; rim.append((p2, p1))
    elif c == 2:
        r = o.index(False); x, y, z = f[r], f[(r + 1) % 3], f[(r + 2) % 3]; p1, p2 = cut(x, y), cut(x, z); out.append([x, p1, p2]); rim.append((p1, p2))
A = {k: np.concatenate(v) for k, v in rows.items()}; nx = dict(rim); caps = 0
# every rim runs up one wall of the ear and back down the other: sew the two sides together like a zip
while nx:
    st = next(iter(nx)); L = [st]
    while True:
        e = nx.pop(L[-1], None)
        if e is None or e == L[0]: break
        L.append(e)
    if len(L) < 4: continue
    X = A['pos'][L]; m = len(L); far = np.linalg.norm(X[:, None] - X[None], axis=2); i, j = np.unravel_index(far.argmax(), far.shape); i, j = min(i, j), max(i, j)
    up = L[i:j + 1]; dn = (L[j:] + L[:i + 1])[::-1]; x = y = 0; T = []
    while x < len(up) - 1 or y < len(dn) - 1:
        gx = np.linalg.norm(A['pos'][up[x + 1]] - A['pos'][dn[y]]) if x < len(up) - 1 else 9e9; gy = np.linalg.norm(A['pos'][up[x]] - A['pos'][dn[y + 1]]) if y < len(dn) - 1 else 9e9
        if gx <= gy: T.append((up[x + 1], up[x], dn[y])); x += 1
        else: T.append((up[x], dn[y], dn[y + 1])); y += 1
    T = [q for q in T if len(set(q)) == 3]; out += [list(q) for q in T]; caps += len(T)
A['fur'][n:] = np.minimum(A['fur'][n:], 90); A['mask'][n:] = 3
out = np.array(out); use = np.unique(out); mp = -np.ones(cnt, int); mp[use] = np.arange(len(use))
for k, v in A.items(): D[k] = np.round(v[use]).astype(int).ravel().tolist()
D['idx'] = mp[out].ravel().tolist(); json.dump(D, open(sys.argv[2], 'w'), separators=(',', ':'))
print('points', n, '->', len(use), 'cut edges', len(new), 'sewn', caps, 'triangles', len(F), '->', len(out))
