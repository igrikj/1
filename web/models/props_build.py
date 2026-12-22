"""Препятствия и бонусы. Стоят на y=0, «вперёд» — +Z. Масштаб — единицы игры (радиус мяча = 3)."""
import sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from sdf import *
from glb import GLB


def out(f, lo, hi, res, keep, col, aod=0.15, aop=1.1):
    v, n, t = mesh(f, lo, hi, res, keep)
    a = ao(f, v, n, aod, power=aop)
    return dict(v=v, n=n, t=t, c=np.concatenate([np.clip(col(v, n), 0, 1) * np.ones((len(v), 3)), a[:, None]], 1))


def pebble():
    pl = np.random.default_rng(4).normal(size=(16, 3))
    pl /= np.linalg.norm(pl, axis=1)[:, None]

    def f(p):
        q = p - V(0, 0.2, 0)
        d = ellipsoid(q, (0, 0, 0), (0.40, 0.29, 0.34))
        for i, m in enumerate(pl):
            d = smax(d, q @ m - (0.27 + 0.012 * (i % 5)), 0.09)
        q2 = p - V(0.33, 0.1, 0.17)
        d = smin(d, ellipsoid(q2, (0, 0, 0), (0.14, 0.12, 0.13)), 0.03)
        return d + (noise(p, 9, 1) - .5) * 0.02
    def col(v, n):
        c = mix(hexc('#8d8f98'), hexc('#c9c4ba'), noise(v, 6, 3))
        c = mix(c, hexc('#5c5f6b'), smoothstep(.55, .8, noise(v, 11, 4)) * .7)
        c = mix(c, hexc('#f3ede0'), (1 - smoothstep(0.0, 0.035, np.abs(v @ V(.5, .75, -.4) - .16 + noise(v, 7, 9) * .04))) * .85)   # кварцевая жилка
        return mix(c, hexc('#6f9a2a'), smoothstep(.1, -.05, v[:, 1] - .06) * .5)
    return out(f, (-.6, -.12, -.55), (.6, .65, .55), 0.02, .5, col)


def twig():
    RB = 4.5
    X = np.linspace(-1.15, 1.15, 9)
    rng = np.random.default_rng(7)
    pts = [V(x, np.sqrt(RB ** 2 - x ** 2) - RB + 0.13 + rng.uniform(-.015, .03), rng.uniform(-.05, .05)) for x in X]

    def bark(p):
        d = np.full(len(p), 9.)
        for i in range(8):
            r0, r1 = 0.125 - .006 * i, 0.125 - .006 * (i + 1)
            d = smin(d, capsule(p, pts[i], pts[i + 1], r0, r1), 0.03)
        d = smin(d, capsule(p, pts[2], pts[2] + V(-.16, .38, .06), .06, .035), 0.05)
        d = smin(d, capsule(p, pts[2] + V(-.16, .38, .06), pts[2] + V(-.1, .55, .1), .035, .018), 0.03)
        d = smin(d, capsule(p, pts[6], pts[6] + V(.2, .22, -.14), .055, .025), 0.05)
        for i in (1, 4, 7):
            d = smin(d, sphere(p, pts[i] + V(0, .05, .05), .095), .05)
        a = np.arctan2(p[:, 1] - .05, p[:, 2])
        return d + 0.010 * np.sin(a * 9 + noise(p, 3, 2) * 6) * (0.5 + noise(p, 6, 5))

    def leafs(p):
        d = np.full(len(p), 9.)
        for c, ax, rz in ((pts[2] + V(.02, .62, .12), (.17, .035, .1), 35), (pts[6] + V(.36, .3, -.14), (.19, .035, .11), 25)):
            q = (p - c) @ rot('z', rz)
            d = np.minimum(d, ellipsoid(q + V(0, .5, 0) * (q[:, :1] ** 2), (0, 0, 0), ax))
        return d

    def cb(v, n):
        c = mix(hexc('#6b4426'), hexc('#a87a4a'), noise(v * V(1, 3, 3), 7, 1))
        c = mix(c, hexc('#3e2412'), smoothstep(.5, .8, noise(v * V(1, 4, 4), 10, 2)) * .7)
        return mix(c, hexc('#e2c08a'), smoothstep(1.17, 1.22, np.abs(v[:, 0])))
    a = out(bark, (-1.4, -.4, -.32), (1.4, .9, .32), 0.022, .5, cb)
    b = out(leafs, (-1, .1, -.4), (1.4, 1.1, .5), 0.015, .5, lambda v, n: mix(hexc('#4f9a1c'), hexc('#a5d93a'), noise(v, 8, 3)))
    return join([a, b])


def join(ms):
    o = np.cumsum([0] + [len(m['v']) for m in ms])
    return {k: np.concatenate([m[k] + (o[i] if k == 't' else 0) for i, m in enumerate(ms)]) for k in ms[0]}


def bug_body():
    def shell(p):
        d = ellipsoid(p, (0, .19, -.04), (.33, .29, .38))
        d = smax(d, -(p[:, 1] - .1), .03)
        g = np.abs(p[:, 0]) - .008 - .05 * smoothstep(0.0, -.4, p[:, 2])
        return smax(d, -smax(g, -(p[:, 1] - .15), .01) , .02)

    def cs(v, n):
        c = mix(hexc('#e3170c'), hexc('#ff4a1a'), smoothstep(.2, .5, v[:, 1]))
        for x, y, z, r in ((.17, .36, .1, .075), (.2, .37, -.16, .085), (.07, .47, -.02, .055), (.27, .22, -.02, .06), (.1, .37, -.31, .06)):
            for s in (-1, 1):
                c = mix(c, hexc('#120a0a'), 1 - smoothstep(r - .012, r + .006, length(v - V(s * x, y, z))))
        return mix(c, hexc('#1a0c0a'), 1 - smoothstep(.02, .035, np.abs(v[:, 0]) - .05 * smoothstep(0, -.4, v[:, 2])))

    def black(p):
        d = ellipsoid(p, (0, .12, -.04), (.28, .1, .34))
        d = smin(d, ellipsoid(p, (0, .2, .30), (.21, .17, .15)), .05)
        d = smin(d, ellipsoid(p, (0, .2, .42), (.155, .14, .11)), .04)
        for s in (-1, 1):
            d = smin(d, capsule(p, (s * .07, .3, .44), (s * .14, .45, .52), .014, .012), .02)
            d = smin(d, sphere(p, (s * .145, .465, .53), .028), .01)
        return d

    def cbk(v, n):
        c = hexc('#1b1420') * np.ones((len(v), 3))
        for s in (-1, 1):
            c = mix(c, hexc('#f5efe2'), 1 - smoothstep(.06, .072, length(v - V(s * .15, .29, .33))))
        return c

    def eyes(p):
        return np.minimum(sphere(p, (.075, .25, .475), .062), sphere(p, (-.075, .25, .475), .062))

    def ce(v, n):
        c = np.ones((len(v), 3)) * .95
        for s in (-1, 1):
            c = mix(c, hexc('#0a0508'), 1 - smoothstep(.030, .036, length(v - V(s * .066, .245, .536))))
        return c
    return join([out(shell, (-.4, 0, -.5), (.4, .55, .42), .016, .3, cs), out(black, (-.35, -.05, -.45), (.35, .55, .62), .016, .3, cbk),
                 out(eyes, (-.16, .16, .39), (.16, .33, .56), .009, .6, ce, .02)])


def bug_legs(k):
    def f(p):
        d = np.full(len(p), 9.)
        for i in range(3):
            s = 1 if (i + k) % 2 == 0 else -1
            z = .2 - i * .19
            a, b, c = V(s * .2, .12, z), V(s * .37, .17, z * 1.2), V(s * .44, .015, z * 1.35)
            d = np.minimum(d, smin(capsule(p, a, b, .034, .028), capsule(p, b, c, .028, .02), .02))
        return d
    return out(f, (-.55, -.05, -.42), (.55, .28, .42), .013, .5, lambda v, n: hexc('#1b1420'), .05)


def fly_body():
    """Толстая сердитая муха. Центр в начале координат, смотрит в +Z."""
    def body(p):
        d = ellipsoid(p, (0, 0, 0), (.24, .22, .25))
        d = smin(d, ellipsoid(p, (0, -.06, -.33), (.23, .21, .3)), .05)
        for i in range(3):
            d = smax(d, -(np.abs(p[:, 2] + .26 + i * .11) - .006) , .02) if False else d
        d = smin(d, ellipsoid(p, (0, .02, .27), (.19, .18, .15)), .04)
        d = smin(d, capsule(p, (0, -.1, .36), (0, -.24, .45), .045, .03), .03)
        d = smin(d, sphere(p, (0, -.26, .46), .05), .02)
        for s in (-1, 1):
            for i in range(3):
                z = .12 - i * .13
                d = smin(d, capsule(p, (s * .14, -.14, z), (s * .27, -.3, z - .02), .026, .02), .02)
                d = smin(d, capsule(p, (s * .27, -.3, z - .02), (s * .22, -.45, z - .08), .02, .012), .01)
        return d

    def cb(v, n):
        c = mix(hexc('#1c2b3f'), hexc('#1f7a78'), smoothstep(-.1, -.5, v[:, 2]) * smoothstep(-.4, .8, n[:, 1]))
        c = mix(c, hexc('#7a2f9a'), smoothstep(.3, .9, np.abs(n[:, 0])) * smoothstep(-.1, -.4, v[:, 2]) * .5)
        st = np.abs(((v[:, 2] + .26) / .115 + 40) % 1 - .5)
        c = mix(c, hexc('#0c1018'), (1 - smoothstep(.05, .16, st)) * (v[:, 2] < -.2) * .85)
        c = mix(c, hexc('#0c1018'), (1 - smoothstep(.012, .03, np.abs(np.abs(v[:, 0]) - .08))) * (np.abs(v[:, 2]) < .2) * (n[:, 1] > .3) * .8)
        return c

    def eyes(p):
        return np.minimum(ellipsoid(p, (.135, .075, .31), (.125, .15, .125)), ellipsoid(p, (-.135, .075, .31), (.125, .15, .125)))

    def ce(v, n):
        g = np.sin(v[:, 0] * 90) * np.sin(v[:, 1] * 90)
        return mix(hexc('#c4160c'), hexc('#ff5a26'), .5 + .3 * g + .3 * n[:, 1])

    def brow(p):
        return np.minimum(capsule(p, (.04, .175, .43), (.22, .255, .37), .028, .02), capsule(p, (-.04, .175, .43), (-.22, .255, .37), .028, .02))
    return join([out(body, (-.4, -.55, -.75), (.4, .35, .6), .018, .5, cb), out(eyes, (-.3, -.12, .15), (.3, .27, .47), .015, .5, ce),
                 out(brow, (-.3, .1, .3), (.3, .32, .5), .012, .5, lambda v, n: hexc('#0b0d14'))])


def fly_wing():
    u, w = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(0, 1, 13))
    pr = np.sin(np.pi * w ** .7) ** .6 * .24 * (1 - .2 * u)
    v = np.stack([w * .78, .02 * np.sin(w * 3), -u * pr - .12 * w], -1).reshape(-1, 3)
    n = np.tile(V(0, 1, 0), (len(v), 1))
    i, j = np.meshgrid(np.arange(12), np.arange(8), indexing='ij')
    a = (i * 9 + j).reshape(-1)
    t = np.concatenate([np.stack([a, a + 1, a + 9], 1), np.stack([a + 1, a + 10, a + 9], 1)])
    return dict(v=v, n=n, t=t, c=np.ones((len(v), 4)), uv=np.stack([u.reshape(-1), w.reshape(-1)], 1))


def gum():
    r = np.random.default_rng(3)
    blobs = [(0, 0, .42, .13), (.32, .12, .26, .1), (-.3, .16, .28, .1), (-.18, -.26, .28, .1), (.24, -.24, .24, .085), (.5, -.1, .14, .06), (-.52, -.05, .13, .06)]

    def f(p):
        d = np.full(len(p), 9.)
        for x, z, a, h in blobs:
            y = np.sqrt(20.25 - x * x - z * z) - 4.5
            d = smin(d, ellipsoid(p, (x, y + .02, z), (a, h, a)), .1)
        d = smin(d, capsule(p, (.05, .08, 0), (.0, .34, .02), .09, .035), .09)
        d = smin(d, sphere(p, (0, .37, .02), .05), .05)
        d = smin(d, capsule(p, (-.22, .05, .1), (-.26, .2, .12), .06, .025), .07)
        g = np.sin(p[:, 0] * 26 + 2) * np.sin(p[:, 2] * 5) * .006
        return d + g
    return out(f, (-.8, -.25, -.65), (.8, .5, .65), .021, .5, lambda v, n: mix(hexc('#ff5fa2'), hexc('#ffa3cf'), smoothstep(.0, .35, v[:, 1]) * .8 + .3 * noise(v, 6, 1)), .1)


def crumb():
    r = np.random.default_rng(11)
    pl = r.normal(size=(9, 3)); pl /= np.linalg.norm(pl, axis=1)[:, None]
    chips = [V(.1, .1, .1), V(-.12, .06, .08), V(.02, -.08, -.14), V(-.06, .14, -.06), V(.13, -.06, -.04), V(0, -.02, .165)]

    def dough(p):
        d = length(p) - .2
        for i, m in enumerate(pl):
            d = smax(d, p @ m - (.13 + .008 * (i % 4)), .04)
        return d + (noise(p, 22, 1) - .5) * .035

    def ch(p):
        d = np.full(len(p), 9.)
        for c in chips:
            d = np.minimum(d, sphere(p, c * .98, .042))
        return d
    return join([out(dough, (-.25,) * 3, (.25,) * 3, .013, .22, lambda v, n: mix(hexc('#e09a3a'), hexc('#ffd27a'), noise(v, 14, 2)), .05),
                 out(ch, (-.25,) * 3, (.25,) * 3, .013, .5, lambda v, n: hexc('#4a1f0c'), .03)])


JOBS = dict(pebble=(pebble,), twig=(twig,), bug=(bug_body,), bugLegsA=(bug_legs, 0), bugLegsB=(bug_legs, 1), fly=(fly_body,), flyWing=(fly_wing,), gum=(gum,), crumb=(crumb,))


def run(k):
    return JOBS[k][0](*JOBS[k][1:])


if __name__ == '__main__':
    g = GLB()
    m = g.material('prop', roughnessFactor=.5)
    with ProcessPoolExecutor(4) as ex:
        for k, r in zip(JOBS, ex.map(run, JOBS)):
            g.node(root=True, name=k, mesh=g.mesh(k, [g.prim(r, m)]))
            print(f'{k:9s} верш. {len(r["v"]):5d} треуг. {len(r["t"]):5d}')
    g.save(sys.argv[1])
    print(sys.argv[1], len(g.bin) // 1024, 'КБ')
