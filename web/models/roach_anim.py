"""Анимации таракана: позы считаются прямой/обратной кинематикой и запекаются в клипы по 30 к/с."""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
import roach_mesh as R
from sdf import rot, V

BP = R.BP
PAR = {b[0]: b[1] for b in R.BONES}
LOC = {b[0]: BP[b[0]] - (BP[b[1]] if b[1] else 0) for b in R.BONES}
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
        self.rot, self.tr, self.sc = {}, {}, {}
        self.fly(0, 0)
        for s in 'LR':
            self.arm(s)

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

    def arm(self, s, out=150, bend=10, back=0, blow=0, twist=0, hx=0, hz=0):
        """out: 0 — вниз, 180 — вверх; bend — изгиб предплечья к голове; back/blow — назад по ветру (плечо/предплечье)."""
        k = 1 if s == 'L' else -1
        self.rot['arm' + s] = rot('x', -back) @ rot('z', k * out) @ rot('y', k * twist)
        self.rot['fore' + s] = rot('z', k * bend) @ rot('x', blow)
        self.rot['hand' + s] = rot('z', k * hz) @ rot('x', hx)

    def ik(self, up, lo, end, target, pole, la, lb, endrot):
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

    def foot(self, s, x, y, z, pitch=0, yaw=8, knee=0.25, toe=None):
        k = 1 if s == 'L' else -1
        self.ik('thigh' + s, 'shin' + s, 'foot' + s, V(k * x, y, z), V(k * knee, 0.25, 1.0), R.THIGH, R.SHIN, E(pitch, k * yaw, 0))
        self.rot['toe' + s] = rot('x', -max(0, pitch) * .5 if toe is None else toe)

    def hand(self, s, x, y, z, pole, endrot=None):
        k = 1 if s == 'L' else -1
        self.ik('arm' + s, 'fore' + s, 'hand' + s, V(k * x, y, z), pole * V(k, 1, 1), R.UPPER, R.FORE, endrot)

    def fly(self, k, flap):
        """Надкрылья распахиваются, под ними жужжат прозрачные крылья. k 0..1, flap -1..1"""
        for s in 'LR':
            m = 1 if s == 'L' else -1
            self.rot['wing' + s] = rot('z', m * 62 * k) @ rot('x', 34 * k + 5 * k * flap)
            self.sc['hind' + s] = V(1, 1, 1) * max(.02, k)
            self.rot['hind' + s] = rot('x', 30 + 8 * k) @ rot('z', m * (24 + k * (56 + 24 * flap))) @ rot('y', m * flap * 25 * k)


SIDES = (('L', 0.0, 1), ('R', 0.5, -1))
# ступня за цикл: z, y, наклон. Ноги выбрасывает вперёд — видно подошву
FOOT = [(0, (.32, .13, -24)), (.12, (.14, .122, 0)), (.25, (-.10, .122, 6)), (.36, (-.27, .19, 40)), (.5, (-.33, .40, 80)),
        (.66, (.04, .50, 34)), (.80, (.44, .54, -30)), (.92, (.47, .32, -40))]


def wind_arms(P, t, k=1.0, amp=1.0, base=150):
    """Лапы подняты и треплются на ветру: волна бежит от плеча к ладошке."""
    for n, o, m in SIDES:
        a = pi2 * (t + o * .7)
        P.arm(n, base + 9 * amp * np.sin(a) + 4 * amp * np.sin(2 * a + 1), 13 + 13 * amp * np.sin(a - 1.1), -14 * k + 8 * amp * np.cos(a), 24 * k + 15 * amp * np.cos(a - 1.2),
              0, 14 * k + 16 * amp * np.cos(a - 2.2), 12 * amp * np.sin(a - 2.0))


def run(t, P, lean=18, amp=1.0, lift=1.0, bounce=1.0, arms=1.0, blow=1.0):
    """Бежит, отклонившись назад: корпус сдувает, ноги убегают вперёд."""
    c, s = np.cos(pi2 * t), np.sin(pi2 * t)
    c2, s2 = np.cos(2 * pi2 * t), np.sin(2 * pi2 * t)
    y = cyc((t * 2) % 1, [(0, -.075), (.24, -.14), (.6, -.03), (.84, .045)]) * bounce
    P.t('hips', .035 * s, y, .06 + lean * .003)
    P.r('hips', -lean * .75, -10 * c * amp, 5.5 * s)
    P.r('spine', -lean * .28 + 3 * c2, 7 * c * amp, -4 * s)
    P.r('chest', -lean * .12 + 3 * s2, 6 * c * amp, -4 * s)
    P.r('head', lean * .10 - 4 * c2, 3 * c * amp, -2.5 * s + 2 * s2)
    P.r('shellTip', 6 * s2)
    for n, o, k in SIDES:
        z, fy, pit = cyc(t + o, FOOT)
        P.foot(n, .165, .12 + (fy - .12) * lift, z * amp + .02, pit)
    if arms:
        wind_arms(P, t, blow, arms)


def c_run(t):
    P = Pose(); run(t, P); return P


def c_sprint(t):
    """Очень быстро: сдувает сильнее, лапы полощутся как флаги."""
    P = Pose()
    run(t, P, lean=26, amp=1.12, lift=1.12, bounce=.85, arms=1.5, blow=1.9)
    P.fly(.06 + .05 * np.sin(4 * pi2 * t), 0)
    return P


def c_idle(t):
    """Ждёт удара: коленки дрожат, лапы прижаты к щекам, косится назад."""
    P = Pose()
    b, q = np.sin(pi2 * t), np.sin(pi2 * t * 14)
    P.t('hips', .012 * q, -.075 + .012 * b, 0)
    P.r('hips', 3, 0, 1.2 * q)
    P.r('spine', 3 + 2 * b, 0, -1.5 * q)
    P.r('chest', 2 + 2 * b, 8 * np.sin(pi2 * t), 0)
    P.r('head', 3 * b, 10 * np.sin(pi2 * t), 2.5 * np.sin(pi2 * t + 1))
    for n, o, k in SIDES:
        P.foot(n, .2, .12, .02, 0, 4, knee=-.25 + .10 * q * k)
        P.hand(n, .40, 1.86 - .075 + .02 * b + .006 * q, .46, V(1.0, -.5, .5))
    return P


def c_peek(t):
    """Обернулся на ракетку: ужас, лапы вверх."""
    P = Pose()
    k = key(t, [(0, 0), (.22, 1), (.85, 1), (1, .8)])
    q = np.sin(pi2 * t * 11)
    run(t * 3 % 1, P, lean=4, amp=.35, lift=.3, bounce=.4, arms=0)
    P.r('spine', -4 * k, 26 * k, 3 * q * k)
    P.r('chest', -6 * k, 34 * k, 0)
    P.r('head', -6 * k, 30 * k, -8 * k + 2 * q)
    for n, o, m in SIDES:
        P.arm(n, 40 + 118 * k + 7 * q * m * k, 12 + 8 * q * k, 10 * m * k, 10)
    return P


def c_jump(t):
    """Прыжок: поджал ноги, лапы вверх, надкрылья распахнуты."""
    P = Pose()
    tuck = key(t, [(0, 0), (.16, .25), (.38, 1), (.66, 1), (.9, .1), (1, 0)])
    P.t('hips', 0, key(t, [(0, -.14), (.12, .06), (.85, .02), (1, -.06)]), .05)
    P.r('hips', key(t, [(0, 6), (.15, -10), (.5, -22), (.85, -12), (1, -6)]))
    P.r('spine', key(t, [(0, 12), (.15, -8), (.5, 8), (1, 2)]))
    P.r('chest', key(t, [(0, 8), (.15, -8), (.5, 6), (1, 0)]))
    P.r('head', key(t, [(0, 4), (.2, -10), (.6, 12), (1, 2)]), 0, key(t, [(0, 0), (.4, -6), (1, 0)]))
    for n, o, k in SIDES:
        a = pi2 * t * 2.2 + k
        P.foot(n, .17 + .10 * tuck, .12 + .10 * (1 - tuck) * np.sin(np.pi * t) + .52 * tuck, .05 + .40 * tuck, 24 * (1 - tuck) * (t < .3) - 34 * tuck, knee=.45)
        P.arm(n, key(t, [(0, 118), (.14, 164), (.55, 142), (1, 134)]) + 7 * np.sin(a), 10 + 10 * np.sin(a + 1), -8, 10 + 14 * np.cos(a))
    P.fly(key(t, [(0, 0), (.16, 1), (.75, 1), (1, .1)]), np.sin(pi2 * t * 7))
    return P


def c_land(t):
    P = Pose()
    run(.05 + t * .4, P, arms=0)
    k = key(t, [(0, .3), (.22, 1), (.6, .35), (1, 0)])
    P.t('hips', 0, -.07 - .24 * k, .06)
    P.r('hips', -10 + 14 * k)
    P.r('spine', -4 + 14 * k)
    P.r('chest', 10 * k)
    P.r('head', -10 * k)
    P.foot('L', .2 + .06 * k, .12, .16 * (1 - t) + .02, 0, knee=.6)
    P.foot('R', .2 + .06 * k, .12, -.08 * (1 - t), 8 * t, knee=.6)
    for n, o, m in SIDES:
        P.arm(n, 150 - 46 * k, 13 - 26 * k, -10, 14)
    P.fly(.5 * k * (1 - t), 0)
    return P


def c_flip(t):
    """Сальто после удара."""
    P = Pose()
    tuck = key(t, [(0, 0), (.22, 1), (.68, 1), (.9, 0), (1, 0)])
    a = key(t, [(0, 0), (.12, 10), (.8, -352), (.9, -360), (1, -360)])
    P.r('hips', -4 + 10 * tuck)
    P.r('spine', 14 * tuck)
    P.r('chest', 12 * tuck)
    P.r('head', 10 * tuck)
    for n, o, k in SIDES:
        P.foot(n, .18 + .08 * tuck, .14 + .56 * tuck, .04 + .38 * tuck, 20 * (1 - tuck) - 20 * tuck, knee=.45)
        P.arm(n, 156 - 34 * tuck, 10 + 20 * tuck, 46 * tuck, 10 - 60 * tuck)
    P.fly(.25 + .6 * (1 - tuck), np.sin(pi2 * t * 6))
    M, c = rot('x', a), V(0, 1.4, 0)
    P.rot['root'], P.tr['root'] = M, c - M @ c
    return P


def c_duck(t):
    """Лимбо: сдуло почти до горизонтали, бежит на полусогнутых, лицо к зрителю."""
    P = Pose()
    c, s, s2 = np.cos(pi2 * t), np.sin(pi2 * t), np.sin(2 * pi2 * t)
    P.t('hips', .04 * s, -.40 + .02 * s2, .12)
    P.r('hips', -66 + 2 * s2, 5 * c, 5 * s)
    P.r('spine', 10 + 2 * s2, 0, -3 * s)
    P.r('chest', 16, 0, -3 * s)
    P.r('head', 26 + 3 * s2, 4 * s, 3 * s)
    for n, o, k in SIDES:
        q = (t + o) % 1
        z, fy, pit = cyc(q, [(0, (.52, .13, -14)), (.25, (.30, .12, 0)), (.5, (.10, .13, 20)), (.75, (.34, .30, -6))])
        P.foot(n, .27, fy, z, pit, 16, knee=.8)
        a = pi2 * (t + o)
        P.arm(n, 138 + 10 * np.sin(a), 16 + 10 * np.sin(a - 1), 28 + 8 * np.cos(a), -12 + 14 * np.cos(a - 1))
    return P


def c_teeter(t):
    """У края: на носочках, лапы мельницей."""
    P = Pose()
    run(t * 2 % 1, P, lean=8, amp=.6, lift=.55, bounce=.5, arms=0)
    s, c = np.sin(pi2 * t), np.cos(pi2 * t)
    P.r('spine', -4 + 4 * c, 0, 11 * s)
    P.r('chest', -4, 10 * c, 9 * s)
    P.r('head', 6, -8 * c, -10 * s)
    for n, o, k in SIDES:
        a = pi2 * (t + o)
        P.arm(n, 122 + 42 * np.sin(a), 10 + 14 * np.sin(a - 1), 44 * np.cos(a), 10 - 20 * np.cos(a - .8))
    P.fly(.18 + .12 * np.sin(4 * pi2 * t), np.sin(4 * pi2 * t))
    return P


def c_hit(t):
    """Врезался: раскинуло звездой."""
    P = Pose()
    k = key(t, [(0, 0), (.12, 1), (1, .95)])
    e = key(t, [(0, 0), (.3, 1), (.55, .85), (1, 1)])
    P.t('hips', 0, -.03 * k, -.08 * k)
    P.r('hips', -14 * k)
    P.r('spine', key(t, [(0, 0), (.12, 22), (.4, -8), (1, -4)]))
    P.r('chest', key(t, [(0, 0), (.12, 20), (.4, -10), (1, -4)]))
    P.r('head', key(t, [(0, 0), (.1, 24), (.35, -14), (1, -2)]), 8 * np.sin(pi2 * t * 2) * k, 8 * np.sin(pi2 * t * 1.5) * k)
    w = np.sin(pi2 * t * 3)
    for n, o, m in SIDES:
        P.arm(n, 150 - 24 * e + 6 * w * m, 10, -10 * e, 10)
        P.foot(n, .2 + .34 * e, .16 + .14 * e + .03 * w * m, .14 * k + .10 * e, -20 * k, 24, knee=.5)
    P.fly(.45 * e, np.sin(pi2 * t * 5))
    return P


def c_fall(t):
    """Летит вниз и отчаянно машет всем, чем может."""
    P = Pose()
    s, c = np.sin(pi2 * t), np.cos(pi2 * t)
    P.r('hips', -10, 10 * s, 6 * c)
    P.r('spine', 0, 0, 8 * s)
    P.r('chest', -8, -10 * s, 6 * s)
    P.r('head', 10, 8 * s, 8 * c)
    for n, o, k in SIDES:
        a = pi2 * (t + o)
        P.foot(n, .24, .42 + .16 * np.sin(a), .14 + .28 * np.cos(a), 20 * np.sin(a), knee=.4)
        P.arm(n, 128 + 38 * np.sin(2 * a), 8 + 18 * np.sin(2 * a - 1), 10, 10)
    P.fly(.95, np.sin(pi2 * t * 4))
    return P


def c_sticky(t):
    """В жвачке: тянет ноги с усилием, лапы трясутся вверху."""
    P = Pose()
    c, s = np.cos(pi2 * t), np.sin(pi2 * t)
    q = np.sin(pi2 * t * 8)
    P.t('hips', .06 * s, -.12 + .04 * np.cos(2 * pi2 * t), .10)
    P.r('hips', -16, -12 * c, 9 * s)
    P.r('spine', 6, 8 * c, -4 * s)
    P.r('chest', 6 + 2 * q, 8 * c, -5 * s)
    P.r('head', 10 + 5 * np.cos(2 * pi2 * t), -6 * c, 7 * s)
    for n, o, k in SIDES:
        z, y, p = cyc(t + o, [(0, (.32, .13, -10)), (.2, (.14, .12, 0)), (.45, (-.08, .13, 14)), (.62, (-.14, .24, 60)), (.8, (.10, .50, 30)), (.92, (.36, .40, -20))])
        P.foot(n, .19, y, z, p, knee=.4)
        P.arm(n, 142 + 16 * np.cos(pi2 * (t + o)) + 3 * q, 26 + 6 * q, 6, -16)
    return P


def c_slip(t):
    """На мокром: ноги разъезжаются."""
    P = Pose()
    s, c = np.sin(pi2 * t), np.cos(pi2 * t)
    P.t('hips', .06 * s, -.16 + .03 * np.cos(2 * pi2 * t), 0)
    P.r('hips', -14 + 8 * c, 12 * s, 11 * s)
    P.r('spine', 8 - 6 * c, 0, -8 * s)
    P.r('chest', 4 - 8 * c, -10 * s, -9 * s)
    P.r('head', 6 * c, 8 * s, 9 * s)
    for n, o, k in SIDES:
        a = pi2 * (t + o)
        P.foot(n, .24 + .05 * np.sin(a), .125 + .10 * max(0, -np.sin(a)), .10 + .36 * np.cos(a), -8 + 14 * np.sin(a), 12, knee=.5)
        P.arm(n, 126 + 34 * np.sin(a + 1), 10 + 14 * np.cos(a), 36 * np.cos(a), 6)
    P.fly(.14, s)
    return P


def c_surf(t):
    """Едет верхом: ноги враскоряку, лапы ловят баланс."""
    P = Pose()
    s, c = np.sin(pi2 * t), np.cos(pi2 * t)
    P.t('hips', .05 * s, -.17 + .03 * np.cos(2 * pi2 * t), 0)
    P.r('hips', -6, 18, 7 * s)
    P.r('spine', 4 + 3 * c, 0, -8 * s)
    P.r('chest', 2, -8, -7 * s)
    P.r('head', 0, -12 + 6 * c, 5 * s)
    for n, o, k in SIDES:
        P.foot(n, .34, .12, .06 * k, 0, 26, knee=.9)
        P.arm(n, 128 + 24 * np.sin(pi2 * t + (0 if k > 0 else np.pi)), 12 + 10 * c, 14 * c * k, 8)
    return P


def c_dance(t):
    """Победный танец: лапы вверх, попа виляет."""
    P = Pose()
    b = abs(np.sin(2 * pi2 * t))
    s = np.sin(pi2 * t)
    sg = np.tanh(3.5 * s)
    P.t('hips', .11 * sg, -.05 - .10 * (1 - b), 0)
    P.r('hips', 0, 12 * sg, -12 * sg)
    P.r('spine', 2, -6 * sg, 11 * sg)
    P.r('chest', -4 + 5 * b, -6 * sg, 9 * sg)
    P.r('head', -4 + 8 * (1 - b), -8 * sg, -11 * sg)
    for n, o, k in SIDES:
        up = .5 + .5 * sg * k
        P.foot(n, .22, .12 + .16 * max(0, -sg * k) * b, .04, 24 * max(0, -sg * k) * b, 18, knee=.6)
        P.arm(n, 118 + 46 * up + 8 * np.sin(4 * pi2 * t), 8 + 26 * (1 - up), 8, -8)
    P.fly(.16 * b, 0)
    return P


def c_tired(t):
    """Плюхнулся на мяч и утирает пот."""
    P = Pose()
    b = np.sin(pi2 * t)
    P.t('hips', 0, -.70 + .008 * b, -.10)
    P.r('hips', -16 + 1.5 * b)
    P.r('spine', 8 - 3 * b)
    P.r('chest', 8 - 4 * b)
    P.r('head', 8 + 5 * b, 7 * np.sin(pi2 * t + 1), 6 * np.sin(pi2 * t + 2))
    for n, o, k in SIDES:
        P.foot(n, .30, .125, .60, -58 + 5 * np.sin(pi2 * t * 2 + k), 22, knee=.6)
    P.hand('L', .66, .16, .02, V(1.0, .2, -.5))
    w = .055 * np.sin(pi2 * t * 2)
    P.hand('R', .22 + w, 1.56 + .012 * b, .50, V(1.0, -.6, .6))
    return P


CLIPS = [('run', c_run, .5, 1), ('sprint', c_sprint, .4, 1), ('idle', c_idle, 2.6, 1), ('peek', c_peek, 1.1, 0), ('jump', c_jump, .75, 0),
         ('land', c_land, .3, 0), ('flip', c_flip, .95, 0), ('duck', c_duck, .36, 1), ('teeter', c_teeter, .7, 1), ('hit', c_hit, .9, 0),
         ('fall', c_fall, .55, 1), ('sticky', c_sticky, .8, 1), ('slip', c_slip, .5, 1), ('surf', c_surf, 1.2, 1), ('dance', c_dance, 1.0, 1), ('tired', c_tired, 1.6, 1)]


def add(g, idx):
    skip = ('ant', 'eye', 'lid', 'brow', 'cheek', 'sweat', 'belly')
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
