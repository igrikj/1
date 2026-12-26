// The plot: a 64 m periodic forest. Everything (heights, props, colliders) wraps, so there is no visible edge to walk off.
import { pnoise, rngFrom, clamp, smooth, lerp } from './math.js';
export const WS = 64, HN = 512;
export function buildWorld(seed = 7) {
  const n1 = pnoise(seed), n2 = pnoise(seed + 1), n3 = pnoise(seed + 2), n4 = pnoise(seed + 3), R = rngFrom(seed * 97 + 5); const N = (f, x, z, c) => f(x / WS * c, z / WS * c, c);
  const raw = (x, z) => { let h = 1.35 * N(n1, x, z, 3) + .62 * N(n2, x + 3, z, 7) + .20 * N(n3, x, z, 17) + .055 * N(n4, x, z, 43); const m = N(n2, x + 11, z + 5, 11); h += .34 * smooth(.12, .62, m); return h; };   // rounded mounds, old pits
  const H = new Float32Array(HN * HN); for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) H[j * HN + i] = raw((i + .5) / HN * WS, (j + .5) / HN * WS);
  const at = (i, j) => H[((j % HN + HN) % HN) * HN + (i % HN + HN) % HN];
  const height = (x, z) => { const u = x / WS * HN - .5, v = z / WS * HN - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b); };
  const props = {}, solid = []; const put = (k, x, z, s, mode, sink = 0, yaw = R() * 6.2832) => { (props[k] ||= []).push([x, height(x, z) - sink, z, s, Math.cos(yaw), Math.sin(yaw), mode, R()]); };
  const wrapD = (a, b) => { let d = a - b; return d - Math.round(d / WS) * WS; }; const dist = (x, z, p) => Math.hypot(wrapD(x, p[0]), wrapD(z, p[1]));
  // trees: dart throwing, density follows slow noise; the start glade stays open like in the reference
  const S = [32, 32], T = []; const glade = (x, z) => Math.hypot(wrapD(x, S[0]) * .85, wrapD(z, S[1] - 4.5));
  for (let k = 0; k < 5200 && T.length < 170; k++) { const x = R() * WS, z = R() * WS, den = .5 + .5 * N(n3, x, z, 5), md = lerp(3.6, 1.7, clamp(den, 0, 1)); if (glade(x, z) < 6.2 || T.some(t => dist(x, z, t) < md)) continue; T.push([x, z]); }
  // hand-placed frame trees near the start
  for (const [x, z, k, s] of [[28.2, 27.6, 'oak1', 1], [36.6, 25.2, 'oak0', 1.05], [25.0, 22.4, 'pine0', 1], [33.6, 19.4, 'birch0', 1.05], [38.8, 30.2, 'pine1', 1.1], [29.9, 17.6, 'oak2', 1.1]]) { put(k, x, z, s, 1); solid.push([x, z, .34]); }
  T.forEach(([x, z]) => { const p = N(n4, x, z, 6) + (R() - .5) * .5, k = p > .16 ? (R() < .5 ? 'pine0' : 'pine1') : p < -.34 ? 'birch0' : ['oak0', 'oak1', 'oak2'][R() * 3 | 0], s = .78 + R() * .42; put(k, x, z, s, 1); solid.push([x, z, { oak0: .30, oak1: .40, oak2: .2, pine0: .24, pine1: .19, birch0: .16 }[k] * s + .08]); });
  const scatter = (n, keys, s0, s1, mode, opt = {}) => { for (let i = 0; i < n; i++) { const x = R() * WS, z = R() * WS; if (opt.glade && glade(x, z) < opt.glade) continue; if (opt.min && solid.some(t => dist(x, z, t) < opt.min)) continue; if (opt.f && opt.f(x, z) < R()) continue; const k = keys[R() * keys.length | 0], s = lerp(s0, s1, R() ** (opt.pow || 1)); put(k, x, z, s, mode, (opt.sink || 0) * s); if (opt.r) solid.push([x, z, opt.r * s]); } };
  const clump = (c, o) => (x, z) => clamp(N(n3, x + o, z - o, c) * 1.9 + .25, 0, 1);
  scatter(95, ['sap0', 'sap1', 'sap2'], .7, 1.25, 0, { min: .5, glade: 3.4, f: clump(9, 5) }); scatter(80, ['shrub0', 'shrub1'], .6, 1.15, 0, { min: .5, glade: 4.2, f: clump(8, 13) }); scatter(80, ['spruce0', 'spruce1'], .6, 1.2, 0, { min: .8, glade: 4.6, f: clump(6, 21), r: .12 });
  scatter(270, ['fern0', 'fern1'], .55, 1.05, 0, { min: .2, glade: 2.2, f: clump(10, 33) }); scatter(1500, ['grass0', 'grass1', 'grass2'], .55, 1.15, 0, { f: clump(13, 41) });
  scatter(150, ['rock3', 'rock1'], .5, 1.1, 2, { sink: .05, pow: 2 }); scatter(26, ['rock0', 'rock2'], .5, 1.1, 2, { sink: .16, glade: 3, r: .5 }); scatter(12, ['stump0'], .75, 1.2, 1, { min: 1, glade: 3.5, r: .36 }); scatter(620, ['deb0', 'deb1', 'deb3', 'deb3'], .6, 1.4, 2); scatter(44, ['deb2'], .8, 1.3, 2, { glade: 1.5 });
  for (const [x, z, y] of [[34.9, 26.8, .5], [12, 50, 1.9], [52, 14, 2.6], [8, 12, .9]]) { put('log0', x, z, 1, 2, .02, y); for (let i = -2; i <= 2; i++) solid.push([x + Math.cos(y) * i * 1.05, z - Math.sin(y) * i * 1.05, .3, 1]); }
  put('stump0', 29.6, 29.3, .9, 1); solid.push([29.6, 29.3, .33]); put('fern1', 30.4, 28.6, .9, 0); put('grass2', 31.1, 30.2, 1.1, 0); put('grass0', 31.3, 30.0, 1, 0); put('sap1', 35.2, 28.9, 1, 0);
  // rgba16f terrain map: height, slope x, slope z, leaf density
  const D = new Float32Array(HN * HN * 4), dx = WS / HN; for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) { const x = (i + .5) * dx, z = (j + .5) * dx, k = (j * HN + i) * 4, c = (at(i - 2, j) + at(i + 2, j) + at(i, j - 2) + at(i, j + 2)) / 4 - at(i, j); D[k] = at(i, j); D[k + 1] = (at(i + 1, j) - at(i - 1, j)) / (2 * dx); D[k + 2] = (at(i, j + 1) - at(i, j - 1)) / (2 * dx); D[k + 3] = clamp(.80 + 14 * c + .75 * N(n4, x, z, 12) + .4 * N(n3, x, z, 29), .06, 1); }
  // collider lookup grid
  const G = 16, cell = WS / G, grid = Array.from({ length: G * G }, () => []); solid.forEach(s => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) grid[((Math.floor(s[1] / cell) + a + G) % G) * G + (Math.floor(s[0] / cell) + b + G) % G].push(s); });
  const collide = (p, r) => { const m = v => ((v % WS) + WS) % WS; let hit = 0; for (const s of grid[Math.floor(m(p[2]) / cell) % G * G + Math.floor(m(p[0]) / cell) % G]) { const x = wrapD(p[0], s[0]), z = wrapD(p[2], s[1]), d = Math.hypot(x, z), q = s[2] + r; if (d < q && d > 1e-4) { p[0] += x / d * (q - d); p[2] += z / d * (q - d); hit = 1; } } return hit; };
  const steer = (p, d, look) => { let ax = 0, az = 0; const m = v => ((v % WS) + WS) % WS; for (const s of grid[Math.floor(m(p[2]) / cell) % G * G + Math.floor(m(p[0]) / cell) % G]) { const x = wrapD(s[0], p[0]), z = wrapD(s[1], p[2]), f = x * d[0] + z * d[2]; if (f < 0 || f > look) continue; const l = x * d[2] - z * d[0], q = s[2] + .45; if (Math.abs(l) < q) { const w = (1 - f / look) * (q - Math.abs(l)) / q * (l > 0 ? -1 : 1); ax += d[2] * w; az -= d[0] * w; } } return [ax, 0, az]; };
  return { height, props, data: D, collide, steer, start: S };
}
