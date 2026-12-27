// Procedural feline locomotion. No clips: every frame is solved from footfall timing, spine flexion,
// shoulder-blade slide, limb IK on the real bark, a spring tail that counters the lean, and a gaze-stabilised head.
import * as THREE from 'three';
import { clamp, lerp, smooth, noise1, TAU } from './core.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const UP = V(0, 1, 0), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const m4 = new THREE.Matrix4(), t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), t6 = V(), q1 = Q(), q2 = Q(), q3 = Q();
/** orientation whose +z is f and +y is as close to u as possible */
export function look(f, u, o) { t1.copy(f).normalize(); t2.crossVectors(u, t1); if (t2.lengthSq() < 1e-8) t2.set(1, 0, 0); t2.normalize(); t3.crossVectors(t1, t2); m4.makeBasis(t2, t3, t1); return o.setFromRotationMatrix(m4); }
const rx = (q, a) => q.multiply(q3.setFromAxisAngle(X, a)), ry = (q, a) => q.multiply(q3.setFromAxisAngle(Y, a)), rz = (q, a) => q.multiply(q3.setFromAxisAngle(Z, a));
const ease = u => u * u * (3 - 2 * u);
const ex = (k, dt) => 1 - Math.exp(-k * dt);

// phase of footfall for [LH, LF, RH, RF], duty factor
export const GAITS = {
  walk:   { off: [0, .25, .5, .75], duty: .66, lift: .032, bob: .0035, f2: 2, flex: .025, roll: .05, sway: .007 },
  trot:   { off: [0, .47, .5, .97], duty: .50, lift: .045, bob: .0085, f2: 2, flex: .045, roll: .03, sway: .004 },
  gallop: { off: [0, .52, .10, .64], duty: .34, lift: .065, bob: .026, f2: 1, flex: .40, roll: .02, sway: .002 },
  climb:  { off: [0, .46, .11, .57], duty: .60, lift: .042, bob: .013, f2: 1, flex: .40, roll: .07, sway: .009 },
  scale:  { off: [0, .50, .50, 1.0], duty: .70, lift: .032, bob: .005, f2: 2, flex: .05, roll: .10, sway: .014 },
};
class Leg {
  constructor(i, side, front) { this.i = i; this.side = side; this.front = front; this.pos = V(); this.n = V(0, 1, 0); this.f = V(0, 0, 1); this.from = V(); this.to = V(); this.nFrom = V(0, 1, 0); this.nTo = V(0, 1, 0); this.u = 1; this.dur = .2; this.swing = false; this.att = null; this.phase = 0; this.roll = 0; this.toe = 0; this.home = V(); this.lift = .03; this.load = 1; this.free = 0; this.slip = 0; this.stepT = 0; }
}

export class Rig {
  constructor(cat) {
    this.cat = cat; const d = cat.d, def = this.def = cat.def; this.B = d.bones; const id = this.id = {}; d.bones.forEach((b, i) => id[b.n] = i); const n = d.bones.length; this.S = d.scale;
    this.h = d.bones.map(b => V(...b.h)); this.t = d.bones.map(b => V(...b.t)); this.par = d.bones.map(b => b.p); this.P = d.bones.map(() => V()); this.R = d.bones.map(() => Q()); this.off = this.h.map((h, i) => this.par[i] < 0 ? V() : h.clone().sub(this.h[this.par[i]]));
    const H = k => this.h[id[k]]; this.yc = H('chest').y; this.zc = H('chest').z; this.yh = H('hips').y; this.zh = H('hips').z; this.zF = H('ftoeL').z - .008; this.zR = H('htoeL').z; this.L = this.zF - this.zR; this.wF = H('ftoeL').x; this.wR = H('htoeL').x;
    this.legs = [new Leg(0, 1, false), new Leg(1, 1, true), new Leg(2, -1, false), new Leg(3, -1, true)];
    for (const l of this.legs) { const s = l.side > 0 ? 'L' : 'R', nm = l.front ? ['humer', 'radius', 'mcarp', 'ftoe'] : ['femur', 'tibia', 'mtars', 'htoe']; l.b = nm.map(k => id[k + s]); if (l.front) l.sc = id['scap' + s]; const [a, b, c, e] = l.b, ha = this.h[a], hb = this.h[b], hc = this.h[c], he = this.h[e]; l.l1 = ha.distanceTo(hb); l.l2 = hb.distanceTo(hc); l.d1 = hb.clone().sub(ha).normalize(); l.d2 = hc.clone().sub(hb).normalize(); l.pn = l.d1.clone().cross(l.d2).normalize(); l.i1 = this.basis(l.d1, l.pn, Q()).invert(); l.i2 = this.basis(l.d2, l.pn, Q()).invert(); l.ank = hc.clone().sub(he); l.sole = he.y; l.rootH = l.front ? H('humerL').y : H('femurL').y; }
    this.spine = ['spine1', 'spine2', 'spine3'].map(k => id[k]); this.tail = [...Array(10).keys()].map(i => id['tail' + i]); this.tp = [...Array(11)].map(() => V()); this.tv = [...Array(11)].map(() => V()); this.tl = this.tail.map(i => this.h[i].distanceTo(this.t[i]));
    this.F = { p: V(), n: V(0, 1, 0), t: V(0, 0, 1) }; this.H = { p: V(), n: V(0, 1, 0), t: V(0, 0, 1) }; this.phase = Math.random(); this.g = { ...GAITS.walk, off: [...GAITS.walk.off] }; this.gname = 'walk';
    this.gaze = V(0, 0, 1); this.gazeT = V(0, 0, 1); this.gv = V(); this.saccT = 0; this.sacc = V(0, 0, 1); this.blinkT = 1 + Math.random() * 3; this.blink = 0; this.lid = 1; this.pup = .3; this.ear = [{ y: 0, p: 0, f: 0 }, { y: 0, p: 0, f: 0 }]; this.jaw = 0; this.jawT = 0; this.br = Math.random() * 6;
    this.mid = V(); this.duck = V(); this.drop = V(); this.dropR = V(); this.squash = 0; this.sqV = 0; this.sh = 0; this.shV = 0; this.coilW = 0; this.acS = 0; this.jog = 0; this.jgV = 0; this.chatT = 0; this.crouch = 0; this.sit = 0; this.sitP = 0; this.sitC = 0; this.gapH = 0; this.stretch = 0; this.lean = 0; this.leanV = 0; this.claw = 0; this.hangW = 0; this.airW = 0; this.t0 = Math.random() * 100; this.idle = { k: 'look', t: 0, d: 3 }; this.still = 0; this.speedS = 0; this.turn = 0; this.pend = V(); this.pv = V(); this.first = true; this.steps = []; this.wig = 0; this.puff = 0; this.kick = 0; this.meow = 0; this.shake = 0; this.headP = V(); this.nosePos = V(); this.righted = 1; this.rollA = 0; this.groomW = 0; this.pitchA = 0;
  }
  basis(d, n, o) { t1.copy(d).normalize(); t2.copy(n).addScaledVector(t1, -n.dot(t1)).normalize(); t3.crossVectors(t1, t2); m4.makeBasis(t1, t2, t3); return o.setFromRotationMatrix(m4); }
  land(v) { this.sqV -= clamp(v * .46, .18, 2.0); this.late = { t: .060, v: clamp(v * .50, .18, 2.2) }; for (const e of this.ear) e.f = -.8; }
  bump(v) { this.sqV -= v; }

  /** st: { mode, F, H, v, crouch, lean, look, prey, r, steep, claw, wind, air, hang, idle, ground } ; env: surface queries */
  update(dt, st, env) {
    const S = this.S, def = this.def, T = this.t0 += dt, _ft = this.freeT = (this.freeT || 0) + 1, k22 = this.first ? 1 : ex(st.mode === 'air' ? 30 : st.ease > 0 ? 9 : 20, dt), k12 = this.first ? 1 : ex(11, dt), surf = st.mode === 'surf', hang = st.mode === 'hang', air = st.mode === 'air';
    for (const [a, b] of [[this.F, st.F], [this.H, st.H]]) { a.p.lerp(b.p, k22); a.n.lerp(b.n, k12).normalize(); a.t.lerp(b.t, k12); a.t.addScaledVector(a.n, -a.t.dot(a.n)).normalize(); }
    const F = this.F, H = this.H, v = st.v || 0, av = Math.abs(v); this.speedS += (av - this.speedS) * ex(8, dt); this.still = surf && av < .03 ? this.still + dt : 0;
    this.crouch += (clamp(st.crouch || 0) - this.crouch) * ex(7, dt); this.airW += ((air ? 1 : 0) - this.airW) * ex(air ? 26 : 16, dt); this.hangW += ((hang ? 1 - (st.hang.up || 0) : 0) - this.hangW) * ex(hang ? 16 : 10, dt); this.claw += (clamp(st.claw || 0) - this.claw) * ex(14, dt);
    const lt = clamp(st.lean || 0, -1.6, 1.6); this.leanV += ((lt - this.lean) * 160 - this.leanV * 20) * dt; this.lean += this.leanV * dt;
    this.sqV += (-this.squash * 210 - this.sqV * 19) * dt; this.squash += this.sqV * dt; this.squash = clamp(this.squash, -.085, .03); if (this.late && (this.late.t -= dt) <= 0) { this.shV -= this.late.v; this.late = null; } /* the forehand lands first, the hips come down behind it and run on a little */ this.shV += (-this.sh * 170 - this.shV * 15) * dt; this.sh = clamp(this.sh + this.shV * dt, -.10, .03); { const ac = clamp((v - (this.v0 ?? v)) / Math.max(dt, .004), -14, 14); this.v0 = v; this.acS += (ac - this.acS) * ex(14, dt); this.jgV += (this.acS * .9 - this.jog * 130 - this.jgV * lerp(17, 7.5, def.loose)) * dt; this.jog = surf ? clamp(this.jog + this.jgV * dt, -.09, .09) : 0; } /* the body runs on when the paws stop, and hangs back when they start */ const cw = this.coilW += ((st.coil ? 1 : 0) - this.coilW) * ex(st.coil ? 26 : 13, dt);
    this.behaviour(dt, st);
    const want = surf ? st.steep > .55 ? (av > .8 ? 'climb' : 'scale') : av > 1.95 ? 'gallop' : av > .82 ? 'trot' : 'walk' : 'walk'; this.gname = this.want = want; const gt = GAITS[want], g = this.g, kg = ex(6, dt); for (const k of ['duty', 'lift', 'bob', 'flex', 'roll', 'sway']) g[k] += (gt[k] - g[k]) * kg; g.f2 = gt.f2; for (let i = 0; i < 4; i++) { let dlt = gt.off[i] - g.off[i]; dlt -= Math.round(dlt); g.off[i] += dlt * kg; }
    const stride = S * ({ walk: .27 + .24 * av, trot: .36 + .22 * av, gallop: .52 + .24 * av, climb: .30 + .13 * av, scale: .20 + .20 * av }[want]) / def.cadence, freq = av > .02 ? Math.min(av / stride, 4.6) : 0, sg = v < 0 ? -1 : 1; this.phase = (this.phase + freq * dt * sg + 1) % 1; this.freq = freq; this.stride = stride;

    // ---- trunk of the body
    const ph = this.phase * TAU, A = smooth(.02, .35, av) * (surf ? 1 : 0), sit = this.sit, str = this.stretch, cr = this.crouch * (1 - sit), stp = this.stp = lerp(this.stp || 0, surf && st.steep > .55 ? 1 : 0, ex(8, dt)), hk = (1 - .40 * cr * (1 - stp)) * (1 - def.sneak * A) * (1 - .06 * smooth(.6, 2.2, av)), hug = this.want === 'climb' ? 1 : .35; const lat = t6.crossVectors(F.n, F.t).normalize().clone(), latH = V().crossVectors(H.n, H.t).normalize();
    const bobC = g.bob * S * def.bounce * A * (g.f2 === 2 ? Math.cos(2 * ph + 1.0) : Math.sin(ph + .9)), bobH = g.bob * S * def.bounce * A * (g.f2 === 2 ? Math.cos(2 * ph + 2.4) : Math.sin(ph + 2.5)), sway = g.sway * S * A * def.roll * Math.sin(ph), breathe = Math.sin(this.br) * .0011 * S; const wob = surf ? Math.abs(this.lean) : 0;
    const wig = this.wig * Math.sin(T * 15) * .011 * S; const jg = this.jog * (.4 + .6 * def.loose) * (1 - stp), lshift = this.lean * .040 * S, surge = .026 * S * stp * A * hug * sg; /* the hind legs drive in pulses, the claws hold in between */
    const Ct = V().copy(F.p).addScaledVector(F.n, lerp(this.yc * lerp(hk, 1.10, sit) * lerp(1, .52, str), .074 * S, stp) + bobC + this.squash * S * .85 - .030 * S * cw * (1 - stp * .6) + jg * .16 * S + breathe).addScaledVector(F.t, this.zc - this.zF - .006 * S * sit - .035 * S * str + .012 * S * cr).addScaledVector(lat, sway + lshift).addScaledVector(F.t, surge * Math.sin(ph - 1.35) - .034 * S * cw - jg * .34 * S).add(this.drop);
    const Ht = V().copy(H.p).addScaledVector(H.n, lerp(this.yh * lerp(hk, .31, sit) * lerp(1, 1.06, str), .079 * S, stp) + bobH + this.sh * S - .062 * S * cw * (1 - stp * .75) - jg * .26 * S - .012 * S * this.wig).addScaledVector(H.t, this.zh - this.zR + .128 * S * sit).addScaledVector(latH, -sway * .9 + lshift * .8 + wig).addScaledVector(H.t, surge * Math.sin(ph - 1.85) - .016 * S * cw - jg * .34 * S - this.sh * .42 * S).add(this.dropR);
    const a = V().subVectors(Ct, Ht), up = V().addVectors(F.n, H.n).normalize(); if (up.lengthSq() < .1) up.copy(F.n); const QB = look(a, up, Q()), qF = look(F.t, F.n, Q()), qH = look(H.t, H.n, Q());
    const flex = g.flex * A * (g.f2 === 1 ? Math.sin(ph + lerp(2.7, 1.95, stp)) : Math.sin(2 * ph) * .5) + .10 * cr - .30 * str + .50 * sit + clamp(-this.squash * 3 - this.sh * 2, -.1, .42) + .26 * cw; const roll = -this.lean * .55 + g.roll * A * Math.sin(ph + .4);
    const QHp = QB.clone().slerp(qH, .42 * (1 - sit)), QCh = QB.clone().slerp(qF, .42 * (1 - sit * .7));
    if (this.airW > .001 || air) this.airBody(dt, st, Ct, Ht, QHp, QCh); else { this.rollA = 0; this.rollT = 9; this.righted = 1; }
    if (this.hangW > .001) this.hangBody(dt, st, Ct, Ht, QHp, QCh);
    rz(QHp, roll - (this.wig ? wig * 6 : 0)); rz(QCh, roll * .8); ry(QHp, g.roll * A * Math.sin(ph) * 1.3 + this.turn * -.25); ry(QCh, this.turn * .3); rx(QHp, -flex); rx(QCh, flex * .85);
    if (surf && env.clearOf) { env.clearOf(Ct, .066 * S); env.clearOf(Ht, .070 * S); }
    this.place(Ht, Ct, QHp, QCh);
    if (env.clearOf && env.solid.length) { // the back never sinks into a fork: shove the ends, then the middle
      for (let i = 0; i < 2; i++) { t6.copy(this.P[this.id.hips]); env.clearOf(this.P[this.id.hips], .062 * S); Ht.add(this.P[this.id.hips]).sub(t6); t6.copy(this.P[this.id.chest]); env.clearOf(this.P[this.id.chest], .060 * S); Ct.add(this.P[this.id.chest]).sub(t6); this.place(Ht, Ct, QHp, QCh); }
      t6.copy(this.P[this.id.spine2]); env.clearOf(t6, .056 * S); t6.sub(this.P[this.id.spine2]).clampLength(0, .06 * S); this.mid.lerp(t6, ex(22, dt)); } else this.mid.multiplyScalar(1 - ex(12, dt));
    if (this.mid.lengthSq() > 1e-8) { const sp = this.spine; this.P[sp[0]].addScaledVector(this.mid, .75); this.P[sp[1]].add(this.mid); this.P[sp[2]].addScaledVector(this.mid, .8); }
    const id = this.id, P = this.P, R = this.R, chest = id.chest;

    this.footwork(dt, st, env, freq, v);
    for (const l of this.legs) l.front ? this.foreLeg(l, st) : this.hindLeg(l, st);
    // legs that cannot reach pull the body towards the paw
    const pull = (o, fr) => { t4.set(0, 0, 0); for (const l of this.legs) if (l.front === fr && !l.swing && l.over > 0 && surf) t4.addScaledVector(l.pull, l.over * .55); o.lerp(t4.add(o).multiplyScalar(.93), ex(30, dt)); const cap = lerp(.07, .022, smooth(1.4, 2.6, av) * (1 - stp)) * S; if (o.length() > cap) o.setLength(cap); }; pull(this.drop, true); pull(this.dropR, false);
    this.headNeck(dt, st, env); this.tailSim(dt, st, env, A);
    this.br += dt * (2.2 + 5 * this.speedS + (st.fear || 0) * 5); const C = this.cat; C.S.uBreath.value = Math.sin(this.br) * (.6 + .5 * Math.min(1, this.speedS)); C.S.uClaw.value = clamp(this.claw * .95 + this.hangW, 0, 1);
    this.write(); C.upload(dt); this.first = false;
  }
  place(Ht, Ct, QHp, QCh) { // spine chain between pelvis and chest, error shared by both ends
    const { P, R, off, id } = this, sp = this.spine; P[0].copy(Ht); R[0].copy(QHp); let p = 0; for (let i = 0; i < 3; i++) { const b = sp[i]; R[b].copy(QHp).slerp(QCh, (i + 1) / 4); P[b].copy(off[b]).applyQuaternion(R[p]).add(P[p]); p = b; } const c = id.chest; R[c].copy(QCh); P[c].copy(off[c]).applyQuaternion(R[p]).add(P[p]); t4.subVectors(Ct, P[c]).multiplyScalar(.5); for (const b of [0, ...sp, c]) P[b].add(t4);
  }

  // ------------------------------------------------------------ paws
  footwork(dt, st, env, freq, v) {
    const S = this.S, F = this.F, H = this.H, g = this.g, surf = st.mode === 'surf', hang = st.mode === 'hang', sit = this.sit, sitP = this.sitP, id = this.id, r = st.r ?? 9, av = Math.abs(v); this.steps.length = 0; let gapH = 0;
    const stance = freq > 0 ? g.duty / freq : 1, sw = freq > 0 ? clamp((1 - g.duty) / freq, .085, .30) : .20; let busy = 0; for (const l of this.legs) if (l.swing) busy++;
    for (const l of this.legs) {
      const fr = l.front, A = fr ? F : H; // home of this paw on the support surface
      const w0 = (fr ? this.wF : this.wR) * lerp(1, this.def.track, smooth(.05, .4, av)) * (1 - .25 * smooth(1.2, 2.6, av)) * (fr ? 1 - .22 * sit : 1 + .42 * sitP), stp = this.stp, w = Math.min(lerp(w0 * (1 + .25 * this.crouch), (fr ? .064 : .060) * S, stp), Math.max(r * lerp(.72, .80, stp), .006 * S)), lat = t4.crossVectors(A.n, A.t).normalize();
      const reach = (fr ? -.030 * S * sit + .115 * S * this.stretch + .012 * S : .168 * S * sitP) + stp * (fr ? .060 : -.058) * S - (fr ? 0 : (.015 * this.crouch + .030 * (1 - stp) * (1 - sitP) * (1 - .5 * this.crouch)) * S) + (fr ? .02 * S * this.crouch : 0);
      l.home.copy(A.p).addScaledVector(lat, l.side * w).addScaledVector(A.t, reach);
      if (hang && fr) { const hg = st.hang; l.home.copy(F.p).addScaledVector(hg.t, l.side * hg.sg * .036 * S); }
      const grounded = surf || (hang && fr) || (hang && (st.hang.up || 0) > .45);
      if (!grounded) { l.swing = false; l.att = null; l.free += dt; continue; }
      if (l.free > 0) { l.free = 0; this.startStep(l, env, .075, 0, v, A, true); }
      const p0 = l.phase; l.phase = (this.phase - g.off[l.i] + 2) % 1; const lift = freq > 0 && !l.swing && (v >= 0 ? p0 <= g.duty && l.phase > g.duty : p0 >= g.duty && l.phase < g.duty && p0 - l.phase < .5 && false || (v < 0 && p0 > 1 - (1 - g.duty) && l.phase <= g.duty));
      if (!l.swing) {
        if (l.att) env.world(l.att, l.pos, l.n); const dd = l.pos.distanceTo(l.home); if (!fr) gapH = Math.max(gapH, dd);
        const far = dd > (av > .05 ? stance * av * .75 + .055 * S : lerp(.030, .05, l.i / 4) * S); l.stepT += dt; const partner = this.legs[(l.i + 2) % 4], diag = this.legs[l.i ^ 1];
        if (lift) this.startStep(l, env, sw, stance, v, A); else if ((dd > .30 * S || l.over > .022 * S && busy < 2) && l.stepT > .09) { this.startStep(l, env, .10, av > .05 ? stance * .6 : 0, v, A); busy++; } else if (far && (av > .05 ? dd > .13 * S || l.stepT > stance * 1.4 : !partner.swing && !diag.swing && busy < 2)) { this.startStep(l, env, av > .05 ? sw * .8 : dd > .12 * S ? .14 : .21, av > .05 ? stance : 0, v, A); busy++; }
      }
      if (l.swing) {
        if (!fr) gapH = Math.max(gapH, l.pos.distanceTo(l.home)); l.u += dt / l.dur; const rem = Math.max(0, 1 - l.u) * l.dur; if (l.u < .85) this.aim(l, env, rem + stance * .5 * (l.ahead ? 1 : 0), v, A); const u = ease(clamp(l.u)), arc = Math.sin(Math.PI * Math.pow(clamp(l.u), .85));
        l.n.copy(l.nFrom).lerp(l.nTo, u).normalize(); l.pos.copy(l.from).lerp(l.to, u).addScaledVector(l.n, arc * l.lift); l.sw = arc;
        if (l.u >= 1) { l.swing = false; l.pos.copy(l.to); l.n.copy(l.nTo); l.att = env.attach(l.pos, l.n); l.stepT = 0; l.sw = 0; this.steps.push({ p: l.pos.clone(), n: l.n.clone(), front: fr, tree: l.att && l.att.k >= 0, v: av }); }
      } else l.sw = 0;
    }
    this.gapH = gapH;
  }
  startStep(l, env, dur, stance, v, A) { l.from.copy(l.pos); l.nFrom.copy(l.n); l.dur = dur; l.u = 0; l.swing = true; l.ahead = stance > 0; l.lift = Math.min(this.g.lift, .012 + l.pos.distanceTo(l.home) * .45 + (stance ? .03 : 0)) * this.S * (1 - .35 * this.crouch); this.aim(l, env, dur + stance * .5, v, A); }
  aim(l, env, lead, v, A) { l.to.copy(l.home).addScaledVector(A.t, clamp(v * lead, -.30, .30) * (l.ahead ? 1 : .3)); l.nTo.copy(A.n); env.project(l.to, l.nTo, A.n); if (l.nTo.dot(A.n) < .1) l.nTo.lerp(A.n, .5).normalize(); }

  solve(l, root, ank, pole) { // two bones to an ankle, knee or elbow swung towards the pole
    const { l1, l2 } = l; t1.subVectors(ank, root); let D = t1.length(); const mx = (l1 + l2) * .994; l.over = Math.max(0, D - mx); (l.pull ||= V()).copy(t1).divideScalar(D || 1); const dir = t2.copy(l.pull); if (D > mx) D = mx; D = Math.max(D, Math.abs(l1 - l2) * 1.05); const ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca); t3.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize(); const knee = t4.copy(root).addScaledVector(dir, l1 * ca).addScaledVector(t3, l1 * sa), end = t5.copy(root).addScaledVector(dir, D);
    const d1 = (l.w1 ||= V()).subVectors(knee, root).normalize(), d2 = (l.w2 ||= V()).subVectors(end, knee).normalize(), pn = (l.w3 ||= V()).crossVectors(d1, d2); if (pn.lengthSq() < 1e-8) pn.crossVectors(d1, t3).negate(); pn.normalize(); const [b1, b2, b3] = l.b, P = this.P, R = this.R; P[b1].copy(root); P[b2].copy(knee); P[b3].copy(end); this.basis(d1, pn, R[b1]).multiply(l.i1); this.basis(d2, pn, R[b2]).multiply(l.i2);
  }
  pawFrame(l, body, o) { t4.copy(Z).applyQuaternion(body); t4.addScaledVector(l.n, -t4.dot(l.n)); if (t4.lengthSq() < .02) { t4.copy(Y).applyQuaternion(body).multiplyScalar(1); t4.addScaledVector(l.n, -t4.dot(l.n)); } l.f.copy(t4.normalize()); look(l.f, l.n, o); return ry(o, l.side * (l.front ? lerp(.10, -.16, this.stp) : lerp(.07, .20, this.stp))); }
  foreLeg(l, st) {
    const S = this.S, { P, R, h, off, id } = this, c = id.chest, sc = l.sc, [b1, , b3, b4] = l.b, f = t5.copy(Z).applyQuaternion(R[c]).clone(), dn = V().copy(Y).applyQuaternion(R[c]).negate();
    const sh0 = V().copy(off[sc]).applyQuaternion(R[c]).add(P[c]); if (l.free > 0 || l.ov) this.freePaw(l, st, R[c], sh0); t6.subVectors(l.pos, sh0); const fwd = t6.dot(f), dr = Math.max(.05, t6.dot(dn)), ang = Math.atan2(fwd - .046 * S, dr), load = l.swing || l.free > 0 ? 0 : 1; l.load += (load - l.load) * .25;
    // shoulder blade: rocks with the stride and rides up over the withers under load
    R[sc].copy(R[c]); rx(R[sc], -ang * .46 < 0 ? -.95 * Math.tanh(ang * .55 / .95) : Math.min(.42, -ang * .46)); const drop = this.yc / Math.max(.1, dr); P[sc].copy(sh0).addScaledVector(dn, -(.0035 + .011 * l.load * clamp(1.25 - dr / (this.yc * 1.0), 0, .9)) * S * (1 - this.sit * .7));
    const root = V().copy(off[b1]).applyQuaternion(R[sc]).add(P[sc]);
    const qp = this.pawFrame(l, R[c], q1).clone(); let roll = l.swing ? lerp(.45, -.10, clamp(l.u)) + 1.05 * l.sw : clamp(-(fwd - .055 * S) * 5.2 / (S), -.18, .85) * (1 - this.sit); if (l.free > 0 || l.ov) roll = l.rollT ?? .5; if (st.mode === 'surf' && st.steep > .55 && !l.swing) roll = lerp(roll, .10, .6); l.roll += (roll - l.roll) * (l.swing ? .6 : .35);
    const qm = qp.clone(); rx(qm, l.roll); R[b3].copy(qm); R[b4].copy(qp); rx(R[b4], l.swing || l.free > 0 ? l.roll * 1.25 : l.roll * .12);
    const J = V().copy(l.pos).addScaledVector(l.n, l.sole * .92 + (l.swing ? 0 : Math.max(0, l.roll) * .003 * S)); const ank = V().copy(l.ank).applyQuaternion(qm).add(J); const pole = V().copy(f).negate().addScaledVector(dn, -.15).addScaledVector(X.clone().applyQuaternion(R[c]), l.side * (.22 + .45 * this.crouch + .62 * this.stp)); if (l.ov) pole.lerp(t6.copy(UP).negate().addScaledVector(X.clone().applyQuaternion(R[c]), l.side * .55), clamp(this.groomW * 1.3)); /* washing: the elbow hangs, the forearm goes up to the face */ this.solve(l, root, ank, pole);
    P[b4].copy(this.off[b4]).applyQuaternion(qm).add(P[b3]);
  }
  hindLeg(l, st) {
    const S = this.S, { P, R, off } = this, [b1, , b3, b4] = l.b, f = V().copy(Z).applyQuaternion(R[0]), dn = V().copy(Y).applyQuaternion(R[0]).negate(), root = V().copy(off[b1]).applyQuaternion(R[0]).add(P[0]); if (l.free > 0 || l.ov) this.freePaw(l, st, R[0], root);
    t6.subVectors(l.pos, root); const fwd = t6.dot(f), qp = this.pawFrame(l, R[0], q1).clone(), dr = t6.dot(dn); let roll = l.swing ? lerp(.55, -.12, clamp(l.u)) + .55 * l.sw : clamp(-(fwd + .030 * S) * 4.6 / S + (.27 + .20 * smooth(.25, .08, st.r ?? 9)) * (1 - this.crouch) - clamp(this.H.t.y, -.45, .30) * (1 - this.stp), -.22, .95) + .15 * clamp(dr / this.yh - 1, -1, 1); roll = lerp(roll, -.88, this.sit * (l.swing ? .4 : 1)) - .30 * this.crouch * (1 - this.sit); if (l.free > 0 || l.ov) roll = l.rollT ?? .4; if (st.steep > .55 && !l.swing && st.mode === 'surf') roll = lerp(roll, .12, .6); l.roll += (roll - l.roll) * (l.swing ? .6 : .35);
    const qm = qp.clone(); rx(qm, l.roll); R[b3].copy(qm); R[b4].copy(qp); rx(R[b4], l.swing || l.free > 0 ? l.roll * 1.1 : l.roll * .10); const J = V().copy(l.pos).addScaledVector(l.n, l.sole * .92 + (l.swing ? 0 : Math.max(0, l.roll) * .004 * S)), ank = V().copy(l.ank).applyQuaternion(qm).add(J);
    const pole = V().copy(f).lerp(t6.copy(this.H.t).addScaledVector(this.H.n, .45), this.sit).addScaledVector(dn, .10 * (1 - this.sit)).addScaledVector(X.clone().applyQuaternion(R[0]), l.side * (.22 + .28 * this.crouch * (1 - this.stp) + .50 * this.stp)); this.solve(l, root, ank, pole); P[b4].copy(off[b4]).applyQuaternion(qm).add(P[b3]);
  }
  /** Paws that touch nothing: leaping, falling, dangling, washing. */
  freePaw(l, st, body, root) {
    const S = this.S, o = V(), a = st.air, T = this.t0, sd = l.side; let k = 16; l.rollT = .5; if (l.rt && this.freeT === l.ft) { t4.subVectors(root, l.rt); const push = !l.front && a && !a.fall && (a.t ?? 1) < .11 && l.pos.distanceTo(root) < .225 * S; /* hind paws stay on the bark until the legs are spent */ if (push) { l.ft = this.freeT + 1; l.rt.copy(root); return; } if (t4.lengthSq() < .09) l.pos.add(t4); } (l.rt ||= V()).copy(root); l.ft = this.freeT + 1; /* a paw in the air travels with the body */
    if (l.ov) { o.copy(l.ov); l.rollT = l.ovRoll ?? .9; k = 14; l.n.lerp(t4.copy(l.ovN || Y), .3).normalize(); }
    else {
      if (st.mode === 'hang') { const up = st.hang?.up || 0, c = T * 10.5 + (sd > 0 ? 0 : Math.PI * .9), kick = .55 + .45 * noise1(T * .9 + 3); o.set(sd * (.036 + .006 * Math.sin(c)), -.088 - .036 * Math.sin(c) * kick, lerp(-.105 + .088 * Math.cos(c) * kick, .055, up)); l.rollT = .55 + .5 * Math.sin(c + .6) * kick; }
      else if (a?.fall) { const c = T * 9.5 + l.i * 1.9, sp = 1 - .35 * clamp(a.near || 0); o.set(sd * (.068 + .018 * Math.sin(c)) * sp, -.125 - .022 * Math.cos(c * .9) - .04 * (a.near || 0), (l.front ? .055 : -.030) + .030 * Math.sin(c * 1.1)); l.rollT = .25; }
      else { const u = clamp(a?.u ?? .5); // leap: push off long, tuck, then reach with the forepaws
        if (l.front) { const tuck = smooth(0, .18, u) * (1 - smooth(.26, .52, u)), rch = smooth(.30, .62, u); o.set(sd * lerp(.030, .026, rch), lerp(-.075, -.105, rch) - .02 * (1 - tuck), lerp(.112, .168, rch) - .040 * tuck); l.rollT = .8 * tuck + .15 - .35 * rch; }
        else { const ext = 1 - smooth(.10, .42, u), rch = smooth(.72, 1, u); o.set(sd * .036, lerp(lerp(-.085, -.075, u), lerp(-.115, -.070, ext), Math.max(rch, ext)), lerp(.045, -.232, ext) + .045 * rch); l.rollT = lerp(-.15, 1.15, ext); } }
      o.multiplyScalar(S).applyQuaternion(body).add(root); t4.copy(Y).applyQuaternion(body); l.n.lerp(t4, .25).normalize();
    }
    l.pos.lerp(o, ex(k, this.dt || .016)); if (l.pos.distanceTo(o) > .25 * S) l.pos.lerp(o, .5);
  }
  airBody(dt, st, Ct, Ht, QHp, QCh) { // flight attitude, and the righting reflex: chest turns first, pelvis follows
    this.dt = dt; const a = st.air || { u: 1, vel: V() }, w = this.airW, F = this.F; const f = V().copy(F.t), c = V().copy(F.p).addScaledVector(UP, this.yc * .85); const q = look(f, UP, Q()), pitch = a.fall ? -.05 - .10 * Math.sin(this.t0 * 5) : clamp(-Math.atan2(a.vy ?? 0, .55 + Math.hypot(a.vel?.x || 0, a.vel?.z || 0)) * .85, -.80, .55); rx(q, pitch); if (a.roll !== undefined && a.fresh) { a.fresh = false; this.roll0 = a.roll; this.rollT = 0; } this.rollT = (this.rollT ?? 9) + dt; const rt = this.rollT, r0 = this.roll0 || 0; this.rollA = r0 * (1 + 24 * rt) * Math.exp(-7.6 * rt); this.rollB = r0 * (1 + 15 * rt) * Math.exp(-5.4 * rt); /* it tips over, then the chest snaps round and drags the pelvis after it */
    const qc = q.clone(), qh = q.clone(); rz(qc, this.rollA); rz(qh, this.rollB); const arch = a.fall ? .16 : lerp(lerp(-.36, -.16, clamp(a.u ?? .5)), .36, Math.sin(Math.PI * clamp(a.u ?? .5)) ** 1.5); rx(qh, -arch); rx(qc, arch * .7); const d = V().subVectors(Ct, Ht).length(), h2 = c.clone().addScaledVector(Z.clone().applyQuaternion(q), -d); Ct.lerp(c, w); Ht.lerp(h2, w); QCh.slerp(qc, w); QHp.slerp(qh, w);
  }
  hangBody(dt, st, Ct, Ht, QHp, QCh) { // dangling by the forepaws like a pendulum
    this.dt = dt; const S = this.S, w = this.hangW, hg = st.hang; if (!hg) return; const side = V().copy(hg.side); this.pv.addScaledVector(this.pend, -46 * dt).multiplyScalar(1 - 1.5 * dt).addScaledVector(st.wind || t1.set(0, 0, 0), dt * 1.2); this.pend.addScaledVector(this.pv, dt); if (this.pend.length() > .8) this.pend.setLength(.8);
    const dn = V(0, -1, 0).addScaledVector(this.pend, .55).normalize(), dn2 = V(0, -1, 0).addScaledVector(this.pend, 1.0).addScaledVector(side, -.10).normalize(), top = V().copy(this.F.p).addScaledVector(side, .040 * S); const c = top.clone().addScaledVector(dn, .182 * S), h2 = c.clone().addScaledVector(dn2, .212 * S), z = V().subVectors(c, h2), q = look(z, side, Q()); const qc = q.clone(), qh = q.clone(); rx(qh, .04 + .10 * Math.sin(this.t0 * 10.5)); rx(qc, -.06); ry(qh, .10 * Math.sin(this.t0 * 5.5)); Ct.lerp(c, w); Ht.lerp(h2, w); QCh.slerp(qc, w); QHp.slerp(qh, w);
  }

  // ------------------------------------------------------------ temperament: what the cat does when nobody asks
  behaviour(dt, st) {
    const def = this.def, I = this.idle, calm = st.mode === 'surf' && this.still > 1.2 && !st.prey?.near && (st.steep || 0) < .4 && this.crouch < .3 && Math.abs(this.lean) < .35; I.t += dt; let sit = 0, str = 0, groom = 0, jaw = 0, yawn = 0; const flat = (st.r ?? 9) > .045;
    if ((this.sulk || 0) > 0) { this.sulk -= dt; if (this.still > .25 && st.mode === 'surf' && !st.prey?.near) { const k = { ginger: 'scratch', siamese: 'meow', coon: 'slowblink', british: 'groom', exotic: 'sitstill', bobtail: 'tailflick', silver: 'meow' }[this.cat.key]; this.still = 4; I.k = k; I.t = 0; I.d = k === 'meow' ? 1.1 : 3; this.sulk = 0; if (k === 'meow') { this.meow = 1; st.say?.('meow'); } } }
    if (!calm) { if (I.k !== 'look') { I.k = 'look'; I.t = 0; I.d = 2; } }
    else if (I.t > I.d) { const l = def.idle; let k = l[Math.floor(Math.random() * l.length)]; if (k === I.k) k = 'look'; I.k = k; I.t = 0; I.d = { look: 2.6, groom: 5.5, meow: 1.1, stretch: 3.0, yawn: 2.2, tilt: 2.2, slowblink: 2.6, chatter: 1.4, tailflick: 2.2, sitstill: 5, scratch: 2.4 }[k] || 2; if (k === 'meow') { this.meow = 1; st.say?.('meow'); } if (k === 'chatter' && st.prey) st.say?.('chatter'); }
    if (st.idle) { if (I.k !== st.idle) { I.k = st.idle; I.t = 0; } I.d = 1e9; }
    if (st.meow) this.meow = 1; const u = I.t / Math.min(I.d, 6), env = Math.sin(Math.PI * clamp(u)); if ((calm || st.idle) && flat) { sit = this.still > def.sitT || ['groom', 'sitstill', 'slowblink', 'yawn', 'tilt', 'scratch'].includes(I.k) || st.idle === 'sit' ? 1 : 0; if (I.k === 'stretch') { str = smooth(0, .25, u) * (1 - smooth(.75, 1, u)); sit = 0; } if (I.k === 'groom') groom = smooth(.08, .2, u) * (1 - smooth(.88, 1, u)); if (st.idle === 'stand') sit = 0; }
    if (I.k === 'yawn' && calm) yawn = Math.pow(env, 1.4); if (st.idle === 'groom') groom = 1; this.sitP += (sit - this.sitP) * ex(9, dt); this.sitC = sit ? this.sitC + dt : 0; /* the hind paws walk in first, then the rump goes down behind them */ this.sit += (sit * Math.max(1 - smooth(.04, .11, this.gapH / this.S), smooth(.7, 1.1, this.sitC)) - this.sit) * ex(sit ? 4.6 : 7, dt); this.stretch += (str - this.stretch) * ex(5, dt); this.groomW += (groom - this.groomW) * ex(6, dt); this.wig += ((st.wiggle || 0) - this.wig) * ex(6, dt);
    this.meow = Math.max(0, this.meow - dt * 1.5); jaw = Math.max(Math.sin(Math.PI * this.meow) * .34, yawn * .62); if (st.prey?.near && this.still > .5 && def.idle.includes('chatter')) { this.chatT -= dt; if (this.chatT < 0) { this.chatT = 3.5 + Math.random() * 5; st.say?.('chatter'); } } if (st.prey?.near && this.still > .5 && def.idle.includes('chatter')) jaw = Math.max(jaw, .07 + .06 * Math.sin(this.t0 * 46) * (noise1(this.t0 * 1.3) > -.1 ? 1 : 0)); if ((st.fear || 0) > .6) jaw = Math.max(jaw, .20); this.proudW = (this.proudW || 0) + ((st.proud ? 1 : 0) - (this.proudW || 0)) * ex(6, dt); if (st.proud) jaw = .24; this.jaw += (jaw - this.jaw) * ex(24, dt); this.yawnW = yawn;
    // washing the face
    const l = this.legs[3], gw = this.groomW; if (gw > .02) { const c = this.t0 * 2.6, wipe = smooth(.45, .55, (I.t / 3.2) % 1), s = -1, hd = this.R[this.id.head], hp = this.P[this.id.head], cm = this.cat.d.hs; const lick = Math.sin(this.t0 * 9); const o = V(s * lerp(.6, 1.9 + .5 * Math.sin(c), wipe), lerp(-1.6 + .25 * lick, .7 + 1.7 * Math.cos(c), wipe), lerp(6.6, 5.2 - 1.6 * Math.cos(c), wipe)).multiplyScalar(cm).applyQuaternion(hd).add(hp); l.ov = (l.ov || l.pos.clone()).lerp(o, ex(10 * gw, dt)); l.ovRoll = lerp(.7, 1.5, wipe); l.ovN = V(0, .7, -.7).applyQuaternion(hd).normalize(); l.swing = false; l.att = null; this.lick = (1 - wipe) * gw * lick; } else { if (l.ov) { l.free = .01; l.ov = null; } this.lick = 0; }
  }
  headNeck(dt, st, env) {
    const { P, R, off, id, def } = this, ch = id.chest, T = this.t0, S = this.S, fwd = V().copy(Z).applyQuaternion(R[ch]), cup = V().copy(Y).applyQuaternion(R[ch]), I = this.idle;
    // where to look: prey first, otherwise glances around
    this.saccT -= dt; if (this.saccT < 0) { this.saccT = .7 + Math.random() * 2.6; const s = this.still > .4 ? 1 : .22; this.sacc.set((Math.random() - .5) * 1.9 * s, (Math.random() - .42) * .8 * s, 1).normalize(); if (Math.random() < .3) this.ear[Math.random() < .5 ? 0 : 1].f = (Math.random() - .3) * 1.1; }
    const lvl = V().copy(fwd); if (!(st.steep > .55)) { lvl.y *= .25 + .0 * this.sit; } lvl.normalize(); const base = look(lvl, UP.clone().lerp(cup, st.steep > .55 || this.hangW > .3 ? 1 : .15), Q()); const g = this.gazeT; let prey = 0; if (st.look) { g.subVectors(st.look, P[id.head]); const d = g.length(); g.divideScalar(d || 1); prey = 1; const c = g.dot(lvl); if (c < .1) { g.addScaledVector(lvl, .25 - c).normalize(); prey = .7; } if (this.still < .3 && this.speedS > .5) g.lerp(lvl, .45).normalize(); } else g.copy(this.sacc).applyQuaternion(base); if (this.hangW > .4) g.set(0, .75, 0).addScaledVector(st.hang?.side || fwd, -.6).normalize(); if (this.groomW > .1) g.lerp(t4.set(-.25, -.75, .75).applyQuaternion(base), this.groomW).normalize(); if (this.yawnW > .1) g.lerp(t4.set(0, .45, .9).applyQuaternion(base), this.yawnW).normalize(); if (this.stretch > .2) g.lerp(t4.set(0, .5, 1).applyQuaternion(base), this.stretch).normalize();
    if (this.hangW < .4) { t4.copy(g).applyQuaternion(q2.copy(base).invert()); const ym = lerp(1.2, .7, this.stp), up = lerp(.46 + .40 * this.sit + .5 * this.yawnW + .3 * this.stretch, .06, this.stp), y = Math.atan2(t4.x, t4.z), pt = Math.atan2(t4.y, Math.hypot(t4.x, t4.z)), y2 = ym * Math.tanh(y / ym), p2 = clamp(pt, -1.1, up * Math.tanh(Math.max(pt, 0) / up)) * (1 - .4 * smooth(1.6, 3, Math.abs(y))); g.set(Math.sin(y2) * Math.cos(p2), Math.sin(p2), Math.cos(y2) * Math.cos(p2)).applyQuaternion(base); }
    this.gv.addScaledVector(t4.subVectors(g, this.gaze), 130 * dt).multiplyScalar(Math.max(0, 1 - 17 * dt)); this.gaze.addScaledVector(this.gv, dt).normalize(); const gz = this.gaze; const ur = V().copy(UP).multiplyScalar(1 - gz.y * gz.y * .8).lerp(cup, st.steep > .55 || this.hangW > .3 ? .8 : .18).normalize();
    const qh = look(gz, ur, Q()); rx(qh, -.04 - .22 * (this.proudW || 0) - def.headUp * .35 + this.lick * .10 + (this.shake ? 0 : 0)); const tilt = I.k === 'tilt' && this.still > 1 ? .42 * Math.sin(Math.PI * clamp(I.t / I.d)) : def.tilt * noise1(T * .35 + 9) * (this.still > .5 ? 1 : .3); rz(qh, tilt - this.lean * .12); if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 1.6); rz(qh, Math.sin(T * 48) * .42 * Math.sin(Math.PI * this.shake)); }
    const a = 2 * Math.acos(clamp(Math.abs(qh.dot(R[ch])))); if (a > 1.55) qh.slerp(R[ch], 1 - 1.55 / a); R[id.head].copy(qh);
    const np = .55 * this.crouch * (1 - this.sit) + .10 * smooth(.8, 2.4, this.speedS) - def.headUp + .15 * this.airW - .20 * this.sit + .5 * this.groomW - .25 * this.hangW + .76 * this.stp * (1 - this.airW) * (1 - this.hangW); const n1 = id.neck1, n2 = id.neck2; R[n1].copy(R[ch]).slerp(qh, .30); rx(R[n1], np); R[n2].copy(R[ch]).slerp(qh, .66); rx(R[n2], np * .55); const nk = lerp(def.neck * (1 - .06 * this.sit), 1, Math.max(this.stp * .7, this.hangW, this.airW * .8)); P[n1].copy(off[n1]).multiplyScalar(lerp(1, nk, .5)).applyQuaternion(R[ch]).add(P[ch]); P[n2].copy(off[n2]).multiplyScalar(nk).applyQuaternion(R[n1]).add(P[n1]); P[id.head].copy(off[id.head]).multiplyScalar(nk).applyQuaternion(R[n2]).add(P[n2]); if (env.clearOf && st.mode !== 'air') { t6.copy(P[id.head]).addScaledVector(gz, .018 * S); t5.copy(t6); env.clearOf(t6, 4.4 * this.cat.d.hs); t6.sub(t5).clampLength(0, .07 * S); this.duck.lerp(t6, ex(18, dt)); } else this.duck.multiplyScalar(1 - ex(10, dt)); P[n1].addScaledVector(this.duck, .25); P[n2].addScaledVector(this.duck, .6); P[id.head].add(this.duck); this.headP.copy(P[id.head]);
    R[id.jaw].copy(qh); rx(R[id.jaw], this.jaw - .012); if (this.cat.S?.uGape) this.cat.S.uGape.value = this.jaw; P[id.jaw].copy(off[id.jaw]).applyQuaternion(qh).add(P[id.head]); this.nosePos.copy(this.t[id.head]).sub(this.h[id.head]).applyQuaternion(qh).add(P[id.head]);
    // ears: forward on prey, flat when scared, independent flicks
    const fear = clamp((st.fear || 0) + .5 * this.airW * (st.air?.fall ? 1 : .3) + Math.abs(this.lean) * .35), alert = prey ? 1 : .35; for (let i = 0; i < 2; i++) { const e = this.ear[i], sd = i ? -1 : 1, b = i ? id.earR : id.earL; e.f *= Math.exp(-7 * dt); const y = lerp(.12, -.16, alert) + fear * .95 + .12 * noise1(T * .5 + i * 7) + .35 * this.crouch * (prey ? 0 : 1) + this.yawnW * .7 + e.f; e.y += (y - e.y) * ex(16, dt); e.p += (-.05 * alert + fear * .55 + this.yawnW * .4 + this.groomW * (i ? .7 : .05) - e.p) * ex(16, dt); R[b].copy(qh); ry(R[b], sd * e.y); rx(R[b], -e.p); rz(R[b], -sd * e.p * .7); P[b].copy(off[b]).applyQuaternion(qh).add(P[id.head]); }
    // eyes
    this.blinkT -= dt; if (this.blinkT < 0) { this.blinkT = def.blink * (.5 + Math.random()); this.blink = 1; } this.blink = Math.max(0, this.blink - dt / .19); let slow = I.k === 'slowblink' && this.still > 1 ? Math.pow(Math.sin(Math.PI * clamp(I.t / I.d)), 1.3) * .85 : 0; const focus = prey * (this.still > .3 ? 1 : .4), open = clamp(1 - def.lid * (1.35 - .8 * focus) + .15 * fear - .10 * this.crouch * focus - slow - this.yawnW * 1.2 - this.groomW * .55, 0, 1.06); this.lid += (open - this.lid) * ex(12, dt); const bl = 1 - Math.sin(Math.PI * this.blink) * .98 * (this.blink > 0 ? 1 : 0), E = this.cat.eyeU; E.uLid.value.set(this.lid * bl, lerp(.62, .97, this.lid) * lerp(.45, 1, bl)); this.pup += (clamp(def.pupil + .34 * focus * (st.prey?.near ? 1 : .4) + .45 * fear + (st.dark || 0) * .3, .04, 1) - this.pup) * ex(4, dt); E.uPup.value = this.pup; t4.copy(g).applyQuaternion(q2.copy(qh).invert()); E.uLook.value.lerp(t5.set(clamp(t4.x, -.6, .6), clamp(t4.y, -.5, .5), 0), ex(22, dt));
  }
  tailSim(dt, st, env, A) {
    const { P, R, off, tail, tp, tv, tl, def, id } = this, T = this.t0, S = this.S, lean = this.lean, sit = this.sit, cr = this.crouch, air = this.airW, up = clamp(def.tail + .9 * (this.proudW || 0) - .8 * cr - air * .6 - smooth(.8, 2.2, this.speedS) * .45 - (st.steep > .55 ? .5 : 0)) * (1 - sit) * (1 - this.hangW), bal = clamp(Math.abs(lean) * 1.3, 0, 1), wind = st.wind; const swayA = (.10 + .10 * this.speedS) * Math.sin(this.phase * TAU + .8) * A * lerp(.5, 1, def.flow) + lerp(.22, .08, clamp(def.flow)) * Math.sin(T * 1.7 * def.flow + noise1(T * .3) * 2) + (this.idle.k === 'tailflick' ? .22 * Math.sin(T * 5) : 0), n = 10; let p = 0; P[tail[0]].copy(off[tail[0]]).applyQuaternion(R[0]).add(P[0]); if (!this.first) { t4.subVectors(P[tail[0]], tp[0]); if (t4.lengthSq() < .25) for (let i = 1; i <= n; i++) tp[i].addScaledVector(t4, .82 * Math.max(air, this.hangW)); } const q = R[0].clone(); tp[0].copy(P[tail[0]]);
    const spin = st.air?.fall ? 1 : 0; const twitch = (st.prey && this.still > .3 ? 1 : 0) * Math.max(0, Math.sin(T * 3.1)) * Math.sin(T * 13) * .22 * (.4 + cr); const sh = st.steep > .55 ? 1 : 0;
    const des = t6.copy(tp[0]).clone(), D = V(); for (let i = 0; i < n; i++) {
      const u = i / (n - 1); let px = 0, py = 0; const base = i < 3 ? 1 : 0;
      px += up * (i === 0 ? .55 : i < 4 ? .27 : lerp(.02, .15, (i - 4) / 5) * (.66 + .34 * Math.sin(T * .7 + 1))); px += (1 - up) * (1 - sit) * (i === 0 ? -.55 : i < 3 ? -.10 : i < 8 ? .135 : .17) * (1 - air) * (1 - .55 * cr) * (sh ? -.2 : 1); px += bal * (base ? .16 : .01); py += -lean * (base ? .30 : .13) * (1 + bal * .3); py += swayA * (.4 + u) * .55 + twitch * smooth(.55, 1, u); py += this.wig * .16 * Math.sin(T * 15 - i * .4);
      px += sit * (i === 0 ? -.10 : i < 2 ? .12 : 0); py += sit * (i < 1 ? .55 : .27); px += air * (spin ? .10 : base ? .22 : .02); py += spin * .33 * Math.sin(T * 14 - i * .55) + spin * (base ? .4 * Math.cos(T * 14) : 0);
      ry(q, py); rx(q, px); const b = tail[i]; if (i) P[b].copy(tp[i]); D.copy(this.t[b]).sub(this.h[b]).applyQuaternion(q); des.copy(tp[i]).add(D); const x = tp[i + 1], v = tv[i + 1], k = lerp(520, 150, u) * lerp(.55, 1, clamp(def.flow)); if (this.first || x.distanceTo(des) > .5) { x.copy(des); v.set(0, 0, 0); } v.addScaledVector(t4.subVectors(des, x), k * dt).multiplyScalar(Math.max(0, 1 - lerp(17, 9, u) * dt)); v.y -= .9 * dt * u; if (wind) v.addScaledVector(wind, dt * (.5 + 2.2 * u) * (def.coat === 2 ? 1.6 : 1)); let hit = false; x.addScaledVector(v, dt); if (i > 0 && !this.first) for (const c of this.hull ||= [['hips', 'spine2', .058], ['spine2', 'chest', .058], ['femurL', 'tibiaL', .046], ['femurR', 'tibiaR', .046], ['tibiaL', 'mtarsL', .030], ['tibiaR', 'mtarsR', .030]].map(([a, b, r]) => [id[a], id[b], r * (def.coat === 2 ? 1.25 : 1)]).filter(c => c[0] !== undefined && c[1] !== undefined)) { const a = P[c[0]], b1 = t5.subVectors(P[c[1]], a), h = clamp(t4.subVectors(x, a).dot(b1) / (b1.lengthSq() + 1e-9)); t4.copy(a).addScaledVector(b1, h); t5.subVectors(x, t4); const l = t5.length(), R0 = c[2] * S * smooth(0, 3, i); if (l < R0 && l > 1e-5) { hit = true; t5.divideScalar(l); x.addScaledVector(t5, R0 - l); const vn = v.dot(t5); if (vn < 0) v.addScaledVector(t5, -vn); } } if (i > 1 && i % 2 === 0) { const push = env.push?.(x, .011 * S); if (push) { hit = true; v.multiplyScalar(.8); } }
      // a tail bends in an even arc: one joint gives only so much unless something is in its way
      t4.subVectors(x, tp[i]).normalize(); t5.copy(D).normalize(); q1.setFromUnitVectors(t5, t4); const bend = t5.angleTo(t4), mx = hit ? .9 : lerp(.10, .24, u) * (1 + 1.6 * Math.max(air, this.hangW)); if (bend > mx) { q1.copy(q2.identity().slerp(q1, mx / bend)); t4.copy(t5).applyQuaternion(q1); v.multiplyScalar(.9); } x.copy(tp[i]).addScaledVector(t4, tl[i]); R[b].copy(q).premultiply(q1); q.premultiply(q2.identity().slerp(q1, .85)); }
    P[tail[0]].copy(tp[0]);
  }
  write() { // to skinning matrices
    const a = this.cat.bt; for (let i = 0; i < this.h.length; i++) { const q = this.R[i], p = this.P[i], h = this.h[i], x = q.x, y = q.y, z = q.z, w = q.w, o = i * 12; const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w), m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w), m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y); a[o] = m00; a[o + 1] = m01; a[o + 2] = m02; a[o + 3] = p.x - m00 * h.x - m01 * h.y - m02 * h.z; a[o + 4] = m10; a[o + 5] = m11; a[o + 6] = m12; a[o + 7] = p.y - m10 * h.x - m11 * h.y - m12 * h.z; a[o + 8] = m20; a[o + 9] = m21; a[o + 10] = m22; a[o + 11] = p.z - m20 * h.x - m21 * h.y - m22 * h.z; }
  }
}

/** Where paws, tail and camera meet the world: the live tree plus the ground. */
export class Surface {
  constructor(tree, gy) { this.tree = tree; this.gy = gy; this.segs = []; this.solid = []; this._g = V(); this._p = V(); }
  begin(c, r = .62) { this.tree.gather(c, r, this.segs); this.solid = this.segs.filter(k => this.tree.r[k] > .032); this.c = c; }
  project(p, n, hint) { // onto bark or soil, whichever is nearer
    const T = this.tree, dg = p.y - this.gy(p.x, p.z); let d = 9; if (this.segs.length) d = T.sdf(p, this.segs); if (d >= Math.abs(dg) || (dg < -.01 && d > 0)) { p.y -= dg; n.set(0, 1, 0); return 0; }
    if (hint && d > .02) { this._p.copy(p).addScaledVector(hint, -Math.min(d, .05)); if (T.sdf(this._p, this.segs) < d) p.copy(this._p); } T.project(p, this.segs, n, 3); const g = this.gy(p.x, p.z); if (p.y < g) p.y = g; return 1;
  }
  attach(p, n) { // remember the paw in the frame of the nearest piece of wood, so it rides the bending limb
    const T = this.tree, c = T.cur; let best = .09, k = -1; for (const s of this.segs) { const a = T.par[s]; const ia = a * 3, ib = s * 3, bx = c[ib] - c[ia], by = c[ib + 1] - c[ia + 1], bz = c[ib + 2] - c[ia + 2], px = p.x - c[ia], py = p.y - c[ia + 1], pz = p.z - c[ia + 2], t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9)), e = Math.hypot(px - bx * t, py - by * t, pz - bz * t) - T.r[a]; if (e < best) { best = e; k = t > .5 ? s : a; } }
    if (k < 0) return { k: -1, p: p.clone(), n: n.clone() }; const q = q1.fromArray(T.rot, k * 4).invert(); return { k, p: p.clone().sub(t4.fromArray(c, k * 3)).applyQuaternion(q), n: n.clone().applyQuaternion(q) };
  }
  world(a, p, n) { if (a.k < 0) { p.copy(a.p); return; } const T = this.tree; q1.fromArray(T.rot, a.k * 4); p.copy(a.p).applyQuaternion(q1).add(t4.fromArray(T.cur, a.k * 3)); n.copy(a.n).applyQuaternion(q1); }
  /** keep a body point out of trunks and limbs, ignoring twigs */
  clearOf(p, r) { const s = this.solid; if (!s.length) return; for (let i = 0; i < 3; i++) { const d = this.tree.sdf(p, s); if (d > r - .002) return; this.tree.grad(p, s, this._g); p.addScaledVector(this._g, r - d); } }
  push(p, r) { let hit = false; if (this.segs.length) { const d = this.tree.sdf(p, this.segs); if (d < r) { this.tree.grad(p, this.segs, this._g); p.addScaledVector(this._g, r - d); hit = true; } } const g = this.gy(p.x, p.z) + r; if (p.y < g) { p.y = g; hit = true; } return hit; }
}
