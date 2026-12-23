import RAPIER from '@dimforge/rapier3d-compat';
import { PARTS, JOINTS } from '../shared/body.js';
import { WALLS, BOXES, ROUNDS } from '../shared/map.js';
import { KINDS } from '../shared/props.js';

let ready;
export const initPhysics = () => (ready ??= RAPIER.init());

// Кто с кем сталкивается: 1 мир, 2 тела, 4 еда, 8 люди на ногах, 16 стулья
const STATIC = 0x0001ffff;
const BODY = 0x00020015; // тела друг с другом не сталкиваются, иначе куча-мала взрывается
const FOOD = 0x0004001f;
const CHAIR = 0x0010001f;
const KIN = 0x00080004;
const KIN_RUN = 0x00080014; // на бегу стулья разлетаются

export class Physics {
  constructor() {
    this.w = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.w.timestep = 1 / 60;
    this.w.integrationParameters.numSolverIterations = 6;
    const fix = (x, y, z, desc) => {
      const b = this.w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
      this.w.createCollider(desc.setFriction(0.7).setCollisionGroups(STATIC), b);
    };
    fix(5, -0.5, 0, RAPIER.ColliderDesc.cuboid(40, 0.5, 30));
    for (const { r, h } of WALLS) {
      fix((r[0] + r[2]) / 2, h / 2, (r[1] + r[3]) / 2, RAPIER.ColliderDesc.cuboid((r[2] - r[0]) / 2, h / 2, (r[3] - r[1]) / 2));
    }
    for (const { r, h } of BOXES) {
      fix((r[0] + r[2]) / 2, h / 2, (r[1] + r[3]) / 2, RAPIER.ColliderDesc.cuboid((r[2] - r[0]) / 2, h / 2, (r[3] - r[1]) / 2));
    }
    for (const c of ROUNDS) fix(c.x, c.h / 2, c.z, RAPIER.ColliderDesc.cylinder(c.h / 2, c.r));
  }

  /** Люди на ногах: невидимые капсулы, об которые бьются предметы. */
  addKin() {
    const b = this.w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    const c = this.w.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.26).setCollisionGroups(KIN), b);
    return { b, c, x: 0, y: -50, z: 0, run: false };
  }
  moveKin(k, x, z, on, run) {
    const y = on ? 0.86 : -50;
    k.jump = k.y !== y || Math.hypot(k.x - x, k.z - z) > 1;
    k.tx = x; k.tz = z; k.y = y;
    if (k.run !== run) { k.run = run; k.c.setCollisionGroups(run ? KIN_RUN : KIN); }
  }
  dropKin(k) { this.w.removeRigidBody(k.b); }

  addProp(kind, x, y, z, yaw = 0) {
    const K = KINDS[kind];
    const b = this.w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setLinearDamping(0.1).setAngularDamping(kind === 'chair' ? 0.6 : 1.2).setCcdEnabled(true).setCanSleep(true));
    const add = (d) => this.w.createCollider(d.setFriction(0.6).setCollisionGroups(kind === 'chair' ? CHAIR : FOOD), b);
    if (kind === 'chair') {
      add(RAPIER.ColliderDesc.cuboid(0.21, 0.03, 0.21).setDensity(90).setRestitution(0.25));
      add(RAPIER.ColliderDesc.cuboid(0.21, 0.26, 0.025).setTranslation(0, 0.29, 0.2).setDensity(90).setRestitution(0.25));
      for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(RAPIER.ColliderDesc.cuboid(0.025, 0.215, 0.025).setTranslation(lx * 0.18, -0.245, lz * 0.18).setDensity(140));
    } else if (K.cap) add(RAPIER.ColliderDesc.capsule(K.cap[0], K.cap[1]).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }).setDensity(K.d).setRestitution(0.2));
    else add(RAPIER.ColliderDesc.ball(K.r).setDensity(K.d).setRestitution(kind === 'orange' ? 0.55 : 0.25));
    return b;
  }

  step(kins) {
    for (let i = 0; i < 2; i++) {
      for (const k of kins) {
        if (k.jump) { if (!i) { k.b.setTranslation({ x: k.tx, y: k.y, z: k.tz }, true); k.x = k.tx; k.z = k.tz; } continue; }
        k.x += (k.tx - k.x) / (2 - i); k.z += (k.tz - k.z) / (2 - i);
        k.b.setNextKinematicTranslation({ x: k.x, y: k.y, z: k.z });
      }
      this.w.step();
    }
  }
  free() { this.w.free(); }

  /** Кладёт персонажа: создаёт тряпичную куклу с толчком (px, pz). */
  spawn(x, z, yaw, { girth = 1, px = 0, pz = 0 } = {}) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    const bodies = PARTS.map((p, i) => {
      const [ox, oy, oz] = p.c;
      const b = this.w.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x + ox * c + oz * s, oy + 0.03, z - ox * s + oz * c)
          .setRotation(q)
          .setLinearDamping(0.25)
          .setAngularDamping(1.6)
          .setCcdEnabled(i < 2)
          .setLinvel(px * (i === 1 ? 1.7 : i < 6 ? 1 : 0.2), 0, pz * (i === 1 ? 1.7 : i < 6 ? 1 : 0.2)),
      );
      const g = i === 0 ? girth : Math.sqrt(girth);
      const col = p.ball
        ? RAPIER.ColliderDesc.ball(p.ball)
        : RAPIER.ColliderDesc.capsule(p.hh, p.r * g);
      this.w.createCollider(col.setDensity(i === 0 ? 260 : i === 1 ? 300 : 900).setFriction(0.55).setRestitution(0.1).setCollisionGroups(BODY), b);
      return b;
    });
    for (const j of JOINTS) {
      const A = PARTS[j.a].c, B = PARTS[j.b].c;
      const a1 = { x: j.p[0] - A[0], y: j.p[1] - A[1], z: j.p[2] - A[2] };
      const a2 = { x: j.p[0] - B[0], y: j.p[1] - B[1], z: j.p[2] - B[2] };
      let d;
      if (j.hinge) {
        d = RAPIER.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 });
        d.limitsEnabled = true;
        d.limits = j.hinge;
      } else d = RAPIER.JointData.spherical(a1, a2);
      this.w.createImpulseJoint(d, bodies[j.a], bodies[j.b], true);
    }
    return bodies;
  }

  remove(bodies) { for (const b of bodies) this.w.removeRigidBody(b); }
}

/** Тянет часть тела к точке, как рука. */
export function pull(body, x, y, z) {
  const p = body.translation();
  let vx = (x - p.x) * 11, vy = (y - p.y) * 11, vz = (z - p.z) * 11;
  const l = Math.hypot(vx, vy, vz);
  if (l > 7) { vx *= 7 / l; vy *= 7 / l; vz *= 7 / l; }
  body.setLinvel({ x: vx, y: vy, z: vz }, true);
}

// Наибольшее расстояние между частями тела, когда руки и ноги вытянуты
const REACH = (() => {
  const n = PARTS.length, d = PARTS.map((_, i) => PARTS.map((__, j) => (i === j ? 0 : 1e9)));
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // пути через суставы: центр → сустав → … → сустав → центр
  const J = JOINTS.length, jd = JOINTS.map((a, i) => JOINTS.map((b, j) => (i === j ? 0 : a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b ? len(a.p, b.p) : 1e9)));
  for (let k = 0; k < J; k++) for (let i = 0; i < J; i++) for (let j = 0; j < J; j++) jd[i][j] = Math.min(jd[i][j], jd[i][k] + jd[k][j]);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) JOINTS.forEach((a, x) => JOINTS.forEach((b, y) => {
    if ((a.a === i || a.b === i) && (b.a === j || b.b === j) && i !== j) d[i][j] = Math.min(d[i][j], len(PARTS[i].c, a.p) + jd[x][y] + len(b.p, PARTS[j].c));
  }));
  return d;
})();

/** Держат за часть g в точке o: всё, что натянулось дальше длины рук и ног, подтягивается следом. */
export function tether(bodies, g, o) {
  bodies.forEach((b, i) => {
    if (i === g) return;
    const p = b.translation();
    const dx = o.x - p.x, dy = o.y - p.y, dz = o.z - p.z, d = Math.hypot(dx, dy, dz);
    const over = d - REACH[g][i] * 0.97;
    if (over <= 0) return;
    const v = b.linvel(), along = (v.x * dx + v.y * dy + v.z * dz) / d;
    const need = Math.min(over * 24, 8) - along;
    if (need <= 0) return;
    b.setLinvel({ x: v.x + (dx / d) * need, y: v.y + (dy / d) * need * 0.6, z: v.z + (dz / d) * need }, true);
  });
}

/** Плоский массив чисел для отправки: позиция в сантиметрах, поворот ×1000. */
export function pack(bodies) {
  const out = [];
  for (const b of bodies) {
    const p = b.translation(), q = b.rotation();
    out.push(Math.round(p.x * 100), Math.round(p.y * 100), Math.round(p.z * 100),
      Math.round(q.x * 1000), Math.round(q.y * 1000), Math.round(q.z * 1000), Math.round(q.w * 1000));
  }
  return out;
}
