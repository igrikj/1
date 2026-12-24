// Мелочь на полу: горошины, рис, крошки, спички. Взрыв подбрасывает её, на правила игры она не влияет.
import * as THREE from 'three';
import { HX, HZ } from '../shared/map.js';
const M4 = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), A = new THREE.Vector3(), B = new THREE.Vector3(), rnd = Math.random;
export class Loose {
  constructor(scene) { this.scene = scene; this.kinds = []; this.on = new Set(); }
  /** parts: [[геометрия, материал], ...]; list: [{ x, z, s, q }]; lay – высота центра на полу; long – ось длинных вещей */
  add(parts, list, lay, long = null, light = 1) {
    const ms = parts.map(([g, m]) => { const i = new THREE.InstancedMesh(g, m, list.length); i.castShadow = i.receiveShadow = true; i.frustumCulled = false; this.scene.add(i); return i; }), k = { ms, long, items: [] };
    list.forEach((l, i) => { const e = { k, i, x: l.x, y: lay * l.s, z: l.z, lay: lay * l.s, s: l.s, light, q: l.q.clone(), vx: 0, vy: 0, vz: 0, w: new THREE.Vector3(), home: [l.x, l.z, l.q.clone()] }; k.items.push(e); this.put(e); }); this.kinds.push(k);
  }
  /** Запас из n осколков: лежат до конца раунда; кончился запас – исчезает самый старый. flat – какой осью ложится вверх */
  pool(geo, mat, n, lay, { long = null, flat = null } = {}) {
    const i = new THREE.InstancedMesh(geo, mat, n); i.castShadow = i.receiveShadow = true; i.frustumCulled = false; i.count = 0; i.setColorAt(0, C.set('#fff')); this.scene.add(i);
    const k = { ms: [i], long, flat, lay, items: [], n, next: 0 }; this.kinds.push(k); return k;
  }
  drop(k, { x, y, z, vx, vy, vz, s, c }) {
    const i = k.next; k.next = (i + 1) % k.n; const e = k.items[i] ||= { k, i, w: new THREE.Vector3(), q: new THREE.Quaternion(), light: 0.8 }; Object.assign(e, { x, y, z, vx, vy, vz, s, lay: k.lay * s }); e.q.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); e.w.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(30);
    const m = k.ms[0]; m.count = k.items.length; m.setColorAt(i, C.set(c)); m.instanceColor.needsUpdate = true; this.on.add(e); this.put(e);
  }
  put(e) { M4.compose(P.set(e.x, e.y, e.z), e.q, S.setScalar(e.s)); for (const m of e.k.ms) { m.setMatrixAt(e.i, M4); m.instanceMatrix.needsUpdate = true; } }
  blast(x, z, R) { for (const k of this.kinds) for (const e of k.items) { const dx = e.x - x, dz = e.z - z, D = Math.hypot(dx, dz) || 0.01, q = 1 - D / R; if (q <= 0) continue; const v = (5 + 24 * q * q) * (0.5 + rnd() * 0.8) * e.light * Math.min(1, q * 3), a = Math.atan2(dx, dz) + (rnd() - 0.5) * 0.7; e.vx += Math.sin(a) * v; e.vz += Math.cos(a) * v; e.vy += v * (0.35 + rnd() * 0.6); e.w.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(30); this.on.add(e); } }
  reset() { for (const k of this.kinds) if (k.n) { k.items.length = k.next = k.ms[0].count = 0; } else for (const e of k.items) { [e.x, e.z] = e.home; e.q.copy(e.home[2]); e.y = e.lay; e.vx = e.vy = e.vz = 0; this.put(e); } this.on.clear(); }
  update(dt) {
    for (const e of this.on) {
      e.vy -= 22 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; const w = e.w.length(); if (w > 0.01) e.q.premultiply(Q.setFromAxisAngle(A.copy(e.w).divideScalar(w), w * dt));
      if (Math.abs(e.x) > HX - 0.2) { e.x = Math.sign(e.x) * (HX - 0.2); e.vx *= -0.4; } if (Math.abs(e.z) > HZ - 0.2) { e.z = Math.sign(e.z) * (HZ - 0.2); e.vz *= -0.4; }
      if (e.y < e.lay) { e.y = e.lay; const k = Math.exp(-dt * 5); if (e.vy < -3) { e.vy *= -0.36; e.vx *= 0.7; e.vz *= 0.7; e.w.multiplyScalar(0.6); } else { e.vy = 0; e.vx *= k; e.vz *= k; e.w.multiplyScalar(k * k);
        if (e.k.long) { A.copy(e.k.long).applyQuaternion(e.q); B.copy(A).setY(0); if (B.lengthSq() < 0.01) B.set(1, 0, 0); Q.setFromUnitVectors(A, B.normalize()); M4.identity(); e.q.premultiply(Q.slerp(ID, Math.exp(-dt * 14))); }
        if (e.k.flat) { A.copy(e.k.flat).applyQuaternion(e.q); Q.setFromUnitVectors(A, B.set(0, A.y < 0 ? -1 : 1, 0)); e.q.premultiply(Q.slerp(ID, Math.exp(-dt * 14))); if (Math.abs(A.y) < 0.98) { this.put(e); continue; } }
        if (Math.hypot(e.vx, e.vz) < 0.15) { if (e.k.long) { A.copy(e.k.long).applyQuaternion(e.q); if (Math.abs(A.y) > 0.03) { this.put(e); continue; } } this.on.delete(e); } } }
      this.put(e);
    }
  }
}
const C = new THREE.Color(), ID = new THREE.Quaternion();
