// Лепит кота в коде и сохраняет готовую сетку: npm run build:cat → client/assets/cat.bin
// Тело – сглаженная сумма мышц (поле расстояний). Морда, голова и лапы считаются мельче, чем спина.
import { writeFile } from 'node:fs/promises';
import { B, TAIL, NAMES, HEAD, EYE } from '../client/cat_rig.js';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, sst = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, at = (n) => B[n].slice(1), h = (x, y, z) => [HEAD[0] + x, HEAD[1] + y, HEAD[2] + z];
// форма: { f(x,y,z) – расстояние, bone, k – сглаживание, sub – вырезать, c, R – грубый шар вокруг }
const P = [], add = (bone, k, c, R, f, sub = false) => P.push({ bone, k, c, R, f, sub });
const cap = (bone, a, b, ra, rb, k = 1.1) => { const d = [0, 1, 2].map((i) => b[i] - a[i]), L = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; add(bone, k, a.map((v, i) => (v + b[i]) / 2), Math.sqrt(L) / 2 + Math.max(ra, rb), (x, y, z) => { const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / L); return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - ra - (rb - ra) * t; }); };
/** Эллипсоид; rx, rz – наклон вокруг осей x и z. */
const ellF = (c, r, rx = 0, rz = 0) => { const cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz); return (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; let a = x * cz + y * sz, b = y * cz - x * sz; const e = b * cx + z * sx, g = z * cx - b * sx; const u = a / r[0], v = e / r[1], w = g / r[2], k0 = Math.sqrt(u * u + v * v + w * w), k1 = Math.hypot(u / r[0], v / r[1], w / r[2]); return k0 < 1e-4 ? -Math.min(...r) : k0 * (k0 - 1) / k1; }; };
const ell = (bone, c, r, k = 0.7, rx = 0, rz = 0, sub = false) => add(bone, k, c, Math.max(...r), ellF(c, r, rx, rz), sub);

// туловище: грудная клетка, живот, таз, холка
cap('hips', [0, 11.1, -8.4], [0, 11.2, -4.5], 3.2, 3.35, 1.6); cap('mid', [0, 10.9, -4.5], [0, 10.6, 1.5], 3.35, 3.75, 1.8); cap('chest', [0, 10.6, 1.5], [0, 10.8, 5.6], 3.75, 3.45, 1.8); ell('chest', [0, 10.3, 7.2], [2.5, 2.9, 2.1], 1.6);
cap('neck', [0, 12, 6.4], [0, 15.2, 9.4], 3.1, 2.55, 1.8); ell('neck', [0, 13, 9.1], [2.1, 2.5, 1.5], 1.4, -0.5);
// голова
ell('head', h(0, 0.25, -0.25), [3.02, 2.62, 2.95], 1.1); ell('head', h(0, 1.15, 1.05), [2.0, 1.35, 1.6], 0.9); cap('head', h(0, 0.75, 1.9), h(0, -0.12, 3.05), 0.82, 0.56, 0.7);
for (const m of [1, -1]) { ell('head', h(m * 1.8, -0.8, 0.55), [1.62, 1.55, 1.9], 0.9, 0, m * 0.2); ell('head', h(m * EYE.x, EYE.y, EYE.z), [EYE.r + 0.17, EYE.r + 0.15, EYE.r + 0.13], 0.4); ell('head', h(m * 0.62, -0.82, 2.72), [0.9, 0.7, 0.92], 0.34, 0.1, -m * 0.18); }
ell('jaw', h(0, -1.62, 2.12), [1.05, 0.62, 1.25], 0.3, -0.12); ell('head', h(0, -0.22, 3.42), [0.47, 0.33, 0.34], 0.14, 0.35);
for (const m of [1, -1]) { // вырезы: глазная щель и ноздри
  const cy = Math.cos(m * EYE.yaw), sy = Math.sin(m * EYE.yaw), ct = Math.cos(m * EYE.tilt), st = Math.sin(m * EYE.tilt), ro = (EYE.w ** 2 + EYE.h ** 2) / (2 * EYE.h), of = ro - EYE.h, c = h(m * EYE.x, EYE.y, EYE.z);
  add('head', 0.14, c, 2, (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; const u0 = x * cy - z * sy, w = x * sy + z * cy, u = u0 * ct + y * st, v = y * ct - u0 * st; return Math.max(Math.hypot(u, v + of) - ro, Math.hypot(u, v - of) - ro, 0.25 - w, w - 1.9); }, true);
  ell('head', h(m * 0.23, -0.26, 3.74), [0.1, 0.075, 0.12], 0.05, 0, m * 0.5, true);
}
// рот: тонкая щель, уголки приподняты; при открытой пасти её нижний край уходит вместе с челюстью
const MOUTH = (x, y, z) => { const X = x - HEAD[0], Y = y - HEAD[1] + 1.36 - 0.2 * Math.min(1.4, X * X) + Math.exp(-X * X * 12) * -0.07, Z = z - HEAD[2] - 2.1; const k0 = Math.hypot(X / 1.18, Y / 0.1, Z / 1.75), k1 = Math.hypot(X / 1.39, Y / 0.01, Z / 3.06); return k0 < 1e-4 ? -0.1 : k0 * (k0 - 1) / k1; };
add('head', 0.05, h(0, -1.2, 2.1), 1.9, MOUTH, true);
const GROOVE = (x, y, z) => Math.hypot(x - HEAD[0], Math.max(0, y - HEAD[1] + 0.45, -(y - HEAD[1]) - 1.3), Math.max(0, HEAD[2] + 2.6 - z)) - 0.05; add('head', 0.1, h(0, -0.9, 3.3), 1.2, GROOVE, true);
// уши: чаши, раскрытые вперёд и чуть в стороны
const EAR = {}; for (const [s, m] of [['L', 1], ['R', -1]]) {
  const o = h(m * 1.72, 1.55, -0.35), rz = -m * 0.34, ry = m * 0.32, L = 3.15, cz = Math.cos(rz), sz = Math.sin(rz), cy = Math.cos(ry), sy = Math.sin(ry), loc = (x, y, z) => { x -= o[0]; y -= o[1]; z -= o[2]; const u = x * cz + y * sz, v = y * cz - x * sz; return [u * cy - z * sy, v, u * sy + z * cy]; };
  const cone = (u, v, w, r0, r1, l) => { const t = clamp(v / l), r = mix(r0, r1, t ** 0.85); return (Math.hypot(u, w / 0.62, Math.max(0, v - l, -v)) - r) * 0.62; };
  EAR[s] = { loc, L }; add('ear' + s, 0.5, h(m * 2.2, 3, -0.4), 2.6, (x, y, z) => { const [u, v, w] = loc(x, y, z); const out = cone(u, v, w + 0.22 * (v / L) ** 2, 1.62, 0.16, L), inn = cone(u, v - 0.35, w - 0.5 + 0.22 * (v / L) ** 2, 1.42, 0.08, L - 0.42); const hh = clamp(0.5 - 0.5 * (out + inn) / 0.08); return mix(out, -inn, hh) + 0.08 * hh * (1 - hh); });
}
// лапы
for (const [s, m] of [['L', 1], ['R', -1]]) {
  ell('chest', [m * 2.15, 11.9, 5], [1.35, 2.5, 2], 1.1, 0.25); cap('sh' + s, [m * 2.1, 10.2, 5.7], at('el' + s), 2.15, 1.5, 1.4); cap('el' + s, at('el' + s), at('wr' + s), 1.45, 1.05, 0.8); cap('wr' + s, at('wr' + s), [m * 2.2, 1.15, 5.9], 1.05, 1.05, 0.6); ell('wr' + s, [m * 2.2, 0.95, 6.5], [1.3, 0.95, 1.45], 0.5);
  ell('th' + s, [m * 2.05, 9.5, -7.2], [1.75, 3.5, 2.9], 1.5, -0.35); cap('th' + s, [m * 2.3, 8.6, -6.6], at('kn' + s), 2.2, 1.65, 1.3); cap('kn' + s, at('kn' + s), at('ho' + s), 1.6, 0.92, 1); cap('ho' + s, at('ho' + s), [m * 2.5, 1.1, -8.2], 0.95, 0.98, 0.6); ell('ft' + s, [m * 2.5, 0.9, -7.3], [1.22, 0.9, 1.65], 0.5);
  for (let i = 0; i < 4; i++) { const q = i - 1.5, x = q * 0.63, z = -(Math.abs(q) ** 1.5) * 0.24; ell('wr' + s, [m * 2.2 + x, 0.68, 7.72 + z], [0.4, 0.64, 0.72], 0.1, 0.15); ell('ft' + s, [m * 2.5 + x * 0.94, 0.66, -5.95 + z], [0.38, 0.6, 0.72], 0.1, 0.15); }
}
TAIL.forEach((p, i) => { if (i) cap('t' + (i - 1), TAIL[i - 1], p, 1.3 - i * 0.05, 1.25 - i * 0.05, 0.6); });
ell('t4', [0, 10.4, -24], [0.85, 0.85, 1.3], 0.5);

const sd = (x, y, z) => { let f = 9; for (const p of P) { const q = Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2]) - p.R * 1.05; if (p.sub ? q > 1 : q > Math.max(0, f) + p.k + 0.5) continue; const v = p.f(x, y, z); if (p.sub) { const e = clamp(0.5 - 0.5 * (f + v) / p.k); f = mix(f, -v, e) + p.k * e * (1 - e); } else if (f > 8) f = v; else { const e = clamp(0.5 + 0.5 * (f - v) / p.k); f = mix(f, v, e) - p.k * e * (1 - e); } } return f; };
const grad = (x, y, z, e = 0.02) => { const a = sd(x + e, y, z) - sd(x - e, y, z), b = sd(x, y + e, z) - sd(x, y - e, z), c = sd(x, y, z + e) - sd(x, y, z - e), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }, noise = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z); let r = 0; for (let i = 0; i < 8; i++) r += hash(X + (i & 1), Y + (i >> 1 & 1), Z + (i >> 2)) * (i & 1 ? a : 1 - a) * (i >> 1 & 1 ? b : 1 - b) * (i >> 2 ? c : 1 - c); return r; };

// участки: своя мельчина у морды, головы, лап и тела
const isHead = (x, y, z) => (y - 14.5) * 0.55 + (z - 9.2) * 0.83 > 0 && y > 13, isFace = (x, y, z) => isHead(x, y, z) && z > HEAD[2] + 1.15 && y < HEAD[1] + 1.7, isEar = (x, y, z) => y > HEAD[1] + 2.05 && Math.abs(x) > 0.7 && !isFace(x, y, z), isPaw = (x, y, z) => y < 2.7;
const REG = [{ H: 0.095, lo: [-3.4, 13.6, 12], hi: [3.4, 18.9, 15.6], in: isFace }, { H: 0.19, lo: [-5.2, 12.6, 5.6], hi: [5.2, 20.4, 14.4], in: (...p) => isHead(...p) && !isFace(...p) && !isEar(...p) }, { H: 0.115, lo: [-5.2, 18.4, 8.4], hi: [5.2, 22.8, 14], in: isEar }, { H: 0.175, lo: [-4.6, -0.4, -10.8], hi: [4.6, 3.1, 9], in: isPaw }, { H: 0.3, lo: [-5.6, 2.2, -26.4], hi: [5.6, 19, 13], in: (...p) => !isHead(...p) && !isPaw(...p) }];
const pos = [], ix = [];
for (const { H, lo, hi, in: IN } of REG) {
  const n = lo.map((v, d) => Math.ceil((hi[d] - v) / H) + 1), id = (i, j, k) => i + n[0] * (j + n[1] * k), F = new Float32Array(n[0] * n[1] * n[2]), cell = new Int32Array(F.length).fill(-1), c = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v0 = [];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) F[id(i, j, k)] = sd(lo[0] + i * H, lo[1] + j * H, lo[2] + k * H);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let m = 0; for (let q = 0; q < 8; q++) { c[q] = F[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (c[q] < 0) m++; } if (!m || m === 8) continue; let x = 0, y = 0, z = 0, s = 0;
    for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); s++; }
    const p = [lo[0] + (i + x / s) * H, lo[1] + (j + y / s) * H, lo[2] + (k + z / s) * H], o = [...p]; for (let q = 0; q < 3; q++) { const d = sd(...p), g = grad(...p); for (let e = 0; e < 3; e++) p[e] = clamp(p[e] - g[e] * d * 0.8, o[e] - H * 0.6, o[e] + H * 0.6); }
    cell[id(i, j, k)] = v0.length; v0.push(p);
  }
  const tri = []; for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const s = F[id(i, j, k)] < 0; for (let d = 0; d < 3; d++) { if (F[id(i + (d === 0), j + (d === 1), k + (d === 2))] < 0 === s) continue; const u = d === 0 ? [0, 1, 0] : [1, 0, 0], v = d === 2 ? [0, 1, 0] : [0, 0, 1], q = [cell[id(i - u[0] - v[0], j - u[1] - v[1], k - u[2] - v[2])], cell[id(i - v[0], j - v[1], k - v[2])], cell[id(i, j, k)], cell[id(i - u[0], j - u[1], k - u[2])]]; if (Math.min(...q) < 0) continue; if ((d === 1) === s) tri.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); else tri.push([q[0], q[2], q[1]], [q[0], q[3], q[2]]); } }
  const map = new Map(); for (const t of tri) { // лицом наружу
    const [a, b, e] = t.map((q) => v0[q]), g = grad((a[0] + b[0] + e[0]) / 3, (a[1] + b[1] + e[1]) / 3, (a[2] + b[2] + e[2]) / 3), u = [0, 1, 2].map((q) => b[q] - a[q]), w = [0, 1, 2].map((q) => e[q] - a[q]); if ((u[1] * w[2] - u[2] * w[1]) * g[0] + (u[2] * w[0] - u[0] * w[2]) * g[1] + (u[0] * w[1] - u[1] * w[0]) * g[2] < 0) t.reverse();
    if (!t.some((q) => IN(...v0[q]))) continue; for (const q of t) { if (!map.has(q)) { map.set(q, pos.length / 3); pos.push(...v0[q]); } ix.push(map.get(q)); } }
}
const M = pos.length / 3; if (M > 65535) throw Error('слишком много вершин: ' + M);

// веса костей: размытое деление между мышцами, поэтому сгибы мягкие
const BP = P.filter((p) => !p.sub).map((p) => ({ ...p, b: NAMES.indexOf(p.bone) })), OFF = []; for (let i = 0; i < 26; i++) { const y = 1 - (i + 0.5) / 13, a = i * 2.39996, r = Math.sqrt(1 - y * y), q = i % 2 ? 1 : 0.55; OFF.push([Math.cos(a) * r * q, y * q, Math.sin(a) * r * q]); }
const near1 = NAMES.map((n) => NAMES.map((q) => n === q || B[n][0] === q || B[q][0] === n)), mainAt = (x, y, z) => { let d = 1e9, b = 0; for (const p of BP) { const v = Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2]) - p.R > d ? 9 : p.f(x, y, z); if (v < d) { d = v; b = p.b; } } return b; };
const raw = (x, y, z, W, w, face, own) => { // сустав делят только соседние кости: локоть не тянет за собой живот
  let dm = 1e9; const l = []; for (const p of BP) { if (Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2]) > p.R + 4) continue; if (!near1[own][p.b]) continue; const d = p.f(x, y, z); l.push([p.b, d]); if (d < dm) dm = d; } let s = 0; const best = new Map(); for (const [b, d] of l) { const v = Math.exp(-(face ? 14 : 5) * (d - dm)); if (v > (best.get(b) || 0)) best.set(b, v); } for (const v of best.values()) s += v; for (const [b, v] of best) W[b] += v / s * w; };
const si = new Uint8Array(M * 4), sw = new Uint8Array(M * 4), col = new Uint8Array(M * 4), nor = new Int8Array(M * 4), comb = new Int8Array(M * 4), jawI = NAMES.indexOf('jaw'), headI = NAMES.indexOf('head');
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255), O = hex('#e0944a'), L = hex('#efb77a'), D = hex('#a34d18'), C = hex('#fbf1e1'), K = hex('#e3a092'), N = hex('#d98478'), X = hex('#2a1610'), G = hex('#7c2522');
for (let i = 0; i < M; i++) {
  const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], ax = Math.abs(x), n = grad(x, y, z), W = new Float64Array(NAMES.length), hx = ax, hy = y - HEAD[1], hz = z - HEAD[2], head = isHead(x, y, z);
  const inEar = hy > 1.6, rad = head ? (inEar ? 0.5 : mix(0.9, 0.1, sst(11.2, 12.4, z))) : mix(0.6, 1.7, sst(2, 7, y)); const own = mainAt(x, y, z); raw(x, y, z, W, 6, head, own); for (const [a, b, c] of OFF) raw(x + a * rad, y + b * rad, z + c * rad, W, 1, head, own);
  if (head && hz > 0.4 && hy < -0.6) { const m = MOUTH(x, y, z), up = hy > -1.36 + 0.2 * Math.min(1.4, x * x), dy = hy + 1.36 - 0.2 * Math.min(1.4, x * x), k = mix(up ? 0 : 1, sst(0.45, -0.75, dy), sst(0.75, 1.12, ax)) * sst(0.3, 1.5, hz) * sst(2.5, 1.3, ax); const s = W[jawI] + W[headI]; if (hz > 0.9 || m < 0.12) { W[jawI] = s * k; W[headI] = s * (1 - k); } }
  const o = [...W.keys()].sort((a, b) => W[b] - W[a]).slice(0, 4), s = o.reduce((a, b) => a + W[b], 0); let left = 255; o.forEach((b, q) => { const v = q === 3 ? left : Math.min(left, Math.round(W[b] / s * 255)); si[i * 4 + q] = b; sw[i * 4 + q] = v; left -= v; }); if (left > 0 && o.length) sw[i * 4] += left;
  // окрас: рыжий табби – тонкие полосы по бокам, буква «М» на лбу, кольца на лапах и хвосте; белые морда, грудь и носочки
  const nz = noise(x * 0.6, y * 0.6, z * 0.6), n2 = noise(x * 1.7 + 9, y * 1.7, z * 1.7), main = NAMES[o[0]], leg = /^(el|wr|kn|ho|ft)/.test(main) || (/^(sh|th)/.test(main) && y < 7.5), tail = /^t\d/.test(main) && z < -10.5, ear = /^ear/.test(main) && hy > 2.1; let st = 0, w = 0, len = 0.5, dir = [0, -0.4, -1];
  if (head) {
    const arc = Math.hypot(hx - 1.27, hy - 0.4), fore = sst(1.0, 1.5, hy) * sst(3.3, 2.6, hx); st = fore * sst(0.15, 0.6, Math.sin(hx * 5.2 + 0.9 + (hy - 1.2) * 0.5 + nz * 0.7)); const cheek = sst(1.7, 2.2, hx) * sst(1.2, 0.7, hy) * sst(-2.6, -1.6, hy); st = Math.max(st, cheek * sst(0.25, 0.7, Math.sin(hy * 4.3 - hz * 1.1 + 1.1 + nz)) * 0.9); if (hz < 0.2) st = Math.max(st * 0.7, sst(0.1, 0.7, Math.sin(hx * 3.6 + nz * 2)) * sst(-0.5, 0.6, hy) * 0.8);
    w = Math.max(sst(2.0, 2.45, hz - Math.max(0, hx - 0.8) * 0.45) * sst(-0.15, -0.5, hy + hx * 0.08), sst(-1.0, -1.7, hy - Math.max(0, hz) * 0.12), sst(0.4, 0.14, hx) * sst(0.9, 1.6, hz) * sst(2.3, 1.5, hy) * 0.9, sst(1.36, 1.14, arc / (hy < 0.4 ? 0.95 : 1.04)) * 0.72 * sst(0.8, 1.4, hz));
    const dn = Math.hypot(hx, hy + 0.2, hz - 3.5); len = mix(0.03, 0.4, sst(0.5, 3.4, dn)); if (hy < -1) len = Math.max(len, mix(0.1, 0.5, sst(1.6, 0, hz))); dir = [x, hy + 0.1, (hz - 3.4) * 0.8]; if (hy < -1.2) dir[1] -= 1.5;
  } else if (tail) { st = sst(0.1, 0.55, Math.sin(z * 2.05 + nz * 1.2)); len = 0.85 * sst(-10.2, -12.5, z) + 0.45 * sst(-12.5, -10.2, z); dir = [n[0] * 0.6, n[1] * 0.6 - 0.1, -1]; w = sst(-23.6, -24.6, z); }
  else if (leg) { st = sst(0.2, 0.7, Math.sin(y * 2.7 + nz * 2.2 - z * 0.25)) * sst(-0.4, 0.3, y < 8 ? 1 : 0); w = sst(2.9, 2.2, y + (nz - 0.5) * 1.3); w = Math.max(w, sst(0.35, 0.8, -Math.sign(x) * n[0]) * 0.55); len = mix(0.11, 0.38, sst(1.6, 6.5, y)); if (z < -8.5 && y > 3 && y < 8) len += 0.15; dir = [0, -1, y < 2 ? 0.5 : -0.25]; }
  else { const f = z * 1.75 + Math.sin(y * 0.6 + 0.4) * 1.5 + (nz - 0.5) * 4.6; st = sst(0.15, 0.62, Math.sin(f) + (n2 - 0.5) * 0.7) * sst(7.6, 9.6, y); st = Math.max(st, sst(0.75, 0.35, ax + (nz - 0.5) * 0.4) * sst(12.8, 13.6, y) * (z < 8 ? 1 : 0)); w = Math.max(sst(9.6, 7.7, y + (nz - 0.5) * 1.4 + ax * 0.16), sst(6.2, 8.2, z - (y - 11) * 0.62 - ax * 0.55 + (nz - 0.5))); len = mix(0.52, 0.95, sst(5.5, 8, z) * sst(15, 11.5, y)); len = Math.max(len, 0.75 * sst(8.6, 7.6, y)); dir = [0, z > 6 ? -1.2 : -0.45, z > 6 ? 0.1 : -1]; }
  let c = O.map((v, q) => mix(mix(v, L[q], 0.55 * nz + (y > 13.3 ? 0 : 0.25)), D[q], st * 0.86)); w = clamp(w); c = c.map((v, q) => mix(v, C[q], w));
  if (ear) { const [u, v, q] = EAR[x > 0 ? 'L' : 'R'].loc(x, y, z), inn = n[2] * 0.8 + n[0] * Math.sign(x) * 0.35 > 0.12 && Math.abs(u) < 1.35 && q > -0.55; if (inn) { const rim = sst(0.8, 1.2, Math.abs(u) / mix(1.45, 0.3, clamp(v / 3.1))); c = K.map((a, e) => mix(a, L[e], rim * 0.7)); len = mix(0.02, 0.3, sst(0.4, 1.0, Math.abs(u)) * sst(1.6, 0.4, v)); dir = [-Math.sign(x) * 0.8, 1, 0.8]; } else { c = O.map((a, e) => mix(a, D[e], 0.35 + 0.35 * sst(1.6, 2.9, v))); len = 0.1; dir = [0, 1, -0.4]; } }
  if (head) { // кожа: нос, губы, веки, пасть
    const nose = ellF(h(0, -0.22, 3.42), [0.47, 0.33, 0.34], 0.35)(x, y, z), kn = sst(0.05, 0.0, nose) * sst(3.2, 3.36, hz); if (kn > 0) { c = c.map((v, q) => mix(v, N[q], kn)); len *= 1 - kn; if (Math.hypot(hx - 0.23, hy + 0.26) < 0.2 && hz > 3.4) c = c.map((v, q) => mix(v, X[q], 0.9 * sst(0.17, 0.08, Math.hypot(hx - 0.23, (hy + 0.26) * 1.25)))); }
    const mo = MOUTH(x, y, z), km = sst(0.05, 0.005, mo); if (km > 0 && hz > -0.2) { const deep = sst(0.0, -0.03, mo) || (hz < 2.5 && km > 0.6 ? 1 : 0); c = c.map((v, q) => mix(v, deep ? G[q] : X[q], km)); len *= 1 - km; } const kg = sst(0.05, 0.0, GROOVE(x, y, z)) * sst(-1.4, -1.2, hy); if (kg > 0 && kn < 0.5) { c = c.map((v, q) => mix(v, [0.42, 0.22, 0.18][q], kg * 0.75)); len *= 1 - kg; }
    const m = Math.sign(x) || 1, ex = x - m * EYE.x, ey = hy - EYE.y, ez = hz - EYE.z, cy = Math.cos(m * EYE.yaw), sy = Math.sin(m * EYE.yaw), ct = Math.cos(m * EYE.tilt), sT = Math.sin(m * EYE.tilt), u0 = ex * cy - ez * sy, ww = ex * sy + ez * cy, u = u0 * ct + ey * sT, v = ey * ct - u0 * sT, ro = (EYE.w ** 2 + EYE.h ** 2) / (2 * EYE.h), of = ro - EYE.h, lens = Math.max(Math.hypot(u, v + of) - ro, Math.hypot(u, v - of) - ro); if (ww > 0.1 && Math.abs(lens) < 0.5) { const ke = sst(0.13, 0.05, lens); c = c.map((q, e) => mix(q, X[e], ke)); len *= sst(0.08, 0.45, lens); }
  }
  // мягкие тени в складках
  let ao = 0; for (const e of [0.25, 0.6, 1.2, 2.2]) ao += Math.max(0, e - sd(x + n[0] * e, y + n[1] * e, z + n[2] * e)) / e; ao = clamp(1 - ao * 0.24, 0.25, 1);
  const lin = (v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; for (let q = 0; q < 3; q++) col[i * 4 + q] = Math.round(Math.sqrt(clamp(lin(clamp(c[q])))) * 255); col[i * 4 + 3] = Math.round(ao * 255);
  const t = dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2], cv = dir.map((v, q) => v - n[q] * t), cl = Math.hypot(...cv) || 1; for (let q = 0; q < 3; q++) { nor[i * 4 + q] = Math.round(n[q] * 127); comb[i * 4 + q] = Math.round(cv[q] / cl * 127); } comb[i * 4 + 3] = Math.round(clamp(len) * 127);
}
const head = new Uint32Array([M, ix.length]), xyz = new Int16Array(M * 4); for (let i = 0; i < M; i++) for (let q = 0; q < 3; q++) xyz[i * 4 + q] = Math.round(pos[i * 3 + q] / 32 * 32767);
const out = Buffer.concat([head, xyz, nor, comb, col, si, sw, new Uint16Array(ix)].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))); await writeFile('client/assets/cat.bin', out); console.log(`кот: ${M} вершин, ${ix.length / 3} треугольников, ${Math.round(out.length / 1024)} КБ`);
