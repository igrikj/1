"""Модели для миров: собака, ёж, цыплёнок, стирка, космос. Масштаб — единицы игры (радиус мяча 4.5)."""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from sdf import *
from glb import GLB
from props_build import out, join

RB = 4.5
FUR1, FUR2, CREAM, PINK, PINKD = hexc('#d9862e'), hexc('#a85a1a'), hexc('#fff1dc'), hexc('#e8707a'), hexc('#a63345')


# ------------------------------------------------------------------ собака: голова из двух челюстей
# Начало координат — центр мяча, который лежит в пасти. Шарнир челюстей — (0, 0, -17).
def pal(p):
    """Полость пасти под нёбом."""
    d = ellipsoid(p, (0, 5.2, -7.5), (5.7, 4.6, 11.5))
    return d + 0.16 * np.sin(p[:, 2] * 2.6 + np.abs(p[:, 0]) * .5) * smoothstep(7.5, 9, p[:, 1])      # рубцы нёба


def dog_up():
    def f(p):
        d = ellipsoid(p, (0, 10.6, -7.5), (7.4, 5.0, 11.8))                       # морда
        d = smin(d, ellipsoid(p, (0, 16.5, -21), (12.5, 10.5, 11)), 4.0)          # череп
        d = smin(d, ellipsoid(p, (0, 13.2, -2), (3.4, 2.4, 6)), 1.6)              # спинка носа
        for s in (-1, 1):
            d = smin(d, ellipsoid(p, (s * 5.7, 8.4, -3.0), (2.5, 3.9, 6.2)), 1.6)  # брыли
            d = smin(d, ellipsoid(p, (s * 5.0, 20.8, -12.5), (3.0, 1.7, 2.4)), 1.6)  # надбровья
            q = (p - V(s * 13.0, 17.0, -23)) @ rot('z', s * 16)
            d = smin(d, ellipsoid(q, (0, -4, 0), (2.5, 9.0, 5.2)), 1.2)            # уши
            d = smax(d, -sphere(p, (s * 5.0, 18.0, -10.8), 2.15), .4)              # глазницы
        d = smax(d, -pal(p), 0.7)
        return smax(d, -(p[:, 1] - 5.0 - .16 * np.abs(p[:, 0]) * 0), 0.8)

    def c(v, n):
        x, y, z = v.T
        col = mix(FUR1, FUR2, noise(v, .5, 1) * .5 + .35 * smoothstep(-14, -26, z))
        blaze = smoothstep(3.4, 1.8, np.abs(x) - .5 * smoothstep(16, 24, y)) * smoothstep(8, 11, y)
        col = mix(col, CREAM, np.maximum(blaze, smoothstep(12.2, 9.6, y) * smoothstep(-13, -7, z)) * .95)
        col = mix(col, FUR2, smoothstep(10.5, 13, np.abs(x)) * .75)
        inside = smoothstep(.55, .15, np.abs(pal(v))) * (y < 10.6) * (np.abs(x) < 6)
        inner = mix(PINK, PINKD, smoothstep(-4, -16, z) * .9 + .25 * noise(v, 1.2, 3))
        inner = mix(inner, PINKD, smoothstep(.2, -.8, np.sin(z * 2.6 + np.abs(x) * .5)) * .35)
        return mix(col, inner, inside)
    a = out(f, (-17, 3.5, -34), (17, 29, 6), .5, .5, c, 2.0)

    def nose(p):
        d = ellipsoid(p, (0, 14.0, 3.6), (2.7, 1.95, 1.8))
        for s in (-1, 1):
            d = smax(d, -ellipsoid(p, (s * 1.25, 13.7, 5.2), (.75, .6, .9)), .25)
        return smax(d, -(np.sqrt(p[:, 0] ** 2 + (p[:, 2] - 5.6) ** 2) - .12), .15)
    b = out(nose, (-3.2, 11.6, 1), (3.2, 16.4, 6), .22, .5, lambda v, n: mix(hexc('#1c1518'), hexc('#4a3a3e'), smoothstep(.3, .9, n[:, 1])), .8)

    def eyes(p):
        return np.minimum(sphere(p, (5.0, 18.0, -10.8), 2.1), sphere(p, (-5.0, 18.0, -10.8), 2.1))

    def ec(v, n):
        k = np.arccos(np.clip(n @ (V(0, -.18, 1) / np.linalg.norm(V(0, -.18, 1))), -1, 1))
        col = mix(hexc('#0b0706'), hexc('#6b3512'), smoothstep(.42, .5, k))
        return mix(col, hexc('#fbf6ee'), smoothstep(.86, .94, k))
    e = out(eyes, (-7.4, 15.6, -13.2), (7.4, 20.4, -8.4), .24, .6, ec, .3)
    # дёсны под зубы и коренные зубы по бокам
    def gum(p):
        d = np.full(len(p), 9.)
        for i in range(24):
            t = -1.15 + 2.3 * i / 23
            d = smin(d, sphere(p, (5.3 * np.sin(t * 1.25), 6.2, -9.2 + 10.0 * np.cos(t * 1.05)), .95), .6)
        return d
    g = out(gum, (-7, 4.6, -12), (7, 7.8, 2.5), .32, .5, lambda v, n: mix(PINK, PINKD, .3 + .4 * noise(v, 1.5, 4)), .6)

    def mol(p):
        d = np.full(len(p), 9.)
        for s in (-1, 1):
            for z, h in ((-3.0, 1.9), (-5.6, 1.7), (-8.4, 1.5)):
                d = np.minimum(d, smin(ellipsoid(p, (s * 5.1, 5.6, z), (.75, h, 1.15)), ellipsoid(p, (s * 5.1, 4.9, z + .55), (.5, h * .8, .55)), .3))
        return d
    m = out(mol, (-6.4, 3, -10.6), (6.4, 7.8, -1), .24, .5, lambda v, n: mix(hexc('#fff8e6'), hexc('#d9b878'), smoothstep(5.2, 6.4, v[:, 1])), .5)
    return join([a, b, e, g])


def dog_low():
    def cav(p):
        return ellipsoid(p, (0, -3.2, -6.5), (5.0, 3.6, 12.0))

    def f(p):
        d = ellipsoid(p, (0, -7.0, -7.0), (6.6, 4.2, 12.8))
        d = smin(d, ellipsoid(p, (0, -11, -20), (8, 7, 8)), 3)
        d = smax(d, -cav(p), .6)
        return smax(d, p[:, 1] + 4.2, .7)

    def c(v, n):
        col = mix(CREAM, FUR1, smoothstep(-8, -16, v[:, 2]) * .8 + .15 * noise(v, .6, 2))
        return mix(col, mix(PINK, PINKD, .35 + .3 * noise(v, 1, 5)), smoothstep(.55, .15, np.abs(cav(v))) * (n[:, 1] > -.2))
    a = out(f, (-9.5, -19, -29), (9.5, -3.4, 7), .5, .5, c, 1.6)

    def gum(p):
        d = np.full(len(p), 9.)
        for i in range(22):
            t = -1.1 + 2.2 * i / 21
            d = smin(d, sphere(p, (4.9 * np.sin(t * 1.25), -4.4, -7.5 + 12.4 * np.cos(t * 1.05)), .85), .5)
        return d
    g = out(gum, (-6.4, -5.8, -11), (6.4, -3.2, 6.4), .3, .5, lambda v, n: mix(PINK, PINKD, .3 + .4 * noise(v, 1.5, 6)), .5)
    return join([a, g])


def tongue():
    def f(p):
        z = p[:, 2]
        yc = -4.7 - .05 * np.clip(z - 1, 0, 9) ** 2 + .02 * np.clip(-z - 6, 0, 9) ** 2
        w = 3.9 * (1 - .35 * smoothstep(3, 10, z))
        q = np.stack([p[:, 0], (p[:, 1] - yc), z], 1)
        d = ellipsoid(q * V(1, 1, 1), (0, 0, -3), (3.9, .95, 12.5))
        return d + .22 * np.exp(-(p[:, 0] / .35) ** 2) + .05 * (noise(p, 2.4, 3) - .5)
    return out(f, (-4.6, -10, -16), (4.6, -2.6, 10.6), .3, .5, lambda v, n: mix(hexc('#ee7384'), hexc('#c04055'), np.exp(-(v[:, 0] / .5) ** 2) * .6 + .3 * noise(v, 3, 1)), .8)


def fang():
    """Клык остриём вниз, корень на y=0, длина 3."""
    def f(p):
        d = capsule(p, (0, 0, 0), (0, -1.6, .05), .40, .33)
        d = smin(d, capsule(p, (0, -1.6, .05), (0, -2.85, .16), .33, .10), .12)
        return smin(d, ellipsoid(p, (0, .15, 0), (.46, .55, .42)), .1)
    return out(f, (-.6, -3.2, -.6), (.6, .85, .7), .055, .4, lambda v, n: mix(hexc('#fffaf0'), hexc('#d8b26a'), smoothstep(-1.4, .3, v[:, 1]) * .9), .2)


# ------------------------------------------------------------------ ёж: мордочка и лапки (сидит на поверхности, смотрит в +Y)
def hedge():
    def f(p):
        d = ellipsoid(p, (0, .55, 0), (1.05, .95, .95))
        d = smin(d, capsule(p, (0, 1.0, .1), (0, 2.05, .42), .52, .2), .35)
        for s in (-1, 1):
            d = smin(d, ellipsoid(p, (s * .82, .95, -.38), (.34, .36, .16)), .12)
            d = smin(d, capsule(p, (s * .75, .35, .75), (s * .62, .95, 1.05), .2, .15), .12)
            for k in (-1, 0, 1):
                d = smin(d, sphere(p, (s * .62 + k * .1, 1.06, 1.1), .075), .04)
        return d

    def c(v, n):
        col = mix(hexc('#e6c79c'), hexc('#c79a68'), noise(v, 5, 1) * .5)
        col = mix(col, hexc('#8a5a34'), smoothstep(.3, .0, v[:, 1]) * .8)
        for s in (-1, 1):
            col = mix(col, hexc('#e79a86'), (1 - smoothstep(.12, .3, length(v - V(s * .55, 1.12, .55)))) * .7)
            col = mix(col, hexc('#c98a70'), 1 - smoothstep(.12, .22, length((v - V(s * .82, .97, -.24)) * V(1, 1, 1.5))))
        return col
    a = out(f, (-1.4, -.5, -1.1), (1.4, 2.4, 1.4), .045, .45, c, .2)
    b = out(lambda p: np.minimum(np.minimum(sphere(p, (0, 2.22, .5), .2), sphere(p, (.36, 1.32, .52), .135)), sphere(p, (-.36, 1.32, .52), .135)),
            (-.6, 1.1, .25), (.6, 2.5, .8), .03, .5, lambda v, n: hexc('#140d0c'), .05)
    return join([a, b])


# ------------------------------------------------------------------ цыплёнок
def chick():
    """Голова, смотрит в +Z, центр в нуле, радиус ~2."""
    Y1, Y2 = hexc('#f0b010'), hexc('#ffd640')

    def f(p):
        d = ellipsoid(p, (0, 0, 0), (2.15, 2.0, 2.0))
        for s in (-1, 1):
            d = smin(d, ellipsoid(p, (s * 1.05, -.55, 1.1), (.85, .75, .8)), .4)
        for a, h in ((-.35, 1.0), (0, 1.35), (.35, .95)):
            d = smin(d, capsule(p, (a * .4, 1.8, 0), (a * 1.5, 1.75 + h * .8, -.35), .17, .05), .16)
        return d + .03 * (noise(p, 4, 1) - .5)
    a = out(f, (-2.5, -2.4, -2.4), (2.5, 3.6, 2.5), .085, .45, lambda v, n: mix(mix(Y1, Y2, smoothstep(-.2, 1, n[:, 1])), hexc('#ff9a7a'),
            sum((1 - smoothstep(.2, .62, length(v - V(s * 1.35, -.45, 1.75)))) for s in (-1, 1)) * .55), .4)

    def beak(p):
        u = smin(capsule(p, (0, -.05, 1.85), (0, -.18, 2.75), .46, .08), ellipsoid(p, (0, .0, 1.9), (.62, .3, .5)), .15)
        l = capsule(p, (0, -.42, 1.8), (0, -.5, 2.4), .34, .08)
        return np.minimum(u, l)
    b = out(beak, (-.8, -1, 1.2), (.8, .6, 3), .04, .5, lambda v, n: mix(hexc('#ff8a12'), hexc('#d95a06'), smoothstep(-.2, -.45, v[:, 1])), .15)
    e = out(lambda p: np.minimum(sphere(p, (.95, .42, 1.62), .34), sphere(p, (-.95, .42, 1.62), .34)), (-1.4, 0, 1.2), (1.4, .85, 2.1), .035, .5,
            lambda v, n: mix(hexc('#0d0a0a'), V(1, 1, 1), 1 - smoothstep(.09, .11, length(np.stack([np.abs(v[:, 0]) - .95 + .1 * np.sign(v[:, 0]), v[:, 1] - .55, (v[:, 2] - 1.93) * .5], 1)))), .05)
    return join([a, b, e])


def chick_wing():
    def f(p):
        d = ellipsoid(p, (0, -1.1, 0), (.42, 1.7, 1.25))
        for i in range(3):
            d = smin(d, ellipsoid(p, (0, -2.2 - .12 * i, -.8 + .55 * i), (.26, .75, .36)), .15)
        return d
    return out(f, (-.7, -3.6, -1.6), (.7, .8, 1.6), .07, .4, lambda v, n: mix(hexc('#ffd21f'), hexc('#ffb400'), smoothstep(-1, -2.8, v[:, 1])), .3)


# ------------------------------------------------------------------ мелочь
def curve_y(x, z=0):
    return np.sqrt(np.maximum(RB ** 2 - x ** 2 - z ** 2, 0)) - RB


def bone():
    def f(p):
        y0 = curve_y(p[:, 0]) + .22
        q = np.stack([p[:, 0], p[:, 1] - y0, p[:, 2]], 1)
        d = capsule(q, (-.85, 0, 0), (.85, 0, 0), .2)
        for s in (-1, 1):
            for z in (-.19, .19):
                d = smin(d, sphere(q, (s * 1.05, .03, z), .25), .1)
        return smax(d, np.abs(q[:, 1]) - .2, .06) + (noise(p, 9, 2) - .5) * .025
    return out(f, (-1.5, -.4, -.6), (1.5, .6, .6), .032, .5, lambda v, n: mix(mix(hexc('#d9954a'), hexc('#f0b868'), noise(v, 6, 1)), hexc('#8a4f1c'), smoothstep(.62, .8, noise(v, 14, 5)) * .6), .1)


def flea():
    def f(p):
        d = ellipsoid(p, (0, .42, -.05), (.24, .32, .42))
        d = smin(d, ellipsoid(p, (0, .42, .38), (.17, .18, .16)), .06)
        for s in (-1, 1):
            d = smin(d, capsule(p, (s * .16, .3, -.2), (s * .3, .62, -.52), .055, .04), .04)
            d = smin(d, capsule(p, (s * .3, .62, -.52), (s * .28, .02, -.62), .04, .025), .02)
            d = smin(d, capsule(p, (s * .14, .24, .1), (s * .26, .02, .2), .035, .02), .03)
            d = smin(d, capsule(p, (s * .07, .55, .48), (s * .14, .76, .62), .02, .012), .02)
        for i in range(4):
            d = d + .018 * np.exp(-((p[:, 2] + .28 - i * .16) / .02) ** 2)
        return d
    a = out(f, (-.5, -.08, -.85), (.5, .95, .75), .021, .45, lambda v, n: mix(hexc('#7a3413'), hexc('#b8602a'), smoothstep(.2, .9, n[:, 1])), .1)
    b = out(lambda p: np.minimum(sphere(p, (.11, .48, .5), .075), sphere(p, (-.11, .48, .5), .075)), (-.22, .36, .38), (.22, .6, .62), .014, .6,
            lambda v, n: mix(V(1, 1, 1), hexc('#120808'), 1 - smoothstep(.035, .045, length(np.stack([np.abs(v[:, 0]) - .1, v[:, 1] - .47, (v[:, 2] - .572) * .6], 1)))), .02)
    return join([a, b])


def sock():
    def f(p):
        d = capsule(p, (-.75, .22, -.12), (.1, .26, -.05), .24, .27)
        d = smin(d, capsule(p, (.1, .26, -.05), (.62, .2, .42), .27, .22), .15)
        d = smin(d, torus(p, (-.82, .22, -.12), (1, 0, 0), .19, .08), .06)
        d = d + .03 * np.sin(p[:, 0] * 9 + p[:, 2] * 4) * np.sin(p[:, 1] * 6) + .008 * np.sin(p[:, 0] * 60)
        return smax(d, -(p[:, 1] + .02), .08)

    def c(v, n):
        s = (np.floor((v[:, 0] * .8 + v[:, 2] * .35) * 5.2) % 2)
        col = mix(hexc('#f4f1ea'), hexc('#e2332f'), s)
        col = mix(col, hexc('#1d4fb8'), smoothstep(.42, .5, v[:, 0] * .6 + v[:, 2] * .55))
        return mix(col, hexc('#1d4fb8'), smoothstep(-.7, -.76, v[:, 0]))
    return out(f, (-1.2, -.12, -.6), (1.05, .75, .85), .025, .5, c, .12)


def foam():
    rng = np.random.default_rng(8)
    b = [(rng.uniform(-.75, .75), rng.uniform(-.05, .55) * 1.0, rng.uniform(-.5, .5), rng.uniform(.2, .46)) for _ in range(20)]

    def f(p):
        d = np.full(len(p), 9.)
        for x, y, z, r in b:
            d = smin(d, sphere(p, (x, y * (1 - abs(x) * .6), z), r), .05)
        return d
    return out(f, (-1.3, -.55, -1.05), (1.3, 1.15, 1.05), .045, .5, lambda v, n: mix(hexc('#eaf6ff'), hexc('#c9e6ff'), smoothstep(.2, -.6, n[:, 1])), .2)


def apple():
    def f(p):
        q = p - V(0, .5, 0)
        r = np.hypot(q[:, 0], q[:, 2])
        d = np.sqrt((r - .16) ** 2 * 1.0 + (q[:, 1] * .96) ** 2) - .36 + .05 * smoothstep(0, -.5, q[:, 1])
        return smin(d, capsule(p, (0, .72, 0), (.06, 1.05, .02), .035, .03), .02)

    def leaf(p):
        q = (p - V(.24, 1.0, .02)) @ rot('z', 25)
        return ellipsoid(q, (0, 0, 0), (.2, .025, .1))

    def c(v, n):
        col = mix(hexc('#d4180f'), hexc('#f2b233'), smoothstep(.45, .75, noise(v, 3.2, 2)) * smoothstep(-.4, .4, n[:, 0]) * .8)
        return mix(col, hexc('#5a3413'), smoothstep(.74, .8, v[:, 1]) * (np.hypot(v[:, 0], v[:, 2]) < .12))
    return join([out(f, (-.65, -.1, -.65), (.65, 1.12, .65), .025, .45, c, .12), out(leaf, (0, .8, -.15), (.5, 1.2, .2), .014, .5, lambda v, n: hexc('#4f9a1c'), .05)])


def mushroom():
    def f(p):
        d = capsule(p, (0, 0, 0), (0, .5, 0), .2, .15)
        cap = smax(ellipsoid(p, (0, .5, 0), (.5, .42, .5)), -(p[:, 1] - .46), .05)
        return smin(d, cap, .05)

    def c(v, n):
        col = np.where((v[:, 1] > .49)[:, None], hexc('#d9361c'), hexc('#f6ead2'))
        for a, y in ((0, .82), (1.1, .68), (2.3, .72), (3.4, .66), (4.6, .72), (5.5, .66)):
            r = .0 if y > .8 else .33
            col = mix(col, hexc('#fff6e8'), (1 - smoothstep(.07, .09, length(v - V(np.cos(a) * r, y + .06, np.sin(a) * r)))) * (v[:, 1] > .5))
        return col
    return out(f, (-.6, -.08, -.6), (.6, 1.0, .6), .024, .45, c, .12)


def seed():
    def f(p):
        q = p - V(0, .3, 0)
        d = ellipsoid(q, (0, 0, -.05), (.34, .3, .46))
        d = smin(d, capsule(q, (0, 0, .2), (0, .06, .62), .2, .05), .15)
        return d + .012 * np.sin(np.arctan2(q[:, 1], q[:, 0]) * 7)
    return out(f, (-.5, -.1, -.65), (.5, .72, .8), .024, .45, lambda v, n: mix(hexc('#fff0c4'), hexc('#e0b868'), noise(v, 5, 2) * .7), .12)


def satellite():
    """Спутник, центр в нуле."""
    parts = []
    parts.append(out(lambda p: smin(box(p, (0, 0, 0), (.42, .36, .36), .08), capsule(p, (0, .3, 0), (0, .62, 0), .05), .03), (-.6, -.5, -.5), (.6, .8, .5), .028, .4, lambda v, n: mix(hexc('#e9b13a'), hexc('#f7dc8a'), noise(v, 9, 1)), .1))
    for s in (-1, 1):
        def pan(p, s=s):
            d = box(p, (s * 1.2, 0, 0), (.62, .34, .03), .015)
            return np.minimum(d, capsule(p, (s * .4, 0, 0), (s * .62, 0, 0), .04))
        parts.append(out(pan, (min(s * .3, s * 1.9), -.42, -.12), (max(s * .3, s * 1.9), .42, .12), .025, .4,
                         lambda v, n: mix(hexc('#12348f'), hexc('#c9d6ff'), ((np.abs(((v[:, 0] * 5.2) % 1) - .5) > .43) | (np.abs(((v[:, 1] * 5.2) % 1) - .5) > .43)).astype(float) * .8), .05))

    def dish(p):
        q = (p - V(0, -.1, .38)) @ rot('x', -12)
        r = np.hypot(q[:, 0], q[:, 1])
        return np.minimum(smax(np.abs(q[:, 2] - .05 - r * r * .6) - .018, r - .42, .02), capsule(q, (0, 0, 0), (0, 0, .34), .02))
    parts.append(out(dish, (-.5, -.65, .2), (.5, .5, .9), .02, .5, lambda v, n: hexc('#f1f3f8'), .05))
    return join(parts)


def crater():
    """Кратер: вал по кругу, повторяет кривизну планеты."""
    def f(p):
        r = np.hypot(p[:, 0], p[:, 2] * 1.35)
        y = p[:, 1] - curve_y(p[:, 0], p[:, 2])
        rim = np.sqrt((r - .92) ** 2 + (y * 1.3) ** 2) - .17 - .035 * np.sin(np.arctan2(p[:, 2], p[:, 0]) * 9)
        return smin(rim, np.maximum(np.abs(y - .05) - .06, r - .9), .1) + (noise(p, 6, 3) - .5) * .05

    def c(v, n):
        r = np.hypot(v[:, 0], v[:, 2] * 1.35)
        return mix(mix(hexc('#c9cf9a'), hexc('#8d9468'), noise(v, 5, 1)), hexc('#0d0a18'), smoothstep(.86, .68, r))
    return out(f, (-1.3, -.55, -1.0), (1.3, .4, 1.0), .035, .5, c, .15)


JOBS = dict(dogUp=dog_up, dogLow=dog_low, tongue=tongue, fang=fang, hedge=hedge, chick=chick, chickWing=chick_wing, bone=bone, flea=flea, sock=sock, foam=foam,
            apple=apple, mushroom=mushroom, seed=seed, satellite=satellite, crater=crater)


def run(k):
    return JOBS[k]()


def glyphs(dst):
    """Контуры букв Rubik Black Italic -> JSON для объёмных букв."""
    from fontTools.ttLib import TTFont
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    base = os.path.join(os.path.dirname(__file__), '..', 'node_modules', '@fontsource', 'rubik', 'files')
    res = {}
    for sub, chars in (('cyrillic', 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'), ('latin', '0123456789!?')):
        f = TTFont(os.path.join(base, f'rubik-{sub}-900-italic.woff'))
        cm, gs, k = f.getBestCmap(), f.getGlyphSet(), 1 / 700
        for ch in chars:
            if ord(ch) not in cm:
                continue
            pen = DecomposingRecordingPen(gs)
            gs[cm[ord(ch)]].draw(pen)
            cmds = []
            for op, a in pen.value:
                if op == 'qCurveTo':                              # раскладываем на обычные квадратичные
                    pts = list(a)
                    for i in range(len(pts) - 1):
                        c, n = pts[i], pts[i + 1]
                        e = n if i == len(pts) - 2 else ((c[0] + n[0]) / 2, (c[1] + n[1]) / 2)
                        cmds.append(['Q', *[round(x * k, 3) for x in (*c, *e)]])
                else:
                    cmds.append([{'moveTo': 'M', 'lineTo': 'L', 'curveTo': 'C', 'closePath': 'Z', 'endPath': 'Z'}[op], *[round(x * k, 3) for p in a for x in p]])
            res[ch] = dict(w=round(gs[cm[ord(ch)]].width * k, 3), c=cmds)
    json.dump(res, open(dst, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(dst, len(res), 'букв', os.path.getsize(dst) // 1024, 'КБ')


if __name__ == '__main__':
    g = GLB()
    m = g.material('prop', roughnessFactor=.5)
    with ProcessPoolExecutor(4) as ex:
        for k, r in zip(JOBS, ex.map(run, JOBS)):
            g.node(root=True, name=k, mesh=g.mesh(k, [g.prim(r, m)]))
            print(f'{k:10s} верш. {len(r["v"]):5d} треуг. {len(r["t"]):5d}')
    g.save(sys.argv[1])
    print(sys.argv[1], len(g.bin) // 1024, 'КБ')
    glyphs(os.path.join(os.path.dirname(__file__), '..', 'assets', 'glyphs.json'))
