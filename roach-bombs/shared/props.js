// Физика предметов: взрыв раскидывает коробки, банки и еду. Считает только сервер, игрокам уходят готовые положения.
import { World, Body, Box, Cylinder, Vec3, Plane, SAPBroadphase } from 'cannon-es';
import { CFG } from './config.js';
import { HX, HZ, SOLID, HOME, FLOOR0, footprint, within, R } from './map.js';
export class Props {
  constructor(rnd) {
    this.rnd = rnd; const w = this.w = new World({ gravity: new Vec3(0, -24, 0), allowSleep: true }); w.broadphase = new SAPBroadphase(w); w.defaultContactMaterial.friction = 0.42; w.defaultContactMaterial.restitution = 0.28; w.solver.iterations = 8;
    const wall = (x, y, z, ax, ay, az, a) => { const b = new Body({ mass: 0, shape: new Plane() }); b.position.set(x, y, z); b.quaternion.setFromAxisAngle(new Vec3(ax, ay, az), a); w.addBody(b); };
    wall(0, 0, 0, 1, 0, 0, -Math.PI / 2); wall(-HX, 0, 0, 0, 1, 0, Math.PI / 2); wall(HX, 0, 0, 0, 1, 0, -Math.PI / 2); wall(0, 0, -HZ, 0, 1, 0, 0); wall(0, 0, HZ, 0, 1, 0, Math.PI);
    this.solids = [...FLOOR0]; this.b = SOLID.map((s, i) => {
      const shape = s.r ? new Cylinder(s.r, s.r, s.h, s.h > 40 ? 10 : 14) : new Box(new Vec3(s.hx, s.h / 2, s.hz)), p = HOME[i], b = new Body({ mass: s.h > 40 ? 0 : (s.r ? s.r * s.r * 3.1 : s.hx * s.hz * 4) * s.h * 0.2, shape, linearDamping: 0.08, angularDamping: 0.25, sleepSpeedLimit: 0.35, sleepTimeLimit: 0.35 });
      b.position.set(p[0], p[1], p[2]); b.quaternion.set(p[3], p[4], p[5], p[6]); w.addBody(b); if (b.mass) b.sleep(); return b;
    });
    this.dirty = new Set(); this.awake = false; this.age = 0;
  }
  pose(i) { const { position: p, quaternion: q } = this.b[i]; return [p.x, p.y, p.z, q.x, q.y, q.z, q.w]; }
  /** Ударная волна: чем ближе и легче предмет, тем дальше он летит. */
  blast(x, z, R = CFG.WAVE, V = 23) {
    SOLID.forEach((s, i) => {
      const b = this.b[i]; if (!b.mass) return; const f = this.solids[i], dx = b.position.x - x, dz = b.position.z - z, D = Math.hypot(dx, dz) || 1e-3, k = 1 - Math.max(0, D - Math.min(f.r || f.hx, f.r || f.hz)) / R; if (k <= 0) return;
      const v = V * k ** 1.25 * (s.lt || 1), ux = dx / D, uz = dz / D, w = v / (1 + s.h * 0.38) * 1.15, r = () => (this.rnd() - 0.5) * v * 0.22; b.wakeUp();
      b.velocity.x += ux * v; b.velocity.z += uz * v; b.velocity.y += 1 + v * 0.5; b.angularVelocity.x += uz * w + r(); b.angularVelocity.z += -ux * w + r(); b.angularVelocity.y += r() * 2; this.awake = true; this.age = 0;
    });
  }
  /** Толчок лапой: сдвигает то, что стоит ближе r. */
  shove(x, z, r, v) { SOLID.forEach((s, i) => { const b = this.b[i], f = this.solids[i]; if (!b.mass || !within(f, x, z, r)) return; const dx = b.position.x - x, dz = b.position.z - z, d = Math.hypot(dx, dz) || 1; if (b.velocity.x ** 2 + b.velocity.z ** 2 > v * v * 0.5) return; b.wakeUp(); b.velocity.x = dx / d * v; b.velocity.z = dz / d * v; b.velocity.y += 1; this.awake = true; this.age = 0; }); }
  step(dt) {
    if (!this.awake) return false; this.age += dt; this.w.step(dt / 2); this.w.step(dt / 2); let any = false;
    this.b.forEach((b, i) => {
      if (!b.mass) return; const p = b.position; if (b.sleepState === Body.SLEEPING) { if (this.live?.has(i)) { this.dirty.add(i); this.solids[i] = footprint(i, this.pose(i)); } return; }
      if (![p.x, p.y, p.z].every(Number.isFinite) || Math.abs(p.x) > HX + 1 || Math.abs(p.z) > HZ + 1 || p.y < -1) { const h = HOME[i]; p.set(h[0], h[1] + 0.1, h[2]); b.quaternion.set(h[3], h[4], h[5], h[6]); b.velocity.setZero(); b.angularVelocity.setZero(); }
      if (this.age > 5) { b.velocity.scale(0.94, b.velocity); b.angularVelocity.scale(0.94, b.angularVelocity); } // банка не катается вечно
      any = true; this.dirty.add(i); this.solids[i] = footprint(i, this.pose(i));
    });
    this.live = new Set(this.b.flatMap((b, i) => (b.mass && b.sleepState !== Body.SLEEPING ? [i] : []))); this.awake = any; return true;
  }
  /** Летящий предмет, который задел точку. */
  hit(x, z, y = 0) { for (const i of this.live || []) { const b = this.b[i], v = b.velocity, s = this.solids[i]; if (s.off || y > s.h - 0.3 || v.x * v.x + v.z * v.z < 22) continue; if (within(s, x, z, R)) return v; } return null; }
  pack(ids) { const o = []; for (const i of ids) { const p = this.pose(i); o.push(i, ...p.slice(0, 3).map((v) => Math.round(v * 100)), ...p.slice(3).map((v) => Math.round(v * 2000))); } return o; }
  /** Что сдвинулось с прошлого раза; full – всё сразу, для опоздавших. */
  changed() { const o = this.pack(this.dirty); this.dirty.clear(); return o; }
  full() { return this.pack(SOLID.flatMap((s, i) => (s.h > 40 ? [] : [i]))); }
}
