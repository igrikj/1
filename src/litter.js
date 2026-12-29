// Fallen leaves that notice the cats: paws flick them up, a run leaves a swirling wake, a landing blows a ring open.
import * as THREE from 'three';
import { clamp, lerp } from './core.js';
const CELL = .25, key = (x, z) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), ax = new THREE.Vector3(), e1 = new THREE.Euler();

export class Litter {
  constructor(mesh, gy, max = 420) {
    const g = this.g = mesh.geometry; this.gy = gy; this.P = g.attributes.iP.array; this.Q = g.attributes.iQ.array; this.C = g.attributes.iC.array; this.n = g.instanceCount; this.max = max; this.on = []; this.slot = new Int16Array(this.n).fill(-1); this.map = new Map(); this.cell = new Int32Array(this.n); this.moved = 0;
    for (const k of ['iP', 'iQ', 'iC']) g.attributes[k].setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < this.n; i++) this.put(i);
  }
  put(i) { const k = this.cell[i] = key(this.P[i * 4], this.P[i * 4 + 2]); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(i); }
  take(i) { const a = this.map.get(this.cell[i]), j = a.indexOf(i); a[j] = a[a.length - 1]; a.pop(); }
  /** push the leaves lying around p: along the motion (vx, vz), outwards, and up; k is the strength 0..1 */
  stir(p, vx, vz, R, k, up = 1) {
    let hit = 0; const x0 = Math.floor((p.x - R) / CELL), x1 = Math.floor((p.x + R) / CELL), z0 = Math.floor((p.z - R) / CELL), z1 = Math.floor((p.z + R) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const a = this.map.get((cx + 512) * 1024 + cz + 512); if (!a) continue;
      for (let j = a.length - 1; j >= 0; j--) { const i = a[j], dx = this.P[i * 4] - p.x, dz = this.P[i * 4 + 2] - p.z, d = Math.hypot(dx, dz), near = 1 - d / R; if (near <= 0 || Math.random() > k * (.35 + near) || this.P[i * 4 + 1] - p.y > .30) continue; if (this.on.length >= this.max) return hit;
        const w = near * (.6 + .8 * Math.random()), o = (.25 + .9 * k) * w / (d + .03), t = Math.random() * 6.283; this.take(i);
        this.slot[i] = this.on.length; this.on.push({ i, vx: vx * (.12 + .5 * w) + dx * o + (Math.random() - .5) * .5 * k, vy: up * (.35 + (1.7 + (Math.random() < .25 ? 1.1 : 0)) * k * w) * (.6 + .7 * Math.random()), vz: vz * (.12 + .5 * w) + dz * o + (Math.random() - .5) * .5 * k, ax: Math.cos(t), ay: (Math.random() - .5) * 1.4, az: Math.sin(t), w: (3 + 11 * Math.random()) * (.4 + k), ph: Math.random() * 6.283, t: 0, down: 0, q: null }); hit++; } }
    this.moved += hit; return hit;
  }
  update(dt, wind) {
    const A = this.on; if (!A.length || dt <= 0) return; const P = this.P, Q = this.Q, C = this.C, at = this.g.attributes, drag = 1 - Math.exp(-3.4 * dt), many = A.length > 72;
    for (let s = A.length - 1; s >= 0; s--) { const o = A[s], i = o.i, p = i * 4; o.t += dt; let x = P[p], y = P[p + 1], z = P[p + 2]; const g = this.gy(x, z, y + .08) + .010 + (i % 7) * .002; C[i * 3 + 2] += (1 - C[i * 3 + 2]) * Math.min(1, dt * 6);
      if (!o.down) { // in the air: quick to lose speed, then rocking down like a leaf does
        const f = Math.sin(o.t * 6.2 + o.ph); o.vx += (wind.x * .7 + f * o.ax * .34 - o.vx) * drag; o.vz += (wind.z * .7 + f * o.az * .34 - o.vz) * drag; o.vy += (-.95 + .42 * Math.abs(f) - o.vy) * (1 - Math.exp(-(o.vy > 0 ? 3.4 : 3.0) * dt)) - (o.vy > 0 ? 1.6 * dt : 0); x += o.vx * dt; y += o.vy * dt; z += o.vz * dt;
        ax.set(o.ax, o.ay, o.az).normalize(); o.w *= Math.exp(-1.1 * dt); q1.setFromAxisAngle(ax, o.w * dt); q2.fromArray(Q, p).premultiply(q1).normalize().toArray(Q, p); if (y <= g && o.vy < 0) { y = g; o.down = 1e-4; e1.set(-Math.PI / 2 + (Math.random() - .5) * .8, (Math.random() - .5) * .8, 0); o.q = new THREE.Quaternion().setFromAxisAngle(ax.set(0, 1, 0), Math.random() * 6.283).multiply(q1.setFromEuler(e1)); if (o.q.dot(q2) < 0) o.q.set(-o.q.x, -o.q.y, -o.q.z, -o.q.w); }
      } else { o.down += dt; const f = Math.exp(-9 * dt); o.vx *= f; o.vz *= f; x += o.vx * dt; z += o.vz * dt; y = this.gy(x, z, y + .08) + .010 + (i % 7) * .002; q2.fromArray(Q, p).slerp(o.q, 1 - Math.exp(-11 * dt)).toArray(Q, p); }
      P[p] = x; P[p + 1] = y; P[p + 2] = z; if (!many) { at.iP.addUpdateRange(p, 4); at.iQ.addUpdateRange(p, 4); at.iC.addUpdateRange(i * 3, 3); }
      if (o.down > .5 || o.t > 9) { const l = A.pop(); if (l !== o) { A[s] = l; this.slot[l.i] = s; } this.slot[i] = -1; this.put(i); } }
    if (many) for (const k of ['iP', 'iQ', 'iC']) at[k].clearUpdateRanges(); at.iP.needsUpdate = at.iQ.needsUpdate = at.iC.needsUpdate = true;
  }
}
