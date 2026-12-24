"""Собака: щенок в прыжке. Одна кожа на скелете: голова с настоящей пастью, уши, веки, нос, язык, тело.

Начало координат — центр мяча (радиус 4.5), который лежит в пасти; собака смотрит в +Z.
Лепим в позе «сомкнула зубы на мяче». Шарнир челюстей — (0, 0, -17).
Атрибут _FUR: xyz — куда зачёсана шерсть, w — длина. Там, где шерсти нет (w = 0), x — вид кожи: 0 рот, 0.5 нос, 1 язык.
"""
import os, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification
from sdf import *
from glb import GLB, FLOAT

RB = 4.5
HINGE = V(0, 0, -17)
EYE, ER = V(5.5, 18.5, -11.7), 3.15
EARP, EARU = V(9.6, 22.0, -20.5), V(.84, -.50, .16) / np.linalg.norm(V(.84, -.50, .16))
FURMAX = 2.6                                              # длина шерсти, записанная как 1.0

WHITE, CREAM = hexc('#fff7ea'), hexc('#f3dcbc')
GING, GING2, DARK = hexc('#d57a24'), hexc('#a8500f'), hexc('#5e2a10')
LIP, PINK, RED, DEEP = hexc('#2c1a1d'), hexc('#ee8c90'), hexc('#c04453'), hexc('#3a0a12')

BONES = [('dog', None, (0, 0, 0)),
         ('up', 'dog', tuple(HINGE)), ('low', 'dog', tuple(HINGE)),
         ('tng0', 'low', (0, -4.6, -11)), ('tng1', 'tng0', (0, -5.2, -4)), ('tng2', 'tng1', (0, -5.2, 1.5)), ('tng3', 'tng2', (0, -5.4, 5.5)),
         ('chest', 'dog', (0, -7, -35)), ('hips', 'chest', (0, -15, -60)), ('tail0', 'hips', (0, -8, -80)), ('tail1', 'tail0', (0, 4, -88)), ('tag', 'dog', (0, -13.0, -25.2)), ('lip', 'up', (0, 8, 2))]
for s, m in (('L', 1), ('R', -1)):
    BONES += [('eye' + s, 'up', (m * EYE[0], EYE[1], EYE[2])), ('lidU' + s, 'up', (m * EYE[0], EYE[1], EYE[2])), ('lidD' + s, 'up', (m * EYE[0], EYE[1], EYE[2])),
              ('brow' + s, 'up', (m * 5.4, 23.0, -11)), ('flew' + s, 'up', (m * 5.4, 9.0, -4)),
              ('ear0' + s, 'up', (m * EARP[0], EARP[1], EARP[2])), ('ear1' + s, 'ear0' + s, tuple((EARP + EARU * 8) * V(m, 1, 1))),
              ('arm' + s, 'chest', (m * 8, -20, -43)), ('fore' + s, 'arm' + s, (m * 9.6, -27.5, -34)), ('paw' + s, 'fore' + s, (m * 9.2, -25, -22.5)),
              ('leg' + s, 'hips', (m * 7.6, -16, -74)), ('shin' + s, 'leg' + s, (m * 9.2, -27, -82)), ('foot' + s, 'shin' + s, (m * 8.8, -27, -95))]
BI = {b[0]: i for i, b in enumerate(BONES)}


# ------------------------------------------------------------------ полигонизация: сначала грубо, потом точно у поверхности
def mesh2(f, lo, hi, res, tris):
    lo, hi = V(*lo), V(*hi)
    B = 4
    nb = np.ceil((hi - lo) / (res * B)).astype(int)
    n = nb * B + 1
    ctr = np.stack(np.meshgrid(*[lo[i] + (np.arange(nb[i]) + .5) * B * res for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    dc = np.concatenate([f(c) for c in np.array_split(ctr, max(1, len(ctr) // 200000))])
    act = (np.abs(dc) < 3.47 * res * 1.7).reshape(nb)
    d = np.repeat(np.repeat(np.repeat(dc.reshape(nb), B, 0), B, 1), B, 2)
    d = np.pad(d, ((0, 1),) * 3, mode='edge')
    m = np.zeros(n, bool)
    ii = np.argwhere(act)
    for a in range(B + 1):
        for b in range(B + 1):
            for c in range(B + 1):
                m[ii[:, 0] * B + a, ii[:, 1] * B + b, ii[:, 2] * B + c] = True
    k = np.argwhere(m)
    pts = lo + k * res
    d[m] = np.concatenate([f(c) for c in np.array_split(pts, max(1, len(pts) // 200000))])
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(res,) * 3)
    v, t = v + lo, t[:, ::-1]
    if tris < len(t):
        v, t = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), 1.0 - tris / len(t))
        v = v.astype(np.float64)
    for _ in range(2):
        v = v - gradient(f, v) * np.clip(f(v), -res, res)[:, None]
    nrm = gradient(f, v)
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (fn * nrm[t[:, 0]]).sum() < 0:
        t = t[:, ::-1]
    return v, nrm, t


def sym(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    return q


def unit(a):
    return a / (length(a)[:, None] + 1e-9)


def tang(c, n):
    """Направление шерсти, прижатое к поверхности."""
    return unit(c - n * (c * n).sum(1)[:, None])


def part(v, n, t, col, a, fur, comb, w):
    """w: {кость: вес}. Четыре сильнейших веса на вершину."""
    W = np.zeros((len(v), len(BONES)))
    for k, x in w.items():
        W[:, BI[k]] += x
    j = np.argsort(-W, 1)[:, :4]
    ww = np.take_along_axis(W, j, 1)
    ww = ww / ww.sum(1)[:, None]
    f = np.concatenate([np.clip(comb, -1, 1), np.clip(fur / FURMAX, 0, 1)[:, None]], 1)
    return dict(v=v, n=n, t=t, c=np.concatenate([np.clip(col, 0, 1) * np.ones((len(v), 3)), np.clip(a, 0, 1)[:, None]], 1), joints=j, weights=ww, fur=f)


def join(ms):
    o = np.cumsum([0] + [len(m['v']) for m in ms])
    return {k: np.concatenate([m[k] + (o[i] if k == 't' else 0) for i, m in enumerate(ms)]) for k in ms[0]}


def mirror(m, bones=True):
    r = {k: x.copy() for k, x in m.items()}
    for k in ('v', 'n'):
        r[k][:, 0] *= -1
    r['t'] = r['t'][:, ::-1]
    if 'fur' in r:
        bald = r['fur'][:, 3] == 0
        r['fur'][~bald, 0] *= -1
    if 'joints' in r:
        mp = np.array([BI[b[0][:-1] + 'R'] if b[0][-1] == 'L' else i for i, b in enumerate(BONES)])
        r['joints'] = mp[r['joints']]
    return r


# ------------------------------------------------------------------ зубной ряд
UP_FRONT = [((i - 3) * .86, np.sqrt(RB ** 2 - ((i - 3) * .86) ** 2) + 3.05, .35 - .1 * abs(i - 3)) for i in range(7)]
UP_SIDE = [(3.72, 6.45, -.75, 'can'), (4.62, 6.1, -2.75, 'mol'), (5.2, 5.55, -4.75, 'mol'), (5.55, 4.85, -6.95, 'mol')]
LOW_FRONT = [((i - 2.5) * .74, -4.45, 1.95 - .13 * ((i - 2.5) * .74) ** 2) for i in range(6)]
LOW_SIDE = [(2.95, -4.35, .75, 'can'), (4.0, -3.9, -.9, 'mol'), (4.75, -3.3, -3.1, 'mol'), (5.25, -2.6, -5.3, 'mol')]


def arch(q, pts, r, up):
    """Дёсны: валик с бугорком над каждым зубом."""
    d = np.full(len(q), 9.)
    for a, b in zip(pts[:-1], pts[1:]):
        d = np.minimum(d, capsule(q, V(*a[:3]) + V(0, up * .75, 0), V(*b[:3]) + V(0, up * .75, 0), r * .92))
    for a in pts:
        d = smin(d, ellipsoid(q, V(*a[:3]) + V(0, up * .55, .02), (r * .86, r * 1.12, r * 1.08)), .22)
    return d


# ------------------------------------------------------------------ голова
def solid(p):
    """Голова снаружи, без пасти."""
    q = sym(p)
    d = ellipsoid(q, (0, 15.8, -19.6), (11.8, 10.4, 10.8))                       # череп
    d = smin(d, ellipsoid(q, (0, 10.9, -5.2), (6.4, 4.2, 8.1)), 3.6)              # морда
    d = smin(d, ellipsoid(q, (2.9, 9.8, -.7), (3.6, 3.2, 3.9)), 1.1)             # подушечки усов
    d = smin(d, capsule(q, (0, 13.3, .6), (0, 16.0, -10), 1.75, 3.0), 1.8)        # спинка носа
    d = smin(d, ellipsoid(q, (5.7, 7.6, -4.4), (2.3, 3.7, 5.0)), 1.5)             # брыли
    d = smin(d, ellipsoid(q, (9.4, 7.4, -14.6), (5.2, 7.6, 6.8)), 3.4)            # щёки
    d = smin(d, ellipsoid(q, (5.5, 22.5, -12.6), (3.4, 1.5, 2.5)), 2.2)           # надбровья
    j = ellipsoid(q, (0, -7.4, -7.6), (6.0, 3.7, 9.8))                          # нижняя челюсть
    j = smin(j, ellipsoid(q, (0, -6.2, .7), (3.7, 2.3, 2.2)), 1.1)              # подбородок
    j = smin(j, ellipsoid(q, (6.0, -3.6, -14), (4.8, 5.8, 6.6)), 3)
    d = smin(d, j, 2.4)
    d = smin(d, capsule(p, (0, 6, -24), (0, -9, -37), 9.6, 10.4), 4)              # шея до ошейника
    d = smin(d, ellipsoid(q, (0, 1.5, -13.5), (10.2, 9.8, 8.5)), 1.5)              # плоть вокруг пасти, чтобы внутри не осталось пустот
    d = smax(d, -capsule(q, (0, 11.9, 3.2), (0, 7.6, 3.0), .26), .35)             # желобок под носом
    d = smax(d, -capsule(q, (0, 19.0, -7.6), (0, 27.0, -13.0), .5, .9), 1.6)      # складка на лбу
    d = smax(d, -capsule(q, V(3.4, 17.0, -9.0), V(2.6, 15.2, -7.6), .35, .2), .8)  # слёзная бороздка
    return smax(d, -sphere(q, EYE, ER + .22), .55)                                # глазницы


def lips_y(q):
    x, z = q[:, 0], q[:, 2]
    k = smoothstep(-12.0, -1.2, z)
    yu = 1.5 + (6.65 - 2.6 * smoothstep(3.2, 6.1, x) + .35 * np.exp(-(x / .7) ** 2)) * k
    yl = 1.5 - (6.25 - .5 * smoothstep(2.5, 5, x)) * smoothstep(-12.0, -2.5, z)
    return yu, yl


def mouth_f(p):
    """Полость рта без раскрытия между губами."""
    q = sym(p)
    x, y, z = q.T
    c = ellipsoid(q, (0, 1.9, -7.2), (6.6, 7.9, 10.4))
    rug = np.sin(z * 2.9 + x * .55 + .25 * np.sin(x * 2)) * smoothstep(5.2, 7.4, y) * smoothstep(-13, -10.5, z) * smoothstep(.12, .6, x)
    c = c + .17 * rug + .22 * np.exp(-(x / .28) ** 2) * smoothstep(5.5, 7.5, y)        # рубцы нёба и шов посередине
    return c


def cavity(p):
    """Внутренность пасти: рот, раскрытие между губами, глотка."""
    q = sym(p)
    x, y, z = q.T
    c = mouth_f(p)
    yu, yl = lips_y(q)
    o = smax(y - yu, yl - y, .3) * .85 + 5 * smoothstep(-10.2, -12.6, z) + 5 * smoothstep(7.5, 9.2, x) * smoothstep(-2.5, -5.5, z)      # уголки рта закрыты щекой
    c = smin(c, o, .7)
    return smin(c, capsule(p, (0, 3.0, -14.5), (0, 1.3, -20.4), 3.5, 2.3), .9)


def pillars(q):
    """Нёбные дужки и миндалины."""
    d = torus(q, (0, 1.6, -14.4), (0, .15, 1), 4.7, .75)
    return smin(d, ellipsoid(q, (4.0, .4, -13.6), (1.0, 1.7, 1.0)), .6)


def head_f(p):
    q = sym(p)
    d = smax(solid(p), -cavity(p), .85)
    d = smin(d, np.maximum(pillars(q), solid(p) + 1.2), .7)
    d = smin(d, arch(q, UP_FRONT[3:] + UP_SIDE, .60, 1), .32)
    return smin(d, arch(q, [(abs(a[0]), a[1], a[2]) for a in LOW_FRONT[3:]] + LOW_SIDE, .50, -1), .3)


def jaw_w(v):
    """Веса челюстей, шеи, бровей и брылей."""
    x, y, z = v.T
    phi = np.arctan2(y, np.maximum(z - HINGE[2], .001) + 0 * z)
    up = smoothstep(-.06, .32, phi)
    up = np.where(z < HINGE[2], smoothstep(-2.5, 2.5, y), up)
    # к ошейнику всё переходит на шею
    a = (v - V(0, 6, -24)) @ (V(0, -.756, -.655))
    nk = smoothstep(1.0, 12.5, a) * smoothstep(-9, -19, z)
    w = dict(up=up * (1 - nk), low=(1 - up) * (1 - nk), dog=nk + 1e-6)
    for s, m in (('L', 1), ('R', -1)):
        b = np.exp(-(((x - m * 5.4) / 3.3) ** 2 + ((y - 23.2) / 2.0) ** 2 + ((z + 10.5) / 4) ** 2)) * .95
        f = np.exp(-(((x - m * 6.0) / 2.0) ** 2 + ((y - 5.6) / 2.6) ** 2 + ((z + 3) / 4.2) ** 2)) * .8 * (z < 3)
        w['brow' + s], w['flew' + s] = b * w['up'], f * w['up']
    sk = smoothstep(-1.1, -.5, solid(v)) * smoothstep(12.2, 9.4, y)                 # двигаем только саму губу, не дёсны
    w['flewL'], w['flewR'] = w['flewL'] * sk, w['flewR'] * sk
    w['lip'] = np.exp(-((x / 4.6) ** 4 + ((y - 7.6) / 2.6) ** 2)) * smoothstep(-1.5, 1.2, z) * sk * np.clip(1 - (w['flewL'] + w['flewR']) / np.maximum(w['up'], 1e-6), 0, 1) * w['up']
    r = 1 - (w['browL'] + w['browR'] + w['flewL'] + w['flewR'] + w['lip']) / np.maximum(w['up'], 1e-6)
    w['up'] = w['up'] * np.clip(r, 0, 1)
    return w


def coat_color(v):
    """Окрас головы: белая проточина, рыжая маска, у левого глаза пятно темнее."""
    x, y, z = v.T
    x, y, z = v.T
    nz = (noise(v, .55, 1) - .5) * 1.6 + (noise(v, 1.5, 2) - .5) * .7
    g = mix(GING, GING2, np.clip(noise(v, .35, 5) * .7 + .55 * smoothstep(-16, -28, z), 0, 1))
    g = mix(g, DARK, .62 * smoothstep(6.6, 4.4, length((v - V(5.9, 19.6, -10.5)) * V(1, .85, .7)) + nz * .6))
    dot = smoothstep(1.9, .9, length((sym(v) - V(4.6, 23.4, -10)) * V(.75, 1.25, .5)) + nz * .4)
    g = mix(g, hexc('#f0a552'), dot * .8)                                               # светлые точки-брови
    blaze = smoothstep(1.0, -1.0, np.abs(x) - (1.9 + .16 * np.clip(y - 17, 0, 9) * -1 + .9 * smoothstep(18, 13, y)) + nz * .5)
    muz = smoothstep(-1.2, 1.2, (z + 9.5) * .8 - np.clip(y - 13.4, 0, 9) * 1.5 + nz)
    chin = smoothstep(1.5, -1.5, y - 4.5 + .42 * (np.abs(x) - 8) + nz)
    col = mix(g, WHITE, np.maximum(np.maximum(blaze * (y > 10), muz), chin))
    return mix(col, CREAM, .35 * noise(v, .9, 8) * smoothstep(-4, -20, z))


def head():
    v, n, t = mesh2(head_f, (-15.5, -21.5, -41), (15.5, 27.6, 4.6), .2, 24000)
    x, y, z = v.T
    q = sym(v)
    s = solid(v)
    lip = smoothstep(-.03, -.30, s)
    ins = smoothstep(-.75, -1.5, s)
    gum = np.minimum(arch(q, UP_FRONT[3:] + UP_SIDE, .60, 1), arch(q, [(abs(a[0]), a[1], a[2]) for a in LOW_FRONT[3:]] + LOW_SIDE, .50, -1))
    g = smoothstep(.28, .06, gum)
    inn = smoothstep(.55, .12, np.minimum(np.abs(mouth_f(v)), np.abs(pillars(q)))) * smoothstep(-.35, -.9, s)      # вся внутренность розовая, чёрная только кромка губ
    ins, lip = np.maximum(np.maximum(ins, g), inn), np.maximum(lip, g)
    col = coat_color(v)
    # веснушки на подушечках
    for a in ((2.2, 9.6), (3.5, 10.4), (3.3, 8.9), (4.6, 9.6), (4.5, 8.2), (2.3, 11.1)):
        for m in (-1, 1):
            col = mix(col, GING2, .8 * smoothstep(.36, .2, np.hypot(x - m * a[0], y - a[1])) * (z > -3))
    socket = smoothstep(.62, .22, np.abs(length(q - EYE) - ER)) * (z > EYE[2] - 1.5)
    col = mix(col, LIP, np.maximum(lip, socket))
    tis = mix(PINK, RED, np.clip(.25 + .55 * noise(v, .7, 3) * smoothstep(0, -10, z) + .6 * smoothstep(-6, -15, z), 0, 1))
    tis = mix(tis, hexc('#f6a7a6'), g * .75)
    rug = np.sin(z * 2.9 + q[:, 0] * .55 + .25 * np.sin(q[:, 0] * 2))
    tis = mix(tis, RED, smoothstep(.1, .9, rug) * smoothstep(6, 7.6, y) * .45 * (z > -12.5) * (1 - g))
    tis = mix(tis, DEEP, smoothstep(-14.6, -18.6, z))
    # пигментные пятна на нёбе и щеках, как у настоящих собак
    tis = mix(tis, hexc('#5a2a33'), .55 * smoothstep(.62, .74, noise(v, .45, 11)) * (1 - g) * smoothstep(-13, -9, z))
    col = mix(col, tis, ins)
    a = ao(head_f, v, n, .7, power=.8) * (.25 + .75 * ao(head_f, v, n, 5.5, 7, 1.1))
    a = a * mix(np.ones((len(v), 1)), (.12 + .88 * smoothstep(-19.5, -12.5, z))[:, None], ins)[:, 0]          # в глотке темно
    bald = np.clip(np.maximum(lip, socket * 1.0), 0, 1)
    nosek = smoothstep(3.0, 2.2, length((v - V(0, 13.0, 2.6)) * V(1, 1.15, .8)))
    fl = .42 + .55 * smoothstep(-2, -9, z) + .55 * smoothstep(6, 11, np.abs(x)) + .35 * smoothstep(22, 26, y) + .5 * smoothstep(-22, -34, z)
    fl = fl * (1 - .6 * smoothstep(2.6, .4, length(q - EYE) - ER)) * (1 - .55 * smoothstep(-6, 1, z) * (y > 5))
    fl = fl * (1 - smoothstep(.0, .55, bald)) * (1 - .9 * nosek)
    fl[fl < .03] = 0
    c = (v - V(0, 12.5, 5)) * V(1.0, .8, 1)
    c = unit(c) + .9 * np.stack([0 * x, -smoothstep(6, 12, np.abs(x)) * (y < 17), 0 * x], 1) + .5 * np.stack([noise(v, .5, 21) - .5, noise(v, .5, 22) - .5, 0 * x], 1)
    comb = tang(c, n)
    comb[fl == 0] = 0
    return part(v, n, t, col, a, fl, comb, jaw_w(v))


# ------------------------------------------------------------------ веки, нос, язык, уши
def lid(up):
    def f(p):
        q = p - EYE
        d = np.abs(length(q) - (ER + .27)) - .20
        cut = (q[:, 1] * (-1 if up else 1)) + .02 * q[:, 0]
        return smax(d, cut, .28)
    v, n, t = mesh2(f, EYE - 3.9, EYE + 3.9, .12, 1500)
    q = v - EYE
    edge = smoothstep(.75, .25, np.abs(q[:, 1]))
    inner = smoothstep(ER + .26, ER + .1, length(q))
    k = np.maximum(edge, inner)
    base = coat_color(v + V(0, .8 if up else -.8, 0))
    col = mix(base, LIP, k)
    fl = .16 * (1 - smoothstep(.05, .5, k))
    fl[fl < .03] = 0
    comb = tang(np.stack([q[:, 0] * .3, np.sign(q[:, 1]) + 0 * q[:, 0], -.4 + 0 * q[:, 0]], 1), n)
    comb[fl == 0] = 0
    m = part(v, n, t, col, .55 + .45 * smoothstep(0, 1.2, np.abs(q[:, 1])), fl, comb, {('lidU' if up else 'lidD') + 'L': np.ones(len(v))})
    r = mirror(m)
    # правый глаз — на рыжем, без тёмного пятна
    c2 = mix(coat_color(r['v'] + V(0, .8 if up else -.8, 0)), LIP, k)
    r['c'][:, :3] = c2
    return join([m, r])


def lid_up():
    return lid(True)


def lid_dn():
    return lid(False)


def nose_f(p):
    q = sym(p - V(0, 0, .55))
    d = ellipsoid(q, (0, 13.25, 2.9), (2.55, 1.75, 1.95))
    d = smin(d, ellipsoid(q, (1.65, 12.75, 3.4), (1.25, 1.2, 1.35)), .5)                  # крылья
    d = smin(d, ellipsoid(q, (0, 12.0, 3.4), (.85, .95, 1.0)), .5)
    d = smax(d, -ellipsoid(q, (1.12, 12.75, 4.95), (.62, .52, 1.0)), .3)                  # ноздри
    d = smax(d, -capsule(q, (1.45, 12.6, 4.9), (2.55, 12.05, 4.0), .24, .10), .22)        # разрез сбоку
    return smax(d, -capsule(q, (0, 13.2, 5.1), (0, 11.0, 4.6), .10), .25)                 # бороздка


def nose():
    v, n, t = mesh2(nose_f, (-3.4, 10.6, .4), (3.4, 15.6, 6.4), .075, 7000)
    q = sym(v - V(0, 0, .55))
    hole = smoothstep(.75, .2, length((q - V(1.15, 12.72, 4.7)) * V(1, 1.1, .8)))
    col = mix(hexc('#2a1d20'), hexc('#5b4146'), smoothstep(.1, .9, n[:, 1]) * .8)
    col = mix(col, hexc('#b0666c'), .5 * smoothstep(.55, .8, noise(v, .9, 4)) * (1 - hole))       # розовые пятнышки
    col = mix(col, hexc('#080405'), hole)
    a = ao(nose_f, v, n, .8, power=1.2)
    return part(v, n, t, col, a, np.zeros(len(v)), np.tile(V(.5, 0, 0), (len(v), 1)), dict(up=np.ones(len(v))))


def tongue_f(p):
    x, y, z = p.T
    zz = np.clip(z, -13, 9)
    yc = -5.15 + .035 * np.clip(-z - 4, 0, 9) ** 2 * .9 - .02 * np.clip(z - 3, 0, 9) ** 2
    yc = yc + .045 * x * x * smoothstep(6, -2, z)                                          # края чуть загнуты вверх
    w = 3.75 - .35 * smoothstep(-2, 5, zz)
    d = ellipsoid(np.stack([x * 3.75 / w, y - yc, z], 1), (0, 0, -2.6), (3.75, .82, 11.8))
    d = d + .24 * np.exp(-(x / .32) ** 2) * smoothstep(9, 6, z) * smoothstep(-14, -10, z) * (y > yc)
    return smin(d, ellipsoid(p, (0, -3.6, -12.2), (3.2, 2.2, 2.6)), 1.6)


def tongue():
    v, n, t = mesh2(tongue_f, (-4.6, -8.4, -15.4), (4.6, -.6, 9.8), .13, 7000)
    x, y, z = v.T
    col = mix(hexc('#f2838d'), hexc('#d24f62'), np.clip(np.exp(-(x / .5) ** 2) * .7 + .35 * noise(v, 1.6, 1) + .4 * smoothstep(-7, -13, z), 0, 1))
    col = mix(col, hexc('#b83c55'), smoothstep(.1, -.7, n[:, 1]) * .7)
    w0 = smoothstep(-2, -9, z)
    w3 = smoothstep(3.6, 7.4, z)
    w2 = smoothstep(-1.4, 4, z) - w3
    a = .45 + .55 * ao(tongue_f, v, n, .8)
    a = a * (.45 + .55 * smoothstep(-13, -5, z))
    return part(v, n, t, col, a, np.zeros(len(v)), np.tile(V(1, 0, 0), (len(v), 1)), dict(tng0=w0, tng1=np.clip(1 - w0 - w2 - w3, 0, 1), tng2=w2, tng3=w3))


EF = np.stack([EARU, unit((V(0, 0, 1) - EARU * EARU[2])[None])[0], np.zeros(3)])
EF[2] = np.cross(EF[0], EF[1])                             # толщина: наружу-вверх


def ear():
    def loc(p):
        return (p - EARP) @ EF.T

    def f(p):
        u, a, b = loc(p).T
        k = np.clip(u / 18, 0, 1.2)
        b = b + 1.7 * (k - .35) ** 2 * 2.2 - .055 * a * a * (.4 + .6 * k)                       # изгиб и «лодочка»
        a = a + 1.1 * np.sin(k * 2.6)
        q = np.stack([u, a, b], 1)
        wd = 4.9 * np.sqrt(np.clip(np.sin(np.pi * np.clip(k * .88 + .10, 0, 1)), .02, 1))
        d = ellipsoid(np.stack([u, a * 4.9 / np.maximum(wd, 1.2), b], 1), (8.6, 0, 0), (10.2, 4.9, .95)) * .8
        return smin(d, capsule(q, (-2.2, 0, -.3), (3.0, 0, 0), 2.6, 1.3), 1.6)
    v, n, t = mesh2(f, (4, 4, -28), (28.5, 26.5, -12), .2, 3000)
    l = loc(v)
    u, a, b = l.T
    nz = (noise(v, .6, 3) - .5)
    under = smoothstep(.1, -.6, n @ EF[2])
    col = mix(mix(GING, GING2, np.clip(.35 + nz + .5 * smoothstep(4, 17, u), 0, 1)), DARK, .55 * smoothstep(12, 19, u + nz * 3))
    col = mix(col, hexc('#e59a86'), under * .75 * smoothstep(17, 9, u) * smoothstep(4.6, 2.2, np.abs(a)))
    fl = (.75 + .75 * smoothstep(2.0, 4.6, np.abs(a)) + .5 * smoothstep(13, 18, u)) * (1 - .72 * under)
    comb = tang(EARU + .35 * np.sign(a)[:, None] * EF[1] * smoothstep(1, 4, np.abs(a))[:, None] + .4 * nz[:, None] * EF[1], n)
    w1 = smoothstep(4, 12, u)
    w = dict(up=smoothstep(1.4, -2.0, u))
    w['ear0L'] = (1 - w['up']) * (1 - w1)
    w['ear1L'] = (1 - w['up']) * w1
    aoo = (1 - .45 * under) * (.7 + .3 * ao(f, v, n, 1.0))
    m = part(v, n, t, col, aoo, fl, comb, w)
    return join([m, mirror(m)])


# ------------------------------------------------------------------ тело в прыжке: передние лапы вытянуты к мячу
ARM = [V(8, -20, -43), V(9.6, -27.5, -34), V(9.2, -25, -22.5), V(9.0, -24.0, -18.6)]
LEG = [V(7.6, -16, -74), V(9.2, -27, -82), V(8.8, -27, -95), V(8.8, -29.5, -99)]
TAIL = [V(0, -8, -80), V(0, -2, -86), V(0, 5, -89), V(0, 13, -88.5), V(0, 19, -85)]
TOES = [(-2.35, -.3), (-.85, 1.15), (.85, 1.15), (2.35, -.3)]


def torso(p):
    d = capsule(p, (0, -5, -33), (0, -15, -45), 9.9, 11)
    d = smin(d, ellipsoid(p, (0, -18.5, -46), (10.2, 11.0, 12)), 4)
    d = smin(d, ellipsoid(p, (0, -16.2, -61), (8.7, 8.9, 14)), 5)
    return smin(d, ellipsoid(p, (0, -14.2, -74), (9.2, 9.6, 9.6)), 4)


def paw_f(q):
    c = ARM[3]
    d = ellipsoid(q, c + V(0, 0, -.6), (3.35, 2.9, 3.4))
    for tx, ty in TOES:
        d = smin(d, ellipsoid(q, c + V(tx, ty + .9, 1.4), (1.25, 1.45, 2.0)), .35)
    return d


def pads(q):
    c = ARM[3]
    d = ellipsoid(q, c + V(0, -1.05, 2.55), (1.75, 1.25, .85))
    for tx, ty in TOES:
        d = np.minimum(d, ellipsoid(q, c + V(tx * .98, ty + 1.05, 3.05), (.72, .86, .62)))
    return d


def arm_f(q):
    d = capsule(q, ARM[0], ARM[1], 4.6, 3.2)
    d = smin(d, capsule(q, ARM[1], ARM[2], 3.0, 2.5), 1.2)
    return smin(smin(d, paw_f(q), 1.0), pads(q), .2)


def leg_f(q):
    d = ellipsoid(q, (7.4, -18, -75), (4.6, 7.6, 7.0))
    d = smin(d, capsule(q, LEG[0], LEG[1], 5.0, 3.1), 2)
    d = smin(d, capsule(q, LEG[1], LEG[2], 2.8, 2.1), 1.2)
    d = smin(d, ellipsoid(q, LEG[3], (2.9, 3.4, 2.4)), 1.0)
    for tx in (-1.9, -.65, .65, 1.9):
        d = smin(d, ellipsoid(q, LEG[3] + V(tx, -2.4, -.9 - .25 * abs(tx)), (.95, 1.8, 1.2)), .3)
    return d


def tail_f(p):
    d = np.full(len(p), 99.)
    r = [2.3, 2.0, 1.9, 1.6, .7]
    for i in range(4):
        d = smin(d, capsule(p, TAIL[i], TAIL[i + 1], r[i], r[i + 1]), .8)
    return d


def body_f(p):
    q = sym(p)
    return smin(smin(smin(torso(p), arm_f(q), 2.2), leg_f(q), 2.2), tail_f(p), 1.6)


def body():
    v, n, t = mesh2(body_f, (-15, -36, -105), (15, 22, -12), .34, 11500)
    q = sym(v)
    x, y, z = v.T
    dt, da, dl, dq = torso(v), arm_f(q), leg_f(q), tail_f(v)
    ka = smoothstep(2.2, -2.2, da - dt)
    kl = smoothstep(2.4, -2.4, dl - dt) * (z < -60)
    kt = smoothstep(1.6, -1.6, dq - dt) * (y > -14) * (z < -74)
    k0 = np.clip(1 - ka - kl - kt, 0, 1)
    hip = smoothstep(-52, -68, z)
    w = dict(chest=k0 * (1 - hip), hips=k0 * hip)

    def along(P, i, bl):
        d = unit((P[i + 1] - P[i - 1])[None])[0]
        return smoothstep(-bl, bl, (q - P[i]) @ d)
    a1, a2 = along(ARM, 1, 2.6), along(ARM, 2, 1.8)
    l1, l2 = along(LEG, 1, 2.6), along(LEG, 2, 1.8)
    t1 = smoothstep(-1, 7, y)
    for s, m in (('L', 1), ('R', -1)):
        sd = (x * m > 0)
        w['arm' + s], w['fore' + s], w['paw' + s] = ka * sd * (1 - a1), ka * sd * a1 * (1 - a2), ka * sd * a1 * a2
        w['leg' + s], w['shin' + s], w['foot' + s] = kl * sd * (1 - l1), kl * sd * l1 * (1 - l2), kl * sd * l1 * l2
    w['tail0'], w['tail1'] = kt * (1 - t1), kt * t1
    nz = (noise(v, .28, 1) - .5) * 5 + (noise(v, .9, 2) - .5) * 1.6
    g = mix(GING, GING2, np.clip(noise(v, .25, 5), 0, 1))
    sad = smoothstep(1.5, -1.5, -(y + 14.5) - .25 * (z + 50) * 0 + nz) * smoothstep(-43, -47, z + nz)       # седло
    spot = smoothstep(1, -1, length((v - V(8, -12, -48)) * V(.6, 1, 1)) - 7 + nz * .5)
    white = 1 - np.maximum(sad * (1 - ka), spot)
    white = np.maximum(white, ka)
    white = np.where(kt > .5, smoothstep(6, 10, y + nz * .4), white)
    white = np.maximum(white, l1 * kl)
    col = mix(g, WHITE, white)
    col = mix(col, CREAM, .3 * noise(v, .8, 8))
    pd = smoothstep(.22, .05, pads(q)) * (z > -20)
    col = mix(col, hexc('#ef9a9a'), pd)
    fl = 1.1 + 1.0 * smoothstep(-52, -38, z) * (y < -8) * (1 - ka) + 1.1 * kt * smoothstep(-6, 6, y) - .4 * ka - .35 * kl
    fl = fl - .35 * ka * a2
    fl = fl * (1 - smoothstep(.05, .5, pd))
    fl[fl < .05] = 0
    dirs = np.tile(V(0, -.55, -1.0), (len(v), 1)) + np.stack([.02 * x, -1.6 * smoothstep(-50, -36, z) * (y < -6), 0 * x], 1)

    def limb(P, a, b):
        r = np.tile(unit((P[1] - P[0])[None])[0], (len(v), 1)) * (1 - a)[:, None] + unit((P[2] - P[1])[None])[0] * (a * (1 - b))[:, None] + unit((P[3] - P[2])[None])[0] * (a * b)[:, None]
        r[:, 0] *= np.sign(x)
        return r
    td = np.where((y < 6)[:, None], V(0, .7, -.5), V(0, 1, .35))
    dirs = unit(dirs) * k0[:, None] + limb(ARM, a1, a2) * ka[:, None] + limb(LEG, l1, l2) * kl[:, None] + td * kt[:, None]
    dirs = dirs + .7 * np.stack([noise(v, .35, 21) - .5, noise(v, .35, 22) - .5, noise(v, .35, 23) - .5], 1)
    comb = tang(dirs, n)
    comb[fl == 0] = 0
    a = ao(body_f, v, n, 1.2, power=.8) * (.45 + .55 * ao(body_f, v, n, 7, 6, 1.0))
    return part(v, n, t, col, a, fl, comb, w)


# ------------------------------------------------------------------ ошейник, жетон, усы, зубы, язычок
CC, CN = V(0, -6.2, -34.3), V(0, -.756, -.655)                      # центр и ось ошейника
CF = V(0, -.655, .756)                                             # «вперёд-вниз» от шеи


def rigid(f, lo, hi, res, tris, col, bone, aod=.5):
    v, n, t = mesh2(f, lo, hi, res, tris)
    c = col(v, n)
    return part(v, n, t, c, ao(f, v, n, aod), np.zeros(len(v)), np.zeros((len(v), 3)), {bone: np.ones(len(v))})


def collar():
    def f(p):
        q = p - CC
        h = q @ CN
        r = length(q - h[:, None] * CN)
        e = np.stack([r - 11.35, h], 1)
        d = length(np.maximum(np.abs(e) - V(.12, .95), 0)) + np.minimum(np.maximum(np.abs(e[:, 0]) - .12, np.abs(e[:, 1]) - .95), 0) - .24
        g = np.abs(np.abs(h) - .82)
        return d + .10 * np.exp(-(g / .09) ** 2) * (r > 11.4)                     # строчка вдоль края
    return rigid(f, (-12.4, -17.6, -46), (12.4, 5.6, -23), .15, 3600, lambda v, n: mix(hexc('#d3121c'), hexc('#8f0a14'), noise(v, 1.4, 2) * .6), 'dog')


def bone2(p, c, s):
    """Маленькая косточка для жетона, в плоскости XY."""
    q = (p - c) / s
    d = capsule(q, (-.62, 0, 0), (.62, 0, 0), .20)
    for a in (-1, 1):
        for b in (-1, 1):
            d = smin(d, sphere(q, (a * .74, b * .22, 0), .27), .06)
    return d * s


def metal():
    O = CC + CF * 11.75
    T = V(0, -16.2, -24.6)

    def f(p):
        d = torus(p, O + V(0, -.75, .55), (1, 0, 0), .85, .17)                            # полукольцо
        d = np.minimum(d, torus(p, V(0, -13.9, -24.7), (0, .2, 1), .42, .12))
        q = p - T
        disc = np.maximum(np.hypot(q[:, 0], q[:, 1]) - 2.15, np.abs(q[:, 2]) - .20) - .07
        rim = np.sqrt((np.hypot(q[:, 0], q[:, 1]) - 2.0) ** 2 + (q[:, 2] - .22) ** 2) - .17
        disc = smin(disc, rim, .1)
        disc = smin(disc, np.maximum(bone2(p, T + V(0, 0, .2), 1.45), np.abs(q[:, 2] - .2) - .16), .06)
        d = np.minimum(d, disc)
        # пряжка сбоку на шее
        return d
    m = rigid(f, (-2.7, -19, -26.6), (2.7, -11.6, -22.6), .07, 5000, lambda v, n: np.tile(hexc('#ffc24a'), (len(v), 1)), 'tag', .4)
    return m


def whiskers():
    vs, ns, ts, js = [], [], [], []
    rng = np.random.default_rng(5)
    k = 0
    for m in (-1, 1):
        for i, (px, py) in enumerate(((2.4, 9.7), (3.5, 10.5), (3.4, 9.0), (4.6, 9.7), (4.5, 8.4), (5.2, 9.2), (3.0, 11.3))):
            a = V(px, py, 0)
            for _ in range(30):                                        # сажаем корень на поверхность
                a[2] += -solid(a[None])[0] * .8 if a[2] < 5 else 0
            d = unit(V(1.0, (py - 9.6) * .30 + rng.uniform(-.08, .08), .42 - .12 * i * .5)[None])[0]
            L = 6.4 + rng.uniform(-1.2, 1.4)
            N = 7
            for s in range(N):
                u = s / (N - 1)
                c = a + d * L * u + V(0, -1.5, -2.2) * u * u
                r = .062 * (1 - u) + .012
                for h in range(3):
                    an = h * 2.094
                    o = V(0, np.cos(an), np.sin(an))
                    vs.append((c + o * r) * V(m, 1, 1))
                    ns.append(o * V(m, 1, 1))
            for s in range(N - 1):
                for h in range(3):
                    p0, p1, p2, p3 = k + s * 3 + h, k + s * 3 + (h + 1) % 3, k + s * 3 + 3 + h, k + s * 3 + 3 + (h + 1) % 3
                    ts += [(p0, p2, p1), (p1, p2, p3)] if m > 0 else [(p0, p1, p2), (p1, p3, p2)]
            k += N * 3
    v = np.array(vs)
    return part(v, np.array(ns), np.array(ts), np.tile(hexc('#f2ece2'), (len(v), 1)), np.ones(len(v)), np.zeros(len(v)), np.zeros((len(v), 3)), dict(up=np.ones(len(v))))


def tooth(kind):
    """Зуб остриём вниз, шейка на y = 0."""
    def f(p):
        if kind == 'inc':
            k = np.clip(-p[:, 1] / 2.95, 0, 1)
            wx = .385 - .05 * k - .20 * k ** 3.2                                      # широкая коронка, сужается к скруглённому кончику
            wz = .36 - .10 * k - .13 * k ** 3
            r = np.sqrt((p[:, 0] / wx) ** 2 + ((p[:, 2] - .10 * k * k) / wz) ** 2) + 1e-9
            d = (r - 1) * np.minimum(wx, wz) * .8
            d = d + .02 * np.exp(-((np.abs(p[:, 0]) - .13) / .05) ** 2) * (p[:, 2] > 0) * smoothstep(0, .5, k) * smoothstep(1, .6, k)
            return smax(smax(d, -(p[:, 1] + 2.93), .28), p[:, 1] - .8, .2)
        if kind == 'can':
            d = capsule(p, (0, .3, 0), (0, -1.6, .22), .66, .52)
            d = smin(d, capsule(p, (0, -1.6, .22), (0, -3.5, -.10), .52, .11), .3)
            return d
        d = ellipsoid(p, (0, -.55, 0), (.46, 1.55, .92))
        d = smin(d, ellipsoid(p, (0, -.15, .72), (.36, 1.0, .5)), .18)
        d = smin(d, ellipsoid(p, (0, -.15, -.72), (.36, 1.0, .5)), .18)
        return d

    v, n, t = mesh2(f, (-1.2, -4.0, -1.6), (1.2, 1.7, 1.6), .06, dict(inc=700, can=1100, mol=900)[kind])
    col = mix(hexc('#fffcf3'), hexc('#e6c896'), smoothstep(-1.1, .25, v[:, 1]) * .85)
    col = mix(col, hexc('#ffffff'), smoothstep(-1.6, -2.8, v[:, 1]) * .5)
    return dict(v=v, n=n, t=t, c=np.concatenate([col, (1 - .5 * smoothstep(-.6, .3, v[:, 1]))[:, None]], 1))


def inc():
    return tooth('inc')


def can():
    return tooth('can')


def mol():
    return tooth('mol')


def uvula():
    def f(p):
        d = capsule(p, (0, .8, 0), (0, -1.6, .1), .85, .52)
        return smin(d, sphere(p, (0, -2.2, .15), .72), .4)
    v, n, t = mesh2(f, (-1.3, -3.2, -1.2), (1.3, 2, 1.3), .09, 900)
    return dict(v=v, n=n, t=t, c=np.concatenate([mix(hexc('#e8707a'), RED, noise(v, 2, 1) * .5), .75 * np.ones((len(v), 1))], 1))


JOBS = dict(head=head, lid_up=lid_up, lid_dn=lid_dn, nose=nose, tongue=tongue, ear=ear, body=body, collar=collar, metal=metal, whiskers=whiskers, inc=inc, can=can, mol=mol, uvula=uvula)


def run(k):
    t0 = time.time()
    m = JOBS[k]()
    print(f'{k}: {len(m["v"])} вершин, {len(m["t"])} треуг., {time.time() - t0:.0f} с', flush=True)
    return m


if __name__ == '__main__':
    import pickle
    here = os.path.dirname(os.path.abspath(__file__))
    cache = os.environ.get('DOG_CACHE')                                 # правим одну часть — не пересчитываем остальные
    only = sys.argv[1:]
    M = pickle.load(open(cache, 'rb')) if cache and only and os.path.exists(cache) else {}
    todo = [k for k in JOBS if not M or k in only]
    with ProcessPoolExecutor(4) as ex:
        M.update(zip(todo, ex.map(run, todo)))
    if cache:
        pickle.dump(M, open(cache, 'wb'))
    g = GLB()
    mat = g.material('m')
    sk, idx = g.skeleton(BONES)
    for name, parts in (('dog_head', ('head', 'ear', 'lid_up', 'lid_dn', 'nose', 'tongue')), ('dog_body', ('body',)), ('dog_collar', ('collar',)), ('dog_metal', ('metal',)), ('dog_whisk', ('whiskers',))):
        g.node(root=True, name=name, mesh=g.mesh(name, [g.prim(join([M[p] for p in parts]), mat)]), skin=sk)
    for k in ('inc', 'can', 'mol', 'uvula'):
        g.node(root=True, name='dog_' + k, mesh=g.mesh('dog_' + k, [g.prim(M[k], mat)]))
    dst = os.path.join(here, '..', 'assets', 'dog.glb')
    g.save(dst)
    print(dst, os.path.getsize(dst) // 1024, 'КБ', sum(len(m['t']) for m in M.values()), 'треуг.')
