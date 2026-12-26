// The plot: a 64 m periodic forest. Everything (heights, props, colliders) wraps, so there is no visible edge to walk off.
import { pnoise, rngFrom, clamp, smooth, lerp } from './math.js';
export const WS = 64,
  HN = 512;
const MOUNDS = [
  [33.9, 31.7, 1.0, 0.24],
  [30.8, 33.2, 1.3, 0.26],
  [31.3, 30.2, 0.7, 0.1],
  [34.9, 34.4, 1.5, 0.3],
  [29.6, 36.4, 1.8, 0.38],
  [32.6, 37.2, 1.2, 0.24],
  [36.4, 31.4, 1.4, 0.32],
]; // start glade, by hand
// where the story happens: radio posts of 1998 and the old fireplace next to the start
export const POSTS = [
    [46, 22, 0.6],
    [13.2, 44.4, 2.4],
    [20.4, 11, -0.7],
    [51, 51.5, 3.6],
  ],
  FIRE = [33.1, 25.3];
export function buildWorld(seed = 7) {
  const n1 = pnoise(seed),
    n2 = pnoise(seed + 1),
    n3 = pnoise(seed + 2),
    n4 = pnoise(seed + 3),
    R = rngFrom(seed * 97 + 5);
  const N = (f, x, z, c) => f((x / WS) * c, (z / WS) * c, c);
  const raw = (x, z) => {
    let h = 1.35 * N(n1, x, z, 3) + 0.62 * N(n2, x + 3, z, 7) + 0.2 * N(n3, x, z, 17) + 0.055 * N(n4, x, z, 43);
    const m = N(n2, x + 11, z + 5, 11);
    h += 0.34 * smooth(0.12, 0.62, m);
    for (const [a, b, r, k] of MOUNDS) h += k * Math.exp(-((x - a) ** 2 + (z - b) ** 2) / (r * r));
    return h;
  }; // rounded mounds, old pits
  const H = new Float32Array(HN * HN);
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) H[j * HN + i] = raw(((i + 0.5) / HN) * WS, ((j + 0.5) / HN) * WS);
  const at = (i, j) => H[(((j % HN) + HN) % HN) * HN + (((i % HN) + HN) % HN)];
  const height = (x, z) => {
    const u = (x / WS) * HN - 0.5,
      v = (z / WS) * HN - 0.5,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
  };
  const props = {},
    solid = [];
  const put = (k, x, z, s, mode, sink = 0, yaw = R() * 6.2832) => {
    (props[k] ||= []).push([x, height(x, z) - sink, z, s, Math.cos(yaw), Math.sin(yaw), mode, R()]);
  };
  const wrapD = (a, b) => {
    let d = a - b;
    return d - Math.round(d / WS) * WS;
  };
  // offset from the nearest point of collider s to (x, z); colliders are [x, z, radius] or, for logs, + [dir x, dir z, half length]
  const offs = (x, z, s) => {
    const a = wrapD(x, s[0]),
      b = wrapD(z, s[1]);
    if (!s[5]) return [a, b];
    const t = clamp(a * s[3] + b * s[4], -s[5], s[5]);
    return [a - s[3] * t, b - s[4] * t];
  };
  const dist = (x, z, p) => Math.hypot(...offs(x, z, p));
  // trees: dart throwing, density follows slow noise; the start glade stays open like in the reference
  const S = [32, 32],
    T = [];
  const glade = (x, z) => Math.hypot(wrapD(x, S[0]) * 0.85, wrapD(z, S[1] + 1.2));
  for (let k = 0; k < 5200 && T.length < 170; k++) {
    const x = R() * WS,
      z = R() * WS,
      den = 0.5 + 0.5 * N(n3, x, z, 5),
      md = lerp(3.6, 1.7, clamp(den, 0, 1));
    if (Math.hypot(wrapD(x, FIRE[0]), wrapD(z, FIRE[1])) < 3.4 || POSTS.some((p) => Math.hypot(wrapD(x, p[0]), wrapD(z, p[1])) < 2.5))
      continue;
    if (glade(x, z) < 6.2 || T.some((t) => dist(x, z, t) < md)) continue;
    T.push([x, z]);
  }
  // hand-placed frame trees near the start
  for (const [x, z, k, s] of [
    [34.9, 30.6, 'oak1', 0.95],
    [27.6, 33.6, 'oak0', 1.05],
    [36.4, 37.6, 'pine0', 1],
    [31.0, 39.4, 'birch0', 1.05],
    [33.9, 41.2, 'oak2', 1.1],
    [27.2, 38.4, 'pine1', 1.1],
    [38.6, 33.6, 'oak2', 1],
  ]) {
    put(k, x, z, s, 1);
    solid.push([x, z, 0.34]);
  }
  T.forEach(([x, z]) => {
    const p = N(n4, x, z, 6) + (R() - 0.5) * 0.5,
      k = p > 0.16 ? (R() < 0.5 ? 'pine0' : 'pine1') : p < -0.34 ? 'birch0' : ['oak0', 'oak1', 'oak2'][(R() * 3) | 0],
      s = 0.78 + R() * 0.42;
    put(k, x, z, s, 1);
    solid.push([x, z, { oak0: 0.3, oak1: 0.4, oak2: 0.2, pine0: 0.24, pine1: 0.19, birch0: 0.16 }[k] * s + 0.08]);
  });
  const scatter = (n, keys, s0, s1, mode, opt = {}) => {
    for (let i = 0; i < n; i++) {
      const x = R() * WS,
        z = R() * WS;
      if (opt.glade && glade(x, z) < opt.glade) continue;
      if (opt.r && [FIRE, ...POSTS].some((p) => Math.hypot(wrapD(x, p[0]), wrapD(z, p[1])) < 2.4)) continue;
      if (opt.min && solid.some((t) => dist(x, z, t) < opt.min)) continue;
      if (opt.f && opt.f(x, z) < R()) continue;
      const k = keys[(R() * keys.length) | 0],
        s = lerp(s0, s1, R() ** (opt.pow || 1));
      put(k, x, z, s, mode, (opt.sink || 0) * s);
      if (opt.r) solid.push([x, z, opt.r * s]);
    }
  };
  const clump = (c, o) => (x, z) => clamp(N(n3, x + o, z - o, c) * 1.9 + 0.25, 0, 1);
  scatter(95, ['sap0', 'sap1', 'sap2'], 0.7, 1.25, 0, { min: 0.5, glade: 3.4, f: clump(9, 5) });
  scatter(80, ['shrub0', 'shrub1'], 0.6, 1.15, 0, { min: 0.5, glade: 4.2, f: clump(8, 13) });
  scatter(80, ['spruce0', 'spruce1'], 0.6, 1.2, 0, { min: 0.8, glade: 4.6, f: clump(6, 21), r: 0.12 });
  scatter(270, ['fern0', 'fern1', 's_fern0', 's_fern1'], 0.55, 1.05, 0, { min: 0.2, glade: 2.2, f: clump(10, 33) });
  scatter(1500, ['grass0', 'grass1', 'grass2'], 0.55, 1.15, 0, { f: clump(13, 41) });
  scatter(150, ['rock3', 'rock1'], 0.5, 1.1, 2, { sink: 0.05, pow: 2 });
  scatter(34, ['s_rock0', 's_rock1', 's_rock2', 's_rock3'], 0.22, 0.62, 2, { sink: 0.1, glade: 3, r: 1.05 });
  scatter(12, ['stump0', 's_stump'], 0.85, 1.25, 1, { min: 1, glade: 3.5, r: 0.36 });
  scatter(620, ['deb0', 'deb1', 'deb3', 'deb3'], 0.6, 1.4, 2);
  scatter(44, ['deb2'], 0.8, 1.3, 2, { glade: 1.5 });
  scatter(210, ['s_branch0', 's_branch1', 's_branch2'], 0.7, 1.35, 2);
  scatter(260, ['s_bark0', 's_bark1', 's_bark2', 's_bark3'], 0.6, 1.3, 2);
  // fallen trunks: [mesh, x, z, heading, half length]
  for (const [k, x, z, y, h] of [
    ['s_wreck', 29.7, 31.5, 0.9, 1.9],
    ['s_trunk', 34.08, 34.6, 0.6, 1.4],
    ['log0', 12, 50, 1.9, 2.1],
    ['s_wreck', 52, 14, 2.6, 1.9],
    ['s_trunk', 22, 23, 0.4, 1.4],
    ['log0', 8, 12, 0.9, 2.1],
    ['s_trunk', 44, 47, 1.2, 1.4],
    ['s_wreck', 17, 38, 2.0, 1.9],
  ]) {
    put(k, x, z, 1, 2, 0.02, y);
    solid.push([x, z, k === 's_trunk' ? 0.2 : 0.3, Math.cos(y), -Math.sin(y), h]);
  }
  const posts = [];
  for (const [x, z, a] of POSTS) {
    for (const k of ['s_crate', 's_radio', 's_radiob']) put(k, x, z, 1, 2, k === 's_crate' ? 0.02 : 0, a);
    solid.push([x, z, 0.3, Math.cos(a), -Math.sin(a), 0.22]);
    const px = x + Math.sin(a + 0.5) * -0.95,
      pz = z + Math.cos(a + 0.5) * -0.95;
    put('pole', px, pz, 1, 1, 0, a - 1.2);
    solid.push([px, pz, 0.14]);
    const lx = (d) => [px + d * Math.cos(a - 1.2), pz - d * Math.sin(a - 1.2)],
      l = lx(0.13),
      h = lx(0.6),
      y = height(px, pz);
    posts.push({ x, z, a, lamp: [l[0], y + 2.6, l[1]], horn: [h[0], y + 3.4, h[1]] });
  }
  put('s_pit', ...FIRE, 1, 2, 0.05, 0.4);
  solid.push([...FIRE, 0.62]);
  for (const k of ['bat', 'cone', 'ball', 's_therm']) props[k] = []; // things that come and go
  put('s_stump', 33.5, 33.3, 1.05, 1);
  solid.push([33.5, 33.3, 0.32]);
  for (const [k, x, z, s] of [
    ['fern1', 33.3, 29.9, 0.8],
    ['fern0', 30.9, 31.2, 0.75],
    ['fern0', 33.9, 32.8, 0.9],
    ['grass2', 31.5, 29.9, 1.05],
    ['grass0', 31.7, 30.1, 0.9],
    ['grass1', 32.7, 30.4, 1],
    ['grass2', 30.7, 32.6, 1.1],
    ['grass0', 33.0, 31.9, 1],
    ['sap1', 34.1, 29.9, 0.9],
    ['deb0', 32.5, 29.7, 1],
    ['deb1', 31.2, 30.9, 1.1],
    ['deb3', 31.9, 29.3, 1],
    ['s_branch0', 32.9, 31.0, 1.2],
    ['s_branch1', 31.0, 30.2, 1.1],
    ['s_bark2', 31.7, 31.3, 1],
    ['s_bark0', 33.0, 32.4, 1.1],
    ['s_rock1', 35.6, 32.4, 0.42],
    ['s_rock3', 28.6, 33.0, 0.36],
  ])
    put(k, x, z, s, /^(d|s_)/.test(k) ? 2 : 0);
  // rgba16f terrain map: height, slope x, slope z, leaf density
  const D = new Float32Array(HN * HN * 4),
    dx = WS / HN;
  for (let j = 0; j < HN; j++)
    for (let i = 0; i < HN; i++) {
      const x = (i + 0.5) * dx,
        z = (j + 0.5) * dx,
        k = (j * HN + i) * 4,
        c = (at(i - 2, j) + at(i + 2, j) + at(i, j - 2) + at(i, j + 2)) / 4 - at(i, j);
      D[k] = at(i, j);
      D[k + 1] = (at(i + 1, j) - at(i - 1, j)) / (2 * dx);
      D[k + 2] = (at(i, j + 1) - at(i, j - 1)) / (2 * dx);
      D[k + 3] = clamp(0.8 + 14 * c + 0.75 * N(n4, x, z, 12) + 0.4 * N(n3, x, z, 29), 0.06, 1);
    }
  // collider lookup grid
  const G = 16,
    cell = WS / G,
    grid = Array.from({ length: G * G }, () => []);
  solid.forEach((s) => {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) grid[((Math.floor(s[1] / cell) + a + G) % G) * G + ((Math.floor(s[0] / cell) + b + G) % G)].push(s);
  });
  const collide = (p, r) => {
    const m = (v) => ((v % WS) + WS) % WS;
    let hit = 0;
    for (const s of grid[(Math.floor(m(p[2]) / cell) % G) * G + (Math.floor(m(p[0]) / cell) % G)]) {
      const [x, z] = offs(p[0], p[2], s),
        d = Math.hypot(x, z),
        q = s[2] + r;
      if (d < q && d > 1e-4) {
        p[0] += (x / d) * (q - d);
        p[2] += (z / d) * (q - d);
        hit = 1;
      }
    }
    return hit;
  };
  const steer = (p, d, look) => {
    let ax = 0,
      az = 0;
    const m = (v) => ((v % WS) + WS) % WS;
    for (const s of grid[(Math.floor(m(p[2]) / cell) % G) * G + (Math.floor(m(p[0]) / cell) % G)]) {
      const o = offs(p[0], p[2], s),
        x = -o[0],
        z = -o[1],
        f = x * d[0] + z * d[2];
      if (f < 0 || f > look) continue;
      const l = x * d[2] - z * d[0],
        q = s[2] + 0.45;
      if (Math.abs(l) < q) {
        const w = (((1 - f / look) * (q - Math.abs(l))) / q) * (l > 0 ? -1 : 1);
        ax += d[2] * w;
        az -= d[0] * w;
      }
    }
    return [ax, 0, az];
  };
  return { height, props, data: D, collide, steer, start: S, wrap: wrapD, posts };
}
