"""Procedural dead-leaf atlas: 4x4 cells (oak, beech, maple, birch, hornbeam).
Outputs albedo+alpha and normal.xy + thickness + roughness."""
import sys, numpy as np
from scipy.ndimage import gaussian_filter, zoom, distance_transform_edt as edt
from scipy.spatial import cKDTree
from PIL import Image
OUT = sys.argv[1]; CELL = 512; N = 768
rng = np.random.default_rng(11)

def fbm(n, base, octs, seed, gain=.5):
    r = np.random.default_rng(seed); out = np.zeros((n, n)); a = 1; s = 0
    for o in range(octs):
        k = base * 2**o
        g = r.random((k + 3, k + 3)); z = zoom(g, (n + 0.0) / k, order=3)[:n, :n]
        out += a * z; s += a; a *= gain
    out /= s; return (out - out.mean()) / (out.std() + 1e-6)

Y, X = np.mgrid[0:N, 0:N]; X = (X + .5) / N * 2 - 1; Y = 1 - (Y + .5) / N * 2
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
H = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])**2.2
PAL = dict(
  oak=['8c6239', '6b4526', 'a98455', '3d281a'], beech=['a5682f', '824718', 'c08a4c', '4a2a14'],
  maple=['a8773a', '85481f', 'c9a05c', '4e2f1b'], birch=['b08a45', '8a6530', 'cfae6a', '4b3520'],
  hornbeam=['937045', '70502e', 'b3946a', '40301f'], rotten=['4d3a2a', '37281d', '6d5640', '1f1712'])

def make(kind, seed, decay):
    r = np.random.default_rng(seed); n1 = fbm(N, 3, 5, seed + 1); n2 = fbm(N, 10, 5, seed + 2); n3 = fbm(N, 40, 3, seed + 3)
    x = X + .012 * n1; y = Y + .010 * fbm(N, 3, 3, seed + 9)
    bend = r.uniform(-.13, .13); y0, y1 = -.70, .90; t = (y - y0) / (y1 - y0); v = x - bend * np.sin(np.clip(t, 0, 1) * np.pi)
    tc = np.clip(t, 1e-4, 1 - 1e-4); side = np.sign(v); av = np.abs(v)
    asym = 1 + side * r.uniform(-.07, .07)
    if kind == 'maple':
        by = -.42; dx, dy = x, y - by; th = np.arctan2(dx, dy); rad = np.hypot(dx, dy)
        PR = np.array([(0, 1.0), (5, .84), (12, .77), (16, .82), (21, .60), (27, .47), (33, .53), (39, .76), (45, .74), (50, .97), (56, .79), (63, .79),
                       (67, .66), (75, .46), (82, .43), (90, .52), (99, .72), (107, .60), (117, .61), (124, .44), (140, .33), (160, .24), (172, .13), (180, .06)])
        Rr = []
        for sd_ in (1, -1):
            q_ = PR.copy(); q_[1:-1, 0] += r.uniform(-1.6, 1.6, len(q_) - 2); q_[:-2, 1] *= r.uniform(.93, 1.06, len(q_) - 2)
            Rr.append(np.interp(np.degrees(np.abs(th)), q_[:, 0], q_[:, 1]))
        R = 1.24 * np.where(th > 0, Rr[0], Rr[1]) * (1 + .02 * n2); vd = np.full_like(x, 9.); sec = np.full_like(x, 9.); along = np.zeros_like(x); best = np.full_like(x, 9.)
        for a in (0, .87, -.87, 1.75, -1.75):
            d = np.abs(np.angle(np.exp(1j * (th - a)))); px = dx * np.cos(a) - dy * np.sin(a); py = dx * np.sin(a) + dy * np.cos(a)
            vd = np.minimum(vd, np.abs(px) + 9 * (py < 0)); p = (py - np.abs(px) * .9) / .17; own = d < best
            sec = np.where(own, np.abs(p - np.round(p)) * .17 * .74, sec); along = np.where(own, np.abs(px), along); best = np.minimum(best, d)
        inside = (R - rad) * .55; spacing = .17; p = along / .17
        stem = np.where(y < by, np.abs(x), 9); tdist = vd
    else:
        if kind == 'oak':
            k = r.uniform(4.3, 5.4); env = .50 * np.sin(np.pi * tc**1.25)**.75 * (1 - .15 * (1 - tc))
            w = env * (1 + .40 * np.cos(2 * np.pi * (k * tc**.95 + .25 * side * r.uniform(-.4, .4)) + .4)) * .86 + .015
            c, kq, spacing = .85, .1, 1.6 / k
        elif kind == 'beech':
            w = .47 * np.sin(np.pi * tc**.92)**.85 * (1 + .018 * np.cos(2 * np.pi * 8.5 * tc)); c, kq, spacing = .95, .25, 1.6 / 8.5
        elif kind == 'birch':
            w = .56 * np.clip(tc / .28, 0, 1)**.55 * np.clip((1 - tc) / .72, 0, 1)**.92
            w *= 1 + .10 * (np.abs((tc * 15 + av * 2) % 1 - .3)) - .03; c, kq, spacing = .8, .15, 1.6 / 6.5
        else:
            w = .40 * np.sin(np.pi * tc**.88)**.72; w *= 1 + .07 * (np.abs((tc * 24) % 1 - .3)); c, kq, spacing = 1.05, .1, 1.6 / 12
        w = w * asym * (1 + .03 * n1); inside = np.where((t > 0) & (t < 1), w - av, -av - .02)
        p = (y - av * c + kq * v * v * 2 + .25 * spacing * side) / spacing
        sec = np.abs(p - np.round(p)) * spacing / np.hypot(1, c); tdist = np.where(t < 1, av, 9); along = av
        stem = np.where((y < y0 + .05), np.abs(x - bend * np.sin(np.clip(t, 0, 1) * np.pi) - .12 * bend * (y - y0)), 9)
    blade = inside > 0; ed = edt(blade) / N * 2
    # reticulate venation
    pts = r.random((2600, 2)) * 2 - 1; d, _ = cKDTree(pts).query(np.c_[X.ravel(), Y.ravel()], k=2); cell = (d[:, 1] - d[:, 0]).reshape(N, N)
    lad = np.abs(((along / .055 + .35 * n2 + np.floor(p) * .37) % 1) - .5) * .055
    mid = np.exp(-(tdist / (.012 + .010 * np.clip(1 - tc, 0, 1)))**2); s2 = np.exp(-(sec / .0075)**2); s3 = .5 * np.exp(-(lad / .004)**2); s4 = .30 * np.exp(-(cell / .010)**2)
    vein = np.clip(mid + .8 * s2 + .45 * s3 + s4, 0, 1)
    puck = np.clip(np.minimum(sec / (spacing * .35), 1), 0, 1) * .020 + .006 * smooth(0, .03, cell)
    hgt = puck - .010 * mid - .004 * s2 + .010 * n1 + .0035 * n2 + .0012 * n3
    # colour
    P = [H(c) for c in PAL[kind]]; Rn = [H(c) for c in PAL['rotten']]
    m1 = smooth(-1, 1.2, n1 + .4 * n2)[..., None]; m2 = smooth(.1, 1.8, n2 + .3 * n3 - .3 * n1)[..., None]
    col = P[0] * (1 - m1) + P[1] * m1; col = col * (1 - .6 * m2) + P[2] * .6 * m2
    rot = Rn[0] * (1 - m2) + Rn[2] * m2 * .7 + Rn[1] * .3
    edge = np.exp(-ed / (.03 + .10 * decay)) * smooth(-.8, 1.0, n1 + n2 * .6)
    k = np.clip(decay * .75 + .8 * edge + .35 * decay * n1, 0, 1)[..., None]; col = col * (1 - k) + rot * k
    sp = r.random((int(20 + 90 * decay), 2)) * 2 - 1; sd, si = cKDTree(sp).query(np.c_[X.ravel(), Y.ravel()]); sr = r.uniform(.006, .035, len(sp))
    spot = smooth(1.0, .55, (sd.reshape(N, N) / sr[si.reshape(N, N)]) + .15 * n3); col = col * (1 - .72 * spot[..., None]) + P[3] * .72 * spot[..., None] * .7
    vcol = P[2] * 1.15 if decay < .55 else Rn[1]; vm = (vein * (.55 if decay < .55 else .4))[..., None]; col = col * (1 - vm) + vcol * vm
    col *= (1 + .10 * n3 + .06 * n2)[..., None]; col *= (.80 + .20 * smooth(0, .05, ed))[..., None]
    # holes, torn margin
    hole = (fbm(N, 5, 4, seed + 30) + .5 * n2) > (2.25 - 1.0 * decay); tear = inside < (.05 * decay * np.clip(n2 + .6 * n1, 0, 3))
    alpha = blade & ~tear & ~(hole & (vein < .75)); st = (stem < .0125 + .006 * (y < y0 - .15)) & (y > -.985) & (y < 0)
    a = np.maximum(alpha, st).astype(float); col = np.where((st & ~alpha)[..., None], P[1] * .55, col)
    thick = np.clip(.75 - .55 * vein - .35 * k[..., 0] + .06 * n2, .04, 1) * ~st
    rough = np.clip(.52 + .16 * n2 * .5 + .22 * decay - .06 * vein, .28, .95)
    # bleed colour outside the mask so mips stay clean
    _, idx = edt(a < .5, return_indices=True); col = col[idx[0], idx[1]]; hgt = hgt[idx[0], idx[1]]
    gy, gx = np.gradient(gaussian_filter(hgt, 1.0) * N / 2 * 1.5); nx, ny = -gx, gy
    f = CELL / N; Z = lambda q: np.stack([np.asarray(Image.fromarray(q[..., i].astype('f4')).resize((CELL, CELL), Image.LANCZOS)) for i in range(q.shape[-1])], -1)
    l = np.sqrt(nx**2 + ny**2 + 1)
    return Z(np.dstack([np.clip(col, 0, 1)**(1 / 2.2), a])), Z(np.dstack([nx / l * .5 + .5, ny / l * .5 + .5, thick, rough]))

spec = [('oak', .15), ('oak', .45), ('oak', .85), ('oak', .3), ('beech', .1), ('beech', .4), ('beech', .8), ('beech', .25),
        ('maple', .15), ('maple', .5), ('maple', .9), ('birch', .1), ('birch', .55), ('hornbeam', .2), ('hornbeam', .6), ('hornbeam', .95)]
from multiprocessing import Pool
def job(a): i, (k, d) = a; return make(k, 100 + i * 7, d)
if __name__ == '__main__':
    with Pool(4) as p: R = p.map(job, enumerate(spec))
    A = np.zeros((4 * CELL, 4 * CELL, 4)); B = A.copy()
    for i, (a, b) in enumerate(R): s = np.s_[(i // 4) * CELL:(i // 4 + 1) * CELL, (i % 4) * CELL:(i % 4 + 1) * CELL]; A[s] = a; B[s] = b
    for n, q in (('leaf_col', A), ('leaf_nrm', B)): Image.fromarray((np.clip(q, 0, 1) * 255 + .5).astype('u1'), 'RGBA').save(f'{OUT}/{n}.png')
