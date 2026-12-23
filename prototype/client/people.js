// Персонажи: лепка по частям скелета, мимика, позы.
import * as THREE from 'three';
import { PARTS } from '../shared/body.js';
import { Baker, V, sph, cyl, box, caps, cone, tor, lathe, tube, surf, blob, profile, shade } from './geo.js';

const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
const veilMat = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.42, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false });

// ---------- внешность ----------
const SKIN = ['#f2c6a5', '#e8b48e', '#f6d3b8', '#d89f78', '#c98d65', '#f0bd9c'];
export const APRON = ['#e4572e', '#2e86ab', '#6a994e', '#f2b134', '#9b5de5', '#ef476f', '#118ab2', '#8d6e63'];
export const BOW_COLORS = ['#d62839', '#2667ff', '#ffc233'];

const LOOKS = {
  bride: { fem: 1, skin: SKIN[2], hair: 'updo', hairC: '#6b3f22', dress: '#fffdf8', gown: 1, veil: 1, lips: '#d6455d', lash: 1, pearls: 1, eye: '#4a7a3c' },
  groom0: { skin: SKIN[0], hair: 'side', hairC: '#3a2415', suit: '#23283a', bow: BOW_COLORS[0], eye: '#5b3b20' },
  groom1: { skin: SKIN[0], hair: 'side', hairC: '#3a2415', suit: '#23283a', bow: BOW_COLORS[1], eye: '#5b3b20', stubble: 1 },
  groom2: { skin: SKIN[0], hair: 'side', hairC: '#3a2415', suit: '#23283a', bow: BOW_COLORS[2], eye: '#5b3b20', bigNose: 1 },
  uncle: { skin: '#eba98a', hair: 'sides', hairC: '#7d7266', suit: '#6d4c35', shirt: '#f7e7b4', tie: '#b3202a', stache: '#6b6055', belly: 1, blush: 1, openJacket: 1, bigNose: 1, jaw: 1.13, eye: '#4a6b8a' },
  mil: { fem: 1, skin: SKIN[1], hair: 'perm', hairC: '#7b2d43', dress: '#5a2a6b', lips: '#a3163a', brow: 'angry', glasses: 'cat', pearls: 1, brooch: 1, sleeves: 1, stout: 1, lash: 1, eye: '#3b5b3b' },
  ex: { skin: SKIN[4], hair: 'quiff', hairC: '#17120f', suit: '#a01f3c', shirt: '#161616', openShirt: 1, chain: 1, brow: 'sad', stubble: 1, eye: '#3a2a1a', shoes: '#f2efe8' },
  granny: { fem: 1, old: 1, skin: SKIN[2], hair: 'scarf', hairC: '#c4303f', dress: '#4e6e58', cardigan: '#a98467', glasses: 'round', sleeves: 1, stout: 1, eye: '#5b7d99', grayBun: 1 },
  valera: { skin: SKIN[1], hair: 'buzz', hairC: '#6e4a2a', suit: '#4c6a8c', tie: '#e0a83a', eye: '#4c6a3c' },
  sveta: { fem: 1, skin: SKIN[0], hair: 'long', hairC: '#e3b75c', dress: '#e0497a', lips: '#d1204a', lash: 1, eye: '#2f76b5' },
  gena: { skin: SKIN[0], hair: 'curly', hairC: '#b4521f', suit: '#3f6b4d', shirt: '#f3f0e6', bow: '#e8c547', beard: '#b4521f', belly: 0.4, freckles: 1, eye: '#4a7a3c' },
  olya: { fem: 1, skin: SKIN[3], hair: 'bob', hairC: '#1f1a1c', dress: '#1f8a8a', lips: '#b8324a', lash: 1, eye: '#4a3020', earrings: 1 },
  pasha: { skin: SKIN[2], hair: 'tail', hairC: '#54402f', suit: '#7a5aa6', openShirt: 1, shirt: '#ffffff', beard: '#54402f', glasses: 'round', eye: '#466b8c' },
  photo: { skin: SKIN[3], hair: 'cap', hairC: '#2c3e50', suit: '#8a7f5c', vest: '#8a7f5c', shirt: '#3b4a57', beard: '#2b2119', camera: 1, eye: '#3b2a1a' },
};
const P_HAIR = [['side', '#4a2f1b'], ['curly', '#2a1c14'], ['long', '#8c4a2f'], ['buzz', '#c79a4b'], ['bob', '#5b2333'], ['quiff', '#7a4a22'], ['tail', '#1d1a1f'], ['perm', '#c9743c']];
export function playerLook(i) {
  const [hair, hairC] = P_HAIR[i % 8];
  const fem = hair === 'long' || hair === 'bob' || hair === 'perm';
  return { skin: SKIN[(i * 2 + 1) % 6], hair, hairC, waiter: APRON[i % 8], shirt: '#fbfbf7', bow: '#1b1b1f', pants: '#22242c', eye: ['#4a7a3c', '#3b5b8a', '#5b3b20'][i % 3], lash: fem ? 1 : 0, lips: fem ? '#c2475a' : null };
}
export const npcLook = (key) => LOOKS[key];

// ---------- туловище ----------
const MALE = [[0.158, -0.3], [0.168, -0.24], [0.162, -0.1], [0.176, 0.04], [0.196, 0.16], [0.192, 0.225], [0.15, 0.285], [0.08, 0.318], [0.066, 0.35]];
const FEM = [[0.168, -0.3], [0.178, -0.22], [0.15, -0.09], [0.134, -0.01], [0.15, 0.08], [0.17, 0.15], [0.16, 0.22], [0.115, 0.285], [0.062, 0.318], [0.055, 0.35]];

function torsoShape(L) {
  const r = profile(L.fem ? FEM : MALE);
  const belly = L.belly || (L.stout ? 0.35 : 0);
  const bell = (y) => Math.exp(-(((y + 0.09) / 0.17) ** 2));
  const sx = L.fem ? 1.06 : 1.16, sz = 0.8;
  // a = 0 – перед (−Z), растёт к правой руке персонажа
  return (a, y, off = 0) => {
    const R = r(y) + off, b = belly * bell(y);
    const f = Math.cos(a);
    const bust = L.fem ? 0.035 * Math.exp(-(((y - 0.13) / 0.075) ** 2)) * Math.max(0, f) ** 1.5 * (0.75 + 0.5 * Math.min(1, Math.abs(Math.sin(a)) * 2.2)) : 0;
    return [Math.sin(a) * (R * sx + b * 0.075), y, -(f * (R * sz + b * (f > 0 ? 0.15 : 0.03)) + bust)];
  };
}
/** Полоса на поверхности туловища: y от y0 до y1, углы от a0(y) до a1(y). */
const strip = (T, y0, y1, a0, a1, off, nu = 10, nv = 16) => {
  const at = (a, v) => (typeof a === 'function' ? a(v) : a);
  const g = surf((u, v) => T(at(a0, v) + (at(a1, v) - at(a0, v)) * u, y0 + (y1 - y0) * v, off), nu, nv);
  return at(a1, 0.5) > at(a0, 0.5) ? flipAll(g) : g;
};

function buildTorso(L) {
  const b = new Baker(), T = torsoShape(L);
  const full = (y0, y1, off, n = 40, m = 26) => strip(T, y0, y1, Math.PI, -Math.PI, off, n, m);
  const shirt = L.shirt || '#fbfaf5';
  // шея
  // у игрока шея с воротником и бабочкой отдельно: от первого лица их прячут вместе с головой
  (L.own ? (b.neck = new Baker()) : b).add(cyl(0.056, 0.064, 0.13, 16), L.skin, [0, 0.36, 0.004]);
  b.add(surf((u, v) => { const p = T(Math.PI - u * Math.PI * 2, -0.3); return [p[0] * v, -0.3, p[2] * v]; }, 30, 2), L.fem ? L.dress : L.pants || L.suit || '#222', [0, 0, 0], [0, 0, 0]);

  if (L.fem) {
    const c = L.dress;
    b.add(full(-0.3, 0.352, 0), c);
    if (L.gown) {
      b.add(strip(T, 0.13, 0.352, (v) => 0.95 * Math.max(0.15, v), (v) => -0.95 * Math.max(0.15, v), 0.004), L.skin);
      for (const s of [-1, 1]) b.add(sph(0.058), L.skin, [s * 0.222, 0.222, 0]);
      b.add(tube(Array.from({ length: 21 }, (_, i) => T((i / 20) * 6.283, -0.02, 0.004)), 0.013, 40), '#e9d9b6');
      for (let i = 0; i < 26; i++) { const a = (i * 2.4) % 6.283, y = 0.02 + ((i * 0.37) % 1) * 0.1; const p = T(a, y, 0.004); b.add(sph(0.006, 6, 5), '#fff6dc', p); }
    } else {
      b.add(strip(T, 0.2, 0.352, (v) => 0.75 * v, (v) => -0.75 * v, 0.004), L.skin);
      b.add(tube(Array.from({ length: 21 }, (_, i) => T((i / 20) * 6.283, -0.02, 0.003)), 0.014, 40), shade(c, -0.35));
      b.add(box(0.045, 0.035, 0.014, 0.006), '#e8c872', T(0, -0.02, 0.012));
      for (const s of [-1, 1]) b.add(sph(0.068), c, [s * 0.215, 0.225, 0], [0, 0, 0], [1, 0.95, 0.95]);
    }
    if (L.cardigan) {
      b.add(strip(T, -0.29, 0.3, (v) => 0.28 + 0.12 * v, (v) => 2 * Math.PI - 0.28 - 0.12 * v, 0.014, 44, 22), L.cardigan);
      for (const s of [-1, 1]) b.add(sph(0.076), L.cardigan, [s * 0.218, 0.222, 0]);
      for (let i = 0; i < 5; i++) b.add(sph(0.011, 8, 6), '#5b4636', T(0.33, -0.22 + i * 0.1, 0.022));
    }
    // юбка
    const len = L.gown ? 0.82 : L.old ? 0.62 : 0.42, wide = L.gown ? 0.36 : L.old || L.stout ? 0.12 : 0.15;
    const sk = surf((u, v) => {
      const a = Math.PI - u * Math.PI * 2, y = -0.06 - v * len;
      const p = T(a, Math.max(-0.29, y), 0.01), k = 1 + (v ** 1.15) * wide * 3.2 * (1 + 0.1 * Math.cos(a * (L.gown ? 11 : 9)) * v);
      return [p[0] * k, y, p[2] * k * (1 + 0.15 * v)];
    }, 72, 14);
    b.skirt = new Baker().add(flipAll(sk), c);
    if (L.gown) for (let j = 0; j < 3; j++) b.skirt.add(flipAll(surf((u, v) => {
      const a = Math.PI - u * Math.PI * 2, t = 0.45 + j * 0.19, y = -0.06 - t * len - v * 0.1;
      const p = T(a, -0.29, 0.012), k = 1 + (t ** 1.15) * wide * 3.2 * (1 + 0.1 * Math.cos(a * 11) * t) + 0.09 * v;
      return [p[0] * k, y, p[2] * k * (1 + 0.15 * t)];
    }, 72, 3)), '#f3ead9');
    else b.skirt.add(flipAll(surf((u, v) => {
      const a = Math.PI - u * Math.PI * 2, p = T(a, -0.29, 0.012), k = 1 + wide * 3.2 * (1 + 0.1 * Math.cos(a * 9));
      return [p[0] * k * (1 + 0.01 * v), -0.06 - len + 0.035 - v * 0.035, p[2] * k * 1.15];
    }, 72, 2)), shade(c, -0.3));
    if (L.pearls) for (let i = 0; i < 15; i++) { const a = -0.95 + (i / 14) * 1.9; const p = T(a, 0.315 - Math.cos(a) * 0.045, 0.012); b.add(sph(0.0115, 9, 7), '#fdf6e6', p); }
    if (L.brooch) { const p = T(0.45, 0.17, 0.012); b.add(sph(0.02, 10, 8), '#e2b33c', p, [0, 0, 0], [1, 1, 0.5]); b.add(sph(0.011, 8, 6), '#46d3c6', [p[0], p[1], p[2] - 0.01]); }
    return b;
  }

  // мужской верх
  const jac = L.suit, open = L.openJacket || L.belly;
  if (L.waiter) {
    b.add(full(-0.3, 0.33, 0), shirt);
    // жилет
    b.add(strip(T, -0.24, 0.27, (v) => 0.03 + 0.36 * v ** 1.6, 2 * Math.PI - 0.03, 0.011, 44, 22), '#2a2c36');
    b.add(strip(T, -0.24, 0.27, 0.03, (v) => -(0.03 + 0.36 * v ** 1.6), 0.011, 6, 22), '#2a2c36');
    for (let i = 0; i < 4; i++) b.add(sph(0.01, 8, 6), '#d9c27a', T(0, -0.18 + i * 0.07, 0.018));
    for (const s of [-1, 1]) b.add(sph(0.075), shirt, [s * 0.226, 0.215, 0]);
    // фартук
    b.apron = new Baker().add(flipAll(surf((u, v) => {
      const a = 1.15 - u * 2.3, y = -0.17 - v * 0.42, p = T(a, Math.max(-0.29, y), 0.02), k = 1 + v * 0.22 + 0.02 * Math.cos(a * 9) * v;
      return [p[0] * k, y + 0.17, p[2] * k];
    }, 24, 10)), L.waiter);
    b.add(tube(Array.from({ length: 21 }, (_, i) => T((i / 20) * 6.283, -0.17, 0.02)), 0.014, 40), shade(L.waiter, -0.2));
    b.add(box(0.075, 0.032, 0.008, 0.004), '#f7f3e3', T(0.5, 0.13, 0.016), [0, -0.5, 0]);
  } else {
    b.add(full(-0.3, 0.33, 0), shirt);
    const V0 = open ? 0.34 : 0.05, V1 = L.openShirt ? 0.5 : 0.4;
    const edge = (v) => V0 + (V1 - V0) * v ** 1.4;
    const fr = L.vest ? 0.012 : 0.016;
    b.add(strip(T, -0.31, 0.315, edge, (v) => 2 * Math.PI - edge(v), fr, 48, 24), jac);
    // лацканы
    if (!L.vest) for (const s of [-1, 1]) {
      const lap = strip(T, open ? -0.05 : 0.0, 0.31, (v) => { const w = open ? 0.42 + v * 0.58 : v; return s * edge(open ? w : 0.45 + v * 0.55); }, (v) => s * (edge(open ? 0.42 + v * 0.58 : 0.45 + v * 0.55) + 0.24 * Math.sin(Math.PI * Math.min(1, 0.2 + v * 0.75))), 0.024, 6, 16);
      b.add(lap, shade(jac, -0.32));
    } else for (const s of [-1, 1]) { b.add(box(0.075, 0.07, 0.03, 0.01), shade(jac, -0.15), T(s * 0.75, 0.08, 0.02), [0, -s * 0.75, 0]); b.add(box(0.085, 0.08, 0.035, 0.01), shade(jac, -0.15), T(s * 0.75, -0.14, 0.02), [0, -s * 0.75, 0]); }
    for (const s of [-1, 1]) b.add(sph(0.082), jac, [s * 0.226, 0.215, 0], [0, 0, 0], [1, 1, 0.98]);
    if (!open && !L.vest) for (let i = 0; i < 2; i++) b.add(sph(0.012, 10, 7), '#15151a', T(0.02, -0.1 - i * 0.085, 0.024), [0, 0, 0], [1, 1, 0.6]);
    if (open) for (let i = 0; i < 6; i++) b.add(sph(0.008, 8, 6), '#e9dfc0', T(0, -0.24 + i * 0.08, 0.006));
    // платочек
    if (!L.vest) { const p = T(-0.72, 0.14, 0.024); b.add(cone(0.026, 0.045, 5), L.bow || '#fff', p, [0, 0.72, 0.15], [1, 1, 0.3]); }
    if (L.openShirt) b.add(strip(T, 0.17, 0.33, (v) => 0.36 * v, (v) => -0.36 * v, 0.005), L.skin);
    if (L.chain) b.add(tube([-0.5, -0.3, -0.12, 0, 0.12, 0.3, 0.5].map((a) => T(a, 0.31 - Math.cos(a * 2.4) * 0.085, 0.012)), 0.006, 30), '#f0c33c');
    b.add(cyl(0.02, 0.02, 0.012, 14), '#c9c9cf', T(0, -0.285, 0.02), [Math.PI / 2, 0, 0]);
  }
  // воротник
  if (!L.openShirt) for (const s of [-1, 1]) (b.neck || b).add(box(0.062, 0.042, 0.012, 0.005), shirt, [s * 0.034, 0.327, -0.066], [0.5, -s * 0.45, s * 0.45]);
  if (L.tie) {
    b.add(box(0.036, 0.036, 0.024, 0.008), L.tie, T(0, 0.29, 0.022));
    const y1 = L.belly ? -0.06 : -0.17;
    b.add(strip(T, y1, 0.28, (v) => (v < 0.12 ? v * 1.35 : 0.17 - v * 0.07), (v) => -(v < 0.12 ? v * 1.35 : 0.17 - v * 0.07), 0.02, 4, 18), L.tie);
  }
  if (L.bow) {
    const p = T(0, 0.3, 0.03);
    for (const s of [-1, 1]) (b.neck || b).add(cone(0.032, 0.062, 12), L.bow, [s * 0.034, p[1], p[2]], [0, 0, s * Math.PI / 2], [1, 1, 0.5]);
    (b.neck || b).add(sph(0.014, 10, 8), shade(L.bow, -0.25), [0, p[1], p[2] - 0.004]);
  }
  if (L.camera) b.add(tube([T(1.9, 0.29, 0.02), T(0.7, 0.2, 0.025), T(0.1, 0.0, 0.03), T(-0.1, 0.0, 0.03), T(-0.7, 0.2, 0.025), T(-1.9, 0.29, 0.02)], 0.009, 40), '#1a1a1a');
  return b;
}
function flipAll(g) { const q = g.clone(), i = q.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } q.computeVertexNormals(); return q; }

// ---------- голова ----------
const R = 0.178;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function headShape(L) {
  const j = L.jaw || (L.fem ? 0.9 : 1);
  return (x, y, z) => {
    let k = 1 + 0.07 * Math.max(0, y); // макушка
    const low = smooth(0.05, -0.85, y);
    k *= 1 + low * (0.05 - 0.13 * Math.abs(x) * (2 - j) ** 2); // челюсть
    if (z < 0) k *= 1 + 0.035 * smooth(-0.35, -0.8, y) * smooth(0, -0.7, z); // подбородок
    k *= 1 - 0.05 * smooth(0.5, 1, Math.abs(z)) * (z > 0 ? 0 : 1) * smooth(0.5, 0, Math.abs(y + 0.1));
    return k;
  };
}

function hairFn(L) {
  const n = (x, y, z, f) => Math.sin(x * f + 1.3) * Math.sin(y * f * 1.1 + 0.4) * Math.sin(z * f * 0.9 + 2.1);
  // line(x) – высота линии волос спереди; сзади волосы спускаются ниже
  const cover = (x, y, z, front, back, soft = 0.12) => {
    const f = smooth(0.35, -0.45, z); // 1 спереди
    const line = back + (front - back) * f;
    return smooth(line - soft, line + soft, y);
  };
  const H = {
    side: (x, y, z) => { const c = cover(x, y, z, 0.52 + x * 0.22, -0.42); return 0.93 + c * (0.16 + 0.05 * smooth(-0.4, 0.5, -x) * smooth(0.2, 0.9, y) + 0.012 * Math.sin(x * 26 + z * 5)); },
    quiff: (x, y, z) => { const c = cover(x, y, z, 0.5, -0.4); return 0.93 + c * (0.13 + 0.2 * smooth(0.25, 0.85, y) * smooth(0.25, -0.75, z) + 0.012 * Math.sin(x * 24)); },
    buzz: (x, y, z) => { const c = cover(x, y, z, 0.5, -0.35, 0.06); return 0.95 + c * 0.085; },
    curly: (x, y, z) => { const c = cover(x, y, z, 0.42, -0.45); return 0.92 + c * (0.24 + 0.075 * n(x, y, z, 13)); },
    perm: (x, y, z) => { const c = cover(x, y, z, 0.4, -0.62); return 0.92 + c * (0.32 + 0.06 * n(x, y, z, 11)); },
    sides: (x, y, z) => { const c = cover(x, y, z, 0.9, -0.42) * smooth(0.62, 0.35, y); return 0.94 + c * (0.12 + 0.015 * Math.sin(y * 40)); },
    bob: (x, y, z) => { const c = cover(x, y, z, 0.42, -0.98, 0.1); return 0.92 + c * (0.2 + 0.09 * smooth(0.2, -0.8, y) + 0.01 * Math.sin(Math.atan2(x, z) * 26)); },
    long: (x, y, z) => { const c = cover(x, y, z, 0.5 - Math.abs(x) * 0.25, -0.98); return 0.92 + c * (0.18 + 0.01 * Math.sin(Math.atan2(x, z) * 30)); },
    updo: (x, y, z) => { const c = cover(x, y, z, 0.46 - x * 0.12, -0.5); return 0.93 + c * (0.17 + 0.012 * Math.sin(x * 22 + y * 8)); },
    tail: (x, y, z) => { const c = cover(x, y, z, 0.52, -0.45); return 0.94 + c * (0.11 + 0.008 * Math.sin(x * 30)); },
    scarf: (x, y, z) => { const c = cover(x, y, z, 0.5, -0.95, 0.05); return 0.93 + c * (0.2 + 0.014 * Math.sin(y * 16 + z * 8)); },
    cap: (x, y, z) => { const c = cover(x, y, z, 0.35, 0.05, 0.05); return 0.93 + c * 0.2; },
  };
  return H[L.hair] || H.side;
}

function buildHead(L) {
  const b = new Baker(), hs = headShape(L);
  const S = [0.94, 1.1, 0.98]; // голова чуть вытянута
  const on = (x, y, z, off = 0) => { const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l; const k = R * hs(x, y, z) + off; return [x * k * S[0], y * k * S[1], z * k * S[2]]; };
  b.add(blob(R, hs, 40, 30), L.skin, [0, 0, 0], [0, 0, 0], S);
  // уши
  for (const s of [-1, 1]) {
    if (['bob', 'long', 'perm', 'scarf'].includes(L.hair)) continue;
    b.add(sph(0.036, 14, 10), L.skin, [s * 0.168, -0.005, 0.012], [0, s * 0.35, 0], [0.42, 1.1, 0.75]);
    b.add(sph(0.022, 10, 8), shade(L.skin, -0.18), [s * 0.177, -0.004, 0.004], [0, s * 0.35, 0], [0.35, 1.1, 0.7]);
  }
  // нос
  const nz = L.bigNose ? 1.4 : L.fem ? 0.78 : 1;
  b.add(sph(0.027, 14, 10), L.blush ? '#e2745c' : shade(L.skin, -0.06), on(0, -0.12, -1, 0.012), [0, 0, 0], [nz, nz * 0.92, nz * 1.05]);
  b.add(caps(0.02, 0.05, 5, 12), L.skin, on(0, 0.08, -1, -0.012), [-0.3, 0, 0], [nz * 0.85, 1, 1]);
  // щёки
  if (L.blush || L.fem) for (const s of [-1, 1]) b.add(sph(0.032, 12, 8), shade(L.blush ? '#e5806a' : '#ee9c8f', 0.05), on(s * 0.62, -0.28, -0.8, -0.018), [0, -s * 0.65, 0], [1, 0.75, 0.55]);
  if (L.freckles) for (let i = 0; i < 12; i++) { const s = i % 2 ? 1 : -1; b.add(sph(0.0045, 5, 4), '#b8714a', on(s * (0.25 + (i * 0.17) % 0.4), -0.05 - (i * 0.11) % 0.2, -0.85, 0.001)); }
  if (L.old) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.add(tube([on(s * 0.66, 0.2 - i * 0.1, -0.72, 0.001), on(s * 0.78, 0.22 - i * 0.14, -0.6, 0.002)], 0.003, 5, 5), shade(L.skin, -0.22));
  if (L.stubble) b.add(blob(R * 1.012, (x, y, z) => hs(x, y, z) * (0.95 + 0.055 * smooth(-0.15, -0.4, y) * smooth(0.2, -0.3, z) * (1 - smooth(0.2, 0.05, Math.abs(x)) * smooth(-0.62, -0.5, y))), 40, 30), shade(L.skin, -0.3), [0, 0, 0], [0, 0, 0], S);
  if (L.beard) b.add(blob(R * 1.0, (x, y, z) => hs(x, y, z) * (0.93 + smooth(-0.05, -0.36, y - Math.abs(x) * 0.12) * smooth(0.35, -0.1, z) * (0.17 + 0.03 * Math.sin(x * 30) + (1 - Math.abs(x)) * 0.06) * (1 - 0.96 * smooth(0.36, 0.2, Math.abs(x)) * smooth(-0.62, -0.52, y) * (z < 0 ? 1 : 0))), 40, 30), L.beard, [0, 0, 0], [0, 0, 0], S);
  if (L.stache || (L.beard && L.hair !== 'cap')) for (const s of [-1, 1]) b.add(tube([on(0, -0.27, -1, 0.013), on(s * 0.16, -0.27, -1, 0.016), on(s * 0.32, -0.34, -0.95, 0.012), on(s * 0.42, -0.29, -0.9, 0.012)], L.stache ? 0.017 : 0.011, 14, 8), L.stache || L.beard);
  // брови
  const old = L.old ? '#cfcac4' : ['sides'].includes(L.hair) ? '#6b6055' : L.hair === 'scarf' || L.hair === 'cap' ? '#3b2a20' : shade(L.hairC, -0.25);
  const t = { angry: [0.3, 0.42, 0.44], sad: [0.52, 0.45, 0.33] }[L.brow] || [0.41, 0.47, 0.4];
  for (const s of [-1, 1]) b.add(tube([on(s * 0.18, t[0], -1, 0.006), on(s * 0.42, t[1], -0.95, 0.008), on(s * 0.64, t[2], -0.8, 0.005)], L.fem ? 0.0065 : 0.0105, 12, 7), old);
  // причёска
  const hf = hairFn(L); b.add(blob(R, (x, y, z) => hf(x, y, z) * Math.max(1, hs(x, y, z)), 48, 34), L.hairC, [0, 0, 0], [0, 0, 0], S);
  const hc = L.hairC;
  if (L.hair === 'long') for (let i = 0; i < 11; i++) { const a = -1.75 + i * 0.35, x = Math.sin(a) * 0.16, z = Math.cos(a) * 0.15 + 0.01; b.add(tube([[x, 0.02, z], [x * 1.2, -0.12, z * 1.18 + 0.01], [x * 1.12, -0.26, z * 1.2 + 0.02], [x * 1.2, -0.36 - (i % 3) * 0.02, z * 1.12]], 0.036, 12, 8), i % 2 ? hc : shade(hc, -0.1)); }
  if (L.hair === 'updo') { b.add(blob(0.085, (x, y, z) => 1 + 0.07 * Math.sin(Math.atan2(y, x) * 5 + z * 9)), hc, [0, 0.1, 0.165]); for (let i = 0; i < 7; i++) { const a = -1.2 + i * 0.4; b.add(sph(0.018, 9, 7), i % 2 ? '#ffffff' : '#f7c9d4', [Math.sin(a) * 0.15, 0.185 - Math.abs(a) * 0.03, 0.03 + Math.cos(a) * 0.05]); } for (const s of [-1, 1]) b.add(tube([[s * 0.165, 0.03, -0.05], [s * 0.185, -0.05, -0.065], [s * 0.17, -0.11, -0.06], [s * 0.185, -0.16, -0.05]], 0.008, 14, 6), hc); }
  if (L.hair === 'tail') { b.add(sph(0.03), '#c9403a', [0, 0.06, 0.185]); b.add(tube([[0, 0.06, 0.19], [0, 0.02, 0.25], [0.01, -0.09, 0.24], [0, -0.18, 0.21]], 0.036, 14, 9), hc); }
  if (L.hair === 'perm') { for (let i = 0; i < 46; i++) { const y = 0.95 - (i / 46) * 1.45, a = i * 2.4, q = Math.sqrt(Math.max(0, 1 - y * y)), z = Math.cos(a) * q; if (z < -0.35 && y < 0.55) continue; b.add(sph(0.042, 9, 7), i % 3 ? hc : shade(hc, -0.1), [Math.sin(a) * q * 0.2, y * 0.225, z * 0.205]); } }
  if (L.hair === 'curly') for (let i = 0; i < 38; i++) { const y = 0.98 - (i / 38) * 1.1, a = i * 2.4, q = Math.sqrt(Math.max(0, 1 - y * y)), z = Math.cos(a) * q; if (z < -0.3 && y < 0.5) continue; b.add(sph(0.034, 8, 6), i % 3 ? hc : shade(hc, -0.1), [Math.sin(a) * q * 0.188, y * 0.215, z * 0.195]); }
  if (L.hair === 'scarf') {
    for (let i = 0; i < 40; i++) { const y = 0.9 - (i / 40) * 1.5, a = i * 2.4, q = Math.sqrt(Math.max(0, 1 - y * y)), z = Math.cos(a) * q; if (z < -0.35 && y < 0.62) continue; const k = R * 1.135; b.add(sph(0.013, 7, 5), i % 2 ? '#f7e3a1' : '#ffffff', [Math.sin(a) * q * k * S[0], y * k * S[1], z * k * S[2]], [0, a, 0], [1, 1, 0.5]); }
    b.add(sph(0.032), hc, [0, -0.205, -0.075]); for (const s of [-1, 1]) b.add(cone(0.032, 0.1, 8), hc, [s * 0.045, -0.245, -0.09], [0.25, 0, s * 0.75], [1, 1, 0.45]);
    b.add(blob(R * 1.0, (x, y, z) => 0.93 + 0.13 * smooth(0.34, 0.5, y) * smooth(-0.2, -0.6, z)), '#d8d4cf', [0, 0, 0], [0, 0, 0], S);
  }
  if (L.hair === 'cap') { b.add(surf((u, v) => { const a = -1.05 + u * 2.1, r = 0.19 + v * 0.11 * Math.cos(a) ** 0.6; return [Math.sin(a) * (0.19 + v * 0.02), 0.075 - v * 0.02 + 0.02 * Math.cos(a), -Math.cos(a) * r]; }, 18, 4), shade(hc, -0.2)); b.add(flipAll(surf((u, v) => { const a = -1.05 + u * 2.1, r = 0.19 + v * 0.11 * Math.cos(a) ** 0.6; return [Math.sin(a) * (0.19 + v * 0.02), 0.066 - v * 0.02 + 0.02 * Math.cos(a), -Math.cos(a) * r]; }, 18, 4)), shade(hc, -0.35)); b.add(sph(0.014), shade(hc, 0.2), [0, 0.222, 0]); }
  if (L.earrings || L.pearls) for (const s of [-1, 1]) b.add(sph(0.014, 10, 8), L.earrings ? '#f1c74b' : '#fdf6e6', [s * 0.172, -0.062, 0]);
  // очки
  if (L.glasses) {
    const gc = L.glasses === 'cat' ? '#1c1c22' : '#5a4a3a';
    for (const s of [-1, 1]) {
      b.add(tor(0.046, 0.0065, 8, 24), gc, [s * 0.064, 0.022, -0.193], [0, -s * 0.22, L.glasses === 'cat' ? s * 0.18 : 0], [1.12, 0.92, 1]);
      if (L.glasses === 'cat') b.add(cone(0.014, 0.045, 7), gc, [s * 0.117, 0.056, -0.18], [0, 0, -s * 1.1]);
      b.add(tube([[s * 0.112, 0.03, -0.18], [s * 0.172, 0.03, -0.09], [s * 0.178, 0.02, 0.02]], 0.005, 10, 6), gc);
    }
    b.add(tube([[-0.02, 0.028, -0.198], [0, 0.036, -0.203], [0.02, 0.028, -0.198]], 0.005, 6, 6), gc);
  }
  return { b, on };
}

function buildFace(L, on) {
  const open = new Baker(), shut = new Baker(), smile = new Baker(), talk = new Baker(), lips = L.lips || shade(L.skin, -0.42);
  for (const s of [-1, 1]) {
    const p = on(s * 0.38, 0.12, -0.92, -0.02);
    open.add(sph(0.043, 20, 16), '#ffffff', p, [0, -s * 0.25, 0], [0.95, 1.08, 0.7]);
    const f = [p[0] + s * 0.001 - s * 0.004, p[1] - 0.002, p[2] - 0.0265];
    open.add(sph(0.0215, 16, 12), L.eye, f, [0, -s * 0.2, 0], [1, 1, 0.42]);
    open.add(sph(0.0125, 12, 10), '#0d0b0c', [f[0], f[1], f[2] - 0.006], [0, 0, 0], [1, 1, 0.5]);
    open.add(sph(0.0052, 8, 6), '#ffffff', [f[0] - 0.008, f[1] + 0.01, f[2] - 0.0105]);
    // верхнее веко
    open.add(new THREE.SphereGeometry(0.0455, 18, 8, 0, Math.PI * 2, 0, Math.PI * (L.brow === 'angry' ? 0.42 : L.brow === 'sad' || L.blush ? 0.4 : 0.31)), shade(L.skin, -0.08), p, [-0.12, -s * 0.25, L.brow === 'angry' ? s * 0.2 : L.brow === 'sad' ? -s * 0.2 : 0], [0.96, 1.08, 0.73]);
    if (L.lash) open.add(tube([[p[0] - s * 0.036, p[1] + 0.017, p[2] - 0.018], [p[0], p[1] + 0.034, p[2] - 0.029], [p[0] + s * 0.043, p[1] + 0.022, p[2] - 0.008], [p[0] + s * 0.056, p[1] + 0.034, p[2] - 0.002]], 0.0048, 14, 6), '#17110f');
    // закрытый глаз
    shut.add(sph(0.043, 18, 12), shade(L.skin, -0.06), p, [0, -s * 0.25, 0], [0.95, 1, 0.66]);
    shut.add(tube([-1, -0.5, 0, 0.5, 1].map((k) => [p[0] + k * 0.036, p[1] - 0.013 - 0.012 * (1 - k * k), p[2] - 0.0285 + 0.013 * k * k]), 0.0042, 12, 6), '#2a1c17');
  }
  const m = (x, y, o = 0.004) => on(x, y, -Math.sqrt(Math.max(0.05, 1 - x * x - y * y)), o);
  const w = L.fem ? 0.2 : 0.25, c = L.brow === 'angry' ? 0.05 : L.brow === 'sad' ? 0.03 : -0.05;
  smile.add(tube([m(-w, -0.45 - c * 0.2), m(-w * 0.5, -0.45 + c), m(0, -0.45 + c * 1.3), m(w * 0.5, -0.45 + c), m(w, -0.45 - c * 0.2)], L.lips ? 0.0105 : 0.0065, 18, 7), lips);
  if (L.lips) smile.add(sph(0.014, 10, 7), shade(lips, 0.08), m(0, -0.5 + c, 0.001), [0, 0, 0], [1.6, 0.7, 0.8]);
  talk.add(sph(0.036, 18, 12), '#4a1216', m(0, -0.47, -0.013), [0, 0, 0], [1.05, 1.0, 0.62]);
  talk.add(sph(0.022, 12, 8), '#e0646b', m(0, -0.56, -0.004), [0, 0, 0], [1.1, 0.55, 0.6]);
  talk.add(box(0.044, 0.012, 0.012, 0.004), '#ffffff', m(0, -0.375, -0.001));
  if (L.lips) talk.add(tor(0.036, 0.0065, 8, 22), lips, m(0, -0.47, 0.006), [0.05, 0, 0], [1.05, 1.02, 1]);
  return { open, shut, smile, talk };
}

// ---------- руки и ноги ----------
function hand(b, skin, y, s, glove) {
  const c = glove || skin;
  b.add(sph(0.034, 14, 10), c, [0, y, 0], [0, 0, 0], [0.62, 1.15, 1.05]);
  for (let i = 0; i < 4; i++) {
    const z = -0.026 + i * 0.0175, l = [0.036, 0.043, 0.04, 0.03][i];
    b.add(caps(0.0095, l * 0.7, 4, 8), c, [-s * 0.002, y - 0.043 - l * 0.2, z], [0, 0, s * 0.12]);
    b.add(caps(0.0088, l * 0.45, 4, 8), c, [-s * 0.012, y - 0.066 - l * 0.45, z], [0, 0, -s * 0.38]);
  }
  b.add(caps(0.0105, 0.028, 4, 8), c, [-s * 0.012, y - 0.016, -0.038], [-0.75, 0, -s * 0.25]);
}
function buildArm(L, s, glove) {
  const up = new Baker(), lo = new Baker();
  const bare = L.fem && !L.sleeves && !L.cardigan, sl = L.cardigan || (L.fem ? L.dress : L.waiter || L.vest ? L.shirt : L.suit);
  if (bare) {
    up.add(lathe([[0, -0.165], [0.034, -0.15], [0.038, -0.05], [0.045, 0.08], [0.046, 0.13], [0, 0.165]]), L.skin);
    up.add(sph(0.054, 16, 12), L.gown ? L.skin : L.dress, [0, 0.105, 0], [0, 0, 0], [1, 1.05, 1]);
    lo.add(lathe([[0, -0.13], [0.025, -0.115], [0.03, -0.02], [0.037, 0.08], [0.034, 0.14], [0, 0.165]]), L.skin);
    if (L.gown) lo.add(lathe([[0.027, -0.115], [0.0335, -0.02], [0.0405, 0.08], [0.0385, 0.12], [0.043, 0.13]]), '#fffaf0');
  } else {
    up.add(lathe([[0, -0.172], [0.045, -0.155], [0.05, -0.05], [0.06, 0.07], [0.066, 0.125], [0.05, 0.165], [0, 0.18]]), sl);
    up.add(tor(0.047, 0.006, 6, 20), shade(sl, -0.12), [0, -0.12, 0], [Math.PI / 2 + 0.2, 0, 0]);
    lo.add(lathe([[0, -0.098], [0.046, -0.1], [0.049, -0.085], [0.046, 0.02], [0.048, 0.11], [0.04, 0.155], [0, 0.17]]), sl);
    if (!L.fem) { lo.add(cyl(0.041, 0.043, 0.022, 18), L.shirt || '#fbfaf5', [0, -0.106, 0]); lo.add(sph(0.007, 8, 6), '#e0be54', [s * 0.044, -0.106, 0]); }
  }
  if (L.pearls && !L.gown) lo.add(tor(0.034, 0.008, 6, 16), '#e6c25c', [0, -0.115, 0], [Math.PI / 2, 0, 0]);
  hand(lo, L.skin, -0.145, s, glove);
  return [up, lo];
}
function buildLeg(L, s) {
  const up = new Baker(), lo = new Baker(), pants = L.pants || (L.vest ? '#4a4f58' : L.suit);
  if (L.fem) {
    const c = L.old ? '#6b5a4e' : L.skin;
    up.add(lathe([[0, -0.245], [0.04, -0.23], [0.054, -0.19], [0.066, -0.05], [0.082, 0.1], [0.085, 0.18], [0, 0.23]]), L.gown ? '#fff' : L.old ? '#6b5a4e' : L.skin);
    lo.add(lathe([[0, -0.2], [0.028, -0.18], [0.032, -0.1], [0.051, 0.05], [0.05, 0.14], [0.053, 0.2], [0.04, 0.24], [0, 0.255]]), c);
    const sh = L.gown ? '#ffffff' : L.old ? '#3d2f28' : shade(L.dress, -0.35);
    lo.add(blob(0.05, (x, y, z) => (y < -0.3 ? 0.86 : 1) * (1 + 0.1 * (z < 0 ? 1 : 0))), sh, [0, -0.205, -0.045], [L.old ? 0 : 0.2, 0, 0], [0.8, 0.62, 1.9]);
    if (!L.old) lo.add(cyl(0.012, 0.009, 0.07, 10), sh, [0, -0.205, 0.045]);
    return [up, lo];
  }
  up.add(lathe([[0, -0.25], [0.05, -0.235], [0.067, -0.2], [0.072, -0.05], [0.09, 0.12], [0.094, 0.19], [0, 0.24]]), pants);
  up.add(surf((u, v) => [(u - 0.5) * 0.006, -0.2 + v * 0.36, -0.071 - v * 0.02], 1, 6), shade(pants, 0.12));
  lo.add(lathe([[0, -0.175], [0.058, -0.178], [0.062, -0.165], [0.061, 0.0], [0.067, 0.13], [0.069, 0.2], [0.05, 0.255], [0, 0.27]]), pants);
  const sh = L.shoes || '#1a1412';
  lo.add(blob(0.055, (x, y, z) => (y < -0.35 ? 0.8 : 1) * (1 + 0.12 * (z < 0 ? 1 : 0) * (1 - Math.abs(x)))), sh, [0, -0.195, -0.048], [0, 0, 0], [0.92, 0.74, 2.0]);
  lo.add(box(0.1, 0.016, 0.24, 0.008), shade(sh, sh === '#1a1412' ? 0.03 : -0.4), [0, -0.232, -0.05]);
  lo.add(box(0.075, 0.02, 0.06, 0.006), shade(sh, sh === '#1a1412' ? 0.02 : -0.45), [0, -0.226, 0.045]);
  for (let i = 0; i < 3; i++) lo.add(caps(0.004, 0.034, 3, 6), shade(sh, 0.35), [0, -0.153 - i * 0.006, -0.055 - i * 0.022], [0, 0, Math.PI / 2]);
  return [up, lo];
}

// ---------- сборка ----------
const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), X = V(1, 0, 0), Y = V(0, 1, 0);
const q4 = () => new THREE.Quaternion();

function swanKit() {
  const body = new Baker(), head = new Baker(), wing = [new Baker(), new Baker()];
  body.add(blob(0.27, (x, y, z) => 1 + 0.05 * Math.sin(y * 22) * Math.abs(Math.sin(Math.atan2(x, z) * 7))), '#fdfdfb', [0, -0.08, 0.02], [0, 0, 0], [1, 1.1, 0.95]);
  for (let i = 0; i < 7; i++) body.add(cone(0.05, 0.22, 8), i % 2 ? '#ffffff' : '#eef0f2', [(i - 3) * 0.05, -0.12, 0.28], [1.9, 0, (i - 3) * 0.16], [1, 1, 0.4]);
  head.add(blob(R, (x, y, z) => 0.93 + 0.2 * smooth(0.42, 0.55, y + z * 0.75 + 0.15) + 0.2 * smooth(0.1, 0.4, z)), '#fdfdfb', [0, 0, 0], [0, 0, 0], [0.96, 1.12, 1]);
  head.add(tube([[0, 0.18, 0.02], [0, 0.34, 0.06], [0, 0.46, 0.0], [0, 0.48, -0.09]], 0.045, 20, 12), '#fdfdfb');
  head.add(sph(0.062), '#fdfdfb', [0, 0.475, -0.1]);
  head.add(cone(0.03, 0.12, 12), '#f28c28', [0, 0.46, -0.2], [-Math.PI / 2, 0, 0], [1.2, 1, 0.8]);
  head.add(sph(0.018), '#1a1a1a', [0, 0.475, -0.155]);
  for (const s of [-1, 1]) head.add(sph(0.012), '#111', [s * 0.045, 0.495, -0.13]);
  wing.forEach((w, i) => { const s = i ? 1 : -1; for (let k = 0; k < 6; k++) w.add(cone(0.035, 0.24, 8), k % 2 ? '#fff' : '#eceff1', [s * 0.03, -0.02 - k * 0.012, -0.05 + k * 0.03], [Math.PI, 0, s * 0.15], [0.5, 1, 1]); });
  return { body, head, wing };
}
let SWAN;

export class Person {
  constructor(L, scene) {
    this.L = L; this.g = new THREE.Group(); scene.add(this.g);
    const T = buildTorso(L), H = buildHead(L), F = buildFace(L, H.on), aL = buildArm(L, -1), aR = buildArm(L, 1), lL = buildLeg(L, -1), lR = buildLeg(L, 1);
    const list = [T, H.b, aL[0], aR[0], aL[1], aR[1], lL[0], lR[0], lL[1], lR[1]];
    this.parts = list.map((b) => { const m = b.mesh(skinMat); this.g.add(m); return m; });
    const face = (b, on) => { const m = b.mesh(skinMat, false); m.visible = on; this.parts[1].add(m); return m; };
    this.eOpen = face(F.open, true); this.eShut = face(F.shut, false); this.mSmile = face(F.smile, true); this.mTalk = face(F.talk, false);
    if (T.neck) { this.neck = T.neck.mesh(skinMat); this.parts[0].add(this.neck); }
    if (T.skirt) { const m = T.skirt.mesh(skinMat); m.material = skirtMat; this.parts[0].add(m); this.skirt = m; }
    if (T.apron) { const m = T.apron.mesh(skirtMat); m.position.y = -0.17; this.parts[0].add(m); this.apron = m; }
    if (L.veil) {
      const g = surf((u, v) => { const a = -1.5 + u * 3, r = 0.2 + v * 0.13 + 0.015 * Math.cos(a * 14) * v; return [Math.sin(a) * r, 0.17 - v * 0.95 + 0.03 * Math.cos(a), Math.cos(a) * r * 0.85 + 0.03 + v * 0.12]; }, 40, 12);
      const m = new THREE.Mesh(g, veilMat); this.parts[1].add(m);
    }
    // грязь на лице
    const c = new Baker(), t = new Baker();
    for (let i = 0; i < 16; i++) { const a = i * 2.4, q = 0.6 * Math.sqrt(i / 16); c.add(sph(0.05 - i * 0.0012, 10, 8), i % 4 === 3 ? '#e2566b' : i % 3 ? '#fffaf0' : '#f6dfc0', H.on(Math.sin(a) * q, Math.cos(a) * q - 0.05, -0.9, 0.006), [0, 0, 0], [1, 1, 0.55]); }
    for (let i = 0; i < 9; i++) { const a = i * 2.4, q = 0.55 * Math.sqrt(i / 9); t.add(sph(0.034 - i * 0.002, 9, 7), i % 3 ? '#cf2a1e' : '#e8563f', H.on(Math.sin(a) * q + 0.15, Math.cos(a) * q + 0.1, -0.9, 0.001), [0, 0, 0], [1, 1, 0.4]); }
    this.cake = c.mesh(skinMat, false); this.tom = t.mesh(skinMat, false);
    this.cake.visible = this.tom.visible = false;
    this.parts[1].add(this.cake, this.tom);
    // то, что держат в руке
    this.hold = new THREE.Group(); this.hold.position.set(0, -0.2, -0.02); this.parts[5].add(this.hold);
    if (L.camera) { const m = cameraModel(); m.position.set(0.0, -0.2, -0.05); this.parts[5].add(m); }
    if (L.pearls && L.gown) { const m = bouquet(); m.position.set(0.02, -0.17, -0.06); this.parts[5].add(m); }
    this.pos = PARTS.map(() => V()); this.quat = PARTS.map(() => q4());
    this.pose = null; this.blend = 0; this.old = null; this.ph = Math.random() * 10; this.walk = 0;
    this.blinkT = Math.random() * 4; this.talkT = 0;
  }
  dispose() { this.g.removeFromParent(); this.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }

  setSwan(on) {
    if (!!this.swan === on) return;
    if (on) {
      SWAN ??= swanKit();
      const kit = swanKit();
      this.swan = [[0, kit.body], [1, kit.head], [4, kit.wing[0]], [5, kit.wing[1]]].map(([i, b]) => { const m = b.mesh(skinMat); this.parts[i].add(m); return m; });
      if (this.apron) this.apron.visible = false;
    } else { this.swan.forEach((m) => m.removeFromParent()); this.swan = null; }
  }

  /** Поза по имени анимации. t – время, dt – шаг. */
  target(a, t, sp) {
    const p = { y: 0, tx: 0, ty: 0, tz: 0, hx: 0, hy: 0, hz: 0, lsx: 0.05, lsz: 0.08, rsx: 0.05, rsz: 0.08, le: 0.22, re: 0.22, lh: 0, rh: 0, lk: 0, rk: 0, lz: 0.02, rz: 0.02 };
    const s = Math.sin, w = this.walk, i = this.ph;
    const sit = a[0] === 's' && a !== 'sing' && a !== 'sn' || a[0] === 'S';
    const breathe = s(t * 1.7 + i) * 0.014;
    p.tx = breathe; p.hy = s(t * 0.45 + i) * 0.22; p.hx = s(t * 0.6 + i * 2) * 0.05;
    if (sit) {
      p.y = -0.4; p.lh = p.rh = 1.5; p.lk = p.rk = -1.45; p.lz = p.rz = 0.09; p.lsx = p.rsx = 0.55; p.le = p.re = 0.95; p.lsz = p.rsz = 0.12;
    }
    const act = sit && a.includes('+') ? a.split('+')[1] : a;
    switch (act) {
      case 'w': case 'r': {
        const k = act === 'r' ? 1.45 : 1;
        p.lh = s(w) * 0.5 * k; p.rh = -s(w) * 0.5 * k;
        p.lk = -Math.max(0, s(w - 1.1)) * 0.95 * k; p.rk = -Math.max(0, -s(w - 1.1)) * 0.95 * k;
        p.lsx = -s(w) * 0.5 * k; p.rsx = s(w) * 0.5 * k; p.le = p.re = act === 'r' ? 1.3 : 0.4;
        p.y = -0.025 + Math.abs(Math.cos(w)) * 0.03 * k; p.tx = act === 'r' ? -0.2 : -0.05; p.ty = s(w) * 0.1; p.tz = s(w) * 0.025; p.hx = act === 'r' ? 0.12 : 0.02; p.hy *= 0.3;
        break;
      }
      case 'c': case 'sc': p.lsx = p.rsx = 1.75 + s(t * 11 + i) * 0.22; p.le = p.re = 1.15; p.lsz = p.rsz = -0.28 + s(t * 11 + i) * 0.14; if (!sit) { p.y = Math.abs(s(t * 5.5 + i)) * 0.045; } p.hx = 0.1; break;
      case 'k': p.lsx = p.rsx = 0.9; p.le = p.re = 1.2; p.tx = -0.12; p.hx = 0.1; p.hz = 0.25; if (this.nearSit) { p.y = 0; } break;
      case 'l': p.hz = s(t * 1.3 + i) * 0.12; p.hx = -0.04 + Math.max(0, s(t * 2.6)) * 0.14; p.lsx = p.rsx = 0.45; p.le = p.re = 1.75; p.lsz = p.rsz = -0.22; p.hy = 0; break;
      case 'h': p.lsx = 2.6 + s(t * 22) * 0.4; p.rsx = 2.6 + s(t * 19 + 1) * 0.4; p.lsz = p.rsz = 0.5; p.le = p.re = 0.7; p.lh = s(t * 20) * 0.5; p.rh = -s(t * 20) * 0.5; p.lk = p.rk = -0.5; p.tx = 0.25; p.hx = 0.35; p.hy = s(t * 14) * 0.4; break;
      case 'd': { const q = t * 4.6 + i; p.y = -0.07 + Math.abs(s(q)) * 0.07; p.lk = p.rk = -0.45 + Math.abs(s(q)) * 0.35; p.lh = p.rh = 0.24; p.tz = s(q) * 0.14; p.ty = s(q * 0.5) * 0.45; p.lsx = 1.4 + s(q) * 0.9; p.rsx = 1.4 - s(q) * 0.9; p.lsz = p.rsz = 0.35; p.le = p.re = 1.3; p.hz = -s(q) * 0.16; p.hy = 0; break; }
      case 'y': p.lsx = p.rsx = 1.35 + s(t * 5) * 0.25; p.le = p.re = 0.55; p.lsz = p.rsz = 0.28; p.tx = -0.16; p.hx = 0.16; p.hy = s(t * 3) * 0.15; p.lh = 0.25; p.rk = -0.2; break;
      case 'sing': p.rsx = 1.15; p.re = 2.05; p.rsz = -0.25; p.lsx = 1.5 + s(t * 2.2) * 0.8; p.lsz = 0.75; p.le = 0.35; p.tz = s(t * 2.2) * 0.13; p.hx = 0.28; p.hz = s(t * 2.2) * 0.16; p.y = -0.02; p.lk = p.rk = -0.1; break;
      case 'bl': p.lsx = p.rsx = 1.6; p.le = p.re = 2.1 + s(t * 13) * 0.18; p.lsz = p.rsz = -0.18; p.tx = -0.1 + s(t * 5) * 0.1; p.hx = -0.15; p.lh = s(t * 5) * 0.2; p.rh = -s(t * 5) * 0.2; break;
      case 'th': p.rsx = 2.9; p.rsz = 0.2; p.re = 1.1; p.lsx = 1.1; p.le = 0.3; p.tx = 0.16; p.ty = -0.45; p.lh = 0.4; break;
      case 'thr': p.rsx = 0.9; p.re = 0.1; p.tx = -0.3; p.ty = 0.5; p.lh = -0.3; p.rh = 0.35; break;
      case 'ph': p.lsx = p.rsx = 1.35; p.le = p.re = 1.55; p.lsz = p.rsz = -0.28; p.tx = -0.1; p.hx = -0.02; p.hy = 0; p.lk = p.rk = -0.25; p.lh = p.rh = 0.14; p.y = -0.03; break;
      case 't': p.rsx = 0.9 + s(t * 6) * 0.25; p.re = 1.25; p.rsz = 0.25; p.lsx = 0.7; p.le = 1.2 + s(t * 5) * 0.2; p.hx = s(t * 7) * 0.06; break;
      case 'lol': p.tx = 0.25 + s(t * 16) * 0.09; p.hx = 0.35; p.lsx = p.rsx = 0.5; p.le = p.re = 1.95; p.lsz = p.rsz = -0.35; break;
      case 'cl': p.lsx = 2.3; p.le = 0.6; p.lsz = 0.1; p.hx = 0.1; break;
      case 'cr': p.rsx = 2.3; p.re = 0.6; p.rsz = 0.1; p.hx = 0.1; break;
      case 'sn': { const q = (t * 1.3) % 1; p.tx = q < 0.6 ? 0.22 : -0.5; p.hx = q < 0.6 ? 0.35 : -0.25; p.lsx = p.rsx = 1.4; p.le = p.re = 2; p.lsz = p.rsz = -0.25; break; }
      case 'dr': p.rsx = 1.55; p.re = 1.95; p.rsz = -0.12; p.hx = 0.3; p.tx = 0.08; break;
      case 'S': p.tx = -0.16; p.tz = 0.13; p.hx = -0.55; p.hz = 0.28; p.hy = 0; p.lsx = p.rsx = 0.42; p.le = p.re = 0.75; break;
      case 'SW': p.tx = -0.08; p.hx = -0.4 + s(t * 9) * 0.1; p.hz = 0.2; p.hy = 0; p.rsx = 2.3; p.re = 0.7 + s(t * 11) * 0.5; p.rsz = 0.35; p.lsx = 0.42; p.le = 0.75; break;
      case 'grab': p.lsx = p.rsx = 0.85; p.le = p.re = 0.55; p.lsz = p.rsz = -0.05; p.tx = -0.32; p.hx = 0.25; break;
      case 'hug': p.lsx = p.rsx = 1.55; p.le = p.re = 0.9; p.lsz = p.rsz = -0.35; p.tx = -0.12; break;
      case 'hold': p.rsx = 0.75; p.re = 1.0; p.rsz = 0.02; break;
      case 'chair': p.lsx = p.rsx = 2.5; p.le = p.re = 0.75; p.lsz = p.rsz = 0.0; break;
      default:
    }
    return p;
  }

  /** Стоячая поза → мировые координаты частей. */
  update(o, dt, t) {
    const rag = o.rag;
    if (rag) {
      for (let i = 0; i < 10; i++) { this.pos[i].copy(rag.p[i]); this.quat[i].copy(rag.q[i]); }
      this.wasRag = true; this.blend = 0;
    } else {
      if (this.wasRag) { this.wasRag = false; this.blend = 1; this.old = { p: this.pos.map((v) => v.clone()), q: this.quat.map((v) => v.clone()) }; this.pose = null; }
      this.walk += (o.v || 0) * dt * 4.6;
      const T = this.target(o.a, t, o.v || 0);
      if (o.over) Object.assign(T, pickArms(this.target(o.over, t, 0), o.a === 'w' || o.a === 'r'));
      if (!this.pose) this.pose = T;
      const k = 1 - Math.exp(-dt * 13);
      for (const q in T) this.pose[q] += (T[q] - this.pose[q]) * k;
      this.fk(o, this.pose);
      if (this.blend > 0) {
        this.blend = Math.max(0, this.blend - dt * 2.2);
        const e = this.blend * this.blend * (3 - 2 * this.blend);
        for (let i = 0; i < 10; i++) { this.pos[i].lerp(this.old.p[i], e); this.quat[i].slerp(this.old.q[i], e); }
      }
    }
    for (let i = 0; i < 10; i++) { this.parts[i].position.copy(this.pos[i]); this.parts[i].quaternion.copy(this.quat[i]); }
    // мимика
    this.blinkT -= dt; if (this.blinkT < -0.12) this.blinkT = 1.5 + Math.random() * 4;
    const sleep = rag && !o.awake || o.a === 'S' || o.a === 'SW';
    const shut = sleep || this.blinkT < 0 || o.a === 'k' || o.a === 'sn' || o.dirt === 1;
    this.eOpen.visible = !shut; this.eShut.visible = !!shut;
    const talking = o.talk && Math.sin(t * 19 + this.ph) + Math.sin(t * 11.3) > -0.4;
    const mouth = talking || o.a === 'h' || o.a === 'sing' || o.a.endsWith('lol') || (sleep && Math.sin(t * 1.6 + this.ph) > 0.2);
    this.mTalk.visible = !!mouth; this.mSmile.visible = !mouth;
    this.cake.visible = o.dirt === 1; this.tom.visible = o.dirt === 2;
    if (this.skirt) { const sitting = !rag && (o.a[0] === 's' && o.a !== 'sing' && o.a !== 'sn' || o.a[0] === 'S'); this.skirt.scale.y += ((sitting ? 0.42 : 1) - this.skirt.scale.y) * 0.3; this.skirt.position.z = sitting ? -0.06 : 0; }
    if (this.apron) { const f = rag ? 0.15 : Math.max(0, this.pose.lh, this.pose.rh) * 0.75; this.apron.rotation.x += (f - this.apron.rotation.x) * 0.5; }
  }

  fk(o, p) {
    const root = tmpQ.setFromAxisAngle(Y, o.yaw).clone();
    const hip = V(o.x, 0.87 + p.y + (o.y || 0), o.z);
    const eul = (x, y, z) => q4().setFromEuler(tmpE.set(x, y, z));
    const qt = root.clone().multiply(eul(p.tx, p.ty, p.tz));
    const at = (base, q, x, y, z) => V(x, y, z).applyQuaternion(q).add(base);
    const set = (i, c, q) => { this.pos[i].copy(c); this.quat[i].copy(q); };
    set(0, at(hip, qt, 0, 0.26, 0), qt);
    const qh = qt.clone().multiply(eul(p.hx, p.hy, p.hz));
    set(1, at(at(hip, qt, 0, 0.58, 0), qh, 0, 0.21, 0), qh);
    for (const [s, u, f, sx, sz, e] of [[-1, 2, 4, p.lsx, p.lsz, p.le], [1, 3, 5, p.rsx, p.rsz, p.re]]) {
      const sh = at(hip, qt, s * 0.27, 0.51, 0), qs = qt.clone().multiply(eul(sx, 0, s * sz));
      set(u, at(sh, qs, 0, -0.145, 0), qs);
      const el = at(sh, qs, 0, -0.29, 0), qe = qs.clone().multiply(eul(e, 0, 0));
      set(f, at(el, qe, 0, -0.15, 0), qe);
    }
    for (const [s, u, f, h, z, k] of [[-1, 6, 8, p.lh, p.lz, p.lk], [1, 7, 9, p.rh, p.rz, p.rk]]) {
      const hj = at(hip, root, s * 0.11, 0, 0), qs = root.clone().multiply(eul(h, 0, s * z));
      set(u, at(hj, qs, 0, -0.21, 0), qs);
      const kn = at(hj, qs, 0, -0.42, 0), qk = qs.clone().multiply(eul(k, 0, 0));
      set(f, at(kn, qk, 0, -0.21, 0), qk);
    }
  }
}
const skirtMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
function pickArms(p, walking) { const o = { lsx: p.lsx, lsz: p.lsz, rsx: p.rsx, rsz: p.rsz, le: p.le, re: p.re }; if (!walking || p.tx < -0.2) { o.tx = p.tx; o.hx = p.hx; } return o; }

export function cameraModel() {
  const b = new Baker();
  b.add(box(0.15, 0.1, 0.07, 0.015), '#1c1d21').add(box(0.06, 0.035, 0.05, 0.01), '#26272c', [0, 0.062, 0]).add(cyl(0.038, 0.042, 0.07, 20), '#0f1013', [0, -0.004, -0.06], [Math.PI / 2, 0, 0]).add(cyl(0.031, 0.031, 0.006, 20), '#5b7fae', [0, -0.004, -0.097], [Math.PI / 2, 0, 0]).add(sph(0.01), '#d23b3b', [0.055, 0.055, 0]).add(box(0.055, 0.045, 0.035, 0.006), '#f4f4f4', [0, 0.1, -0.01]);
  const m = b.mesh(skinMat); m.rotation.set(Math.PI / 2, 0, 0); return m;
}
export function bouquet() {
  const b = new Baker();
  b.add(cone(0.05, 0.16, 12), '#f3eadc', [0, -0.07, 0], [Math.PI, 0, 0]);
  const C = ['#f49fb6', '#ffffff', '#e8587a', '#fbd3dc', '#f7f0e2'];
  for (let i = 0; i < 16; i++) { const a = i * 2.4, q = 0.062 * Math.sqrt(i / 16); b.add(blob(0.026, (x, y, z) => 1 + 0.18 * Math.sin(Math.atan2(x, z) * 5 + y * 5), 10, 8), C[i % 5], [Math.cos(a) * q, 0.03 - q * 0.45, Math.sin(a) * q]); }
  for (let i = 0; i < 7; i++) b.add(sph(0.02, 7, 5), '#5d8a4a', [Math.cos(i * 0.9) * 0.07, -0.005, Math.sin(i * 0.9) * 0.07], [0, 0, 0], [1, 0.4, 1]);
  const m = b.mesh(skinMat); m.rotation.x = Math.PI * 0.5; return m;
}

// ---------- пёс ----------
export class Dog {
  constructor(scene) {
    this.g = new THREE.Group(); scene.add(this.g);
    const F = '#c98b4e', D = '#8a5a30', W = '#f6ead7';
    const b = new Baker();
    b.add(blob(0.17, (x, y, z) => 1 + 0.03 * Math.sin(x * 20 + z * 24)), F, [0, 0.36, 0.02], [0, 0, 0], [0.82, 0.86, 1.55]);
    b.add(sph(0.12), W, [0, 0.315, -0.08], [0, 0, 0], [0.8, 0.9, 1.15]);
    b.add(blob(0.1, (x, y, z) => 1), D, [0.03, 0.43, 0.09], [0, 0, 0], [0.9, 0.5, 1.2]);
    b.add(tor(0.1, 0.016, 8, 20), '#c4303f', [0, 0.44, -0.19], [0.7, 0, 0]);
    for (const s of [-1, 1]) b.add(cone(0.03, 0.06, 10), '#1d1d22', [s * 0.034, 0.37, -0.285], [0, 0, s * Math.PI / 2], [1, 1, 0.5]);
    b.add(sph(0.015), '#1d1d22', [0, 0.37, -0.29]);
    this.body = b.mesh(skinMat);
    const h = new Baker();
    h.add(blob(0.115, (x, y, z) => 1 + 0.05 * Math.max(0, y)), F, [0, 0, 0], [0, 0, 0], [1, 0.95, 1]);
    h.add(sph(0.066), W, [0, -0.035, -0.105], [0, 0, 0], [0.95, 0.8, 1.15]);
    h.add(sph(0.025), '#171214', [0, -0.012, -0.176], [0, 0, 0], [1.25, 0.9, 0.9]);
    h.add(tube([[-0.035, -0.06, -0.15], [0, -0.05, -0.172], [0.035, -0.06, -0.15]], 0.005, 10, 6), '#4b2b22');
    h.add(box(0.032, 0.05, 0.012, 0.006), '#ea6f7d', [0.008, -0.085, -0.15], [0.3, 0, 0]);
    for (const s of [-1, 1]) {
      h.add(sph(0.022, 14, 10), '#ffffff', [s * 0.046, 0.032, -0.093]);
      h.add(sph(0.015, 12, 9), '#2a1a12', [s * 0.046, 0.032, -0.108]); h.add(sph(0.005, 6, 5), '#fff', [s * 0.041, 0.039, -0.121]);
      h.add(sph(0.05), D, [s * 0.105, 0.0, 0.005], [0, 0, s * 0.25], [0.42, 1.55, 0.95]);
      h.add(caps(0.007, 0.022, 4, 6), D, [s * 0.046, 0.071, -0.1], [0, 0, Math.PI / 2 + s * 0.2]);
    }
    this.head = h.mesh(skinMat); this.head.position.set(0, 0.55, -0.27);
    this.jaw = 0;
    this.legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => {
      const l = new Baker(); l.add(caps(0.034, 0.14, 5, 10), F, [0, -0.1, 0]).add(caps(0.028, 0.1, 5, 10), W, [0, -0.22, 0]).add(sph(0.038), W, [0, -0.285, -0.014], [0, 0, 0], [1, 0.62, 1.25]);
      const m = l.mesh(skinMat); m.position.set(x * 0.085, 0.31, z * 0.17 + 0.02); return m;
    });
    const t = new Baker(); t.add(tube([[0, 0, 0], [0, 0.08, 0.05], [0, 0.18, 0.05], [0, 0.23, -0.01]], 0.026, 14, 9), F).add(sph(0.03), W, [0, 0.235, -0.015]);
    this.tail = t.mesh(skinMat); this.tail.position.set(0, 0.42, 0.26);
    this.g.add(this.body, this.head, this.tail, ...this.legs); this.walk = 0;
  }
  update(o, dt, t) {
    this.walk += (o.v || 0) * dt * 7;
    this.g.position.set(o.x, o.a === 'bark' ? Math.abs(Math.sin(t * 9)) * 0.06 : 0, o.z); this.g.rotation.y = o.yaw;
    const m = o.a === 'w' || o.a === 'r';
    this.legs.forEach((l, i) => { l.rotation.x = m ? Math.sin(this.walk + (i % 3 ? Math.PI : 0)) * 0.55 : 0; });
    this.tail.rotation.z = Math.sin(t * (m ? 9 : 14)) * 0.5;
    this.head.rotation.x = o.a === 'bark' ? 0.25 + Math.sin(t * 18) * 0.22 : Math.sin(t * 1.3) * 0.08; this.head.rotation.z = Math.sin(t * 0.7) * 0.15;
  }
}
export { skinMat };
