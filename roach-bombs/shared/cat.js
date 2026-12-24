// Кот. Спрыгивает со столешницы, обходит кухню вокруг стола и ловит тех, кто заметнее движется.
// Под стол он не лезет: там безопасно.
import { CFG } from './config.js';
import { HX, HZ, SOLID, clear } from './map.js';
export const CAT = { in: 1, prowl: 2, crouch: 3, leap: 4, hold: 5, out: 6 };
const A = 23, Z0 = -13, Z1 = 16, POSTS = SOLID.filter((s) => s.h > 40), TABLE = [...POSTS, { x: 0, z: 1.5, hx: 12, hz: 6.5, c: 1, s: 0 }], UP = 58, PAW = 8; // PAW: на сколько передние лапы впереди середины тела
export const underTable = (x, z) => Math.abs(x) < 13.5 && z > -6.5 && z < 9.5;
const turn = (a, b, k) => { let q = b - a; q = Math.atan2(Math.sin(q), Math.cos(q)); return a + Math.max(-k, Math.min(k, q)); };
export class Cat {
  constructor(g) { this.g = g; const r = g.rnd; this.x0 = [-22, 0, 22][Math.floor(r() * 3)]; Object.assign(this, { x: this.x0, z: -HZ, y: UP, yaw: 0, s: CAT.in, t: 0, life: CFG.CAT, left: 3, dir: r() < 0.5 ? 1 : -1, look: 2.5, ax: 0, az: 0, prey: null, gone: false }); }
  go(s) { this.s = s; this.t = 0; }
  /** calm – раунд уже кончился, никого не трогать */
  step(dt, calm = false) {
    this.t += dt; const { g, t } = this, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (this.s === CAT.in) { const k = Math.min(1, t / 1.1); this.z = -HZ - 3 + (Z0 + HZ + 3) * k; this.y = UP * (1 - k * k); if (k >= 1) { this.y = 0; g.ev.push({ k: 'thud', x: this.x, z: this.z, v: 1 }); this.scare(13); this.go(CAT.hold); } }
    else if (this.s === CAT.prowl) {
      if (this.life > 0 && (this.life -= dt) <= 0) { this.side = this.x < 0 ? -A : A; this.wp = this.side < 0 ? 3 : 0; } // пора уходить ближней дорогой
      const [tx, tz] = this.next(), v = CFG.CAT_V; this.yaw = turn(this.yaw, Math.atan2(tx - this.x, tz - this.z), 1.9 * dt); const k = Math.max(0.25, Math.cos(Math.atan2(tx - this.x, tz - this.z) - this.yaw)); this.x += fx * v * k * dt; this.z += fz * v * k * dt; this.keep(); this.kick();
      if (this.life <= 0 || calm) { if (this.z < Z0 + 2.5 && Math.abs(this.x) < 26) { this.x0 = this.x; this.go(CAT.out); } }
      else if ((this.look -= dt) <= 0) { this.look = 0.4; const p = this.left > 0 && this.pick(); if (p) { this.prey = p; this.ax = p.b.x; this.az = p.b.z; this.go(CAT.crouch); p.pl?.ev.push({ k: 'cateye' }); } }
    } else if (this.s === CAT.crouch) {
      if (t < CFG.CAT_AIM - 0.35 && !this.prey.dead && !underTable(this.prey.b.x, this.prey.b.z)) { this.ax = this.prey.b.x; this.az = this.prey.b.z; } // в последний миг точка уже выбрана: успеешь отбежать – спасёшься
      this.yaw = turn(this.yaw, Math.atan2(this.ax - this.x, this.az - this.z), 4.5 * dt);
      if (t >= CFG.CAT_AIM) { const dx = this.ax - this.x, dz = this.az - this.z, d = Math.hypot(dx, dz) || 1, k = Math.max(0, d - PAW) / d; this.from = [this.x, this.z]; this.to = [Math.max(-HX + 5, Math.min(HX - 5, this.x + dx * k)), Math.max(-HZ + 5, Math.min(HZ - 5, this.z + dz * k))]; this.go(CAT.leap); g.ev.push({ k: 'pounce', x: this.ax, z: this.az }); }
    } else if (this.s === CAT.leap) {
      const k = Math.min(1, t / 0.42); this.x = this.from[0] + (this.to[0] - this.from[0]) * k; this.z = this.from[1] + (this.to[1] - this.from[1]) * k; this.y = 12 * k * (1 - k); this.yaw = turn(this.yaw, Math.atan2(this.ax - this.x, this.az - this.z), 6 * dt);
      if (k >= 1) { this.y = 0; this.left--; g.ev.push({ k: 'thud', x: this.ax, z: this.az, v: 0.7 }); if (!calm) this.slam(); this.prey = null; this.go(CAT.hold); }
    } else if (this.s === CAT.hold) { if (t > 1.4) { this.look = 2 + g.rnd() * 1.6; this.go(CAT.prowl); } }
    else if (this.s === CAT.out) { this.yaw = turn(this.yaw, Math.PI, 5 * dt); if (t > 0.9) { const k = Math.min(1, (t - 0.9) / 0.8); this.z = Math.min(this.z, Z0 + (-HZ - 3 - Z0) * k); this.y = UP * (1 - (1 - k) ** 2); if (k >= 1) this.gone = true; } }
  }
  /** Следующая точка обхода: по прямоугольнику вокруг стола. */
  next() {
    const { x, z, dir, side } = this, e = 4; if (side) return Math.abs(x) > 18 || z < -10 ? [side, Z0 - 1] : [side, z > 1 ? Z1 : z];  const c = [[A, Z0], [A, Z1], [-A, Z1], [-A, Z0]];
    if (this.wp === undefined) { let b = 1e9; c.forEach(([u, v], i) => { const d = Math.hypot(u - x, v - z); if (d < b && clear(x, z, u, v, 3, TABLE)) { b = d; this.wp = i; } }); this.wp ??= 0; }
    if (Math.hypot(c[this.wp][0] - x, c[this.wp][1] - z) < e) this.wp = (this.wp + dir + 4) % 4;
    if (!clear(x, z, ...c[this.wp], 2.5, TABLE)) return [Math.abs(x) > 13 ? Math.sign(x) * A : x, Math.abs(x) > 13 ? z : z > 1 ? Z1 : Z0]; // сначала выйти к обходу
    return c[this.wp];
  }
  keep() { this.x = Math.max(-HX + 5, Math.min(HX - 5, this.x)); this.z = Math.max(-HZ + 5, Math.min(HZ - 5, this.z)); for (const s of POSTS) { const dx = this.x - s.x, dz = this.z - s.z, d = Math.hypot(dx, dz) || 1, m = s.r + 4; if (d < m) { this.x = s.x + dx / d * m; this.z = s.z + dz / d * m; } } }
  /** Кого видит кот: бегущие и прыгающие заметнее идущих, неподвижных он не замечает. */
  pick() {
    let best = null, q = 0.3; const hx = this.x + Math.sin(this.yaw) * PAW, hz = this.z + Math.cos(this.yaw) * PAW;
    for (const e of this.g.ents) { if (e.dead || underTable(e.b.x, e.b.z)) continue; const dx = e.b.x - this.x, dz = e.b.z - this.z, d = Math.hypot(dx, dz); if (d < 5 || Math.hypot(e.b.x - hx, e.b.z - hz) > CFG.CAT_EYE || Math.cos(Math.atan2(dx, dz) - this.yaw) < 0.1 || !clear(this.x, this.z, e.b.x, e.b.z, 3.2, POSTS)) continue;
      const v = Math.hypot(e.b.vx, e.b.vz), k = (e.stun > 0 ? 0 : e.b.fly || v > CFG.WALK * 1.35 ? 3 : v > 0.6 ? 1 : 0) * (1 - d / 40) * (0.5 + this.g.rnd() * 0.5); if (k > q) { q = k; best = e; } }
    return best;
  }
  slam() { const { g, ax, az } = this; for (const e of g.ents) { if (e.dead) continue; const d = Math.hypot(e.b.x - ax, e.b.z - az); if (d < CFG.CAT_R) g.caught(e); else if (d < 7) g.throwOff(e, ax, az, 0.32 * (1 - d / 7) + 0.05); } g.props.blast(ax, az, 5, 9); this.scare(12); }
  scare(R) { for (const e of this.g.ents) if (!e.dead) this.g.scare(e, this.ax || this.x, this.az || this.z, R); }
  /** Лапы задевают то, что стоит на пути. */
  kick() { if ((this.kt = (this.kt || 0) - CFG.DT) > 0) return; this.kt = 0.12; const s = Math.sin(this.yaw), c = Math.cos(this.yaw); for (const q of [6.5, -8]) this.g.props.shove(this.x + s * q, this.z + c * q, 3, 5); }
  pack() { const m = (v) => Math.round(v * 50); return [m(this.x), m(this.z), Math.round(this.yaw * 200), m(this.y), this.s, Math.round(this.t * 100), m(this.ax), m(this.az)]; }
}
