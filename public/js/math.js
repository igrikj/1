// Small vector / matrix kit. Vectors are plain arrays, mat3 = 3 column arrays, mat4 = column-major Float32Array.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (k, dt) => 1 - Math.exp(-k * dt);
// mat3
export const m3v = (m, v) => [
  m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
  m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
  m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
];
export const m3m = (a, b) => [m3v(a, b[0]), m3v(a, b[1]), m3v(a, b[2])];
export const m3t = (m) => [
  [m[0][0], m[1][0], m[2][0]],
  [m[0][1], m[1][1], m[2][1]],
  [m[0][2], m[1][2], m[2][2]],
];
export const rx = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [
    [1, 0, 0],
    [0, c, s],
    [0, -s, c],
  ];
};
export const ry = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [
    [c, 0, -s],
    [0, 1, 0],
    [s, 0, c],
  ];
};
export const rz = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [
    [c, s, 0],
    [-s, c, 0],
    [0, 0, 1],
  ];
};
export const basis = (dir, pole) => {
  const y = norm(dir),
    x = norm(mad(pole, y, -dot(pole, y)));
  return [x, y, cross(x, y)];
};
export const align = (d0, p0, d1, p1) => m3m(basis(d1, p1), m3t(basis(d0, p0)));
// mat4
export const m4 = () => new Float32Array(16);
export function m4mul(a, b, o = m4()) {
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export function persp(tx, ty, n, f) {
  const o = m4();
  o[0] = 1 / tx;
  o[5] = 1 / ty;
  o[10] = -(f + n) / (f - n);
  o[11] = -1;
  o[14] = (-2 * f * n) / (f - n);
  return o;
}
export function viewFrom(R, p) {
  // R: camera axes (right, up, back) in world space
  const o = m4();
  for (let i = 0; i < 3; i++) {
    o[i * 4] = R[0][i];
    o[i * 4 + 1] = R[1][i];
    o[i * 4 + 2] = R[2][i];
  }
  o[12] = -dot(R[0], p);
  o[13] = -dot(R[1], p);
  o[14] = -dot(R[2], p);
  o[15] = 1;
  return o;
}
export function lookBasis(d) {
  const b = mul(norm(d), -1),
    r = norm(cross(Math.abs(b[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0], b));
  return [r, cross(b, r), b];
}
export function m4inv(m) {
  const o = m4(),
    a = m,
    b = [];
  const s = (i, j) => a[i] * a[j];
  b[0] = s(0, 5) - s(1, 4);
  b[1] = s(0, 6) - s(2, 4);
  b[2] = s(0, 7) - s(3, 4);
  b[3] = s(1, 6) - s(2, 5);
  b[4] = s(1, 7) - s(3, 5);
  b[5] = s(2, 7) - s(3, 6);
  b[6] = s(8, 13) - s(9, 12);
  b[7] = s(8, 14) - s(10, 12);
  b[8] = s(8, 15) - s(11, 12);
  b[9] = s(9, 14) - s(10, 13);
  b[10] = s(9, 15) - s(11, 13);
  b[11] = s(10, 15) - s(11, 14);
  const d = 1 / (b[0] * b[11] - b[1] * b[10] + b[2] * b[9] + b[3] * b[8] - b[4] * b[7] + b[5] * b[6]);
  o[0] = (a[5] * b[11] - a[6] * b[10] + a[7] * b[9]) * d;
  o[1] = (a[2] * b[10] - a[1] * b[11] - a[3] * b[9]) * d;
  o[2] = (a[13] * b[5] - a[14] * b[4] + a[15] * b[3]) * d;
  o[3] = (a[10] * b[4] - a[9] * b[5] - a[11] * b[3]) * d;
  o[4] = (a[6] * b[8] - a[4] * b[11] - a[7] * b[7]) * d;
  o[5] = (a[0] * b[11] - a[2] * b[8] + a[3] * b[7]) * d;
  o[6] = (a[14] * b[2] - a[12] * b[5] - a[15] * b[1]) * d;
  o[7] = (a[8] * b[5] - a[10] * b[2] + a[11] * b[1]) * d;
  o[8] = (a[4] * b[10] - a[5] * b[8] + a[7] * b[6]) * d;
  o[9] = (a[1] * b[8] - a[0] * b[10] - a[3] * b[6]) * d;
  o[10] = (a[12] * b[4] - a[13] * b[2] + a[15] * b[0]) * d;
  o[11] = (a[9] * b[2] - a[8] * b[4] - a[11] * b[0]) * d;
  o[12] = (a[5] * b[7] - a[4] * b[9] - a[6] * b[6]) * d;
  o[13] = (a[0] * b[9] - a[1] * b[7] + a[2] * b[6]) * d;
  o[14] = (a[13] * b[1] - a[12] * b[3] - a[14] * b[0]) * d;
  o[15] = (a[8] * b[3] - a[9] * b[1] + a[10] * b[0]) * d;
  return o;
}
export function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// periodic gradient noise (cells = lattice period)
export function pnoise(seed) {
  const r = rngFrom(seed),
    G = Array.from({ length: 4096 }, () => {
      const a = r() * 6.2831853;
      return [Math.cos(a), Math.sin(a)];
    });
  return (x, y, per) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi,
      w = (n) => ((n % per) + per) % per;
    const g = (i, j) => {
      const q = G[(w(xi + i) * 57 + w(yi + j) * 131 + per * 17) & 4095];
      return q[0] * (fx - i) + q[1] * (fy - j);
    };
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
      v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    return lerp(lerp(g(0, 0), g(1, 0), u), lerp(g(0, 1), g(1, 1), u), v) * 1.5;
  };
}
