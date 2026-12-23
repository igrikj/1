// Кухонный пол. Круги и прямоугольники, через которые нельзя пройти; h – высота для камеры.
export const HX = 34, HZ = 24;
const c = (kind, x, z, r, h, o = {}) => ({ kind, x, z, r, h, ...o });
const b = (kind, x, z, hx, hz, h, o = {}) => ({ kind, x, z, hx, hz, h, ...o });
export const FOODS = [
  { id: 'pizza', name: 'Пицца', x: -23, z: -12, r: 2.3, h: 0.9 },
  { id: 'cheese', name: 'Сыр', x: -4, z: -15, r: 1.9, h: 2.4 },
  { id: 'melon', name: 'Арбуз', x: 13.5, z: -15.5, r: 2.3, h: 2.8 },
  { id: 'cookie', name: 'Печенье', x: 28, z: -3, r: 1.9, h: 0.9 },
  { id: 'donut', name: 'Пончик', x: 21, z: 15, r: 2.1, h: 1.5 },
  { id: 'egg', name: 'Яичница', x: 3, z: 17, r: 2.4, h: 0.8 },
  { id: 'sausage', name: 'Сосиска', x: -17, z: 16, r: 1.6, h: 1.5 },
  { id: 'sugar', name: 'Сахар', x: -28, z: 5, r: 1.7, h: 2.2 },
];
export const SOLID = [
  c('leg', -12, -5, 1.5, 60), c('leg', 12, -5, 1.5, 60), c('leg', -12, 8, 1.5, 60), c('leg', 12, 8, 1.5, 60),
  c('chair', -3.5, 3, 0.8, 60), c('chair', 3.5, 3, 0.8, 60), c('chair', -3.5, 10, 0.8, 60), c('chair', 3.5, 10, 0.8, 60),
  b('cereal', -21, 2, 3, 1.2, 8.5), c('mug', 20, 4, 2.2, 4.6), b('matches', 2, -7, 2.6, 1.4, 1.6), c('can', -28, -19, 2, 5.5),
  b('milk', 27, -17, 2, 2, 9), c('bottle', 29, 11, 1.6, 8), c('cork', -7, 19, 0.9, 1.8), c('cork', 8.5, 0, 0.9, 1.8), c('onion', -30, 18, 2.4, 4),
  ...FOODS.map((f) => ({ ...c('food', f.x, f.z, f.r, f.h), id: f.id })),
];
export const R = 0.75, EATR = 2.2; // радиус таракана и зона вокруг еды
export const near = (f, x, z) => Math.hypot(x - f.x, z - f.z) < f.r + EATR;

/** Выталкивает точку из препятствий и стен. */
export function solve(p) {
  for (const s of SOLID) {
    if (s.r) {
      const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz) || 1e-6, m = s.r + R;
      if (d < m) { p.x = s.x + dx / d * m; p.z = s.z + dz / d * m; }
    } else {
      const dx = p.x - s.x, dz = p.z - s.z, ox = s.hx + R - Math.abs(dx), oz = s.hz + R - Math.abs(dz);
      if (ox > 0 && oz > 0) { if (ox < oz) p.x += Math.sign(dx || 1) * ox; else p.z += Math.sign(dz || 1) * oz; }
    }
  }
  p.x = Math.max(-HX + R, Math.min(HX - R, p.x)); p.z = Math.max(-HZ + R, Math.min(HZ - R, p.z));
}
/** Есть ли прямой проход из a в b. */
export function clear(ax, az, bx, bz, pad = R + 0.1) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-6;
  return !SOLID.some((s) => {
    if (s.r) { const t = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.z - az) * dz) / L2)); return Math.hypot(ax + dx * t - s.x, az + dz * t - s.z) < s.r + pad; }
    let t0 = 0, t1 = 1;
    for (const [o, d, m, h] of [[ax, dx, s.x, s.hx + pad], [az, dz, s.z, s.hz + pad]]) {
      if (Math.abs(d) < 1e-6) { if (Math.abs(o - m) > h) return false; continue; }
      const a = (m - h - o) / d, b2 = (m + h - o) / d; t0 = Math.max(t0, Math.min(a, b2)); t1 = Math.min(t1, Math.max(a, b2));
    }
    return t0 < t1;
  });
}
export const free = (x, z, pad = R) => Math.abs(x) < HX - pad && Math.abs(z) < HZ - pad && !SOLID.some((s) => (s.r ? Math.hypot(x - s.x, z - s.z) < s.r + pad : Math.abs(x - s.x) < s.hx + pad && Math.abs(z - s.z) < s.hz + pad));
