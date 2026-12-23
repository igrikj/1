// Кухонный пол. Ножки мебели стоят намертво, остальное разлетается от взрывов (props.js).
export const HX = 34, HZ = 24;
const c = (kind, x, z, r, h, o = {}) => ({ kind, x, z, r, h, ...o });
const b = (kind, x, z, hx, hz, h, o = {}) => ({ kind, x, z, hx, hz, h, ...o });
// lt – насколько легко взрыв уносит предмет; box – полуразмеры, если еда не круглая; yaw – начальный поворот
export const FOODS = [
  { id: 'pizza', name: 'Пицца', x: -23, z: -12, r: 2.3, h: 0.7, lt: 1.1 },
  { id: 'cheese', name: 'Сыр', x: -4, z: -15, r: 1.9, h: 1.9, box: [1.95, 1.5] },
  { id: 'melon', name: 'Арбуз', x: 13.5, z: -15.5, r: 2.3, h: 2.7, box: [2.6, 0.55], yaw: 0.4 },
  { id: 'cookie', name: 'Печенье', x: 28, z: -3, r: 1.9, h: 0.8, lt: 1.2 },
  { id: 'donut', name: 'Пончик', x: 21, z: 15, r: 2.1, h: 1.55 },
  { id: 'egg', name: 'Яичница', x: 3, z: 17, r: 2.4, h: 0.6 },
  { id: 'sausage', name: 'Сосиска', x: -17, z: 16, r: 1.6, h: 1.25, box: [1.95, 0.62], yaw: 0.5 },
  { id: 'sugar', name: 'Сахар', x: -28, z: 5, r: 1.5, h: 2.2, box: [1.1, 1.1], yaw: 0.3 },
];
export const SOLID = [
  c('leg', -12, -5, 1.5, 60), c('leg', 12, -5, 1.5, 60), c('leg', -12, 8, 1.5, 60), c('leg', 12, 8, 1.5, 60),
  c('chair', -3.5, 3, 0.8, 60), c('chair', 3.5, 3, 0.8, 60), c('chair', -3.5, 10, 0.8, 60), c('chair', 3.5, 10, 0.8, 60),
  b('cereal', -21, 2, 3, 1.2, 8.4, { lt: 0.95 }), c('mug', 20, 4, 2.2, 4.6, { lt: 0.8 }), b('matches', 2, -7, 2.6, 1.4, 1.5, { lt: 1.15 }), c('can', -28, -19, 2, 5.6, { lt: 0.75 }),
  b('milk', 27, -17, 2, 2, 8.9, { lt: 0.65 }), c('bottle', 29, 11, 1.6, 8.3, { lt: 0.7 }), c('cork', -7, 19, 0.9, 1.8, { lt: 1.35 }), c('cork', 8.5, 0, 0.9, 1.8, { lt: 1.35 }), c('onion', -30, 18, 2.4, 4, { lt: 0.8 }),
  b('lump', -30.4, 7.2, 0.56, 0.56, 1.12, { lt: 1.35, yaw: 0.5 }), b('lump', -25.6, 6.6, 0.56, 0.56, 1.12, { lt: 1.35, yaw: 1.1 }), b('lump', -26.4, 2.6, 0.56, 0.56, 1.12, { lt: 1.35, yaw: 0.2 }),
  ...FOODS.map((f) => ({ ...(f.box ? b('food', f.x, f.z, ...f.box, f.h) : c('food', f.x, f.z, f.r, f.h)), id: f.id, yaw: f.yaw, lt: f.lt })),
];
export const FOOD0 = SOLID.length - FOODS.length; // номер первой еды среди предметов
export const HOME = SOLID.map((s) => [s.x, s.h / 2, s.z, 0, Math.sin((s.yaw || 0) / 2), 0, Math.cos((s.yaw || 0) / 2)]);
/** След предмета на полу в любом положении: круг, если стоит, иначе повёрнутый прямоугольник. off – летит над головами. */
export function footprint(i, [x, y, z, a, b2, c2, w]) {
  const s = SOLID[i], hx = s.r || s.hx, hy = s.h / 2, hz = s.r || s.hz; if (s.h > 40) return s;
  const X = [1 - 2 * (b2 * b2 + c2 * c2), 2 * (a * b2 + w * c2), 2 * (a * c2 - w * b2)], Y = [2 * (a * b2 - w * c2), 1 - 2 * (a * a + c2 * c2), 2 * (b2 * c2 + w * a)], Z = [2 * (a * c2 + w * b2), 2 * (b2 * c2 - w * a), 1 - 2 * (a * a + b2 * b2)];
  const ext = (ux, uy, uz) => { const p = Math.abs(X[0] * ux + X[1] * uy + X[2] * uz) * hx, q = Math.abs(Y[0] * ux + Y[1] * uy + Y[2] * uz) * hy, r = Math.abs(Z[0] * ux + Z[1] * uy + Z[2] * uz) * hz; return q + (s.r ? Math.hypot(p, r) : p + r); };
  const e = ext(0, 1, 0), o = { id: s.id, kind: s.kind, x, z, h: y + e, lo: y - e, off: y - e > 2.6 }; if (s.r && Math.abs(Y[1]) > 0.94) { const l = Math.hypot(X[0], X[2]) || 1; return { ...o, flat: Y[1] > 0.94, r: s.r, c: X[0] / l, s: X[2] / l }; }
  let u = null, m = -1; for (const [v, l] of s.r ? [[Y, hy]] : [[X, hx], [Y, hy], [Z, hz]]) { const q = Math.hypot(v[0], v[2]) * l; if (q > m) { m = q; u = v; } } const l = Math.hypot(u[0], u[2]) || 1, c = u[0] / l, k = u[2] / l;
  return { ...o, flat: Y[1] > 0.94, c, s: k, hx: ext(c, 0, k), hz: ext(-k, 0, c) };
}
export const FLOOR0 = SOLID.map((_, i) => footprint(i, HOME[i])); // следы предметов в начале раунда
export const R = 0.55, EATR = 1.8; // радиус таракана и зона вокруг еды
export const near = (f, x, z) => Math.hypot(x - f.x, z - f.z) < f.r + EATR;
const PUSH = 0.6; // за один шаг предмет сдвигает таракана не дальше этого
const inside = (x, z) => Math.abs(x) <= HX - R + 1e-6 && Math.abs(z) <= HZ - R + 1e-6;

// Верх еды, пока она лежит как надо: u, v – место в осях самого предмета
const TOP = {
  pizza: (u, v) => { const r = 2.3, t = (1.25 * r - v) / (2 * r); return t < -0.08 || -v > 1.1 * r || Math.abs(u) > 0.95 * r * Math.min(1, t) + 0.3 ? -1 : -v > 0.72 * r ? 0.76 : 0.5; },
  cheese: (u, v) => { const r = 1.9; return Math.abs(v) > 0.8 * r * (1 - (u + r) / (2.05 * r)) + 0.3 || u < -r - 0.2 ? -1 : 1.88; },
  egg: (u, v) => { const d = Math.hypot(u - 0.2, v - 0.1); return d < 1 ? 0.34 + 0.6 * Math.sqrt(1 - d * d) : 0.36; },
  cookie: (u, v) => 0.52 + 0.28 * Math.sqrt(Math.max(0, 1 - (u * u + v * v) / 3.3)),
  donut: (u, v) => { const d = Math.hypot(u, v) - 1.344; return Math.max(d < 0 ? 1.38 : 0.9, 0.88 + 0.76 * Math.sqrt(Math.max(0, 1 - d * d / 0.63))); },
  sausage: (u, v) => 0.62 + 0.62 * Math.sqrt(Math.max(0.2, 1 - v * v / 0.5)), melon: () => 2.62,
};
/** Высота опоры в точке или −1, если над этим местом предмета нет. */
export function crown(s, x, z) {
  if (s.off || s.h > 40) return -1; const dx = x - s.x, dz = z - s.z, c = s.c ?? 1, k = s.s ?? 0, u = dx * c + dz * k, v = dz * c - dx * k, pad = 0.15;
  if (s.flat && s.id === 'pizza') return TOP.pizza(u, v); if (s.r ? Math.hypot(dx, dz) > s.r + pad : Math.abs(u) > s.hx + pad || Math.abs(v) > s.hz + pad) return -1;
  return s.flat && TOP[s.id] ? TOP[s.id](u, v) : s.h;
}
/** На чём стоит тот, чьи лапы не выше reach. */
export function ground(x, z, reach, S = FLOOR0) { let g = 0; for (const s of S) if (!s.off && s.h < 40) { const t = crown(s, x, z); if (t > g && t <= reach) g = t; } return g; }

/** Выталкивает точку из препятствий и стен; через то, что ниже y + step, она переступает. */
export function solve(p, S = FLOOR0, y = 0, step = 0.25) {
  for (const s of S) {
    if (s.off) continue; if (y > 0 || step > 0.25) { const t = crown(s, p.x, p.z); if ((t < 0 ? s.h : t) <= y + step) continue; } const dx = p.x - s.x, dz = p.z - s.z; let x, z;
    if (s.r) {
      const d = Math.hypot(dx, dz) || 1e-6, m = s.r + R; if (d >= m) continue; x = s.x + dx / d * m; z = s.z + dz / d * m;
      if (!inside(x, z)) { // зажало у стены: выходим вдоль неё
        const cx = Math.max(-HX + R, Math.min(HX - R, x)), cz = Math.max(-HZ + R, Math.min(HZ - R, z)); if (cx !== x) { x = cx; z = s.z + Math.sign(dz || 1) * Math.sqrt(Math.max(0, m * m - (x - s.x) ** 2)); } else { z = cz; x = s.x + Math.sign(dx || 1) * Math.sqrt(Math.max(0, m * m - (z - s.z) ** 2)); }
      }
    } else {
      const u = dx * s.c + dz * s.s, v = dz * s.c - dx * s.s, a = s.hx + R, b = s.hz + R; if (Math.abs(u) >= a || Math.abs(v) >= b) continue;
      let best = 1e9; for (const [U, V] of [[a, v], [-a, v], [u, b], [u, -b]]) { const X = s.x + U * s.c - V * s.s, Z = s.z + U * s.s + V * s.c, q = Math.abs(U - u) + Math.abs(V - v) + (inside(X, Z) ? 0 : 100); if (q < best) { best = q; x = X; z = Z; } }
    }
    const l = Math.hypot(x - p.x, z - p.z), m = y > 0.3 && s.h < 3.2 ? 0.16 : PUSH, k = l > m ? m / l : 1; // с края предмета соскальзывает плавно
    p.x += (x - p.x) * k; p.z += (z - p.z) * k;
  }
  p.x = Math.max(-HX + R, Math.min(HX - R, p.x)); p.z = Math.max(-HZ + R, Math.min(HZ - R, p.z));
}
/** Есть ли прямой проход из a в b. */
export function clear(ax, az, bx, bz, pad = R + 0.1, S = FLOOR0) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-6;
  return !S.some((s) => {
    if (s.off) return false;
    if (s.r) { const t = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.z - az) * dz) / L2)); return Math.hypot(ax + dx * t - s.x, az + dz * t - s.z) < s.r + pad; }
    let t0 = 0, t1 = 1; const ox = ax - s.x, oz = az - s.z;
    for (const [o, d, h] of [[ox * s.c + oz * s.s, dx * s.c + dz * s.s, s.hx + pad], [oz * s.c - ox * s.s, dz * s.c - dx * s.s, s.hz + pad]]) {
      if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) return false; continue; }
      const a = (-h - o) / d, b2 = (h - o) / d; t0 = Math.max(t0, Math.min(a, b2)); t1 = Math.min(t1, Math.max(a, b2));
    }
    return t0 < t1;
  });
}
export const within = (s, x, z, pad) => { if (s.off) return false; const dx = x - s.x, dz = z - s.z; return s.r ? Math.hypot(dx, dz) < s.r + pad : Math.abs(dx * s.c + dz * s.s) < s.hx + pad && Math.abs(dz * s.c - dx * s.s) < s.hz + pad; };
export const free = (x, z, pad = R, S = FLOOR0) => Math.abs(x) < HX - pad && Math.abs(z) < HZ - pad && !S.some((s) => within(s, x, z, pad));
