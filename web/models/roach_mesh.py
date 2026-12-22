"""Модель таракана по референсу docs/roach_reference.png.
Поза привязки: стоит прямо, лапы вниз, смотрит в +Z, ступни на y=0. Рост без усов ≈ 2.46."""
import numpy as np
from sdf import *

C = V(0, 1.57, 0.0)                       # центр тела-яйца
EYE = V(0.158, 2.135, 0.315)
EYE_R = 0.078
HIP = V(0.2, 0.92, 0.0)
THIGH, SHIN, ANKLE = 0.41, 0.39, 0.12
SHO = V(0.43, 1.74, 0.03)
UPPER, FORE = 0.41, 0.40
ANT = V(0.06, 2.42, 0.02)
ANT_L, ANT_N = 1.45, 7
MOUTH = V(0, 1.885, 0.36)
GROOVES = (1.50, 1.265, 1.03)             # канавки панциря сверху вниз
SWEAT = [(0.225, 2.275, 1.15), (0.305, 2.135, 1.45), (-0.262, 2.225, 1.0)]

BONES = [('root', None, (0, 0, 0)), ('hips', 'root', (0, 0.98, 0)), ('spine', 'hips', (0, 1.30, 0)), ('chest', 'spine', (0, 1.66, 0)), ('head', 'chest', (0, 1.98, 0)),
         ('belly', 'hips', (0, 1.25, 0.3)), ('shellTip', 'hips', (0, 1.0, -0.3))]
for s, x in (('L', 1), ('R', -1)):        # L — левая сторона персонажа (+X)
    m = V(x, 1, 1)
    e = EYE * m
    BONES += [('cheek' + s, 'head', (x * 0.235, 1.90, 0.24)), ('eye' + s, 'head', e), ('lidUp' + s, 'head', e), ('lidLo' + s, 'head', e), ('brow' + s, 'head', e + V(0, 0.115, 0.045))]
    a = ANT * m
    for i in range(ANT_N):
        BONES.append((f'ant{s}{i}', 'head' if i == 0 else f'ant{s}{i-1}', a + V(0, ANT_L * i / ANT_N, 0)))
    sh = SHO * m
    BONES += [('arm' + s, 'chest', sh), ('fore' + s, 'arm' + s, sh - V(0, UPPER, 0)), ('hand' + s, 'fore' + s, sh - V(0, UPPER + FORE, 0))]
    h = HIP * m
    BONES += [('thigh' + s, 'hips', h), ('shin' + s, 'thigh' + s, h - V(0, THIGH, 0)), ('foot' + s, 'shin' + s, h - V(0, THIGH + SHIN, 0)), ('toe' + s, 'foot' + s, h - V(0, THIGH + SHIN + 0.05, -0.1))]
    BONES += [('wing' + s, 'chest', (x * 0.05, 2.36, -0.2)), ('hind' + s, 'chest', (x * 0.12, 2.16, -0.26))]
for i, (x, y, k) in enumerate(SWEAT):
    BONES.append((f'sweat{i}', 'head', (x, y, 0.3)))
BI = {b[0]: i for i, b in enumerate(BONES)}
BP = {b[0]: np.array(b[2], float) for b in BONES}

SKIN, SKIN_L, SKIN_D = hexc('#d79e7c'), hexc('#e8b898'), hexc('#b27350')
BLUSH, FRECK, FOLD = hexc('#e07c62'), hexc('#a8623c'), hexc('#a35a3a')
SHELL, SHELL_L, SHELL_D = hexc('#a63418'), hexc('#cf5a2c'), hexc('#5c160a')


def pack(v, n, t, c, a, bones, weights):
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
    return dict(v=v, n=n, t=t, c=np.concatenate([np.broadcast_to(c, (len(v), 3)), np.asarray(a).reshape(-1, 1) * np.ones((len(v), 1))], 1), joints=j, weights=ww)


def join(ms):
    r = {}
    off = np.cumsum([0] + [len(m['v']) for m in ms])
    for k in ms[0]:
        r[k] = np.concatenate([m['t'] + o for m, o in zip(ms, off)]) if k == 't' else np.concatenate([m[k] for m in ms])
    return r


def egg(p):
    """Сужаем яйцо к макушке."""
    q = p - C
    s = 1 - 0.13 * np.clip(q[:, 1] / 0.85, -0.6, 1.2)
    return np.stack([q[:, 0] / s, q[:, 1], q[:, 2] / s], 1)


def body_w(v, extra=()):
    """Мягкие веса вдоль тела: оно гнётся, как резиновое. extra: [(кость, вес)]"""
    cen = np.array([0.92, 1.30, 1.66, 2.08])
    w = np.exp(-((v[:, 1:2] - cen) / 0.21) ** 2) + 1e-6
    w /= w.sum(1, keepdims=True)
    b = ['hips', 'spine', 'chest', 'head']
    if extra:
        e = np.stack([x[1] for x in extra], 1)
        rest = np.clip(1 - e.sum(1, keepdims=True), 0, 1)
        w = np.concatenate([w * rest, e], 1)
        b += [x[0] for x in extra]
    return b, w


# ---------------------------------------------------------------- тело (светлая часть)
def body_raw(p):
    q = egg(p)
    d = ellipsoid(q, (0, 0, 0.03), (0.488, 0.815, 0.385))
    d = smin(d, ellipsoid(q, (0, -0.32, 0.10), (0.38, 0.40, 0.345)), 0.2)            # пузико
    d = smin(d, ellipsoid(q, (0, 0.50, 0.075), (0.375, 0.29, 0.285)), 0.12)             # лоб
    return d


def cheeks(p):
    return np.minimum(ellipsoid(p, (0.232, 1.90, 0.275), (0.178, 0.168, 0.172)), ellipsoid(p, (-0.232, 1.90, 0.275), (0.178, 0.168, 0.172)))


def face_raw(p):
    """Поверхность без мелких складок — по ней кладём рот и брови."""
    d = smin(body_raw(p), cheeks(p), 0.028)
    return smin(d, ellipsoid(p, (0, 1.885, 0.31), (0.10, 0.085, 0.06)), 0.07)      # губная подушечка


def body_sdf(p):
    d = face_raw(p)
    for x in (-1, 1):
        e = EYE * V(x, 1, 1)
        d = smax(d, -sphere(p, e, EYE_R + 0.004), 0.02)
        d = smin(d, sphere(p, V(x * 0.405, 1.745, 0.03), 0.098), 0.07)               # плечо
        d = smin(d, sphere(p, V(x * 0.195, 0.93, 0.02), 0.125), 0.07)                # бедро
    d = d + 0.028 * np.exp(-(length((p - V(0, 1.12, 0.455)) * V(1, 1.35, .5)) / 0.034) ** 2)       # пупок
    return d


def body():
    v, n, t = mesh(body_sdf, (-0.64, 0.66, -0.46), (0.64, 2.5, 0.62), 0.0165, 0.34)
    x, y, z = v.T
    c = mix(SKIN, SKIN_L, smoothstep(0.1, 0.45, z) * smoothstep(0.75, 1.1, y) * 0.75)
    c = mix(c, SKIN_D, smoothstep(1.05, 0.75, y) * 0.55)
    c = mix(c, SKIN_D, smoothstep(0.32, 0.5, np.abs(x)) * 0.45)
    c = mix(c, SKIN_D, (noise(v, 5, 1) * .5 + noise(v, 17, 2) * .5) * 0.22)
    for s in (-1, 1):
        r = length(v - V(s * 0.25, 1.89, 0.42))
        c = mix(c, BLUSH, (1 - smoothstep(0.03, 0.17, r)) * 0.55)                    # румянец
        c = mix(c, SKIN_D, (1 - smoothstep(EYE_R, EYE_R + 0.05, length(v - EYE * V(s, 1, 1)))) * 0.3)
    a = ao(body_sdf, v, n, 0.14, power=1.25)
    c = mix(c, FOLD, smoothstep(0.8, 0.45, a) * 0.45)
    ex = [('cheek' + k, smoothstep(0.235, 0.09, length(v - V(s * 0.24, 1.90, 0.31))) * 0.9) for k, s in (('L', 1), ('R', -1))]
    ex.append(('belly', smoothstep(0.5, 0.1, length(v - V(0, 1.2, 0.42))) * 0.7))
    b, w = body_w(v, ex)
    return pack(v, n, t, c, a, b, w)


# ---------------------------------------------------------------- панцирь
def cut_z(p):
    return 0.045 - 0.05 * (p[:, 1] - 1.57)


def groove_y(p, y0):
    return y0 - 0.045 * np.clip(1 - (p[:, 0] / 0.55) ** 2, 0, 1) * smoothstep(0.1, -0.3, p[:, 2])


def shell_sdf(p, detail=True):
    q = egg(p)
    o = ellipsoid(q, (0, 0.0, -0.02), (0.552, 0.885, 0.545))
    i = ellipsoid(q, (0, 0.0, -0.0), (0.492, 0.83, 0.47))
    z = p[:, 2] - cut_z(p)
    d = smax(smax(o, -i, 0.01), z, 0.012)
    d = smin(d, np.sqrt((o + 0.022) ** 2 + z ** 2) - 0.047, 0.022)                   # толстый обод
    if detail:
        out = smoothstep(-0.06, -0.01, o)
        for y0 in GROOVES:
            dy = p[:, 1] - groove_y(p, y0)
            d = d + (0.022 * np.exp(-(dy / 0.013) ** 2) - 0.008 * smoothstep(0.10, 0.0, dy) * smoothstep(0.0, 0.02, dy)) * out      # пластины внахлёст
        up = smoothstep(1.5, 1.56, p[:, 1]) * out * (p[:, 2] < 0.0)
        d = d + 0.012 * np.exp(-(p[:, 0] / 0.011) ** 2) * up                          # шов надкрылий
    return d


def shell_part(part):
    x = {'L': 1, 'R': -1}.get(part, 0)

    def f(p):
        d = shell_sdf(p)
        gy = groove_y(p, GROOVES[0])
        zz = p[:, 2] - cut_z(p)
        lid_ = np.maximum(gy - p[:, 1], zz + 0.055)                                    # область надкрылий (без обода)
        return smax(d, -lid_, 0.004) if x == 0 else smax(smax(d, lid_, 0.004), 0.002 - x * p[:, 0], 0.004)
    lo, hi = (-0.64, 0.6, -0.64), (0.64, 2.54, 0.14)
    if x:
        lo = (-0.02 if x > 0 else -0.64, 1.38, -0.64)
        hi = (0.64 if x > 0 else 0.02, 2.54, 0.02)
    v, n, t = mesh(f, lo, hi, 0.0135, 0.3)
    a = ao(shell_sdf, v, n, 0.07, power=1.2)
    y = v[:, 1]
    c = mix(SHELL, SHELL_L, noise(v, 4, 3) * 0.28 + 0.22 * smoothstep(0.2, 0.9, n[:, 1]))
    c = mix(c, SHELL_D, smoothstep(0.55, 0.9, noise(v, 9, 7)) * 0.3)
    c = mix(c, SHELL_D, smoothstep(1.15, 0.72, y) * 0.4)
    for y0 in GROOVES:
        dy = y - groove_y(v, y0)
        c = mix(c, SHELL_D, np.exp(-(dy / 0.015) ** 2) * 0.9)
        c = mix(c, SHELL_L, np.exp(-((dy - 0.03) / 0.014) ** 2) * 0.35)                # потёртая кромка
    q = egg(v)
    inside = ellipsoid(q, (0, 0, 0), (0.505, 0.845, 0.485)) < 0.004
    c = np.where(inside[:, None], mix(SHELL_D, hexc('#8c3a20'), noise(v, 12, 2)), c)
    if x:
        return pack(v, n, t, c, a, ['wing' + part], np.ones((len(v), 1)))
    b, w = body_w(v, [('shellTip', smoothstep(1.1, 0.72, y) * smoothstep(0.0, -0.3, v[:, 2]) * 0.6)])
    return pack(v, n, t, c, a, b, w)


# ---------------------------------------------------------------- резиновые лапы
def limb_weights(y, joints, blend):
    w, prev = [], np.ones(len(y))
    for j in joints:
        s = smoothstep(j + blend, j - blend, y)
        w.append(prev * (1 - s))
        prev = prev * s
    w.append(prev)
    return np.stack(w, 1)


def limb_color(v, n, ends):
    c = mix(SKIN, SKIN_L, smoothstep(0.0, 0.9, n[:, 2]) * 0.4)
    c = mix(c, SKIN_D, noise(v, 14, 4) * 0.25)
    return mix(c, BLUSH, ends * 0.38)


def arm(side):
    x = 1 if side == 'L' else -1
    S = SHO * V(x, 1, 1)
    ye, yh = S[1] - UPPER, S[1] - UPPER - FORE

    def f(p):
        q = p - V(S[0], 0, S[2])
        d = capsule(q, (0, S[1] + 0.02, 0), (0, ye, 0), 0.082, 0.062)
        d = smin(d, capsule(q, (0, ye, 0), (0, yh, 0), 0.062, 0.05), 0.02)
        d = smin(d, ellipsoid(q, (0, yh - 0.055, 0), (0.094, 0.098, 0.09)), 0.035)    # ладошка-шарик
        d = smin(d, ellipsoid(q, (-x * 0.075, yh - 0.03, 0.045), (0.034, 0.048, 0.034)), 0.03)   # намёк на большой палец
        for z in (-0.034, 0.0, 0.034):                                                # складочки пальцев
            d = d + 0.0085 * np.exp(-((q[:, 2] - z) / 0.0075) ** 2) * smoothstep(yh - 0.075, yh - 0.14, q[:, 1])
        return d
    v, n, t = mesh(f, S + V(-0.15, -UPPER - FORE - 0.2, -0.13), S + V(0.15, 0.14, 0.13), 0.0125, 0.34)
    y = v[:, 1]
    a = ao(f, v, n, 0.06, power=1.2)
    c = mix(limb_color(v, n, smoothstep(yh + 0.02, yh - 0.12, y)), FOLD, smoothstep(0.85, 0.5, a) * 0.45)
    return pack(v, n, t, c, a, ['arm' + side, 'fore' + side, 'hand' + side], limb_weights(y, [ye, yh + 0.02], 0.15))


def leg(side):
    x = 1 if side == 'L' else -1
    H = HIP * V(x, 1, 1)
    yk, ya = H[1] - THIGH, H[1] - THIGH - SHIN

    def f(p):
        q = p - V(H[0], 0, H[2])
        d = capsule(q, (0, H[1] + 0.02, 0), (0, yk, 0), 0.108, 0.078)
        d = smin(d, capsule(q, (0, yk, 0), (0, ya, 0), 0.078, 0.062), 0.03)
        d = smin(d, ellipsoid(q, (0, 0.086, 0.055), (0.108, 0.088, 0.175)), 0.05)     # ступня
        d = smin(d, ellipsoid(q, (0, 0.082, -0.06), (0.078, 0.075, 0.075)), 0.04)
        for i in (-1, 0, 1):                                                          # пальчики
            d = smin(d, ellipsoid(q, (i * 0.058, 0.064, 0.2 - abs(i) * 0.018), (0.034, 0.046, 0.05)), 0.018)
        return smax(d, -(q[:, 1] - 0.002), 0.025)
    v, n, t = mesh(f, H + V(-0.16, -H[1] - 0.02, -0.17), H + V(0.16, 0.16, 0.29), 0.0135, 0.34)
    y = v[:, 1]
    a = ao(f, v, n, 0.07, power=1.2)
    c = mix(limb_color(v, n, smoothstep(0.12, 0.03, y) + smoothstep(.2, .26, v[:, 2]) * .5), FOLD, smoothstep(0.85, 0.5, a) * 0.45)
    w = limb_weights(y, [yk, ya + 0.03], 0.15)
    toe = smoothstep(0.08, 0.13, v[:, 2] - H[2]) * smoothstep(ya + 0.06, ya, y)
    w = np.concatenate([w[:, :2], w[:, 2:] * (1 - toe[:, None]), w[:, 2:] * toe[:, None]], 1)
    return pack(v, n, t, c, a, ['thigh' + side, 'shin' + side, 'foot' + side, 'toe' + side], w)


# ---------------------------------------------------------------- лицо
def lid(side, up):
    x = 1 if side == 'L' else -1
    E = EYE * V(x, 1, 1)
    s = 1 if up else -1
    Rr = EYE_R + (0.0095 if up else 0.0075)

    def f(p):
        q = p - E
        d = np.abs(length(q) - Rr) - 0.0065
        d = smax(d, -s * q[:, 1], 0.005)
        return smin(d, torus(q, (0, 0, 0), (0, 1, 0), Rr, 0.0095), 0.008)
    v, n, t = mesh(f, E - 0.108, E + 0.108, 0.0078, 0.45)
    c = mix(SKIN, SKIN_D, 0.35 + 0.4 * smoothstep(0.02, 0.0, np.abs(v[:, 1] - E[1])))
    return pack(v, n, t, c, 0.95, ['lidUp' + side if up else 'lidLo' + side], np.ones((len(v), 1)))


def brow(side):
    """Бровка — мясистая складочка с редкими волосками."""
    x = 1 if side == 'L' else -1
    B = BP['brow' + side]

    def f(p):
        q = (p - B) * V(x, 1, 1)
        d = capsule(q, (-0.068, -0.006, 0.006), (0.0, 0.012, 0.012), 0.015, 0.0205)
        return smin(d, capsule(q, (0.0, 0.012, 0.012), (0.08, -0.008, -0.03), 0.0205, 0.009), 0.015)
    v, n, t = mesh(f, B - V(0.12, 0.06, 0.08), B + V(0.12, 0.09, 0.08), 0.0062, 0.5)
    c = mix(SKIN_D, hexc('#7d4024'), 0.55)
    return pack(v, n, t, c, 1.0, ['brow' + side], np.ones((len(v), 1)))


def eyeball(side):
    x = 1 if side == 'L' else -1
    E = EYE * V(x, 1, 1)
    nu, nv = 24, 16
    th, ph = np.meshgrid(np.linspace(0, np.pi, nv + 1), np.linspace(0, 2 * np.pi, nu + 1), indexing='ij')
    n = np.stack([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)], -1).reshape(-1, 3)
    i = (np.arange(nv)[:, None] * (nu + 1) + np.arange(nu)).reshape(-1)
    t = np.concatenate([np.stack([i, i + nu + 1, i + 1], 1), np.stack([i + 1, i + nu + 1, i + nu + 2], 1)])
    return pack(E + n * EYE_R, n, t, V(1, 1, 1), 1.0, ['eye' + side], np.ones((len(n), 1)))


def antenna(side):
    x = 1 if side == 'L' else -1
    A = ANT * V(x, 1, 1) - V(0, 0.05, 0)
    rings, seg = 92, 9
    u = np.linspace(0, 1, rings)
    k = 30
    r = (0.041 * (1 - u) ** 0.7 + 0.0055) * (1 + 0.10 * (np.abs(np.sin(u * k * np.pi)) ** 0.5 - 0.6) * (u < .93))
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
    c = mix(mix(hexc('#9c2f16'), hexc('#5a1508'), uu), hexc('#4a1006'), (1 - gr) * 0.6)
    y = uu * ANT_N - 0.5
    w = np.maximum(0, 1 - np.abs(y[:, None] - np.arange(ANT_N)))
    w[y > ANT_N - 1, -1] = 1
    w[y < 0, 0] = 1
    return pack(v, nn, t, c, 1.0, [f'ant{side}{i}' for i in range(ANT_N)], w + 1e-9)


def sweat():
    """Капли пота — отдельный материал «вода»."""
    ms = []
    for i, (x, y, k) in enumerate(SWEAT):
        z = ray_face(np.array([x]), np.array([y]))[0]
        P = V(x, y, z)
        N = gradient(face_raw, P[None])[0]
        U = V(0, 1, 0) - N * N[1]
        U /= np.linalg.norm(U)

        def f(p):
            q = p - P - N * 0.006
            return smin(ellipsoid(np.stack([q @ np.cross(U, N), q @ U, q @ N], 1), (0, -0.018 * k, 0), (0.026 * k, 0.03 * k, 0.018 * k)),
                        capsule(q, -U * 0.01 * k, U * 0.05 * k, 0.016 * k, 0.002), 0.012)
        v, n, t = mesh(f, P - 0.09 * k, P + 0.09 * k, 0.0055, 0.5)
        ms.append(pack(v, n, t, V(1, 1, 1), 1.0, [f'sweat{i}'], np.ones((len(v), 1))))
    return join(ms)


def hindwing(side):
    """Прозрачное крыло под надкрыльем — раскрывается в прыжке."""
    x = 1 if side == 'L' else -1
    P = BP['hind' + side]
    nu, nv = 11, 18
    vv, uu = np.meshgrid(np.linspace(0, 1, nv + 1), np.linspace(-1, 1, nu), indexing='ij')
    pr = np.sin(np.pi * vv ** 0.72) ** 0.62 * (0.72 + 0.28 * vv) + 0.12 * (1 - vv) ** 3
    pr[-1] = 0
    v = np.stack([x * (uu * 0.36 * pr + 0.05 * vv), -vv * 1.15, -0.05 * (1 - uu ** 2) * np.sin(np.pi * vv)], -1)
    n = np.cross(np.gradient(v, axis=1), np.gradient(v, axis=0))
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
    n *= -np.sign(n[nv // 2, nu // 2, 2])
    i, j = np.meshgrid(np.arange(nv), np.arange(nu - 1), indexing='ij')
    a = i * nu + j
    q = np.concatenate([np.stack([a, a + nu, a + 1], -1).reshape(-1, 3), np.stack([a + 1, a + nu, a + nu + 1], -1).reshape(-1, 3)])
    m = pack(v.reshape(-1, 3) + P, n.reshape(-1, 3), q, hexc('#ffd9a0'), 1.0, ['hind' + side], np.ones((v.size // 3, 1)))
    m['uv'] = np.stack([uu.reshape(-1), vv.reshape(-1)], 1)
    return m


# ---------------------------------------------------------------- рот с морфами
def ray_face(x, y):
    z = np.full(len(x), 0.8)
    for _ in range(80):
        z -= face_raw(np.stack([x, y, z], 1)) * 0.75
    return z


def mouth_curves(kind):
    """u ∈ [-1,1] -> x, верх, низ (относительно MOUTH)."""
    def f(u):
        cu = np.sqrt(np.clip(1 - u ** 2, 0, 1))
        if kind == 'gasp':         # испуганный грустный рот — как на референсе
            return u * (0.066 - 0.008 * cu), 0.062 * cu ** .9 - 0.030, -0.040 - 0.010 * cu + 0.014 * np.cos(u * 3.1) * cu
        if kind == 'open':         # крик во всё горло
            return u * 0.092, 0.075 * cu - 0.012, -0.118 * cu - 0.012
        if kind == 'smile':        # счастливая улыбка
            return u * 0.112, 0.030 * u ** 2 - 0.012, 0.030 * u ** 2 - 0.012 - 0.062 * cu
        if kind == 'grit':         # стиснул зубы, губа дрожит
            return u * 0.108, 0.030 * cu ** .6 - 0.022 * u ** 2 - 0.006, -0.030 * cu ** .6 - 0.022 * u ** 2 - 0.006
        if kind == 'oh':           # «о»
            return u * 0.045, 0.045 * cu - 0.01, -0.05 * cu - 0.01
    return f


MOUTHS = ['gasp', 'open', 'smile', 'grit', 'oh']


def mouth():
    nu, nv = 33, 9
    u = np.linspace(-1, 1, nu)
    u = np.sign(u) * np.abs(u) ** 0.8
    vv, uu = np.meshgrid(np.linspace(0, 1, nv), u, indexing='ij')
    uu, vv = uu.reshape(-1), vv.reshape(-1)
    film, lips = [], []
    ns = 56
    for k in MOUTHS:
        x, hi, lo = mouth_curves(k)(uu)
        y = MOUTH[1] + lo + (hi - lo) * vv
        P = np.stack([x, y, ray_face(x, y)], 1)
        N = gradient(face_raw, P)
        film.append((P + N * 0.0035, N))
        a = np.linspace(0, 2 * np.pi, ns, endpoint=False)
        cu = np.cos(a)
        x, hi, lo = mouth_curves(k)(cu)
        y = MOUTH[1] + np.where(np.sin(a) >= 0, hi, lo)
        Cc = np.stack([x, y, ray_face(x, y)], 1)
        T = np.roll(Cc, -1, 0) - np.roll(Cc, 1, 0)
        T /= length(T)[:, None] + 1e-9
        N = gradient(face_raw, Cc)
        B = np.cross(T, N)
        B /= length(B)[:, None] + 1e-9
        rr = 0.0105 + 0.004 * np.maximum(-np.sin(a), 0)
        ang = np.linspace(0, 2 * np.pi, 7, endpoint=False)
        dn = N[:, None] * np.cos(ang)[None, :, None] + B[:, None] * np.sin(ang)[None, :, None]
        lips.append(((Cc[:, None] + dn * rr[:, None, None] - N[:, None] * 0.002).reshape(-1, 3), dn.reshape(-1, 3)))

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
    if (np.cross(v0[t[:, 1]] - v0[t[:, 0]], v0[t[:, 2]] - v0[t[:, 0]]) * n0[t[:, 0]]).sum() < 0:
        t = t[:, ::-1]
    return fm, pk(lips, t, mix(BLUSH, FOLD, 0.45), np.zeros((len(v0), 2)))
