// Лепка: гладкие тела по сечениям, одежда поверх них, мелкие детали. Всё в стиле матовой виниловой игрушки.
import * as THREE from 'three';
import { Baker, V, sph, cyl, box, caps, tor, lathe, tube, blob, shade } from './geo.js';

const PI = Math.PI, lerp = (a, b, k) => a + (b - a) * k;

// Один материал на всё: шероховатость, металл и перелив лежат в вершинах, поэтому часть тела – одна сетка.
function toy(opt) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...opt });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rm; varying vec3 vRm; varying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRm = rm; vObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRm; varying vec3 vObj;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRm.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;')
      .replace('#include <lights_physical_fragment>', `float fres = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        if (vRm.z > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, 0.5 + 0.42 * cos(6.283 * (fres * 0.9 + vObj.y * 2.3 + vObj.x * 1.4 + vec3(0.02, 0.42, 0.16))), vRm.z);
        #include <lights_physical_fragment>`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0) * 0.16 * (1.0 - vRm.y);');
  };
  return m;
}
export const toyMat = toy({}), toyMat2 = toy({ side: THREE.DoubleSide });

/** Лепщик с кадрами: base – где у части тела начало координат, mat() – фактура, at() – местная система. */
export class Toy extends Baker {
  constructor(org = [0, 0, 0]) { super(); this.m = new THREE.Matrix4().makeTranslation(...org); this.k = [0.68, 0, 0]; }
  add(geo, color, p, r, s) {
    super.add(geo, color, p, r, s);
    const g = this.g[this.g.length - 1], n = g.attributes.position.count, a = new Float32Array(n * 3);
    g.applyMatrix4(this.m);
    for (let i = 0; i < n; i++) { a[i * 3] = this.k[0]; a[i * 3 + 1] = this.k[1]; a[i * 3 + 2] = this.k[2]; }
    g.setAttribute('rm', new THREE.BufferAttribute(a, 3));
    return this;
  }
  mat(r, m, i, fn) { const o = this.k; this.k = [r, m, i]; fn(this); this.k = o; return this; }
  gold(fn) { return this.mat(0.28, 0.75, 0, fn); }
  at(mx, fn) { const o = this.m; this.m = o.clone().multiply(mx); fn(this); this.m = o; return this; }
  move(p, r, fn) { return this.at(pose(p, r), fn); }
  mesh(shadow = true, two = false) { return super.mesh(two ? toyMat2 : toyMat, shadow); }
}
export const pose = (p, r = [0, 0, 0], s = 1) => new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(s, s, s));

/** Тело по кольцам [y, rx, rz, cx, cz, угловатость]. Угол a: 0 – перед (−Z), растёт к правой руке персонажа (+X). */
export class Form {
  constructor(rings) {
    const R = this.R = rings.map((r) => [r[0], r[1], r[2] ?? r[1], r[3] || 0, r[4] || 0, r[5] || 2]);
    const s = this.s = [0];
    for (let i = 1; i < R.length; i++) s.push(s[i - 1] + Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]) + 1e-4);
    const d = (i, k) => (R[i + 1][k] - R[i][k]) / (s[i + 1] - s[i]), n = R.length;
    this.t = R.map((_, i) => R[0].map((__, k) => {
      if (i === 0) return d(0, k); if (i === n - 1) return d(n - 2, k);
      const a = d(i - 1, k), b = d(i, k), h0 = s[i] - s[i - 1], h1 = s[i + 1] - s[i];
      if (k === 0 && a * b <= 0) return 0;
      return (a * h1 + b * h0) / (h0 + h1);
    }));
    this.lo = R[0][0]; this.hi = R[n - 1][0]; this.len = s[n - 1];
  }
  ev(s) {
    const S = this.s; let i = 0; while (i < S.length - 2 && s > S[i + 1]) i++;
    const h = S[i + 1] - S[i], u = Math.max(0, Math.min(1, (s - S[i]) / h)), u2 = u * u, u3 = u2 * u, A = this.R[i], B = this.R[i + 1], a = this.t[i], b = this.t[i + 1];
    const f0 = 2 * u3 - 3 * u2 + 1, f1 = (u3 - 2 * u2 + u) * h, f2 = -2 * u3 + 3 * u2, f3 = (u3 - u2) * h, o = [];
    for (let k = 0; k < 6; k++) o.push(A[k] * f0 + a[k] * f1 + B[k] * f2 + b[k] * f3);
    o[1] = Math.max(0, o[1]); o[2] = Math.max(0, o[2]); return o;
  }
  sy(y) { let a = 0, b = this.len; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (this.ev(m)[0] < y) a = m; else b = m; } return (a + b) / 2; }
  raw(a, s) {
    const e = this.ev(s), S = Math.sin(a), C = Math.cos(a), p = e[5], k = p > 2.01 ? (Math.abs(S) ** p + Math.abs(C) ** p) ** (-1 / p) : 1;
    return [e[3] + e[1] * S * k, e[0], e[4] - e[2] * C * k];
  }
  nrm(a, s) {
    const q = 1e-3, p = this.raw(a, s), a0 = this.raw(a - 0.02, s), a1 = this.raw(a + 0.02, s), s0 = this.raw(a, Math.max(0, s - q)), s1 = this.raw(a, Math.min(this.len, s + q));
    const u = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], w = [s1[0] - s0[0], s1[1] - s0[1], s1[2] - s0[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n);
    if (l < 1e-9) return [0, s > this.len / 2 ? 1 : -1, 0];
    const e = this.ev(s); n = n.map((v) => v / l);
    const side = n[0] * (p[0] - e[3]) + n[2] * (p[2] - e[4]);
    return Math.abs(side) > 1e-6 ? (side < 0 ? n.map((v) => -v) : n) : n[1] * (s - this.len / 2) < 0 ? n.map((v) => -v) : n;
  }
  atS(a, s, off = 0) { const p = this.raw(a, s); if (!off) return p; const n = this.nrm(a, s); return [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off]; }
  at(a, y, off = 0) { return this.atS(a, this.sy(y), off); }
  /** Угол, при котором точка на высоте y отстоит от оси на x. */
  ax(x, y) { const e = this.ev(this.sy(y)); return Math.asin(Math.max(-1, Math.min(1, (x - e[3]) / Math.max(1e-4, e[1])))); }
  /** Система координат на поверхности: −Z наружу. k – насколько смотреть по нормали, а не прямо вперёд. */
  frame(a, y, off = 0, k = 1, roll = 0) {
    const s = this.sy(y), n = this.nrm(a, s);
    return frame(this.atS(a, s, off), [n[0] * k, n[1] * k, n[2] * k - (1 - k)], roll);
  }
  /** Кусок ткани на теле. Границы – числа или функции: a0/a1 от доли v и высоты y, y0/y1 от доли u. Края подвёрнуты. */
  wrap({ y0 = this.lo, y1 = this.hi, a0 = PI, a1 = -PI, off = 0, nu = 40, nv = 22, fn, hem = true }) {
    const F = (q, ...z) => (typeof q === 'function' ? q(...z) : q), full = typeof a0 === 'number' && typeof a1 === 'number' && Math.abs(Math.abs(a1 - a0) - 2 * PI) < 1e-6;
    const us = Array.from({ length: nu + 1 }, (_, i) => i / nu), vs = Array.from({ length: nv + 1 }, (_, i) => i / nv), edge = hem && off > 0;
    const U = full || !edge ? us.map((u) => [u, 0]) : [[0, 1], ...us.map((u) => [u, 0]), [1, 1]], W = edge ? [[0, 1], ...vs.map((v) => [v, 0]), [1, 1]] : vs.map((v) => [v, 0]);
    const pos = [], w = U.length, cs = typeof y0 !== 'function' && [this.sy(y0)], ce = typeof y1 !== 'function' && [this.sy(y1)];
    for (const [v, ev] of W) for (const [u, eu] of U) {
      const S0 = cs ? cs[0] : this.sy(y0(u)), S1 = ce ? ce[0] : this.sy(y1(u)), s = lerp(S0, S1, v), y = this.ev(s)[0];
      const a = lerp(F(a0, v, y), F(a1, v, y), u), o = ev || eu ? -0.004 : off + (fn ? fn(a, y, u, v) : 0);
      pos.push(...this.atS(a, s, o));
    }
    if (full) for (let j = 0; j < W.length; j++) for (let k = 0; k < 3; k++) pos[((j + 1) * w - 1) * 3 + k] = pos[j * w * 3 + k]; // шов сварен, иначе сквозь него мелькает фон
    const g = grid(pos, w, W.length), mid = Math.floor(W.length / 2) * w + Math.floor(w / 2), n = this.nrmNear(pos, mid);
    return finish(g, w, W.length, n, mid, full);
  }
  /** Донышко на высоте y: чтобы при наклоне головы не было видно пустоту внутри. */
  seal(T, H, y, color) {
    T.sealed = true;
    const at = (v) => { const e = this.ev(this.sy(v)); return { rx: Math.abs(this.at(PI / 2, v)[0] - e[3]), rz: Math.abs(this.at(0, v)[2] - e[4]), cx: e[3], cz: e[4] }; };
    for (const [t, v, k] of [[T, y - 0.02, 0.985], [H, y + 0.012, 0.99]]) { const q = at(v); t.add(sph(1, 26, 10), color, [q.cx, v, q.cz], [0, 0, 0], [q.rx * k, 0.04, q.rz * k]); }
  }
  nrmNear(pos, i) { const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], e = this.ev(this.sy(p[1])); return [p[0] - e[3], 0, p[2] - e[4]]; }
}
function grid(pos, w, h) {
  const idx = [];
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function finish(g, w, h, n, mid, closed) {
  let N = g.attributes.normal;
  if (N.getX(mid) * n[0] + N.getY(mid) * n[1] + N.getZ(mid) * n[2] < 0) { const x = g.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } g.computeVertexNormals(); N = g.attributes.normal; }
  if (closed) for (let j = 0; j < h; j++) {
    const a = j * w, b = a + w - 1, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1;
    N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}
/** Система координат в точке: ось −Z смотрит по dir, Y – вверх. */
export function frame(p, dir, roll = 0) {
  const z = V(-dir[0], -dir[1], -dir[2]).normalize(), up = Math.abs(z.y) > 0.98 ? V(0, 0, -1) : V(0, 1, 0), x = up.cross(z).normalize(), y = z.clone().cross(x);
  const m = new THREE.Matrix4().makeBasis(x, y, z); if (roll) m.multiply(new THREE.Matrix4().makeRotationZ(roll)); return m.setPosition(...p);
}

/** Мягкая колбаса вдоль кривой: головы-червяки, усы, уши, ленты. fl – сплющить поперёк направления up. */
export function sweep(pts, radii, { nu = 14, nv = 26, fl = 1, up = [0, 0, 1], cap, fn } = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), L = c.getLength(), R = Array.isArray(radii) ? radii : [radii, radii], pos = [], w = nu + 1;
  const rad = (t) => { const x = t * (R.length - 1), i = Math.min(R.length - 2, Math.floor(x)), u = x - i, k = u * u * (3 - 2 * u); return lerp(R[i], R[i + 1], k); };
  const U = V(...up);
  for (let j = 0; j <= nv; j++) {
    const t = 0.5 - 0.5 * Math.cos((PI * j) / nv), p = c.getPointAt(t), T = c.getTangentAt(t), B = U.clone().addScaledVector(T, -U.dot(T)).normalize(), N = B.clone().cross(T);
    let r = rad(t); const e = cap ?? (t < 0.5 ? R[0] : R[R.length - 1]), d = Math.min(t, 1 - t) * L;
    if (d < e) r *= Math.sqrt(Math.max(0, 1 - (1 - d / e) ** 2));
    for (let i = 0; i <= nu; i++) { const a = (i / nu) * 2 * PI, q = r * (fn ? fn(a, t) : 1), x = Math.cos(a) * q, y = Math.sin(a) * q * fl; pos.push(p.x + N.x * x + B.x * y, p.y + N.y * x + B.y * y, p.z + N.z * x + B.z * y); }
  }
  const g = grid(pos, w, nv + 1), j = Math.floor(nv / 2), t = 0.5 - 0.5 * Math.cos((PI * j) / nv), p = c.getPointAt(t), mid = j * w + 1;
  return finish(g, w, nv + 1, [pos[mid * 3] - p.x, pos[mid * 3 + 1] - p.y, pos[mid * 3 + 2] - p.z], mid, true);
}

// ---------- мелкие детали. Все смотрят в −Z ----------
/** Бант: w – ширина крыла, h – высота, d – толщина. */
export function bow(t, color, w = 0.1, h = 0.1, d = 0.035) {
  for (const s of [-1, 1]) {
    const nu = 18, nv = 9, pos = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv, end = v > 0.9 ? Math.sqrt(Math.max(0, 1 - ((v - 0.9) / 0.1) ** 2)) : 1, H = (h / 2) * lerp(0.3, 1, Math.min(1, v * 1.15) ** 0.8) * lerp(0.93, 1, end), D = d * (0.45 + 0.75 * Math.sin(PI * Math.min(1, v * 0.8 + 0.1))) * end;
      for (let i = 0; i <= nu; i++) { const a = (i / nu) * 2 * PI, k = 1 + 0.16 * Math.cos(a * 6) * (1 - v) * 0.9; pos.push(s * w * v, Math.sin(a) * H, Math.cos(a) * D * k); }
    }
    const g = grid(pos, nu + 1, nv + 1), mid = 5 * (nu + 1) + 5;
    t.add(finish(g, nu + 1, nv + 1, [0, pos[mid * 3 + 1], pos[mid * 3 + 2]], mid, true), color);
  }
  t.add(blob(1, (x, y) => 1 + 0.05 * Math.cos(x * 9), 14, 10), shade(color, -0.12), [0, 0, -d * 0.35], [0, 0, 0], [w * 0.2, h * 0.27, d * 0.95]);
  return t;
}
export function leaf(t, color, p, r, l = 0.05) { t.add(blob(1, (x, y) => 1 - 0.28 * Math.abs(y) ** 3, 6, 5), color, p, r, [l * 0.36, l, l * 0.12]); }
/** Открытый цветок с лепестками. */
export function flower(t, r, color, { n = 5, mid = '#e0a93c', leaves = 3 } = {}) {
  for (let i = 0; i < leaves; i++) { const a = 0.6 + (i / leaves) * 6.283; leaf(t, i % 2 ? '#6f8a4e' : '#87a05f', [Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05, r * 0.12], [0, 0, a - PI / 2], r * 0.72); }
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + 0.3; t.add(blob(1, (x, y, z) => 1 - 0.12 * Math.max(0, y) ** 4 * (1 - Math.abs(x)), 8, 6), i % 2 ? color : shade(color, -0.05), [Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, -r * 0.1], [0.32 * Math.sin(a), -0.32 * Math.cos(a), a - PI / 2], [r * 0.44, r * 0.55, r * 0.17]); }
  t.add(sph(r * 0.2, 10, 8), mid, [0, 0, -r * 0.24]);
  for (let i = 0; i < 6; i++) t.add(sph(r * 0.06, 4, 3), shade(mid, 0.3), [Math.cos(i * 1.05) * r * 0.22, Math.sin(i * 1.05) * r * 0.22, -r * 0.33]);
  return t;
}
/** Роза: тугой завиток и слои лепестков. */
export function rose(t, r, color) {
  t.add(blob(r * 0.62, (x, y, z) => { const a = Math.atan2(y, x) / 6.283, q = Math.acos(Math.max(-1, Math.min(1, -z))); return 1 - 0.13 * ((q * 1.5 + a + 2) % 1); }, 14, 9), shade(color, -0.06), [0, 0, -r * 0.26]);
  for (const [n, k, z, c, o] of [[3, 0.36, -0.12, -0.02, 0.4], [5, 0.58, 0.08, 0.03, 0]]) for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + o; t.add(sph(1, 7, 5), shade(color, c), [Math.cos(a) * r * k, Math.sin(a) * r * k, r * z], [0.75 * Math.sin(a), -0.75 * Math.cos(a), a], [r * 0.2, r * 0.47, r * 0.44]); }
  return t;
}
export function bouquet(t, k = 1) {
  const W = '#f5ece0', P = '#e08aa6', S = [[0, 0, 0.065, W], [0.085, 0.03, 0.06, W], [-0.08, 0.045, 0.062, W], [0.02, 0.1, 0.06, P], [0.095, 0.115, 0.05, W], [-0.075, 0.13, 0.055, '#f0dcd2'], [0.01, 0.18, 0.055, W], [-0.01, -0.07, 0.05, '#f0dcd2'], [0.075, -0.055, 0.045, P]];
  for (let i = 0; i < 9; i++) { const a = i * 0.7; leaf(t, i % 2 ? '#7d955a' : '#5f7a45', [Math.cos(a) * 0.13 * k, (0.05 + Math.sin(a) * 0.15) * k, 0.02], [0.2, 0, a - PI / 2], 0.07 * k); }
  for (const [x, y, r, c] of S) t.move([x * k, y * k, -0.035 * k + (x * x + (y - 0.05) ** 2) * 1.6 / k * k], [(y - 0.05) * 3.2, -x * 3.2, x * 9], (q) => rose(q, r * k, c));
  for (let i = 0; i < 5; i++) t.add(sph(0.011 * k, 6, 5), '#fbf3df', [Math.cos(i * 1.7) * 0.13 * k, (0.09 + Math.sin(i * 1.7) * 0.14) * k, -0.03 * k]);
  for (let i = 0; i < 7; i++) t.add(cyl(0.0075 * k, 0.009 * k, 0.26 * k, 6), i % 2 ? '#7d955a' : '#6a844c', [(i - 3) * 0.009 * k, -0.2 * k, 0.03 * k], [0.05, 0, (i - 3) * -0.05]);
  t.add(cyl(0.034 * k, 0.03 * k, 0.05 * k, 14), '#eadfce', [0, -0.17 * k, 0.03 * k]);
  return t;
}

/** Кисть: ладонь, три пальца и большой. Начало в запястье, рука висит вниз, ладонь к телу. s – сторона. */
export function hand(t, color, s, r = 0.045) {
  t.add(sph(r, 12, 9), color, [0, -r * 0.75, 0], [0, 0, 0], [0.78, 1.05, 1]);
  for (let i = 0; i < 3; i++) t.add(caps(r * 0.33, r * 0.75, 3, 7), color, [-s * r * 0.12, -r * 1.75, (i - 1) * r * 0.6], [(1 - i) * 0.16, 0, -s * 0.22]);
  t.add(caps(r * 0.34, r * 0.55, 3, 7), color, [-s * r * 0.25, -r * 0.85, -r * 0.95], [-0.75, 0, -s * 0.2]);
}
/** Тело вращения, записанное сверху вниз от сустава. */
const drop = (pts, n = 22) => lathe([...pts].reverse(), n);
/** Рука: плечо и предплечье одной мягкой трубой. o: sleeve, r0, r1, r2, puff, cuff, skin, hand, glove */
export function arm(up, lo, B, s, o) {
  const { r0, r1, r2, c } = o, u = B.ua, f = B.fa, R1 = r1 * (o.puff || 1);
  up.add(drop([[0, r0 * 0.96], [r0 * 0.55, r0 * 0.8], [r0 * 0.88, r0 * 0.42], [r0, 0], [lerp(r0, R1, 0.5) * (o.bulge || 1), -u * 0.5], [R1, -u], [R1 * 0.82, -u - R1 * 0.52], [R1 * 0.45, -u - R1 * 0.86], [0, -u - R1 * 0.97]], 22), c);
  const e = f - (o.wrist ?? 0.02);
  lo.add(drop([[0, R1 * 0.96], [R1 * 0.5, R1 * 0.82], [R1 * 0.86, R1 * 0.46], [R1, 0], [lerp(R1, r2, 0.45) * (o.bulge2 || 1), -e * 0.55], [r2, -e + 0.012], [r2 * 0.93, -e], [0, -e]], 22), c);
  if (o.fold) for (const y of [0.3, 0.55]) lo.add(tor(lerp(R1, r2, y) * 0.93, r2 * 0.14, 6, 20), c, [0, -e * y, 0], [PI / 2 + 0.25 * s, 0.15, 0]);
  if (o.cuff) { lo.add(lathe([[r2 * 0.7, -0.03], [r2 * 1.06, -0.03], [r2 * 1.12, -0.022], [r2 * 1.12, 0.012], [r2 * 1.04, 0.02], [r2 * 0.7, 0.02]], 22), o.cuff, [0, -e, 0]); if (o.link) lo.gold((q) => q.add(sph(0.011, 9, 7), '#d9a441', [s * r2 * 1.1, -e, -r2 * 0.25])); }
  const h = o.hand || 0.045; lo.move([0, -e - (o.cuff ? 0.028 : 0.004), 0], [0, 0, 0], (q) => { q.add(cyl(h * 0.62, h * 0.62, 0.05, 12), o.glove || o.skin, [0, 0.01, 0]); hand(q, o.glove || o.skin, s, h); });
}
/** Нога: штанина и ботинок. o: c, r0, r1, r2, shoe, shoeC, turn */
export function leg(up, lo, B, s, o) {
  const u = B.th, f = B.hip - B.th, { r0, r1, r2, c } = o, e = f - (o.lift ?? 0.035);
  up.add(drop([[0, r0 * 0.9], [r0 * 0.7, r0 * 0.7], [r0, 0], [lerp(r0, r1, 0.5) * (o.bulge || 1), -u * 0.5], [r1, -u], [r1 * 0.72, -u - r1 * 0.66], [0, -u - r1 * 0.95]], 20), c);
  lo.add(drop([[0, r1 * 0.95], [r1 * 0.72, r1 * 0.68], [r1, 0], [lerp(r1, r2, 0.5) * (o.bulge2 || 1), -e * 0.5], [r2, -e + 0.01], [r2 * 0.92, -e], [0, -e]], 20), c);
  if (o.cuff) lo.add(tor(r2 * 0.94, r2 * 0.16, 8, 20), o.cuff, [0, -e + 0.02, 0], [PI / 2, 0, 0]);
  lo.move([0, -f, 0], [0, -s * (o.turn ?? 0.25), 0], (q) => shoe(q, o.shoe || 'round', o.shoeC || '#1f1c20', o.size || 1));
}
export function shoe(t, kind, c, k = 1) {
  if (kind === 'long') t.mat(0.38, 0, 0, () => t.add(sweep([[0, 0.032 * k, 0.045 * k], [0, 0.036 * k, -0.02 * k], [0, 0.022 * k, -0.11 * k], [0, 0.014 * k, -0.2 * k]], [0.032 * k, 0.04 * k, 0.034 * k, 0.012 * k], { fl: 0.72, up: [0, 1, 0], cap: 0.03 * k }), c).add(cyl(0.022 * k, 0.034 * k, 0.05, 12), c, [0, 0.05 * k, 0.012 * k]));
  else if (kind === 'foot') { t.add(blob(1, (x, y, z) => 1 + 0.12 * Math.max(0, -z), 18, 12), c, [0, 0.03 * k, -0.035 * k], [0, 0, 0], [0.056 * k, 0.036 * k, 0.095 * k]); for (let i = 0; i < 3; i++) t.add(sph(0.021 * k, 9, 7), c, [(i - 1) * 0.032 * k, 0.02 * k, -0.118 * k]); }
  else if (kind === 'sneak') {
    t.add(blob(1, (x, y, z) => (y < -0.1 ? 0.96 : 1) * (1 + 0.1 * Math.max(0, -z)), 20, 14), c, [0, 0.055 * k, -0.04 * k], [0, 0, 0], [0.062 * k, 0.055 * k, 0.125 * k]);
    t.add(blob(1, (x, y) => (y < -0.2 ? 0.93 : 1), 22, 12), '#f3ece6', [0, 0.022 * k, -0.045 * k], [0, 0, 0], [0.069 * k, 0.026 * k, 0.142 * k]).add(sph(0.05 * k, 14, 10), '#f3ece6', [0, 0.04 * k, -0.135 * k], [0, 0, 0], [1.05, 0.62, 0.75]);
    for (const s of [-1, 1]) t.add(box(0.008, 0.02 * k, 0.08 * k, 0.004), '#f3ece6', [s * 0.059 * k, 0.06 * k, -0.03 * k], [0.4, 0, 0]);
    for (let i = 0; i < 3; i++) t.add(caps(0.005, 0.045 * k, 4, 6), '#f3ece6', [0, (0.104 - i * 0.007) * k, (-0.03 - i * 0.026) * k], [0, 0, PI / 2]);
  } else t.mat(0.4, 0, 0, () => t.add(blob(1, (x, y, z) => (y < -0.35 ? 0.88 : 1) * (1 + 0.12 * Math.max(0, -z)), 20, 14), c, [0, 0.036 * k, -0.034 * k], [0, 0, 0], [0.056 * k, 0.046 * k, 0.1 * k]).add(sph(1, 20, 8), shade(c, -0.35), [0, 0.011 * k, -0.035 * k], [0, 0, 0], [0.061 * k, 0.013 * k, 0.108 * k]));
}

/** Глаза, веки, брови и рот на форме головы. F: { open, shut, brow, talk } */
export function face(F, form, o) {
  const { skin, r = 0.034, y, dx = 0.042, lid = 82, look = [0, 0.1], k = 0.45, line = '#2a1b1c', roll = 0 } = o;
  for (const s of [-1, 1]) {
    const m = o.place ? o.place(s) : form.frame(form.ax(dx * s + (o.x || 0), y), y, -r * 0.28, k);
    F.open.at(m, (t) => {
      t.mat(0.25, 0, 0, () => {
        t.add(sph(r, 15, 10), '#fbf7f2', [0, 0, 0], [0, 0, 0], [1, 1.02, 0.92]);
        const q = o.pupil || 0.45, lx = look[0], ly = look[1] - (lid > 74 ? 0.42 : lid > 58 ? 0.2 : 0), z = -Math.sqrt(Math.max(0.1, 1 - lx * lx - ly * ly)); t.move([lx * r * 0.72, ly * r * 0.72, z * r * 0.6], [-ly, lx, 0], () => { t.add(sph(r * q, 10, 7), '#241a1d', [0, 0, 0], [0, 0, 0], [1, 1, 0.8]); t.add(sph(r * 0.11, 5, 4), '#ffffff', [-r * 0.14, r * 0.15, -r * q * 0.74]); });
      });
      if (lid > 0) t.move([0, 0, 0], [0.06, 0, -s * roll], () => { const th = (lid * PI) / 180; t.add(new THREE.SphereGeometry(r * 1.09, 15, 6, 0, 2 * PI, 0, th), shade(skin, -0.05), [0, 0, 0], [0, 0, 0], [1, 1, 0.95]); t.add(tor(r * 1.1 * Math.sin(th), r * (o.lw || 0.13), 5, 18), line, [0, r * 1.09 * Math.cos(th), 0], [PI / 2, 0, 0], [1, 0.95, 1]); if (o.lash) for (let i = 0; i < 3; i++) t.add(caps(r * 0.07, r * 0.4, 3, 5), line, [s * r * (0.75 + i * 0.22), r * (Math.cos(th) * 1.09 + 0.16), -r * (0.95 - i * 0.28)], [-0.7, 0, -s * (0.45 + i * 0.3)]); });
    });
    F.shut.at(m, (t) => { t.add(sph(r * 1.08, 13, 9), shade(skin, -0.05), [0, 0, 0], [0, 0, 0], [1, 1, 0.94]); t.add(tor(r * 1.06, r * 0.12, 5, 16), line, [0, -r * 0.22, 0], [PI / 2 - 0.1, 0, 0], [1, 0.94, 1]); });
    if (o.brow) { const b = o.brow, w = b.w || r * 0.95; F.brow.at(m, (t) => t.add(sweep([[-w, 0, w * 0.35], [0, w * 0.28, 0], [w, 0, w * 0.35]], [b.t * 0.6, b.t, b.t * 0.6], { nu: 6, nv: 8 }), b.c, [s * (b.dx || 0), r * (b.up || 1.5), -r * 0.35], [0, 0, s * (b.tilt || 0)])); }
  }
  if (o.mouth !== null) {
    const M = o.mouth || {}, m = M.place || form.frame(form.ax(M.x || 0, y - (M.dy || r * 2.4)), y - (M.dy || r * 2.4), 0, 0.8), q = M.r || r * 0.75;
    F.talk.at(m, (t) => { t.add(sph(q, 12, 8), '#4b1a22', [0, 0, q * 0.12], [0, 0, 0], [1, 1.1, 0.3]); t.add(sph(q * 0.6, 8, 6), '#d9666f', [0, -q * 0.5, -q * 0.05], [0, 0, 0], [1.05, 0.6, 0.3]); });
    if (M.line) F.brow.at(m, (t) => t.add(caps(0.004, q * 0.9, 4, 6), shade(skin, -0.35), [0, 0, 0], [0, 0, PI / 2]));
  }
}
export { sph, cyl, box, caps, tor, lathe, tube, blob, shade, V };
