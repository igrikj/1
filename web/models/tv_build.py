"""Модели для «Телевизора» и босса: тапок, зритель, рука с пультом, реквизит каналов."""
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from sdf import *
from glb import GLB
from props_build import out, join
from worlds_build import curve_y

RED, RED2, GRN, BEI = hexc('#a81c22'), hexc('#6e1016'), hexc('#1d4a3a'), hexc('#ecd9b0')


def sole2d(p):
    """Контур подошвы сверху: носок шире пятки."""
    d = np.hypot(p[:, 0] - .06, p[:, 2] - 1.65) - 1.22
    d = smin(d, np.hypot(p[:, 0], p[:, 2] + 1.85) - .95, 1.5)
    return smin(d, np.hypot(p[:, 0] * 1.05, p[:, 2]) - .98, .8)


def plaid(v):
    a, b = v[:, 0] * 1.55, v[:, 2] * 1.55 + v[:, 1] * .9
    s = lambda q, w: smoothstep(w + .03, w - .03, np.abs((q % 1) - .5))
    c = mix(RED, RED2, s(a, .22) * .75)
    c = mix(c, RED2, s(b, .22) * .75)
    c = mix(c, GRN, s(a + .5, .09) * .9)
    c = mix(c, GRN, s(b + .5, .09) * .9)
    c = mix(c, BEI, np.maximum(s(a, .025), s(b, .025)) * .9)
    return mix(c, c * .6, noise(v, 26, 3) * .5)


def slip_sole():
    def f(p):
        d2 = sole2d(p)
        d = smax(d2, np.abs(p[:, 1] - .2) - .2, .1)
        d = smin(d, smax(np.abs(d2 + .06) - .06, np.abs(p[:, 1] - .42) - .05, .04), .05)      # кант
        g = (np.abs(((p[:, 2] * 2.2 + np.abs(p[:, 0]) * 1.2) % 1) - .5) - .32) * .3
        return smax(d, -smax(-g, p[:, 1] - .07, .03), .03)

    def c(v, n):
        top = smoothstep(.3, .4, v[:, 1]) * (sole2d(v) < -.12)
        col = mix(hexc('#2b2320'), hexc('#4a3b34'), noise(v, 8, 1))
        return mix(col, mix(hexc('#e8848c'), hexc('#c4525e'), noise(v, 5, 2)), top)
    return out(f, (-1.6, -.1, -3.1), (1.6, .62, 3.1), .042, .45, c, .2)


def slip_top():
    def vamp(p):
        q = (p - V(.03, .42, 1.15)) / V(1, 1, 1)
        return ellipsoid(q, (0, 0, 0), (1.26, 1.42, 1.85))

    def f(p):
        o = vamp(p)
        d = smax(np.abs(o + .09) - .09, -(p[:, 1] - .46), .05)
        cut = (p[:, 2] + .05) + (p[:, 1] - .46) * -.42
        d = smax(d, -cut, .06)
        return d + (noise(p, 14, 2) - .5) * .02

    def fur(p):
        o = vamp(p)
        cut = (p[:, 2] + .05) + (p[:, 1] - .46) * -.42
        d = smax(np.sqrt((o + .06) ** 2 + cut ** 2) - .27, -(p[:, 1] - .40), .1)
        return d + (noise(p, 7, 1) - .5) * .16 + (noise(p, 17, 5) - .5) * .09

    def pom(p):
        return sphere(p, (.03, 1.95, .62), .40) + (noise(p, 9, 7) - .5) * .16 + (noise(p, 22, 8) - .5) * .08
    a = out(f, (-1.5, .38, -.6), (1.5, 2.05, 3.2), .042, .45, lambda v, n: np.where((vamp(v) < -.10)[:, None], hexc('#c4525e'), V(1.0, 0.0, 1.0)), .25)
    b = out(fur, (-1.8, .2, -.9), (1.8, 2.4, 1.3), .055, .45, lambda v, n: mix(hexc('#fff6e6'), hexc('#d8c4a4'), noise(v, 12, 1) * .7), .2)
    c = out(pom, (-.6, 1.35, 0), (.65, 2.6, 1.25), .04, .5, lambda v, n: mix(hexc('#fff6e6'), hexc('#d8c4a4'), noise(v, 14, 3) * .7), .15)
    return join([a, b, c])


def slip_eye():
    def f(p):
        return ellipsoid(p, (0, 0, 0), (.36, .40, .34))
    return out(f, (-.45, -.5, -.45), (.45, .5, .45), .03, .5, lambda v, n: mix(mix(hexc('#0b0808'), hexc('#8a1408'), smoothstep(.13, .15, np.hypot(v[:, 0], v[:, 1] + .02))), V(1, 1, .96), np.maximum(smoothstep(.205, .225, np.hypot(v[:, 0], v[:, 1] + .02)), (v[:, 2] < 0).astype(float))), .1)


def slip_brow():
    def f(p):
        d = capsule(p, (-.42, -.06, 0), (.12, .06, .04), .13, .12)
        return smin(d, capsule(p, (.12, .06, .04), (.5, .0, 0), .12, .05), .06) + (noise(p, 12, 1) - .5) * .04
    return out(f, (-.65, -.3, -.25), (.65, .3, .3), .025, .5, lambda v, n: mix(hexc('#1a0f0c'), hexc('#3a221a'), noise(v, 20, 1)), .1)


# ------------------------------------------------------------------ зритель со спины (единицы комнаты)
def man():
    HAIR, SK, SH = hexc('#3a2416'), hexc('#c98d66'), hexc('#3f6a8c')

    def head(p):
        d = ellipsoid(p, (0, 0, 0), (.62, .74, .68))
        for s in (-1, 1):
            d = smin(d, ellipsoid(p, (s * .64, -.08, .02), (.12, .2, .14)), .06)
        return smin(d, capsule(p, (0, -.5, .02), (0, -1.0, .05), .34, .4), .12)

    def hair(p):
        d = ellipsoid(p, (0, .1, .06), (.68, .74, .72))
        d = smax(d, -(p[:, 1] + .30 + .5 * (p[:, 2] < 0) * np.abs(p[:, 2])), .08)
        for a, x, z in ((.3, -.12, .1), (.42, .05, -.05), (.3, .2, .12), (.24, -.3, .2)):      # вихры
            d = smin(d, capsule(p, (x, .7, z), (x * 1.8, .8 + a, z - .1), .09, .02), .08)
        return d + .035 * np.sin(p[:, 0] * 26 + np.sin(p[:, 1] * 7) * 1.4) * .5

    def body(p):
        d = ellipsoid(p, (0, -2.15, .1), (1.75, 1.15, .85))
        for s in (-1, 1):
            d = smin(d, capsule(p, (s * 1.35, -1.85, .1), (s * 1.75, -2.9, -.35), .46, .36), .25)
        return d + .012 * np.sin(p[:, 1] * 30)
    return join([out(head, (-.9, -1.4, -.85), (.9, .85, .85), .045, .45, lambda v, n: mix(SK, SK * .7, noise(v, 4, 1) * .4), .2),
                 out(hair, (-.9, -.6, -.9), (.9, 1.35, .95), .04, .45, lambda v, n: mix(HAIR, HAIR * 1.8, smoothstep(.2, .9, np.sin(v[:, 0] * 26 + np.sin(v[:, 1] * 7) * 1.4)) * .5), .15),
                 out(body, (-2.4, -3.5, -1.0), (2.4, -.9, 1.1), .075, .45, lambda v, n: mix(SH, SH * .55, ((v[:, 1] * 2.6) % 1 > .5).astype(float) * .8), .3)])


def hand():
    """Рука с пультом: палец над кнопкой, пульт смотрит в -Z."""
    SK, SH = hexc('#c98d66'), hexc('#3f6a8c')

    def f(p):
        d = capsule(p, (.05, -.2, 1.0), (0, -.12, .28), .26, .22)
        d = smin(d, ellipsoid(p, (0, -.12, .02), (.32, .2, .36)), .12)
        for i in range(4):
            z = -.24 + i * .15
            d = smin(d, capsule(p, (.26, -.16, z), (.12, -.30, z - .02), .085, .075), .04)
        return smin(d, capsule(p, (-.24, .0, .1), (-.06, .2, -.22), .1, .08), .05)
    a = out(f, (-.6, -.6, -.6), (.6, .5, 1.3), .025, .45, lambda v, n: mix(SK, SK * .7, noise(v, 6, 1) * .4), .12)
    b = out(lambda p: box(p, (0, .02, -.32), (.19, .075, .62), .05), (-.3, -.15, -1.05), (.3, .2, .4), .022, .45, lambda v, n: np.where((v[:, 1] > .075)[:, None] & ((np.abs(((v[:, 0] * 8.5 + .5) % 1) - .5) < .28) & (np.abs(((v[:, 2] * 8.0) % 1) - .5) < .28) & (np.abs(v[:, 0]) < .16))[:, None],
            np.where((v[:, 2] < -.72)[:, None], hexc('#ff3a24'), hexc('#dfe6f0')), hexc('#15181f')), .05)
    c = out(lambda p: capsule(p, (.05, -.2, 1.0), (.12, -.3, 2.4), .36, .46) + .012 * np.sin(p[:, 2] * 30), (-.6, -1, .5), (.75, .4, 3), .05, .45, lambda v, n: mix(SH, SH * .55, ((v[:, 2] * 2.6) % 1 > .5).astype(float) * .8), .15)
    return join([a, b, c])


# ------------------------------------------------------------------ реквизит каналов
def banana():
    def f(p):
        y = p[:, 1] - curve_y(p[:, 0], p[:, 2])
        d = np.full(len(p), 9.)
        for i in range(4):
            a = i * np.pi / 2 + .5
            u, w = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)])
            r, t = p[:, 0] * u[0] + p[:, 2] * u[1], p[:, 0] * w[0] + p[:, 2] * w[1]
            h = .30 * np.exp(-(r / .24) ** 2) + .05 + .06 * smoothstep(.45, .75, r)
            wd = .20 * np.sqrt(np.clip(1 - (np.clip(r, 0, .8) / .82) ** 2, 0, 1)) + .005
            d = smin(d, smax(smax(np.abs(y - h) - .045, np.abs(t) - wd, .04), smax(-r, r - .8, .02), .03), .05)
        return smin(d, capsule(np.stack([p[:, 0], y, p[:, 2]], 1), (0, .28, 0), (.06, .62, .02), .10, .06), .08)

    def c(v, n):
        y = v[:, 1] - curve_y(v[:, 0], v[:, 2])
        col = mix(hexc('#ffd21f'), hexc('#fff3bf'), smoothstep(.2, -.4, n[:, 1]))
        col = mix(col, hexc('#5a3a12'), smoothstep(.54, .62, y) + smoothstep(.62, .8, noise(v, 9, 3)) * .5)
        return col
    return out(f, (-.95, -.25, -.95), (.95, .75, .95), .022, .45, c, .1)


def bomb():
    def f(p):
        d = sphere(p, (0, .5, 0), .48)
        d = smin(d, capsule(p, (.12, .92, 0), (.17, 1.05, 0), .15, .15), .04)
        for i in range(6):
            t0, t1 = i / 6, (i + 1) / 6
            P = lambda t: (.17 + .28 * t, 1.08 + .32 * np.sin(t * 2.4), .1 * np.sin(t * 6))
            d = smin(d, capsule(p, P(t0), P(t1), .035, .035), .01)
        return d
    return out(f, (-.6, -.05, -.6), (.7, 1.55, .6), .022, .45, lambda v, n: mix(mix(hexc('#14161c'), hexc('#2b2f3a'), noise(v, 5, 1)), hexc('#d9b678'), smoothstep(1.1, 1.14, v[:, 1])), .1)


def cake():
    """Кремовый торт, летит в лицо. Центр в нуле."""
    def f(p):
        r = np.hypot(p[:, 0], p[:, 2])
        d = smax(r - .72, np.abs(p[:, 1] + .12) - .2, .05)
        d = smin(d, smax(r - .86, np.abs(p[:, 1] + .36) - .035, .02), .02)
        a = np.arctan2(p[:, 2], p[:, 0])
        for i in range(8):
            t = i * np.pi / 4
            d = smin(d, ellipsoid(p, (np.cos(t) * .54, .16, np.sin(t) * .54), (.17, .17, .17)), .05)
        d = smin(d, ellipsoid(p, (0, .16, 0), (.34, .2, .34)), .06)
        return smin(d, sphere(p, (0, .42, 0), .12), .015) + .012 * np.sin(a * 24) * (r > .6)

    def c(v, n):
        col = mix(hexc('#fff6ea'), hexc('#f3cfd6'), smoothstep(.0, .2, v[:, 1]) * .3)
        col = mix(col, hexc('#8a4a22'), (np.abs(v[:, 1] + .13) < .055).astype(float) * (np.hypot(v[:, 0], v[:, 2]) > .66))
        col = mix(col, hexc('#c9d2de'), smoothstep(-.3, -.34, v[:, 1]))
        return mix(col, hexc('#d4121c'), 1 - smoothstep(.125, .14, length(v - V(0, .42, 0))))
    return out(f, (-.95, -.45, -.95), (.95, .6, .95), .028, .45, c, .12)


def tomato():
    def f(p):
        q = p - V(0, .44, 0)
        a = np.arctan2(q[:, 2], q[:, 0])
        r = np.hypot(q[:, 0], q[:, 2]) * (1 + .035 * np.cos(a * 6))
        d = np.sqrt((r - .17) ** 2 + (q[:, 1] * 1.1) ** 2) - .35
        for i in range(5):
            t = i * 2 * np.pi / 5
            d = smin(d, capsule(p, (0, .77, 0), (np.cos(t) * .3, .80, np.sin(t) * .3), .05, .012), .02)
        return smin(d, capsule(p, (0, .75, 0), (.03, .95, 0), .035, .03), .02)
    return out(f, (-.62, .0, -.62), (.62, 1.05, .62), .024, .45, lambda v, n: mix(mix(hexc('#d9190e'), hexc('#ff4a1f'), noise(v, 3, 1)), hexc('#3f8a22'), smoothstep(.755, .775, v[:, 1] + .02 * noise(v, 8, 1))), .12)


def pin():
    def f(p):
        y = np.stack([p[:, 0], p[:, 1] - .34, p[:, 2]], 1)
        d = smax(np.hypot(y[:, 1], y[:, 2]) - .32, np.abs(p[:, 0]) - 1.75, .08)
        for s in (-1, 1):
            d = smin(d, capsule(y, (s * 1.75, 0, 0), (s * 1.95, 0, 0), .09), .02)
            d = smin(d, ellipsoid(y, (s * 2.3, 0, 0), (.42, .17, .17)), .03)
        return d
    return out(f, (-2.8, -.05, -.42), (2.8, .75, .42), .034, .45, lambda v, n: mix(mix(hexc('#d9a566'), hexc('#b87d40'), noise(v * V(.6, 6, 6), 3, 1)), hexc('#c0271a'), smoothstep(1.85, 1.92, np.abs(v[:, 0]))), .1)


def knife():
    """Поварской нож: лезвие вниз (кромка на y=0), вдоль Z, рукоять к -Z."""
    def blade(p):
        z = p[:, 2]
        top = 1.35 - .55 * smoothstep(1.2, 3.0, z) ** 2
        th = .075 * np.clip(p[:, 1] / 1.0, .06, 1)
        edge = .0 + .28 * smoothstep(1.4, 3.05, z) ** 2
        d = smax(np.abs(p[:, 0]) - th, smax(p[:, 1] - top, edge - p[:, 1], .02), .015)
        return smax(d, np.abs(z - .55) - 2.55, .03)

    def grip(p):
        d = capsule(p * V(1.35, 1, 1), (0, .98, -2.1), (0, .9, -4.3), .24, .27)
        return smin(d, box(p, (0, .85, -2.02), (.13, .42, .1), .04), .05)
    return join([out(blade, (-.16, -.05, -2.1), (.16, 1.45, 3.2), .032, .45, lambda v, n: mix(hexc('#dfe6ee'), hexc('#9aa7b6'), smoothstep(.45, .30, v[:, 1]) * .5 + .2 * noise(v * V(1, 1, .3), 9, 1)), .06),
                 out(grip, (-.36, .4, -4.7), (.36, 1.4, -1.85), .035, .45, lambda v, n: mix(mix(hexc('#2a1a14'), hexc('#5a3522'), noise(v * V(1, 6, .6), 5, 2)), hexc('#d8dde4'), (np.hypot(v[:, 1] - .94, ((v[:, 2] + 2.55) % .75) - .37) < .075).astype(float)), .1)])


JOBS = dict(slipSole=slip_sole, slipTop=slip_top, slipEye=slip_eye, slipBrow=slip_brow, man=man, hand=hand, banana=banana, bomb=bomb, cake=cake, tomato=tomato, pin=pin, knife=knife)


def run(k):
    return JOBS[k]()


if __name__ == '__main__':
    g = GLB()
    m = g.material('prop', roughnessFactor=.5)
    with ProcessPoolExecutor(4) as ex:
        for k, r in zip(JOBS, ex.map(run, JOBS)):
            g.node(root=True, name=k, mesh=g.mesh(k, [g.prim(r, m)]))
            print(f'{k:9s} верш. {len(r["v"]):5d} треуг. {len(r["t"]):5d}')
    g.save(sys.argv[1])
    print(sys.argv[1], len(g.bin) // 1024, 'КБ')
