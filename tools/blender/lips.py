"""Part the lips of a finished cat. The sculpted slit is about one voxel wide, so in the mesh the two lips are still fused here and there
and a smooth jaw weight across them tears into teeth. Cut every triangle along the exact lip line and hang the lower half on the jaw.
  python lips.py cat.json ...     (works in place; a file that is already parted is left alone)"""
import json, sys, numpy as np

SMILES = dict(ginger=(.21, .20), siamese=(.13, .06), coon=(.17, .15), british=(.10, -.09))   # cats built before the file said it itself

def line(ax, md, sm): return -.84 - md - sm[0] * np.sin(np.clip(ax / .60, 0, 1) * np.pi * .5) + sm[1] * np.clip((ax - .60) / .60, 0, 1) ** 1.4

def part(d, sm, half=1.0):
    """d: the json of a cat; sm: smile; half: how wide the mouth is, 1 = the usual"""
    if d.get('parted'): return d
    g = lambda k, c, s: np.array(d[k], float).reshape(-1, c) / s
    co, nr, cb, sw = g('pos', 3, 1e5), g('nor', 3, 1e3), g('comb', 3, 1e3), g('sw', 4, 1e3); fur, lay = g('fur', 1, 1e5), g('lay', 1, 1e2); si = np.array(d['si']).reshape(-1, 4); mask = np.array(d['mask']); fa = np.array(d['idx']).reshape(-1, 3)
    names = [b['n'] for b in d['bones']]; nb = len(names); ji, hi = names.index('jaw'), names.index('head'); N = len(co); W = np.zeros((N, nb))
    for i in range(4): np.add.at(W, (np.arange(N), si[:, i]), sw[:, i])
    hc, hs, md, zt = np.array(d['hc']), d['hs'], d['md'], d['zt']; mh = 1.06 * d['muzW'] * half; zb = zt - 1.9
    Q = lambda c: (c - hc) / hs
    def height(c): q = Q(c); return q[:, 1] - line(np.abs(q[:, 0]), md, sm)
    def inside(c): q = Q(c); f = np.minimum((mh - np.abs(q[:, 0])) / .30, (q[:, 2] - zb) / .45); f = np.clip(f, 0, 1); return f * f * (3 - 2 * f)     # 1 where the lips part, 0 from the corner on
    dy = height(co); q = Q(co); near = (inside(co) > 0) & (np.abs(dy) < .004); co[near, 1] -= (dy[near]) * hs; dy = height(co); dy[np.abs(dy) < 1e-7] = 0
    side = np.sign(dy); k = inside(co); A = [co, nr, cb, W, fur, lay]; add = [[] for _ in A]; amask = []; aside = []; cut = {}; twin = {}; out = []; n = N
    def new(vals, m, s):
        nonlocal n
        for l, v in zip(add, vals): l.append(v)
        amask.append(m); aside.append(s); n += 1; return n - 1
    def split(a, b, s):      # the point where the edge a-b crosses the line, once for each lip
        key = (min(a, b), max(a, b), s)
        if key not in cut:
            i, j = key[:2]; t = dy[i] / (dy[i] - dy[j]); cut[key] = new([x[i] * (1 - t) + x[j] * t for x in A], mask[i] if t < .5 else mask[j], s)
        return cut[key]
    def own(a, s):           # a vertex on the line belongs to both lips
        if side[a] != 0: return a
        if (a, s) not in twin: twin[a, s] = new([x[a] for x in A], mask[a], s)
        return twin[a, s]
    for f in fa.tolist():
        s = side[f]; kk = k[f].max()
        if kk <= 0: out.append(f); continue
        if s.min() >= 0 or s.max() <= 0:
            u = 1 if s.max() > 0 else -1; out.append([own(a, u) for a in f]); continue
        for u in (1, -1):    # keep the part of the triangle on this side
            poly = []
            for i in range(3):
                a, b = f[i], f[(i + 1) % 3]
                if side[a] * u >= 0: poly.append(own(a, u))
                if side[a] * side[b] < 0: poly.append(split(a, b, u))
            for i in range(1, len(poly) - 1): out.append([poly[0], poly[i], poly[i + 1]])
    co, nr, cb, W, fur, lay = [np.concatenate([a, np.array(l).reshape(-1, a.shape[1])]) if l else a for a, l in zip(A, add)]; mask = np.concatenate([mask, np.array(amask, int)]); lip = np.concatenate([np.zeros(N), np.array(aside)])
    for a in (nr, cb): a /= np.linalg.norm(a, axis=1, keepdims=True) + 1e-9
    q = Q(co); dy = height(co); dy = np.where(lip != 0, lip * 1e-4, dy); k = inside(co); ax = np.abs(q[:, 0])
    soft = np.clip(-dy / (.50 + np.clip(ax - mh, 0, 9) * .8) + .5, 0, 1); hard = (dy < 0) * 1.
    near = k * np.clip(1.6 - np.abs(dy) / .5, 0, 1); j = soft * (1 - near) + hard * near
    j *= np.clip((q[:, 2] - .1) / 1.5, 0, 1) * np.clip((2.3 * d['headW'] - ax) / .7, 0, 1); t = W[:, ji] + W[:, hi]; W[:, ji] = t * j; W[:, hi] = t * (1 - j)
    fa = np.array(out); c = co[fa]; fa = fa[np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1) > 1e-11]; o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w /= w.sum(1, keepdims=True)
    use = np.unique(fa); at = np.full(len(co), -1); at[use] = np.arange(len(use)); fa = at[fa]; R = lambda x, s: np.round(x[use] * s).astype(int).ravel().tolist()
    d.update(pos=R(co, 1e5), nor=R(nr, 1e3), comb=R(cb, 1e3), sw=R(w, 1e3), si=o[use].ravel().tolist(), fur=R(fur, 1e5), lay=R(lay, 1e2), mask=mask[use].tolist(), idx=fa.ravel().tolist(), smile=list(sm), mouth=round(mh, 4), parted=1)
    print(d['name'], 'lips parted: verts', N, '->', len(use), 'tris', len(fa)); return d

def hollow(d):
    """take out the crumpled walls between the lips: the game puts a dark hollow and a tongue behind them"""
    if d.get('hollow') or not d.get('parted'): return d
    co = np.array(d['pos'], float).reshape(-1, 3) / 1e5; fa = np.array(d['idx']).reshape(-1, 3); q = (co - np.array(d['hc'])) / d['hs']; dy = q[:, 1] - line(np.abs(q[:, 0]), d['md'], d['smile']); c = q[fa].mean(1); p = q[fa]
    fn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); ny = np.abs(fn[:, 1]) / (np.linalg.norm(fn, axis=1) + 1e-12); near = (np.abs(dy[fa]).max(1) < .075) & (np.abs(c[:, 0]) < d['mouth'] + .03) & (c[:, 2] > d['zt'] - 2.05)
    x, z = np.abs(c[:, 0]), c[:, 2]; b = np.clip((x / (d['mouth'] + .05) * 24).astype(int), 0, 24); skin = np.abs(np.abs(dy[fa]).mean(1) - .14) < .05; front = np.array([np.max(z[skin & (np.abs(b - i) <= 1) & (z > d['zt'] - 2.2)], initial=-9) for i in range(25)])   # how far forward the lips come at each width
    drop = near & ((ny > .72) | (z < front[b] - .16)); keep = ~drop; fa = fa[keep]; use = np.unique(fa); at = np.full(len(co), -1); at[use] = np.arange(len(use)); d['idx'] = at[fa].ravel().tolist()
    for k, w in (('pos', 3), ('nor', 3), ('comb', 3), ('si', 4), ('sw', 4), ('fur', 1), ('lay', 1), ('mask', 1)): d[k] = np.array(d[k]).reshape(-1, w)[use].ravel().tolist()
    d['hollow'] = 1; print(d['name'], 'walls out:', int(drop.sum()), 'triangles, verts', len(use)); return d

if __name__ == '__main__':
    for f in sys.argv[1:]:
        d = json.load(open(f)); part(d, d.get('smile') or SMILES[d['name']], d.get('half', 1.)); hollow(d); json.dump(d, open(f, 'w'), separators=(',', ':'))
