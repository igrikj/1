// Кот. Форма собирается в коде: мышцы – сглаженные капсулы, по ним строится одна сетка с костями,
// мех – слои прозрачной щетины. Движение считается каждый кадр: лапы ставятся на пол через обратную кинематику.
import * as THREE from 'three';
import { CAT } from '../shared/cat.js';
import { GLSL_NOISE } from './glsl.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, sst = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// кость: [родитель, x, y, z] в позе «стоит», морда смотрит на +z
const B = { hips: [null, 0, 11.3, -7.6], mid: ['hips', 0, 11.4, -1], chest: ['mid', 0, 11.1, 4.6], neck: ['chest', 0, 13.4, 8], head: ['neck', 0, 16.4, 10.6], jaw: ['head', 0, 15.2, 11.8], earL: ['head', 1.9, 18.6, 10.6], earR: ['head', -1.9, 18.6, 10.6] };
for (const [s, m] of [['L', 1], ['R', -1]]) Object.assign(B, { ['sh' + s]: ['chest', m * 2.1, 9.8, 5.6], ['el' + s]: ['sh' + s, m * 2.3, 6, 4.4], ['wr' + s]: ['el' + s, m * 2.2, 1.9, 5.4], ['th' + s]: ['hips', m * 2.1, 9.8, -7.8], ['kn' + s]: ['th' + s, m * 2.7, 6.2, -5.4], ['ho' + s]: ['kn' + s, m * 2.5, 3.1, -9.2], ['ft' + s]: ['ho' + s, m * 2.5, 0.9, -8] });
const TAIL = [[0, 12.2, -10.4], [0, 12.6, -13.2], [0, 12.4, -16], [0, 11.8, -18.7], [0, 11, -21.3], [0, 10.4, -23.8]]; TAIL.forEach((p, i) => { B['t' + i] = [i ? 't' + (i - 1) : 'hips', ...p]; });
const NAMES = Object.keys(B), at = (n) => B[n].slice(1);

// мышцы: [кость, точка a, точка b, радиус a, радиус b, сглаживание]
const P = [];
const cap = (bone, a, b, ra, rb, k = 1.1) => P.push({ bone, a, b, ra, rb, k }), ell = (bone, c, r, k = 0.7) => P.push({ bone, c, r, k });
cap('hips', [0, 11.2, -8.6], [0, 11.1, -4], 3.1, 3.2, 1.6); cap('mid', [0, 11, -4], [0, 10.7, 1.5], 3.2, 3.5, 1.6); cap('chest', [0, 10.7, 1.5], [0, 10.9, 6], 3.5, 3.3, 1.6); cap('neck', [0, 12.4, 7], [0, 15.4, 9.6], 2.6, 2.2, 1.5);
ell('head', [0, 16.6, 11.2], [3.0, 2.65, 2.85], 1); for (const m of [1, -1]) { ell('head', [m * 1.75, 15.7, 11.6], [1.55, 1.45, 1.6]); ell('head', [m * 0.72, 15.25, 13.75], [1.0, 0.82, 0.95], 0.45); } ell('head', [0, 16.3, 13.2], [0.95, 0.85, 1.4], 0.7); ell('jaw', [0, 14.5, 13.2], [0.95, 0.62, 1.05], 0.35);
for (const [s, m] of [['L', 1], ['R', -1]]) {
  cap('sh' + s, [m * 2, 10.4, 5.4], at('el' + s), 2.1, 1.25, 1.2); cap('el' + s, at('el' + s), at('wr' + s), 1.25, 0.92, 0.6); cap('wr' + s, at('wr' + s), [m * 2.2, 0.95, 5.9], 0.95, 0.9, 0.5); ell('wr' + s, [m * 2.2, 0.82, 6.5], [1.2, 0.8, 1.35], 0.5);
  cap('th' + s, [m * 1.9, 10, -7.6], at('kn' + s), 2.7, 1.55, 1.3); cap('kn' + s, at('kn' + s), at('ho' + s), 1.5, 0.82, 0.8); cap('ho' + s, at('ho' + s), at('ft' + s), 0.85, 0.85, 0.5); ell('ft' + s, [m * 2.5, 0.78, -7.2], [1.12, 0.76, 1.5], 0.5);
  for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.56, z = -Math.abs(i - 1.5) * 0.22; ell('wr' + s, [m * 2.2 + x, 0.62, 7.75 + z], [0.34, 0.5, 0.55], 0.12); ell('ft' + s, [m * 2.5 + x * 0.94, 0.6, -5.85 + z], [0.32, 0.47, 0.55], 0.12); }
  for (let i = 0; i < 7; i++) { const q = i / 6; cap('ear' + s, [m * (1.05 + q * 1.75), 18.2 - q * 0.75, 10.7], [m * (2.2 + q * 0.12), 21.2 - Math.abs(q - 0.4) * 0.2, 10.45], 0.3, 0.1, 0.35); }
}
TAIL.forEach((p, i) => { if (i) cap('t' + (i - 1), TAIL[i - 1], p, 1.2 - i * 0.07, 1.13 - i * 0.07, 0.6); });

const dist = (p, x, y, z) => {
  if (p.c) { const u = (x - p.c[0]) / p.r[0], v = (y - p.c[1]) / p.r[1], w = (z - p.c[2]) / p.r[2], k0 = Math.sqrt(u * u + v * v + w * w), k1 = Math.hypot(u / p.r[0], v / p.r[1], w / p.r[2]); return k0 < 1e-4 ? -Math.min(...p.r) : k0 * (k0 - 1) / k1; }
  const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], dz = p.b[2] - p.a[2], t = clamp(((x - p.a[0]) * dx + (y - p.a[1]) * dy + (z - p.a[2]) * dz) / (dx * dx + dy * dy + dz * dz)), u = x - p.a[0] - dx * t, v = y - p.a[1] - dy * t, w = z - p.a[2] - dz * t; return Math.sqrt(u * u + v * v + w * w) - p.ra - (p.rb - p.ra) * t;
};
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }, noise = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z); let r = 0; for (let i = 0; i < 8; i++) r += hash(X + (i & 1), Y + (i >> 1 & 1), Z + (i >> 2)) * (i & 1 ? a : 1 - a) * (i >> 1 & 1 ? b : 1 - b) * (i >> 2 ? c : 1 - c); return r; };

/** Одна сетка по сумме мышц: «поверхностные сети» по ячейкам. */
function skin() {
  const H = 0.27, lo = [-6.2, -0.5, -26], n = [47, 84, 154], N = n[0] * n[1] * n[2], F = new Float32Array(N).fill(9), id = (i, j, k) => i + n[0] * (j + n[1] * k);
  for (const p of P) { // каждая мышца трогает только ячейки рядом с собой
    const q = p.c ? [p.c, p.c] : [p.a, p.b], r = (p.c ? Math.max(...p.r) : Math.max(p.ra, p.rb)) + 1.6, a = [], b = []; for (let d = 0; d < 3; d++) { a[d] = Math.max(0, Math.floor((Math.min(q[0][d], q[1][d]) - r - lo[d]) / H)); b[d] = Math.min(n[d] - 1, Math.ceil((Math.max(q[0][d], q[1][d]) + r - lo[d]) / H)); }
    for (let k = a[2]; k <= b[2]; k++) for (let j = a[1]; j <= b[1]; j++) for (let i = a[0]; i <= b[0]; i++) { const o = id(i, j, k), v = dist(p, lo[0] + i * H, lo[1] + j * H, lo[2] + k * H), f = F[o], h = clamp(0.5 + 0.5 * (f - v) / p.k); F[o] = f > 8 ? v : f + (v - f) * h - p.k * h * (1 - h); }
  }
  const pos = [], ix = [], cell = new Int32Array(N).fill(-1), E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c = new Float32Array(8);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let m = 0; for (let q = 0; q < 8; q++) { c[q] = F[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (c[q] < 0) m++; } if (!m || m === 8) continue; let x = 0, y = 0, z = 0, s = 0;
    for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); s++; }
    cell[id(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / s) * H, lo[1] + (j + y / s) * H, lo[2] + (k + z / s) * H);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const s = F[id(i, j, k)] < 0; for (let d = 0; d < 3; d++) { if (F[id(i + (d === 0), j + (d === 1), k + (d === 2))] < 0 === s) continue; const u = d === 0 ? [0, 1, 0] : [1, 0, 0], v = d === 2 ? [0, 1, 0] : [0, 0, 1], q = [cell[id(i - u[0] - v[0], j - u[1] - v[1], k - u[2] - v[2])], cell[id(i - v[0], j - v[1], k - v[2])], cell[id(i, j, k)], cell[id(i - u[0], j - u[1], k - u[2])]]; if (Math.min(...q) < 0) continue; if ((d === 1) === s) ix.push(q[0], q[1], q[2], q[0], q[2], q[3]); else ix.push(q[0], q[2], q[1], q[0], q[3], q[2]); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  const M = pos.length / 3, si = new Uint16Array(M * 4), sw = new Float32Array(M * 4), col = new Float32Array(M * 3), fur = new Float32Array(M), W = new Float32Array(NAMES.length), O = new THREE.Color('#d27a26').toArray(), D = new THREE.Color('#6e2d0a').toArray(), C = new THREE.Color('#f3e2c8').toArray(), K = new THREE.Color('#d98a7c').toArray();
  for (let i = 0; i < M; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], ax = Math.abs(x); W.fill(0); let near = null, nd = 9; for (const p of P) { if (Math.abs((p.c ? p.c[2] : p.a[2]) - z) > 9) continue; const d = dist(p, x, y, z); if (d < nd) { nd = d; near = p.bone; } const w = Math.exp(-Math.max(0, d) * 2), b = NAMES.indexOf(p.bone); W[b] = Math.max(W[b], w); }
    // у суставов кость делит вес с родителем: сгиб получается мягким
    for (const [bn, r] of [['shL', 2.6], ['shR', 2.6], ['thL', 2.9], ['thR', 2.9], ['elL', 1.6], ['elR', 1.6], ['wrL', 1.1], ['wrR', 1.1], ['knL', 1.7], ['knR', 1.7], ['hoL', 1], ['hoR', 1], ['ftL', 0.9], ['ftR', 0.9], ['t0', 1.6], ['t1', 1.4], ['t2', 1.4], ['t3', 1.4], ['t4', 1.4], ['chest', 2.6], ['mid', 2.6]]) { const q = B[bn], d = Math.hypot(x - q[1], y - q[2], z - q[3]), b = NAMES.indexOf(bn), pa = NAMES.indexOf(q[0]); if (d < r * 1.6 && (W[b] > 0.2 || W[pa] > 0.2)) { const k = 1 - d / (r * 1.6), a = (W[b] + W[pa]) / 2; W[b] = mix(W[b], a, k); W[pa] = mix(W[pa], a, k); } }
    const o = [...W.keys()].sort((a, b) => W[b] - W[a]).slice(0, 4), s = o.reduce((a, b) => a + W[b] ** 2, 0) || 1; o.forEach((b, q) => { si[i * 4 + q] = b; sw[i * 4 + q] = W[b] ** 2 / s; });
    // окрас: рыжий в тёмную полоску, грудь, морда и «носочки» белые
    const nz = noise(x * 0.5, y * 0.5, z * 0.5), leg = /^(el|wr|kn|ho|ft|sh|th)/.test(near), head = near === 'head', tail = /^t\d/.test(near); let st;
    if (tail) st = Math.sin(z * 2.3 + nz * 2); else if (head) st = y > 17.2 ? Math.sin(ax * 4.4 + 1.2) - (z > 13 ? 0.6 : 0) : Math.sin(y * 3 + ax * 1.4) * (z < 12.2 ? 1 : 0) - 0.3; else if (leg && y < 7) st = Math.sin(y * 2.4 + nz * 2.5) - 0.1; else st = Math.sin(z * 1.55 + Math.sin(y * 0.55) * 1.7 + nz * 3.4) - (y < 9 ? (9 - y) * 0.3 : 0); let k = sst(0.05, 0.75, st) * 0.85; if (!leg && !head && !tail && y > 13.6 && ax < 0.8) k = Math.max(k, 0.8);
    let w = 0; if (head) w = Math.max(sst(12.9, 13.5, z - Math.max(0, ax - 0.9) * 0.5) * sst(16.6, 16.1, y + ax * 0.15), sst(15.4, 14.7, y), sst(0.42, 0.22, ax) * sst(12.8, 13.4, z) * sst(18.3, 17.4, y) * 0.8); else if (near === 'jaw') w = 1; else if (near === 'neck' || near === 'chest') w = sst(11.8, 9.4, y - Math.max(0, z - 5) * 0.55 + ax * 0.55); else if (!leg && !tail) w = sst(9.4, 8, y + ax * 0.3); else if (leg) w = sst(3.1, 2.1, y + nz * 0.9); else if (tail) w = sst(-23.4, -24.6, z);
    const ear = /^ear/.test(near), inner = ear && g.attributes.normal.getZ(i) > 0.45, bl = 0.86 + 0.28 * nz; for (let q = 0; q < 3; q++) { let v = mix(O[q], D[q], k); v = mix(v, C[q], w); if (ear) v = inner ? K[q] : mix(O[q], D[q], 0.35); col[i * 3 + q] = v * bl; }
    fur[i] = inner ? 0.02 : ear ? 0.14 : head ? mix(0.4, 0.1, sst(12.4, 14, z)) : near === 'jaw' ? 0.14 : leg && y < 2.6 ? 0.14 : leg ? 0.34 : tail ? 0.75 : near === 'neck' || (near === 'chest' && y < 11) ? 0.8 : 0.52;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('aFur', new THREE.BufferAttribute(fur, 1)); return g;
}
const LAYERS = matchMedia('(any-pointer: fine)').matches ? 14 : 7;
function furMat(h) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }); m.onBeforeCompile = (s) => {
    s.uniforms.uH = { value: h };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFur; uniform float uH; varying vec3 vB; varying float vF;').replace('#include <begin_vertex>', 'vB = position; vF = aFur; vec3 comb = normalize(vec3(0.0, -0.45, -1.0)); comb -= normal * dot(comb, normal); vec3 transformed = position + (normal * uH * 0.95 + comb * uH * uH * 0.9) * aFur;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uH; varying vec3 vB; varying float vF; ${GLSL_NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 q = vB * vec3(1.0, 1.0, 0.8); float cl = vnoise(q * 2.6), n = vnoise(q * 15.0) * 0.7 + vnoise(q * 31.0) * 0.3; if (uH > 0.0 && n < mix(0.2, 0.8, pow(uH, 0.8)) + (cl - 0.5) * 0.22) discard; diffuseColor.rgb *= mix(mix(0.92, 0.42, smoothstep(0.08, 0.45, vF)), 1.18, sqrt(uH)) * (0.82 + 0.36 * cl) * (0.8 + 0.4 * n);`)
      .replace('#include <opaque_fragment>', 'float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5); outgoingLight += diffuseColor.rgb * reflectedLight.indirectDiffuse * rim * uH * 2.0;\n#include <opaque_fragment>');
  }; m.customProgramCacheKey = () => 'cat'; return m;
}

export class CatView {
  constructor(scene) {
    const g = skin(); this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root); this.b = {}; const list = NAMES.map((n) => { const o = this.b[n] = new THREE.Bone(), [p, x, y, z] = B[n]; if (p) { const q = B[p]; o.position.set(x - q[1], y - q[2], z - q[3]); this.b[p].add(o); } else { o.position.set(x, y, z); this.root.add(o); } o.rest = o.position.clone(); return o; });
    this.root.updateMatrixWorld(true); const sk = new THREE.Skeleton(list); for (let i = 0; i <= LAYERS; i++) { const m = new THREE.SkinnedMesh(g, furMat(i / LAYERS)); m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = !i; m.receiveShadow = true; this.root.add(m); }
    // глаза, нос, усы
    this.pupil = { value: 0.3 }; const eye = new THREE.MeshPhysicalMaterial({ roughness: 0.05, clearcoat: 1 }); eye.onBeforeCompile = (s) => { s.uniforms.uP = this.pupil; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = normalize(position);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vE; uniform float uP; ${GLSL_NOISE}`).replace('#include <color_fragment>', 'float r = length(vE.xy), a = atan(vE.y, vE.x); vec3 ir = mix(vec3(0.42, 0.62, 0.08), vec3(0.85, 0.6, 0.06), smoothstep(0.25, 0.8, r)) * (0.65 + 0.7 * vnoise(vec3(a * 7.0, r * 3.0, 1.0))); float p = length(vec2(vE.x / uP, vE.y / 0.74)); diffuseColor.rgb = vE.z > 0.0 ? mix(vec3(0.004), ir, smoothstep(0.92, 1.05, p)) * smoothstep(1.0, 0.86, r) : vec3(0.02);'); };
    const add = (bone, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat), q = B[bone]; m.position.set(x - q[1], y - q[2], z - q[3]); m.receiveShadow = true; this.b[bone].add(m); return m; }, dark = new THREE.MeshStandardMaterial({ color: '#1b0f0a', roughness: 0.5 }), pink = new THREE.MeshStandardMaterial({ color: '#c96a60', roughness: 0.35 }), white = new THREE.MeshStandardMaterial({ color: '#f6efe2', roughness: 0.4 });
    this.lids = []; for (const m of [1, -1]) { const o = add('head', new THREE.SphereGeometry(0.76, 32, 24), eye, m * 1.18, 16.7, 12.78); o.rotation.y = m * 0.3; const ring = add('head', new THREE.TorusGeometry(0.7, 0.065, 10, 36), dark, m * 1.29, 16.7, 13.1); ring.rotation.y = m * 0.36; const ld = add('head', new THREE.SphereGeometry(0.81, 28, 14, 0, 6.3, 0, 1.57), new THREE.MeshStandardMaterial({ color: '#a85c1c', roughness: 0.9 }), m * 1.18, 16.7, 12.78); ld.m = m; this.lids.push(ld); }
    const no = add('head', new THREE.SphereGeometry(0.42, 20, 14), pink, 0, 15.92, 14.42); no.scale.set(1.05, 0.7, 0.62); const li = add('head', new THREE.CapsuleGeometry(0.05, 0.5, 4, 8), dark, 0, 15.36, 14.4); li.rotation.x = 0.25; li.scale.set(1, 0.7, 1); add('jaw', new THREE.SphereGeometry(0.72, 20, 12), new THREE.MeshStandardMaterial({ color: '#7a1f1c', roughness: 0.4 }), 0, 14.92, 13.05).scale.set(0.6, 0.3, 0.9); this.maw = this.b.jaw.children[this.b.jaw.children.length - 1];
    for (const m of [1, -1]) { const f = add('head', new THREE.ConeGeometry(0.13, 0.62, 10), white, m * 0.48, 14.85, 13.95); f.rotation.x = Math.PI; (this.fangs ||= []).push(f); for (let i = 0; i < 5; i++) { const c = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(m * 2, 0.35 - i * 0.2, 0.3), V(m * 4.6, 0.3 - i * 0.55, -0.9 - i * 0.12)); add('head', new THREE.TubeGeometry(c, 14, 0.028, 5), white, m * 1.05, 15.5 - i * 0.13, 14.2); } }
    // когти видны только в прыжке
    this.claws = []; for (const s of ['L', 'R']) for (let i = 0; i < 4; i++) { const c = add('wr' + s, new THREE.ConeGeometry(0.12, 0.75, 8), white, B['wr' + s][1] + (i - 1.5) * 0.56, 0.42, 8.3 - Math.abs(i - 1.5) * 0.22); c.rotation.x = 1.95; this.claws.push(c); }
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 p; uniform float k; void main(){ float r = length(p); gl_FragColor = vec4(0.02, 0.01, 0.005, k * smoothstep(1.0, 0.0, r)); }' });
    this.sh = [0, 1, 2, 3, 4].map((i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sm.clone()); m.rotation.x = -Math.PI / 2; m.position.y = 0.02 + i * 0.002; m.scale.set(i ? 2 : 7, i ? 2.3 : 15, 1); m.renderOrder = 1; m.visible = false; scene.add(m); return m; });
    this.ph = 0; this.blend = {}; this.feet = [V(2.2, 0, 6), V(-2.2, 0, 6), V(2.5, 0, -8), V(-2.5, 0, -8)]; this.t = 0; this.L = {}; for (const s of ['L', 'R']) for (const [a, b, c] of [['sh', 'el', 'wr'], ['th', 'kn', 'ho']]) this.L[a + s] = [this.b[b + s].rest.length(), this.b[c + s].rest.length()];
  }
  hide() { this.root.visible = false; for (const s of this.sh) s.visible = false; this.fresh = true; }
  /** Поворачивает кость так, чтобы её ребёнок оказался в стороне d (мировые координаты кота). */
  aim(bone, child, d) { const q = Q1.setFromUnitVectors(T1.copy(child.rest).normalize(), T2.copy(d).normalize()); bone.parent.getWorldQuaternion(Q2); bone.quaternion.copy(Q2.invert().multiply(Q3.copy(this.root.quaternion)).multiply(q)); bone.updateMatrixWorld(true); }
  /** c: { x, z, yaw, y, s, t, ax, az }, look: точка, куда смотрит */
  update(dt, c) {
    const { b, root } = this, fresh = this.fresh; this.fresh = false; this.t += dt; const T = this.t, s = c.s, t = c.t; root.visible = true;
    const moved = fresh ? 0 : Math.hypot(c.x - (this.px ?? c.x), c.z - (this.pz ?? c.z)), turned = fresh ? 0 : Math.abs(Math.atan2(Math.sin(c.yaw - (this.pyaw ?? c.yaw)), Math.cos(c.yaw - (this.pyaw ?? c.yaw)))); this.px = c.x; this.pz = c.z; this.pyaw = c.yaw; if (s === CAT.prowl || s === CAT.crouch) this.ph += (moved + turned * 5) / 13; const go = clamp((moved / Math.max(dt, 1e-3) + turned / Math.max(dt, 1e-3) * 5) / 6);
    const air = s === CAT.leap || s === CAT.in || (s === CAT.out && t > 0.9), aim = s === CAT.crouch, wig = aim ? sst(0.45, 0.7, t) * sst(1.25, 1.1, t) : 0, k = fresh ? 1 : 1 - Math.exp(-dt * (air ? 16 : 9)), W = this.blend, to = (n, v, q = k) => { W[n] = (W[n] ?? v) + (v - (W[n] ?? v)) * q; return W[n]; };
    const h = to('h', aim ? -3.7 : s === CAT.hold ? -2.1 * sst(1.4, 0.7, t) - 0.7 : s === CAT.out && t < 0.9 ? -4.5 * sst(0.2, 0.8, t) : air ? 0 : -1.2 + Math.sin(this.ph * 12.566) * 0.22 * go), pitch = to('p', aim ? 0.2 : s === CAT.hold ? 0.26 * sst(1.4, 0.8, t) : s === CAT.leap ? -0.12 + 0.4 * clamp(t / 0.42) : s === CAT.in ? 0.42 : air ? -0.75 : 0.03), arch = to('a', air ? -0.14 : aim ? 0.1 : 0.04);
    root.position.set(c.x, c.y, c.z); root.rotation.set(0, c.yaw, 0); b.hips.position.set(Math.sin(T * 17) * 0.42 * wig, B.hips[2] + h + pitch * 5, B.hips[3]); b.hips.rotation.set(pitch, Math.sin(T * 17) * 0.05 * wig, Math.sin(this.ph * 6.283) * 0.04 * go); b.mid.rotation.set(-arch, -Math.sin(this.ph * 6.283) * 0.07 * go, 0); b.chest.rotation.set(-arch - Math.sin(T * 2.1) * 0.012, 0, 0);
    // голова: на цель, а на прогулке по сторонам
    const eyes = aim || s === CAT.leap || s === CAT.hold; let ly = Math.sin(T * 0.9) * 0.5 * sst(-0.2, 0.6, Math.sin(T * 0.37)), lp = 0.22 + Math.sin(T * 0.6) * 0.08; if (eyes && (c.ax || c.az)) { const dx = c.ax - c.x, dz = c.az - c.z; ly = clamp(Math.atan2(Math.sin(Math.atan2(dx, dz) - c.yaw), Math.cos(Math.atan2(dx, dz) - c.yaw)), -1, 1); lp = Math.atan2(12 + h, Math.max(4, Math.hypot(dx, dz) - 9)); }
    const Y = to('ly', ly), X = to('lp', clamp(lp, -0.2, 1.05)); b.neck.rotation.set(X * 0.35 - pitch * 0.5 + (aim ? 0.35 : 0.1), Y * 0.45, 0); b.head.rotation.set(X * 0.65 - pitch * 0.5 - (aim ? 0.35 : 0.1), Y * 0.55, Math.sin(T * 0.7) * 0.05 * (eyes ? 0 : 1));
    const jw = b.jaw.rotation.x = to('j', s === CAT.leap ? 0.6 : s === CAT.hold && t < 0.5 ? 0.35 : -0.16); this.maw.visible = jw > 0.05; for (const f of this.fangs) f.visible = jw > 0.05; const back = to('e', aim ? 0.35 : s === CAT.leap ? 1 : 0); for (const [n, m] of [['earL', 1], ['earR', -1]]) b[n].rotation.set(-0.5 * back + Math.max(0, Math.sin(T * 1.3 + m) - 0.93) * 3, m * 0.5 * back, -m * 0.45 * back);
    this.pupil.value = to('pu', aim ? 0.68 : s === CAT.leap ? 0.72 : 0.26, 1 - Math.exp(-dt * 5)); this.bl = (this.bl ?? 2) - dt; if (this.bl < -0.22) this.bl = 2 + Math.random() * 3; const cl = this.bl < 0 && !eyes ? Math.sin(-this.bl / 0.22 * Math.PI) : 0; for (const l of this.lids) l.rotation.set(mix(aim ? -0.12 : -0.5, 1.1, cl), l.m * 0.3, l.m * (aim ? -0.22 : -0.1)); for (const q of this.claws) q.scale.setScalar(to('cl', air || s === CAT.hold ? 1 : 0.01, k / 8 + 0.02));
    for (let i = 0; i < 6; i++) b['t' + i].rotation.set((air ? 0.05 : i < 2 ? -0.02 : -0.13) + Math.sin(T * 1.7 - i * 0.7) * 0.06 - pitch * (i ? 0 : 0.7), Math.sin(T * (aim ? 6 : 1.9) - i * 0.75) * (aim ? 0.24 : 0.13) * (0.4 + i * 0.2), 0);
    root.updateMatrixWorld(true);
    // лапы
    const legs = [['L', 1, 0], ['R', -1, 0], ['L', 1, 1], ['R', -1, 1]], PH = [0.25, 0.75, 0, 0.5];
    legs.forEach(([sd, m, hind], i) => {
      const f = this.feet[i], base = T3.set(m * (hind ? 2.4 : 2.05), 0, hind ? -8 : 5.4); let lift = 0, tip = 0;
      if (air) { const u = s === CAT.leap ? clamp(t / 0.42) : 0.6; if (hind) base.set(m * 2.1, 2.6 - (s === CAT.leap ? 1.4 * u : 0), -13.5); else base.set(m * 1.6, 7.5 - 6 * u, 11 + 2.5 * u); if (s === CAT.leap && !hind) base.y -= c.y * u * 0.6; tip = hind ? -0.9 : 0.3; }
      else if (s === CAT.hold) { const u = sst(1.3, 0.75, t); if (!hind) base.set(m * mix(2.05, 1.35, u), 0, mix(5.4, 9.6, u)); }
      else if (aim) { base.z += hind ? 1.6 - (i & 1) * 0.8 * wig : 1.4; base.y = hind ? Math.max(0, Math.sin(T * 17 + i * 3.14)) * 0.25 * wig : 0; }
      else { const p = (this.ph + PH[i]) % 1, st = 4.1 * go; if (p < 0.64) base.z += st * (1 - 2 * p / 0.64); else { const u = (p - 0.64) / 0.36, e = u * u * (3 - 2 * u); base.z += st * (2 * e - 1); lift = Math.sin(u * Math.PI) * 2 * go; tip = -Math.sin(u * Math.PI) * 0.7 * go; } }
      if (fresh || (s === CAT.prowl && !hind && !air)) f.lerp(base, fresh ? 1 : clamp(k * 3)); else f.lerp(base, clamp(k * (s === CAT.prowl ? 3 : 1.6)));
      const y = f.y + lift, A = b[(hind ? 'th' : 'sh') + sd], J = b[(hind ? 'kn' : 'el') + sd], E = b[(hind ? 'ho' : 'wr') + sd], [l1, l2] = this.L[(hind ? 'th' : 'sh') + sd]; const tq = to('tp' + i, tip);
      // последнее звено стоит на полу под своим углом, остальные два дотягиваются до него
      const off = hind ? T4.set(0, 2.2 * Math.cos(tq) + 0.9, -1.2 - 2.4 * Math.sin(-tq)) : T4.set(0, 1.9 * Math.cos(tq * 0.6), -0.5 - 1.6 * Math.sin(-tq)); if (hind && aim) off.set(0, 1.7, -2.3); const g = T5.set(f.x, y, f.z).add(off); root.localToWorld(g); const a = A.getWorldPosition(T6), d = T7.subVectors(g, a); let D = d.length(); const mx = (l1 + l2) * 0.985; if (D > mx) { d.multiplyScalar(mx / D); D = mx; } D = Math.max(D, Math.abs(l1 - l2) + 0.3);
      const ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), n = d.normalize(), pole = T8.set(m * 0.12, 0, hind ? 1 : -1).applyQuaternion(root.quaternion); pole.addScaledVector(n, -pole.dot(n)).normalize(); const jv = T9.copy(n).multiplyScalar(ca).addScaledVector(pole, Math.sqrt(1 - ca * ca)).clone(), ev = n.clone().multiplyScalar(D).addScaledVector(jv, -l1); const inv = Q4.copy(root.quaternion).invert(); this.aim(A, J, jv.applyQuaternion(inv)); this.aim(J, E, ev.applyQuaternion(inv));
      E.parent.getWorldQuaternion(Q2); const tilt = Q1.setFromAxisAngle(XA, hind ? (aim ? 0.75 : 0) - tq : -tq); E.quaternion.copy(Q2.invert().multiply(Q3.copy(root.quaternion)).multiply(tilt)); if (hind) b['ft' + sd].quaternion.setFromAxisAngle(XA, -((aim ? 0.75 : 0) - tq) * (air ? 0.3 : 1)); E.updateMatrixWorld(true);
      const S = this.sh[i + 1], w = root.localToWorld(T5.set(f.x, 0, f.z + (hind ? 0.8 : 0.9))); S.visible = c.y + y < 4; S.position.x = w.x; S.position.z = w.z; S.rotation.z = c.yaw; S.material.uniforms.k.value = 0.6 / (1 + (c.y + y) * 1.4);
    });
    const S = this.sh[0]; S.visible = c.y < 14; S.position.x = c.x; S.position.z = c.z; S.rotation.z = c.yaw; S.material.uniforms.k.value = 0.45 / (1 + (c.y + 4 + h) * 0.12);
  }
}
const [T1, T2, T3, T4, T5, T6, T7, T8, T9] = Array.from({ length: 9 }, () => new THREE.Vector3()), [Q1, Q2, Q3, Q4] = Array.from({ length: 4 }, () => new THREE.Quaternion()), XA = new THREE.Vector3(1, 0, 0);
