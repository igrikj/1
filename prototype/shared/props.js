import { SEATS, ROUNDS } from './map.js';

// Всё, что можно схватить и кинуть. v – скорость броска на полном замахе, м/с
export const KINDS = {
  chair: { name: 'стул', v: 9.5, heavy: true },
  melon: { name: 'арбуз', v: 9.5, r: 0.17, d: 420, heavy: true },
  cake: { name: 'кусок торта', v: 12, r: 0.1, d: 300, splat: true },
  tomato: { name: 'помидор', v: 14, r: 0.06, d: 600, splat: true, fruit: true },
  apple: { name: 'яблоко', v: 14, r: 0.055, d: 700, fruit: true },
  orange: { name: 'апельсин', v: 14, r: 0.06, d: 650, fruit: true },
  chicken: { name: 'курица', v: 12, r: 0.12, d: 450, fruit: true },
  bread: { name: 'багет', v: 11, cap: [0.24, 0.045], d: 300 },
};
export const KIND_IDS = Object.keys(KINDS);

const table = (id) => ROUNDS.find((t) => t.id === id);
/** Где лежит еда в начале и куда её подносят снова. */
export const FOOD_SPOTS = [];
for (const id of ['t1', 't2', 't3']) {
  const t = table(id);
  ['tomato', 'apple', 'orange', 'chicken', 'bread', 'tomato'].forEach((k, i) => {
    const a = i * 1.05 + 0.3;
    FOOD_SPOTS.push({ k, x: t.x + Math.cos(a) * 0.5, y: t.h + 0.14, z: t.z + Math.sin(a) * 0.5 });
  });
}
FOOD_SPOTS.push(
  { k: 'melon', x: 9.65, y: 1.25, z: 0.6 }, { k: 'melon', x: 9.65, y: 1.25, z: 2.4 },
  { k: 'tomato', x: 15.6, y: 1.05, z: -4.9 }, { k: 'tomato', x: 15.9, y: 1.05, z: -4.8 },
  { k: 'melon', x: 17.4, y: 1.15, z: -4.9 }, { k: 'bread', x: 16.6, y: 1.05, z: -4.9 },
);
export const CHAIR_SPOTS = SEATS.map((s) => ({ k: 'chair', x: s.x, y: 0.46, z: s.z, yaw: s.yaw, seat: s.i }));
export const CAKE_PIECES = 12;
