// Таракан: клипы, мимика, щёки и пузо на пружинах, усы на ветру, капли пота.
import * as THREE from 'three';
import { makeRoachMaterials, roachU } from './roach_mat.js';

const D = Math.PI / 180;
export const SCALE = 1.04;
//            бровь°  выс    веко↑ веко↓ косо глаз  open smile grit oh   щель
const FACES = {
  panic:  [-14, 0.012, -96, 96, 0, 1.05, 0.12, 0, 0, 0, 0.2],
  focus:  [8, -0.006, -72, 84, 4, 1.0, 0, 0, 1, 0, 0],
  strain: [14, -0.012, -46, 54, 6, 0.96, 0, 0, 1, 0, 0],
  scared: [-19, 0.020, -96, 96, 0, 1.22, 0.45, 0, 0, 0, 0.2],
  scream: [-21, 0.032, -96, 96, 0, 1.38, 1, 0, 0, 0, 0.2],
  happy:  [-5, 0.022, -92, 44, 0, 1.12, 0, 1, 0, 0, 0],
  dizzy:  [-10, 0.010, -58, 72, -5, 1.15, 0, 0, 0, 1, 0.2],
  tired:  [-17, 0.000, -40, 74, -4, 1.0, 0.35, 0, 0, 0.3, 0.2],
};
const LOCO = ['run', 'sprint', 'sticky', 'slip', 'teeter'];

export class RoachView {
  constructor(gltf) {
    this.root = gltf.scene; this.root.scale.setScalar(SCALE);
    this.pivot = new THREE.Group(); this.pivot.add(this.root);
    this.obj = new THREE.Group(); this.obj.add(this.pivot);
    const mats = this.mats = makeRoachMaterials(); this.b = {}; this.morph = [];
    this.root.traverse((o) => {
      if (o.isBone) this.b[o.name] = o;
      if (o.isSkinnedMesh) {
        const k = o.name.replace('roach_', ''); o.material = mats[k]; o.frustumCulled = false;
        o.castShadow = k === 'skin' || k === 'shell'; o.receiveShadow = k === 'skin' || k === 'shell' || k === 'lips';
        if (o.morphTargetInfluences) this.morph.push(o);
        if (k === 'membrane') o.renderOrder = 20; if (k === 'sweat') o.renderOrder = 22;
      }
    });
    this.mixer = new THREE.AnimationMixer(this.root);
    this.act = {}; for (const c of gltf.animations) this.act[c.name] = this.mixer.clipAction(c);
    this.cur = null; this.face = 'panic'; this.f = [...FACES.panic];
    this.blink = 0; this.blinkT = 2; this.look = new THREE.Vector2(); this.t = 0;
    this.ant = { L: new Float32Array(14), R: new Float32Array(14) };
    this.sway = 0; this.push = 0; this.wind = 0; this.squash = 1; this.squashV = 0; this.bel = 0; this.belV = 0; this.lastY = 0;
    this.rest = {}; for (const n of ['browL', 'browR', 'eyeL', 'eyeR', 'cheekL', 'cheekR', 'belly', 'sweat0', 'sweat1', 'sweat2']) this.rest[n] = this.b[n].position.clone();
    this.drip = [0.1, 0.45, 0.8]; this.onDrip = null;
  }

  play(name, fade = 0.12, { once = false, speed = 1, from = 0 } = {}) {
    if (this.cur === name && !once) { this.act[name].timeScale = speed; return; }
    const n = this.act[name], p = this.act[this.cur];
    const ph = p && LOCO.includes(name) && LOCO.includes(this.cur) ? p.time / p.getClip().duration : null;
    n.reset(); n.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); n.clampWhenFinished = once; n.timeScale = speed; n.setEffectiveWeight(1); n.play();
    n.time = ph !== null ? ph * n.getClip().duration : from;
    if (p && p !== n) { if (fade > 0) n.crossFadeFrom(p, fade, false); else p.stop(); }
    this.cur = name;
  }

  bump(k) { this.squashV += k; }

  /** ctx: { wind: -1..1 боковой порыв, vx, vy, speed: сила встречного ветра 0..2, look } */
  update(dt, ctx) {
    this.t += dt; const t = this.t, b = this.b, R0 = this.rest, sp = ctx.speed || 0;
    this.mixer.update(dt);
    // --- мимика
    const F = FACES[this.face] || FACES.panic, k = 1 - Math.exp(-dt * 16), f = this.f;
    for (let i = 0; i < F.length; i++) f[i] += (F[i] - f[i]) * k;
    this.blinkT -= dt; if (this.blinkT < 0) { this.blink = 1; this.blinkT = 1.4 + Math.random() * 3; }
    this.blink = Math.max(0, this.blink - dt * 7.5);
    const dz = this.face === 'dizzy', bl = this.face === 'scream' || dz ? 0 : Math.sin(Math.min(1, this.blink) * Math.PI);
    if (ctx.look) this.look.lerp(ctx.look, 1 - Math.exp(-dt * 9));
    for (const [s, m] of [['L', 1], ['R', -1]]) {
      b['lidUp' + s].rotation.set((f[2] + (6 - f[2]) * bl) * D, 0, m * f[4] * D); b['lidLo' + s].rotation.set((f[3] + (-4 - f[3]) * bl) * D, 0, 0);
      const es = f[5]; b['lidUp' + s].scale.setScalar(es * 1.01); b['lidLo' + s].scale.setScalar(es);
      const br = b['brow' + s]; br.rotation.set(0, 0, m * (f[0] + 2.5 * Math.sin(t * 9 + m) * Math.min(1, sp)) * D); br.position.copy(R0['brow' + s]); br.position.y += f[1] + (es - 1) * 0.07 - bl * 0.012; br.position.z += (es - 1) * 0.02;
      const e = b['eye' + s]; e.scale.setScalar(es); e.position.copy(R0['eye' + s]);
      if (dz) { e.position.x += Math.cos(t * 12 * m) * 0.016; e.position.y += Math.sin(t * 12) * 0.016; } else { e.position.x += this.look.x * 0.03; e.position.y += this.look.y * 0.03; e.rotation.set(-this.look.y * 0.6, this.look.x * 0.6, 0); }
      // щёки треплет встречным ветром
      const c = b['cheek' + s], w1 = Math.sin(t * 41 + m * 1.3), w2 = Math.sin(t * 27 + m * 2.1); c.position.copy(R0['cheek' + s]);
      c.position.x += m * (0.012 * sp + 0.010 * sp * w1); c.position.z -= 0.012 * sp - 0.007 * sp * w2; c.position.y += 0.007 * sp * w2 + this.bel * 0.25; c.scale.set(1 + 0.03 * sp + 0.03 * sp * w1, 1 - 0.02 * sp * w1, 1 - 0.03 * sp); c.rotation.z = m * 0.05 * sp * w2;
    }
    for (const o of this.morph) for (let i = 0; i < 4; i++) o.morphTargetInfluences[i] = f[6 + i];
    roachU.uGap.value = f[10]; roachU.uPupil.value = 1; roachU.uTime.value = t;
    // --- пузо: пружина от вертикальных рывков таза
    const hy = b.hips.position.y + (ctx.vy || 0) * 0.02, acc = (hy - this.lastY) / Math.max(dt, 1e-3); this.lastY = hy;
    this.belV += (-this.bel * 420 - this.belV * 11 - acc * 9) * dt; this.bel = THREE.MathUtils.clamp(this.bel + this.belV * dt, -0.12, 0.12);
    b.belly.position.copy(R0.belly); b.belly.position.y += this.bel; b.belly.position.z += Math.abs(this.bel) * 0.3 - 0.015 * sp;
    // --- пот: капли сдувает вверх и назад, потом выступают новые
    for (let i = 0; i < 3; i++) {
      this.drip[i] += dt * (0.35 + 0.55 * sp) * (0.8 + i * 0.17); if (this.drip[i] > 1) { this.drip[i] = 0; this.onDrip?.(b['sweat' + i]); }
      const p = this.drip[i], g = Math.min(1, p * 4), s = b['sweat' + i]; s.position.copy(R0['sweat' + i]); const u = Math.max(0, p - 0.45); s.position.y += u * u * 0.32 * (sp > 0.3 ? 1 : -0.5); s.position.z -= u * u * 0.10; s.scale.setScalar(Math.max(0.01, g * (1 - Math.max(0, p - 0.85) * 5)));
    }
    // --- усы: расходятся в стороны, встречный ветер кладёт их назад
    this.wind += ((ctx.wind || 0) - this.wind) * Math.min(1, dt * 5); this.sway += (ctx.vx - this.sway) * Math.min(1, dt * 9); this.push += ((ctx.vy || 0) - this.push) * Math.min(1, dt * 11);
    for (const [s, m] of [['L', 1], ['R', -1]]) {
      const a = this.ant[s];
      for (let i = 0; i < 7; i++) {
        const fl = Math.sin(t * (8 + sp * 7) - i * 0.9 + m) * (0.025 + 0.045 * sp) * (0.4 + i * 0.2);
        const tz = -m * (i === 0 ? 0.20 : 0.185 - 0.02 * sp) - this.wind * 0.10 + fl + this.sway * 0.13 * (i ? 0.7 : 0.4), tx = (i === 0 ? -0.10 : -0.045) - 0.085 * sp - this.push * 0.024 + fl * 0.7;
        const kk = 1 - Math.exp(-dt * (22 - i * 2.2)); a[i * 2] += (tx - a[i * 2]) * kk; a[i * 2 + 1] += (tz - a[i * 2 + 1]) * kk;
        b['ant' + s + i].rotation.set(a[i * 2], 0, a[i * 2 + 1]);
      }
    }
    this.squashV += ((1 - this.squash) * 260 - this.squashV * 15) * dt; this.squash = THREE.MathUtils.clamp(this.squash + this.squashV * dt, 0.55, 1.35);
    const q = this.squash; this.pivot.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
  }
}
