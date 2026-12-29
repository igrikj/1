// Кухня с точки зрения таракана: пол, стены, предметы, еда, свет.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DOOR, SUN, SUN_I, SUN_C } from './light.js';
import { GLSL_NOISE } from './glsl.js';
import { HX, HZ, SOLID, FOODS, HOME, FLOOR0, footprint } from '../shared/map.js';
import { Loose } from './loose.js';

const M = (color, rough = 0.7, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...o });
/** Живая поверхность: зерно по месту в мире. f – частота, c – разброс цвета, b – рельеф, pit – поры */
const G = (m, f, c, b = 0, pit = 0, st = [1, 1, 1]) => { m.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vG; ${GLSL_NOISE} float gH(vec3 p){ p *= vec3(${st.map((v) => v.toFixed(2))}) * ${f.toFixed(2)}; float n = vnoise(p) * 0.6 + vnoise(p * 2.7) * 0.4; return n - ${pit.toFixed(2)} * smoothstep(0.62, 0.74, vnoise(p * 0.8 + 7.0)); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>\nfloat gN = gH(vG); diffuseColor.rgb *= 1.0 + (gN - 0.5) * ${c.toFixed(2)};`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (0.5 - gN) * 0.25, 0.05, 1.0);')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ float H = gN * ${b.toFixed(4)}; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(H) * r1 + dFdy(H) * r2); normal = normalize(abs(det) * normal - g); }`); };
  const k = 'g' + [f, c, b, pit, st]; m.customProgramCacheKey = () => k; return m; };
const seed = (a) => () => { a = Math.imul(a ^ a >>> 15, a | 1) + 0x9e3779b9 | 0; return ((a ^ a >>> 14) >>> 0) / 4294967296; };
function canvas(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t; }
const lathe = (pts, m, seg = 40) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), m);
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const box = (w, h, d, m, r = 0.12) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m);

const wood = (c1, c2, rep) => canvas(512, 512, (g, W, H) => { const r = seed(9); g.fillStyle = c1; g.fillRect(0, 0, W, H); g.strokeStyle = c2; for (let i = 0; i < 90; i++) { g.globalAlpha = 0.08 + r() * 0.25; g.lineWidth = 1 + r() * 4; const x = r() * W; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + r() * 30 - 15, H / 3, x + r() * 30 - 15, H * 0.66, x, H); g.stroke(); } }, rep);
const label = (w, h, bg, draw) => canvas(w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.textAlign = 'center'; draw(g, w, h); });
const txt = (g, s, x, y, size, fill, st) => { g.font = `900 ${size}px Rubik, sans-serif`; if (st) { g.lineWidth = size * 0.16; g.lineJoin = 'round'; g.strokeStyle = st; g.strokeText(s, x, y); } g.fillStyle = fill; g.fillText(s, x, y); };

const FOOD = {
  pizza(g, r) { // кусок пиццы лежит на полу
    const sh = new THREE.Shape(); sh.moveTo(0, -r * 1.25); sh.lineTo(r * 0.95, r * 0.75); sh.quadraticCurveTo(0, r * 1.15, -r * 0.95, r * 0.75); sh.closePath();
    const base = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelSize: 0.08, bevelThickness: 0.08 }), G(M('#c98534', 0.85), 2.5, 0.6, 0.08, 0.4)); base.rotation.x = -Math.PI / 2; base.position.y = 0.08; g.add(base);
    const top = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelSize: 0.05, bevelThickness: 0.06 }), G(M('#f0a92f', 0.34), 1.3, 0.9, 0.2)); top.rotation.x = -Math.PI / 2; top.scale.setScalar(0.9); top.position.y = 0.36; g.add(top);
    const cr = mesh(new THREE.CapsuleGeometry(0.36, r * 1.65, 6, 16), G(M('#b26a24', 0.8), 2.2, 0.8, 0.12, 0.4), 0, 0.42, -r * 0.92); cr.rotation.z = Math.PI / 2; g.add(cr);
    for (const [x, z] of [[-0.7, -0.75], [0.75, -0.6], [0.05, 0.35], [-0.1, 1.5], [0.1, -1.1]]) g.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 24), G(M('#a02a1a', 0.36), 5, 0.6, 0.05), x, 0.56, z));
    for (const [x, z] of [[0.55, 0.45], [-0.55, 0.15], [0.3, -0.35]]) { const o = mesh(new THREE.TorusGeometry(0.17, 0.075, 8, 18), M('#29331a', 0.3), x, 0.56, z); o.rotation.x = Math.PI / 2; g.add(o); }
  },
  cheese(g, r) {
    const sh = new THREE.Shape(); sh.moveTo(-r, -r * 0.8); sh.lineTo(r * 1.05, 0); sh.lineTo(-r, r * 0.8); sh.closePath(); for (const [x, y, q] of [[-1.1, 0.5, 0.33], [-0.2, -0.1, 0.4], [-1.2, -0.7, 0.25], [0.8, 0.05, 0.2]]) { const h = new THREE.Path(); h.absellipse(x, y, q, q, 0, 6.3); sh.holes.push(h); }
    const m = mesh(new THREE.ExtrudeGeometry(sh, { depth: 1.7, bevelSize: 0.08, bevelThickness: 0.08, curveSegments: 20 }), G(M('#f5b52e', 0.42), 1.6, 0.35, 0.1, 1.1)); m.rotation.x = -Math.PI / 2; m.position.y = 0.1; g.add(m);
    g.add(mesh(new THREE.BoxGeometry(r * 1.4, 0.3, r), M('#e3a01c', 0.6), -0.4, 0.3, 0));
  },
  melon(g, r) { // ломоть арбуза стоит дугой вниз
    const slice = (R, d, c, ro) => { const sh = new THREE.Shape(); sh.absarc(0, 0, R, Math.PI, 0, false); sh.closePath(); const m = mesh(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 40 }), G(M(c, ro), 6, c === '#e8353b' ? 0.7 : 0.3, 0.03)); m.position.z = -d / 2; return m; };
    const s = new THREE.Group(); [[1.15, 0.9, '#2c7a34', 0.4], [1.07, 0.96, '#e9f2c4', 0.6], [0.98, 1.02, '#e8353b', 0.45]].forEach(([k, d, c, ro], i) => { const m = slice(r * k, d, c, ro); m.position.y = i * 0.035; s.add(m); });
    for (let i = 0; i < 9; i++) for (const q of [-0.5, 0.5]) { const a = Math.PI + 0.35 + i * 0.3, k = r * (i % 2 ? 0.75 : 0.5), o = mesh(new THREE.SphereGeometry(0.09, 10, 8), M('#1d0f0b', 0.3), Math.cos(a) * k, Math.sin(a) * k, q); o.scale.set(0.8, 1.5, 0.5); s.add(o); }
    s.position.y = r * 1.13; s.rotation.y = 0.4; g.add(s);
  },
  cookie(g, r) {
    const m = mesh(new THREE.CylinderGeometry(r * 0.94, r, 0.55, 40), G(M('#b9783a', 0.95), 3, 0.7, 0.12, 0.5), 0, 0.3, 0); g.add(m); const d = mesh(new THREE.SphereGeometry(r * 0.95, 32, 12, 0, 7, 0, 1.4), G(M('#c98d4b', 0.95), 3, 0.7, 0.14, 0.6), 0, 0.5, 0); d.scale.y = 0.16; g.add(d);
    const q = seed(3); for (let i = 0; i < 12; i++) { const a = q() * 6.28, k = Math.sqrt(q()) * r * 0.8; const c = mesh(new THREE.SphereGeometry(0.17 + q() * 0.1, 10, 8), M('#3a1a0e', 0.4), Math.cos(a) * k, 0.72, Math.sin(a) * k); c.scale.y = 0.6; g.add(c); }
  },
  donut(g, r) {
    const a = mesh(new THREE.TorusGeometry(r * 0.64, r * 0.36, 20, 48), G(M('#c98840', 0.75), 2.5, 0.5, 0.05), 0, r * 0.36, 0); a.rotation.x = Math.PI / 2; g.add(a);
    const b = mesh(new THREE.TorusGeometry(r * 0.64, r * 0.375, 20, 48), M('#ff7fae', 0.25), 0, r * 0.42, 0); b.rotation.x = Math.PI / 2; b.scale.z = 0.95; g.add(b); a.scale.z = 0.9;
    const q = seed(8), cs = ['#fff', '#ffe04a', '#57c7ff', '#7be07b']; for (let i = 0; i < 46; i++) { const t = q() * 6.28, f = q() * 2 - 1, R = r * (0.64 + 0.3 * f), s = mesh(new THREE.CapsuleGeometry(0.045, 0.16, 3, 6), M(cs[i % 4], 0.4), Math.cos(t) * R, r * 0.42 + Math.sqrt(1 - f * f * 0.64) * r * 0.36, Math.sin(t) * R); s.rotation.set(1.57, 0, q() * 6); g.add(s); }
  },
  egg(g, r) {
    const sh = new THREE.Shape(); for (let i = 0; i <= 60; i++) { const a = i / 60 * 6.2832, k = r * (0.95 + 0.09 * Math.sin(a * 3) + 0.06 * Math.sin(a * 5 + 1)); i ? sh.lineTo(Math.cos(a) * k, Math.sin(a) * k) : sh.moveTo(Math.cos(a) * k, Math.sin(a) * k); }
    const w = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelSize: 0.14, bevelThickness: 0.12, bevelSegments: 5 }), G(M('#fbf5ea', 0.24), 0.9, 0.12, 0.12)); w.rotation.x = -Math.PI / 2; w.position.y = 0.12; g.add(w);
    const y = mesh(new THREE.SphereGeometry(r * 0.42, 32, 16, 0, 7, 0, 1.57), M('#ffab17', 0.12), 0.2, 0.3, 0.1); y.scale.y = 0.62; g.add(y);
  },
  sausage(g, r) {
    const a = mesh(new THREE.CapsuleGeometry(0.62, 2.3, 10, 24), G(M('#a93a24', 0.3), 2.5, 0.35, 0.04, 0, [0.4, 1, 1]), 0, 0.62, 0); a.rotation.set(0, 0.5, Math.PI / 2); g.add(a); for (const s of [-1, 1]) { const t = mesh(new THREE.ConeGeometry(0.2, 0.35, 10), M('#8d2f1e', 0.5), Math.cos(0.5) * s * 1.88, 0.62, -Math.sin(0.5) * s * 1.88); t.rotation.z = s * 1.57; g.add(t); }
    const c = new THREE.CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => { const u = -1.3 + i * 0.2; return new THREE.Vector3(u * Math.cos(0.5) + Math.sin(i * 1.8) * 0.12, 1.24, -u * Math.sin(0.5) + Math.sin(i * 1.8) * 0.22); })); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 60, 0.08, 8), M('#ffc21f', 0.25)));
  },
  sugar(g) { const o = box(2.2, 2.2, 2.2, G(M('#f7f4ee', 0.6), 10, 0.12, 0.05), 0.16); o.position.y = 1.1; g.add(o); },
};

export const CRUMB = { pizza: '#d9973f', cheese: '#ffc53a', melon: '#e8353b', cookie: '#c98a45', donut: '#ff9cc0', egg: '#fffaf0', sausage: '#c4492e', sugar: '#fff' };
const THING = {
  leg(g, s, W) { // точёная ножка: шар у пола, поясок, плавное утолщение и квадратный верх под столешницей
    const p = [[0, 0], [0.95, 0], [1.3, 0.45], [1.5, 1.3], [1.36, 2.2], [0.86, 2.95], [0.86, 3.15], [1.22, 3.4], [1.28, 3.75], [1.22, 4.1], [0.84, 4.35], [0.86, 6], [1.08, 11], [1.38, 19], [1.44, 25], [1.2, 33], [0.95, 37.5], [1.4, 38.2], [1.46, 38.9], [1.4, 39.6], [1, 40.2], [1, 41]].map(([x, y]) => new THREE.Vector2(x * s.r / 1.5, y));
    const o = mesh(new THREE.LatheGeometry(new THREE.SplineCurve(p).getPoints(110).map((v) => v.setX(Math.max(0, v.x))), 40), W.oak), top = box(3, s.h - 40.6, 3, W.oak, 0.25); top.position.y = (s.h + 40.6) / 2; g.add(o, top); },
  cereal(g, s) { const t = label(600, 850, '#ffbf1c', (c, w, h) => { c.fillStyle = '#e5381f'; c.beginPath(); c.ellipse(w / 2, 210, 290, 130, -0.1, 0, 7); c.fill(); c.save(); c.translate(w / 2, 245); c.rotate(-0.09); txt(c, 'CRUNCH', 0, 0, 122, '#fff', '#7a1408'); c.restore(); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(w / 2, 620, 230, 90, 0, 0, 7); c.fill(); const q = seed(6); for (let i = 0; i < 40; i++) { c.lineWidth = 13; c.strokeStyle = i % 2 ? '#c9741b' : '#e59a3a'; c.beginPath(); c.arc(w / 2 + (q() - 0.5) * 340, 610 + (q() - 0.5) * 90, 22, 0, 7); c.stroke(); } txt(c, 'honey loops', w / 2, 420, 70, '#7a1408'); txt(c, '300 g', w - 90, h - 36, 42, '#7a1408'); });
    const f = M('#fff', 0.6, { map: t }), sd = M('#e5381f', 0.6), m = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, s.h, s.hz * 2), [sd, sd, sd, sd, f, f]); m.position.y = s.h / 2 - 0.1; g.add(m); },
  milk(g, s) { const t = label(512, 900, '#f4f8ff', (c, w, h) => { c.fillStyle = '#2f7fd8'; c.fillRect(0, h * 0.62, w, h); c.beginPath(); for (let i = 0; i <= 8; i++) c.arc(i * w / 8, h * 0.62, 44, 0, 7); c.fill(); txt(c, 'MILK', w / 2, 340, 150, '#2f7fd8'); txt(c, '3.2%', w / 2, 760, 110, '#fff'); });
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, s.h * 0.8, s.hz * 2), M('#fff', 0.5, { map: t })); m.position.y = s.h * 0.4 - 0.1; g.add(m); const roof = mesh(new THREE.CylinderGeometry(0.02, s.hx * 1.414, s.h * 0.2, 4, 1), M('#e8f0fc', 0.5), 0, s.h * 0.9, 0); roof.rotation.y = Math.PI / 4; g.add(roof); },
  mug(g, s) { const m = G(M('#2b9b8f', 0.18), 1.2, 0.2, 0.02); g.add(lathe([[0, 0.05], [s.r * 0.85, 0.05], [s.r * 0.93, 0.25], [s.r * 0.95, s.h], [s.r * 0.85, s.h], [s.r * 0.82, 0.4], [0, 0.4]], m, 48)); const h = mesh(new THREE.TorusGeometry(1.15, 0.27, 14, 32, Math.PI), m, s.r * 0.86, s.h * 0.5, 0); h.rotation.z = -Math.PI / 2; g.add(h); for (const y of [0.75, 0.88]) { const b = mesh(new THREE.TorusGeometry(s.r * 0.95, 0.07, 8, 48), M('#ffe9c2', 0.3), 0, s.h * y, 0); b.rotation.x = Math.PI / 2; g.add(b); } },
  matches(g, s) { const t = label(700, 380, '#c93524', (c, w, h) => { c.lineWidth = 12; c.strokeStyle = '#ffe2a8'; c.strokeRect(22, 22, w - 44, h - 44); txt(c, 'MATCHES', w / 2, 165, 112, '#ffe2a8'); txt(c, 'not a toy', w / 2, 270, 62, '#fff'); });
    const a = M('#fff', 0.8, { map: t }), b = G(M('#4a2a1c', 1), 16, 0.9, 0.05), m = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, s.h, s.hz * 2), [G(M('#d8b680', 0.95), 5, 0.5, 0.03, 0, [1, 0.3, 1]), G(M('#d8b680', 0.95), 5, 0.5, 0.03, 0, [1, 0.3, 1]), a, a, b, b]); m.position.y = s.h / 2 - 0.1; g.add(m); },
  can(g, s) { const t = label(1024, 512, '#d8382b', (c, w, h) => { c.fillStyle = '#fff3d6'; c.fillRect(0, 150, w, 210); for (const x of [w * 0.25, w * 0.75]) txt(c, 'TOMATOES', x, 285, 78, '#b01e14'); }); g.add(mesh(new THREE.CylinderGeometry(s.r, s.r, s.h, 48, 1, true), M('#fff', 0.35, { map: t }), 0, s.h / 2, 0)); const m = M('#cfd3d6', 0.25, { metalness: 0.9 }); g.add(mesh(new THREE.CylinderGeometry(s.r * 0.95, s.r * 0.95, 0.1, 48), m, 0, s.h - 0.06, 0)); for (const y of [0.08, s.h]) { const q = mesh(new THREE.TorusGeometry(s.r, 0.1, 8, 48), m, 0, y, 0); q.rotation.x = Math.PI / 2; g.add(q); } },
  bottle(g, s) { const m = M('#3f8a3a', 0.08, { transparent: true, opacity: 0.82 }); g.add(lathe([[0, 0.05], [s.r * 0.9, 0.05], [s.r * 0.95, 0.4], [s.r * 0.95, s.h * 0.55], [s.r * 0.42, s.h * 0.75], [s.r * 0.4, s.h * 0.97], [0, s.h * 0.97]], m, 40)); const t = label(1024, 300, '#fff1cc', (c, w) => { for (const x of [w * 0.25, w * 0.75]) txt(c, 'OIL', x, 190, 120, '#3b6b1f'); }); g.add(mesh(new THREE.CylinderGeometry(s.r * 0.97, s.r * 0.97, 2.4, 40, 1, true), M('#fff', 0.7, { map: t }), 0, 2.5, 0), mesh(new THREE.CylinderGeometry(s.r * 0.48, s.r * 0.48, 0.8, 24), M('#e8b21d', 0.4), 0, s.h, 0)); },
  cork(g, s) { g.add(mesh(new THREE.CylinderGeometry(s.r, s.r * 0.88, s.h, 28), G(M('#c08d55', 0.95), 5, 0.9, 0.05, 0.9), 0, s.h / 2, 0), mesh(new THREE.CylinderGeometry(s.r * 0.89, s.r * 0.885, 0.4, 28), M('#7d1f3c', 0.8), 0, 0.2, 0)); },
  onion(g, s) { g.add(lathe([[0, 0], [1.2, 0.1], [2.2, 1], [2.35, 1.9], [1.7, 3], [0.6, 3.7], [0.25, 4.6], [0, 4.7]], G(M('#c07a2a', 0.32), 2.2, 0.7, 0.05, 0, [1, 0.25, 1]), 40)); for (let i = 0; i < 9; i++) { const c = new THREE.CatmullRomCurve3([[0.9, 0.05], [2.22, 1], [2.38, 1.9], [1.73, 3], [0.62, 3.7]].map(([r, y]) => new THREE.Vector3(Math.cos(i * 0.698) * r, y, Math.sin(i * 0.698) * r))); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.025, 5), M('#8f5418', 0.6))); } },
  food(g, s) { const f = new THREE.Group(); FOOD[s.id](f, FOODS.find((q) => q.id === s.id).r); if (['melon', 'sausage'].includes(s.id)) f.rotation.y = -s.yaw; g.add(f); },
  lump(g, s) { const o = box(s.hx * 2, s.h, s.hz * 2, G(M('#f7f4ee', 0.6), 14, 0.12, 0.05), 0.1); o.position.y = s.h / 2; g.add(o); },
};

// Глазурованная плитка: рисунок, швы, фаска, царапины и потёртость считаются в шейдере, поэтому резкие вплотную.
export const FLOOR = { w: HX * 2 + 4, d: HZ * 2 + 4, tile: 7 };
function floorMat(bake) {
  const m = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.3 });
  m.onBeforeCompile = (s) => {
    if (bake) s.uniforms.tFloor = { value: bake.floor };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; ${bake ? 'uniform sampler2D tFloor;' : ''}\n${GLSL_NOISE}
      float tRough; vec3 tN;
      vec3 tileAt(vec2 p){ vec2 g = p / ${FLOOR.tile.toFixed(1)}, id = floor(g), q = (fract(g) - 0.5) * ${FLOOR.tile.toFixed(1)}; float chk = mod(id.x + id.y, 2.0), h = hash13(vec3(id, 1.7)), h2 = hash13(vec3(id, 5.1));
        vec2 a = abs(q), rr = max(a - 3.02, 0.0); float d = length(rr) - 0.3 + min(max(a.x - 3.02, a.y - 3.02), 0.0), px = fwidth(p.x) + fwidth(p.y);
        float tile = smoothstep(0.03 + px, -0.03 - px, d), far = smoothstep(0.5, 0.05, px);
        float cloud = vnoise(vec3(p * 0.3 + h * 40.0, h)) * 0.75 + vnoise(vec3(p * 0.9 + h * 9.0, 3.0)) * 0.25, fine = mix(0.5, vnoise(vec3(p * 9.0, 1.0)), far), grit = mix(0.5, vnoise(vec3(p * 42.0, 2.0)), smoothstep(0.08, 0.01, px));
        vec3 terra = mix(vec3(0.36, 0.085, 0.036), vec3(0.62, 0.20, 0.085), cloud * 0.75 + h * 0.35), cream = mix(vec3(0.72, 0.6, 0.43), vec3(0.86, 0.77, 0.61), cloud * 0.6 + h * 0.4);
        vec3 c = mix(cream, terra, chk); c *= 0.95 + 0.1 * fine; c *= 1.0 - 0.2 * smoothstep(0.8, 0.95, vnoise(vec3(p * 2.6, h2 * 7.0))) * fine;
        c *= mix(1.0, 0.72, smoothstep(-0.55, 0.0, d) * (0.5 + 0.5 * fine));
        vec3 grout = vec3(0.20, 0.135, 0.085) * (0.6 + 0.6 * grit) * (0.75 + 0.5 * cloud);
        float worn = smoothstep(0.35, 0.8, vnoise(vec3(p * 0.16, 9.0)) + 0.3 * (fine - 0.5));
        tRough = mix(0.92, mix(0.12, 0.34, worn) + 0.07 * (fine - 0.5) + 0.05 * grit, tile);
        // наклон: каждая плитка лежит чуть криво, у кромки фаска, глазурь слегка волнистая
        vec2 bev = normalize(rr * sign(q) + 1e-4) * smoothstep(-0.34, 0.02, d) * tile * 0.32; if (rr.x + rr.y < 0.001) bev = (a.x > a.y ? vec2(sign(q.x), 0.0) : vec2(0.0, sign(q.y))) * smoothstep(-0.3, 0.02, d) * tile * 0.32;
        vec2 wav = vec2(vnoise(vec3(p * 1.3, 4.0)) - vnoise(vec3(p * 1.3 + vec2(0.35, 0.0), 4.0)), vnoise(vec3(p * 1.3, 4.0)) - vnoise(vec3(p * 1.3 + vec2(0.0, 0.35), 4.0))) * 0.016 * far;
        vec2 gr = vec2(grit - 0.5, vnoise(vec3(p * 42.0, 8.0)) - 0.5) * (1.0 - tile) * 0.8 * far;
        tN = normalize(vec3((vec2(h, h2) - 0.5) * 0.012 + bev + wav + gr, 1.0)).xzy;
        return mix(grout, c, tile); }`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = tileAt(vW.xz);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(tRough, 0.08, 1.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * tN);');
    if (bake) s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace('return probeE(worldP, worldNormal) * envMapIntensity;', `return texture2D(tFloor, worldP.xz / vec2(${FLOOR.w.toFixed(1)}, ${FLOOR.d.toFixed(1)}) + 0.5).rgb * envMapIntensity;`));
  };
  return m;
}
const outside = () => canvas(512, 1024, (g, w, h) => { // размытый двор за стеклом
  const q = seed(21), a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#9cc6f4'); a.addColorStop(0.7, '#d5e6f6'); a.addColorStop(0.88, '#fff3da'); a.addColorStop(1, '#8d8a4a'); g.fillStyle = a; g.fillRect(0, 0, w, h); g.filter = 'blur(16px)';
  for (let i = 0; i < 60; i++) { const y = h * (0.9 + q() * 0.1); g.fillStyle = ['#7f9a3e', '#a8b552', '#5e7c35', '#d4c766'][i % 4]; g.globalAlpha = 0.5; g.beginPath(); g.arc(q() * w, y, 10 + q() * 30, 0, 7); g.fill(); } });

/** bake: запечённый свет; без него мир годится только как геометрия для tools/bake.js */
export function makeWorld(bake) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#2a1a10');
  const sun = new THREE.DirectionalLight(SUN_C, SUN_I), dir = SUN; sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 27, bottom: -27, near: 1, far: 120 }); sun.shadow.normalBias = 0.02; sun.shadow.bias = -0.0005; sun.shadow.radius = 2.2; scene.add(sun, sun.target);
  const flash = new THREE.PointLight('#ffa040', 0, 30, 1.7); scene.add(flash);
  const W = { oak: M('#fff', 0.42, { map: wood('#a8622f', '#5a2c11', [2, 6]) }) };

  const floor = mesh(new THREE.PlaneGeometry(FLOOR.w, FLOOR.d), floorMat(bake)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.userData.albedo = [0.56, 0.34, 0.2]; scene.add(floor);
  const H = 120, paper = canvas(256, 256, (g) => { g.fillStyle = '#dfa83f'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#ecc06a'; for (let i = 0; i < 4; i++) g.fillRect(i * 64, 0, 30, 256); g.fillStyle = '#b9652a'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(i * 64 + 15, j * 64 + (i % 2) * 32 + 16, 6, 0, 7); g.fill(); } }, [1, 1]);
  const wallM = M('#fff', 0.92, { map: paper }), skirt = G(M('#efe3cb', 0.38), 0.6, 0.14, 0.02), add = (...o) => { for (const q of o) { q.traverse((k) => { k.receiveShadow = true; }); scene.add(q); } };
  const wall = (len, x, y, h, z, ry) => { const g = new THREE.PlaneGeometry(len, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 10, uv.getY(i) * h / 10); const w = mesh(g, wallM, x, y + h / 2, z); w.rotation.y = ry; add(w); };
  const plinth = (len, x, z, ry) => { const s = box(len, 3.1, 0.7, skirt, 0.18), t = box(len, 0.5, 1, skirt, 0.2), c = new THREE.Group(); s.position.y = 1.55; t.position.y = 0.25; c.add(s, t); c.position.set(x, 0, z); c.rotation.y = ry; add(c); };
  wall(HZ * 2 + 4, HX + 0.9, 0, H, 0, -Math.PI / 2); plinth(HZ * 2 + 4, HX + 0.9, 0, -Math.PI / 2); wall(HX * 2 + 4, 0, 0, H, HZ + 0.9, Math.PI); plinth(HX * 2 + 4, 0, HZ + 0.9, Math.PI); wall(HX * 2 + 4, 0, 56, H - 56, -HZ - 0.9, 0);
  const ceil = mesh(new THREE.PlaneGeometry(FLOOR.w, FLOOR.d), M('#f3ead8', 0.95), 0, H, 0); ceil.rotation.x = Math.PI / 2; add(ceil);
  // три балконные двери: источник всего света
  const X = -HX - 0.9, pane = M('#f4ead6', 0.32), sky = new THREE.MeshBasicMaterial({ map: outside(), color: new THREE.Color(5.2, 5.4, 6), fog: false }), O = DOOR.half + 0.7;
  for (const z of [-DOOR.step, 0, DOOR.step]) {
    const bar = (w, h, y, dz, dx = 0.9) => { const b = box(dx, h, w, pane, 0.14); b.position.set(X, y, z + dz); add(b); };
    bar(0.8, DOOR.y1, DOOR.y1 / 2, -DOOR.half - 0.3, 1.5); bar(0.8, DOOR.y1, DOOR.y1 / 2, DOOR.half + 0.3, 1.5); bar(0.84, DOOR.y1, DOOR.y1 / 2, 0, 1.3); bar(DOOR.half * 2, DOOR.y0, DOOR.y0 / 2, 0); for (const k of [-1, 1]) { const p = box(0.5, DOOR.y0 * 0.55, DOOR.half * 0.72, pane, 0.2); p.position.set(X + 0.45, DOOR.y0 * 0.5, z + k * DOOR.half * 0.5); add(p); }
    for (let y = DOOR.y0 + DOOR.bar; y < DOOR.y1; y += DOOR.bar) bar(DOOR.half * 2, 0.48, y, 0, 0.7);
    const g = mesh(new THREE.PlaneGeometry(DOOR.half * 2, DOOR.y1), sky, X - 0.6, DOOR.y1 / 2, z); g.rotation.y = Math.PI / 2; g.userData.sky = true; scene.add(g);
    const kn = mesh(new THREE.SphereGeometry(0.55, 20, 14), M('#d9a441', 0.22, { metalness: 1 }), X + 1.3, 37, z - 1); add(kn);
  }
  for (const [a, b] of [[-HZ - 2, -DOOR.step - O], [-DOOR.step + O, -O], [O, DOOR.step - O], [DOOR.step + O, HZ + 2]]) { wall(b - a, X, 0, H, (a + b) / 2, Math.PI / 2); plinth(b - a, X, (a + b) / 2, Math.PI / 2); }
  wall(HZ * 2 + 4, X, DOOR.y1, H - DOOR.y1, 0, Math.PI / 2);
  const door = G(M('#1f6a5f', 0.3), 0.8, 0.16, 0.02), dk = G(M('#23211e', 0.62), 0.7, 0.8, 0.02), brass = M('#d9a441', 0.24, { metalness: 1 }), kick = mesh(new THREE.BoxGeometry(HX * 2 + 4, 4, 1), dk, 0, 2, -HZ - 1.6); add(kick);
  for (let i = 0; i < 4; i++) { const x = -25.5 + i * 17, d = box(16.6, 52, 1.6, door, 0.3); d.position.set(x, 30, -HZ - 0.9); const fr = [[0, 5.9, 11.9, 1.5], [0, 54, 11.9, 1.5], [-6.6, 30, 1.5, 49.6], [6.6, 30, 1.5, 49.6]].map(([dx, y, w, h]) => { const b = box(w, h, 0.5, door, 0.2); b.position.set(x + dx, y, -HZ - (dx ? 0 : 0.04)); return b; }); const h = mesh(new THREE.CapsuleGeometry(0.4, 5, 6, 14), brass, x + (i % 2 ? -6.6 : 6.6), 27, -HZ + 1); add(d, ...fr, h); }
  const top = box(36, 2.4, 25, W.oak, 0.5); top.position.set(0, 61, 1.5); add(top); for (const [w, d, z] of [[24, 1.2, -5], [24, 1.2, 8]]) { const a = box(w, 5, d, W.oak, 0.2); a.position.set(0, 57, z); add(a); }

  const posts = [];
  const things = []; SOLID.forEach((s, i) => { const g = new THREE.Group(); g.userData.move = s.h < 40; THING[s.kind](g, s, W); things.push(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = !o.isInstancedMesh; o.receiveShadow = true; } }); scene.add(g);
    if (s.h > 40) { const ms = []; g.traverse((o) => { if (o.isMesh) { const b = o.material; o.material = b.clone(); o.material.onBeforeCompile = b.onBeforeCompile; o.material.transparent = true; o.renderOrder = -1; ms.push(o.material); } }); posts.push({ s, ms, k: 1 }); } });
  // Мягкая тень предмета там, куда не попадает солнце: предметы двигаются, поэтому в запечённый свет она не входит
  const N = things.length, sg = new THREE.InstancedBufferGeometry(), sp = new THREE.PlaneGeometry(2, 2); sg.setIndex(sp.index); sg.setAttribute('position', sp.attributes.position); const [sa, sb] = [0, 1].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); sg.setAttribute('s' + k, a); return a; }); sg.instanceCount = N;
  const sm = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, vertexShader: 'attribute vec4 s0, s1; varying vec2 p; varying vec4 a, b; void main(){ a = s0; b = s1; p = position.xy * (s0.zw + 3.5); gl_Position = projectionMatrix * viewMatrix * vec4(s0.x + p.x * s1.x - p.y * s1.y, 0.008, s0.y + p.x * s1.y + p.y * s1.x, 1.0); if (s0.z <= 0.0) gl_Position = vec4(2.0); }',
    fragmentShader: 'varying vec2 p; varying vec4 a, b; void main(){ vec2 q = abs(p) - a.zw; float d = b.w > 0.5 ? length(p) - a.z : length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), k = 0.5 + b.z * 1.3; gl_FragColor = vec4(0.03, 0.015, 0.008, (0.5 * exp(-max(d, 0.0) * 1.6 / k) * smoothstep(3.4, 1.5, d)) / (1.0 + b.z * 1.4)); }' })); sm.material.side = THREE.DoubleSide; sm.frustumCulled = false; sm.renderOrder = 1; if (bake) scene.add(sm);
  const pq = new THREE.Quaternion(), pv = new THREE.Vector3();
  /** Ставит предмет: [x, y, z центра, кватернион] */
  const place = (i, p) => { const s = SOLID[i], g = things[i]; pq.set(p[3], p[4], p[5], p[6]).normalize(); g.quaternion.copy(pq); g.position.copy(pv.set(0, -s.h / 2, 0).applyQuaternion(pq)).add(pv.set(p[0], p[1], p[2])); const f = footprint(i, p); sa.array.set([f.x, f.z, s.h > 40 ? 0 : f.r || f.hx, f.r || f.hz], i * 4); sb.array.set([f.c ?? 1, f.s ?? 0, Math.max(0, f.lo || 0), f.r ? 1 : 0], i * 4); sa.needsUpdate = sb.needsUpdate = true; };
  HOME.forEach((p, i) => { if (SOLID[i].h > 40) things[i].position.set(p[0], 0, p[2]); else place(i, p); });
  // мелочи на полу, сквозь них можно ходить, а взрыв их разбрасывает
  const loose = new Loose(scene), q = seed(12), ZX = (a) => new THREE.Quaternion().setFromEuler(new THREE.Euler(1.5708, 0, a)), any = () => ({ x: (q() * 2 - 1) * (HX - 1), z: (q() * 2 - 1) * (HZ - 1), s: 1, q: ZX(q() * 6) });
  if (bake) {
    loose.add([[new THREE.SphereGeometry(0.2, 12, 8), M('#6da83a', 0.5)]], Array.from({ length: 34 }, any), 0.2); loose.add([[new THREE.CapsuleGeometry(0.06, 0.26, 3, 8), M('#fff8e6', 0.5)]], Array.from({ length: 220 }, any), 0.06, new THREE.Vector3(0, 1, 0), 1.1);
    const hd = new THREE.SphereGeometry(0.17, 12, 8); hd.scale(1, 1, 1.5); hd.translate(0, 0, 1.5); loose.add([[new THREE.BoxGeometry(0.16, 0.16, 3), G(M('#dcb97c', 0.9), 9, 0.6, 0.02, 0, [1, 1, 0.12])], [hd, M('#a3231a', 0.8)]], Array.from({ length: 9 }, (_, i) => ({ x: 2 + (i < 5 ? 4 + i * 0.4 : -4.4 + i * 0.3), z: -7 + 0.6 - (i % 5) * 0.5, s: 1, q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.5 + i * 0.7) })), 0.1, new THREE.Vector3(0, 0, 1), 1.1);
    for (const f of FOODS) loose.add([[new THREE.DodecahedronGeometry(0.14), M(CRUMB[f.id], 0.8)]], Array.from({ length: 70 }, () => { const a = q() * 6.28, r = f.r + 0.2 + q() * q() * 2.4; return { x: f.x + Math.cos(a) * r, z: f.z + Math.sin(a) * r, s: 0.4 + q() * 1.1, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(q() * 6, q() * 6, 0)) }; }), 0.08, null, 1.15);
  }
  // снимок комнаты для отражений: делается один раз, когда свет уже на месте
  const reflect = (renderer) => { const g = new THREE.PMREMGenerator(renderer), tiny = new THREE.Scene(); tiny.background = new THREE.Color(0.3, 0.2, 0.13); scene.environment = g.fromScene(tiny).texture; renderer.shadowMap.enabled = false; scene.position.y = -6; scene.updateMatrixWorld(true); const t = g.fromScene(scene, 0.008, 0.1, 300).texture; scene.position.y = 0; scene.updateMatrixWorld(true); scene.environment = t; renderer.shadowMap.enabled = true; };
  /** Освещение: k – солнце из дверей, env – рассеянный свет комнаты. */
  const light = (k, env) => { sun.intensity = SUN_I * k; scene.environmentIntensity = env; sky.color.setRGB(5.2 * k + 0.02, 5.4 * k + 0.03, 6 * k + 0.06); };
  return { light, scene, sun, dir, flash, posts, reflect, place, loose };
}
