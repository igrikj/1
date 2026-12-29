// The match: one tree, up to four cats, and a pigeon that would rather be elsewhere.
import * as THREE from 'three';
import { G, Wind, clamp, lerp, smooth, damp, rng, angDiff, noise1, TAU } from './core.js';
import * as A from './assets.js';
import { Tree, SPECIES } from './tree.js';
import { buildTree, splinters } from './treemesh.js'; import { Site } from './site.js'; import { buildSite } from './sitemesh.js';
import { Env, PLACES } from './env.js';
import { Post } from './post.js';
import { makeCat, prepare, CATS } from './cat.js'; import './fur.js';
import { Rig, Surface } from './catanim.js';
import { Pigeon, Plumes } from './pigeon.js';
import { Leaves, Dust, Hint } from './fx.js';
import { Player, flight } from './player.js';
import { think } from './bots.js';
import * as audio from './audio.js';
import { read, mouse, touch } from './input.js'; import { Pointer } from './aim.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V();

export const TIERS = {
  low: { shadow: 1024, msaa: 2, pom: 0, volSteps: 6, volScale: .25, vol: true, ao: false, dof: false, dofTaps: 12, mb: 3, trunkSeg: 26, limbSeg: 10, leaves: .55, twigs: .7, moss: .3, litter: .35, far: .5, shells: 6, hair: .40, px: 1, every: 3 },
  mid: { shadow: 1536, msaa: 2, pom: 6, volSteps: 8, volScale: .25, vol: true, ao: false, dof: true, dofTaps: 22, mb: 3, trunkSeg: 34, limbSeg: 14, leaves: .8, twigs: .85, moss: .6, litter: .6, far: .8, shells: 8, hair: .70, px: 1.2, every: 2 },
  high: { shadow: 2048, msaa: 4, pom: 10, volSteps: 14, volScale: .33, vol: true, ao: true, dof: true, dofTaps: 36, mb: 4, trunkSeg: 48, limbSeg: 18, leaves: 1, twigs: 1, moss: 1, litter: 1, far: 1, shells: 8, hair: 1, px: 1.5, every: 1 },
  ultra: { shadow: 3072, msaa: 4, pom: 14, volSteps: 20, volScale: .4, vol: true, ao: true, dof: true, dofTaps: 48, mb: 6, trunkSeg: 56, limbSeg: 22, leaves: 1.1, twigs: 1, moss: 1.2, litter: 1.2, far: 1.2, shells: 9, hair: 1, px: 2, every: 1 },
};
const ORDER = [['forest', 'oak'], ['wreck'], ['yard', 'plane'], ['roofs'], ['park', 'maple'], ['tide'], ['winter', 'cherry'], ['park', 'oak'], ['wreck'], ['yard', 'maple'], ['forest', 'plane'], ['roofs'], ['winter', 'cherry'], ['tide'], ['park', 'plane'], ['forest', 'maple'], ['yard', 'oak']].filter(o => PLACES[o[0]]);
export const MENU = { place: 'dusk', species: 'lookout', name: '', tree: '' };
export const levelSpec = n => { const [place, sp] = ORDER[(n - 1) % ORDER.length], species = sp || PLACES[place].species; return { place, species, name: PLACES[place].name, tree: PLACES[place].sub || SPECIES[species].name }; };

/** One player's window: orbit camera that keeps bark and branches out of the lens. */
const limb = (T, n) => { const b = T.branches[T.brOf[n]]; return b.level > 0 && !b.leader; }; // wood that may turn see-through
export class View {
  constructor(game, player, dev) { this.g = game; this.p = player; this.dev = dev; this.cam = new THREE.PerspectiveCamera(52, 1, .03, 200); this.hint = new Hint(game.scene); this.yaw = 0; this.offT = 0; this.offET = 0; this.tick = 0; this.el = .26; this.vy = this.ve = this.wy = this.we = 0; this.dist = 1.55; this.zm = 1; this.push = 0; this.piv = V(); this.lead = V(); this.idle = 9; this.roll = 0; this.kick = 0; this.first = true; this.rect = { x: 0, y: 0, w: 1, h: 1 }; this.segs = []; this.big = []; }
  reset() { this.ay = this.ae = this.roof = this.steep = this.cut = this.cutT = this.roll = this.kick = this.push = this.held = 0; this.bm = this.aim = undefined; this.dist = 1.55; this.yaw = this.p.yaw; this.offT = this.offET = 0; this.el = .24; this.wy = this.we = 0; this.first = true; this.idle = 9; this.intro = 0; this.hurry = false; this.fov = 0; }
  /** portrait of a cat on its branch: slow drift, subject shifted aside to leave room for the page */
  portrait(dt) {
    const p = this.p, m = this.shot, T0 = this.g.real, h = p.rig.P[p.rig.id.head], c = p.rig.P[p.rig.id.spine3], cam = this.cam, a = this.rect.w / this.rect.h; t1.copy(h).lerp(c, m.body ?? .42); if (this.first) this.piv.copy(t1); else this.piv.lerp(t1, 1 - Math.exp(-2.2 * dt)); this.first = false;
    this.drag = damp(this.drag || 0, 0, .35, dt); const face = Math.atan2(p.F.t.x, p.F.t.z) + m.yaw * Math.sign(this.g.poseSide || 1) + Math.sin(T0 * .13) * .10 + this.drag, el = m.el + Math.sin(T0 * .17 + 1) * .035, D = m.dist * (a < 1 ? 1.12 : 1) * (1 + Math.max(0, p.cat.d.scale - 1.04) * 1.3); cam.position.set(this.piv.x + Math.sin(face) * Math.cos(el) * D, this.piv.y + Math.sin(el) * D, this.piv.z + Math.cos(face) * Math.cos(el) * D); cam.up.set(0, 1, 0); cam.lookAt(this.piv); this.fov = cam.fov = a < 1 ? 42 : 33; cam.aspect = a; const W = this.rect.w, H = this.rect.h; cam.setViewOffset(W, H, -W * (m.sx || 0), -H * (m.sy || 0), W, H); cam.updateProjectionMatrix(); this.focus = cam.position.distanceTo(h); this.aperture = .42; if (this.g.env.sprigs && this.g.tree.stage && Math.abs((this.leafy || 0) - a) > .04) { this.leafy = a; cam.updateMatrixWorld(); this.g.env.sprigs(cam, a, m); } this.hint.set(p.F.p, null, dt, WARM);
  }
  /** where the bird is, seen from the cat: the lens keeps that way. On the ground the trunk pulls a little, since the way up starts there */
  bird(m) {
    const P = this.g.pigeon, p = this.p; if (P.mode !== 'perch' && P.mode !== 'fly' || P.wait) return null; const dx = P.p.x - this.piv.x, dz = P.p.z - this.piv.z, dy = P.p.y - this.piv.y, h = Math.hypot(dx, dz); let to = Math.atan2(dx, dz), k = smooth(.25, 1.1, h);
    if (m === 'climb') { const t = Math.atan2(-Math.cos(p.th), -Math.sin(p.th)), d = angDiff(t, to), o = angDiff(t, this.yaw), s = Math.abs(d) > 2.5 && Math.abs(o) > .2 ? Math.sign(o) : Math.sign(d) || 1; let l = 1.38; /* a bird behind her: the lens stays on the side it is on. A post or a pipe hides little, so there it may come right round */ if (this.g.tree.site) { l = 2.1; while (l > 1.4 && this.jam(this.at(t + s * l, this.el, this.dist * .8, t4))) l -= .24; } to = t + s * Math.min(Math.abs(d), l); }
    if (m === 'ground' && this.g.tree.site) k = smooth(.15, .8, h); else if (m === 'ground') { const T = this.g.tree; T.axis(T.trunk, .5, t3); const tx = t3.x - this.piv.x, tz = t3.z - this.piv.z, t = Math.atan2(tx, tz), d = angDiff(t, to); to = t + clamp(d * lerp(.34, .62, smooth(1.2, 4, Math.hypot(tx, tz))), -.62, .62) * smooth(3.1, 2.3, Math.abs(d)); k = 1; }
    const o = this.brd ||= {}; o.yaw = to; o.k = k; o.up = Math.atan2(dy, Math.max(h, .35)); return o;
  }
  /** the height the lens stays above */
  low(x, y, z) { const T = this.g.tree; return T.site ? Math.max(T.void ? -40 : this.g.env.gy(x, z), T.floor(x, z, y + .05)) : this.g.gy(x, z); }
  /** is there something solid at the lens or right beside it */
  jam(q, r = .085) { const T = this.g.tree; return T.inside(q.x, q.y, q.z) || T.inside(q.x + r, q.y, q.z) || T.inside(q.x - r, q.y, q.z) || T.inside(q.x, q.y, q.z + r) || T.inside(q.x, q.y, q.z - r) || T.inside(q.x, q.y + r, q.z) || T.inside(q.x, q.y - r, q.z); }
  look(dx, dy, w) { if (dx || dy) { this.turned = true; if (Math.abs(dx) > .004) this.hand = true; this.yaw -= dx; this.vy -= dx; const e0 = this.el; this.el = clamp(this.el + dy, -.95, 1.25); this.ve += this.el - e0; this.push += Math.abs(dx) + Math.abs(dy); if (this.push > .035) this.idle = 0; } if (w) this.zm = clamp(this.zm * (1 + w * .08), .55, 1.5); }
  /** the mouse in this window: where it points leads the cat, and close to the edge it turns the lens as well */
  point(dt) {
    const p = this.p, R = this.css, I = p.in, M = mouse, turned = this.turned; this.turned = false; p.cur = null; if (this.peek) this.peek *= Math.exp(-1.5 * dt); if (this.dev !== 'kbm' && this.dev !== 'all' || !R || p.kind !== 'local') return; const key = I.y > 0, now = performance.now();
    if (M.tap) { M.tap = p.auto = false; this.grab = p.mode === 'air' || p.mode === 'limb' && Math.abs(p.x) > .5; if (this.grab) p.clawT = p.t; } /* a click while falling or tipping over is a grab, any other short one sends her there */ if (M.click) { M.click = false; if (!this.grab) p.auto = p.t; } if (M.go && I.y >= 0) I.y = 1;
    this.live = M.on() || this.live && I.y !== 0 && M.at > 0; /* never lets go in the middle of a run */ if (!this.live || touch.on || this.intro > 0) { p.auto = false; p.goal = null; return; }
    if (p.auto) { const G = p.goal; if (I.y || p.air?.fall && p.mode === 'air' || G && G.done || p.t - p.auto > (G && !G.K && !G.hit ? .8 : 25)) p.auto = false; else I.y = 1; }
    let up = 0; const u = (M.x - R.x) / R.w * 2 - 1, w = 1 - (M.y - R.y) / R.h * 2, C = p.cur = (this.ptr ||= new Pointer()).set(this.cam, clamp(u, -1, 1), clamp(w, -1, 1)); C.key = key; C.px = M.x; C.py = M.y;
    if (!M.drag && M.over && Math.abs(u) <= 1 && Math.abs(w) <= 1) { const k = smooth(1700, 1200, now - M.last), ex = Math.sign(u) * smooth(.90, 1, Math.abs(u)) * k; /* a cursor parked at the edge stops turning */ up = Math.sign(w) * smooth(.88, 1, Math.abs(w)); if (ex) this.look(ex * 2 * this.g.sens * dt, 0); } this.peek = damp(this.peek || 0, up, 2.6, dt);
    C.turned = turned || this.turned; if (C.turned) this.byHand = true; if (this.byHand) { if (now - M.last < 350 && this.idle < 1.2) this.idle = Math.min(this.idle, .2); else if (this.idle > 1.6) this.byHand = false; } // still choosing: the lens waits before it goes back to the bird
  }
  clear(yaw, el, D) { // free length of the boom in this direction, for the close-up that opens a level
    const T = this.g.tree, ce = Math.cos(el), dx = -Math.sin(yaw) * ce, dy = Math.sin(el), dz = -Math.cos(yaw) * ce, q = t3; let L = D;
    for (let t = .16; t < D + .06; t += .055) { q.set(this.piv.x + dx * t, this.piv.y + dy * t, this.piv.z + dz * t); const s = this.big.length ? T.sdf(q, this.big) : 9; if (s < (t < .34 ? .0 : .075) || q.y < this.low(q.x, q.y, q.z) + .06 || T.site && T.inside(q.x, q.y, q.z)) { L = t - .06; break; } } return Math.max(L, .1);
  }
  /** share of the cat hidden by wood from this point: three sight lines against the branch segments */
  hidden(C) {
    const T = this.g.tree, c = T.cur, R = this.p.rig, S = this.segs; let sum = 0;
    for (let q = 0; q < 3; q++) { const P = R.P[q === 0 ? R.id.head : q === 1 ? R.id.spine3 : R.id.hips], dx = P.x - C.x, dy = P.y + .03 - C.y, dz = P.z - C.z, A = dx * dx + dy * dy + dz * dz; let h = 0;
      for (let i = 0; i < S.length && h < 1; i++) { const k = S[i], a = T.par[k] * 3, b = k * 3, ex = c[b] - c[a], ey = c[b + 1] - c[a + 1], ez = c[b + 2] - c[a + 2], rx = C.x - c[a], ry = C.y - c[a + 1], rz = C.z - c[a + 2], E = ex * ex + ey * ey + ez * ez + 1e-9, f = ex * rx + ey * ry + ez * rz, cc = dx * rx + dy * ry + dz * rz, B = dx * ex + dy * ey + dz * ez, den = A * E - B * B; let s = den > 1e-9 ? clamp((B * f - cc * E) / den, 0, .93) : 0; const t = clamp((B * s + f) / E); s = clamp((B * t - cc) / A, 0, .93); const x = rx + dx * s - ex * t, y = ry + dy * s - ey * t, z = rz + dz * s - ez * t, r = T.r[k]; if (x * x + y * y + z * z < r * r * .9) h = Math.max(h, limb(T, k) && r < .075 ? clamp(r * 4, .06, .3) : 1); } if (T.site && h < 1) h = Math.max(h, T.through(C, t5.set(P.x, P.y + .03, P.z), .05));
      sum += h * (q === 0 ? .45 : q === 1 ? .35 : .2); } return sum;
  }
  at(yaw, el, L, o) { const ce = Math.cos(el); return o.set(this.piv.x - Math.sin(yaw) * ce * L, this.piv.y + Math.sin(el) * L, this.piv.z - Math.cos(yaw) * ce * L); }
  /** thick wood right in front of the lens, by the share of the picture it takes */
  crowd(C) {
    const T = this.g.tree, c = T.cur, B = this.big, fx = this.piv.x - C.x, fy = this.piv.y - C.y, fz = this.piv.z - C.z, fl = Math.hypot(fx, fy, fz) || 1; let sum = 0, lens = 9;
    for (const k of B) { const a = T.par[k] * 3, b = k * 3, ex = c[b] - c[a], ey = c[b + 1] - c[a + 1], ez = c[b + 2] - c[a + 2], t = clamp(((C.x - c[a]) * ex + (C.y - c[a + 1]) * ey + (C.z - c[a + 2]) * ez) / (ex * ex + ey * ey + ez * ez + 1e-9)), x = c[a] + ex * t - C.x, y = c[a + 1] + ey * t - C.y, z = c[a + 2] + ez * t - C.z, d = Math.hypot(x, y, z), g = d - T.r[k]; if (g < lens) lens = g; if (g > .95 || g > fl * .75) continue; const co = (x * fx + y * fy + z * fz) / (d * fl + 1e-9); if (co > .45) sum += T.r[k] / Math.max(d, T.r[k]) * (1 - Math.max(0, g) / .95) * co; }
    return Math.min(1.2, sum) * .55 + Math.max(0, .22 - lens) * 2.4;
  }
  /** how good a view from this turn off the straight-behind angle is; stops early once it cannot beat `min` */
  rate(o, e, min) {
    const pen = Math.abs(o) * (this.p.mode === 'climb' ? .24 : this.p.mode === 'ground' ? .34 : .19) + Math.abs(e) * .24 + (this.aim ? .42 * smooth(this.hh * .7, this.hh * 1.5, Math.abs(o)) + .75 * Math.max(0, e * Math.sign(this.aim.up)) * smooth(.15, .55, Math.abs(this.aim.up)) : 0); if (1 - pen < min) return -9; const y = this.yaw + o, el = clamp(this.el + e, -.95, 1.3); this.at(y, el, this.dist, t4); const gy = this.low(t4.x, t4.y, t4.z) + .1; let sc = 1 - pen; if (this.g.tree.site && this.jam(t4)) sc -= .55; if (t4.y < gy) { sc -= (gy - t4.y) * .8; t4.y = gy; } sc -= this.crowd(t4); if (this.aim && this.g.tree.site) sc -= this.stray(t4); if (sc < min) return -9; sc -= this.hidden(t4) * .80; if (this.aim && sc > min) sc -= this.veiled(t4) * .20;
    for (const q of this.g.players) if (q !== this.p && q.rig) { const d = Math.min(t4.distanceTo(q.rig.P[q.rig.id.spine3]), t4.distanceTo(q.rig.P[q.rig.id.head])); if (d < .5) sc -= (.5 - d) * 1.6; } return sc;
  }
  /** how far outside the picture the bird would be from here, with the cat still in it */
  stray(L) { const P = this.g.pigeon.p, c = this.piv, bx = P.x - L.x, by = P.y + .08 - L.y, bz = P.z - L.z, cx = c.x - L.x, cy = c.y + .14 - L.y, cz = c.z - L.z, hv = (this.fov || 50) * Math.PI / 360, h = Math.hypot(P.x - c.x, P.z - c.z); return Math.min(1.2, 3 * smooth(.3, .9, h) * (Math.max(0, Math.abs(Math.atan2(by, Math.hypot(bx, bz)) - Math.atan2(cy, Math.hypot(cx, cz))) - hv * 1.45) + Math.max(0, Math.abs(angDiff(Math.atan2(cx, cz), Math.atan2(bx, bz))) - this.hh * 1.45))); }
  /** 0..1: thick wood stands between this lens and the bird */
  veiled(L) {
    const T = this.g.tree, c = T.cur, P = this.g.pigeon.p, fx = P.x - L.x, fy = P.y + .11 - L.y, fz = P.z - L.z, l2 = fx * fx + fy * fy + fz * fz; let m = 9; for (const k of this.wood) { const a = T.par[k] * 3, b = k * 3, x = (c[a] + c[b]) / 2 - L.x, y = (c[a + 1] + c[b + 1]) / 2 - L.y, z = (c[a + 2] + c[b + 2]) / 2 - L.z, t = (x * fx + y * fy + z * fz) / l2; if (t < .06 || t > .97) continue; const d = Math.hypot(x - fx * t, y - fy * t, z - fz * t) - T.r[k]; if (d < m) m = d; }
    return T.site ? Math.max(smooth(.10, .0, m), T.through(L, t5.set(P.x, P.y + .11, P.z), .06)) : smooth(.10, .0, m);
  }
  /** the angle nearest to straight behind from which the cat is in view and nothing thick fills the frame; the present one is kept until another is clearly better */
  solve() {
    const gr = this.p.mode === 'ground', turn = gr ? AHEAD : TURN; if (this.p.mode === 'air' && !this.first) return; /* on the ground forward follows the lens, so the lens hardly leaves the straight line; a leap keeps its frame */
    if (this.aim) { const P = this.g.pigeon.p; t5.copy(this.piv).lerp(P, .5); this.wood = this.g.tree.gather(t5, this.piv.distanceTo(P) * .5 + 1.2, this.wood || []).filter(n => this.g.tree.r[n] > .040 && this.g.tree.par[n] >= 0); }
    const o0 = this.offT, e0 = this.offET; let best = this.first ? -9 : this.rate(o0, e0, -9) + (this.held > 0 ? .30 : .12), bo = o0, be = e0; for (const e of TILT) for (const o of turn) { if (o === o0 && e === e0) continue; const c = this.first ? 0 : Math.abs(o - o0) * .10 + Math.abs(e - e0) * .10, sc = this.rate(o, e, best + c) - c; if (sc > best) { best = sc; bo = o; be = e; } }
    if (bo !== o0 || be !== e0) { this.offT = bo; this.offET = be; this.held = .7; }
  }
  out(p, r) { const T = this.g.tree, B = this.big; if (B.length) for (let i = 0; i < 3; i++) { const d = T.sdf(p, B); if (d > r - .002) return; T.grad(p, B, t5); p.addScaledVector(t5, r - d); } }
  /** a level opens on the cat's face, follows her eyes up to the bird and settles behind her; any key hurries it along */
  opening(dt, yaw, el) {
    const p = this.p, I = p.in, R = p.rig, cam = this.cam; if (I.x || I.y || I.jump || p.mode === 'climb') this.hurry = true; this.intro = Math.max(0, this.intro - dt / (this.hurry ? .7 : 4.6)); const T = 4.6 * (1 - this.intro); if (!this.intro || !R) return 0;
    const k = smooth(1.5, 3.1, T), out = smooth(3.6, 4.6, T), h = R.P[R.id.head], y2 = yaw + (Math.PI + .55) * (1 - k), e2 = lerp(.10, lerp(.05, el, out), k), D = lerp(.66 * R.S, this.dist, smooth(1.2, 3.2, T)); t4.copy(this.piv).lerp(h, 1 - k); const px = this.piv.x, py = this.piv.y, pz = this.piv.z; this.piv.copy(t4); this.at(y2, e2, Math.max(.3, Math.min(D, this.clear(y2, e2, D))), t5); this.piv.set(px, py, pz); cam.position.lerp(t5, 1 - out); const gy = this.low(cam.position.x, cam.position.y, cam.position.z) + .07; if (cam.position.y < gy) cam.position.y = gy;
    const P = this.g.pigeon, up = P.mode === 'away' ? 0 : smooth(2.0, 2.9, T) * (1 - smooth(3.5, 4.5, T)) * .85; t4.copy(h).lerp(t2, k); t3.subVectors(P.p, cam.position).normalize(); t5.subVectors(t4, cam.position).normalize().lerp(t3, up).add(cam.position); cam.up.set(0, 1, 0); cam.lookAt(t5); const f = 1 - smooth(1.4, 2.6, T); this.focus = f > .05 ? cam.position.distanceTo(h) : 0; this.aperture = f > .05 ? lerp(.17, .6, f) : undefined; return Math.max(f, up * 1.1);
  }
  update(dt) {
    if (this.g.menu && this.shot) return this.portrait(dt); if (this.cam.view) { this.cam.clearViewOffset(); this.focus = 0; this.aperture = undefined; }
    const p = this.p, g = this.g, T = g.tree, m = p.mode; this.idle += dt; const c = p.center(t1); c.y += m === 'hang' ? .02 : .085; if (this.first) this.piv.copy(c); else { this.piv.x = damp(this.piv.x, c.x, 13, dt); this.piv.z = damp(this.piv.z, c.z, 13, dt); this.piv.y = damp(this.piv.y, c.y, 9, dt); }
    this.push *= Math.exp(-4 * dt); this.held = (this.held || 0) - dt; const [far0, tilt] = FRAME[m] || FRAME.ground, far = far0 * lerp(.76, 1, clamp((this.rect.w / this.rect.h - .5) / .6)), fresh = p.t - (p.modeT || 0), S = p.rig?.S || 1; if (T.site) this.roof = damp(this.roof || 0, T.under(p.F.p) ? 1 : 0, 2.5, dt); this.dist = this.first ? far * this.zm : damp(this.dist, far * this.zm * (1 - .16 * (T.site ? this.roof : 0)) * (.6 + .4 * S) * (1 + .18 * (this.steep || 0)), m === 'air' ? 3.5 : 2.2, dt);
    // swing in behind the cat: at once when she takes hold of the tree, later when the hand is off the mouse
    const aim = this.aim = this.bird(m); this.steep = damp(this.steep || 0, aim ? smooth(.45, 1.05, Math.abs(aim.up)) : 0, 1.4, dt); /* a bird right overhead needs a wider picture */ const lazy = p.cur ? aim ? 1.3 : 2.4 : aim ? .6 : .8, took = m === 'climb' || m === 'limb', turnIn = took && fresh < 1.6; let to = null, k = 3; if (m === 'climb') to = Math.atan2(-Math.cos(p.th), -Math.sin(p.th)); else if (turnIn || Math.abs(p.v) > .2 || m === 'air' && p.air?.tgt) to = m === 'limb' ? Math.atan2(p.F.t.x, p.F.t.z) : p.yaw; if (m !== this.lm) { this.lm2 = this.lm; this.lm = m; }
    /* brushing past a limb on the way up is not a reason to turn */
    if (took && this.lm2 !== 'ground' && fresh < .38) to = null;
    if (aim) { // the bird leads: turn to it, and get lower the higher it sits so that both fit the picture
      if (this.first) this.yaw = aim.yaw; if (this.idle > lazy) { const q = smooth(0, .8, this.idle - lazy), d = angDiff(this.yaw, aim.yaw) * (1 - Math.exp(-3.2 * aim.k * q * dt)); this.yaw += clamp(d, -2.6 * dt, 2.6 * dt); this.el = damp(this.el, clamp(tilt - aim.up * .58, m === 'ground' ? -.02 : m === 'climb' ? -.42 : -.36, .92), 1.7 * q, dt); } to = null; }
    if (to !== null && this.idle > (turnIn ? .12 : m === 'climb' ? .6 : lazy)) { const d = angDiff(this.yaw, to); if (Math.abs(d) < 2.6 || took) this.yaw += d * (1 - Math.exp(-k * dt)); const e = m === 'climb' && p.vs < -.1 ? .62 : tilt; this.el = damp(this.el, e, m === 'climb' ? 2.2 : 1.2, dt); }
    if (m === 'climb' && to !== null && !aim) { const d = angDiff(to, this.yaw); if (Math.abs(d) > 1.25) this.yaw -= (d - Math.sign(d) * 1.25) * (1 - Math.exp(-6 * dt)); } // the trunk never ends up between the lens and the cat
    T.gather(this.piv, this.dist + .35, this.segs); this.segs = this.segs.filter(n => T.r[n] > .024); this.big = this.segs.filter(n => (T.r[n] > .075 || T.r[n] > .055 && !limb(T, n)));
    this.out(this.piv, .05);
    if (this.first || ++this.tick % 3 === 0) this.solve(); if (this.first) { this.vy = this.yaw + this.offT; this.ve = this.el + this.offET; this.wy = this.we = 0; } else { [this.vy, this.wy] = ease2(this.vy, this.vy + angDiff(this.vy, this.yaw + this.offT), this.wy, .40, 1.7, dt); [this.ve, this.we] = ease2(this.ve, this.el + this.offET, this.we, .42, 1.0, dt); }
    // look a little ahead of her: up the trunk, along the limb
    if (m === 'climb') t3.set(0, p.vs < -.1 ? -.20 : .30, 0); else if (m === 'limb') t3.set(p.F.t.x, p.F.t.y * .8, p.F.t.z).multiplyScalar(.20 + .12 * clamp(p.v)).add(t5.set(0, .09, 0)); else if (m === 'ground') t3.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)).multiplyScalar(.24 * clamp(p.v / 1.5)).add(t5.set(0, .14, 0)); else t3.set(0, .07, 0); if (this.first) this.lead.copy(t3); else this.lead.lerp(t3, 1 - Math.exp(-2.4 * dt));
    const yaw = this.vy, el = clamp(this.ve, -.95, 1.3); this.first = false; this.ay ||= 0; this.ae ||= 0; p.camYaw = yaw + this.ay; p.camBase = this.yaw + this.ay; p.camPitch = this.el; p.camHand = this.idle < .4;
    /* the boom keeps its length: wood on the way opens up in the shader, so the picture never jerks closer */
    const cam = this.cam; if (T.site) { let L = this.dist; for (; L > .4; L -= .07) if (!this.jam(this.at(yaw, el, L, t4))) break; this.bm = this.bm === undefined || fresh < .02 && this.first ? L : damp(this.bm, L, L < this.bm ? 12 : 2.5, dt); } this.at(yaw, el, T.site ? this.bm : this.dist, cam.position); const rad = Math.hypot(cam.position.x, cam.position.z); if (rad > 7.2) { cam.position.x *= 7.2 / rad; cam.position.z *= 7.2 / rad; } if (g.env.key === 'yard' && cam.position.z < -6.6) cam.position.z = -6.6; const gy = this.low(cam.position.x, cam.position.y, cam.position.z) + .10; if (cam.position.y < gy) cam.position.y = gy; this.d = cam.position.distanceTo(this.piv); if (this.tick % 2 === 0 || !this.cut) this.cutT = smooth(.12, .45, this.hidden(cam.position)); this.cut = damp(this.cut || 0, this.cutT, this.cutT > (this.cut || 0) ? 9 : 4, dt);
    this.kick = damp(this.kick, 0, 7, dt); const w = g.wind.power, T0 = g.time; cam.position.y += -this.kick * .05 + noise1(T0 * 1.9) * .0035 * w; cam.position.x += noise1(T0 * 1.6 + 7) * .0045 * w; this.roll = damp(this.roll, (m === 'limb' ? p.x * .10 : m === 'hang' ? .06 : 0) + noise1(T0 * 1.1 + 3) * .010 * w, 5, dt);
    t2.copy(this.piv).add(this.lead); if (this.rect.w < this.rect.h * .8) t2.y -= .10; { // cat low in the frame, bird high: the lens points between them
      const a = this.rect.w / this.rect.h, hv = (this.fov || 50) * Math.PI / 360, tall = a < .8; this.hh = Math.atan(Math.tan(hv) * a); t2.sub(cam.position); const l = t2.length(), yc = Math.atan2(t2.x, t2.z), ec = Math.asin(clamp(t2.y / l, -1, 1)); let wy = 0, we = 0; if (aim) { const P = g.pigeon.p; t3.set(P.x, P.y + .08, P.z).sub(cam.position); const dy = angDiff(yc, Math.atan2(t3.x, t3.z)), de = Math.asin(clamp(t3.y / t3.length(), -1, 1)) - ec, q = smooth(2.4, 1.3, Math.abs(dy)) * smooth(0, .5, this.idle - .15); const ly = this.hh * (m === 'ground' ? .34 : .58), lu = hv * (tall ? .36 : m === 'limb' ? .54 : .44); wy = clamp(dy * .58, -ly, ly) * q; we = clamp(de * .58, -hv * .52, lu) * q; { /* far apart: the cat goes to the edge before the bird goes out of it, unless there is no hope for both */ const my = Math.abs(dy) - this.hh * .84, me = Math.abs(de) - hv * .84, ly = this.hh * .72, le = T.site ? hv * .62 : 0; if (my > Math.abs(wy)) wy = Math.sign(dy) * lerp(Math.abs(wy), Math.min(my, ly), smooth(ly + .35, ly, my)) * q; if (me > Math.abs(we)) we = Math.sign(de) * lerp(Math.abs(we), Math.min(me, le), smooth(le + .30, le, me)) * q; } }
      if (this.peek) we = clamp(we + this.peek * hv * .8, -hv * .9, hv * (tall ? .6 : .95)); // the pointer at the upper or lower edge: look further that way, the cat stays in the corner of the picture
      this.ay = damp(this.ay, wy, 2.8, dt); this.ae = damp(this.ae, we, 2.8, dt); const y = yc + this.ay, e = ec + this.ae; t2.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)).multiplyScalar(l).add(cam.position); }
    cam.up.set(0, 1, 0); cam.lookAt(t2); cam.rotateZ(this.roll);
    let face = 0; if (this.intro > 0) face = this.opening(dt, yaw, el); const a = this.rect.w / this.rect.h, base = 50 + clamp(Math.abs(p.v) - 1.2, 0, 2) * 3 + (m === 'air' ? 5 : 0) + 11 * (this.steep || 0) + g.zoom * -9 - 15 * face, f = a >= 1.15 ? base : Math.min(74, 2 * Math.atan(Math.tan(base * Math.PI / 360) * 1.15 / Math.max(a, .5)) * 180 / Math.PI); cam.fov = this.fov = this.fov ? damp(this.fov, f, 5, dt) : f; cam.aspect = a; cam.updateProjectionMatrix();
    const tg = p.kind === 'local' && !g.menu && p.target && m !== 'air' ? p.target : null; p.odds = tg?.prey ? damp(p.odds || 0, g.odds(p), 9, dt) : 0; this.hint.set(p.F.p, tg ? p.spot(tg, t4) : null, dt, tg?.prey ? CHANCE.copy(COLD).lerp(AMBER, smooth(.15, .45, p.odds)).lerp(PREY, smooth(.5, .8, p.odds)) : WARM);
  }
}
/* critically damped approach with a speed limit: starts and stops softly */
const ease2 = (x, to, v, T, max, dt) => { const w = 2 / T, k = w * dt, e = 1 / (1 + k + .48 * k * k + .235 * k * k * k), d = clamp(x - to, -max * T, max * T), g = x - d, t = (v + w * d) * dt; return [g + (d + t) * e, (v - w * t) * e]; };
/* boom length and height angle behind the cat */
const FRAME = { ground: [1.45, .24], climb: [1.68, .05], limb: [1.45, .32], air: [1.70, .24], hang: [1.45, .10] }, TURN = [0, .3, -.3, .6, -.6, .95, -.95, 1.35, -1.35], AHEAD = [0, .35, -.35, .7, -.7], TILT = [0, .30, -.24, .62];
const LUCK = .16, CHANCE = new THREE.Color(), COLD = new THREE.Color(.45, .47, .50), AMBER = new THREE.Color(1, .78, .30), PREY = new THREE.Color(1, .36, .14), WARM = new THREE.Color(1, .92, .72);

export class Game {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0, 1, 100); this.post = new Post(renderer, q); this.wind = new Wind(); this.windV = V(); this.players = []; this.views = []; this.wings = {}; this.host = true; this.easy = true; this.goal = 5; this.level = 0; this.time = 0; this.real = 0; this.phase = 'none'; this.scaleT = 1; this.slow = 1; this.zoom = 0; this.res = 1; this.fps = 60; this.arena = 5.6; this.startA = 0; this.slip = 0; this.events = null; this.snaps = []; this.menu = false; this.frame = 0; this.R = rng((Math.random() * 1e9) | 0); this.sens = 1;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  }
  async init() { await Promise.all([A.common(), A.cat('pigeon')]); this.bird = new Pigeon(this.scene); this.plumes = new Plumes(this.scene); this.dust = new Dust(this.scene); this.pigeon = { landed: false, p: V(0, 5, 0), eye: V(0, 5.2, 0), b: null, s: 0, n: 0, alert: 0, tired: 0, fwd: V(1, 0, 0), up: V(0, 1, 0), mode: 'away', fold: 0, flap: 1, flare: 0, freq: 0 }; }
  emit(k, d) { this.events?.(k, d); }
  /** new quality tier: the picture changes now, trees and cats when they are next built */
  setQuality(q) { this.q = q; this.strike(); for (const s of this.post.sets.values()) s.all.forEach(x => x.dispose()); this.post = new Post(this.r, q); if (this.env?.light) { const L = this.env.light; if (L.shadow.mapSize.x !== q.shadow) { L.shadow.map?.dispose(); L.shadow.map = null; L.shadow.mapSize.set(q.shadow, q.shadow); } } }
  /** compile shaders ahead of time, side by side where the driver can, so nothing freezes on its first frame. list: meshes, or nothing for the whole scene */
  async warm(list) {
    const all = []; if (list) all.push(...list); else this.scene.traverse(o => { if (o.isMesh || o.isPoints || o.isLine) all.push(o); }); const depth = all.filter(m => m.customDepthMaterial).map(m => { const d = new THREE.Mesh(m.geometry, m.customDepthMaterial); return d; }), set = [...all, ...depth], keep = this.r.getRenderTarget();
    try { this.r.setRenderTarget(this.stub ||= new THREE.WebGLRenderTarget(4, 4)); const done = this.r.compileAsync({ traverse: f => set.forEach(f), traverseVisible() { } }, this.views[0]?.cam || (this.eye ||= new THREE.PerspectiveCamera()), this.scene); this.r.setRenderTarget(keep); await Promise.race([done, new Promise(f => setTimeout(f, 9000))]); } catch (e) { this.r.setRenderTarget(keep); console.warn('warm', e); }
  }
  /** cats wait in the wings, baked and compiled, and step onto the branch without a pause */
  async rehearse(key, on) { await A.cat(key); on?.(.2); await prepare(key, this.q, on && (k => on(.2 + .6 * k))); on?.(.8); if (this.wings[key] || this.players.some(p => p.key === key)) return; const c = makeCat(key, this.scene, this.fur()); c.show(false); this.wings[key] = c; await this.warm(c.meshes); on?.(1); }
  fur() { return { shells: this.q.shells, hair: this.q.hair }; }
  take(key) { const c = this.wings[key]; if (!c) return makeCat(key, this.scene, this.fur()); delete this.wings[key]; c.show(true); c._first = false; return c; }
  strike() { for (const k in this.wings) { this.wings[k].dispose(); delete this.wings[k]; } }
  async recoat() { for (const p of this.players) { const k = p.key; p.key = ''; await this.recast(p, k); } }

  // ------------------------------------------------------------ cast
  async addPlayer(o, on) { await A.cat(o.key); await prepare(o.key, this.q, on || (() => { })); const p = new Player(this, o); p.cat = this.take(o.key); p.rig = new Rig(p.cat); p.L = p.rig.L; p.surf = new Surface(this.tree, (x, z, y) => this.gy(x, z, y)); p.st.say = k => this.fx(k || 'mrr', p.F.p, k === 'chirp' || k === 'chatter' ? .8 : .7, p); this.players.push(p); if (this.tree) this.seat(p); return p; }
  removePlayer(p) { const i = this.players.indexOf(p); if (i < 0) return; this.players.splice(i, 1); p.cat.dispose(); this.views = this.views.filter(v => v.p !== p || (v.hint.dispose(), false)); }
  async recast(p, key) { if (p.key === key) return; await A.cat(key); await prepare(key, this.q, () => { }); if (this.menu && p.key && !this.wings[p.key]) { p.cat.show(false); this.wings[p.key] = p.cat; } else p.cat.dispose(); p.key = key; p.def = CATS[key]; p.cat = this.take(key); p.rig = new Rig(p.cat); p.L = p.rig.L; p.rig.first = true; }
  addView(p, dev) { const v = new View(this, p, dev); this.views.push(v); return v; }
  /** how many twigs hang between a camera at this angle and the cat */
  veil(p, yaw) { const T = this.tree, c = T.cur, ux = Math.sin(yaw), uz = Math.cos(yaw); let n = 0; for (let k = 1; k < T.nodes; k++) { if (T.r[k] > .03) continue; const x = c[k * 3] - p.x, y = c[k * 3 + 1] - p.y - .16, z = c[k * 3 + 2] - p.z, u = x * ux + z * uz; if (u < .05 || u > 1.6) continue; const dx = x - ux * u, dz = z - uz * u; if (dx * dx + y * y + dz * dz < .16) n++; } return n; }
  /** how much wood and foliage stands between this point and the sun */
  shade(p) { const T = this.tree, c = T.cur, S = G.uSun.value; let n = 0; for (let k = 1; k < T.nodes; k++) { const x = c[k * 3] - p.x, y = c[k * 3 + 1] - p.y - .22, z = c[k * 3 + 2] - p.z, u = x * S.x + y * S.y + z * S.z; if (u < .12) continue; const d2 = x * x + y * y + z * z - u * u, r = T.r[k]; if (r > .03 && d2 < (r + .14) * (r + .14)) n += 4; else if (r <= .03 && d2 < .07) n += .5; } return n; }
  /** sit a cat on a comfortable limb for the menu */
  /** already seated when the curtain goes up */
  settle(p) { const r = p.rig, st = p.st, i = st.idle; p.anchors(1); r.first = true; st.idle = 'sit'; if (this.menu) { st.stage = true; r.sacc.set(.38, .10, 1).normalize(); r.saccT = 7; r.blinkT = 6; } for (let k = 0; k < 110; k++) { p.surf.begin(p.F.p); r.update(1 / 30, st, p.surf); } st.idle = this.menu ? 'sit' : i; st.stage = this.menu; r.steps.length = 0; p.cat._first = false; }
  pose(p) {
    if (this.tree.stage) { const g = this.tree.stage; p.b = g.b; p.s = g.s; p.dir = g.dir; this.poseSide = g.side; p.mode = 'limb'; p.v = p.x = p.xv = 0; p.anchors(1); this.settle(p); return true; }
    const T = this.tree, sun = G.uSun.value, az = Math.atan2(sun.x, sun.z); let best = -1e9;
    for (const b of T.limbs) {
      if (b.level !== 1 || b.leader || b.dead || b.len < 1.4) continue;
      for (let s = .5; s < b.len * .7; s += .14) {
        const r = T.radiusAt(b, s); if (r < .034 || r > .09) continue; T.axis(b, s, t1); const tn = T.tan(b, s, t2), y = t1.y; if (y < 1.3 || y > 5.5) continue;
        let kids = 0; for (const k of b.kids) if (Math.abs(k.s0 - s + .1) < .34) kids += k.rad[0] > .012 ? 1 : .3; const base = -Math.abs(tn.y) * 3 - kids * .8 - Math.abs(r - .055) * 14 - Math.abs(y - 2.6) * .2 - Math.min(this.shade(t1), 6) * .35;
        for (const side of [.72, -.72]) for (const dir of [1, -1]) { if (dir < 0 && s < .7) continue; const yaw = Math.atan2(tn.x * dir, tn.z * dir) + side, key = angDiff(yaw, az), sc = base - Math.abs(Math.abs(key) - .85) * 1.1 - (key * side > 0 ? 0 : .5) - Math.min(this.veil(t1, yaw), 9) * .35; if (sc > best) { best = sc; p.b = b; p.s = s; p.dir = dir; this.poseSide = side; } }
      }
    }
    this.poseScore = best; if (best < -1e8) return false; p.mode = 'limb'; p.v = p.x = p.xv = 0; p.anchors(1); p.rig.first = true; p.cat._first = false; return true;
  }
  seat(p) { p.surf.tree = this.tree; p.reset(p.slot ?? this.players.indexOf(p)); p.rig.wake(); p.cat._first = false; }
  /** whatever goes wrong in one frame ends with that frame: a cat that has lost a number is put together anew */
  sound(p) { const r = p.rig; let s = 0; for (const v of r.P) s += v.x + v.y + v.z; for (const l of r.legs) s += l.roll; if (isFinite(s)) return; r.wake(); p.cat._first = false; r.update(0, p.st, p.surf); }
  clearCast() { for (const v of this.views) v.hint.dispose(); this.views = []; for (const p of [...this.players]) this.removePlayer(p); }

  // ------------------------------------------------------------ world
  gy(x, z, y = 1e9) { const T = this.tree; return T?.site ? Math.max(-40, T.floor(x, z, y)) : this.env ? this.env.gy(x, z) : 0; }
  gn(p, n) { if (this.tree?.site) return this.tree.slope(p.x, p.z, p.y, n); const e = .06; return n.set(this.gy(p.x - e, p.z) - this.gy(p.x + e, p.z), 2 * e, this.gy(p.x, p.z - e) - this.gy(p.x, p.z + e)).normalize(); }
  solids(p) { const l = this.env.lamp; if (l) { const dx = p.x - l.x, dz = p.z - l.z, d = Math.hypot(dx, dz); if (d < .30) { p.x = l.x + dx / d * .30; p.z = l.z + dz / d * .30; } if (p.x > 1.9 && p.x < 3.95 && p.z > 1.45 && p.z < 2.35) { const a = p.x - 1.9, b = 3.95 - p.x, c = p.z - 1.45, e = 2.35 - p.z, m = Math.min(a, b, c, e); if (m === a) p.x = 1.9; else if (m === b) p.x = 3.95; else if (m === c) p.z = 1.45; else p.z = 2.35; } } }
  /** fetch what the next place needs while this hunt is still on */
  ahead(n = this.level + 1) { const s = levelSpec(n); return A.place(s.place, s.species).catch(() => { }); }
  async build(level, seed, spec = levelSpec(level)) {
    this.phase = 'load'; this.tell?.(0); await A.place(spec.place, spec.species); if (this.tell) { this.tell(1); await new Promise(f => setTimeout(f, 40)); /* let the page show it before the long part */ } const q = this.q, old = this.tree; if (old) { this.scene.remove(old.group); old.group.traverse(o => o.material && [].concat(o.material).forEach(m => m.dispose())); old.dispose(); this.env.dispose(); this.leaves.dispose(); }
    this.level = level; this.seed = seed; this.spec = spec; this.place = PLACES[spec.place]; const S = this.place.site && new Site(A.T['site_' + this.place.site], seed, spec.species, level); this.env = new Env(spec.place, seed, A.T, this.scene, this.r, q, S); await 0; if (S) { this.tree = S; this.scene.add(buildSite(S, A.T, q, this.env)); this.env.dress(S); } else { this.tree = new Tree(seed, spec.species, level); this.scene.add(this.tree.group = buildTree(this.tree, A.T, q)); this.env.skirt(this.tree.radiusAt(this.tree.trunk, .42) * this.tree.flareAt(.02), spec.species); } this.arena = this.place.arena || 5.6; for (const v of this.views) v.bm = undefined; if (this.tree.stage) { const g = this.tree.stage, c = this.tree.axis(g.b, g.s, t1).clone(), y = -Math.PI / 2 + .95; this.env.lookout(c.add(V(Math.sin(y) * 1.1, .3, Math.cos(y) * 1.1)), V(-Math.sin(y), 0, -Math.cos(y)), V(Math.cos(y), 0, -Math.sin(y))); } const bare = !!this.place.snow || !!this.place.bare; this.leaves = new Leaves(this.scene, spec.species, Math.round(70 * q.litter + 20), bare); this.leaves.mute = !!(this.place.sand || this.place.bare);
    this.slip = this.place.snow ? 1 : 0; this.wind.seed = seed; const [b, gu] = this.place.wind, k = 1 + .06 * (level - 1); this.wind.base = b * k; this.wind.gustiness = gu * k; this.time = 0; this.snaps = []; { const r = rng(seed), S = this.place.sun; r(); this.startA = Math.atan2(-S[2], -S[0]) + (r() < .5 ? -1 : 1) * (.45 + r() * .55); } /* the run begins towards the light: rays and lit edges, never a flat frontal sun */ this.slow = this.scaleT = 1; this.levelT = 0;
    const pg = this.pigeon; Object.assign(pg, { mode: 'away', landed: false, b: null, alert: 0, tired: 0, n: 0, perchT: 0, fly: null }); this.bird.visible(false); for (const p of this.players) this.seat(p); for (const v of this.views) v.reset(); this.tree.loads.length = 0; for (let i = 0; i < 30; i++) this.tree.step(1 / 60, this.wind.sample(i / 60), i / 60);
    this.tell?.(2); await this.warm(); this.frame = 0; G.uShadowOn.value = 0; this.r.shadowMap.needsUpdate = true; this.phase = 'play'; return spec;
  }

  // ------------------------------------------------------------ the pigeon
  /** Bezier that leaves with the bird's own speed, clears the trunk and flares onto the perch. */
  flyTo(dest) {
    const P = this.pigeon, T = this.tree, p0 = P.p.clone(), p1 = dest.p ? dest.p.clone() : T.surf(dest.b, dest.s, UP, V(), t1, t2).clone(), L = p0.distanceTo(p1), mid = p0.clone().lerp(p1, .5); if (T.site) this.skyway(p0, p1, mid); else { T.axis(T.trunk, clamp(mid.y + .4, 0, T.trunk.len), t3); const r = t4.set(mid.x - t3.x, 0, mid.z - t3.z), rl = r.length(); if (rl < 2.1) { if (rl < .05) r.set(-(p1.z - p0.z), 0, p1.x - p0.x); r.normalize(); mid.addScaledVector(r, 2.3 - rl); } } mid.y += .35 + L * .06;
    const v0 = P.fly && P.v ? P.v.clone().multiplyScalar(.33) : V((mid.x - p0.x) * .3, .9, (mid.z - p0.z) * .3); const len = p0.distanceTo(mid) + mid.distanceTo(p1); P.fly = { a: p0, b: p0.clone().add(v0), m: mid, d: p1.clone().add(V((mid.x - p1.x) * .28, .16, (mid.z - p1.z) * .28)), e: p1, t: 0, T: Math.max(.8, len / 4.6), to: dest }; P.mode = 'fly'; P.landed = false; P.perchT = 0; this.fx('clap', P.p, 1); this.leaves.burst(P.p, 5, .2); this.plumes.burst(P.p, 1, V(0, .4, 0));
  }
  /** a way for the bird round walls and roofs: the middle of the arc is moved until nothing is in it */
  skyway(a, b, mid) {
    const T = this.tree, L = a.distanceTo(b), sx = -(b.z - a.z) / (L || 1), sz = (b.x - a.x) / (L || 1), m0 = mid.clone(); let best = 1e9; for (const up of [0, .5, 1.1, 1.8, 2.7]) for (const s of up > 1.5 ? [0] : [0, .7, -.7, 1.5, -1.5]) { const mx = m0.x + sx * s, my = m0.y + up + .35 + L * .06, mz = m0.z + sz * s; let c = up * .10 + Math.abs(s) * .08; for (let i = 1; i < 16 && c < best; i++) { const u = i / 16, k = 1 - u, x = k * k * a.x + 2 * k * u * mx + u * u * b.x, y = k * k * a.y + 2 * k * u * my + u * u * b.y + .1, z = k * k * a.z + 2 * k * u * mz + u * u * b.z; if (T.inside(x, y, z) || T.solid(x, z, y - .08, y + .10)) c += .5; } if (c < best) { best = c; mid.set(mx, my - .35 - L * .06, mz); } } return mid;
  }
  goPerch(b, s) { const P = this.pigeon; P.n++; P.alert = Math.min(P.alert, .35) * .5; this.flyTo({ b, s }); }
  relocate() { const P = this.pigeon, T = this.tree, c = T.perch(this.R, this.players.map(p => p.F.p), P.b ? P.p : null); if (!c) return; P.tired = clamp(P.tired + (this.easy ? .13 : .08)); this.goPerch(c.b, c.s); this.emit('fled'); }
  scare(why) { const P = this.pigeon; if (P.mode !== 'perch') return; if (this.host) this.relocate(); else { this.askScare = P.n; this.flyTo({ p: P.p.clone().add(V((Math.random() - .5) * 2, 1.3, (Math.random() - .5) * 2)) }); P.wait = true; } }
  /** the bird's shortest reaction to a leap from here, before luck adds up to LUCK seconds */
  react(p) { const P = this.pigeon, bot = p.kind === 'bot'; t1.subVectors(P.p, p.F.p); const d = t1.length(), near = .10 * (1 - smooth(.6, 1, d)) + (this.apart(p) ? .09 : 0); t1.divideScalar(d || 1); return lerp(.155, .36, P.tired) + clamp(t1.dot(P.fwd)) * .05 - P.alert * .13 + p.crouch * .05 + (this.easy ? .05 : 0) + (bot ? near * .5 - .04 : near); }
  /** a cat on other wood: the perch does not tremble under her paws, so the bird learns of her later */
  apart(p) { return !!p.b && p.b !== this.pigeon.b; }
  /** how likely this pounce is to succeed; the marker shows it */
  odds(p) { const P = this.pigeon, dx = P.p.x - p.F.p.x, dz = P.p.z - p.F.p.z; return clamp((this.react(p) + LUCK + .035 - flight(true, Math.hypot(dx, dz), P.p.y - p.F.p.y)) / LUCK); }
  pounce(p, T) { // a cat has left the branch towards the bird: who is faster?
    const P = this.pigeon; if (!P.landed || p.kind === 'remote') return; const t = this.react(p) + Math.random() * LUCK; this.pnc = { n: P.n, t, who: p, win: t > T - .035, why: P.alert > .45 ? 'seen' : P.p.distanceTo(p.F.p) > 1.15 ? 'far' : 'close' }; P.alert = Math.max(P.alert, .8);
  }
  pounced(p) { const P = this.pigeon; if (!P.landed || P.p.distanceTo(p.F.p) > .5) return; if (this.pnc?.who === p && !this.pnc.win) { this.emit('miss', { p, why: this.pnc.why }); this.pnc = null; this.scare(); return; } if (this.host) this.award(p); else { this.askCatch = P.n; this.holdBird(p); } }
  award(p) { if (this.phase !== 'play') return; p.feathers++; this.holdBird(p); this.phase = 'caught'; this.phaseT = 0; this.skip = false; this.winner = p.id; this.emit('catch', p); }
  holdBird(p) { const P = this.pigeon; P.mode = 'caught'; P.landed = false; P.by = p; P.t = 0; this.pnc = null; this.fx('catch', P.p, 1); this.plumes.burst(P.p, 14, V(0, 1.1, 0)); this.leaves.burst(P.p, 10, .3); this.scaleT = .28; this.zoomT = 1; }
  birdStep(dt) {
    const P = this.pigeon, T = this.tree; P.perchT = (P.perchT || 0) + dt; const st = P;
    if (P.mode === 'away') { P.p.set(Math.cos(this.startA + 2) * 9, T.height * .8 + 2, Math.sin(this.startA + 2) * 9); if (this.host && this.levelT > .8 && this.phase === 'play' && !this.menu) { const c = T.perch(this.R, this.players.map(p => p.F.p), null); if (c) { this.bird.visible(true); this.goPerch(c.b, c.s); } } }
    else if (P.mode === 'fly') {
      const F = P.fly; F.t += dt; if (F.to.b) { if (F.to.b.broken || F.to.s > F.to.b.len) { if (this.host) return this.relocate(); F.to = { p: F.e.clone().add(V(0, 1, 0)) }; } else T.surf(F.to.b, F.to.s, UP, F.e, P.up2 ||= V(), t2); } const u = clamp(F.t / F.T), w = lerp(u, 1 - (1 - u) * (1 - u), .55), k = 1 - w; t1.copy(P.p); // quartic through five points
      P.p.set(0, 0, 0).addScaledVector(F.a, k * k * k * k).addScaledVector(F.b, 4 * k * k * k * w).addScaledVector(F.m, 6 * k * k * w * w).addScaledVector(F.d, 4 * k * w * w * w).addScaledVector(F.e, w * w * w * w); (P.v ||= V()).subVectors(P.p, t1).multiplyScalar(1 / Math.max(dt, 1e-4)); const sp = Math.hypot(P.v.x, P.v.z); t2.copy(P.v); t2.y *= .5; if (sp > .15) { t2.normalize(); const yaw0 = Math.atan2(P.fwd.x, P.fwd.z), dy = angDiff(yaw0, Math.atan2(t2.x, t2.z)); P.bank = damp(P.bank || 0, clamp(-dy * 6, -.8, .8), 6, dt); P.fwd.lerp(t2, 1 - Math.exp(-11 * dt)).normalize(); } P.flare = smooth(.74, .94, u); P.flap = lerp(1, .85, smooth(.2, .5, u)) ; P.fold = 0; P.freq = lerp(9.5, 7, smooth(.05, .4, u)) + P.flare * 3; P.tuck = smooth(0, .15, u) * (1 - smooth(.72, .9, u)); P.up.copy(UP); P.flapT = (P.flapT || 0) + dt * P.freq; if (P.flapT > 1) { P.flapT -= 1; this.fx('flap', P.p, lerp(1, .5, smooth(0, .4, u))); }
      if (u >= 1) { if (F.to.b) { P.mode = 'perch'; P.b = F.to.b; P.s = F.to.s; P.landed = true; P.flap = 0; P.fold = 1; P.flare = 0; P.freq = 0; P.tuck = 0; P.fly = null; P.perchT = 0; T.impulse(P.b, P.s, .9); const tn = T.tan(P.b, P.s, t1); P.face = V(-tn.z, 0, tn.x).normalize(); if (P.face.dot(P.fwd) < 0) P.face.negate(); this.fx('rustle', P.p, .25); this.fx('coo', P.p, 1); } else if (!P.wait) { P.mode = 'gone'; this.bird.visible(false); } else { F.e.y += dt * .3; } }
    } else if (P.mode === 'perch') {
      if (P.b.broken || P.s > P.b.len) { if (this.host) this.relocate(); else this.scare(); return; } T.surf(P.b, P.s, UP, P.p, t1, t2); P.fwd.lerp(P.face, 1 - Math.exp(-6 * dt)).normalize(); P.up.copy(UP); if (!this.menu) this.brain(dt);
      if (this.pnc && P.mode === 'perch') { this.pnc.t -= dt; if (this.pnc.t <= 0) { const x = this.pnc; if (!x.win) { this.pnc = null; this.emit('miss', { p: x.who, why: x.why }); this.scare(); } } }
      if (P.alert < .3 && Math.random() < dt * .10) this.fx('coo', P.p, 1);
    } else if (P.mode === 'caught') { // held softly in the mouth, shown to everybody and kept until the next hunt
      P.t += dt; const b = P.by; if (P.t > .32) this.scaleT = 1; if (b) { b.proud = 1; const m = b.rig?.nosePos; b.fwd(t1); if (m && b.rig.headP) { P.p.copy(m).addScaledVector(t1, .012); P.p.y -= .135; } else P.p.copy(b.F.p).addScaledVector(t1, .13); t2.set(-t1.z, 0, t1.x); P.fwd.lerp(t2, 1 - Math.exp(-14 * dt)).normalize(); }
      const fight = 1 - smooth(.5, 1.3, P.t); P.flap = .85 * fight; P.fold = lerp(.86, .25, fight); P.freq = 11 * fight; P.flare = .6 * fight; P.tuck = .4; P.up.copy(UP); P.flapT = (P.flapT || 0) + dt * 11 * fight; if (P.flapT > 1) { P.flapT -= 1; this.fx('flap', P.p, .8 * fight); if (Math.random() < .5) this.plumes.burst(P.p, 1, V(0, .5, 0)); }
      if (P.t > 3.1) this.zoomT = 0; if (b && !this.players.includes(b)) { /* the cat herself has left the game */ P.by = null; P.v = V(0, 2, 0); P.wait = false; this.flyTo({ p: P.p.clone().add(V(6, 5, 6)) }); this.scaleT = 1; }
    }
    P.eye.copy(P.p); P.eye.y += .20; this.birdT = dt;
  }
  brain(dt) { // hears paws, sees movement; gusts hide both. Every cat has a distance at which the bird has had enough
    const P = this.pigeon; let want = 0, near = 9, loud = 0; const hush = 1 - .28 * clamp(this.wind.gust * 1.3), calm = (this.easy ? .85 : 1) * lerp(1, .78, P.tired);
    for (const p of this.players) {
      const d = p.F.p.distanceTo(P.p); if (d < .40 && p.mode === 'air' && p.air && !p.air.fall && p.kind !== 'remote' && this.pnc?.who !== p && P.alert < .8) return this.pounced(p); /* flying past within reach of a paw */
      near = Math.min(near, d); const v = clamp(p.noise, 0, 1.35), R = (.56 + .80 * v) * hush * calm * (this.apart(p) ? .75 : 1) * (this.place.wary || 1), w = smooth(R * 2.1, R, d); if (w > want) { want = w; loud = v; }
      if (p.hit > .85 && !p._heard && d < 3 && p.mode === 'limb') { p._heard = true; let r = p.b, q = P.b; while (r.level > 1) r = r.parent; while (q.level > 1) q = q.parent; P.alert += (r === q ? .24 : .08) * lerp(1.2, .6, p.crouch); } if ((p.hit || 0) < .3) p._heard = false;
    }
    P.alert = clamp(P.alert + (want > P.alert ? (want - P.alert) * (3.2 + 7 * loud) * dt : -.16 * dt)); P.twitch = Math.max(0, (P.twitch || 0) - dt * 5); if (P.alert > .72 && !P.twitch && Math.random() < dt * 2.2) { P.twitch = 1; this.fx('flap', P.p, .35); } P.fold = 1 - .34 * Math.sin(P.twitch * Math.PI) - .10 * P.tired;
    if (this.host) { if (!this.pnc && (P.alert > .92 || near < .32)) this.relocate(); else if (P.perchT > 38 && near > 2.6) { P.perchT = 0; P.tired = Math.max(0, P.tired - .1); this.relocate(); } }
  }

  // ------------------------------------------------------------ branches, sounds, dust
  snapBranch(k, by, quiet) {
    const P = this.tree.snap(k); if (!P) return; this.snaps.push(k); if (this.snaps.length > 40) this.snaps.shift(); splinters(this.tree, P, this.seed); this.fx('crack', P.at, 1, by); this.dust.crumbs(P.at, 26, V(0, .2, 0)); this.dust.puff(P.at, 5, .8); for (let i = 0; i < Math.min(P.list.length, 9); i++) this.leaves.burst(t1.fromArray(this.tree.cur, P.list[(i * 7) % P.list.length] * 3), 4, .3); if (by && !quiet) { this.emit('snap', by); for (const v of this.views) if (v.p === by) v.kick = 1; }
  }
  fx(k, p, a = 1, who) {
    if (k === 'land' || k === 'jump') { const g = p.y - this.gy(p.x, p.z, p.y + .05) < .1; audio.play(k, p, a); if (g && a > .2) this.dust.puff(p, Math.round(3 + 7 * a), a); if (g && this.env.leaves) { const n = this.env.leaves.stir(p, 0, 0, .14 + .26 * a, clamp(.25 + a * .7), 1); if (n > 2) audio.play('rustle', p, Math.min(1, n * .05)); } if (k === 'land') for (const v of this.views) if (v.p === who) v.kick = Math.max(v.kick, a); return; }
    if (k === 'claw' || k === 'scratch') this.dust.crumbs(p, k === 'scratch' ? 12 : 5); if (k === 'rustle') this.leaves.burst(p, Math.round(1 + 4 * a), .25); if (k === 'fall') { audio.play('yowl', p, .7, CATS[who.key].voice); this.emit('slip', who); return; } audio.play(k === 'creak' && a > .9 ? 'creak' : k, p, a, who ? CATS[who.key].voice : 1);
  }
  birdsong(dt, c) { // small birds chatter in the lulls, hush before a gust, then the canopy upwind starts to hiss
    const soon = Math.max(this.wind.peek(this.time + 1.5), this.wind.gust); this.songT = (this.songT ?? 2) - dt; if (soon > .42 && !this.gusty) { this.gusty = true; const d = this.wind.dir; audio.play('dreg', t2.set(c.x - d.x * 5, c.y + 2, c.z - d.z * 5), 1.5 + soon * 2); } else if (soon < .28) this.gusty = false;
    if (this.songT < 0) { this.songT = this.place.snow ? 7 + Math.random() * 9 : 1.6 + Math.random() * 5; if (!this.gusty) { const a = Math.random() * TAU, d = 5 + Math.random() * 6; audio.play('chirp', t2.set(c.x + Math.cos(a) * d, c.y + 1 + Math.random() * 3, c.z + Math.sin(a) * d)); } }
  }
  fell(p, h) { if (h > 1.6) p.falls = (p.falls || 0) + 1; this.emit('fell', { p, h }); }
  footfalls(p) { for (const s of p.rig.steps) { const a = clamp(.18 + s.v * .35) * (1 - .7 * p.crouch) * (s.front ? 1 : .7); if (s.tree) { if (p.mode === 'climb') { audio.play('claw', s.p, a * .8); if (Math.random() < .5) this.dust.crumbs(s.p, 2, s.n); } else { audio.play('step', s.p, a); if (this.slip && Math.random() < .5) this.dust.puff(s.p, 1, .3); } } else if (this.tree.site && s.p.y > this.env.gy(s.p.x, s.p.z) + .035) audio.play(this.place.tin && p.mode === 'ground' ? 'step' : 'step', s.p, a); else { audio.play(this.place.snow || this.place.sand ? 'snowstep' : 'leafstep', s.p, a * (this.place.sand ? .55 : 1)); if (this.place.snow || this.place.sand) { if (this.place.snow || s.v > 1.2) this.dust.puff(s.p, 1, .4); this.env.prints?.add(s.p, p.yaw + Math.PI); } else this.kick(s.p, p, clamp(s.v / 2.6), s.front ? .8 : 1.1); } } if (p.mode === 'ground' && p.v > 1.3) { p.rig.P[p.rig.id.hips] && this.kick(t5.copy(p.rig.P[p.rig.id.hips]).setY(p.F.p.y), p, clamp((p.v - 1) / 2) * .22, .9, 1); } }
  /** paws and the wake of a running cat in the fallen leaves */
  kick(at, p, k, r = 1, wake) { const L = this.env.leaves; if (!L || k < .05) return; const f = p.v * (wake ? .55 : .42), n = L.stir(at, Math.sin(p.yaw) * f, Math.cos(p.yaw) * f, (.07 + .10 * k) * r + (wake ? .10 : 0), k); if (n > 3) audio.play('rustle', at, Math.min(1, n * .06) * (wake ? .5 : 1)); }
  jostle(dt) { // two cats, one branch
    const Q = this.players; for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) { const a = Q[i], b = Q[j]; if (a.mode === 'limb' && b.mode === 'limb' && a.b === b.b) { const d = a.s - a.dir * a.L * .5 - b.s + b.dir * b.L * .5, m = .55; if (Math.abs(d) < m) { const k = (m - Math.abs(d)) * Math.sign(d || 1) * (1 - Math.exp(-22 * dt)) * .5; if (a.kind !== 'remote') { a.s += k; a.xv += (Math.random() - .5) * dt * 5; } if (b.kind !== 'remote') { b.s -= k; b.xv += (Math.random() - .5) * dt * 5; } } } if (a.mode === 'limb' && b.mode === 'limb' && a.b !== b.b) { let q = 9, A = null, B = null; for (const n of ['chest', 'hips', 'head']) for (const m of ['head', 'chest', 'hips']) { const e = a.rig.P[a.rig.id[n]], f = b.rig.P[b.rig.id[m]], d = e.distanceTo(f); if (d < q) { q = d; A = e; B = f; } } if (q < .17) for (const [x, sg] of [[a, 1], [b, -1]]) if (x.kind !== 'remote') { const k = (t1.subVectors(A, B).dot(x.F.t) * x.dir >= 0 ? 1 : -1) * sg; x.s = clamp(x.s + k * (.17 - q) * 7 * dt, this.tree.exit(x.b), x.b.len - .05); } } for (const [x, y] of [[a, b], [b, a]]) if (x.mode === 'climb' && x.kind !== 'remote' && y.rig && (y.mode === 'climb' || y.mode === 'limb')) { let q = 9; const T = this.tree; for (const n of ['chest', 'hips']) for (const m of ['head', 'chest', 'hips']) { const A = x.rig.P[x.rig.id[n]], B = y.rig.P[y.rig.id[m]]; q = Math.min(q, A.distanceTo(B)); } if (q < .23) { T.axis(x.b, x.s, t1); const c = y.rig.P[y.rig.id.spine3], da = angDiff(Math.atan2(c.z - t1.z, c.x - t1.x), x.th); x.th += Math.sign(da || (x.id < y.id ? 1 : -1)) * (.23 - q) * 16 * dt / Math.max(.1, T.radiusAt(x.b, x.s)); } } for (const [x, y] of [[a, b], [b, a]]) if (x.clawT === x.t && x.t > .1 && y.kind !== 'remote' && x.F.p.distanceTo(y.F.p) < .62 && y.mode === 'limb') { y.xv += (Math.random() < .5 ? -1 : 1) * 1.7; y.v *= .3; this.fx('mrr', x.F.p, 1, x); this.emit('swat', { x, y }); } }
  }

  // ------------------------------------------------------------ time
  sub(h) {
    this.time += h; this.levelT += h; this.t0f = (this.t0f || 0) + 1; this.windV.copy(this.wind.sample(this.time)); G.uWind.value.copy(this.windV); for (const p of this.players) { if (p.kind === 'bot') think(p, h, this); if (p.kind === 'remote') p.follow(h); else p.update(h); } this.jostle(h); const L = this.tree.loads; L.length = 0; for (const p of this.players) if (p.load.b) L.push(p.load); if (this.pigeon.mode === 'perch') L.push(this.bl ||= { b: null, s: 0, w: 3.4 }), this.bl.b = this.pigeon.b, this.bl.s = this.pigeon.s; this.tree.step(h, this.windV, this.time); this.birdStep(h);
  }
  tick(real) {
    if (!this.tree || this.phase === 'load') return; const dt = Math.min(real, .06); this.real += dt; this.slow = damp(this.slow, this.scaleT, this.scaleT < this.slow ? 14 : 3, dt); this.zoom = damp(this.zoom, this.zoomT || 0, 4, dt); if (this.phase === 'caught') { this.phaseT += dt; if (this.phaseT > 1.6 && this.views.some(v => v.p.in.jump)) this.skip = true; if (this.host && this.phaseT > (this.skip ? 0 : 6.2)) { this.phase = 'next'; this.emit('next'); } }
    for (const v of this.views) { if (v.dev === 'none') continue; const o = read(v.dev, v.p.in, this.sens); v.look(o.lx, o.ly, o.w); v.point(dt); if (this.frozen) Object.assign(v.p.in, { x: 0, y: 0, jump: false, claw: false }); }
    const d = dt * this.slow, n = Math.max(1, Math.ceil(d * 60 - .25)); for (let i = 0; i < n; i++) this.sub(d / n);
    for (const p of this.players) { p.surf.begin(p.F.p); p.rig.update(d, p.st, p.surf); this.sound(p); this.footfalls(p); p.cat.upload(d); } const P = this.pigeon; if (P.mode !== 'gone' && P.mode !== 'away') this.bird.update(d, { pos: P.p, fwd: P.fwd, up: P.up, fold: P.fold, flap: P.flap, freq: P.freq, flare: P.flare, alert: P.alert, tuck: P.tuck, bank: P.bank });
    this.env.leaves?.update(d, this.windV); for (let i = 0; i < 4; i++) { const p = this.players[i], A = G.uCats.value; if (!p) { A[i * 2].y = A[i * 2 + 1].y = -99; continue; } const a = p.rig.P[p.rig.id.chest], b = p.rig.P[p.rig.id.hips], y = p.F.p.y; A[i * 2].set(a.x, y, a.z, .19 + .02 * clamp(p.v, 0, 3)); A[i * 2 + 1].set(b.x, y, b.z, .19 + .02 * clamp(p.v, 0, 3)); }
    const gy = (x, z, y) => this.gy(x, z, y); this.leaves.update(d, this.windV, this.wind.gust, this.tree, gy); this.dust.update(d, this.windV); this.plumes.update(d, this.windV, gy); for (const v of this.views) { v.update(dt); if (!isFinite(v.cam.position.x + v.cam.position.y + v.cam.position.z + v.cam.quaternion.x)) { v.reset(); v.update(dt); } } G.uTime.value = this.time; const v0 = this.views[0]; if (v0) { audio.listener(v0.cam.position, v0.cam.getWorldDirection(t1)); audio.ambience(this.wind.power, this.place.snow ? 1 : 0, v0.p.mode === 'limb' && v0.p.v < .05 && this.menu || v0.p.proud ? 1 : 0); this.birdsong(dt, v0.cam.position); }
  }
  render(W, H, layout) {
    const n = this.views.length; if (!n || !this.tree) return; const L = this.env.light, r = this.r; this.frame++; if (!L.shadow.map) { r.shadowMap.needsUpdate = true; r.setRenderTarget(null); r.render(this.scene, this.views[0].cam); } else if (this.frame % this.q.every === 0 || this.frame < 5) r.shadowMap.needsUpdate = true; G.uShadow.value = L.shadow.map.depthTexture; G.uShadowM.value = L.shadow.matrix; G.uShadowOn.value = 1;
    this.views.forEach((v, i) => { const c = v.p.center(t1), R = v.rect; G.uFade.value.set(c.x, c.y, c.z, this.menu ? 0 : .29); { const q = this.pigeon; G.uPrey.value.set(q.p.x, q.p.y + .11, q.p.z, this.menu || q.mode === 'away' || v.dev === 'free' ? 0 : .23); } { const A = G.uFadeA.value, q = v.p.rig, B = v.p.mode === 'limb' || v.p.mode === 'climb' || v.p.mode === 'hang' ? v.p.b : null; G.uOwn.value.set(B ? B.first : -9, B ? B.first + B.n - 1 : -9, v.cut || 0); if (this.menu || !q) A.set(0, 0, 0); else { const h = q.P[q.id.head], b = q.P[q.id.hips]; G.uFade.value.set((h.x + b.x) / 2, (h.y + b.y) / 2 + .02, (h.z + b.z) / 2, .29); A.subVectors(h, b).multiplyScalar(.5); t2.copy(v.cam.position).sub(t3.set(G.uFade.value.x, G.uFade.value.y, G.uFade.value.z)).normalize(); A.addScaledVector(t2, -A.dot(t2)); } } const px = 2 * Math.tan(v.cam.fov * Math.PI / 360) / (R.h * this.res); for (const p of this.players) { const d = v.cam.position.distanceTo(p.center(t2)), k = clamp((R.h * this.res / 820) * (1.15 / Math.max(d, .3)), .05, 1); p.cat.setDetail(k, px); const q = p.rig, near = Math.min(...['head', 'chest', 'spine2', 'hips'].map(b => v.cam.position.distanceTo(q.P[q.id[b]]))); p.cat.show(p === v.p || near > (p.cat.shown === false ? .34 : .27)); } for (const o of this.views) o.hint.show(o === v); const foc = v.cam.position.distanceTo(c); if (this.env.fume) this.env.fume.uniforms.uH.value = R.h * this.res * .5; this.dust.u.uScale.value = R.h * this.res / (2 * Math.tan(v.cam.fov * Math.PI / 360)); this.post.render(i, this.scene, v.cam, R, { ...this.place, focus: v.focus || foc, aperture: v.aperture ?? .17, motionBlur: this.still ? 0 : .45, vig: (this.place.vig ?? .4) * (this.menu ? 1.1 : 1), flash: 0 }, this.res); });
  }
}
