// Ресторан «Лебедь»: зал, кухня, холодильник, гардероб, двор.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WALLS, DOORS, ROUNDS, SEATS, MIC, DANCE, TAXI } from '../shared/map.js';
import { Baker, V, sph, cyl, box, caps, cone, tor, lathe, tube, surf, blob, shade, canvasTex } from './geo.js';
import { Toy, bouquet as roses } from './form.js';

/** Букет, лежащий цветами вперёд. */
function bouquet() { const t = new Toy(); roses(t, 0.8); const m = t.mesh(); m.rotation.x = Math.PI * 0.5; return m; }

const std = (o) => new THREE.MeshStandardMaterial(o);
const matte = std({ vertexColors: true, roughness: 0.8 });
const satin = std({ vertexColors: true, roughness: 0.38 });
const metal = std({ vertexColors: true, roughness: 0.3, metalness: 0.75 });
const cloth = std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
const glass = new THREE.MeshPhysicalMaterial({ color: '#dfeaf0', transparent: true, opacity: 0.28, roughness: 0.08, depthWrite: false });
const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

const noise = (x, w, h, n, a) => { for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };

const T = {
  parquet: () => canvasTex(512, 512, (x, w, h) => {
    // ёлочка
    const c = ['#a9713f', '#9c6636', '#b57d49', '#a56d3a', '#93602f', '#ae7643'];
    x.fillStyle = '#7d4f28'; x.fillRect(0, 0, w, h);
    const L = 128, B = 32; let k = 0;
    for (let j = -4; j < 20; j++) for (let i = -4; i < 6; i++) {
      for (const f of [0, 1]) {
        const px = i * L + j * B, py = j * B - i * L;
        x.fillStyle = c[(k = (k * 7 + 3 + i + j * 5 + f) % 97) % 6];
        if (f) x.fillRect(px + 1, py + 1, L - 2, B - 2); else x.fillRect(px + L - B + 1 - L, py + 1, B - 2, L - 2);
      }
    }
    x.globalAlpha = 0.12; for (let i = 0; i < 260; i++) { x.strokeStyle = i % 2 ? '#5b3517' : '#d7a876'; x.beginPath(); const a = Math.random() * w, b = Math.random() * h; x.moveTo(a, b); x.lineTo(a + 30 + Math.random() * 40, b + 2); x.stroke(); } x.globalAlpha = 1;
    noise(x, w, h, 3000, 0.05);
  }),
  tile: (a, b, g) => canvasTex(256, 256, (x) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? a : b; x.fillRect(i * 64, j * 64, 64, 64); x.strokeStyle = g; x.lineWidth = 3; x.strokeRect(i * 64, j * 64, 64, 64); } noise(x, 256, 256, 900, 0.05); }),
  paper: (bg, fg) => canvasTex(256, 256, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, 256, 256); x.fillStyle = fg; x.strokeStyle = fg; x.lineWidth = 3;
    const f = (cx, cy) => { x.save(); x.translate(cx, cy); for (let k = 0; k < 4; k++) { x.rotate(Math.PI / 2); x.beginPath(); x.ellipse(0, -20, 8, 18, 0, 0, 7); x.fill(); x.beginPath(); x.arc(15, -15, 9, 0, 4.4); x.stroke(); } x.beginPath(); x.arc(0, 0, 6, 0, 7); x.fill(); x.restore(); };
    f(64, 64); f(192, 192); x.globalAlpha = 0.5; f(192, 64); f(64, 192); x.globalAlpha = 1;
  }),
  brick: () => canvasTex(256, 256, (x) => { x.fillStyle = '#b9a48e'; x.fillRect(0, 0, 256, 256); for (let j = 0; j < 12; j++) for (let i = -1; i < 5; i++) { x.fillStyle = ['#8f4a37', '#9d553f', '#83402f', '#a5604a'][(i * 3 + j * 7 + 9) % 4]; x.fillRect(i * 64 + (j % 2) * 32 + 2, j * 21.33 + 2, 60, 17.5); } noise(x, 256, 256, 2500, 0.08); }),
  wtile: () => canvasTex(256, 256, (x) => { x.fillStyle = '#c9d3d6'; x.fillRect(0, 0, 256, 256); for (let j = 0; j < 8; j++) for (let i = -1; i < 5; i++) { x.fillStyle = ['#f6f8f7', '#eef3f3', '#f9faf8'][(i + j * 2 + 3) % 3]; x.fillRect(i * 64 + (j % 2) * 32 + 1.5, j * 32 + 1.5, 61, 29); } }),
  pave: () => canvasTex(512, 512, (x) => { x.fillStyle = '#5b5550'; x.fillRect(0, 0, 512, 512); for (let j = 0; j < 8; j++) for (let i = -1; i < 9; i++) { x.fillStyle = ['#8d8379', '#968c81', '#837a71', '#9d9287'][(i * 5 + j * 3 + 20) % 4]; x.fillRect(i * 64 + (j % 2) * 32 + 2, j * 64 + 2, 60, 60); } noise(x, 512, 512, 6000, 0.08); }),
};

export function sign(text, w, h, o = {}) {
  const px = 256;
  const t = canvasTex(Math.round(w * px), Math.round(h * px), (x, W, H) => {
    if (o.bg) { x.fillStyle = o.bg; x.beginPath(); x.roundRect(4, 4, W - 8, H - 8, H * 0.12); x.fill(); if (o.edge) { x.strokeStyle = o.edge; x.lineWidth = H * 0.05; x.stroke(); } }
    x.fillStyle = o.color || '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const lines = text.split('\n'); let s = (H / lines.length) * (o.k || 0.62);
    const font = (q) => `${o.w || 700} ${q}px ${o.font || 'Georgia, "Times New Roman", serif'}`;
    x.font = font(s); const m = Math.max(...lines.map((l) => x.measureText(l).width)); if (m > W * 0.9) { s *= (W * 0.9) / m; x.font = font(s); }
    if (o.glow) { x.shadowColor = o.glow; x.shadowBlur = H * 0.12; }
    lines.forEach((l, i) => x.fillText(l, W / 2, (H / lines.length) * (i + 0.53)));
  });
  const mat = o.lit ? new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }) : std({ map: t, transparent: true, roughness: 0.7 });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

const roomAt = (x, z) => (x > 20 && x < 25 && z > -9 && z < -4 ? 'cold' : x > 12 && x < 20 && z > -9 && z < 0 ? 'kitchen' : x > -16 && x < -12 && z > 3 && z < 9 ? 'cloak' : x > -12 && x < 12 && z > -9 && z < 9 ? 'hall' : (x > -12.2 && x < 25 && z > -9 && z < 0) || (x > -12.2 && x <= 12 && z > -9 && z < 9) ? 'jamb' : 'out');
const CUT_X = [-12, 12, 20, 25], CUT_Z = [-9, -4, 0, 3, 9];
/** Режет стену по границам комнат, чтобы у каждой комнаты была своя отделка. */
function pieces([x0, z0, x1, z1]) {
  const lx = x1 - x0 > z1 - z0, a = lx ? x0 : z0, b = lx ? x1 : z1;
  const p = [a, ...(lx ? CUT_X : CUT_Z).filter((c) => c > a + 0.3 && c < b - 0.3), b];
  return p.slice(1).map((q, i) => (lx ? [p[i], z0, q, z1] : [x0, p[i], x1, q]));
}

export function buildHall(scene) {
  const S = new THREE.Group(); scene.add(S);
  const m = new Baker(), s = new Baker(), me = new Baker(), cl = new Baker(), gl = new Baker(), gw = new Baker();
  const tm = new Baker(), ts = new Baker(); // мелочь на столах: без отбрасывания тени
  const put = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; S.add(o); return o; };

  // ---- полы ----
  const floor = (x0, z0, x1, z1, tex, size, o = {}) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2);
    tex.repeat.set((x1 - x0) / size, (z1 - z0) / size);
    const f = new THREE.Mesh(g, std({ map: tex, roughness: 0.55, ...o })); f.receiveShadow = true; f.position.set((x0 + x1) / 2, o.y || 0, (z0 + z1) / 2); delete o.y; S.add(f); return f;
  };
  floor(-12, -9, 12, 9, T.parquet(), 3.2, { roughness: 0.42 });
  floor(12, -9, 20, 0, T.tile('#e9ece8', '#5d6f73', '#aab4b3'), 2.4, { roughness: 0.35 });
  floor(20, -9, 25, -4, T.tile('#cfdde4', '#bccdd6', '#9fb2bd'), 2.4, { roughness: 0.3 });
  floor(-16, 3, -12, 9, T.tile('#7a4b3a', '#875442', '#5e382b'), 1.6);
  floor(12, 0, 26, 9, T.pave(), 3.5, { roughness: 0.9 });
  const grass = floor(-60, -60, 80, 60, canvasTex(256, 256, (x) => { x.fillStyle = '#33502f'; x.fillRect(0, 0, 256, 256); noise(x, 256, 256, 9000, 0.12); }), 6, { roughness: 1 }); grass.position.y = -0.04;

  // ---- стены ----
  const bucket = {};
  const quad = (key, a, b, y0, y1, n) => { // a,b – точки [x,z]; n – нормаль [x,z]
    const q = (bucket[key] ??= { p: [], n: [], u: [], i: [] }), k = q.p.length / 3, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    q.p.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]);
    for (let j = 0; j < 4; j++) q.n.push(n[0], 0, n[1]);
    q.u.push(0, y0, L, y0, L, y1, 0, y1);
    const cross = (b[0] - a[0]) * 0 - (b[1] - a[1]); // сторона обхода
    const flip = (-(b[1] - a[1]) * n[0] + (b[0] - a[0]) * n[1]) < 0; void cross;
    q.i.push(...(flip ? [k, k + 2, k + 1, k, k + 3, k + 2] : [k, k + 1, k + 2, k, k + 2, k + 3]));
  };
  const H = 3.3;
  const face = (a, b, y0, y1, n) => {
    const mx = (a[0] + b[0]) / 2 + n[0] * 0.3, mz = (a[1] + b[1]) / 2 + n[1] * 0.3, r = roomAt(mx, mz);
    if (r === 'jamb') quad('wood', a, b, y0, y1, n);
    else if (r === 'hall') {
      if (y0 < 1) { quad('wood', a, b, y0, 1, n); quad('hall', a, b, 1, y1, n); } else quad('hall', a, b, y0, y1, n);
    } else if (r === 'kitchen') { if (y0 < 1.8) { quad('wtile', a, b, y0, 1.8, n); quad('paint', a, b, 1.8, y1, n); } else quad('paint', a, b, y0, y1, n); } else quad(r === 'cold' ? 'cold' : r === 'cloak' ? 'cloak' : 'brick', a, b, y0, y1, n);
  };
  const boxFaces = (r, y0, y1) => {
    const [x0, z0, x1, z1] = r;
    face([x0, z0], [x1, z0], y0, y1, [0, -1]); face([x0, z1], [x1, z1], y0, y1, [0, 1]);
    face([x0, z0], [x0, z1], y0, y1, [-1, 0]); face([x1, z0], [x1, z1], y0, y1, [1, 0]);
  };
  const trims = (r) => { // плинтус, рейка, карниз на стороне зала
    const [x0, z0, x1, z1] = r, lx = x1 - x0 > z1 - z0, L = lx ? x1 - x0 : z1 - z0;
    for (const sd of [-1, 1]) {
      const cx = (x0 + x1) / 2 + (lx ? 0 : sd * 0.115), cz = (z0 + z1) / 2 + (lx ? sd * 0.115 : 0);
      if (roomAt(cx + (lx ? 0 : sd * 0.2), cz + (lx ? sd * 0.2 : 0)) !== 'hall') continue;
      const d = (h, t) => (lx ? box(L, h, t, 0.008) : box(t, h, L, 0.008));
      m.add(d(0.12, 0.05), '#5a3620', [cx, 0.06, cz]); m.add(d(0.055, 0.06), '#6b4226', [cx, 1.0, cz]); m.add(d(0.14, 0.12), '#f4ead6', [cx, H - 0.07, cz]); m.add(d(0.03, 0.05), '#d9b25f', [cx, H - 0.2, cz]);
      for (let k = 0.6; k < L - 0.3; k += 1.1) { const o = -L / 2 + k; m.add(lx ? box(0.8, 0.6, 0.03, 0.012) : box(0.03, 0.6, 0.8, 0.012), '#7c4f2e', [cx + (lx ? o : 0), 0.55, cz + (lx ? 0 : o)]); }
    }
  };
  for (const w of WALLS) {
    if (w.h < 2) { // забор двора
      const [x0, z0, x1, z1] = w.r, lx = x1 - x0 > z1 - z0, L = lx ? x1 - x0 : z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      for (let k = 0.12; k < L; k += 0.24) m.add(box(0.07, 1.02, 0.07, 0.02), '#ece6d8', [cx + (lx ? k - L / 2 : 0), 0.53, cz + (lx ? 0 : k - L / 2)]);
      for (const y of [0.35, 0.9]) m.add(lx ? box(L, 0.06, 0.05) : box(0.05, 0.06, L), '#dcd4c2', [cx, y, cz]);
      continue;
    }
    for (const q of pieces(w.r)) { boxFaces(q, 0, H); trims(q); }
  }
  // ---- двери ----
  const doors = DOORS.map((d) => {
    const lx = d.axis === 'z', w = d.b - d.a, c = (d.a + d.b) / 2;
    const r = lx ? [d.a, d.at - 0.1, d.b, d.at + 0.1] : [d.at - 0.1, d.a, d.at + 0.1, d.b];
    boxFaces(r, 2.25, H);
    if (d.id === 'kitchen' || d.id === 'main' || d.id === 'cloak') trimTop(d, w, c);
    const P = (o, y, t = 0) => (lx ? [c + o, y, d.at + t] : [d.at + t, y, c + o]);
    const col = d.id === 'cold' ? '#9fb0b8' : d.id === 'back' ? '#4d5a52' : '#5a3620';
    for (const e of [-1, 1]) m.add(lx ? box(0.1, 2.3, 0.28) : box(0.28, 2.3, 0.1), col, P(e * (w / 2 - 0.05), 1.15));
    m.add(lx ? box(w, 0.1, 0.28) : box(0.28, 0.1, w), col, P(0, 2.27));
    // полотна: двустворчатая распашная дверь
    return [-1, 1].map((e) => {
      const g = new THREE.Group(), lw = w / 2 - 0.1, b = new Baker(), mb = new Baker();
      const px = -e * lw / 2; // полотно тянется от петли к середине
      if (d.id === 'main') { b.add(box(lw, 0.22, 0.05), '#6b4226', [px, 0.13, 0]).add(box(lw, 0.12, 0.05), '#6b4226', [px, 2.14, 0]).add(box(0.09, 2.1, 0.05), '#6b4226', [-e * 0.05, 1.12, 0]).add(box(0.09, 2.1, 0.05), '#6b4226', [-e * (lw - 0.05), 1.12, 0]); const p = new THREE.Mesh(new THREE.BoxGeometry(lw - 0.1, 1.9, 0.015), glass); p.position.set(px, 1.15, 0); g.add(p); }
      else if (d.id === 'cold') { b.add(box(lw, 2.16, 0.07, 0.02), '#cfd9de', [px, 1.1, 0]); for (let i = 0; i < 4; i++) b.add(box(lw - 0.1, 0.02, 0.08), '#a9b8c0', [px, 0.4 + i * 0.5, 0]); }
      else if (d.id === 'kitchen') { b.add(box(lw, 2.16, 0.05, 0.015), '#d8d4c8', [px, 1.1, 0]).add(box(lw - 0.12, 0.4, 0.06, 0.01), '#a8adae', [px, 0.28, 0]).add(cyl(0.13, 0.13, 0.06, 24), '#7f8a8f', [px, 1.6, 0], [Math.PI / 2, 0, 0]).add(cyl(0.105, 0.105, 0.065, 24), '#dff1f7', [px, 1.6, 0], [Math.PI / 2, 0, 0]); }
      else { const c0 = d.id === 'back' ? '#5f7268' : '#7c4f2e'; b.add(box(lw, 2.16, 0.05, 0.012), c0, [px, 1.1, 0]); for (const y of [0.58, 1.55]) b.add(box(lw - 0.2, 0.75, 0.066, 0.02), shade(c0, 0.08), [px, y, 0]); }
      mb.add(cyl(0.013, 0.013, 0.32, 10), '#d9b45a', [-e * (lw - 0.07), 1.08, 0.055]).add(cyl(0.013, 0.013, 0.32, 10), '#d9b45a', [-e * (lw - 0.07), 1.08, -0.055]);
      const a = b.mesh(satin), q = mb.mesh(metal, false); g.add(a, q);
      const h = P(e * (w / 2 - 0.1), 0);
      g.position.set(...h); g.userData = { base: lx ? 0 : -Math.PI / 2, e };
      if (!lx) g.rotation.y = -Math.PI / 2; S.add(g); g.userData.k = 0;
      return g;
    });
  });
  function trimTop(d, w, c) { for (const sd of [-1, 1]) { if (roomAt(d.at + sd * 0.3, c) !== 'hall') continue; m.add(box(0.12, 0.14, w), '#f4ead6', [d.at + sd * 0.115, H - 0.07, c]); m.add(box(0.05, 0.03, w), '#d9b25f', [d.at + sd * 0.115, H - 0.2, c]); } }

  const mats = {
    hall: [T.paper('#f0dfc0', '#e3c89a'), 0.8, 0.9], wood: [canvasTex(128, 128, (x) => { x.fillStyle = '#6f4528'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 70; i++) { x.strokeStyle = i % 2 ? 'rgba(40,20,8,.25)' : 'rgba(190,130,80,.18)'; x.beginPath(); const a = Math.random() * 128; x.moveTo(a, 0); x.bezierCurveTo(a + 6, 40, a - 6, 90, a, 128); x.stroke(); } }), 1, 0.5],
    brick: [T.brick(), 1.3, 0.95], cold: [canvasTex(128, 128, (x) => { x.fillStyle = '#d5e2e8'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#b6c8d1'; x.fillRect(0, 0, 4, 128); x.fillRect(64, 0, 4, 128); }), 1.4, 0.35],
    cloak: [T.paper('#53674f', '#647a5e'), 0.7, 0.9], wtile: [T.wtile(), 1, 0.25], paint: [canvasTex(8, 8, (x) => { x.fillStyle = '#e8efe6'; x.fillRect(0, 0, 8, 8); }), 1, 0.9],
  };
  for (const [k, q] of Object.entries(bucket)) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3));
    const [tex, size, rough] = mats[k]; g.setAttribute('uv', new THREE.Float32BufferAttribute(q.u.map((v) => v / size), 2)); g.setIndex(q.i);
    const w = new THREE.Mesh(g, std({ map: tex, roughness: rough })); w.receiveShadow = true; S.add(w);
  }
  // потолки
  for (const [x0, z0, x1, z1, c] of [[-12, -9, 12, 9, '#f7f0e2'], [12, -9, 20, 0, '#e9eeea'], [20, -9, 25, -4, '#cfdbe1'], [-16, 3, -12, 9, '#d9d2c0']]) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), std({ color: c, roughness: 1, emissive: c, emissiveIntensity: 0.32 })); q.rotation.x = Math.PI / 2; q.position.set((x0 + x1) / 2, H, (z0 + z1) / 2); S.add(q);
  }
  for (const x of [-8, -4, 0, 4, 8]) tm.add(box(0.22, 0.16, 18, 0.02), '#6b4226', [x, H - 0.08, 0]);
  // крыша снаружи
  tm.add(box(24.6, 0.25, 18.6), '#4a2f2a', [0, H + 0.2, 0]).add(box(8.4, 0.25, 9.4), '#4a2f2a', [16.1, H + 0.2, -4.5]).add(box(5.4, 0.25, 5.4), '#4a2f2a', [22.6, H + 0.2, -6.5]);

  // ---- окна с закатом и шторы ----
  const sky = canvasTex(256, 256, (x) => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#20284f'); g.addColorStop(0.45, '#7a4a78'); g.addColorStop(0.75, '#f08a5d'); g.addColorStop(1, '#ffd08a'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.fillStyle = '#1d2233'; for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(i * 34, 262, 28, 34 + (i * 37) % 30, 0, 0, 7); x.fill(); } x.fillStyle = '#fff'; for (let i = 0; i < 16; i++) x.fillRect((i * 53) % 256, (i * 29) % 90, 1.6, 1.6); });
  const winMat = new THREE.MeshBasicMaterial({ map: sky });
  const windowAt = (x, z, ry) => {
    const g = new THREE.Group(), b = new Baker(), c = new Baker();
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), winMat); p.position.set(0, 2.0, 0.012); g.add(p);
    for (const q of [-0.87, 0, 0.87]) b.add(box(0.07, 1.84, 0.07), '#f7f0e0', [q, 2.0, 0.03]);
    for (const q of [1.12, 2.0, 2.88]) b.add(box(1.84, 0.07, 0.07), '#f7f0e0', [0, q, 0.03]);
    b.add(box(2, 0.05, 0.2), '#f7f0e0', [0, 1.1, 0.09]).add(cyl(0.022, 0.022, 2.7, 12), '#caa24c', [0, 3.02, 0.14], [0, 0, Math.PI / 2]);
    for (const e of [-1, 1]) {
      b.add(sph(0.045), '#caa24c', [e * 1.37, 3.02, 0.14]);
      c.add(surf((u, v) => { const pinch = 1 - 0.45 * Math.exp(-(((v - 0.6) / 0.16) ** 2)); return [e * (1.3 - u * 0.62 * pinch), 3.02 - v * 2.7, 0.14 + 0.045 * Math.sin(u * 30) * (0.6 + v * 0.5)]; }, 40, 18), '#9c2f45');
      c.add(tor(0.13, 0.022, 7, 16), '#e2bd62', [e * 1.14, 1.4, 0.15], [Math.PI / 2, 0, 0], [1.25, 0.7, 1]);
    }
    c.add(surf((u, v) => [-1.35 + u * 2.7, 3.05 - v * (0.32 + 0.13 * Math.abs(Math.sin(u * Math.PI * 3))), 0.19 + 0.02 * Math.sin(u * 50)], 60, 4), '#b23a52');
    g.add(b.mesh(satin), c.mesh(cloth)); put(g, x, 0, z, ry);
  };
  for (const x of [-9.5, -5, 0.2, 5]) windowAt(x, 8.89, Math.PI);
  windowAt(-11.89, -5.6, Math.PI / 2);

  // ---- сцена ----
  m.add(box(8.4, 0.05, 3.7, 0.02), '#7a1f33', [0, 0.02, -7.05]).add(box(8.5, 0.045, 0.08), '#d9b25f', [0, 0.024, -5.2]);
  cl.add(surf((u, v) => [-4.4 + u * 8.8, 3.12 - v * 3.05, -8.78 + 0.06 * Math.sin(u * 95)], 220, 6), '#f6e7e2');
  for (const e of [-1, 1]) cl.add(surf((u, v) => { const pin = 1 - 0.5 * Math.exp(-(((v - 0.62) / 0.18) ** 2)); return [e * (4.7 - u * 1.25 * pin), 3.14 - v * 3.05, -8.62 + 0.07 * Math.sin(u * 40)]; }, 60, 16), '#8f2440');
  put(sign('Саша + Маша', 3.9, 0.8, { color: '#a3284a', k: 0.85 }), 0, 2.72, -8.6);
  // сердце из шаров
  const heart = (cx, cy, cz, k, cols, axis = 0) => { for (let i = 0; i < 26; i++) { const t = (i / 26) * Math.PI * 2, hx = 16 * Math.sin(t) ** 3, hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); const o = [cx + (axis ? 0 : hx * k), cy + hy * k, cz + (axis ? hx * k : 0)]; s.add(sph(0.12 + (i % 3) * 0.015, 14, 11), cols[i % cols.length], o, [0, 0, 0], [1, 1.12, 1]); } };
  heart(0, 1.6, -8.52, 0.05, ['#f3a6b8', '#ffffff', '#e8657f']);
  heart(-11.75, 1.95, 0, 0.055, ['#ffffff', '#f3a6b8', '#f6d9a0'], 1);
  put(sign('Совет да\nлюбовь!', 1.5, 0.8, { color: '#b5344f', k: 0.8 }), -11.86, 1.98, 0, Math.PI / 2);
  // микрофон, колонки
  me.add(cyl(0.16, 0.18, 0.03, 26), '#2a2b30', [MIC.x, 0.06, MIC.z - 0.25]).add(cyl(0.012, 0.012, 1.4, 10), '#b9bcc4', [MIC.x, 0.75, MIC.z - 0.25]).add(cyl(0.02, 0.016, 0.17, 12), '#26272c', [MIC.x, 1.49, MIC.z - 0.2], [1.1, 0, 0]).add(sph(0.035), '#8f949c', [MIC.x, 1.53, MIC.z - 0.11]);
  for (const e of [-1, 1]) { s.add(box(0.42, 0.75, 0.36, 0.03), '#1d1e23', [e * 4.05, 2.45, -8.5], [0.18, -e * 0.35, 0]); for (const [y, r] of [[2.28, 0.15], [2.62, 0.08]]) s.add(tor(r, 0.02, 8, 24), '#4d5058', [e * 4.0, y, -8.3 + (y - 2.28) * 0.18], [0.18, -e * 0.35, 0]).add(sph(r * 0.8, 16, 10), '#33353c', [e * 4.0, y, -8.33 + (y - 2.28) * 0.18], [0.18, -e * 0.35, 0], [1, 1, 0.25]); }

  // ---- танцпол ----
  const dt = canvasTex(512, 512, (x) => { x.clearRect(0, 0, 512, 512); x.save(); x.beginPath(); x.arc(256, 256, 256, 0, 7); x.clip(); for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) { x.fillStyle = (i + j) % 2 ? '#fdf8ee' : '#e7cfae'; x.fillRect(i * 51.2, j * 51.2, 50, 50); } x.restore(); x.strokeStyle = '#c79a3e'; x.lineWidth = 20; x.beginPath(); x.arc(256, 256, 254, 0, 7); x.stroke(); x.fillStyle = 'rgba(190,60,90,.5)'; x.beginPath(); x.moveTo(256, 330); x.bezierCurveTo(140, 250, 180, 170, 256, 220); x.bezierCurveTo(332, 170, 372, 250, 256, 330); x.fill(); });
  const dance = new THREE.Mesh(new THREE.CircleGeometry(DANCE.r, 64), std({ map: dt, roughness: 0.18, metalness: 0.05, emissive: '#ffffff', emissiveMap: dt, emissiveIntensity: 0 }));
  dance.rotation.x = -Math.PI / 2; dance.position.set(DANCE.x, 0.012, DANCE.z); dance.receiveShadow = true; S.add(dance);
  // диско-шар
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 4), std({ color: '#ffffff', metalness: 1, roughness: 0.08, flatShading: true })); ball.position.set(DANCE.x, 2.75, DANCE.z); S.add(ball);
  me.add(cyl(0.008, 0.008, 0.35, 6), '#999', [DANCE.x, 3.15, DANCE.z]);

  // ---- посуда ----
  const plate = (x, y, z) => { ts.add(lathe([[0, 0], [0.07, 0.002], [0.09, 0.008], [0.135, 0.022], [0.137, 0.026], [0.09, 0.013], [0, 0.007]], 26), '#fbfaf6', [x, y, z]); me.add(tor(0.13, 0.003, 5, 26), '#dcb65b', [x, y + 0.024, z], [Math.PI / 2, 0, 0]); };
  const goblet = (x, y, z, c) => { gl.add(lathe([[0.035, 0], [0.034, 0.004], [0.006, 0.01], [0.005, 0.075], [0.022, 0.09], [0.037, 0.13], [0.034, 0.18]], 16), '#fff', [x, y, z]); if (c) ts.add(lathe([[0, 0.088], [0.02, 0.092], [0.034, 0.13], [0, 0.131]], 14), c, [x, y, z]); };
  const bottle = (x, y, z, c, lab, k = 1) => { ts.add(lathe([[0, 0], [0.04, 0.002], [0.041, 0.17], [0.034, 0.205], [0.015, 0.24], [0.014, 0.3], [0, 0.302]], 16), c, [x, y, z], [0, 0, 0], k); ts.add(cyl(0.0418, 0.0418, 0.075, 16, true), lab, [x, y + 0.1 * k, z], [0, 0, 0], k); ts.add(cyl(0.0165, 0.0165, 0.05, 12), '#c9a13b', [x, y + 0.285 * k, z], [0, 0, 0], k); };
  const bowl = (x, y, z, kind) => {
    ts.add(lathe([[0, 0], [0.05, 0], [0.06, 0.012], [0.12, 0.06], [0.125, 0.066], [0.115, 0.062], [0.05, 0.02], [0, 0.018]], 24), '#f6f3ea', [x, y, z]);
    const C = { olivier: ['#f3ecc9', '#8fb552', '#ef8f3a', '#f7f2dc'], beet: ['#8d1f45', '#a5285a', '#7a1a3c'], green: ['#6da544', '#88bd58', '#d8382c', '#f5f0d8'] }[kind];
    for (let i = 0; i < 34; i++) { const a = i * 2.4, r = 0.095 * Math.sqrt(i / 34); tm.add(box(0.026, 0.02, 0.024, 0.004, 1), C[i % C.length], [x + Math.cos(a) * r, y + 0.06 + (0.095 - r) * 0.35, z + Math.sin(a) * r], [i, i * 2, i * 3]); }
  };
  const candle = (x, y, z, h = 0.16) => { me.add(lathe([[0.04, 0], [0.04, 0.008], [0.01, 0.016], [0.009, 0.1], [0.02, 0.12], [0.02, 0.13], [0, 0.13]], 14), '#dcb65b', [x, y, z]); tm.add(cyl(0.012, 0.013, h, 12), '#fffaf0', [x, y + 0.13 + h / 2, z]); gw.add(sph(0.013, 8, 8), '#ffd27a', [x, y + 0.155 + h, z], [0, 0, 0], [1, 2, 1]); };
  const fork = (x, y, z, ry, c = '#d6d9de') => { me.add(box(0.012, 0.004, 0.15, 0.002, 1), c, [x, y, z], [0, ry, 0]); };
  const napkin = (x, y, z, c) => tm.add(cone(0.045, 0.12, 5), c, [x, y + 0.075, z], [0, 0.3, 0]);

  // ---- круглые столы ----
  const tableCloth = (x, z, r, h, c) => {
    cl.add(surf((u, v) => { const a = -u * Math.PI * 2; if (v < 0.4) { const k = v / 0.4; return [Math.cos(a) * r * k, h + 0.004, Math.sin(a) * r * k]; } const t = (v - 0.4) / 0.6, R = r + 0.03 * Math.sin(Math.min(1, t * 3) * Math.PI / 2) + 0.06 * Math.sin(a * 13) * t; return [Math.cos(a) * R, h + 0.004 - t * (h - 0.05), Math.sin(a) * R]; }, 104, 14), c, [x, 0, z]);
    me.add(tor(r + 0.012, 0.007, 6, 60), '#d9b25f', [x, h - 0.012, z], [Math.PI / 2, 0, 0]);
  };
  for (const t of ROUNDS) {
    if (t.id === 'cake') { tableCloth(t.x, t.z, t.r, t.h, '#f7d9df'); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; tm.add(sph(0.03, 8, 6), i % 2 ? '#e8657f' : '#fff', [t.x + Math.cos(a) * 0.66, t.h + 0.02, t.z + Math.sin(a) * 0.66]); } continue; }
    tableCloth(t.x, t.z, t.r, t.h, '#fdfaf3');
    SEATS.filter((q) => q.table === t.id).forEach((q, i) => {
      const dx = (t.x - q.x) / 1.55, dz = (t.z - q.z) / 1.55, px = t.x - dx * 0.76, pz = t.z - dz * 0.76, sx = -dz, sz = dx, y = t.h + 0.008;
      plate(px, y, pz); fork(px + sx * 0.17, y + 0.003, pz + sz * 0.17, q.yaw); fork(px - sx * 0.17, y + 0.003, pz - sz * 0.17, q.yaw); goblet(px + dx * 0.15 + sx * 0.14, y, pz + dz * 0.15 + sz * 0.14, i % 2 ? '#7a1530' : '#f0d98a'); goblet(px + dx * 0.17 + sx * 0.03, y, pz + dz * 0.17 + sz * 0.03); napkin(px, y + 0.02, pz, ['#e8a0b0', '#f4d58a'][i % 2]);
    });
    const y = t.h + 0.008; bottle(t.x + 0.2, y, t.z + 0.12, '#1f4a2c', '#f5ecd2'); bottle(t.x - 0.2, y, t.z - 0.14, '#5b1626', '#efe0c0'); bottle(t.x + 0.08, y, t.z - 0.24, '#cfe3e8', '#3a6ea5', 0.9);
    bowl(t.x - 0.23, y, t.z + 0.16, 'olivier'); bowl(t.x + 0.27, y, t.z - 0.12, 'beet'); candle(t.x + 0.02, y, t.z + 0.27); 
    const f = bouquet(); f.rotation.x = 0; f.scale.setScalar(1.55); put(f, t.x, t.h + 0.26, t.z); s.add(lathe([[0, 0], [0.05, 0], [0.06, 0.06], [0.035, 0.12], [0.05, 0.17], [0, 0.165]], 18), '#e9e3f2', [t.x, y, t.z]);
  }

  // ---- стол молодых ----
  { const [x0, z0, x1, z1] = [-10.1, -2.1, -9.1, 2.1], h = 0.8;
    m.add(box(x1 - x0, 0.05, z1 - z0, 0.02), '#fffdf7', [(x0 + x1) / 2, h - 0.02, 0]);
    const P = 2 * (x1 - x0 + z1 - z0), W = x1 - x0, D = z1 - z0;
    cl.add(surf((u, v) => { let q = u * P, x, z, nx = 0, nz = 0; if (q < W) { x = x0 + q; z = z0; nz = -1; } else if (q < W + D) { x = x1; z = z0 + q - W; nx = 1; } else if (q < 2 * W + D) { x = x1 - (q - W - D); z = z1; nz = 1; } else { x = x0; z = z1 - (q - 2 * W - D); nx = -1; } const w = 0.035 * (Math.sin(u * 230) + 0.3) * v + 0.012; return [x + nx * w, h - v * 0.76, z + nz * w]; }, 260, 5), '#fffdf7');
    cl.add(surf((u, v) => [x1 + 0.06 + 0.02 * Math.sin(u * 60), h + 0.005 - v * (0.2 + 0.17 * Math.abs(Math.sin(u * Math.PI * 5))), z0 + u * D], 100, 5), '#f0a9b9');
    for (let i = 0; i <= 5; i++) s.add(blob(0.05, (x, y, z) => 1 + 0.15 * Math.sin(Math.atan2(x, y) * 5), 12, 9), i % 2 ? '#fff' : '#e8657f', [x1 + 0.1, h - 0.03, z0 + (i / 5) * D]);
    const y = h + 0.008;
    for (const z of [-0.75, 0.75]) { plate(-9.9, y, z); fork(-9.9, y + 0.003, z + 0.18, Math.PI / 2); goblet(-9.68, y, z + 0.12, '#f4dc8e'); napkin(-9.9, y + 0.02, z, '#fff'); }
    for (const z of [-1.7, 1.7]) { candle(-9.6, y, z, 0.2); candle(-9.45, y, z + 0.12, 0.14); }
    bottle(-9.5, y, 0.2, '#1c3d25', '#f2d98c', 1.15); bowl(-9.55, y, -1.25, 'green'); bowl(-9.55, y, 1.25, 'olivier');
    // лебеди из салфеток
    for (const e of [-1, 1]) { s.add(blob(0.09, (x, yy, z) => 1), '#fff', [-9.4, y + 0.06, e * 0.24], [0, 0, 0], [0.8, 0.65, 1.2]); s.add(tube([[-9.4, y + 0.08, e * 0.17], [-9.4, y + 0.2, e * 0.12], [-9.4, y + 0.27, e * 0.05], [-9.4, y + 0.21, e * 0.02]], 0.017, 14, 8), '#fff'); }
    const f = bouquet(); f.rotation.x = 0; f.scale.setScalar(1.3); put(f, -9.45, h + 0.14, -0.45);
    // троны
    for (const z of [-0.75, 0.75]) { const x = -10.75; me.add(box(0.5, 0.06, 0.52), '#d9b25f', [x, 0.43, z]); s.add(box(0.46, 0.09, 0.48, 0.04), '#b3344e', [x, 0.47, z]).add(box(0.09, 0.85, 0.46, 0.04), '#b3344e', [x - 0.27, 0.98, z]); me.add(box(0.06, 1.05, 0.56, 0.03), '#d9b25f', [x - 0.31, 0.98, z]).add(tor(0.16, 0.025, 8, 24, Math.PI), '#d9b25f', [x - 0.31, 1.5, z], [0, Math.PI / 2, 0]).add(sph(0.045), '#f0cf7a', [x - 0.31, 1.68, z]); for (const a of [-1, 1]) for (const b of [-1, 1]) me.add(cyl(0.028, 0.02, 0.42, 10), '#d9b25f', [x + a * 0.21, 0.21, z + b * 0.22]); }
  }
  // ---- диван ----
  s.add(box(2.4, 0.28, 1.0, 0.09), '#2f6b63', [-9, 0.26, -8.3]).add(box(2.4, 0.62, 0.26, 0.11), '#2f6b63', [-9, 0.68, -8.72]);
  for (const x of [-9.76, -9, -8.24]) s.add(box(0.72, 0.16, 0.76, 0.07), '#3c8076', [x, 0.42, -8.15]).add(box(0.7, 0.42, 0.16, 0.07), '#3c8076', [x, 0.72, -8.56], [-0.12, 0, 0]);
  for (const e of [-1, 1]) s.add(box(0.24, 0.55, 1.0, 0.1), '#2a5f58', [-9 + e * 1.3, 0.38, -8.3]).add(box(0.36, 0.36, 0.12, 0.055), e > 0 ? '#e8b04a' : '#d9647c', [-9 + e * 0.95, 0.66, -8.4], [-0.3, e * 0.2, 0.3]);
  for (const x of [-10.1, -7.9]) for (const z of [-8.7, -7.9]) m.add(cyl(0.03, 0.022, 0.13, 10), '#3b2415', [x, 0.06, z]);
  // картина с лебедем
  { const t = canvasTex(512, 320, (x) => { const g = x.createLinearGradient(0, 0, 0, 320); g.addColorStop(0, '#f6c98f'); g.addColorStop(0.5, '#e99a7b'); g.addColorStop(0.52, '#3f7285'); g.addColorStop(1, '#23495c'); x.fillStyle = g; x.fillRect(0, 0, 512, 320); x.fillStyle = '#ffe9b5'; x.beginPath(); x.arc(390, 120, 34, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(240, 212, 95, 42, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(170, 190); x.quadraticCurveTo(210, 110, 330, 170); x.quadraticCurveTo(270, 200, 180, 215); x.fill(); x.lineWidth = 22; x.lineCap = 'round'; x.strokeStyle = '#fff'; x.beginPath(); x.moveTo(160, 200); x.bezierCurveTo(100, 170, 180, 120, 128, 92); x.stroke(); x.fillStyle = '#ee7b2c'; x.beginPath(); x.moveTo(122, 84); x.lineTo(80, 100); x.lineTo(120, 106); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(126, 88, 4, 0, 7); x.fill(); });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1), std({ map: t, roughness: 0.6 })); put(p, -9, 2.05, -8.86); me.add(box(1.74, 1.14, 0.05, 0.02), '#c99b3f', [-9, 2.05, -8.89]); }

  // ---- бар ----
  { const cx = 9.65, cz = 1.5; m.add(box(0.8, 1.0, 2.5, 0.03), '#6b4226', [cx, 0.5, cz]); s.add(box(0.98, 0.06, 2.72, 0.025), '#2d1c14', [cx, 1.05, cz]); for (let i = 0; i < 4; i++) m.add(box(0.03, 0.62, 0.5, 0.01), '#875638', [cx - 0.41, 0.52, 0.55 + i * 0.63]); me.add(cyl(0.02, 0.02, 2.5, 10), '#d9b25f', [cx - 0.52, 0.2, cz], [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 3; k++) { const y = 1.15 + k * 0.48; m.add(box(0.3, 0.035, 2.4), '#5a3620', [11.73, y, cz]); gw.add(box(0.02, 0.012, 2.3, 0.004, 1), '#ffcf8a', [11.6, y - 0.022, cz]); for (let i = 0; i < 13; i++) bottle(11.74, y + 0.018, cz - 1.08 + i * 0.18, ['#1f4a2c', '#8a3b1c', '#d9b04a', '#3b2766', '#b8dfe6', '#701a2a'][(i * 5 + k * 3) % 6], ['#f5ecd2', '#fff', '#d8462f'][(i + k) % 3], 1 + ((i * 7) % 3) * 0.08); }
    m.add(box(0.05, 1.6, 2.6), '#4a2c1a', [11.86, 1.75, cz]);
    for (let i = 0; i < 5; i++) goblet(cx + 0.25, 1.085, 1.15 + i * 0.12, i % 2 ? '#f0d98a' : '#b5303f');
    // пивной кран
    me.add(cyl(0.05, 0.06, 0.05, 16), '#d9b25f', [cx + 0.1, 1.1, 1.0]).add(cyl(0.03, 0.03, 0.32, 14), '#d9b25f', [cx + 0.1, 1.26, 1.0]).add(cyl(0.025, 0.025, 0.36, 12), '#d9b25f', [cx + 0.1, 1.42, 1.0], [Math.PI / 2, 0, 0]); for (const e of [-1, 0, 1]) s.add(caps(0.018, 0.09), ['#c9352f', '#f3c13f', '#2f7d4a'][e + 1], [cx + 0.1, 1.53, 1.0 + e * 0.13]);
    put(sign('БАР', 0.9, 0.34, { color: '#ffd98a', lit: 1, glow: '#ff9a3c' }), 11.8, 2.78, cz, -Math.PI / 2);
    for (const z of [0.7, 1.5, 2.3]) { const x = 8.45; if (z === 1.5) continue; s.add(cyl(0.18, 0.17, 0.07, 22), '#a3324a', [x, 0.76, z + (z < 1.5 ? -0.35 : 0.35)]); me.add(cyl(0.025, 0.025, 0.7, 10), '#c9ccd2', [x, 0.38, z + (z < 1.5 ? -0.35 : 0.35)]).add(cyl(0.17, 0.19, 0.03, 22), '#c9ccd2', [x, 0.02, z + (z < 1.5 ? -0.35 : 0.35)]).add(tor(0.12, 0.01, 6, 20), '#c9ccd2', [x, 0.28, z + (z < 1.5 ? -0.35 : 0.35)], [Math.PI / 2, 0, 0]); } }
  // ---- диджей ----
  { const x = 5.4, z = -8.3; s.add(box(1.6, 0.95, 0.75, 0.03), '#1f2027', [x, 0.48, z]); for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) gw.add(box(0.12, 0.12, 0.012, 0.01, 1), ['#ff4f81', '#ffb84f', '#5ad1ff', '#9d6bff'][(i + j * 3) % 4], [x - 0.64 + i * 0.16, 0.22 + j * 0.18, z + 0.378]); s.add(box(1.3, 0.07, 0.5, 0.015), '#101116', [x, 0.99, z]); for (const e of [-1, 1]) { me.add(cyl(0.16, 0.16, 0.025, 30), '#3b3d46', [x + e * 0.38, 1.035, z]); s.add(cyl(0.055, 0.055, 0.03, 20), e > 0 ? '#ef476f' : '#ffd166', [x + e * 0.38, 1.04, z]); } for (let i = 0; i < 4; i++) me.add(cyl(0.012, 0.014, 0.03, 10), '#e1e3e8', [x - 0.09 + i * 0.06, 1.04, z + 0.1]); s.add(box(0.42, 0.27, 0.015, 0.008), '#c5c8cf', [x, 1.2, z - 0.24], [-0.25, 0, 0]);
    put(sign('DJ Пломбир', 1.35, 0.3, { color: '#7be3ff', lit: 1, glow: '#2b7bff', font: 'Arial, sans-serif', w: 900 }), x, 2.35, -8.84); }

  // ---- кухня ----
  { s.add(box(5.8, 0.88, 0.7, 0.02), '#cfd4d6', [16.1, 0.44, -8.45]); me.add(box(5.86, 0.05, 0.76, 0.012), '#b9c0c4', [16.1, 0.92, -8.45]);
    for (let i = 0; i < 6; i++) { s.add(box(0.8, 0.6, 0.03, 0.015), '#e9ecec', [13.7 + i * 0.96, 0.45, -8.09]); me.add(cyl(0.012, 0.012, 0.5, 8), '#8b9398', [13.7 + i * 0.96, 0.68, -8.05], [0, 0, Math.PI / 2]); }
    for (let i = 0; i < 4; i++) { const x = 14.1 + i * 0.62; m.add(cyl(0.17, 0.18, 0.02, 24), '#25272b', [x, 0.955, -8.45]); for (let j = 0; j < 8; j++) gw.add(cone(0.014, 0.05, 6), j % 2 ? '#5ab2ff' : '#8fd0ff', [x + Math.cos(j * 0.785) * 0.09, 0.985, -8.45 + Math.sin(j * 0.785) * 0.09]); if (i < 3) { me.add(cyl(0.18, 0.17, [0.26, 0.16, 0.22][i], 28), ['#c9ced2', '#b0672f', '#c9ced2'][i], [x, 1.04 + [0.13, 0.08, 0.11][i], -8.45]); s.add(cyl(0.165, 0.165, 0.01, 24), ['#b5352a', '#e2a23b', '#7fa04a'][i], [x, 1.05 + [0.26, 0.15, 0.22][i], -8.45]); for (const e of [-1, 1]) s.add(tor(0.035, 0.01, 6, 14), '#25272b', [x + e * 0.2, 1.12, -8.45]); } }
    me.add(surf((u, v) => { const a = -u * Math.PI * 2, r = 1; const x = Math.cos(a), z = Math.sin(a), k = Math.max(Math.abs(x), Math.abs(z)); return [15 + (x / k) * (1.35 - v * 0.95) * r, 2.0 + v * 0.7, -8.4 + (z / k) * (0.45 - v * 0.2)]; }, 64, 3), '#c4cacd').add(box(0.55, 0.65, 0.42), '#c4cacd', [15, 2.98, -8.45]);
    me.add(box(0.6, 0.04, 0.42), '#9aa3a8', [17.9, 0.93, -8.42]).add(tube([[17.9, 0.95, -8.68], [17.9, 1.25, -8.68], [17.9, 1.3, -8.55], [17.9, 1.2, -8.48]], 0.017, 16, 8), '#dfe4e7');
    for (let i = 0; i < 6; i++) plate(18.6, 0.95 + i * 0.016, -8.45);
    // остров
    s.add(box(2.9, 0.86, 0.9, 0.02), '#5c7f86', [16.5, 0.43, -4.9]); m.add(box(3.06, 0.06, 1.06, 0.015), '#c99a62', [16.5, 0.92, -4.9]);
    m.add(box(0.5, 0.03, 0.34, 0.01), '#8a5a30', [15.75, 0.965, -4.88]).add(box(0.42, 0.03, 0.3, 0.01), '#e8d6b0', [17.0, 0.965, -4.72]); me.add(box(0.05, 0.005, 0.22, 0.002, 1), '#dfe4e7', [15.5, 0.985, -4.85], [0, 0.3, 0]); m.add(box(0.03, 0.02, 0.12, 0.005), '#2b2b2f', [15.45, 0.987, -4.69], [0, 0.3, 0]);
    for (let i = 0; i < 9; i++) m.add(cyl(0.028, 0.028, 0.008, 14), i % 2 ? '#8fbf5a' : '#e8882f', [16.9 + (i % 3) * 0.07, 0.986, -4.8 + Math.floor(i / 3) * 0.07]);
    // подвес с посудой
    me.add(cyl(0.015, 0.015, 2.6, 10), '#8b9398', [16.5, 2.35, -4.9], [0, 0, Math.PI / 2]); for (const x of [15.3, 17.7]) me.add(cyl(0.008, 0.008, 0.95, 6), '#8b9398', [x, 2.82, -4.9]);
    for (let i = 0; i < 6; i++) { const x = 15.4 + i * 0.44; me.add(box(0.02, 0.26, 0.012), '#5b6166', [x, 2.2, -4.9]); if (i % 3 === 0) me.add(cyl(0.13, 0.11, 0.045, 24), '#34373b', [x, 1.97, -4.9], [Math.PI / 2, 0, 0]); else if (i % 3 === 1) me.add(sph(0.06, 14, 10), '#c9ced2', [x, 2.04, -4.9], [0, 0, 0], [1, 1, 0.4]); else me.add(blob(0.06, (a, b, c) => 1), '#c9ced2', [x, 2.0, -4.9], [0, 0, 0], [0.75, 1.5, 0.75]); }
    // аптечка/полка с каплями
    m.add(box(0.7, 1.08, 2.05, 0.02), '#8a6544', [12.55, 0.54, -1.55]); for (const z of [-2.05, -1.05]) m.add(box(0.03, 0.8, 0.9, 0.012), '#a37a54', [12.9, 0.52, z]);
    s.add(box(0.16, 0.42, 0.5, 0.02), '#f6f6f4', [12.2, 1.85, -1.55]).add(box(0.02, 0.2, 0.06, 0.004), '#d6303c', [12.29, 1.85, -1.55]).add(box(0.02, 0.06, 0.2, 0.004), '#d6303c', [12.29, 1.85, -1.55]);
    for (let i = 0; i < 5; i++) { const z = -2.2 + i * 0.18; s.add(cyl(0.032, 0.034, 0.1, 14), '#7a3f12', [12.55, 1.13, z]).add(cyl(0.033, 0.033, 0.04, 14), '#f4efe0', [12.55, 1.12, z]).add(cyl(0.016, 0.02, 0.05, 10), '#26272c', [12.55, 1.2, z]); }
    s.add(box(0.32, 0.03, 0.44, 0.02), '#c9ced2', [12.55, 1.1, -0.95]); put(sign('КАПЛИ\nот нервов', 0.62, 0.34, { bg: '#fffaf0', edge: '#c33', color: '#a11f2e' }), 12.115, 1.42, -2.2, Math.PI / 2);
    // меню дня
    put(sign('МЕНЮ: оливье, шуба,\nторт. ТЕЛА В ХОЛОДИЛЬНИК\nНЕ КЛАСТЬ! (Шеф)', 1.7, 0.85, { bg: '#26352d', edge: '#7b4d2a', color: '#f2f2e6', k: 0.6, font: '"Comic Sans MS", cursive' }), 14.4, 1.75, -0.12, Math.PI); }
  put(sign('ХОЛОДИЛЬНИК', 1.5, 0.28, { bg: '#eaf4f8', edge: '#3a7ca5', color: '#20557a', font: 'Arial', w: 800 }), 19.88, 2.52, -6.7, -Math.PI / 2);
  // ---- холодильник ----
  { for (const y of [0.4, 1.0, 1.6]) me.add(box(3.8, 0.035, 0.5), '#aebbc2', [22.9, y, -8.55]); for (const x of [21.02, 22.9, 24.78]) for (const z of [-8.78, -8.32]) me.add(box(0.045, 1.8, 0.045), '#8f9ea6', [x, 0.9, z]);
    const C = ['#c8453a', '#e8b93f', '#4f8a4a', '#f1efe6', '#b3683b'];
    for (let i = 0; i < 24; i++) { const x = 21.2 + (i % 12) * 0.3, y = [0.42, 1.02, 1.62][i % 3], k = (i * 7) % 4; if (k < 2) s.add(cyl(0.08, 0.08, 0.2, 18), C[i % 5], [x, y + 0.1, -8.55]); else if (k === 2) m.add(box(0.24, 0.16, 0.34, 0.02), '#b98a58', [x, y + 0.08, -8.55]); else s.add(sph(0.1, 16, 12), '#e9c04a', [x, y + 0.08, -8.55], [0, 0, 0], [1, 0.8, 1]); }
    me.add(cyl(0.02, 0.02, 3.4, 10), '#8f9ea6', [22.8, 2.7, -4.6], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 7; i++) { const x = 21.3 + i * 0.5; me.add(tor(0.04, 0.007, 6, 14), '#777', [x, 2.65, -4.6]); if (i % 2) { s.add(blob(0.2, (a, b, c) => 1 - 0.25 * Math.max(0, b), 20, 14), '#b04a3c', [x, 2.2, -4.6], [0, 0, 0], [0.7, 1.7, 0.5]); s.add(sph(0.08), '#f0dcc8', [x, 2.52, -4.6]); } else for (let j = 0; j < 3; j++) s.add(caps(0.035, 0.18, 6, 12), '#a8402f', [x + (j % 2) * 0.03, 2.48 - j * 0.24, -4.6], [0, 0, (j % 2 - 0.5) * 0.2]); } }
  // ---- гардероб ----
  { me.add(cyl(0.02, 0.02, 5.2, 10), '#a7adb3', [-15.5, 1.7, 6], [Math.PI / 2, 0, 0]); for (const z of [3.5, 6, 8.5]) me.add(cyl(0.025, 0.03, 1.7, 10), '#a7adb3', [-15.5, 0.85, z]);
    const C = ['#5b4a3a', '#2f3e55', '#8a2f3b', '#3c5442', '#c2a878', '#1f1f25', '#7a5f86'];
    for (let i = 0; i < 17; i++) { const z = 3.7 + i * 0.29, c = C[i % 7]; s.add(blob(0.24, (x, y, zz) => (1 + 0.04 * Math.sin(x * 20)) * (y > 0.5 ? 0.9 : 1)), c, [-15.5, 1.12, z], [0, 0, 0], [0.95, 2.1 + (i % 3) * 0.15, 0.36]); me.add(tor(0.035, 0.006, 5, 12, 4.4), '#ccc', [-15.5, 1.7, z], [0, Math.PI / 2, 0]); if (i % 4 === 1) s.add(sph(0.12, 14, 10), '#e9e2d2', [-15.5, 1.58, z], [0, 0, 0], [1.1, 0.5, 0.7]); }
    m.add(box(0.5, 0.05, 1.8), '#7c4f2e', [-12.5, 1.9, 4]); for (let i = 0; i < 4; i++) s.add(cyl(0.12, 0.13, 0.12, 20), ['#2b2b30', '#7a4a2c', '#c9b38a', '#8a2f3b'][i], [-12.5, 2.0, 3.45 + i * 0.36]).add(cyl(0.2, 0.2, 0.012, 24), ['#2b2b30', '#7a4a2c', '#c9b38a', '#8a2f3b'][i], [-12.5, 1.94, 3.45 + i * 0.36]); }
  const plaque = (t, x, z, ry, w = 1.1) => put(sign(t, w, 0.27, { bg: '#5a3620', edge: '#d9b25f', color: '#f7dfa2' }), x, 2.55, z, ry);
  plaque('КУХНЯ', 11.88, -5.6, -Math.PI / 2); plaque('ВЫХОД', 11.88, 5.2, -Math.PI / 2); plaque('ГАРДЕРОБ', -11.88, 5.9, Math.PI / 2, 1.4); plaque('Во двор', 16.9, -0.12, Math.PI);

  // ---- подарки, шары, фикусы ----
  for (const [x, z, w, h, c, r] of [[-11.45, 8.45, 0.6, 0.45, '#e8657f', '#fff'], [-10.95, 8.55, 0.4, 0.3, '#4f9dc4', '#ffd166'], [-11.5, 8.0, 0.36, 0.28, '#f4d58a', '#b3344e'], [-11.42, 8.42, 0.38, 0.32, '#7fbf8f', '#fff']].map((q, i) => (i === 3 ? [...q, 0.45] : q)).map((q) => q)) { const y0 = c === '#7fbf8f' ? 0.45 : 0; void r; m.add(box(w, h, w, 0.012), c, [x, y0 + h / 2, z]); m.add(box(w + 0.01, h + 0.01, 0.06, 0.006), '#fff6e0', [x, y0 + h / 2, z]).add(box(0.06, h + 0.01, w + 0.01, 0.006), '#fff6e0', [x, y0 + h / 2, z]); for (const e of [-1, 1]) m.add(tor(0.055, 0.016, 6, 14), '#fff6e0', [x + e * 0.055, y0 + h + 0.03, z], [0, 0, e * 0.6]); }
  const plant = (x, z) => { m.add(lathe([[0, 0], [0.15, 0], [0.21, 0.32], [0.23, 0.34], [0.2, 0.34], [0, 0.31]], 22), '#c56b42', [x, 0, z]); for (let i = 0; i < 26; i++) { const a = i * 2.4, k = 0.5 + (i % 5) * 0.16; m.add(sph(0.1, 8, 6), i % 3 ? '#3f7a41' : '#5c9850', [x + Math.cos(a) * 0.24 * (1.2 - k * 0.4), 0.45 + k, z + Math.sin(a) * 0.24 * (1.2 - k * 0.4)], [a, a * 2, 0], [0.8, 0.16, 1.7]); } m.add(cyl(0.02, 0.03, 0.8, 8), '#6b4a2c', [x, 0.7, z]); };
  plant(11.5, 8.5); plant(11.5, -3.9); plant(-11.5, -8.3); plant(11.55, 3.4);
  const strings = []; const balloon = (x, y, z, c) => { s.add(sph(0.17, 18, 14), c, [x, y, z], [0, 0, 0], [1, 1.18, 1]).add(cone(0.022, 0.03, 7), c, [x, y - 0.21, z]); strings.push([[x, y - 0.22, z], [x + 0.03, y - 0.5, z + 0.02], [x, y - 0.85, z]]); };
  for (const [x, z] of [[-11.3, 7.2], [11.3, -8.4], [-11.3, -7], [11.2, 7.5]]) for (let i = 0; i < 5; i++) balloon(x + Math.cos(i * 1.26) * 0.25, 2.35 + (i % 3) * 0.22, z + Math.sin(i * 1.26) * 0.25, ['#f3a6b8', '#ffffff', '#e8657f', '#f2c14e', '#a7d3e8'][i]);
  strings.forEach((p) => m.add(tube(p, 0.003, 6, 4), '#eee'));

  // ---- люстры и гирлянды ----
  for (const [x, z] of [[-5, 4.6], [5, 4.6], [-6.5, -3.6], [6.5, -3.6]]) {
    me.add(cyl(0.012, 0.012, 0.5, 8), '#caa24c', [x, 3.05, z]).add(tor(0.48, 0.022, 8, 36), '#caa24c', [x, 2.72, z], [Math.PI / 2, 0, 0]).add(sph(0.075), '#caa24c', [x, 2.76, z]);
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, px = x + Math.cos(a) * 0.48, pz = z + Math.sin(a) * 0.48; me.add(tube([[x, 2.78, z], [x + Math.cos(a) * 0.25, 2.66, z + Math.sin(a) * 0.25], [px, 2.72, pz]], 0.01, 8, 5), '#caa24c'); m.add(cyl(0.017, 0.017, 0.1, 10), '#fff8e8', [px, 2.79, pz]); gw.add(sph(0.024, 10, 8), '#fff0c2', [px, 2.87, pz], [0, 0, 0], [1, 1.7, 1]); gl.add(cone(0.02, 0.08, 6), '#fff', [px, 2.64, pz], [Math.PI, 0, 0]); }
  }
  const bulbs = []; const garland = (a, b, sag, n) => { const p = []; for (let i = 0; i <= n; i++) { const t = i / n; p.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t]); } m.add(tube(p, 0.006, n * 2, 4), '#2c2c2c'); p.slice(1, -1).forEach((q) => bulbs.push(q)); };
  for (let i = 0; i < 4; i++) { const x = -12 + i * 6; garland([x, 3.1, 8.85], [x + 6, 3.1, 8.85], 0.35, 14); }
  garland([12.2, 3.0, 0.3], [25.8, 3.4, 4.5], 0.6, 26); garland([12.2, 3.0, 8.6], [25.8, 3.4, 4.5], 0.6, 26); garland([12.2, 3.0, 4.5], [25.8, 3.4, 8.8], 0.6, 26);
  const bi = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbs.length); const M4 = new THREE.Matrix4(), bc = ['#ffe2a0', '#ff9db0', '#a9e3ff', '#ffd166', '#c8f0b0'].map((c) => new THREE.Color(c)); bulbs.forEach((p, i) => { bi.setMatrixAt(i, M4.makeTranslation(p[0], p[1] - 0.04, p[2])); bi.setColorAt(i, bc[i % 5]); }); S.add(bi);

  // ---- двор ----
  { for (const x of [25.75]) me.add(cyl(0.04, 0.05, 3.4, 12), '#3a3d42', [x, 1.7, 4.5]);
    for (const [x, z] of [[13, 8.5], [25.4, 0.6]]) { me.add(cyl(0.035, 0.05, 2.5, 12), '#2f3136', [x, 1.25, z]).add(cyl(0.13, 0.15, 0.06, 16), '#2f3136', [x, 0.03, z]).add(cone(0.17, 0.12, 8), '#2f3136', [x, 2.86, z]); gw.add(sph(0.11, 14, 10), '#ffe6ab', [x, 2.68, z]); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, x = 19 + Math.cos(a) * (15 + (i * 7) % 5), z = 10 + Math.sin(a) * (13 + (i * 5) % 6); if (z < 11 && x < 27.5) continue; const h = 1.6 + (i * 13 % 7) * 0.2; m.add(cyl(0.12, 0.2, h, 10), '#5b412c', [x, h / 2, z]); for (let j = 0; j < 5; j++) m.add(blob(0.9, (p, q, r) => 1 + 0.12 * Math.sin(p * 9 + j) * Math.sin(q * 8) * Math.sin(r * 9), 14, 10), ['#2f5a33', '#3a6b3a', '#284d2d'][j % 3], [x + Math.cos(j * 1.3) * 0.6, h + 0.5 + (j % 3) * 0.45, z + Math.sin(j * 1.3) * 0.6]); }
    // вывеска
    put(sign('Ресторан «ЛЕБЕДЬ»', 3.2, 0.55, { color: '#fff0c8', lit: 1, glow: '#ff8a3c' }), 12.14, 2.78, 5.2, Math.PI / 2);
    // скамейка и мусорный бак
    for (let i = 0; i < 4; i++) m.add(box(1.6, 0.04, 0.09), '#8a5a30', [18.6, 0.45, 8.35 + i * 0.11]); for (const x of [17.95, 19.25]) me.add(box(0.05, 0.45, 0.45), '#2f3136', [x, 0.22, 8.5]);
    s.add(box(0.9, 0.95, 0.6, 0.05), '#3f6b4f', [13.0, 0.5, 0.5]).add(box(0.96, 0.08, 0.68, 0.03), '#33573f', [13.0, 1.02, 0.5], [0.05, 0, 0]); }
  // ---- такси ----
  { const b = new Baker(), k = new Baker(), Y = '#f5c21b', cx = 23.85, cz = 4.75; const L = 4.2, W = 1.78;
    const prof = [[-2.08, 0.42], [-2.1, 0.62], [-2.02, 0.78], [-1.25, 0.9], [-0.72, 1.36], [-0.45, 1.44], [0.72, 1.44], [1.0, 1.38], [1.5, 0.96], [2.0, 0.92], [2.1, 0.8], [2.1, 0.42]];
    const sh = new THREE.Shape(); sh.moveTo(prof[0][0], prof[0][1]); prof.slice(1).forEach((p) => sh.lineTo(...p)); for (const wx of [1.32, -1.3]) { sh.lineTo(wx + 0.36, 0.34); sh.absarc(wx, 0.34, 0.36, 0, Math.PI, false); } sh.lineTo(-2.08, 0.34); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: W - 0.16, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 3, curveSegments: 14 }); g.translate(0, 0, -(W - 0.16) / 2); b.add(g, Y);
    const glassC = '#28323c'; for (const e of [-1, 1]) { const gs = new THREE.Shape(); gs.moveTo(-1.1, 0.93); gs.lineTo(-0.66, 1.34); gs.lineTo(0.02, 1.38); gs.lineTo(0.02, 0.93); gs.closePath(); const g2 = new THREE.Shape(); g2.moveTo(0.1, 0.93); g2.lineTo(0.1, 1.38); g2.lineTo(0.86, 1.34); g2.lineTo(1.28, 0.95); g2.closePath(); for (const q of [gs, g2]) { const h = new THREE.ExtrudeGeometry(q, { depth: 0.01, bevelEnabled: false }); b.add(h, glassC, [0, 0, e > 0 ? 0.892 : -0.902]); } for (let i = 0; i < 12; i++) b.add(box(0.13, 0.065, 0.008, 0.002, 1), i % 2 ? '#16171a' : '#ffffff', [-0.95 + i * 0.13 + 0.2, 0.8, e * 0.897]).add(box(0.13, 0.065, 0.008, 0.002, 1), i % 2 ? '#ffffff' : '#16171a', [-0.95 + i * 0.13 + 0.2, 0.735, e * 0.897]); for (const x of [-0.35, 0.62]) k.add(box(0.16, 0.03, 0.03, 0.01), '#d5d8dd', [x, 0.88, e * 0.905]); b.add(box(0.12, 0.1, 0.16, 0.03), Y, [-0.98, 0.98, e * 0.98]);
      for (const wx of [1.32, -1.3]) { b.add(tor(0.235, 0.09, 12, 30), '#17181b', [wx, 0.33, e * 0.8]); k.add(cyl(0.19, 0.19, 0.12, 24), '#cfd3d8', [wx, 0.33, e * 0.82], [Math.PI / 2, 0, 0]); for (let i = 0; i < 5; i++) b.add(box(0.035, 0.3, 0.02, 0.008), '#3a3d42', [wx, 0.33, e * 0.885], [0, 0, i * 0.628]); } gw.add(sph(0.1, 14, 10), '#fff4cf', [cx + e * 0.62, 0.66, cz - 2.12], [0, 0, 0], [1.2, 0.75, 0.4]); gw.add(box(0.26, 0.1, 0.03, 0.01), '#ff3b30', [cx + e * 0.62, 0.72, cz + 2.16]); }
    b.add(box(0.04, 0.42, 1.36, 0.02), glassC, [-0.99, 1.13, 0], [0, 0, -0.85]).add(box(0.04, 0.44, 1.36, 0.02), glassC, [1.27, 1.17, 0], [0, 0, 0.86]);
    k.add(box(0.06, 0.12, 1.7, 0.03), '#c5c9ce', [-2.17, 0.42, 0]).add(box(0.06, 0.12, 1.7, 0.03), '#c5c9ce', [2.17, 0.42, 0]); for (let i = 0; i < 6; i++) k.add(box(0.03, 0.02, 0.7, 0.005), '#22252a', [-2.15, 0.56 + i * 0.03, 0]);
    const car = new THREE.Group(); car.add(b.mesh(satin), k.mesh(metal)); car.rotation.y = -Math.PI / 2; car.position.set(cx, 0, cz); S.add(car);
    gw.add(box(0.5, 0.17, 0.2, 0.03), '#ffdf6b', [cx, 1.57, cz + 0.1]); const t1 = sign('ТАКСИ', 0.46, 0.15, { color: '#111', font: 'Arial', w: 900, k: 0.9 }); put(t1, cx, 1.57, cz - 0.005, Math.PI); put(sign('ТАКСИ', 0.46, 0.15, { color: '#111', font: 'Arial', w: 900, k: 0.9 }), cx, 1.57, cz + 0.206);
    const ring = new THREE.Mesh(new THREE.RingGeometry(TAXI.r - 0.08, TAXI.r, 48), new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.35 })); ring.rotation.x = -Math.PI / 2; ring.position.set(TAXI.x, 0.015, TAXI.z); S.add(ring); }

  // небо
  const dome = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, map: canvasTex(512, 256, (x) => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#0e1533'); g.addColorStop(0.32, '#2f2c5c'); g.addColorStop(0.44, '#a85a72'); g.addColorStop(0.5, '#f6a86b'); g.addColorStop(1, '#2a3a2a'); x.fillStyle = g; x.fillRect(0, 0, 512, 256); x.fillStyle = '#fff'; for (let i = 0; i < 140; i++) { const s0 = Math.random() * 1.4; x.fillRect(Math.random() * 512, Math.random() * 85, s0, s0); } x.fillStyle = '#fff6dc'; x.beginPath(); x.arc(90, 48, 9, 0, 7); x.fill(); }) })); S.add(dome);

  for (const [b, mat, sh] of [[m, matte, 1], [s, satin, 1], [me, metal, 0], [cl, cloth, 1], [tm, matte, 0], [ts, satin, 0], [gw, glow, 0]]) { const q = b.mesh(mat, !!sh); if (mat === glow) q.receiveShadow = false; S.add(q); }
  const gm = gl.mesh(glass, false); gm.receiveShadow = false; S.add(gm);

  // ---- свет ----
  const hemi = new THREE.HemisphereLight('#fff2dc', '#7a5540', 0.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe3b8', 1.65); sun.position.set(4 - 7, 17, 0.5 + 6); sun.target.position.set(4.5, 0, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -21.5, right: 21.5, top: 12.5, bottom: -12.5, near: 1, far: 40 }); sun.shadow.normalBias = 0.035; sun.shadow.bias = -0.0004; scene.add(sun, sun.target);
  const lamp = (c, i, d, x, y, z) => { const l = new THREE.PointLight(c, i, d, 1.6); l.position.set(x, y, z); scene.add(l); return l; };
  const L = { stage: lamp('#ffb0c8', 6, 7, 0, 2.7, -6.4), kitchen: lamp('#f2fbff', 8, 9, 16, 2.7, -5), cold: lamp('#9fd6ff', 2.5, 6, 22.5, 2.6, -6.5), yard: lamp('#ffce8a', 9, 14, 19, 3, 4.5), dance: lamp('#ffd9a0', 5, 8, 0, 2.6, -1.6) };

  // ---- торт ----
  const cake = buildCake(); put(cake.g, 8.6, 0.805, -7.2);

  return {
    group: S, sun, cake,
    /** open – строка битов дверей, party – идёт ли праздник (танец/музыка) */
    update(dt, t, open, mood) {
      doors.forEach((pair, i) => { const o = open?.[i] === '1' || open?.[i] === 1 ? 1 : 0; pair.forEach((g) => { g.userData.k += (o - g.userData.k) * (1 - Math.exp(-dt * 9)); g.rotation.y = g.userData.base + g.userData.e * g.userData.k * 1.7; }); });
      ball.rotation.y = t * 0.8;
      const p = mood.party ? 1 : 0;
      if (p) { const h = (t * 0.35) % 1; L.dance.color.setHSL(h, 0.85, 0.6); L.stage.color.setHSL((h + 0.4) % 1, 0.85, 0.65); L.dance.intensity = 14 + Math.sin(t * 9) * 5; dance.material.emissive.setHSL(h, 0.7, 0.5); dance.material.emissiveIntensity = 0.35 + 0.2 * Math.sin(t * 9); }
      else { L.dance.color.set('#ffd9a0'); L.stage.color.set('#ffb0c8'); L.dance.intensity = 5; dance.material.emissiveIntensity = 0; }
      hemi.intensity = mood.party ? 0.35 : 0.5; sun.intensity = mood.party ? 1 : 2.3;
    },
  };
}

function buildCake() {
  const g = new THREE.Group(), parts = [];
  const stand = new Baker(); stand.add(lathe([[0, 0], [0.2, 0], [0.05, 0.03], [0.05, 0.1], [0.42, 0.13], [0.43, 0.145], [0, 0.145]], 36), '#e6c062'); g.add(stand.mesh(metal));
  const tiers = [[0.37, 0.26, 0.145, 6, '#fff7ee'], [0.26, 0.23, 0.405, 4, '#fbd7df'], [0.16, 0.2, 0.635, 2, '#fff7ee']];
  for (const [r, h, y, n, c] of tiers) for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, da = (Math.PI * 2) / n, b = new Baker();
    b.add(new THREE.CylinderGeometry(r, r, h, Math.ceil(36 / n), 1, false, a0, da), c, [0, y + h / 2, 0]);
    for (const [a, f] of [[a0, 1], [a0 + da, -1]]) for (let k = 0; k < 5; k++) { const w = new THREE.PlaneGeometry(r, h / 5); w.translate(r / 2, 0, 0); b.add(w, k % 2 ? '#f6e3b8' : '#c98a4b', [0, y + (k + 0.5) * h / 5, 0], [0, a - Math.PI / 2 + (f > 0 ? 0 : 0), 0]); const w2 = w.clone(); w2.scale(1, 1, -1); b.add(w2, k % 2 ? '#f6e3b8' : '#c98a4b', [0, y + (k + 0.5) * h / 5, 0], [0, a - Math.PI / 2, 0]); }
    const m = Math.round(26 * r / 0.37 / n * 1.6);
    for (let j = 0; j < m; j++) { const a = a0 + ((j + 0.5) / m) * da; b.add(sph(0.021, 8, 6), '#ffffff', [Math.sin(a) * r, y + h, Math.cos(a) * r], [0, 0, 0], [1, 1.15, 1]).add(sph(0.017, 7, 5), '#f2a7b6', [Math.sin(a) * r, y + 0.015, Math.cos(a) * r]); if (j % 2) { const p = [0, 1, 2, 3, 4].map((q) => { const aa = a - 0.13 / r * 0.37 + q * 0.065 / r * 0.37; return [Math.sin(aa) * (r + 0.004), y + h - 0.03 - Math.sin((q / 4) * Math.PI) * 0.05, Math.cos(aa) * (r + 0.004)]; }); b.add(tube(p, 0.0065, 10, 5), '#ffffff'); } }
    const am = a0 + da / 2; b.add(sph(0.028, 10, 8), '#d3222f', [Math.sin(am) * r * 0.78, y + h + 0.018, Math.cos(am) * r * 0.78]).add(cone(0.014, 0.014, 6), '#4c8c3f', [Math.sin(am) * r * 0.78, y + h + 0.046, Math.cos(am) * r * 0.78]);
    const q = b.mesh(satin); q.material = satinD; parts.push(q); g.add(q);
  }
  // фигурки молодожёнов
  const t = new Baker(); t.add(caps(0.018, 0.05), '#1c1f2b', [-0.028, 0.885, 0]).add(sph(0.018), '#f0c3a0', [-0.028, 0.945, 0]).add(cyl(0.018, 0.02, 0.012, 12), '#1c1f2b', [-0.028, 0.965, 0]).add(cone(0.038, 0.09, 14), '#fff', [0.028, 0.88, 0]).add(sph(0.018), '#f0c3a0', [0.028, 0.94, 0]).add(sph(0.019), '#6b3f22', [0.028, 0.948, 0.005]);
  const top = t.mesh(satin); g.add(top);
  return { g, set(n) { // верх съедают первым
    parts.forEach((p, i) => { p.visible = i < n; }); top.visible = n >= 12; } };
}
const satinD = std({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
export { mergeGeometries, V };
