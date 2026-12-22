// Таракан: клипы, мимика, взгляд, усы.
import * as THREE from 'three';
import { makeRoachMaterials, roachU } from './roach_mat.js';

const D = Math.PI / 180;
export const SCALE = 1.2;
//            бровь°  выс  веко↑ веко↓ наклон зрачок  open smile grit oh   щель
const FACES = {
  grin:   [21, 0.00, -44, 52, 13, 1.0, 0, 0, 0, 0, 0],
  focus:  [27, -0.01, -36, 44, 16, 0.95, 0, 0, 0.75, 0, 0],
  strain: [30, -0.02, -24, 30, 18, 0.9, 0, 0, 1, 0, 0],
  scared: [-20, 0.07, -64, 64, -5, 0.55, 0, 0, 1, 0, 0],
  scream: [-17, 0.09, -68, 68, -6, 0.45, 1, 0, 0, 0, 0.115],
  happy:  [-4, 0.05, -50, 30, 0, 1.2, 0, 1, 0, 0, 0],
  dizzy:  [-14, 0.04, -32, 40, -8, 0.6, 0.5, 0, 0, 0.5, 0.07],
  tired:  [-18, 0.02, -14, 42, -8, 1.0, 0.45, 0, 0, 0.4, 0.06],
};

export class RoachView {
  constructor(gltf) {
    this.root = gltf.scene; this.root.scale.setScalar(SCALE);
    this.pivot = new THREE.Group(); this.pivot.add(this.root);       // наклоны и сплющивание
    this.obj = new THREE.Group(); this.obj.add(this.pivot);
    const mats = makeRoachMaterials(); this.mats = mats;
    this.b = {}; this.morph = [];
    this.root.traverse((o) => {
      if (o.isBone) this.b[o.name] = o;
      if (o.isSkinnedMesh) {
        const k = o.name.replace('roach_', ''); o.material = mats[k]; o.frustumCulled = false;
        o.castShadow = k === 'skin' || k === 'wings'; o.receiveShadow = k !== 'membrane' && k !== 'mouth';
        if (o.morphTargetInfluences) this.morph.push(o);
        if (k === 'membrane') o.renderOrder = 20;
      }
    });
    this.mixer = new THREE.AnimationMixer(this.root);
    this.act = {}; for (const c of gltf.animations) this.act[c.name] = this.mixer.clipAction(c);
    this.cur = null; this.face = 'grin'; this.f = [...FACES.grin];
    this.blink = 0; this.blinkT = 2; this.look = new THREE.Vector2(); this.lookT = new THREE.Vector2(); this.t = 0;
    this.ant = { L: new Float32Array(14), R: new Float32Array(14) };
    this.sway = 0; this.push = 0; this.lean = 0; this.wind = 1; this.squash = 1; this.squashV = 0;
    this.browY = this.b.browL.position.y; this.rest = { L: this.b.browL.position.clone(), R: this.b.browR.position.clone() };
  }

  play(name, fade = 0.12, { once = false, speed = 1, from = 0 } = {}) {
    if (this.cur === name && !once) { this.act[name].timeScale = speed; return; }
    const n = this.act[name], p = this.act[this.cur];
    const ph = p && ['run', 'sprint', 'sticky', 'slip', 'teeter'].includes(name) && ['run', 'sprint', 'sticky', 'slip', 'teeter'].includes(this.cur) ? p.time / p.getClip().duration : null;
    n.reset(); n.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); n.clampWhenFinished = once; n.timeScale = speed; n.setEffectiveWeight(1); n.play();
    n.time = ph !== null ? ph * n.getClip().duration : from;
    if (p && p !== n) { if (fade > 0) n.crossFadeFrom(p, fade, false); else p.stop(); }
    this.cur = name;
  }

  bump(k) { this.squashV += k; }

  /** ctx: { wind: -1..1 экранный, vx: боковая скорость, vy, look: Vector2 } */
  update(dt, ctx) {
    this.t += dt; const t = this.t, b = this.b;
    this.mixer.update(dt);
    // --- мимика
    const F = FACES[this.face] || FACES.grin, k = 1 - Math.exp(-dt * 16);
    for (let i = 0; i < F.length; i++) this.f[i] += (F[i] - this.f[i]) * k;
    const f = this.f;
    this.blinkT -= dt; if (this.blinkT < 0) { this.blink = 1; this.blinkT = 1.6 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt * 7);
    const bl = this.face === 'scream' || this.face === 'dizzy' ? 0 : Math.sin(Math.min(1, this.blink) * Math.PI);
    this.look.lerp(ctx.look || this.lookT, 1 - Math.exp(-dt * 9));
    const dz = this.face === 'dizzy';
    for (const [s, m] of [['L', 1], ['R', -1]]) {
      b['lidUp' + s].rotation.set((f[2] + (8 - f[2]) * bl) * D, 0, m * f[4] * D);
      b['lidLo' + s].rotation.set((f[3] + (4 - f[3]) * bl) * D, 0, 0);
      const br = b['brow' + s]; br.rotation.set(0, m * 8 * D, m * (f[0] + 2.5 * Math.sin(t * 2.1 + m)) * D);
      br.position.copy(this.rest[s]); br.position.y += f[1] - bl * 0.02;
      const e = b['eye' + s];
      if (dz) e.rotation.set(Math.sin(t * 11) * 0.45, Math.cos(t * 11 * m) * 0.45 * m, 0);
      else e.rotation.set(-this.look.y, this.look.x - m * 0.05, 0);
    }
    for (const o of this.morph) for (let i = 0; i < 4; i++) o.morphTargetInfluences[i] = f[6 + i];
    roachU.uGap.value = f[10]; roachU.uPupil.value = f[5]; roachU.uTime.value = t;
    // --- усы: цепочка с запаздыванием, сдуваются ветром
    this.wind += ((ctx.wind > 0.12 ? -1 : 1) * (1 + Math.abs(ctx.wind)) - this.wind) * Math.min(1, dt * 5);
    this.sway += (ctx.vx - this.sway) * Math.min(1, dt * 9); this.push += ((ctx.vy || 0) - this.push) * Math.min(1, dt * 11);
    const sp = ctx.speed || 0;
    for (const [s, m] of [['L', 1], ['R', -1]]) {
      const a = this.ant[s];
      for (let i = 0; i < 7; i++) {
        const w = this.wind, fl = Math.sin(t * (7 + sp * 5) - i * 0.85 + m) * (0.03 + 0.028 * sp) * (0.4 + i * 0.2);
        const tz = (i === 0 ? w * 0.18 - m * 0.10 : w * (0.17 + 0.035 * i)) + fl + this.sway * 0.10 * (i ? 0.7 : 0.4);
        const tx = (i === 0 ? -0.12 : -0.10 - 0.05 * sp) - this.push * 0.028 + fl * 0.6;
        const kk = 1 - Math.exp(-dt * (22 - i * 2.2));
        a[i * 2] += (tx - a[i * 2]) * kk; a[i * 2 + 1] += (tz - a[i * 2 + 1]) * kk;
        b['ant' + s + i].rotation.set(a[i * 2], 0, a[i * 2 + 1]);
      }
    }
    // --- пружина сплющивания
    this.squashV += ((1 - this.squash) * 260 - this.squashV * 15) * dt; this.squash = THREE.MathUtils.clamp(this.squash + this.squashV * dt, 0.55, 1.35);
    const q = this.squash; this.pivot.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
  }
}
