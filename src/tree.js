// Procedural climbable tree. The trunk and branches are a skeleton of nodes that bend under weight and wind
// and can snap; the same nodes drive the visible mesh, the leaves, and the distance field the cats walk on.
import * as THREE from 'three';
import { rng, noise1, noise3, clamp, lerp, smooth, TAU } from './core.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const _a = V(), _b = V(), _c = V(), _d = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

export const SPECIES = {
  plane:  { name: 'Plane tree', bark: 'bark_plane', barkScale: .95, leaf: 0, leafSize: .155, height: [8.2, 9.8], trunk: [.27, .34], limbs: [9, 11], limbLen: [2.6, 4.4], rise: .50, droop: .32, gnarl: .75, fork: [1, 2], sub: 6, twigs: 5, moss: .05, relief: .006, density: .85, pal: [[.33, .42, .10], [.62, .56, .13], [.72, .47, .12], [.48, .27, .10]], flare: .35 },
  oak:    { name: 'Oak', bark: 'bark_oak', barkScale: .85, leaf: 1, leafSize: .125, height: [7.2, 8.6], trunk: [.32, .40], limbs: [10, 13], limbLen: [2.5, 4.4], rise: .34, droop: .22, gnarl: 1.15, fork: [1, 2], sub: 8, twigs: 6, moss: .95, relief: .016, density: 1.25, pal: [[.20, .33, .07], [.36, .42, .08], [.70, .50, .08], [.55, .28, .08]], flare: .6 },
  lookout: { name: 'Old oak', bark: 'bark_oak', barkScale: .85, leaf: 1, leafSize: .115, height: [7.2, 7.2], trunk: [.36, .36], limbs: [10, 10], limbLen: [2.4, 3.8], rise: .40, droop: .26, gnarl: 1.1, fork: [1, 1], sub: 8, twigs: 6, moss: 1.15, relief: .016, density: 1.1, pal: [[.070, .150, .026], [.130, .220, .034], [.260, .330, .045], [.42, .36, .05]], flare: .6, stage: 1 },
  maple:  { name: 'Maple', bark: 'bark_fissure', barkScale: .9, leaf: 2, leafSize: .125, height: [7.6, 9.2], trunk: [.26, .33], limbs: [9, 12], limbLen: [2.2, 3.9], rise: .55, droop: .30, gnarl: .8, fork: [1, 2], sub: 7, twigs: 5, moss: .28, relief: .012, density: 1.05, pal: [[.78, .58, .08], [.86, .42, .06], [.74, .20, .05], [.56, .52, .10]], flare: .45 },
  cherry: { name: 'Old cherry', bark: 'bark_cherry', barkScale: .7, leaf: 3, leafSize: .078, height: [5.8, 7.0], trunk: [.22, .29], limbs: [7, 9], limbLen: [2.2, 3.6], rise: .62, droop: .42, gnarl: 1.2, fork: [2, 3], sub: 8, twigs: 6, moss: .15, relief: .008, density: .30, pal: [[.45, .30, .10], [.55, .22, .08], [.40, .20, .10], [.50, .40, .12]], flare: .4 },
};

export class Tree {
  constructor(seed, speciesKey, level = 1, q = {}) {
    this.seed = seed; this.key = speciesKey; this.sp = SPECIES[speciesKey]; this.level = level;
    this.branches = []; this.nodes = 0; this.pieces = []; this.time = 0;
    this.quality = q; this.grow();
    this.finishNodes();
  }

  // ------------------------------------------------------------ growth
  addBranch(parent, sAttach, pts, rad, level) {
    const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const b = { id: this.branches.length, parent, s0: sAttach, pts, rad, cum: len, len: len.at(-1), level, kids: [], first: -1, n: pts.length, climb: true, broken: false };
    this.branches.push(b); if (parent) parent.kids.push(b); return b;
  }
  grow() {
    const R = rng(this.seed * 7919 + 13), sp = this.sp, hard = clamp((this.level - 1) / 12);
    const H = R.range(...sp.height), R0 = R.range(...sp.trunk), g = sp.gnarl;
    this.height = H; this.R0 = R0; this.lean = R.range(0, TAU);
    // trunk
    const pts = [], rad = [], step = .36, nT = Math.round((H + .4) / step), ph = R() * 50;
    for (let i = 0; i <= nT; i++) {
      const y = -.4 + i * step, u = clamp(y / H), w = smooth(0, .25, u);
      pts.push(V((noise1(y * .42 + ph) * .30 * g + noise1(y * 1.1 + ph * 2) * .06 * g) * w + Math.cos(this.lean) * u * u * .5 * g, y, (noise1(y * .40 + ph + 31) * .30 * g + noise1(y * 1.0 + ph * 3) * .06 * g) * w + Math.sin(this.lean) * u * u * .5 * g));
      rad.push(R0 * Math.pow(1 - u * .93, .82) + .010);
    }
    const trunk = this.trunk = this.addBranch(null, 0, pts, rad, 0);
    // limbs: golden-angle spiral, long and roughly level so that a cat can walk them
    const nL = R.int(...sp.limbs), yLo = 1.25, yHi = H * .93; let az = R() * TAU;
    for (let i = 0; i < nL; i++) {
      const u = (i + .15 + R() * .5) / nL, y = lerp(yLo, yHi, Math.pow(u, .92)); az += 2.399963 + R.norm() * .28;
      const s = (y + .4) / step * step, rT = this.radiusAt(trunk, s); if (sp.stage && y < 4.3 && Math.cos(az - .45) > -.35) continue; /* nothing hangs between the lens and the cat in the menu */
      const L = R.range(...sp.limbLen) * (1 - .55 * Math.pow(u, 1.6)) * lerp(1.02, .9, hard);
      const r0 = Math.min(rT * .62, (.024 + L * .0165) * R.range(.9, 1.15)) * lerp(1.05, .86, hard);
      this.limb(R, trunk, s, az, L, r0, sp.rise * R.range(.6, 1.25) + u * .35, 1);
    }
    if (sp.stage) this.stageLimb(trunk);
    // the crown divides: one or two leaders leave the trunk steeply and carry limbs of their own
    const nF = sp.fork?.[0] ? R.int(...sp.fork) : 0; let fa = R() * TAU; for (let i = 0; i < nF; i++) { fa += TAU / nF + R.norm() * .4; const u = R.range(.34, .58) + i * .06, s = (u * H + .4), rT = this.radiusAt(trunk, s); this.limb(R, trunk, s, fa, (H * 1.02 - u * H) * R.range(.92, 1.1), rT * R.range(.62, .78), R.range(.95, 1.2), 1, true); }
    // dry wood: bare, bleached, and not to be trusted
    for (const b of this.branches) { const par = b.parent; b.dead = !!par?.dead || (b.level > 1 && !b.leader && R() < .13 + .07 * hard) || (b.level === 1 && !b.leader && b.pts[0].y > 2.2 && R() < .09 + .08 * hard); }
    this.links();
  }
  limb(R, parent, s, az, L, r0, rise, level, leader) {
    const sp = this.sp, step = level === 1 ? .23 : .17, n = Math.max(4, Math.round(L / step)), pts = [], rad = [], ph = R() * 90, o = this.pointAt(parent, s, V());
    let dir = V(Math.cos(az), Math.tan(rise), Math.sin(az)).normalize(), p = o.clone(); const side = V(-Math.sin(az), 0, Math.cos(az)), tip = level === 1 ? .0095 : .0052;
    for (let i = 0; i <= n; i++) {
      const u = i / n; pts.push(p.clone()); rad.push(lerp(r0, tip, Math.pow(u, .82)));
      const pitch = leader ? lerp(rise * .75, 1.25, smooth(.1, .7, u)) + noise1(u * 4 + ph) * .22 * sp.gnarl : lerp(rise, level === 2 ? rise * .55 : -.04 + .10 * noise1(ph), smooth(0, .42, u)) - sp.droop * .22 * Math.sin(u * 3.0) + smooth(.72, 1, u) * .42 * sp.rise + noise1(u * 5 * L / 3 + ph) * .20 * sp.gnarl;
      const yaw = noise1(u * 3.2 * L / 3 + ph + 20) * .55 * sp.gnarl + noise1(u * 9 + ph) * .16 * sp.gnarl;
      dir.set(Math.cos(az), 0, Math.sin(az)).multiplyScalar(Math.cos(yaw)).addScaledVector(side, Math.sin(yaw)).multiplyScalar(Math.cos(pitch)); dir.y = Math.sin(pitch);
      p = p.clone().addScaledVector(dir, L / n);
    }
    const b = this.addBranch(parent, s, pts, rad, level); b.leader = !!leader;
    if (leader) { let a2 = az; const m = Math.round(L / .42); for (let k = 0; k < m; k++) { const t = lerp(.16, .92, (k + R() * .6) / m), ss = t * b.len, rr = this.radiusAt(b, ss); a2 += 2.4 + R.norm() * .4; const l2 = R.range(1.1, 2.3) * (1.1 - t * .65); this.limb(R, b, ss, a2, l2, Math.min(rr * .62, .016 + l2 * .0155), sp.rise * R.range(.5, 1.2) + t * .3, 2, false); } }
    else if (level < 2 || (level === 2 && L > 1.0)) {
      const m = Math.round(sp.sub * clamp(L / 3, .45, 1.4) * (level === 2 ? .8 : 1)); let sg = R() < .5 ? -1 : 1;
      for (let k = 0; k < m; k++) {
        const t = lerp(.26, .93, (k + R() * .6) / m), ss = t * b.len, rr = this.radiusAt(b, ss), d = this.tangentAt(b, ss, V());
        const a2 = Math.atan2(d.z, d.x) + sg * R.range(.55, 1.05), l2 = L * R.range(.20, .40) * (1.15 - t * .6); sg = R() < .8 ? -sg : sg;
        this.limb(R, b, ss, a2, Math.max(.42, l2), Math.min(rr * .72, .010 + l2 * .013), (R() < .3 ? R.range(.5, 1.0) : R.range(-.15, .50)) * (sp.rise + .35), level + 1);
      }
    }
    return b;
  }
  /** the menu sits its cat on this one: a thick mossy arm that climbs away to the right of the picture */
  stageLimb(trunk) {
    const pts = [], rad = [], n = 20, L = 4.6, o = this.pointAt(trunk, 2.1, V()), p = o.clone(); for (let i = 0; i <= n; i++) { const u = i / n, e = lerp(.40, .04, smooth(.08, .32, u)) + .30 * smooth(.42, .75, u), y = noise1(u * 5 + 3.1) * .34 * smooth(.35, .7, u); pts.push(p.clone()); rad.push(lerp(.150, .014, Math.pow(u, 1.05))); p.x += Math.cos(e) * Math.cos(y) * L / n; p.y += Math.sin(e) * L / n; p.z += Math.cos(e) * Math.sin(y) * L / n; }
    const b = this.addBranch(trunk, 2.1, pts, rad, 1); b.lush = 1; this.stage = { b, s: 1.62, dir: -1, side: 1 };
    const R = rng(77); let sg = 1; for (const t of [.62, .70, .78, .85, .92]) { const s = t * b.len, d = this.tangentAt(b, s, V()), l = 1.3 * (1.25 - t); sg = -sg; this.limb(R, b, s, Math.atan2(d.z, d.x) + sg * .8, l, Math.min(this.radiusAt(b, s) * .7, .010 + l * .013), .5, 2); }
  }
  // graph distances between limbs, for jump hints and bots
  links() { this.limbs = this.branches.filter(b => b.level > 0); }

  finishNodes() {
    let c = 0; for (const b of this.branches) { b.first = c; c += b.n; } this.nodes = c;
    const F = n => new Float32Array(c * n);
    this.rest = F(3); this.cur = F(3); this.rot = F(4); this.par = new Int32Array(c).fill(-1); this.r = F(1); this.th = F(3); this.om = F(3); this.tgt = F(3); this.EI = F(1); this.piece = new Float32Array(c); this.brOf = new Int32Array(c); this.sail = F(1); this.stress = F(1); this.segL = F(1); this.freq = F(1); this.sub = F(1);
    for (const b of this.branches) for (let i = 0; i < b.n; i++) {
      const k = b.first + i, p = b.pts[i]; p.toArray(this.rest, k * 3); p.toArray(this.cur, k * 3); this.rot[k * 4 + 3] = 1; this.r[k] = b.rad[i]; this.brOf[k] = b.id;
      this.par[k] = i ? k - 1 : b.parent ? this.nodeAt(b.parent, b.s0) : -1; this.segL[k] = i ? b.cum[i] - b.cum[i - 1] : .05;
    }
    // stiffness EI ~ r^4. The modulus is softer than green wood so that a cat visibly bends anything thinner than a wrist.
    const E = 1.55e9; let maxW = 1;
    for (let k = 0; k < c; k++) { this.EI[k] = E * Math.PI * Math.pow(this.r[k], 4) / 4; }
    for (let k = c - 1; k >= 0; k--) { this.sail[k] += .4 + this.segL[k] * 2; const p = this.par[k]; if (p >= 0) this.sail[p] += this.sail[k] * .92; }
    for (let k = 0; k < c; k++) this.freq[k] = clamp(5.5 - 1.1 * Math.log(1 + this.sail[k]), 1.6, 6) * TAU * .55;
    this.W = 384; const rows = Math.ceil(c * 3 / this.W); this.data = new Float32Array(this.W * rows * 4);
    this.texture = new THREE.DataTexture(this.data, this.W, rows, THREE.RGBAFormat, THREE.FloatType); this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    for (let k = 0; k < c; k++) { const o = k * 12; this.data[o + 8] = this.rest[k * 3]; this.data[o + 9] = this.rest[k * 3 + 1]; this.data[o + 10] = this.rest[k * 3 + 2]; }
    this.loads = []; this.upload();
  }

  // ------------------------------------------------------------ rest-pose sampling (used while growing)
  seg(b, s) { const c = b.cum; let i = Math.min(b.n - 2, Math.max(0, Math.floor(s / b.len * (b.n - 1)))); while (i > 0 && c[i] > s) i--; while (i < b.n - 2 && c[i + 1] < s) i++; b._t = clamp((s - c[i]) / (c[i + 1] - c[i])); return i; }
  pointAt(b, s, o) { const i = this.seg(b, s); return o.copy(b.pts[i]).lerp(b.pts[i + 1], b._t); }
  tangentAt(b, s, o) { const i = this.seg(b, s); return o.copy(b.pts[i + 1]).sub(b.pts[i]).normalize(); }
  radiusAt(b, s) { const i = this.seg(b, s); return lerp(b.rad[i], b.rad[i + 1], b._t); }
  nodeAt(b, s) { const i = this.seg(b, s); return b.first + (b._t > .5 ? i + 1 : i); }

  // ------------------------------------------------------------ live sampling
  axis(b, s, o) { const i = this.seg(b, s), t = b._t, k = (b.first + i) * 3, c = this.cur; return o.set(lerp(c[k], c[k + 3], t), lerp(c[k + 1], c[k + 4], t), lerp(c[k + 2], c[k + 5], t)); }
  tan(b, s, o) { // smoothed across neighbouring segments
    const h = .10, s1 = Math.max(0, s - h), s2 = Math.min(b.len, s + h); this.axis(b, s2, o); this.axis(b, s1, _d); return o.sub(_d).normalize();
  }
  /** Point on the bark at arc length s with outward direction n (need not be perpendicular). Writes point and true normal. */
  surf(b, s, n, op, on, ot) {
    this.tan(b, s, ot); this.axis(b, s, op); on.copy(n).addScaledVector(ot, -n.dot(ot)); if (on.lengthSq() < 1e-6) on.set(ot.z, 0, -ot.x); on.normalize();
    op.addScaledVector(on, this.radiusAt(b, s)); return op;
  }
  /** Walk ds along the skeleton from {b,s}; at a branch base it continues down the parent. */
  walk(st, ds) {
    st.s += ds;
    if (st.s < 0 && st.b.parent) { const over = -st.s, p = st.b.parent; st.s = Math.max(0, st.b.s0 - over); st.b = p; }
    st.s = clamp(st.s, 0, st.b.len - .03); return st;
  }

  // ------------------------------------------------------------ signed distance to the living tree
  /** Collect segments near p once per frame, then query many times. */
  gather(p, rad, out) {
    out.length = 0; const c = this.cur, R2 = rad;
    for (let k = 0; k < this.nodes; k++) {
      const a = this.par[k]; if (a < 0 || this.piece[k] !== 0) continue;
      const mx = (c[k * 3] + c[a * 3]) * .5 - p.x, my = (c[k * 3 + 1] + c[a * 3 + 1]) * .5 - p.y, mz = (c[k * 3 + 2] + c[a * 3 + 2]) * .5 - p.z, q = R2 + this.r[a] + .25;
      if (mx * mx + my * my + mz * mz < q * q) out.push(k);
    }
    return out;
  }
  sdf(p, segs) {
    let d = 9; const c = this.cur, kk = .035;
    for (let i = 0; i < segs.length; i++) {
      const k = segs[i], a = this.par[k], ia = a * 3, ib = k * 3, ax = c[ia], ay = c[ia + 1], az = c[ia + 2], bx = c[ib] - ax, by = c[ib + 1] - ay, bz = c[ib + 2] - az, px = p.x - ax, py = p.y - ay, pz = p.z - az;
      const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9)), dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
      const ra = this.brOf[a] === this.brOf[k] ? this.r[a] : this.r[k], e = Math.sqrt(dx * dx + dy * dy + dz * dz) - lerp(ra, this.r[k], t) * this.flareAt(ay + by * t);
      if (e < d + kk) { const h = Math.max(kk - Math.abs(d - e), 0) / kk; d = Math.min(d, e) - h * h * kk * .25; }
    }
    return d;
  }
  flareAt(y) { return y < 1.2 ? 1 + this.sp.flare * Math.exp(-Math.max(y, 0) * 4.2) : 1; }
  grad(p, segs, o) { const e = .004, d = this.sdf(p, segs); _a.copy(p); _a.x += e; const x = this.sdf(_a, segs) - d; _a.x = p.x; _a.y += e; const y = this.sdf(_a, segs) - d; _a.y = p.y; _a.z += e; const z = this.sdf(_a, segs) - d; o.set(x, y, z); const l = o.length(); l > 1e-9 ? o.multiplyScalar(1 / l) : o.copy(UP); return d; }
  /** Pull a point onto the bark. */
  project(p, segs, n, it = 2) { for (let i = 0; i < it; i++) { const d = this.grad(p, segs, n); if (d > 1.5) break; p.addScaledVector(n, -d); } return p; }

  // ------------------------------------------------------------ dynamics
  /** loads: [{b, s, w (newtons), imp}] refreshed by the game every frame */
  step(dt, wind, t) {
    const { th, om, tgt, EI, par, cur, rot, rest, segL, freq, sail, stress } = this, N = this.nodes; tgt.fill(0); stress.fill(0);
    // cat weight: bending moment travels from the paws to the trunk
    for (const L of this.loads) {
      if (L.b.broken) continue; this.axis(L.b, L.s, _c); let k = this.nodeAt(L.b, Math.max(0, L.s - .06)), g = 0;
      while (k >= 0 && g++ < 200) {
        if (this.brOf[k] === 0) break;
        const rx = _c.x - cur[k * 3], rz = _c.z - cur[k * 3 + 2], F = L.w; // moment = r x (0,-F,0)
        const mx = rz * F, mz = -rx * F, C = segL[k] / EI[k]; tgt[k * 3] += mx * C; tgt[k * 3 + 2] += mz * C;
        const M = Math.hypot(mx, mz), r = this.r[k]; stress[k] += 4 * M / (Math.PI * r * r * r); k = par[k];
      }
    }
    const wx = wind.x, wz = wind.z, wp = Math.hypot(wx, wz);
    for (let k = 1; k < N; k++) {
      if (this.piece[k]) continue; const i = k * 3, lvl = this.branches[this.brOf[k]].level;
      if (lvl) { // wind sway, phase varies between limbs
        const ph = this.brOf[k] * 1.7, a = clamp(.0011 * sail[k] / (EI[k] * .02 + .6), 0, .020) * segL[k] * 9, o = Math.sin(t * freq[k] * .42 + ph) * .7 + Math.sin(t * freq[k] * .23 + ph * 2.3) * .5 + .45;
        tgt[i] += wz * a * o; tgt[i + 2] += -wx * a * o; tgt[i + 1] += wp * a * .4 * Math.sin(t * freq[k] * .31 + ph);
      } else { const a = .0016 * smooth(0, 1, rest[i + 1] / this.height); const o = .6 + Math.sin(t * 1.3) * .5; tgt[i] += wz * a * o; tgt[i + 2] += -wx * a * o; }
      // damped spring towards the static deflection, so landings ring the branch
      const w = freq[k], z = lvl === 1 ? .17 : .22, cap = .16; for (let j = 0; j < 3; j++) { const e = clamp(tgt[i + j], -cap, cap) - th[i + j]; om[i + j] += (e * w * w - 2 * z * w * om[i + j]) * dt; th[i + j] += om[i + j] * dt; }
    }
    this.pose();
    for (const p of this.pieces) this.stepPiece(p, dt);
    this.upload();
  }
  pose(skip) {
    const { th, par, cur, rot, rest } = this;
    for (let k = 1; k < this.nodes; k++) {
      if (this.piece[k] || par[k] < 0 || skip?.[k]) continue; const a = par[k], i = k * 3, ia = a * 3, x = th[i], y = th[i + 1], z = th[i + 2], A = Math.sqrt(x * x + y * y + z * z);
      _q2.set(rot[a * 4], rot[a * 4 + 1], rot[a * 4 + 2], rot[a * 4 + 3]);
      _a.set(rest[i] - rest[ia], rest[i + 1] - rest[ia + 1], rest[i + 2] - rest[ia + 2]);
      if (A > 1e-7) { const s = Math.sin(A / 2) / A; _q.set(x * s, y * s, z * s, Math.cos(A / 2)); _q.multiply(_q2); } else _q.copy(_q2);
      _q.normalize(); _a.applyQuaternion(_q); cur[i] = cur[ia] + _a.x; cur[i + 1] = cur[ia + 1] + _a.y; cur[i + 2] = cur[ia + 2] + _a.z; rot[k * 4] = _q.x; rot[k * 4 + 1] = _q.y; rot[k * 4 + 2] = _q.z; rot[k * 4 + 3] = _q.w;
    }
  }
  upload() {
    const { data, cur, rot, piece, stress } = this;
    for (let k = 0; k < this.nodes; k++) { const o = k * 12, i = k * 3, j = k * 4; data[o] = cur[i]; data[o + 1] = cur[i + 1]; data[o + 2] = cur[i + 2]; data[o + 3] = piece[k]; data[o + 4] = rot[j]; data[o + 5] = rot[j + 1]; data[o + 6] = rot[j + 2]; data[o + 7] = rot[j + 3]; }
    this.texture.needsUpdate = true;
  }
  impulse(b, s, v) { // a landing kicks the limb down
    let k = this.nodeAt(b, s); this.axis(b, s, _c); while (k >= 0 && this.brOf[k]) { const rx = _c.x - this.cur[k * 3], rz = _c.z - this.cur[k * 3 + 2], C = this.segL[k] / this.EI[k] * v; this.om[k * 3] += clamp(rz * C, -1.2, 1.2); this.om[k * 3 + 2] += clamp(-rx * C, -1.2, 1.2); k = this.par[k]; }
  }
  /** Highest stress between the load and the trunk: [ratio 0..1+, node]. 1 = snaps. */
  strain(b, s) {
    let k = this.nodeAt(b, s), best = 0, at = -1; while (k >= 0 && this.brOf[k]) { const e = this.stress[k] / (this.branches[this.brOf[k]].dead ? .60e7 : 1.15e7); if (e > best) { best = e; at = k; } k = this.par[k]; } this.strainNode = at; return best;
  }
  snap(k) {
    if (this.piece[k] || this.brOf[k] === 0) return null;
    const id = this.pieces.length + 1, list = []; const inP = new Uint8Array(this.nodes); inP[k] = 1;
    for (let j = k; j < this.nodes; j++) if (inP[j] || (this.par[j] >= 0 && inP[this.par[j]])) { inP[j] = 1; list.push(j); }
    for (const j of list) { this.piece[j] = id; const b = this.branches[this.brOf[j]]; if (j === b.first) b.broken = true; }
    const br = this.branches[this.brOf[k]], i = k - br.first; if (!br.broken) { br.cutAt = br.cum[Math.max(0, i - 1)]; br.fullLen = br.len; br.len = Math.max(.12, br.cutAt); br.n = Math.max(2, i); }
    let mx = 0, my = 0, mz = 0; for (const j of list) { mx += this.cur[j * 3]; my += this.cur[j * 3 + 1]; mz += this.cur[j * 3 + 2]; }
    const c = V(mx, my, mz).multiplyScalar(1 / list.length), piv = V().fromArray(this.cur, k * 3), ax = c.clone().sub(piv).cross(UP).negate(); if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0);
    const P = { id, node: k, list, c, v: V(0, -.4, 0), w: ax.normalize().multiplyScalar(1.6), q: new THREE.Quaternion(), off: list.map(j => V().fromArray(this.cur, j * 3).sub(c)), q0: list.map(j => new THREE.Quaternion().fromArray(this.rot, j * 4)), rest: false, at: piv }; this.pieces.push(P); this.pose(); return P;
  }
  stepPiece(P, dt) {
    if (P.rest) return; P.v.y -= 9.8 * dt; P.v.multiplyScalar(1 - .35 * dt); P.c.addScaledVector(P.v, dt); const a = P.w.length() * dt; if (a > 0) { _q.setFromAxisAngle(_a.copy(P.w).normalize(), a); P.q.premultiply(_q).normalize(); }
    let low = 1e9, lx = 0, lz = 0; P.list.forEach((j, i) => { _a.copy(P.off[i]).applyQuaternion(P.q).add(P.c); _a.toArray(this.cur, j * 3); _q2.copy(P.q).multiply(P.q0[i]); this.rot[j * 4] = _q2.x; this.rot[j * 4 + 1] = _q2.y; this.rot[j * 4 + 2] = _q2.z; this.rot[j * 4 + 3] = _q2.w; if (_a.y < low) { low = _a.y; lx = _a.x - P.c.x; lz = _a.z - P.c.z; } });
    if (low < .02) { P.c.y += .02 - low; const vy = P.v.y; if (vy < 0) { P.v.y = -vy * .18; P.v.x *= .7; P.v.z *= .7; P.w.multiplyScalar(.75); P.w.x += lz * vy * -1.5; P.w.z += -lx * vy * -1.5; if (Math.abs(vy) < .5 && P.w.length() < .8) P.rest = true; } }
  }

  // ------------------------------------------------------------ queries for the game
  /** Where a limb's axis has left the wood it grows from: nobody can stand nearer than this. */
  exit(b) {
    if (b.exit !== undefined) return b.exit; const q = b.parent; if (!q) return b.exit = 0; const p = V(), a = V(); let s = .02; const top = Math.min(b.len * .5, 1.2), lo = Math.max(0, b.s0 - 1.3), hi = Math.min(q.len, b.s0 + 1.6);
    for (; s < top; s += .02) { this.axis(b, s, p); let d = 9; for (let u = lo; u <= hi; u += .05) { this.axis(q, u, a); d = Math.min(d, Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) - this.radiusAt(q, u) * (q.parent ? 1 : this.flareAt(a.y))); } if (d > .03) break; } return b.exit = s;
  }
  climbable(b) { return !b.broken && b.rad[0] > .0085; }
  /** highest point a cat can still hug */
  topOf(b) { if (b.top === undefined) { let s = b.len - .3; while (s > .5 && this.radiusAt(b, s) < .024) s -= .1; b.top = s; } return Math.min(b.top, b.len - .2); }
  /** A perch for the pigeon, away from the given cats. */
  perch(R, cats, prev) {
    let best = null, bs = -1e9; const n = V(), p = V(), t = V();
    for (let i = 0; i < 60; i++) {
      const b = R.pick(this.limbs); if (!this.climbable(b) || b.leader || b.len < .5) continue; const s = b.len * R.range(b.level === 1 ? .35 : .3, .9), r = this.radiusAt(b, s); if (r > .055 || r < .0065) continue;
      this.surf(b, s, UP, p, n, t); if (Math.abs(t.y) > .55 || p.y < 1.4) continue;
      let d = 9; for (const c of cats) d = Math.min(d, c.distanceTo(p)); const dp = prev ? prev.distanceTo(p) : 3; const sc = Math.min(d, 4.2) * 1.2 + Math.min(dp, 3.5) - Math.max(0, dp - 5) * .8 + R() * 1.6; if (sc > bs) { bs = sc; best = { b, s, p: p.clone() }; }
    }
    return best;
  }
  dispose() { this.texture.dispose(); this.group?.traverse(o => { o.geometry?.dispose(); }); }
}
