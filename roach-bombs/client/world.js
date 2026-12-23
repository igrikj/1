// Кухня с точки зрения таракана: пол, стены, предметы, еда, свет.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HX, HZ, SOLID } from '../shared/map.js';

const M = (color, rough = 0.7, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...o });
const seed = (a) => () => { a = Math.imul(a ^ a >>> 15, a | 1) + 0x9e3779b9 | 0; return ((a ^ a >>> 14) >>> 0) / 4294967296; };
function canvas(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t; }
const lathe = (pts, m, seg = 40) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), m);
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const box = (w, h, d, m, r = 0.12) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m);

function tiles() {
  const r = seed(5);
  return canvas(1024, 1024, (g, W) => { const n = 4, s = W / n; g.fillStyle = '#6f5a45'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = (i + j) % 2; const k = r() * 10 - 5; g.fillStyle = a ? `hsl(12 48% ${43 + k}%)` : `hsl(38 58% ${82 + k * 0.5}%)`; g.beginPath(); g.roundRect(i * s + 5, j * s + 5, s - 10, s - 10, 9); g.fill(); g.save(); g.clip();
      for (let q = 0; q < 70; q++) { g.fillStyle = a ? `rgba(255,190,150,${r() * 0.07})` : `rgba(130,80,40,${r() * 0.07})`; g.beginPath(); g.ellipse(i * s + r() * s, j * s + r() * s, 6 + r() * 34, 3 + r() * 10, r() * 3, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 5; g.strokeRect(i * s + 7, j * s + 7, s - 14, s - 14); g.restore(); } });
}
const wood = (c1, c2, rep) => canvas(512, 512, (g, W, H) => { const r = seed(9); g.fillStyle = c1; g.fillRect(0, 0, W, H); g.strokeStyle = c2; for (let i = 0; i < 90; i++) { g.globalAlpha = 0.08 + r() * 0.25; g.lineWidth = 1 + r() * 4; const x = r() * W; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + r() * 30 - 15, H / 3, x + r() * 30 - 15, H * 0.66, x, H); g.stroke(); } }, rep);
const label = (w, h, bg, draw) => canvas(w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.textAlign = 'center'; draw(g, w, h); });
const txt = (g, s, x, y, size, fill, st) => { g.font = `900 ${size}px Rubik, sans-serif`; if (st) { g.lineWidth = size * 0.16; g.lineJoin = 'round'; g.strokeStyle = st; g.strokeText(s, x, y); } g.fillStyle = fill; g.fillText(s, x, y); };

const FOOD = {
  pizza(g, r) { // кусок пиццы лежит на полу
    const sh = new THREE.Shape(); sh.moveTo(0, -r * 1.25); sh.lineTo(r * 0.95, r * 0.75); sh.quadraticCurveTo(0, r * 1.15, -r * 0.95, r * 0.75); sh.closePath();
    const base = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelSize: 0.08, bevelThickness: 0.08 }), M('#d9973f', 0.8)); base.rotation.x = -Math.PI / 2; base.position.y = 0.08; g.add(base);
    const top = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelSize: 0.05, bevelThickness: 0.06 }), M('#ffc94d', 0.35)); top.rotation.x = -Math.PI / 2; top.scale.setScalar(0.9); top.position.y = 0.36; g.add(top);
    const cr = mesh(new THREE.CapsuleGeometry(0.36, r * 1.65, 6, 16), M('#c67a2c', 0.75), 0, 0.42, -r * 0.92); cr.rotation.z = Math.PI / 2; g.add(cr);
    for (const [x, z] of [[-0.7, -0.75], [0.75, -0.6], [0.05, 0.35], [-0.1, 1.5], [0.1, -1.1]]) g.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 24), M('#b8321f', 0.4), x, 0.56, z));
    for (const [x, z] of [[0.55, 0.45], [-0.55, 0.15], [0.3, -0.35]]) { const o = mesh(new THREE.TorusGeometry(0.17, 0.075, 8, 18), M('#29331a', 0.3), x, 0.56, z); o.rotation.x = Math.PI / 2; g.add(o); }
  },
  cheese(g, r) {
    const sh = new THREE.Shape(); sh.moveTo(-r, -r * 0.8); sh.lineTo(r * 1.05, 0); sh.lineTo(-r, r * 0.8); sh.closePath(); for (const [x, y, q] of [[-1.1, 0.5, 0.33], [-0.2, -0.1, 0.4], [-1.2, -0.7, 0.25], [0.8, 0.05, 0.2]]) { const h = new THREE.Path(); h.absellipse(x, y, q, q, 0, 6.3); sh.holes.push(h); }
    const m = mesh(new THREE.ExtrudeGeometry(sh, { depth: 1.7, bevelSize: 0.08, bevelThickness: 0.08, curveSegments: 20 }), M('#ffc53a', 0.45)); m.rotation.x = -Math.PI / 2; m.position.y = 0.1; g.add(m);
    g.add(mesh(new THREE.BoxGeometry(r * 1.4, 0.3, r), M('#e3a01c', 0.6), -0.4, 0.3, 0));
  },
  melon(g, r) { // ломоть арбуза стоит дугой вниз
    const slice = (R, d, c, ro) => { const sh = new THREE.Shape(); sh.absarc(0, 0, R, Math.PI, 0, false); sh.closePath(); const m = mesh(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 40 }), M(c, ro)); m.position.z = -d / 2; return m; };
    const s = new THREE.Group(); [[1.15, 0.9, '#2c7a34', 0.4], [1.07, 0.96, '#e9f2c4', 0.6], [0.98, 1.02, '#e8353b', 0.45]].forEach(([k, d, c, ro], i) => { const m = slice(r * k, d, c, ro); m.position.y = i * 0.035; s.add(m); });
    for (let i = 0; i < 9; i++) for (const q of [-0.5, 0.5]) { const a = Math.PI + 0.35 + i * 0.3, k = r * (i % 2 ? 0.75 : 0.5), o = mesh(new THREE.SphereGeometry(0.09, 10, 8), M('#1d0f0b', 0.3), Math.cos(a) * k, Math.sin(a) * k, q); o.scale.set(0.8, 1.5, 0.5); s.add(o); }
    s.position.y = r * 1.13; s.rotation.y = 0.4; g.add(s);
  },
  cookie(g, r) {
    const m = mesh(new THREE.CylinderGeometry(r * 0.94, r, 0.55, 40), M('#c98a45', 0.9), 0, 0.3, 0); g.add(m); const d = mesh(new THREE.SphereGeometry(r * 0.95, 32, 12, 0, 7, 0, 1.4), M('#d39a55', 0.95), 0, 0.5, 0); d.scale.y = 0.16; g.add(d);
    const q = seed(3); for (let i = 0; i < 12; i++) { const a = q() * 6.28, k = Math.sqrt(q()) * r * 0.8; const c = mesh(new THREE.SphereGeometry(0.17 + q() * 0.1, 10, 8), M('#3a1a0e', 0.4), Math.cos(a) * k, 0.72, Math.sin(a) * k); c.scale.y = 0.6; g.add(c); }
  },
  donut(g, r) {
    const a = mesh(new THREE.TorusGeometry(r * 0.64, r * 0.36, 20, 48), M('#d99a4e', 0.7), 0, r * 0.36, 0); a.rotation.x = Math.PI / 2; g.add(a);
    const b = mesh(new THREE.TorusGeometry(r * 0.64, r * 0.375, 20, 48), M('#ff7fae', 0.25), 0, r * 0.42, 0); b.rotation.x = Math.PI / 2; b.scale.z = 0.95; g.add(b); a.scale.z = 0.9;
    const q = seed(8), cs = ['#fff', '#ffe04a', '#57c7ff', '#7be07b']; for (let i = 0; i < 46; i++) { const t = q() * 6.28, f = q() * 2 - 1, R = r * (0.64 + 0.3 * f), s = mesh(new THREE.CapsuleGeometry(0.045, 0.16, 3, 6), M(cs[i % 4], 0.4), Math.cos(t) * R, r * 0.42 + Math.sqrt(1 - f * f * 0.64) * r * 0.36, Math.sin(t) * R); s.rotation.set(1.57, 0, q() * 6); g.add(s); }
  },
  egg(g, r) {
    const sh = new THREE.Shape(); for (let i = 0; i <= 60; i++) { const a = i / 60 * 6.2832, k = r * (0.95 + 0.09 * Math.sin(a * 3) + 0.06 * Math.sin(a * 5 + 1)); i ? sh.lineTo(Math.cos(a) * k, Math.sin(a) * k) : sh.moveTo(Math.cos(a) * k, Math.sin(a) * k); }
    const w = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelSize: 0.14, bevelThickness: 0.12, bevelSegments: 5 }), M('#fffaf0', 0.25)); w.rotation.x = -Math.PI / 2; w.position.y = 0.12; g.add(w);
    const y = mesh(new THREE.SphereGeometry(r * 0.42, 32, 16, 0, 7, 0, 1.57), M('#ffab17', 0.12), 0.2, 0.3, 0.1); y.scale.y = 0.62; g.add(y);
  },
  sausage(g, r) {
    const a = mesh(new THREE.CapsuleGeometry(0.62, 2.3, 10, 24), M('#c4492e', 0.28), 0, 0.62, 0); a.rotation.set(0, 0.5, Math.PI / 2); g.add(a); for (const s of [-1, 1]) { const t = mesh(new THREE.ConeGeometry(0.2, 0.35, 10), M('#8d2f1e', 0.5), Math.cos(0.5) * s * 1.88, 0.62, -Math.sin(0.5) * s * 1.88); t.rotation.z = s * 1.57; g.add(t); }
    const c = new THREE.CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => { const u = -1.3 + i * 0.2; return new THREE.Vector3(u * Math.cos(0.5) + Math.sin(i * 1.8) * 0.12, 1.24, -u * Math.sin(0.5) + Math.sin(i * 1.8) * 0.22); })); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 60, 0.08, 8), M('#ffc21f', 0.25)));
  },
  sugar(g, r) { const m = M('#ffffff', 0.55), q = seed(4); for (const [x, y, z] of [[-0.75, 0, -0.5], [0.7, 0, -0.6], [0, 0, 0.75], [-0.05, 1.15, -0.1]]) { const o = box(1.12, 1.12, 1.12, m, 0.1); o.position.set(x, y + 0.57, z); o.rotation.y = q() * 1.5; g.add(o); } },
};

const THING = {
  leg(g, s, W) { g.add(mesh(new THREE.CylinderGeometry(s.r * 1.15, s.r * 0.85, s.h, 32), W.oak, 0, s.h / 2, 0), mesh(new THREE.CylinderGeometry(s.r, s.r, 0.35, 32), M('#2b2320', 0.9), 0, 0.17, 0)); },
  chair(g, s, W) { g.add(mesh(new THREE.CylinderGeometry(s.r * 0.95, s.r * 0.75, s.h, 24), W.dark, 0, s.h / 2, 0), mesh(new THREE.CylinderGeometry(s.r, s.r, 0.3, 24), M('#ded3c0', 0.9), 0, 0.15, 0)); },
  cereal(g, s) { const t = label(600, 850, '#ffbf1c', (c, w, h) => { c.fillStyle = '#e5381f'; c.beginPath(); c.ellipse(w / 2, 210, 290, 130, -0.1, 0, 7); c.fill(); c.save(); c.translate(w / 2, 245); c.rotate(-0.09); txt(c, 'ХРУМ', 0, 0, 170, '#fff', '#7a1408'); c.restore(); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(w / 2, 620, 230, 90, 0, 0, 7); c.fill(); const q = seed(6); for (let i = 0; i < 40; i++) { c.lineWidth = 13; c.strokeStyle = i % 2 ? '#c9741b' : '#e59a3a'; c.beginPath(); c.arc(w / 2 + (q() - 0.5) * 340, 610 + (q() - 0.5) * 90, 22, 0, 7); c.stroke(); } txt(c, 'колечки', w / 2, 420, 70, '#7a1408'); txt(c, '300 г', w - 90, h - 36, 42, '#7a1408'); });
    const f = M('#fff', 0.6, { map: t }), sd = M('#e5381f', 0.6), m = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, s.h, s.hz * 2), [sd, sd, sd, sd, f, f]); m.position.y = s.h / 2; g.add(m); },
  milk(g, s) { const t = label(512, 900, '#f4f8ff', (c, w, h) => { c.fillStyle = '#2f7fd8'; c.fillRect(0, h * 0.62, w, h); c.beginPath(); for (let i = 0; i <= 8; i++) c.arc(i * w / 8, h * 0.62, 44, 0, 7); c.fill(); txt(c, 'МОЛОКО', w / 2, 330, 104, '#2f7fd8'); txt(c, '3,2 %', w / 2, 760, 110, '#fff'); });
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, s.h * 0.8, s.hz * 2), M('#fff', 0.5, { map: t })); m.position.y = s.h * 0.4; g.add(m); const roof = mesh(new THREE.CylinderGeometry(0.02, s.hx * 1.414, s.h * 0.2, 4, 1), M('#e8f0fc', 0.5), 0, s.h * 0.9, 0); roof.rotation.y = Math.PI / 4; g.add(roof); },
  mug(g, s) { const m = M('#1f8f86', 0.2); g.add(lathe([[0, 0.05], [s.r * 0.85, 0.05], [s.r * 0.93, 0.25], [s.r * 0.95, s.h], [s.r * 0.85, s.h], [s.r * 0.82, 0.4], [0, 0.4]], m, 48)); const h = mesh(new THREE.TorusGeometry(1.15, 0.27, 14, 32, Math.PI), m, s.r * 0.86, s.h * 0.5, 0); h.rotation.z = -Math.PI / 2; g.add(h); for (const y of [0.75, 0.88]) { const b = mesh(new THREE.TorusGeometry(s.r * 0.95, 0.07, 8, 48), M('#ffe9c2', 0.3), 0, s.h * y, 0); b.rotation.x = Math.PI / 2; g.add(b); } },
  matches(g, s) { const t = label(700, 380, '#c93524', (c, w, h) => { c.lineWidth = 12; c.strokeStyle = '#ffe2a8'; c.strokeRect(22, 22, w - 44, h - 44); txt(c, 'СПИЧКИ', w / 2, 165, 116, '#ffe2a8'); txt(c, 'не игрушка', w / 2, 270, 62, '#fff'); });
    const a = M('#fff', 0.8, { map: t }), b = M('#5b3523', 1), m = new THREE.Mesh(new THREE.BoxGeometry(s.hx * 2, s.h, s.hz * 2), [M('#e6c899', 0.9), M('#e6c899', 0.9), a, a, b, b]); m.position.y = s.h / 2; g.add(m); for (let i = 0; i < 3; i++) { const x = mesh(new THREE.BoxGeometry(0.16, 0.16, 3), M('#e8c98f', 0.9), 4 + i * 0.4, 0.1, 0.6 - i * 0.5); x.rotation.y = 0.5 + i * 0.7; const h = mesh(new THREE.SphereGeometry(0.17, 12, 8), M('#a3231a', 0.8), 0, 0, 1.5); h.scale.z = 1.5; x.add(h); g.add(x); } },
  can(g, s) { const t = label(1024, 512, '#d8382b', (c, w, h) => { c.fillStyle = '#fff3d6'; c.fillRect(0, 150, w, 210); for (const x of [w * 0.25, w * 0.75]) txt(c, 'ТОМАТЫ', x, 295, 104, '#b01e14'); }); g.add(mesh(new THREE.CylinderGeometry(s.r, s.r, s.h, 48, 1, true), M('#fff', 0.35, { map: t }), 0, s.h / 2, 0)); const m = M('#cfd3d6', 0.25, { metalness: 0.9 }); g.add(mesh(new THREE.CylinderGeometry(s.r * 0.95, s.r * 0.95, 0.1, 48), m, 0, s.h - 0.06, 0)); for (const y of [0.08, s.h]) { const q = mesh(new THREE.TorusGeometry(s.r, 0.1, 8, 48), m, 0, y, 0); q.rotation.x = Math.PI / 2; g.add(q); } },
  bottle(g, s) { const m = M('#3f8a3a', 0.08, { transparent: true, opacity: 0.82 }); g.add(lathe([[0, 0.05], [s.r * 0.9, 0.05], [s.r * 0.95, 0.4], [s.r * 0.95, s.h * 0.55], [s.r * 0.42, s.h * 0.75], [s.r * 0.4, s.h * 0.97], [0, s.h * 0.97]], m, 40)); const t = label(1024, 300, '#fff1cc', (c, w) => { for (const x of [w * 0.25, w * 0.75]) txt(c, 'МАСЛО', x, 190, 120, '#3b6b1f'); }); g.add(mesh(new THREE.CylinderGeometry(s.r * 0.97, s.r * 0.97, 2.4, 40, 1, true), M('#fff', 0.7, { map: t }), 0, 2.5, 0), mesh(new THREE.CylinderGeometry(s.r * 0.48, s.r * 0.48, 0.8, 24), M('#e8b21d', 0.4), 0, s.h, 0)); },
  cork(g, s) { g.add(mesh(new THREE.CylinderGeometry(s.r, s.r * 0.88, s.h, 28), M('#cfa06a', 0.95), 0, s.h / 2, 0), mesh(new THREE.CylinderGeometry(s.r * 0.89, s.r * 0.885, 0.4, 28), M('#7d1f3c', 0.8), 0, 0.2, 0)); },
  onion(g, s) { g.add(lathe([[0, 0], [1.2, 0.1], [2.2, 1], [2.35, 1.9], [1.7, 3], [0.6, 3.7], [0.25, 4.6], [0, 4.7]], M('#cf8a35', 0.35), 40)); for (let i = 0; i < 9; i++) { const c = new THREE.CatmullRomCurve3([[0.9, 0.05], [2.22, 1], [2.38, 1.9], [1.73, 3], [0.62, 3.7]].map(([r, y]) => new THREE.Vector3(Math.cos(i * 0.698) * r, y, Math.sin(i * 0.698) * r))); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.025, 5), M('#8f5418', 0.6))); } },
  food(g, s) { FOOD[s.id](g, s.r); const q = seed(s.id.length * 77 + Math.round(s.x * 3)), m = M({ pizza: '#d9973f', cheese: '#ffc53a', melon: '#e8353b', cookie: '#c98a45', donut: '#ff9cc0', egg: '#fffaf0', sausage: '#c4492e', sugar: '#fff' }[s.id], 0.8), im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.14), m, 60), o = new THREE.Object3D(); for (let i = 0; i < 60; i++) { const a = q() * 6.28, r = s.r + 0.2 + q() * q() * 2.4; o.position.set(Math.cos(a) * r, 0.07, Math.sin(a) * r); o.rotation.set(q() * 6, q() * 6, 0); o.scale.setScalar(0.4 + q() * 1.1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } g.add(im); },
};

export function makeWorld(renderer) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#3a2418'); scene.fog = new THREE.Fog('#4a2f1e', 45, 120);
  const es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p; void main(){ vec3 d=normalize(p); vec3 c=mix(vec3(.55,.34,.2),vec3(.85,.72,.55),smoothstep(-.3,.5,d.y)); c+=vec3(7.,5.6,3.8)*smoothstep(.9,.96,dot(d,normalize(vec3(-.55,.7,.45)))); c+=vec3(1.2,1.5,2.)*smoothstep(.8,.95,dot(d,normalize(vec3(.9,.35,-.3)))); gl_FragColor=vec4(c,1.);}' })));
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(es, 0.02).texture; scene.environmentIntensity = 0.6;
  const sun = new THREE.DirectionalLight('#ffe9c8', 2.9), dir = new THREE.Vector3(-0.5, 0.78, 0.42).normalize(); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 110 }); sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.0005; scene.add(sun, sun.target);
  const flash = new THREE.PointLight('#ffb45a', 0, 26, 1.6); scene.add(flash);
  const W = { oak: M('#fff', 0.45, { map: wood('#b06a34', '#5f3013', [2, 6]) }), dark: M('#fff', 0.5, { map: wood('#5f7f86', '#2e484f', [1, 6]) }) };

  const ft = tiles(); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set((HX * 2 + 4) / 28, (HZ * 2 + 4) / 28); const floor = mesh(new THREE.PlaneGeometry(HX * 2 + 4, HZ * 2 + 4), M('#fff', 0.38, { map: ft })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // стены: сзади шкафы, по бокам обои с плинтусом, холодильник слева
  const paper = canvas(256, 256, (g) => { g.fillStyle = '#e9b44c'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f4cb74'; for (let i = 0; i < 4; i++) g.fillRect(i * 64, 0, 30, 256); g.fillStyle = '#c9742e'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(i * 64 + 15, j * 64 + (i % 2) * 32 + 16, 6, 0, 7); g.fill(); } }, [7, 5]);
  const wallM = M('#fff', 0.9, { map: paper }), skirt = M('#fff4df', 0.5);
  const wall = (len, x, z, ry) => { const w = mesh(new THREE.PlaneGeometry(len, 50), wallM, x, 25, z); w.rotation.y = ry; const s = box(len, 3.4, 0.9, skirt, 0.2); s.position.set(x, 1.6, z); s.rotation.y = ry; s.receiveShadow = true; scene.add(w, s); };
  wall(HZ * 2 + 4, -HX - 0.9, 0, Math.PI / 2); wall(HZ * 2 + 4, HX + 0.9, 0, -Math.PI / 2); wall(HX * 2 + 4, 0, HZ + 0.9, Math.PI);
  const door = M('#2f7a72', 0.35), dk = M('#1c2a2a', 0.9), brass = M('#e0b04a', 0.25, { metalness: 0.9 }); const kick = mesh(new THREE.BoxGeometry(HX * 2 + 4, 4, 1), dk, 0, 2, -HZ - 1.6); scene.add(kick);
  for (let i = 0; i < 4; i++) { const x = -25.5 + i * 17, d = box(16.4, 34, 1.6, door, 0.3); d.position.set(x, 21.5, -HZ - 0.9); const p = box(12, 28, 0.5, M('#38897f', 0.35), 0.2); p.position.set(x, 21.5, -HZ - 0.05); const h = mesh(new THREE.CapsuleGeometry(0.4, 5, 6, 14), brass, x + (i % 2 ? -7 : 7), 22, -HZ + 0.8); scene.add(d, p, h); }

  const posts = [];
  for (const s of SOLID) { const g = new THREE.Group(); g.position.set(s.x, 0, s.z); THING[s.kind](g, s, W); g.traverse((o) => { if (o.isMesh) { o.castShadow = !o.isInstancedMesh; o.receiveShadow = true; } }); scene.add(g);
    if (s.h > 40) { const ms = []; g.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); ms.push(o.material); } }); posts.push({ s, ms, k: 1 }); } }
  // мелочи на полу, сквозь них можно ходить
  const q = seed(12), pea = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 12, 8), M('#6da83a', 0.5), 26), rice = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.06, 0.26, 3, 8), M('#fff8e6', 0.5), 160), o = new THREE.Object3D();
  for (const [im, n, y] of [[pea, 26, 0.2], [rice, 160, 0.06]]) { for (let i = 0; i < n; i++) { o.position.set((q() * 2 - 1) * (HX - 1), y, (q() * 2 - 1) * (HZ - 1)); o.rotation.set(1.57, 0, q() * 6); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } im.castShadow = im.receiveShadow = true; scene.add(im); }
  scene.add(new THREE.HemisphereLight('#ffe8c9', '#8a5a38', 0.75));
  return { scene, sun, dir, flash, posts };
}
