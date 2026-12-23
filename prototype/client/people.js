// Персонажи: сборка по частям скелета, позы, походка, мимика и то, что на них болтается.
import * as THREE from 'three';
import { Baker, V, sph, box, caps, cone, tor, tube, blob } from './geo.js';
import { Toy, toyMat, toyMat2, sweep, shade } from './form.js';
import { sculpt, TINT, BOW_COLORS } from './cast.js';
import { CREW } from '../shared/body.js';

const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
const veilMat = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false });
export { TINT, BOW_COLORS };
export const crewKey = (k) => CREW[k % CREW.length].key;

const X = V(1, 0, 0), Y = V(0, 1, 0), DOWN = V(0, -1, 0), q4 = () => new THREE.Quaternion(), tmpE = new THREE.Euler();
const v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V();

// ---------- ленты, уши, сумочки: цепочка точек с весом ----------
class Chain {
  constructor(d, person) {
    this.d = d; this.p = person; const n = this.n = d.n, B = person.B;
    this.seg = d.len / (n - 1); this.at = V(...d.at); this.at.y += [-B.tc, -B.hc, B.ua / 2, B.ua / 2, B.fa / 2, B.fa / 2][d.part];
    this.x = Array.from({ length: n }, () => V()); this.o = Array.from({ length: n }, () => V()); this.left = 0; this.fresh = true;
    this.thick = d.kind === 'tube' ? Math.max(...d.w) : d.kind === 'cord' ? 0.03 : 0.012;
    this.rows = (n - 1) * 3 + 1; this.cols = d.kind === 'ribbon' ? 2 : d.kind === 'tube' ? 13 : 7;
    const N = this.rows * this.cols, idx = [], g = this.geo = new THREE.BufferGeometry(), C = new THREE.Color(d.color), col = new Float32Array(N * 3), rm = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { C.toArray(col, i * 3); rm[i * 3] = d.gold ? 0.3 : 0.6; rm[i * 3 + 1] = d.gold ? 0.75 : 0; }
    for (let j = 0; j < this.rows - 1; j++) for (let i = 0; i < this.cols - 1; i++) { const a = j * this.cols + i, b = a + 1, c = a + this.cols; if (this.cols === 2) idx.push(a, c, b, b, c, c + 1); else idx.push(a, b, c, b, c + 1, c); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('rm', new THREE.BufferAttribute(rm, 3)); g.setIndex(idx);
    this.m = new THREE.Mesh(g, d.kind === 'ribbon' ? toyMat2 : toyMat); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; person.g.add(this.m);
    if (d.end) { const t = new Toy(); d.end(t); this.end = t.mesh(); person.g.add(this.end); }
  }
  show(on) { this.m.visible = on; if (this.end) this.end.visible = on; }
  step(dt) {
    const { p, d, n, seg, x, o } = this, q = p.quat[d.part], a = v1.copy(this.at).applyQuaternion(q).add(p.pos[d.part]);
    if (this.fresh || a.distanceToSquared(x[0]) > 0.5) { x.forEach((v, i) => { v.set(a.x, Math.max(0.03, a.y - i * seg), a.z); o[i].copy(v); }); this.fresh = false; }
    if (dt > 0.07) { const lag = 1 - 0.07 / dt; v4.subVectors(a, x[0]).multiplyScalar(lag); x.forEach((v, i) => { v.add(v4); o[i].add(v4); }); } // кадр длиннее, чем считаем: лишний путь едем целиком, иначе цепочку подбрасывает
    const from = v2.copy(x[0]); this.left = Math.min(this.left + dt, 0.07); const h = 1 / 60, steps = Math.floor(this.left / h + 1e-6); this.left -= steps * h;
    const dir = v3.set(d.out || 0, -1, d.kind === 'ribbon' ? -0.12 : 0).normalize().applyQuaternion(q).multiplyScalar(seg);
    for (let s = 1; s <= steps; s++) {
      const k = s / steps;
      for (let i = 1; i < n; i++) { const v = x[i], w = o[i], low = v.y < this.thick + 0.02 ? 0.72 : 0.975, dx = (v.x - w.x) * low, dy = (v.y - w.y) * 0.975, dz = (v.z - w.z) * low; w.copy(v); v.x += dx; v.y += dy - 9.8 * h * h; v.z += dz; }
      x[0].lerpVectors(from, a, k); o[0].copy(x[0]);
      if (d.kind !== 'cord') x[1].lerp(v4.copy(x[0]).add(dir), d.kind === 'tube' ? 0.35 : 0.12);
      for (let it = 0; it < 7; it++) {
        for (let i = 1; i < n; i++) { v4.subVectors(x[i], x[i - 1]); const l = v4.length() || 1e-6, e = (l - seg) / l; if (i === 1) x[i].addScaledVector(v4, -e); else { x[i].addScaledVector(v4, -e * 0.5); x[i - 1].addScaledVector(v4, e * 0.5); } }
        if (it % 3 === 0) for (let i = 1; i < n; i++) this.clear(x[i], i);
      }
    }
    if (steps || this.first !== true) { this.first = true; this.draw(); }
  }
  /** Не проваливаться в тело и пол. */
  clear(v, i) {
    const P = this.p, B = P.B, t = this.thick;
    const cap = (j, hh, r) => {
      const ax = v4.copy(Y).applyQuaternion(P.quat[j]), c = P.pos[j]; v5.subVectors(v, c); const u = Math.max(-hh, Math.min(hh, v5.dot(ax))); v5.addScaledVector(ax, -u); const l = v5.length(), need = r + t; if (l < need && l > 1e-5) v.addScaledVector(v5, need / l - 1);
    };
    const tube = this.d.kind === 'tube';
    if (i > (tube ? 0 : 1)) { cap(0, B.thh + (B.tr > 0.2 ? 0.05 : 0.02), B.tr); if (this.d.part === 1) cap(1, tube ? B.hhh + B.hr : B.hhh, B.hr * 0.82); } // уши и хвост отталкиваются только вбок, иначе ложатся на макушку
    if (this.d.kind === 'ribbon' && this.d.part === 0) { const sn = B.hip - B.th; for (const j of [6, 7]) cap(j, B.th / 2, B.lr); for (const j of [8, 9]) cap(j, sn / 2, B.lr * 0.8); }
    if (v.y < t) v.y = t;
  }
  draw() {
    const { x, n, d, rows, cols } = this, A = this.geo.attributes.position, right = v1.copy(X).applyQuaternion(this.p.quat[0]);
    const P = (k, out) => { const i = Math.min(n - 2, Math.floor(k)), u = k - i, a = x[Math.max(0, i - 1)], b = x[i], c = x[i + 1], e = x[Math.min(n - 1, i + 2)], u2 = u * u, u3 = u2 * u; for (const q of ['x', 'y', 'z']) out[q] = 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - e[q]) * u2 + (3 * b[q] - a[q] - 3 * c[q] + e[q]) * u3); return out; };
    const W = Array.isArray(d.w) ? d.w : [d.r, d.r], wid = (t) => { const z = t * (W.length - 1), i = Math.min(W.length - 2, Math.floor(z)); return W[i] + (W[i + 1] - W[i]) * (z - i); };
    let at = 0; const c = v2, T = v3, S = v4, U = v5, nx = V();
    for (let j = 0; j < rows; j++) {
      const t = j / (rows - 1), k = t * (n - 1); P(k, c); P(Math.min(n - 1, k + 0.05), nx); T.copy(nx); P(Math.max(0, k - 0.05), nx); T.sub(nx).normalize();
      const flat = d.kind === 'ribbon' ? Math.max(0, 1 - Math.max(0, c.y - 0.015) / 0.12) : 0; S.copy(right); if (flat > 0) S.lerp(U.crossVectors(T, Y).multiplyScalar(Math.sign(U.dot(right)) || 1), flat); S.addScaledVector(T, -S.dot(T)); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize();
      let w = wid(t);
      if (d.kind === 'ribbon') { for (const s of [-1, 1]) { A.setXYZ(at++, c.x + S.x * s * w * 0.5, Math.max(0.006, c.y + S.y * s * w * 0.5), c.z + S.z * s * w * 0.5); } continue; }
      if (d.kind === 'tube') { const e = Math.min(t, 1 - t) * d.len; if (e < w) w *= Math.sqrt(Math.max(0, 1 - (1 - e / w) ** 2)); }
      U.crossVectors(T, S); for (let i = 0; i < cols; i++) { const a = (i / (cols - 1)) * 6.2832, p = Math.cos(a) * w, q = Math.sin(a) * w; A.setXYZ(at++, c.x + S.x * p + U.x * q, c.y + S.y * p + U.y * q, c.z + S.z * p + U.z * q); }
    }
    A.needsUpdate = true; this.geo.computeVertexNormals();
    if (cols > 2) { const N = this.geo.attributes.normal; for (let j = 0; j < rows; j++) { const a = j * cols, b = a + cols - 1; nx.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, nx.x, nx.y, nx.z); N.setXYZ(b, nx.x, nx.y, nx.z); } }
    if (this.end) { this.end.position.copy(x[n - 1]); T.subVectors(x[n - 1], x[n - 2]).normalize(); S.copy(right).addScaledVector(T, -right.dot(T)).normalize(); U.copy(T).negate(); this.end.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(S, U, nx.crossVectors(S, U))); }
  }
}

/** Костюм лебедя: надувной круг на поясе, подходит к любой фигуре. */
function swanKit(B) {
  const t = new Toy([0, -B.tc, 0]), y = B.hip + 0.04, r = Math.max(B.tr, 0.16) * 1.12 + 0.05, W = '#fdfdfb';
  t.mat(0.35, 0, 0, () => {
    t.add(tor(r + 0.07, 0.115, 16, 40), W, [0, y, 0.02], [Math.PI / 2, 0, 0], [1, 1.12, 1]);
    t.add(sweep([[0, y + 0.02, -r - 0.12], [0, y + 0.2, -r - 0.24], [0, y + 0.38, -r - 0.16], [0, y + 0.53, -r - 0.14], [0, y + 0.55, -r - 0.24]], [0.075, 0.062, 0.05, 0.05, 0.058], { nu: 14, nv: 30, up: [1, 0, 0] }), W);
    t.add(sph(0.075, 18, 14), W, [0, y + 0.56, -r - 0.22]).add(cone(0.036, 0.13, 14), '#f28c28', [0, y + 0.545, -r - 0.335], [-Math.PI / 2, 0, 0], [1.2, 1, 0.8]).add(sph(0.022), '#26232a', [0, y + 0.565, -r - 0.288]);
    for (const s of [-1, 1]) { t.add(sph(0.013), '#26232a', [s * 0.052, y + 0.59, -r - 0.265]); for (let k = 0; k < 4; k++) t.add(blob(1, (a, b) => 1 - 0.2 * Math.abs(b), 12, 9), k % 2 ? '#eef0f2' : W, [s * (r + 0.13), y + 0.06 + k * 0.012, -0.08 + k * 0.09], [0.5, 0, -s * 0.35], [0.045, 0.13 - k * 0.012, 0.09]); }
    for (let i = 0; i < 5; i++) t.add(blob(1, (a, b) => 1 - 0.25 * Math.abs(b), 10, 8), i % 2 ? '#eef0f2' : W, [(i - 2) * 0.05, y + 0.1, r + 0.17], [0.6, 0, (2 - i) * 0.2], [0.045, 0.12, 0.03]);
  });
  return t;
}
const LEFT_FREE = new Set(['hold', 'th', 'thr']), HANDS = new Set(['c', 'sc', 'y', 'h', 'bl', 'lol', 'sn', 'k', 'd', 'l', 'cl', 'cr', 'S', 'SW']);

export class Person {
  constructor(key, scene, own = false) {
    const c = sculpt(key), B = this.B = c.B; this.key = key; this.def = c; this.gait = c.gait; this.g = new THREE.Group(); scene.add(this.g);
    this.parts = [c.T, c.H, c.U[0], c.U[1], c.F[0], c.F[1], c.L[0], c.L[1], c.S[0], c.S[1]].map((b) => { const m = b.mesh(); this.g.add(m); return m; });
    const face = (b, on) => { const m = b.mesh(false) || new THREE.Object3D(); m.visible = on; this.parts[1].add(m); return m; };
    this.eOpen = face(c.eyes.open, true); this.eShut = face(c.eyes.shut, false); this.brow = face(c.eyes.brow, true); this.mTalk = face(c.eyes.talk, false); this.wag = face(c.wag, true); this.wag.castShadow = true;
    this.neck = c.N.mesh() || new THREE.Object3D(); this.parts[0].add(this.neck);
    this.prop = c.P.mesh() || new THREE.Object3D(); this.parts[4].add(this.prop);
    if (c.veil) this.addVeil(c.veil);
    this.hold = new THREE.Group(); this.hold.position.set(0, -B.fa / 2 - 0.06, -0.02); this.parts[5].add(this.hold);
    this.pos = this.parts.map(() => V()); this.quat = this.parts.map(() => q4());
    this.chains = c.chains.map((d) => new Chain(d, this));
    const bb = (m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox; };
    this.top = bb(this.parts[1]).max.y; this.crown = B.h - B.tc; this.back = bb(this.parts[0]).max.z; this.wide = B.sx + B.ar;
    if (own && B.nod && !this.def.T.sealed) { // если посмотреть вниз, внутри воротника не должно быть пусто
      const g = this.parts[0].geometry.attributes.position, y = bb(this.parts[0]).max.y; let r = 0; for (let i = 0; i < g.count; i++) if (g.getY(i) > y - 0.05) r = Math.max(r, Math.abs(g.getX(i)));
      const lid = new Toy(); lid.add(sph(1, 24, 10), '#e7a98c', [0, y - 0.07, 0], [0, 0, 0], [r * 0.97, 0.05, r * 0.9]); this.plug = lid.mesh(false); this.parts[0].add(this.plug);
    }
    this.pose = null; this.blend = 0; this.old = null; this.ph = Math.random() * 10; this.walk = 0; this.blinkT = Math.random() * 4; this.own = own; this.first = false;
  }
  addVeil(f) {
    const g = new THREE.BufferGeometry(), pos = [], idx = [], nu = 44, nv = 18, y0 = this.B.hc;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = Math.PI + (i / nu - 0.5) * 3.3, v = j / nv, y = 1.66 - v * 1.38, p = f.at(a, Math.min(1.5, y), 0.045 + 0.09 * v + 0.014 * Math.cos(a * 13) * v), k = y > 1.5 ? 1 - (y - 1.5) * 1.5 : 1; pos.push(p[0] * k, y - y0 + 0.02 * Math.cos((i / nu - 0.5) * 6), p[2] * k + (y > 1.5 ? 0.03 : 0)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); this.parts[1].add(new THREE.Mesh(g, veilMat));
  }
  /** Где кончается спина на высоте y (от центра туловища). */
  behind(x, y) { const h = new THREE.Raycaster(V(x, y, 3), V(0, 0, -1)).intersectObject(new THREE.Mesh(this.parts[0].geometry, toyMat))[0]; return h ? h.point.z : this.back; }
  dispose() { this.g.removeFromParent(); this.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }

  /** Вид из глаз: своя голова и руки не должны загораживать экран. */
  setFirst(on, arms = false) { this.first = on; this.parts[1].visible = this.neck.visible = !on; for (let i = 2; i < 6; i++) this.parts[i].visible = !on || arms; this.chains.forEach((c) => c.show(!on)); if (this.swan) this.swan.visible = !on; }

  setSwan(on) {
    if (!!this.swan === on) return;
    if (on) { this.swan = swanKit(this.B).mesh(); this.parts[0].add(this.swan); } else { this.swan.geometry.dispose(); this.swan.removeFromParent(); this.swan = null; }
  }

  /** Торт или помидор на лице: кляксы ложатся на настоящую форму головы. */
  smear() {
    const m = this.parts[1], e = this.eOpen.geometry; e.computeBoundingBox(); const c = e.boundingBox.getCenter(V()), ray = new THREE.Raycaster(), probe = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const w = Math.max(0.08, Math.min(0.17, this.B.hr * 0.75)), hit = (x, y) => { ray.set(V(c.x + x, c.y + y, -3), V(0, 0, 1)); const h = ray.intersectObject(probe)[0]; return h && h.point.z < c.z + 0.12 ? h.point : null; };
    const a = new Toy(), b = new Toy(), put = (t, n, r, cols, k, dx, dy) => { for (let i = 0; i < n; i++) { const an = i * 2.4, q = k * w * Math.sqrt(i / n), p = hit(Math.sin(an) * q + dx, Math.cos(an) * q + dy); if (p) t.add(sph(r * (1 - i / n * 0.35), 10, 8), cols[i % cols.length], [p.x, p.y, p.z - 0.004], [0, 0, 0], [1, 1, 0.6]); } };
    a.mat(0.5, 0, 0, () => put(a, 18, w * 0.42, ['#fffaf0', '#f6dfc0', '#fffaf0', '#e2566b'], 1.15, 0, -0.02)); b.mat(0.35, 0, 0, () => put(b, 10, w * 0.27, ['#cf2a1e', '#e8563f', '#cf2a1e'], 0.8, w * 0.3, w * 0.2));
    [this.cake, this.tom] = [a, b].map((t) => { const q = t.mesh(false) || new THREE.Object3D(); q.visible = false; m.add(q); return q; });
  }

  /** Поза по имени анимации. t – время, dt – шаг. */
  target(a, t, sp) {
    const p = { y: 0, tx: 0, ty: 0, tz: 0, hx: 0, hy: 0, hz: 0, lsx: 0.05, lsz: 0.08, rsx: 0.05, rsz: 0.08, le: 0.22, re: 0.22, lh: 0, rh: 0, lk: 0, rk: 0, lz: 0.02, rz: 0.02, lsy: 0, rsy: 0 };
    const s = Math.sin, w = this.walk, i = this.ph;
    const sit = a[0] === 's' && a !== 'sing' && a !== 'sn' || a[0] === 'S';
    const breathe = s(t * 1.7 + i) * 0.014;
    p.tx = breathe; p.hy = s(t * 0.45 + i) * 0.22; p.hx = s(t * 0.6 + i * 2) * 0.05;
    if (sit) {
      const B = this.B, sn = B.hip - B.th, hip = 0.48 + B.seat, up = B.th < 0.25 ? 1.2 : 1.5; // короткие ноги не достают до пола и болтаются
      p.sit = hip; p.lh = p.rh = up; const k = sn < hip ? 0.15 : Math.acos(Math.min(1, hip / sn)); p.lk = p.rk = k - up; if (sn < 0.3) { p.lk += s(t * 3 + i) * 0.3; p.rk -= s(t * 3 + i) * 0.3; }
      p.lz = p.rz = 0.09; p.lsx = p.rsx = 0.55; p.le = p.re = 0.95; p.lsz = p.rsz = 0.12;
    }
    const act = sit && a.includes('+') ? a.split('+')[1] : a;
    switch (act) {
      case 'w': case 'r': {
        const k = (act === 'r' ? 1.45 : 1) * (this.gait.stride || 1), wd = this.gait.waddle || 1;
        p.lh = s(w) * 0.5 * k; p.rh = -s(w) * 0.5 * k;
        p.lk = -Math.max(0, s(w - 1.1)) * 0.95 * k; p.rk = -Math.max(0, -s(w - 1.1)) * 0.95 * k;
        p.lsx = -s(w) * 0.5 * k; p.rsx = s(w) * 0.5 * k; p.le = p.re = act === 'r' ? 1.3 : 0.4;
        p.y = Math.max(0, Math.abs(Math.cos(w)) - 0.6) * 0.05 * k; p.tx = act === 'r' ? -0.2 : -0.05; p.ty = s(w) * 0.1; p.tz = s(w) * 0.03 * wd; p.hx = act === 'r' ? 0.12 : 0.02; p.hy *= 0.3;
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

  /** Поза с характером: у каждого своя стойка и своя манера нести руки. */
  stance(o, t) {
    const T = this.target(o.a, t, o.v || 0), P = this.def.pose, walking = o.a === 'w' || o.a === 'r', own = P[o.a] || (walking ? P.w : null), s = Math.sin;
    if (own) { for (const k in own) if (k in T) T[k] = own[k]; if (o.a === 'i') { T.tx += s(t * 1.7 + this.ph) * 0.014; if (own.shake) { T.hz += s(t * 31) * own.shake; T.tz += s(t * 27) * own.shake * 0.5; } if (own.sway) { T.tz += s(t * 1.5) * own.sway; T.tx += s(t * 1.1) * own.sway * 0.6; } if (own.bop) { T.hx += s(t * 7) * 0.05; T.lh += s(t * 7) * 0.04; T.lk -= s(t * 7) * 0.08; } } }
    if (o.over) {
      const A = this.target(o.over, t, 0), free = LEFT_FREE.has(o.over), both = ['rsx', 'rsz', 're', 'rsy', ...(free ? [] : ['lsx', 'lsz', 'le', 'lsy'])];
      for (const k of both) T[k] = A[k]; if (!walking || A.tx < -0.2) { T.tx = A.tx; T.hx = A.hx; T.tz *= 0.3; }
    }
    if (this.B.nod) { T.hx *= 0.55; T.hz *= 0.55; }
    return T;
  }

  update(o, dt, t) {
    const rag = o.rag;
    if (rag) {
      this.fromRag(rag); this.wasRag = true; this.blend = 0;
    } else {
      if (this.wasRag) { this.wasRag = false; this.blend = 1; this.old = { p: this.pos.map((v) => v.clone()), q: this.quat.map((v) => v.clone()) }; this.pose = null; }
      this.walk += (o.v || 0) * dt * 4.6 * Math.sqrt(0.87 / this.B.hip);
      const T = this.stance(o, t); T.sit = T.sit || 0;
      if (!this.pose) this.pose = T;
      const k = 1 - Math.exp(-dt * 13);
      for (const q in T) this.pose[q] = q in this.pose ? this.pose[q] + (T[q] - this.pose[q]) * k : T[q];
      this.fk(o, this.pose);
      if (this.blend > 0) {
        this.blend = Math.max(0, this.blend - dt * 2.2);
        const e = this.blend * this.blend * (3 - 2 * this.blend);
        for (let i = 0; i < 10; i++) { this.pos[i].lerp(this.old.p[i], e); this.quat[i].slerp(this.old.q[i], e); }
      }
    }
    for (let i = 0; i < 10; i++) { this.parts[i].position.copy(this.pos[i]); this.parts[i].quaternion.copy(this.quat[i]); }
    // мягкое тело пружинит на каждом шаге
    const soft = this.B.nod ? 0.035 : 0.012, sq = rag ? 0 : (o.a === 'w' || o.a === 'r' ? Math.cos(this.walk * 2) * soft : o.a === 'd' || o.a === 'c' ? Math.sin(t * 11 + this.ph) * soft : Math.sin(t * 1.7 + this.ph) * 0.006);
    this.parts[0].scale.set(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6); if (this.B.nod) this.parts[1].scale.copy(this.parts[0].scale);
    // мимика
    this.blinkT -= dt; if (this.blinkT < -0.12) this.blinkT = 1.5 + Math.random() * 4;
    const sleep = rag && !o.awake || o.a === 'S' || o.a === 'SW';
    const shut = sleep || this.blinkT < 0 || o.a === 'k' || o.a === 'sn' || o.dirt === 1;
    this.eOpen.visible = !shut; this.eShut.visible = !!shut;
    const talking = o.talk && Math.sin(t * 19 + this.ph) + Math.sin(t * 11.3) > -0.4;
    const mouth = talking || o.a === 'h' || o.a === 'sing' || o.a.endsWith('lol') || (sleep && Math.sin(t * 1.6 + this.ph) > 0.2);
    this.mTalk.visible = !!mouth; this.wag.rotation.z = mouth ? Math.sin(t * 21) * 0.05 : 0; this.wag.position.y = mouth ? Math.abs(Math.sin(t * 17)) * 0.014 : 0;
    if (o.dirt && !this.cake) this.smear();
    if (this.cake) { this.cake.visible = o.dirt === 1; this.tom.visible = o.dirt === 2; }
    this.prop.visible = !!rag || !(HANDS.has(o.a) || o.a.includes('+') || (o.over && !LEFT_FREE.has(o.over)));
    if (!this.first && this.g.visible) for (const c of this.chains) c.step(dt); else for (const c of this.chains) c.fresh = true;
  }

  /** Тело считает сервер, а части ставим по своим суставам: ничего не разъезжается. */
  fromRag(rag) {
    const B = this.B, { p, q } = rag, at = (i, x, y, z) => v1.set(x, y, z).applyQuaternion(q[i]).add(this.pos[i]).clone();
    for (let i = 0; i < 10; i++) this.quat[i].copy(q[i]);
    this.pos[0].copy(p[0]); this.pos[1].copy(at(0, 0, B.neck - B.tc, 0)).add(v2.set(0, B.hc - B.neck, 0).applyQuaternion(q[1]));
    [-1, 1].forEach((s, k) => {
      const u = 2 + k, f = 4 + k, h = 6 + k, n = 8 + k, sn = B.hip - B.th;
      this.pos[u].copy(at(0, s * B.sx, B.sy - B.tc, 0)).add(v2.set(0, -B.ua / 2, 0).applyQuaternion(q[u])); this.pos[f].copy(at(u, 0, -B.ua / 2, 0)).add(v2.set(0, -B.fa / 2, 0).applyQuaternion(q[f]));
      this.pos[h].copy(at(0, s * B.lx, B.hip - B.tc, 0)).add(v2.set(0, -B.th / 2, 0).applyQuaternion(q[h])); this.pos[n].copy(at(h, 0, -B.th / 2, 0)).add(v2.set(0, -sn / 2, 0).applyQuaternion(q[n]));
    });
  }

  /** Стоячая поза → мировые координаты частей. Таз опускается так, чтобы опорная нога стояла на полу. */
  fk(o, p) {
    const B = this.B, sn = B.hip - B.th, root = q4().setFromAxisAngle(Y, o.yaw), eul = (x, y, z) => q4().setFromEuler(tmpE.set(x, y, z));
    const reach = Math.max(B.th * Math.cos(p.lh) + sn * Math.cos(p.lh + p.lk), B.th * Math.cos(p.rh) + sn * Math.cos(p.rh + p.rk)), sit = Math.max(0, Math.min(1, p.sit / (0.48 + B.seat)));
    const hip = V(o.x, reach * (1 - sit) + p.sit + Math.max(0, p.y) + (o.y || 0), o.z); if (sit > 0 && B.tr > 0.25) hip.add(v1.set(0, 0, -0.1 * sit).applyQuaternion(root));
    const qt = root.clone().multiply(eul(p.tx, p.ty, p.tz));
    const at = (base, q, x, y, z) => V(x, y, z).applyQuaternion(q).add(base);
    const set = (i, c, q) => { this.pos[i].copy(c); this.quat[i].copy(q); };
    set(0, at(hip, qt, 0, B.tc - B.hip, 0), qt);
    const qh = qt.clone().multiply(eul(p.hx, p.hy, p.hz));
    set(1, at(at(hip, qt, 0, B.neck - B.hip, 0), qh, 0, B.hc - B.neck, 0), qh);
    for (const [s, u, f, sx, sz, sy, e] of [[-1, 2, 4, p.lsx, p.lsz, p.lsy, p.le], [1, 3, 5, p.rsx, p.rsz, p.rsy, p.re]]) {
      const sh = at(hip, qt, s * B.sx, B.sy - B.hip, 0), qs = qt.clone().multiply(eul(sx, 0, s * sz)).multiply(eul(0, s * sy, 0));
      set(u, at(sh, qs, 0, -B.ua / 2, 0), qs);
      const el = at(sh, qs, 0, -B.ua, 0), qe = qs.clone().multiply(eul(e, 0, 0));
      set(f, at(el, qe, 0, -B.fa / 2, 0), qe);
    }
    for (const [s, u, f, h, z, k] of [[-1, 6, 8, p.lh, p.lz, p.lk], [1, 7, 9, p.rh, p.rz, p.rk]]) {
      const hj = at(hip, root, s * B.lx, 0, 0), qs = root.clone().multiply(eul(h, 0, s * z));
      set(u, at(hj, qs, 0, -B.th / 2, 0), qs);
      const kn = at(hj, qs, 0, -B.th, 0), qk = qs.clone().multiply(eul(k, 0, 0));
      set(f, at(kn, qk, 0, -sn / 2, 0), qk);
    }
  }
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
