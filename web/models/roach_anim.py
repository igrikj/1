"""Анимации таракана: позы считаются прямой/обратной кинематикой и запекаются в клипы по 30 к/с."""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
import roach_mesh as R
from sdf import rot, V

BP = R.BP
PAR = {b[0]: b[1] for b in R.BONES}
LOC = {b[0]: BP[b[0]] - (BP[b[1]] if b[1] else 0) for b in R.BONES}
HANDL = R.FORE + 0.07
pi2 = 2 * np.pi


def E(x=0, y=0, z=0):
    return rot('y', y) @ rot('x', x) @ rot('z', z)


def nrm(v):
    return v / (np.linalg.norm(v) + 1e-9)


def quat(m):
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        return np.array([(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4])
    i = int(np.argmax(np.diag(m)))
    j, k = (i + 1) % 3, (i + 2) % 3
    s = np.sqrt(max(1e-9, 1 + m[i, i] - m[j, j] - m[k, k])) * 2
    q = np.zeros(4)
    q[i], q[j], q[k], q[3] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s, (m[k, j] - m[j, k]) / s
    return q


def cyc(t, keys):
    """Периодическая гладкая кривая по ключам [(фаза, значение)]."""
    k = np.array([a for a, _ in keys] + [1.0])
    v = np.array([np.atleast_1d(b) for _, b in keys] + [np.atleast_1d(keys[0][1])], float)
    r = CubicSpline(k, v, bc_type='periodic')(t % 1.0)
    return r if len(r) > 1 else float(r[0])


def key(t, keys):
    """Одноразовая кривая без перелётов."""
    k = np.array([a for a, _ in keys], float)
    v = np.array([np.atleast_1d(b) for _, b in keys], float)
    r = PchipInterpolator(k, v)(np.clip(t, k[0], k[-1]))
    return r if len(r) > 1 else float(r[0])


class Pose:
    def __init__(self):
        self.rot = {}
        self.tr = {}
        self.sc = {}
        for s in 'LR':
            self.wing(s, 14, 16)
            self.sc['hind' + s] = V(.02, .02, .02)

    def r(self, b, x=0, y=0, z=0):
        self.rot[b] = E(x, y, z)

    def t(self, b, x=0, y=0, z=0):
        self.tr[b] = V(x, y, z)

    def world(self, b):
        chain = []
        while b:
            chain.append(b)
            b = PAR[b]
        M, p = np.eye(3), np.zeros(3)
        for c in reversed(chain):
            p = p + M @ (LOC[c] + self.tr.get(c, 0))
            M = M @ self.rot.get(c, np.eye(3))
        return M, p

    def arm(self, s, fwd=0, out=12, twist=0, elbow=10, hx=0, hz=0, yaw=0):
        k = 1 if s == 'L' else -1
        self.rot['arm' + s] = rot('y', -k * yaw) @ rot('x', -fwd) @ rot('z', k * out) @ rot('y', k * twist)
        self.rot['fore' + s] = rot('x', -elbow)
        self.rot['hand' + s] = rot('x', hx) @ rot('z', k * hz)

    def ik(self, up, lo, end, target, pole, la, lb, endrot):
        """Двухзвенная IK: таз/грудь уже поставлены."""
        M, _ = self.world(PAR[up])
        _, H = self.world(up)
        d = target - H
        L = np.linalg.norm(d)
        L2 = np.clip(L, abs(la - lb) + .02, la + lb - .004)
        dr = d / (L + 1e-9)
        a = np.arccos(np.clip((la * la + L2 * L2 - lb * lb) / (2 * la * L2), -1, 1))
        pp = nrm(pole - dr * (pole @ dr))
        knee = H + dr * la * np.cos(a) + pp * la * np.sin(a)
        T = H + dr * L2
        y = -nrm(knee - H)
        x = nrm(np.cross(y, nrm(pp - y * (pp @ y))))
        A = np.stack([x, y, np.cross(x, y)], 1)
        y2 = -nrm(T - knee)
        x2 = nrm(x - y2 * (x @ y2))
        B = np.stack([x2, y2, np.cross(x2, y2)], 1)
        self.rot[up] = M.T @ A
        self.rot[lo] = A.T @ B
        self.rot[end] = B.T @ endrot if endrot is not None else np.eye(3)

    def foot(self, s, x, y, z, pitch=0, yaw=6, knee=0.18, toe=None, pole=None):
        k = 1 if s == 'L' else -1
        self.ik('thigh' + s, 'shin' + s, 'foot' + s, V(k * x, y, z), V(k * knee, 0.0, 1.0) if pole is None else pole * V(k, 1, 1),
                R.THIGH, R.SHIN, E(pitch, k * yaw, 0))
        self.rot['toe' + s] = rot('x', -max(0, pitch) * .5 if toe is None else toe)

    def hand(self, s, x, y, z, pole, endrot=None):
        k = 1 if s == 'L' else -1
        self.ik('arm' + s, 'fore' + s, 'hand' + s, V(k * x, y, z), pole * V(k, 1, 1), R.UPPER, R.FORE, endrot)

    def wing(self, s, out, back, tip=6):
        k = 1 if s == 'L' else -1
        self.rot['wing' + s] = rot('x', back) @ rot('z', k * out) @ rot('y', -k * 8)
        self.rot['wing2' + s] = rot('x', -tip)

    def fly(self, k, flap):
        """k — раскрытие крыльев 0..1, flap — фаза взмаха -1..1"""
        for s in 'LR':
            m = 1 if s == 'L' else -1
            self.wing(s, 14 + 72 * k, 16 + 26 * k + flap * 6 * k, 6)
            self.sc['hind' + s] = V(1, 1, 1) * max(.02, k)
            self.rot['hind' + s] = rot('x', 28 + 20 * k) @ rot('z', m * (20 + k * (48 + 26 * flap))) @ rot('y', m * flap * 25 * k)


SIDES = (('L', 0.0, 1), ('R', 0.5, -1))
FOOT = [(0, (.42, .13, -20)), (.12, (.17, .112, 0)), (.25, (-.15, .115, 6)), (.36, (-.44, .20, 42)), (.5, (-.56, .52, 88)),
        (.66, (-.1, .63, 62)), (.81, (.40, .50, 12)), (.92, (.52, .27, -18))]


def run(t, P, lean=13, amp=1.0, lift=1.0, bounce=1.0, arms=True):
    c, s = np.cos(pi2 * t), np.sin(pi2 * t)
    y = cyc((t * 2) % 1, [(0, -.10), (.24, -.175), (.6, -.05), (.84, .035)]) * bounce
    P.t('hips', .02 * s, y, -.02)
    P.r('hips', lean, -13 * c * amp, 4.5 * s)
    P.r('tail', -8 + 7 * np.cos(2 * pi2 * t), 0, -6 * s)
    P.r('spine', 3 + 2 * np.cos(2 * pi2 * t), 9 * c * amp, -2 * s)
    P.r('chest', 2, 17 * c * amp, -3 * s)
    P.r('neck', -5, -6 * c * amp, 0)
    P.r('head', -lean * .75 + 3.5 * np.cos(2 * pi2 * t + .9), -6 * c * amp, 3.5 * s - 3)
    for n, o, k in SIDES:
        z, fy, pit = cyc(t + o, FOOT)
        P.foot(n, .105, .11 + (fy - .11) * lift, z * amp, pit)
        if arms:
            a = -np.cos(pi2 * (t + o))
            P.arm(n, 8 + 52 * a * amp, 34 - 6 * a, 22, 92 + 26 * a, 0, -8)
        fl = np.sin(2 * pi2 * t + o)
        P.wing(n, 17 + 3 * fl, 20 + 7 * np.cos(2 * pi2 * t), 7 + 5 * fl)


def c_run(t):
    P = Pose(); run(t, P); return P


def c_sprint(t):
    """Быстрый бег «ниндзя»: корпус вперёд, руки назад."""
    P = Pose()
    run(t, P, lean=30, amp=1.16, lift=1.1, bounce=.85, arms=False)
    c, s = np.cos(pi2 * t), np.sin(pi2 * t)
    P.r('neck', -14, -5 * c)
    for n, o, k in SIDES:
        P.arm(n, -86 + 5 * np.sin(2 * pi2 * t + o), 16 + 3 * k * s, 0, 10 + 5 * np.cos(2 * pi2 * t), -10)
        P.wing(n, 26 + 6 * np.sin(4 * pi2 * t), 40 + 6 * np.cos(4 * pi2 * t + o), 10)
    return P


def c_idle(t):
    """Стоит руки в боки, дышит, постукивает ногой."""
    P = Pose()
    b = np.sin(pi2 * t)
    sway = np.sin(pi2 * t - .6)
    P.t('hips', -.045 + .02 * sway, -.045 + .012 * b, 0)
    P.r('hips', 0, 5, -3 - 1.5 * sway)
    P.r('spine', -3 + 1.5 * b, 0, 3)
    P.r('chest', -5 - 2.5 * b, -4, 3 + sway)
    P.r('neck', 2, 0, 0)
    P.r('head', 3 - 2 * b, 7 * np.sin(pi2 * t * 1.0 + 1.2), 4 * sway - 3)
    P.r('tail', -6 + 3 * b)
    P.foot('R', .15, .11, -.03, 0, 14)
    tap = max(0, np.sin(4 * pi2 * t)) ** .7 * 20 * (1 if t < .5 else 0.0)
    P.foot('L', .2, .11, .12, 0, 20)
    P.rot['toeL'] = rot('x', -tap * 1.3)
    for n, o, k in SIDES:
        P.arm(n, -22 + 1.5 * b, 50 + 2.5 * b, -72, 104, 0, 10)
        P.wing(n, 12 + 2 * b, 14 + 2 * b)
    return P


def c_wave(t):
    """Машет рукой."""
    P = c_idle(0.0)
    k = key(t, [(0, 0), (.18, 1), (.82, 1), (1, 0)])
    w = np.sin(pi2 * t * 3.5)
    A = (-22, 50, -72, 104)
    B = (4, 104, 90, 34 + 27 * w)
    a = [x + (y - x) * k for x, y in zip(A, B)]
    P.arm('R', *a, 0, 10 * w * k, yaw=24 * k)
    P.r('chest', -5, -4 + 6 * k, 3 + 5 * k)
    P.r('head', 3 - 5 * k, -8 * k, -3 + 9 * k + 2 * w * k)
    P.t('hips', -.045 + .03 * k, -.045 + .015 * abs(w) * k, 0)
    P.foot('R', .15, .11, -.03, 0, 14)
    P.foot('L', .2, .11, .12, 0, 20)
    return P


def c_jump(t):
    """Прыжок: кулак вверх, поджал ноги, крылья жужжат, ноги к земле."""
    P = Pose()
    P.t('hips', 0, key(t, [(0, -.12), (.12, .06), (.5, .05), (.85, .02), (1, -.06)]), 0)
    P.r('hips', key(t, [(0, 18), (.15, 0), (.5, -4), (.8, 8), (1, 14)]), key(t, [(0, 0), (.3, 14), (1, 0)]), 0)
    P.r('spine', key(t, [(0, 8), (.15, -8), (.55, 3), (1, 6)]))
    P.r('chest', key(t, [(0, 10), (.15, -12), (.55, 0), (1, 4)]), key(t, [(0, 0), (.25, 16), (.7, 6), (1, 0)]))
    P.r('head', key(t, [(0, -12), (.2, -12), (.55, 6), (.85, 12), (1, 0)]), 0, key(t, [(0, 0), (.4, -8), (1, 0)]))
    P.r('tail', key(t, [(0, 0), (.3, -26), (1, 6)]))
    up = key(t, [(0, 0), (.14, 1), (.5, .92), (.9, .25), (1, 0)])
    P.arm('R', 20 - 4 * up, 24 + 108 * up, 10 + 70 * up, 95 - 82 * up)
    P.arm('L', 10 - 50 * up, 34 + 30 * up, 20, 90 - 25 * up)
    hy = 1.19 + P.tr['hips'][1]
    a = key(t, [(0, (.13, .1, 20)), (.13, (.16, -.28, 65)), (.34, (.44, -.16, 40)), (.6, (.50, .10, 10)), (.85, (.17, .3, -12)), (1, (.12, .3, -14))])
    P.foot('L', .12, a[0], a[1], a[2])
    b = key(t, [(0, (.12, -.3, 48)), (.13, (.22, -.5, 80)), (.34, (.40, -.52, 95)), (.6, (.42, -.36, 80)), (.85, (.18, -.05, 20)), (1, (.12, -.2, 14))])
    P.foot('R', .12, b[0], b[1], b[2])
    P.fly(key(t, [(0, 0), (.16, 1), (.75, 1), (1, .1)]), np.sin(pi2 * t * 7))
    return P


def c_land(t):
    P = Pose()
    run(0.0 + t * .4, P)
    k = key(t, [(0, .3), (.22, 1), (.6, .35), (1, 0)])
    P.t('hips', 0, -.08 - .3 * k, -.03)
    P.r('hips', 13 + 22 * k)
    P.r('chest', 2 + 12 * k)
    P.r('head', -10 - 14 * k)
    P.foot('L', .13 + .05 * k, .11, .2 * (1 - t) + .02, 0, knee=.4)
    P.foot('R', .13 + .05 * k, .11, -.12 * (1 - t) - .05, 8 * t, knee=.4)
    for n, o, m in SIDES:
        P.arm(n, 8 - 40 * k, 34 + 26 * k, 22, 92 - 40 * k)
        P.wing(n, 17 + 40 * k * (1 - t), 20 + 20 * k)
    return P


def c_flip(t):
    """Сальто после удара ракеткой."""
    P = Pose()
    tuck = key(t, [(0, 0), (.22, 1), (.68, 1), (.9, 0), (1, 0)])
    a = key(t, [(0, 0), (.12, -14), (.8, 350), (.9, 360), (1, 360)])
    M = rot('x', a)
    c = V(0, 1.15, 0)
    P.rot['root'] = M
    P.tr['root'] = c - M @ c
    P.t('hips', 0, -.05, 0)
    P.r('hips', 6 + 22 * tuck)
    P.r('spine', 4 + 22 * tuck)
    P.r('chest', 24 * tuck)
    P.r('head', -6 + 26 * tuck)
    M0 = P.rot.pop('root'); T0 = P.tr.pop('root')
    for n, o, k in SIDES:
        hy = np.array([.12, .13, .1 * -k]) * (1 - tuck) + np.array([.15, .62, .28]) * tuck
        P.foot(n, hy[0], hy[1], hy[2], 20 + 40 * tuck, knee=.35)
        P.arm(n, 58 * tuck, 22 + (88 if t < .5 else 50) * (1 - tuck), -20 * tuck + 80 * (1 - tuck), 26 + 84 * tuck)
    P.fly(.25 + .5 * (1 - tuck), np.sin(pi2 * t * 6))
    P.rot['root'], P.tr['root'] = M0, T0
    return P


def c_duck(t):
    """Пригнулся — и помчал на четвереньках, как настоящий таракан."""
    P = Pose()
    b = np.sin(2 * pi2 * t)
    P.t('hips', .03 * np.sin(pi2 * t), -.70 + .02 * b, -.42)
    P.r('hips', 66 + 2 * b, 6 * np.sin(pi2 * t), 5 * np.cos(pi2 * t))
    P.r('spine', 10, 0, -5 * np.cos(pi2 * t))
    P.r('chest', 8, -8 * np.sin(pi2 * t))
    P.r('neck', -30)
    P.r('head', -48 + 2 * b, 5 * np.sin(pi2 * t), 0)
    P.r('tail', -34 + 6 * b)
    for n, o, k in SIDES:
        q = (t + o) % 1
        f = cyc(q, [(0, (.30, .11)), (.25, (0, .10)), (.5, (-.30, .12)), (.75, (0, .30))])
        P.foot(n, .40, f[1], -.42 + f[0] * .8, 30 if q > .5 else 6, 30, pole=V(1.0, .7, .35))
        h = cyc(q + .5, [(0, (.28, .07)), (.25, (0, .06)), (.5, (-.28, .08)), (.75, (0, .28))])
        P.hand(n, .50, h[1] + .06, .42 + h[0] * .8, V(1.0, .55, -.6))
        P.wing(n, 11 + 3 * b, 9 + 4 * np.sin(4 * pi2 * t + o), 4)
    return P


def c_teeter(t):
    """У самого края: мельница руками, мелкие шажки."""
    P = Pose()
    run(t * 2 % 1, P, lean=-8, amp=.55, lift=.5, bounce=.5, arms=False)
    s, c = np.sin(pi2 * t), np.cos(pi2 * t)
    P.r('spine', -4, 0, 9 * s)
    P.r('chest', -8, 14 * c, 8 * s)
    P.r('head', 10, -10 * c, -14 * s)
    for n, o, k in SIDES:
        a = 360 * (t + o)
        P.arm(n, 90 - a, 62, 0, 18 + 14 * np.sin(np.radians(a)))
        P.wing(n, 40 + 14 * np.sin(4 * pi2 * t), 30)
    return P


def c_hit(t):
    """Врезался: отбросило, раскинуло звездой."""
    P = Pose()
    k = key(t, [(0, 0), (.12, 1), (1, .92)])
    e = key(t, [(0, 0), (.3, 1), (.55, .85), (1, 1)])
    P.t('hips', 0, -.05 * k, -.12 * k)
    P.r('hips', -22 * k)
    P.r('spine', key(t, [(0, 0), (.12, 26), (.4, -10), (1, -12)]))
    P.r('chest', key(t, [(0, 0), (.12, 24), (.4, -14), (1, -16)]))
    P.r('neck', key(t, [(0, 0), (.1, 30), (.35, -20), (1, -10)]))
    P.r('head', key(t, [(0, 0), (.1, 26), (.35, -26), (1, -12)]), 10 * np.sin(pi2 * t * 2) * k, 12 * np.sin(pi2 * t * 1.5) * k)
    w = np.sin(pi2 * t * 3)
    for n, o, m in SIDES:
        P.arm(n, 30 * (1 - e) + 14 * w * m, 40 + 62 * e, 0, 60 * (1 - e) + 14 + 10 * w)
        P.foot(n, .16 + .42 * e, .2 + .14 * e + .04 * w * m, .28 * k + .12 * e, -20 * k, 20, knee=.5)
    P.fly(.55 * e, np.sin(pi2 * t * 5))
    return P


def c_fall(t):
    """Летит вниз: крутит педали, машет руками, крылышки не спасают."""
    P = Pose()
    s, c = np.sin(pi2 * t), np.cos(pi2 * t)
    P.t('hips', 0, 0, 0)
    P.r('hips', -12, 10 * s, 6 * c)
    P.r('chest', -12, -14 * s, 6 * s)
    P.r('head', 14, 12 * s, 8 * c)
    for n, o, k in SIDES:
        a = pi2 * (t + o)
        P.foot(n, .2, .42 + .2 * np.sin(a), .12 + .34 * np.cos(a), 20 + 25 * np.sin(a), knee=.3)
        P.arm(n, 26 * np.sin(a), 112 + 30 * np.cos(a), 90, 30 + 24 * np.sin(a))
    P.fly(.9, np.sin(pi2 * t * 4))
    return P


def c_sticky(t):
    """В жвачке: с усилием выдирает ноги."""
    P = Pose()
    c, s = np.cos(pi2 * t), np.sin(pi2 * t)
    P.t('hips', .05 * s, -.16 + .05 * np.cos(2 * pi2 * t), .06)
    P.r('hips', 26, -12 * c, 7 * s)
    P.r('spine', 10, 6 * c)
    P.r('chest', 6, 20 * c, -5 * s)
    P.r('neck', -8)
    P.r('head', -16 + 7 * np.cos(2 * pi2 * t), -8 * c, 7 * s)
    for n, o, k in SIDES:
        z, y, p = cyc(t + o, [(0, (.34, .12, -10)), (.2, (.12, .11, 0)), (.45, (-.2, .12, 14)), (.62, (-.3, .24, 60)), (.8, (.0, .58, 40)), (.92, (.36, .40, -8))])
        P.foot(n, .14, y, z, p, knee=.3)
        a = -np.cos(pi2 * (t + o))
        P.arm(n, 16 + 62 * a, 30, 20, 100 + 20 * a)
    return P


def c_slip(t):
    """На мокром: ноги разъезжаются, руки ловят баланс."""
    P = Pose()
    s, c = np.sin(pi2 * t), np.cos(pi2 * t)
    P.t('hips', .05 * s, -.2 + .03 * np.cos(2 * pi2 * t), -.1)
    P.r('hips', -10 + 5 * c, 12 * s, 8 * s)
    P.r('spine', 14 - 6 * c, 0, -8 * s)
    P.r('chest', 8 - 8 * c, -12 * s, -8 * s)
    P.r('head', 6 * c, 10 * s, 10 * s)
    for n, o, k in SIDES:
        a = pi2 * (t + o)
        P.foot(n, .2 + .05 * np.sin(a), .12 + .1 * max(0, -np.sin(a)), .1 + .44 * np.cos(a), -8 + 14 * np.sin(a), 10, knee=.4)
        P.arm(n, 60 + 55 * np.sin(a + 1), 66 + 20 * np.cos(a), 0, 26 + 16 * np.sin(a))
        P.wing(n, 36 + 14 * np.sin(2 * a), 26)
    return P


def c_dance(t):
    """Победный танец."""
    P = Pose()
    b = abs(np.sin(2 * pi2 * t))
    s = np.sin(pi2 * t)
    sg = np.tanh(3.5 * s)
    P.t('hips', .1 * sg, -.05 - .13 * (1 - b), 0)
    P.r('hips', 0, 10 * sg, -9 * sg)
    P.r('spine', 2, -6 * sg, 8 * sg)
    P.r('chest', -5 + 5 * b, -8 * sg, 8 * sg)
    P.r('head', -4 + 9 * (1 - b), -10 * sg, -11 * sg)
    P.r('tail', -10 * b, 0, 16 * sg)
    for n, o, k in SIDES:
        up = .5 + .5 * sg * k
        pump = np.sin(4 * pi2 * t) * 12
        P.foot(n, .2, .11 + .2 * max(0, -sg * k) * b, .04, 24 * max(0, -sg * k) * b, 18, knee=.5)
        P.arm(n, 22 - 6 * up, 40 + 76 * up + pump * up, -35 + 125 * up, 100 - 52 * up)
        P.wing(n, 24 + 20 * b, 22 + 10 * b)
    return P


def c_tired(t):
    """Отдышка: руки на колени, спина ходит ходуном."""
    P = Pose()
    b = np.sin(pi2 * t)
    P.t('hips', 0, -.2 + .012 * b, -.18)
    P.r('hips', 38 + 1.5 * b)
    P.r('spine', 12 - 3 * b)
    P.r('chest', 8 - 5 * b)
    P.r('neck', -14)
    P.r('head', -26 + 6 * b, 4 * np.sin(pi2 * t + 1), 5 * np.sin(pi2 * t + 2))
    P.r('tail', -20)
    for n, o, k in SIDES:
        P.foot(n, .2, .11, -.02 + .03 * k, 0, 14, knee=.35)
        _, kn = P.world('shin' + n)
        P.hand(n, abs(kn[0]) + .03, kn[1] + .1, kn[2] + .05, V(1.0, .1, -.4))
        P.wing(n, 14 + 2 * b, 6 + 2 * b)
    return P


CLIPS = [('run', c_run, .5, 1), ('sprint', c_sprint, .4, 1), ('idle', c_idle, 2.6, 1), ('wave', c_wave, 1.7, 0), ('jump', c_jump, .75, 0),
         ('land', c_land, .3, 0), ('flip', c_flip, .95, 0), ('duck', c_duck, .32, 1), ('teeter', c_teeter, .7, 1), ('hit', c_hit, .9, 0),
         ('fall', c_fall, .55, 1), ('sticky', c_sticky, .8, 1), ('slip', c_slip, .5, 1), ('dance', c_dance, 1.0, 1), ('tired', c_tired, 1.3, 1)]


def add(g, idx):
    skip = ('ant', 'eye', 'lid', 'brow')
    bones = [b[0] for b in R.BONES if not b[0].startswith(skip)]
    for name, fn, dur, loop in CLIPS:
        n = max(8, int(round(dur * (40 if dur < .9 else 30))))
        ts = np.linspace(0, 1, n + 1)
        ps = [fn(t if not (loop and t == 1) else 0.0) for t in ts]
        tr = []
        for b in bones:
            q = np.array([quat(p.rot.get(b, np.eye(3))) for p in ps])
            for i in range(1, len(q)):
                if q[i] @ q[i - 1] < 0:
                    q[i] = -q[i]
            tr.append((idx[b], 'rotation', q))
            if b in ('root', 'hips'):
                tr.append((idx[b], 'translation', np.array([LOC[b] + p.tr.get(b, np.zeros(3)) for p in ps])))
            if b.startswith('hind'):
                tr.append((idx[b], 'scale', np.array([p.sc[b] for p in ps])))
        g.animation(name, ts * dur, tr)
    print('анимации:', ', '.join(c[0] for c in CLIPS))
