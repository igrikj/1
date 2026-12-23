// Предметы, которые можно схватить и кинуть, и то, что держат в руках.
import * as THREE from 'three';
import { Baker, sph, cyl, box, caps, cone, tor, lathe, tube, blob, shade } from './geo.js';

const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
const gold = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.55 });
const make = {
  chair() {
    const g = new Baker(), m = new Baker(), C = '#dcb45c';
    // начало координат – центр сиденья
    for (const x of [-0.19, 0.19]) {
      g.add(cyl(0.016, 0.013, 0.42, 10), C, [x, -0.225, -0.18]);
      g.add(tube([[x, -0.44, 0.22], [x, -0.2, 0.2], [x, 0.05, 0.195], [x * 0.98, 0.35, 0.21], [x * 0.95, 0.52, 0.235]], 0.015, 18, 8), C);
      g.add(cyl(0.009, 0.009, 0.36, 8), C, [x, -0.28, 0.01], [Math.PI / 2, 0, 0]);
    }
    for (const y of [0.5, 0.4, 0.13]) g.add(tube([[-0.185, y, 0.222], [0, y + (y > 0.45 ? 0.025 : 0), 0.24], [0.185, y, 0.222]], y > 0.45 ? 0.016 : 0.01, 12, 8), C);
    for (let i = 0; i < 6; i++) g.add(cyl(0.007, 0.007, 0.27, 8), C, [-0.125 + i * 0.05, 0.265, 0.222], [0.06, 0, 0]);
    for (const z of [-0.18, 0.18]) g.add(cyl(0.009, 0.009, 0.37, 8), C, [0, -0.32, z], [0, 0, Math.PI / 2]);
    g.add(box(0.43, 0.03, 0.42, 0.012), C, [0, 0, 0]);
    m.add(box(0.41, 0.06, 0.4, 0.028, 3), '#fbf6ea', [0, 0.03, 0]);
    // бант сзади
    for (const s of [-1, 1]) m.add(blob(0.075, () => 1, 14, 10), '#f0a9b9', [s * 0.075, 0.33, 0.27], [0, 0, s * 0.35], [1.2, 0.75, 0.35]).add(box(0.045, 0.24, 0.01, 0.004), '#f0a9b9', [s * 0.035, 0.18, 0.268], [0.05, 0, s * 0.18]);
    m.add(sph(0.026), '#e58ba0', [0, 0.33, 0.285]);
    return [g, m];
  },
  melon() { const b = new Baker(); const g = blob(0.17, () => 1, 40, 24); b.add(g, '#2f6b2f'); for (let i = 0; i < 10; i++) { const a = i * 0.628; b.add(tube(Array.from({ length: 9 }, (_, k) => { const p = (k / 8) * 2.7 + 0.22, w = a + Math.sin(k * 2.1) * 0.07; return [Math.cos(w) * Math.sin(p) * 0.167, Math.cos(p) * 0.167, Math.sin(w) * Math.sin(p) * 0.167]; }), 0.012, 20, 6), '#8fc255'); } b.add(tube([[0, 0.16, 0], [0.01, 0.19, 0], [0.03, 0.205, 0.01]], 0.008, 8, 6), '#7a6a3a'); return [null, b]; },
  cake() { const b = new Baker(); const w = new THREE.CylinderGeometry(0.17, 0.17, 0.024, 10, 1, false, -0.42, 0.84); for (let k = 0; k < 5; k++) b.add(w, k % 2 ? '#f6e3b8' : '#c98a4b', [0, -0.05 + k * 0.024, -0.09]); const side = new THREE.BoxGeometry(0.172, 0.12, 0.002); for (const s of [-1, 1]) for (let k = 0; k < 5; k++) b.add(new THREE.BoxGeometry(0.17, 0.024, 0.003), k % 2 ? '#f6e3b8' : '#b97a3e', [s * 0.0345, -0.05 + k * 0.024, -0.0125], [0, s * (Math.PI / 2 - 0.42) * -1 + (s > 0 ? Math.PI : 0), 0]); void side; b.add(new THREE.CylinderGeometry(0.176, 0.176, 0.02, 12, 1, false, -0.43, 0.86), '#fff7ee', [0, 0.066, -0.09]); for (let i = 0; i < 6; i++) { const a = -0.36 + i * 0.145; b.add(sph(0.02, 9, 7), '#ffffff', [Math.sin(a) * 0.16, 0.085, -0.09 + Math.cos(a) * 0.16]); } b.add(sph(0.024, 10, 8), '#d3222f', [0, 0.095, 0.0]).add(sph(0.03, 8, 6), '#fff', [0, 0.075, 0]); return [null, b]; },
  tomato() { const b = new Baker(); b.add(blob(0.06, (x, y, z) => 1 + 0.05 * Math.cos(Math.atan2(x, z) * 5) * (1 - Math.abs(y)) - 0.12 * Math.max(0, y) ** 6, 24, 16), '#d92b1f', [0, 0, 0], [0, 0, 0], [1.05, 0.86, 1.05]); for (let i = 0; i < 5; i++) b.add(cone(0.009, 0.035, 5), '#3f8a3a', [Math.cos(i * 1.257) * 0.016, 0.048, Math.sin(i * 1.257) * 0.016], [Math.sin(i * 1.257) * 1.25, 0, -Math.cos(i * 1.257) * 1.25]); b.add(cyl(0.004, 0.005, 0.022, 6), '#3f8a3a', [0, 0.06, 0]); return [null, b]; },
  apple() { const b = new Baker(); b.add(blob(0.056, (x, y, z) => 1 - 0.16 * Math.max(0, Math.abs(y)) ** 8 - (y < 0 ? 0.07 * -y : 0), 22, 16), '#7fb534').add(sph(0.03, 10, 8), '#d8583a', [0.03, 0.012, 0.012], [0, 0, 0], [0.93, 1.1, 1]).add(tube([[0, 0.044, 0], [0.004, 0.062, 0], [0.012, 0.074, 0]], 0.003, 6, 5), '#5b3b20').add(sph(0.016, 8, 6), '#4c8c3f', [0.022, 0.07, 0], [0, 0, 0.5], [1.2, 0.25, 0.6]); return [null, b]; },
  orange() { const b = new Baker(); b.add(blob(0.06, (x, y, z) => 1 + 0.01 * Math.sin(x * 40) * Math.sin(y * 40) * Math.sin(z * 40), 26, 18), '#f08a1d').add(cyl(0.007, 0.009, 0.007, 8), '#4c7a3a', [0, 0.06, 0]); return [null, b]; },
  chicken() { const b = new Baker(), C = '#c57a34'; b.add(blob(0.11, (x, y, z) => 1 + 0.1 * Math.max(0, y) * Math.abs(Math.cos(x * 2)) + 0.012 * Math.sin(x * 30 + z * 24), 26, 18), C, [0, 0, 0], [0, 0, 0], [0.92, 0.82, 1.18]); for (const s of [-1, 1]) b.add(blob(0.055, (x, y, z) => 1, 16, 12), shade(C, -0.08), [s * 0.075, 0.0, 0.085], [0.5, s * 0.3, 0], [0.85, 0.9, 1.35]).add(caps(0.013, 0.05, 5, 8), '#f3e7d0', [s * 0.066, 0.045, 0.165], [1.1, 0, 0]).add(sph(0.017, 9, 7), '#f3e7d0', [s * 0.066, 0.06, 0.197]).add(blob(0.036, () => 1, 12, 9), shade(C, -0.12), [s * 0.098, 0.01, -0.04], [0, s * 0.4, 0], [0.6, 0.7, 1.6]); return [null, b]; },
  bread() { const b = new Baker(); b.add(caps(0.046, 0.46, 8, 16), '#cf924a', [0, 0, 0]); for (let i = 0; i < 6; i++) b.add(sph(0.032, 10, 8), '#f0d29a', [0, -0.2 + i * 0.08, 0.028], [0.7, 0, 0.4], [0.75, 0.4, 0.8]); return [null, b]; },
  tray() { const b = new Baker(), g = new Baker(); g.add(lathe([[0, 0], [0.19, 0], [0.205, 0.012], [0.22, 0.016], [0.22, 0.02], [0.2, 0.017], [0.185, 0.005], [0, 0.005]], 36), '#d5dade'); return [g, b]; },
  drops() { const b = new Baker(); b.add(cyl(0.028, 0.03, 0.08, 14), '#8a4a16').add(cyl(0.0295, 0.0305, 0.035, 14), '#f7f2e4', [0, -0.005, 0]).add(cyl(0.012, 0.016, 0.03, 10), '#22242a', [0, 0.054, 0]).add(sph(0.014, 9, 7), '#c43a3a', [0, 0.078, 0]); return [null, b]; },
};
const cache = {};
/** Модель предмета: сетка с общими геометриями. */
export function thing(kind) {
  cache[kind] ??= make[kind]().map((b, i) => (b && b.g.length ? [b.merge(), i ? mat : gold] : null)).filter(Boolean);
  const g = new THREE.Group();
  for (const [geo, m] of cache[kind]) { const q = new THREE.Mesh(geo, m); q.castShadow = true; q.receiveShadow = true; g.add(q); }
  return g;
}
export const THING_KINDS = Object.keys(make);
