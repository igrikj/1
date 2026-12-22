"""Модель таракана по концепт-арту. Поза привязки: стоит прямо, руки вниз, смотрит в +Z."""
import numpy as np
from sdf import *

HEAD = V(0, 2.17, 0.06)          # центр головы
EYE = V(0.39, 0.05, 0.37)     # глаз относительно головы (x зеркалится)
EYE_R = 0.245
HIP = V(0.16, 1.19, 0.0)
THIGH, SHIN, ANKLE = 0.52, 0.56, 0.11
SHO = V(0.2, 1.62, 0.0)
UPPER, FORE = 0.43, 0.40
WING = V(0.09, 1.70, -0.17)
WING_L = 1.02
ANT = V(0.17, 2.585, 0.14)
ANT_L, ANT_N = 1.6, 7

BONES = [
    ('root', None, (0, 0, 0)), ('hips', 'root', (0, 1.24, -0.02)), ('tail', 'hips', (0, 1.12, -0.05)),
    ('spine', 'hips', (0, 1.36, 0)), ('chest', 'spine', (0, 1.52, 0)), ('neck', 'chest', (0, 1.70, 0.02)),
    ('head', 'neck', (0, 1.80, 0.05)),
]
for s, x in (('L', 1), ('R', -1)):      # L — левая сторона персонажа (+X)
    m = V(x, 1, 1)
    e = HEAD + EYE * m
    BONES += [('eye' + s, 'head', e), ('lidUp' + s, 'head', e), ('lidLo' + s, 'head', e),
              ('brow' + s, 'head', e + V(-0.01 * x, 0.225, 0.19))]
    a = ANT * m
    for i in range(ANT_N):
        BONES.append((f'ant{s}{i}', 'head' if i == 0 else f'ant{s}{i-1}', a + V(0, ANT_L * i / ANT_N, 0)))
    sh = SHO * m
    BONES += [('arm' + s, 'chest', sh), ('fore' + s, 'arm' + s, sh - V(0, UPPER, 0)), ('hand' + s, 'fore' + s, sh - V(0, UPPER + FORE, 0))]
    h = HIP * m
    BONES += [('thigh' + s, 'hips', h), ('shin' + s, 'thigh' + s, h - V(0, THIGH, 0)), ('foot' + s, 'shin' + s, h - V(0, THIGH + SHIN, 0)),
              ('toe' + s, 'foot' + s, h - V(0, THIGH + SHIN + 0.06, -0.09))]
    w = WING * m
    BONES += [('wing' + s, 'chest', w), ('wing2' + s, 'wing' + s, w - V(0, WING_L * 0.5, 0)), ('hind' + s, 'chest', w + V(0, -0.03, 0.02))]
BI = {b[0]: i for i, b in enumerate(BONES)}
BP = {b[0]: np.array(b[2], float) for b in BONES}

SKIN, SKIN_L, SKIN_D = hexc('#f59312'), hexc('#ffb21e'), hexc('#d96a0c')
LIMB, JOINT = hexc('#e08a16'), hexc('#a8500c')
BELLY, GROOVE = hexc('#f0a024'), hexc('#a0500e')
SPOT, BROW = hexc('#b8480e'), hexc('#4a1c0a')


def pack(v, n, t, c, a, bones, weights):
    """bones — список имён, weights (N,k)."""
    w = np.clip(weights, 0, None)
    ids = np.array([BI[b] for b in bones])
    k = min(4, w.shape[1])
    o = np.argsort(-w, 1)[:, :k]
    ww = np.take_along_axis(w, o, 1)
    ww = ww / ww.sum(1, keepdims=True)
    j = ids[o]
    j[ww < 1e-3] = 0
    if k < 4:
        ww = np.pad(ww, ((0, 0), (0, 4 - k)))
        j = np.pad(j, ((0, 0), (0, 4 - k)))
    return dict(v=v, n=n, t=t, c=np.concatenate([np.broadcast_to(c, (len(v), 3)), np.asarray(a).reshape(-1, 1) * np.ones((len(v), 1))], 1),
                joints=j, weights=ww)


def join(ms):
    r = {}
    off = np.cumsum([0] + [len(m['v']) for m in ms])
    for k in ms[0]:
        if k == 't':
            r[k] = np.concatenate([m['t'] + o for m, o in zip(ms, off)])
        else:
            r[k] = np.concatenate([m[k] for m in ms])
    return r


# ---------------------------------------------------------------- голова
def head_raw(p):
    q = p - HEAD
    d = ellipsoid(q, (0, 0.03, -0.02), (0.74, 0.44, 0.52))
    d = smin(d, ellipsoid(q, (0.03, 0.17, -0.05), (0.52, 0.34, 0.44)), 0.22)        # купол
    for x in (-1, 1):
        d = smin(d, ellipsoid(q, (x * 0.42, -0.12, 0.08), (0.36, 0.27, 0.36)), 0.2)  # щёки
        d = smin(d, ellipsoid(q, (x * 0.36, 0.17, 0.33), (0.26, 0.12, 0.16)), 0.14)  # надбровья
    d = smin(d, ellipsoid(q, (0, -0.25, 0.2), (0.34, 0.17, 0.3)), 0.2)               # подбородок
    return smax(d, -(q[:, 1] + 0.44), 0.16)


def head_sdf(p):
    d = head_raw(p)
    for x in (-1, 1):
        e = HEAD + EYE * V(x, 1, 1)
        d = smax(d, -sphere(p, e, EYE_R + 0.008), 0.05)                              # глазницы
        a = ANT * V(x, 1, 1)
        d = smin(d, torus(p, a + V(0, -0.012, 0), (x * 0.1, 1, 0.1), 0.045, 0.02), 0.03)  # основания усов
    return smin(d, capsule(p, (0, 1.66, 0.02), (0, 1.86, 0.05), 0.12, 0.17), 0.09)   # шея


def head():
    v, n, t = mesh(head_sdf, HEAD - V(1.0, 0.58, 0.8), HEAD + V(1.0, 0.68, 0.9), 0.021, 0.42)
    q = v - HEAD
    c = mix(SKIN, SKIN_L, smoothstep(0.12, -0.28, q[:, 1]) * smoothstep(-0.1, 0.4, q[:, 2]) * 0.85)
    c = mix(c, SKIN_D, smoothstep(0.42, 0.8, np.abs(q[:, 0])) * 0.55)
    c = mix(c, SKIN_D, smoothstep(0.1, -0.5, q[:, 2]) * 0.6)
    c = mix(c, SKIN_D, smoothstep(0.18, 0.5, q[:, 1]) * 0.35)
    c = mix(c, SKIN_D, (noise(v, 5, 1) * 0.6 + noise(v, 14, 2) * 0.4) * 0.28)
    # пятна на макушке, как на арте
    for sx, sz, rx, rz, a in ((0.10, 0.17, .105, .06, 15), (-0.09, 0.2, .075, .055, -10), (0.03, 0.03, .12, .06, 5), (0.27, 0.06, .10, .055, 30),
                              (-0.24, 0.04, .07, .045, -25), (-0.02, 0.29, .035, .025, 0), (0.22, 0.24, .035, .022, 0), (-0.2, 0.2, .022, .018, 0),
                              (0.33, 0.2, .02, .015, 0), (-0.33, 0.13, .02, .016, 0), (0.12, -0.12, .09, .05, -20), (-0.13, -0.13, .1, .05, 20)):
        r = np.radians(a)
        dx, dz = q[:, 0] - sx, q[:, 2] - sz
        e = np.hypot((dx * np.cos(r) + dz * np.sin(r)) / rx, (-dx * np.sin(r) + dz * np.cos(r)) / rz) + (noise(v, 22, 5) - .5) * .35
        c = mix(c, SPOT, (1 - smoothstep(0.75, 1.1, e)) * (q[:, 1] > 0.15) * 0.75)
    for x in (-1, 1):                                                              # тёплые веки вокруг глаз
        r = length(q - EYE * V(x, 1, 1))
        c = mix(c, SKIN_D, (1 - smoothstep(EYE_R, EYE_R + 0.09, r)) * 0.45)
        c = mix(c, JOINT, 1 - smoothstep(0.045, 0.085, length(v - ANT * V(x, 1, 1))))
    a = ao(head_sdf, v, n, 0.3)
    w = np.stack([smoothstep(1.70, 1.84, v[:, 1]), 1 - smoothstep(1.70, 1.84, v[:, 1])], 1)
    return pack(v, n, t, c, a, ['head', 'neck'], w)


# ---------------------------------------------------------------- туловище
def torso():
    ys = np.array([0.93, 1.03, 1.14, 1.26, 1.38, 1.50])
    zs = np.array([-0.15, -0.10, -0.06, -0.03, -0.01, 0.0])
    rs = np.array([0.10, 0.165, 0.21, 0.235, 0.235, 0.215])

    def f(p):
        d = np.full(len(p), 9.0)
        for y, z, r in zip(ys, zs, rs):
            d = smin(d, ellipsoid(p, (0, y, z), (r, 0.088, r * 0.93)), 0.018)
        d = smin(d, ellipsoid(p, (0, 1.615, -0.01), (0.215, 0.115, 0.19)), 0.03)     # грудь
        d = smin(d, ellipsoid(p, (0, 1.70, 0.0), (0.15, 0.07, 0.14)), 0.03)
        for x in (-1, 1):
            d = smin(d, sphere(p, (x * 0.185, 1.625, 0.0), 0.075), 0.06)             # плечи
            d = smin(d, sphere(p, (x * 0.15, 1.19, 0.0), 0.095), 0.05)               # бёдра
        return d
    v, n, t = mesh(f, (-0.4, 0.78, -0.4), (0.4, 1.82, 0.35), 0.016, 0.5)
    a = ao(f, v, n, 0.12, power=1.3)
    front = smoothstep(-0.1, 0.5, n[:, 2]) * smoothstep(0.24, 0.1, np.abs(v[:, 0]))
    c = mix(LIMB, BELLY, front)
    c = mix(c, JOINT, smoothstep(0.2, -0.5, n[:, 2]) * 0.75)
    ring = np.min(np.abs(v[:, 1:2] - (ys[:-1] + ys[1:]) / 2), 1)
    c = mix(c, GROOVE, (1 - smoothstep(0.0, 0.028, ring)) * (v[:, 1] < 1.5) * 0.85)
    c = mix(c, SKIN_D, noise(v, 16, 3) * 0.3)
    y = v[:, 1]
    bones = ['tail', 'hips', 'spine', 'chest', 'neck']
    cen = np.array([1.0, 1.2, 1.36, 1.56, 1.76])
    w = np.exp(-((y[:, None] - cen) / 0.085) ** 2) + 1e-9
    return pack(v, n, t, c, a, bones, w)


# ---------------------------------------------------------------- конечности
def limb_weights(y, joints, blend=0.05):
    """Мягкий переход между костями вниз по -Y."""
    w = []
    prev = np.ones(len(y))
    for j in joints:
        s = smoothstep(j + blend, j - blend, y)
        w.append(prev * (1 - s))
        prev = prev * s
    w.append(prev)
    return np.stack(w, 1)


def arm(side):
    x = 1 if side == 'L' else -1
    S = SHO * V(x, 1, 1)
    ye, yh = S[1] - UPPER, S[1] - UPPER - FORE

    def f(p):
        q = p - V(S[0], 0, S[2])
        d = capsule(q, (0, S[1], 0), (0, ye + 0.05, 0), 0.058, 0.042)
        d = smin(d, sphere(q, (0, S[1], 0), 0.074), 0.02)
        d = smin(d, sphere(q, (0, ye, 0), 0.056), 0.008)                             # локоть-шарнир
        d = smin(d, capsule(q, (0, ye - 0.05, 0), (0, yh + 0.06, 0), 0.046, 0.034), 0.008)
        d = smin(d, torus(q, (0, yh + 0.045, 0), (0, 1, 0), 0.026, 0.017), 0.01)     # запястье
        # кулак
        d = smin(d, ellipsoid(q, (0, yh - 0.055, 0.0), (0.075, 0.085, 0.07)), 0.03)
        for i in range(4):
            z = -0.052 + i * 0.035
            d = smin(d, capsule(q, (x * 0.02, yh - 0.115, z), (-x * 0.055, yh - 0.095, z), 0.027), 0.014)
        d = smin(d, capsule(q, (-x * 0.03, yh - 0.04, 0.06), (-x * 0.055, yh - 0.09, 0.045), 0.026, 0.022), 0.014)
        return d
    v, n, t = mesh(f, S + V(-0.14, -UPPER - FORE - 0.2, -0.14), S + V(0.14, 0.12, 0.14), 0.0115, 0.42)
    y = v[:, 1]
    c = mix(LIMB, JOINT, np.exp(-((y - ye) / 0.05) ** 2) * 0.8 + np.exp(-((y - yh - 0.045) / 0.03) ** 2) * 0.8)
    c = mix(c, SKIN, smoothstep(ye + 0.1, S[1] - 0.05, y) * 0.8)
    c = mix(c, SKIN_L, smoothstep(0.0, 0.9, n[:, 2]) * 0.18)
    c = mix(c, JOINT, noise(v, 18, 4) * 0.25)
    return pack(v, n, t, c, ao(f, v, n, 0.08, power=1.2), ['arm' + side, 'fore' + side, 'hand' + side], limb_weights(y, [ye, yh + 0.02], 0.035))


def leg(side):
    x = 1 if side == 'L' else -1
    H = HIP * V(x, 1, 1)
    yk, ya = H[1] - THIGH, H[1] - THIGH - SHIN

    def f(p):
        q = p - V(H[0], 0, H[2])
        d = capsule(q, (0, H[1], 0), (0, yk + 0.06, 0), 0.085, 0.05)
        d = smin(d, ellipsoid(q, (0, H[1] - 0.14, 0.005), (0.08, 0.17, 0.085)), 0.05)
        d = smin(d, sphere(q, (0, yk, 0.004), 0.066), 0.008)                         # колено-шарнир
        d = smin(d, capsule(q, (0, yk - 0.05, 0), (0, ya + 0.1, 0), 0.056, 0.036), 0.008)
        d = smin(d, ellipsoid(q, (0, yk - 0.17, -0.018), (0.05, 0.13, 0.055)), 0.04)  # икра
        for i in range(3):
            d = smin(d, torus(q, (0, ya + 0.085 - i * 0.04, 0), (0, 1, 0), 0.026 + i * .004, 0.018), 0.01)
        # ступня с двумя пальцами
        d = smin(d, ellipsoid(q, (0, ya - 0.045, 0.03), (0.062, 0.058, 0.09)), 0.025)
        for s in (-1, 1):
            d = smin(d, ellipsoid(q, (s * 0.042, ya - 0.058, 0.115), (0.046, 0.05, 0.07)), 0.014)
        d = smin(d, ellipsoid(q, (0, ya - 0.06, -0.055), (0.04, 0.045, 0.045)), 0.02)
        return smax(d, -(q[:, 1] - 0.004), 0.02)
    v, n, t = mesh(f, H + V(-0.14, -H[1] - 0.02, -0.16), H + V(0.14, 0.13, 0.22), 0.0125, 0.42)
    y = v[:, 1]
    c = mix(LIMB, JOINT, np.exp(-((y - yk) / 0.055) ** 2) * 0.75 + smoothstep(ya + 0.13, ya + 0.02, y) * 0.55)
    c = mix(c, SKIN, smoothstep(yk + 0.12, H[1], y) * 0.85)
    c = mix(c, SKIN_L, smoothstep(0.0, 0.9, n[:, 2]) * 0.2)
    c = mix(c, JOINT, noise(v, 18, 6) * 0.25)
    w = limb_weights(y, [yk, ya + 0.03], 0.035)
    toe = smoothstep(0.07, 0.11, v[:, 2] - H[2]) * smoothstep(ya + 0.05, ya, y)
    w = np.concatenate([w[:, :2], w[:, 2:] * (1 - toe[:, None]), w[:, 2:] * toe[:, None]], 1)
    return pack(v, n, t, c, ao(f, v, n, 0.09, power=1.2), ['thigh' + side, 'shin' + side, 'foot' + side, 'toe' + side], w)


# ---------------------------------------------------------------- лицо
def lid(side, up):
    x = 1 if side == 'L' else -1
    E = HEAD + EYE * V(x, 1, 1)
    s = 1 if up else -1
    R = EYE_R + (0.016 if up else 0.012)

    def f(p):
        q = p - E
        d = np.abs(length(q) - R) - 0.011
        d = smax(d, -s * q[:, 1], 0.01)
        return smin(d, torus(q, (0, 0, 0), (0, 1, 0), R + 0.002, 0.0165), 0.014)      # валик по краю века
    v, n, t = mesh(f, E - 0.27, E + 0.27, 0.0165, 0.4)
    c = mix(SKIN, SKIN_D, 0.35 + 0.3 * smoothstep(0.05, 0.0, np.abs(v[:, 1] - E[1])))
    return pack(v, n, t, c, 0.95, ['lidUp' + side if up else 'lidLo' + side], np.ones((len(v), 1)))


def brow(side):
    x = 1 if side == 'L' else -1
    B = BP['brow' + side]

    def f(p):
        q = (p - B) * V(x, 1, 1)                                    # +x — наружу от носа
        pts = [(-0.21, -0.03, 0.03, 0.036), (-0.1, 0.0, 0.055, 0.046), (0.03, 0.018, 0.045, 0.04), (0.15, 0.012, -0.005, 0.026), (0.235, -0.018, -0.075, 0.01)]
        d = np.full(len(p), 9.0)
        for a, b in zip(pts, pts[1:]):
            d = smin(d, capsule(q, a[:3], b[:3], a[3], b[3]), 0.02)
        return d
    v, n, t = mesh(f, B - V(0.3, 0.12, 0.14), B + V(0.3, 0.12, 0.16), 0.0115, 0.45)
    c = mix(BROW, hexc('#7a3413'), smoothstep(0.2, 1.0, n[:, 1]) * 0.5 + 0.2 * noise(v, 40, 8))
    return pack(v, n, t, c, 1.0, ['brow' + side], np.ones((len(v), 1)))


def eyeball(side):
    x = 1 if side == 'L' else -1
    E = HEAD + EYE * V(x, 1, 1)
    nu, nv = 28, 18
    th, ph = np.meshgrid(np.linspace(0, np.pi, nv + 1), np.linspace(0, 2 * np.pi, nu + 1), indexing='ij')
    n = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], -1).reshape(-1, 3)   # полюс на +Z (зрачок)
    i = (np.arange(nv)[:, None] * (nu + 1) + np.arange(nu)).reshape(-1)
    t = np.concatenate([np.stack([i, i + nu + 1, i + 1], 1), np.stack([i + 1, i + nu + 1, i + nu + 2], 1)])
    return pack(E + n * EYE_R, n, t, V(1, 1, 1), 1.0, ['eye' + side], np.ones((len(n), 1)))


def antenna(side):
    x = 1 if side == 'L' else -1
    A = ANT * V(x, 1, 1) - V(0, 0.03, 0)
    rings, seg = 84, 9
    u = np.linspace(0, 1, rings)
    k = 26                                                          # членики
    r = (0.042 * (1 - u) ** 0.8 + 0.006) * (1 + 0.13 * (np.abs(np.sin(u * k * np.pi)) ** 0.5 - 0.6) * (u < .93))
    r[-1] = 0.0005
    ph = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    n = np.stack([np.cos(ph), np.zeros(seg), np.sin(ph)], -1)
    v = (A + V(0, 1, 0) * (u * ANT_L)[:, None, None] + n[None] * r[:, None, None]).reshape(-1, 3)
    nn = np.broadcast_to(n[None], (rings, seg, 3)).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(rings - 1), np.arange(seg), indexing='ij')
    a, b = i * seg + j, i * seg + (j + 1) % seg
    t = np.concatenate([np.stack([a, a + seg, b], -1).reshape(-1, 3), np.stack([b, a + seg, b + seg], -1).reshape(-1, 3)])
    uu = np.repeat(u, seg)
    gr = np.abs(np.sin(uu * k * np.pi)) ** 0.5
    c = mix(mix(hexc('#c9540f'), hexc('#8a2f0a'), uu), hexc('#6e2408'), (1 - gr) * 0.7)
    y = uu * ANT_N - 0.5
    w = np.maximum(0, 1 - np.abs(y[:, None] - np.arange(ANT_N)))
    w[y > ANT_N - 1, -1] = 1
    w[y < 0, 0] = 1
    return pack(v, nn, t, c, 1.0, [f'ant{side}{i}' for i in range(ANT_N)], w + 1e-9)


# ---------------------------------------------------------------- крылья
def leaf(P, x, L, W, thick, bulge, nu=15, nv=30, skew=0.12):
    """Лист: u — поперёк, v — вниз. Возвращает две стороны."""
    v = np.linspace(0, 1, nv + 1)
    u = np.linspace(-1, 1, nu)
    vv, uu = np.meshgrid(v, u, indexing='ij')
    prof = np.sin(np.pi * np.clip(vv, 0, 1) ** 0.72) ** 0.62 * (0.72 + 0.28 * vv)
    prof = prof + 0.16 * (1 - vv) ** 3
    prof[-1] = 0.0
    X = x * (uu * W * prof + skew * vv)
    Y = -vv * L
    Z = -bulge * (1 - uu ** 2) * np.sin(np.pi * np.clip(vv * 0.9 + 0.08, 0, 1)) + 0.05 * vv ** 2
    mid = np.stack([X, Y, Z], -1)
    du = np.gradient(mid, axis=1)
    dv = np.gradient(mid, axis=0)
    n = np.cross(du, dv)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
    if n[nv // 2, nu // 2, 2] > 0:
        n = -n                                                      # наружу = назад (-Z)
    th = thick * (1 - np.abs(uu) ** 3) * (1 - vv ** 6) + 0.002
    ribs = 0.006 * np.cos(uu * 13) * (thick > 0.005)
    out = mid + n * (th + ribs)[..., None] * 0.5
    inn = mid - n * th[..., None] * 0.5
    i, j = np.meshgrid(np.arange(nv), np.arange(nu - 1), indexing='ij')
    a = i * nu + j
    q = np.concatenate([np.stack([a, a + nu, a + 1], -1).reshape(-1, 3), np.stack([a + 1, a + nu, a + nu + 1], -1).reshape(-1, 3)])
    fl = np.einsum('ij,ij->i', np.cross(out.reshape(-1, 3)[q[:, 1]] - out.reshape(-1, 3)[q[:, 0]], out.reshape(-1, 3)[q[:, 2]] - out.reshape(-1, 3)[q[:, 0]]), n.reshape(-1, 3)[q[:, 0]])
    q = q if fl.sum() > 0 else q[:, ::-1]
    return out.reshape(-1, 3) + P, inn.reshape(-1, 3) + P, n.reshape(-1, 3), q, uu.reshape(-1), vv.reshape(-1)


def wing(side):
    x = 1 if side == 'L' else -1
    P = WING * V(x, 1, 1)
    o, i, n, q, u, v = leaf(P, x, WING_L, 0.25, 0.03, 0.085)
    N = len(o)
    base = mix(hexc('#c4511f'), hexc('#7d2410'), smoothstep(0.1, 1.0, v))
    vein = np.abs(np.cos(u * 6.5 + v * 0.8)) ** 10
    c = mix(base, hexc('#e8823a'), vein * 0.55)
    c = mix(c, hexc('#5a1608'), smoothstep(0.8, 1.0, np.abs(u)) * 0.6)
    ci = mix(hexc('#a8431c'), hexc('#5e1c0c'), v)
    P2 = np.concatenate([o, i])
    w = smoothstep(0.35, 0.65, np.concatenate([v, v]))
    return pack(P2, np.concatenate([n, -n]), np.concatenate([q, q[:, ::-1] + N]), np.concatenate([c, ci]),
                np.concatenate([np.ones(N), np.full(N, 0.75)]), ['wing' + side, 'wing2' + side], np.stack([1 - w, w], 1))


def hindwing(side):
    """Прозрачное нижнее крыло — раскрывается в прыжке."""
    x = 1 if side == 'L' else -1
    P = BP['hind' + side]
    o, i, n, q, u, v = leaf(P, x, 1.25, 0.42, 0.0, 0.05, nu=11, nv=18, skew=0.05)
    m = pack(o, n, q, hexc('#ffd9a0'), 1.0, ['hind' + side], np.ones((len(o), 1)))
    m['uv'] = np.stack([u, v], 1)
    return m


# ---------------------------------------------------------------- рот с морфами
def ray_head(x, y):
    """Z поверхности головы спереди в точке (x,y) головы."""
    z = np.full(len(x), 1.0)
    for _ in range(60):
        z -= head_raw(np.stack([x, y, z], 1) + HEAD) * 0.8
    return z


def mouth_curves(kind):
    """-> f(u) -> (x, верх, низ). u: -1 правый угол персонажа ... +1 левый."""
    def f(u):
        cu = np.sqrt(np.clip(1 - u ** 2, 0, 1))
        if kind == 'grin':         # азартный оскал, перекошен к одной щеке
            return 0.02 + u * 0.205, -0.205 + 0.045 * u ** 2 + 0.028 * u + 0.02 * cu, -0.205 + 0.045 * u ** 2 + 0.028 * u - 0.105 * cu ** 1.1
        if kind == 'open':         # крик
            return u * 0.165, -0.21 + 0.075 * cu, -0.21 - 0.165 * cu
        if kind == 'smile':        # довольная улыбка
            return 0.0 + u * 0.215, -0.22 + 0.085 * u ** 2 + 0.0 * cu, -0.22 + 0.085 * u ** 2 - 0.05 * cu
        if kind == 'grit':         # стиснул зубы, широко и криво
            return u * 0.225, -0.245 - 0.035 * u ** 2 + 0.062 * cu ** .6, -0.245 - 0.035 * u ** 2 - 0.05 * cu ** .6
        if kind == 'oh':           # удивлённое «о»
            return u * 0.075, -0.25 + 0.06 * cu, -0.25 - 0.075 * cu
    return f


MOUTHS = ['grin', 'open', 'smile', 'grit', 'oh']


def mouth():
    """Плёнка рта (внутренность рисует шейдер) и губы-валик; у обоих морфы."""
    nu, nv = 33, 9
    u = np.linspace(-1, 1, nu)
    u = np.sign(u) * np.abs(u) ** 0.8
    vv, uu = np.meshgrid(np.linspace(0, 1, nv), u, indexing='ij')
    uu, vv = uu.reshape(-1), vv.reshape(-1)
    film, lips = [], []
    ns = 64
    for k in MOUTHS:
        x, hi, lo = mouth_curves(k)(uu)
        y = lo + (hi - lo) * vv
        z = ray_head(x, y)
        P = np.stack([x, y, z], 1)
        N = gradient(head_raw, P + HEAD)
        film.append((P + HEAD + N * 0.004, N))
        # губы: замкнутый контур
        a = np.linspace(0, 2 * np.pi, ns, endpoint=False)
        cu = np.cos(a)
        x, hi, lo = mouth_curves(k)(cu)
        y = np.where(np.sin(a) >= 0, hi, lo)
        z = ray_head(x, y)
        C = np.stack([x, y, z], 1)
        T = np.roll(C, -1, 0) - np.roll(C, 1, 0)
        T /= length(T)[:, None] + 1e-9
        N = gradient(head_raw, C + HEAD)
        B = np.cross(T, N)
        B /= length(B)[:, None] + 1e-9
        rr = 0.017 + 0.008 * np.maximum(-np.sin(a), 0)
        if k in ('smile',):
            rr = rr * 0.8
        ang = np.linspace(0, 2 * np.pi, 7, endpoint=False)
        dn = N[:, None] * np.cos(ang)[None, :, None] + B[:, None] * np.sin(ang)[None, :, None]
        lips.append(((C[:, None] + HEAD + dn * rr[:, None, None] - N[:, None] * 0.003).reshape(-1, 3), dn.reshape(-1, 3)))

    def pk(shapes, t, c, uv):
        v0, n0 = shapes[0]
        m = pack(v0, n0, t, c, 1.0, ['head'], np.ones((len(v0), 1)))
        m['uv'] = uv
        m['morphs'] = [(v - v0, n - n0) for v, n in shapes[1:]]
        return m
    i, j = np.meshgrid(np.arange(nv - 1), np.arange(nu - 1), indexing='ij')
    a = i * nu + j
    t = np.concatenate([np.stack([a, a + 1, a + nu], -1).reshape(-1, 3), np.stack([a + 1, a + nu + 1, a + nu], -1).reshape(-1, 3)])
    fm = pk(film, t, V(1, 1, 1), np.stack([uu, vv], 1))
    s = 7
    i, j = np.meshgrid(np.arange(ns), np.arange(s), indexing='ij')
    a, b, c_, d = i * s + j, i * s + (j + 1) % s, ((i + 1) % ns) * s + j, ((i + 1) % ns) * s + (j + 1) % s
    t = np.concatenate([np.stack([a, c_, b], -1).reshape(-1, 3), np.stack([b, c_, d], -1).reshape(-1, 3)])
    v0, n0 = lips[0]
    fn = np.cross(v0[t[:, 1]] - v0[t[:, 0]], v0[t[:, 2]] - v0[t[:, 0]])
    if (fn * n0[t[:, 0]]).sum() < 0:
        t = t[:, ::-1]
    lp = pk(lips, t, mix(SKIN_D, SPOT, 0.35), np.zeros((len(v0), 2)))
    return fm, lp
