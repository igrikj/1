"""Packs a sculpted cat into the small file the game downloads.  python pack.py raw.json out.json
Triangles are walked edge by edge and every point is stored as the difference from what its neighbours predict, then deflated.
src/unpack.js reads it back. Points are renumbered on the way; the surface stays the same to 0.02 mm."""
import base64, json, sys, zlib
import numpy as np
raw, out = sys.argv[1:3]; d = json.load(open(raw)); n = len(d['pos']) // 3; I = np.array(d['idx']).reshape(-1, 3).tolist(); FIFO = 24
at = {}
for t, (a, b, c) in enumerate(I):
    for e in ((a, b), (b, c), (c, a)): at.setdefault(e, []).append(t)
used = [False] * len(I); new = {}; order = []; E = []; V = []; pred = []; fifo = []; nxt = 0; left = len(I); tris = []
def ref(v, p):
    if v not in new: new[v] = len(order); order.append(v); pred.append(p); V.append(0)
    else: V.append(len(order) - new[v])
while left:
    hit = None
    for k in range(len(fifo) - 1, -1, -1):
        a, b, c = fifo[k]; t = next((t for t in at.get((b, a), ()) if not used[t]), None)
        if t is not None: hit = (len(fifo) - 1 - k, a, b, c, t); break
    if hit:
        k, a, b, c, t = hit; E.append(k); x = next(v for v in I[t] if v != a and v != b); ref(x, (new[a], new[b], new[c])); tri = (b, a, x); push = [(a, x, b), (x, b, a)]
    else:
        while used[nxt]: nxt += 1
        t = nxt; E.append(FIFO); tri = tuple(I[t])
        for v in tri: ref(v, None)
        a, b, c = tri; push = [(a, b, c), (b, c, a), (c, a, b)]
    used[t] = True; left -= 1; tris.append([new[v] for v in tri]); fifo += push; del fifo[:-FIFO]
m = len(order); o = np.array(order); parts = []
def zz(a): a = np.asarray(a, np.int64); return np.where(a >= 0, 2 * a, -2 * a - 1).astype(np.uint32)
def put(name, u, w):
    u = np.asarray(u, np.uint32).ravel(); assert u.max(initial=0) < 256 ** w, name; parts.append((name, b''.join(((u >> (8 * k)) & 255).astype(np.uint8).tobytes() for k in range(w)), w))
put('e', E, 1); put('v', V, 2)
def attr(name, q, w, para=False):
    q = np.asarray(q, np.int64).reshape(m, -1); r = np.zeros_like(q)
    for i in range(m):
        p = pred[i]; r[i] = q[i] - (q[i - 1] if i and not p else 0 if not p else q[p[0]] + q[p[1]] - q[p[2]] if para else (q[p[0]] + q[p[1]]) >> 1)
    h = 1 << (8 * w - 1); put(name, zz(((r + h) & (2 * h - 1)) - h).T, w) # differences wrap, as they do in the typed arrays that add them up again
P = lambda k, w=3: np.array(d[k], float).reshape(n, w)[o]
def oct_(N):
    N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); s = np.abs(N).sum(1, keepdims=True); h = N[:, :2] / np.maximum(s, 1e-9); g = np.where(h >= 0, 1, -1); return np.where(N[:, 2:] < 0, (1 - np.abs(h[:, ::-1])) * g, h)
attr('pos', np.round(P('pos') / 2), 2, True); attr('nor', np.round(oct_(P('nor')) * 511), 2); attr('comb', np.round(P('comb') / 1000 * 127), 2); attr('fur', np.round(P('fur', 1) / 4), 2); attr('lay', P('lay', 1), 1); attr('mask', P('mask', 1), 1)
if 'dp' in d: attr('dp', np.round(P('dp') / 4), 2); attr('dn', np.round(P('dn') / 16), 2)
si = P('si', 4).astype(int); sw = np.round(P('sw', 4) / 1000 * 255).astype(int); k = np.argsort(-sw, axis=1, kind='stable'); si = np.take_along_axis(si, k, 1); sw = np.take_along_axis(sw, k, 1); si[sw == 0] = 0
SI = si.copy(); SW = sw.copy(); r = np.zeros_like(si); q = np.zeros_like(sw)
for i in range(m): # bones in the order the neighbour lists them, so most of this is zeros
    p = pred[i]; j = p[0] if p else i - 1 if i else None
    if j is not None:
        have = {b: w for b, w in zip(si[i], sw[i]) if w}; slots = [b if SW[j][s] and b in have else None for s, b in enumerate(SI[j])]; rest = [b for b in have if b not in slots]
        for s in range(4):
            if slots[s] is None: slots[s] = rest.pop(0) if rest else 0
        ws = []; seen = set()
        for b in slots: ws.append(have.get(b, 0) if b not in seen else 0); seen.add(b)
        SI[i] = slots; SW[i] = ws; r[i] = SI[i] - SI[j]; q[i] = SW[i] - SW[j]
    else: r[i] = SI[i]; q[i] = SW[i]
put('si', zz(r).T, 1); put('sw', zz(q).T, 2)
z = zlib.compress(b''.join(b for _, b, _ in parts), 9)
meta = {k: v for k, v in d.items() if k not in ('pos', 'nor', 'idx', 'si', 'sw', 'fur', 'comb', 'lay', 'mask', 'dp', 'dn')}; meta['n'] = m; meta['t'] = len(I)
json.dump({**meta, 'z': base64.b64encode(z).decode()}, open(out, 'w'), separators=(',', ':'))
print(d['name'], 'points', n, '->', m, 'restarts', E.count(FIFO), 'bytes', len(z), 'file', len(open(out).read()), {a: len(zlib.compress(b, 9)) for a, b, _ in parts})
