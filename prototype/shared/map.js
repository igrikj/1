// Карта ресторана «Лебедь». Используется и сервером, и клиентом.
// Плоскость пола – x/z, высота – y. Прямоугольник: [x0, z0, x1, z1].

const T = 0.1; // половина толщины стены

/** Стена вдоль оси с проёмами. axis 'x' – стена стоит на x = at и тянется по z. */
function wall(axis, at, from, to, gaps = [], h = 3) {
  const out = [];
  let cur = from;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a > cur) out.push([cur, a]);
    cur = b;
  }
  if (cur < to) out.push([cur, to]);
  return out.map(([a, b]) => ({
    r: axis === 'x' ? [at - T, a - T, at + T, b + T] : [a - T, at - T, b + T, at + T],
    h,
  }));
}

// Двери. solid – закрытая дверь не просвечивает.
export const DOORS = [
  { id: 'kitchen', axis: 'x', at: 12, a: -6.5, b: -4.7, solid: true },
  { id: 'back', axis: 'z', at: 0, a: 16, b: 17.8, solid: true },
  { id: 'main', axis: 'x', at: 12, a: 4, b: 6.4, solid: false },
  { id: 'cold', axis: 'x', at: 20, a: -7.6, b: -5.8, solid: true },
  { id: 'cloak', axis: 'x', at: -12, a: 5, b: 6.8, solid: true },
];
for (const d of DOORS) {
  const m = (d.a + d.b) / 2;
  d.x = d.axis === 'x' ? d.at : m;
  d.z = d.axis === 'x' ? m : d.at;
  d.r = d.axis === 'x' ? [d.at - 0.05, d.a, d.at + 0.05, d.b] : [d.a, d.at - 0.05, d.b, d.at + 0.05];
}
const gap = (id) => { const d = DOORS.find((q) => q.id === id); return [d.a, d.b]; };

export const WALLS = [
  ...wall('z', -9, -12, 25),
  ...wall('z', 9, -16, 12),
  ...wall('x', -12, -9, 9, [gap('cloak')]),
  ...wall('x', 12, -9, 9, [gap('kitchen'), gap('main')]),
  ...wall('z', 0, 12, 26, [gap('back')]),
  ...wall('x', 20, -9, 0, [gap('cold')]),
  ...wall('x', 25, -9, -4),
  ...wall('z', -4, 20, 25),
  ...wall('x', -16, 3, 9),
  ...wall('z', 3, -16, -12),
  // забор двора: через него видно, но не перелезть
  ...wall('x', 26, 0, 9, [], 1.1),
  ...wall('z', 9, 12, 26, [], 1.1),
];

// Мебель-коробки
export const BOXES = [
  { id: 'coupleTable', r: [-10.1, -2.1, -9.1, 2.1], h: 0.8 },
  { id: 'sofa', r: [-10.9, -8.9, -7.1, -8.35], h: 0.5 },
  { id: 'bar', r: [9.2, 0.2, 10.1, 2.8], h: 1.05 },
  { id: 'dj', r: [4.6, -8.7, 6.2, -7.9], h: 1 },
  { id: 'stove', r: [13.2, -8.8, 19, -8.1], h: 0.95 },
  { id: 'island', r: [15, -5.4, 18, -4.4], h: 0.95 },
  { id: 'shelf', r: [12.2, -2.6, 12.9, -0.5], h: 1.1 },
  { id: 'coldShelf', r: [21, -8.8, 24.8, -8.3], h: 1.8 },
  { id: 'rack', r: [-15.8, 3.4, -15.2, 8.6], h: 1.7 },
  { id: 'taxi', r: [22.9, 2.6, 24.8, 6.9], h: 1.4 },
];

// Круглые столы
export const ROUNDS = [
  { id: 't1', x: -5, z: 5, r: 1.0, h: 0.78 },
  { id: 't2', x: 0.2, z: 6.2, r: 1.0, h: 0.78 },
  { id: 't3', x: 5.4, z: 5, r: 1.0, h: 0.78 },
  { id: 'cake', x: 8.6, z: -7.2, r: 0.75, h: 0.8 },
];

export const SEATS = [];
for (const t of ROUNDS.filter((q) => q.id !== 'cake')) {
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = t.x + Math.cos(a) * 1.55;
    const z = t.z + Math.sin(a) * 1.55;
    SEATS.push({ i: SEATS.length, table: t.id, x, z, yaw: Math.atan2(-(t.x - x), -(t.z - z)) });
  }
}
export const COUPLE_SEATS = {
  groom: { x: -10.75, z: -0.75, yaw: -Math.PI / 2 },
  bride: { x: -10.75, z: 0.75, yaw: -Math.PI / 2 },
};
export const SOFA_SEATS = [
  { x: -10.2, z: -7.92, yaw: Math.PI },
  { x: -9.0, z: -7.92, yaw: Math.PI },
  { x: -7.8, z: -7.92, yaw: Math.PI },
];

export const MIC = { x: 0, z: -7.4 };
export const DJ = { x: 5.4, z: -7.3 };
export const DANCE = { x: 0, z: -1.6, r: 2.7 };
export const PHOTO_ZONE = [-4.2, -8.7, 4.2, -4.9];
export const PHOTO_CAM = { x: 0, z: 0.9, yaw: 0 };
export const TAXI = { x: 21.9, z: 4.8, r: 1.9 };
export const COLD = [20.1, -8.9, 24.9, -4.1];
export const CLOAK = [-15.9, 3.1, -12.1, 8.9];
export const SHELF = { x: 13.3, z: -1.55 };
export const BAR = { x: 8.6, z: 1.5 };
export const SPAWN = { x: 14.5, z: -2.6 };

export const DRINK_SPOTS = [
  ...ROUNDS.filter((q) => q.id !== 'cake').map((t) => ({ id: t.id, x: t.x, z: t.z, reach: 2.1 })),
  { id: 'bar', x: 9.65, z: 1.5, reach: 2.2 },
];

export const BOUNDS = [-16.4, -9.4, 26.4, 9.4];
export const PLAYER_R = 0.34;

export const inRect = (r, x, z) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];

const SOLIDS = [...WALLS.map((w) => w.r), ...BOXES.map((b) => b.r)];

/** Выталкивает круг из стен и мебели. Меняет p.x / p.z. */
export function collide(p, rad = PLAYER_R) {
  for (let it = 0; it < 3; it++) {
    for (const b of SOLIDS) {
      const cx = Math.max(b[0], Math.min(p.x, b[2]));
      const cz = Math.max(b[1], Math.min(p.z, b[3]));
      let dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rad * rad) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        p.x = cx + (dx / d) * rad;
        p.z = cz + (dz / d) * rad;
      } else {
        // центр внутри коробки – выходим через ближайшую грань
        const l = p.x - b[0], r = b[2] - p.x, t = p.z - b[1], o = b[3] - p.z;
        const m = Math.min(l, r, t, o);
        if (m === l) p.x = b[0] - rad;
        else if (m === r) p.x = b[2] + rad;
        else if (m === t) p.z = b[1] - rad;
        else p.z = b[3] + rad;
      }
    }
    for (const c of ROUNDS) {
      const dx = p.x - c.x, dz = p.z - c.z;
      const d = Math.hypot(dx, dz) || 1e-6;
      const need = c.r + rad;
      if (d < need) { p.x = c.x + (dx / d) * need; p.z = c.z + (dz / d) * need; }
    }
  }
}

export function isFree(x, z, rad = PLAYER_R) {
  if (x < BOUNDS[0] || x > BOUNDS[2] || z < BOUNDS[1] || z > BOUNDS[3]) return false;
  for (const b of SOLIDS) {
    const cx = Math.max(b[0], Math.min(x, b[2]));
    const cz = Math.max(b[1], Math.min(z, b[3]));
    if ((x - cx) ** 2 + (z - cz) ** 2 < rad * rad) return false;
  }
  for (const c of ROUNDS) if (Math.hypot(x - c.x, z - c.z) < c.r + rad) return false;
  return true;
}

/** Общий шаг движения игрока: одинаковый на клиенте и на сервере. */
export function moveStep(p, mx, mz, speed, dt) {
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  p.x += mx * speed * dt;
  p.z += mz * speed * dt;
  collide(p);
}

function segHitsRect(x0, z0, x1, z1, b) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dz = z1 - z0;
  for (const [p, q] of [[-dx, x0 - b[0]], [dx, b[2] - x0], [-dz, z0 - b[1]], [dz, b[3] - z0]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return t0 <= t1;
}

const TALL = WALLS.filter((w) => w.h > 2).map((w) => w.r);
/** Видно ли точку B из точки A. openDoors – множество открытых дверей. */
export function canSee(x0, z0, x1, z1, openDoors) {
  for (const b of TALL) if (segHitsRect(x0, z0, x1, z1, b)) return false;
  for (const d of DOORS) {
    if (d.solid && !openDoors.has(d.id) && segHitsRect(x0, z0, x1, z1, d.r)) return false;
  }
  return true;
}

export const forward = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
export const yawTo = (x0, z0, x1, z1) => Math.atan2(-(x1 - x0), -(z1 - z0));
export function angDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
