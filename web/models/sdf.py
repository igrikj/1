"""Скульптинг через поля расстояний (SDF): примитивы, плавные слияния, полигонизация."""
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification

V = lambda *a: np.array(a, dtype=np.float64)


def length(p):
    return np.sqrt((p * p).sum(-1))


def sphere(p, c, r):
    return length(p - V(*c)) - r


def ellipsoid(p, c, r):
    r = V(*r)
    q = p - V(*c)
    k0 = length(q / r)
    k1 = length(q / (r * r)) + 1e-9
    return k0 * (k0 - 1.0) / k1


def capsule(p, a, b, ra, rb=None):
    """Капсула с переменным радиусом."""
    rb = ra if rb is None else rb
    a, b = V(*a), V(*b)
    ab = b - a
    h = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return length(p - a - h[:, None] * ab) - (ra + (rb - ra) * h)


def torus(p, c, axis, R, r):
    axis = V(*axis) / np.linalg.norm(axis)
    q = p - V(*c)
    y = q @ axis
    x = length(q - y[:, None] * axis)
    return np.sqrt((x - R) ** 2 + y * y) - r


def box(p, c, b, r=0.0):
    q = np.abs(p - V(*c)) - (V(*b) - r)
    return length(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rot(axis, deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    return {'x': np.array([[1, 0, 0], [0, c, -s], [0, s, c]]),
            'y': np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]),
            'z': np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[axis]


def gradient(f, p, e=2e-3):
    g = np.zeros_like(p)
    for i in range(3):
        d = np.zeros(3)
        d[i] = e
        g[:, i] = f(p + d) - f(p - d)
    return g / (length(g)[:, None] + 1e-12)


def mesh(f, lo, hi, res, keep=1.0):
    """Полигонизация поля f. keep — доля треугольников после упрощения."""
    lo, hi = V(*lo), V(*hi)
    n = np.ceil((hi - lo) / res).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * res for i in range(3)]
    g = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    d = np.concatenate([f(c) for c in np.array_split(g, max(1, len(g) // 400000))]).reshape(n)
    v, t, _, _ = marching_cubes(d, 0.0, spacing=(res,) * 3)
    v = v + lo
    t = t[:, ::-1]
    if keep < 1.0:
        v, t = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), 1.0 - keep)
        v = v.astype(np.float64)
    for _ in range(2):                       # возвращаем вершины точно на поверхность
        v = v - gradient(f, v) * f(v)[:, None]
    nrm = gradient(f, v)
    # порядок обхода — наружу
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (fn * nrm[t[:, 0]]).sum() < 0:
        t = t[:, ::-1]
    return v, nrm, t


def ao(f, v, n, dist=0.35, steps=6, power=1.0):
    """Затенение щелей: сколько свободного места вдоль нормали."""
    occ = np.zeros(len(v))
    wsum = 0
    for i in range(1, steps + 1):
        h = dist * i / steps
        w = 0.75 ** i
        occ += w * np.clip((h - f(v + n * h)) / h, 0, 1)
        wsum += w
    return np.clip(1 - occ / wsum, 0, 1) ** power


def hexc(h):
    """#rrggbb -> линейный RGB."""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def mix(a, b, t):
    t = np.asarray(t)
    if t.ndim == 1:
        t = t[:, None]
    return a * (1 - t) + b * t


def noise(p, freq, seed=0):
    """Гладкий value-noise 0..1."""
    q = p * freq + 100.0
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)

    def h(o):
        k = i + np.array(o)
        x = (k[:, 0] * 73856093) ^ (k[:, 1] * 19349663) ^ (k[:, 2] * 83492791) ^ (seed * 2654435761)
        x = (x ^ (x >> 13)) * 1274126177 & 0xffffffff
        return ((x ^ (x >> 16)) & 0xffff) / 65535.0
    r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
                r = r + w * h((a, b, c))
    return r
