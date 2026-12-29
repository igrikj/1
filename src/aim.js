// The mouse pointer leads the cat: a point on the screen becomes a way along the wood, over the ground, or a leap.
import * as THREE from 'three'; import { clamp, angDiff, lerp, smooth } from './core.js'; import { under, pointed } from './deck.js';
const V = () => new THREE.Vector3(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), sA = { x: 0, y: 0, w: 0 }, sB = { x: 0, y: 0, w: 0 }, isStem = b => b.leader || !b.parent && !b.kind, sC = { x: 0, y: 0, w: 0 }, UP = new THREE.Vector3(0, 1, 0), NEAR = .16;

/** the pointer as one window sees it. Screen lengths are in half heights of the picture, so they mean the same on any window. */
export class Pointer {
  constructor() { this.m = new THREE.Matrix4(); this.o = V(); this.d = V(); this.r = V(); this.x = 0; this.y = 0; this.key = 0; }
  set(cam, u, w) { cam.updateMatrixWorld(); this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.a = cam.aspect; this.f = cam.projectionMatrix.elements[5]; this.x = u * this.a; this.y = w; this.o.copy(cam.position); this.d.set(u, w, .5).unproject(cam).sub(this.o).normalize(); this.r.setFromMatrixColumn(cam.matrixWorld, 0); return this; }
  /** where a point stands on the screen; w is its depth, not above zero when behind the lens */
  at(x, y, z, o) { const e = this.m.elements, w = e[3] * x + e[7] * y + e[11] * z + e[15], q = 1 / Math.max(w, 1e-3); o.w = w; o.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * q * this.a; o.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * q; return o; }
  /** height of a point on the screen */
  off0(p) { return this.at(p.x, p.y, p.z, sC).y; }
  off(p) { const s = this.at(p.x, p.y, p.z, sC); return s.w < .05 ? 9 : Math.hypot(s.x - this.x, s.y - this.y); }
}

/** The wood under the pointer: branch, place on it, how far off on the screen. The branch chosen before is kept until another is clearly nearer. */
function pick(p, C) {
  const T = p.tree; if (p.pkT > p.t - .05 && p.pkT <= p.t && p.pk?.T === T) return p.pk; p.pkT = p.t; const c = T.cur, B = T.branches, ok = p.pkOk ||= [], S = p.pkS?.length >= T.nodes * 3 ? p.pkS : p.pkS = new Float32Array(T.nodes * 3), old = p.pk?.T === T && p.pk.b, o = p.F.p;
  for (let i = 0; i < B.length; i++) { const b = B[i], q = b.parent; b.ix = i; ok[i] = T.climbable(b) && (!q || ok[q.ix] && b.len >= .3 && (q === T.trunk || q.leader ? b.s0 < T.topOf(q) + .1 : b.s0 > T.exit(q) + .02 && b.s0 < q.len - .1)); }
  for (let i = 0; i < B.length; i++) if (ok[i]) for (let k = B[i].first, n = k + B[i].n; k < n; k++) { C.at(c[k * 3], c[k * 3 + 1], c[k * 3 + 2], sA); S[k * 3] = sA.x; S[k * 3 + 1] = sA.y; S[k * 3 + 2] = sA.w; }
  const me = C.at(o.x, o.y, o.z, sB).w; let best = 1e9, R = null;
  for (let i = 0; i < B.length; i++) {
    if (!ok[i]) continue; const b = B[i], stem = isStem(b), top = stem ? T.topOf(b) : b.len - .08;
    for (let j = 1; j < b.n; j++) {
      const k = (b.first + j) * 3, a = k - 3, wa = S[a + 2], wb = S[k + 2]; if (T.piece[b.first + j] || wa < .08 || wb < .08 || b.cum[j - 1] > top) continue; const ex = S[k] - S[a], ey = S[k + 1] - S[a + 1], gx = C.x - S[a], gy = C.y - S[a + 1], L = ex * ex + ey * ey + 1e-9, t = clamp((gx * ex + gy * ey) / L), dx = gx - ex * t, dy = gy - ey * t, w = lerp(wa, wb, t), rad = lerp(b.rad[j - 1], b.rad[j], t), r = rad * C.f / w, q = Math.hypot(dx, dy), d = Math.max(0, q - r);
      if (d > best + .16) continue; const x = lerp(c[a], c[k], t), y = lerp(c[a + 1], c[k + 1], t), z = lerp(c[a + 2], c[k + 2], t), sc = d + .02 * Math.hypot(x - o.x, y - o.y, z - o.z) + .015 * w + (stem ? .02 : 0) + (w < me - .35 ? .05 : 0) - (b === old ? .03 : 0);
      if (sc < best) { best = sc; R = { T, b, s: Math.min(top, b.cum[j - 1] + (b.cum[j] - b.cum[j - 1]) * t), d, w, q: clamp((dx * ey - dy * ex) / Math.sqrt(L) / Math.max(r, 1e-4), -1, 1), x, y, z }; }
    }
  }
  const P = p.game.pigeon; if (P?.landed && P.b && ok[P.b.ix]) { const q = P.p, s = C.at(q.x, q.y + .09, q.z, sB), d = Math.hypot(s.x - C.x, s.y - C.y); if (s.w > .1 && d < Math.max(.05, .13 * C.f / s.w)) R = { T, b: P.b, s: Math.min(P.s, P.b.len - .1), d: 0, w: s.w, q: 0, x: q.x, y: q.y, z: q.z }; } // the bird itself: her branch, whatever else lies behind it
  else if (P?.landed && P.b?.ghost) { const s = C.at(P.p.x, P.p.y + .09, P.p.z, sB); if (s.w > .1 && Math.hypot(s.x - C.x, s.y - C.y) < Math.max(.05, .13 * C.f / s.w)) R = null; }
  if (R && T.site) { const h = under(p, C); if (h.t && h.t < Math.hypot(R.x - C.o.x, R.y - C.o.y, R.z - C.o.z) - .2) R = null; } // behind a wall
  return p.pk = R;
}
/** first step of the way from the cat's branch to the picked one: a fork to take, a place on this branch, or back down */
function way(p, K) { let x = K.b, kid = null; while (x && x !== p.b) { kid = x; x = x.parent; } return x ? kid ? { kid, s: kid.s0 } : { s: K.s } : { down: true }; }

/** What the hand pointed at, kept in the world: the lens follows the cat, so what lies under a resting cursor changes all the time, and the goal must not. */
function take(p, C, sgn) {
  p.pkT = -1; const K = pick(p, C), G = { T: p.tree, sgn, px: C.px, py: C.py, t: p.t, K: null, done: false }; if (p.mode === 'ground') overGround(p, C, K, G); else if (K && K.d < NEAR) G.K = K;
  if (G.K && isStem(K.b)) { v1.set(C.o.x - K.x, 0, C.o.z - K.z).normalize(); const q = K.q, c = Math.sqrt(1 - q * q), rx = -v1.z, rz = v1.x, sg = (rx * C.r.x + rz * C.r.z > 0 ? 1 : -1) * (screenUp(p, C) ? 1 : -1); G.az = Math.atan2(v1.z * c + rz * sg * q, v1.x * c + rx * sg * q); }
  return p.goal = G;
}
/** the goal in force: taken anew when the button goes down, when the hand moves the mouse or turns the lens, never by itself */
function goal(p, C, my) {
  const G = p.goal, sgn = Math.sign(my); if (G && G.T === p.tree && G.sgn === sgn && Math.hypot(C.px - G.px, C.py - G.py) < 10 && !(C.turned && p.t - G.t > .2) && !(G.K && G.K.b.broken) && (p.mode !== 'ground' || G.K || G.x !== undefined)) return G; return take(p, C, sgn);
}
/** a leap starts: whatever the cursor shows now is where she is going */
export const retake = p => { if (p.goal) take(p, p.cur, p.goal.sgn); };
/** the place of the goal for a mark on the picture, or null */
export function goalAt(p, o) { const G = p.goal; if (!G || G.done || G.sgn < 0) return null; if (G.K) { if (G.K.b.broken) return null; p.tree.axis(G.K.b, G.K.s, o); if (G.az !== undefined) { const r = p.tree.radiusAt(G.K.b, G.K.s); o.x += Math.cos(G.az) * r; o.z += Math.sin(G.az) * r; } return o; } return G.hit ? o.set(G.x, p.game.gy(G.x, G.z, G.y === undefined ? undefined : G.y + .1) + .03, G.z) : null; }

/** Turns the keys into movement towards the pointer (forward) or away from it (back). Returns false where the keys keep their old meaning. */
export function follow(p, mx, my) {
  const C = p.cur, T = p.tree, W = p.wv ||= V(), o = p.F.p; p.fork = null; p.lat = null; p.only = undefined; if (!my) { if (p.stun <= 0) p.goal = null; if (p.mode !== 'limb' && p.mode !== 'hang') return false; }
  let G = my ? goal(p, C, my) : null, K = G?.K; const lon = Math.min(1, Math.abs(my));
  if (p.mode === 'ground') {
    if (G.self && my < 0) return false; let y = p.yaw, k = 1;
    if (!G.self) {
      const q = p.p; let x = G.x, z = G.z, hit = G.hit; if (K && T.site) { let r = K.b; while (r.parent) r = r.parent; if (r.leader && (K.b === r || K.y - q.y > .75)) { T.axis(r, Math.min(r.len, .55), v3); x = v3.x; z = v3.z; hit = false; } else { x = K.x; z = K.z; hit = true; } } else if (K && !(K.b.parent && !K.b.leader && K.y - q.y < 1.1)) { T.axis(T.trunk, .55, v3); x = v3.x; z = v3.z; hit = false; } else if (K) { x = K.x; z = K.z; hit = true; }
      const dx = x - q.x, dz = z - q.z, l = Math.hypot(dx, dz); y = Math.atan2(dx, dz); if (my > 0 && hit) { if (l < .28 || G.done) { G.done = true; if (!p.auto) { const N = overGround(p, C, null, {}); if (N.hit && !N.self && Math.hypot(N.x - q.x, N.z - q.z) > 1 && Math.abs(angDiff(p.yaw, Math.atan2(N.x - q.x, N.z - q.z))) < .6) { take(p, C, 1); return follow(p, mx, my); } } return stand(p); } k = clamp(l / .9, .3, 1); }
    } else if (!C.key) { G.done = true; return stand(p); }
    y += Math.atan2(-mx, my); W.set(Math.sin(y), 0, Math.cos(y)); p.want = W; p.mx = mx; p.my = my; p.mag = Math.min(1, Math.hypot(mx, my)) * k; return true;
  }
  C.at(o.x, o.y, o.z, sA); const cx = C.x - sA.x, cy = C.y - sA.y, cl = Math.hypot(cx, cy);
  if (p.mode === 'climb') {
    const b = p.b, r = T.radiusAt(b, p.s); let up, lat = 0, kid = null; p.only = null;
    if (my < 0) { const g = K && way(p, K); up = G.cup ??= g && (g.down || g.s < p.s - .1) ? 1 : -1; /* away: down, unless that is where the cursor is */ }
    else if (K) {
      const g = way(p, K); kid = p.only = g.kid || null; if (g.down) up = -1;
      else if (g.kid) { const k = g.kid; T.tan(k, .12, v1); const da = angDiff(p.th, Math.atan2(v1.z, v1.x)), e = g.s - p.s, hold = k.leader ? .7 : (k.rad[0] + .05) / r + .2; up = clamp(e / .12, -1, 1); lat = clamp(da * r / .10, -1, 1); if (Math.abs(da) < hold && Math.abs(e) < .12) up = .5; }
      else {
        const e = K.s - p.s, da = angDiff(p.th, G.az ?? p.th) * r; up = Math.abs(e) < .05 || !b.parent && K.s > .25 && K.s < .85 && p.s < .95 ? 0 : clamp(e / .15, -1, 1); lat = Math.abs(da) < .05 ? 0 : clamp(da / .14, -1, 1); if (up) G.way = Math.sign(up); if (!up && !lat) G.done = true;
        if (G.done) { up = lat = 0; if (!p.auto) { p.pkT = -1; const N = pick(p, C); if (N && N.b === b && N.d < NEAR && (N.s - p.s) * (G.way || 1) > .2) { take(p, C, 1); return follow(p, mx, my); } } } // the stem goes on under the cursor: keep climbing
      }
    } else {
      T.tan(b, p.s, v1); const nx = nxOf(p), nz = nzOf(p), e = .2; C.at(o.x + v1.x * e, o.y + v1.y * e, o.z + v1.z * e, sB); up = cx * (sB.x - sA.x) + cy * (sB.y - sA.y); C.at(o.x - nz * e, o.y, o.z + nx * e, sB); lat = cx * (sB.x - sA.x) + cy * (sB.y - sA.y); const l = Math.hypot(up, lat); if (cl < .06 || l < 1e-6) { up = 1; lat = 0; } else { up /= l; lat /= l; }
    }
    if (up || lat) [up, lat] = around(p, kid, up, lat, r);
    if (Math.abs(mx) > .15) { const rd = -nzOf(p) * C.r.x + nxOf(p) * C.r.z; if (Math.abs(rd) > .25 || !p.lr) p.lr = Math.sign(rd) || 1; lat = clamp(lat + mx * p.lr, -1, 1); }
    p.want = W.set(0, 0, 0); p.lat = lat * lon; p.my = up * lon; p.mx = mx; p.mag = lon; return true;
  }
  if (p.mode === 'limb' || p.mode === 'hang') {
    const b = p.b; if (!b || b.broken) return false; const t = T.tan(b, clamp(p.s, 0, b.len), v1), h = Math.hypot(t.x, t.z), dir = p.dir; let sg = 0;
    if (my) {
      if (K && my > 0) { const g = way(p, K); if (g.down) sg = -1; else { const ds = g.s - p.s; if (g.kid) { sg = Math.sign(ds) || dir; p.fork = g.kid; } else if (!G.done) { sg = Math.abs(ds) < (ds * dir < 0 ? .26 : .05) ? 0 : Math.sign(ds); if (!sg) G.done = true; } } }
      else { // no wood under the cursor, or backing away: one decision per branch and press, or the drifting lens would turn her round
        if (G.sb !== b) { G.sb = b; const g = K && way(p, K), ds = g ? g.down ? -1 : g.s - p.s : 0; if (g) G.sg = Math.abs(ds) < .3 ? dir : Math.sign(ds); else { T.axis(b, Math.min(b.len, p.s + .25), v2); C.at(v2.x, v2.y, v2.z, sB); T.axis(b, Math.max(0, p.s - .25), v2); C.at(v2.x, v2.y, v2.z, sC); const ex = sB.x - sC.x, ey = sB.y - sC.y, q = (cx * ex + cy * ey) / (Math.hypot(ex, ey) || 1); G.sg = cy < -.45 && Math.abs(cx) < -cy && Math.abs(q) < .8 * cl ? -1 : Math.abs(q) < .07 ? dir : Math.sign(q); } /* well below her: back to the trunk, the way down */ if (my < 0) G.sg = -G.sg; }
        sg = G.sg;
      }
      if (sg) p.sgL = sg;
    }
    W.set(t.x, 0, t.z).multiplyScalar(h > .02 ? sg * lon * Math.max(.35, h) / (h * h) : 0); v2.crossVectors(t, UP).normalize().multiplyScalar(dir); const d = v2.dot(C.r); if (Math.abs(d) > .25 || !p.sgR) p.sgR = Math.sign(d) || 1; W.addScaledVector(v2, p.sgR * mx); // leaning stays on the side keys, as the picture shows it
    p.want = W; p.mx = mx; p.my = p.mode === 'hang' ? my : sg * dir * lon; p.mag = Math.min(1, Math.hypot(mx, my)); return true;
  }
  return false;
}
/** Limbs that are not the goal: she leans to the side of them, and where that is not enough steps over the root of the limb (see lift). */
function around(p, goal, up, lat, r) {
  const T = p.tree; for (const q of p.b.kids) {
    if (q === goal || q.leader || q.broken || !T.climbable(q)) continue; const ds = q.s0 - p.s, half = Math.min(2.2, (q.rad[0] + .085) / r + .12); if (ds < -.36 || ds > .42) continue; T.tan(q, .12, v2); const da = angDiff(p.th, Math.atan2(v2.z, v2.x)), ad = Math.abs(da); if (ad > half) continue;
    if (up > 0 && ds > -.12 || up < 0 && ds < .06) { const away = Math.abs(lat) > .3 && ad < half * .6 ? Math.sign(lat) : -Math.sign(da) || 1; lat = away * clamp((half - ad) * r / .05, .45, 1); up *= .62; break; }
  } return [up, lat];
}
/** how far her body has to stand off the stem here to clear the root of a limb she is passing */
export function lift(p, s, th) {
  const T = p.tree, b = p.b, r = T.radiusAt(b, s); let h = 0; for (const q of b.kids) { if (q === p.only || q.leader || q.broken || !T.climbable(q)) continue; const ds = Math.abs(q.s0 - s); if (ds > .3) continue; T.tan(q, .12, v2); const ad = Math.abs(angDiff(th, Math.atan2(v2.z, v2.x))), half = (q.rad[0] + .085) / r + .12; h = Math.max(h, (q.rad[0] + .045) * smooth(.30, .10, ds) * smooth(half, half * .45, ad)); } return h;
}
const nxOf = p => Math.cos(p.th), nzOf = p => Math.sin(p.th);
const stand = p => { p.want = p.wv.set(0, 0, 0); p.mx = p.my = p.mag = 0; return true; };
/** does the stem run upwards on the screen here */
function screenUp(p, C) { const o = p.F.p; C.at(o.x, o.y, o.z, sB); const y = sB.y; C.at(o.x, o.y + .2, o.z, sB); return sB.y >= y; }

/** On the ground: the spot under the pointer, or the wood under it. Writes x, z, hit (a real spot, not the horizon), self (the cat herself) or K into G. */
function overGround(p, C, K, G) {
  const q = p.p, d = C.d, far = 14, hd = Math.hypot(d.x, d.z) || 1e-6, c = p.F.p; C.at(c.x, c.y + .10, c.z, sA); G.self = sA.w > 0 && Math.hypot(C.x - sA.x, C.y - sA.y) < Math.min(.2, .075 * C.f / sA.w); if (p.tree.site) { const h = under(p, C), l = h.t ? 0 : far; G.hit = !!h.t; G.x = h.t ? h.x : C.o.x + d.x / hd * far; G.z = h.t ? h.z : C.o.z + d.z / hd * far; G.y = h.t ? h.y : undefined; const P = p.game.pigeon; if (P?.landed && P.b?.ghost) { const s = C.at(P.p.x, P.p.y + .09, P.p.z, sB); if (s.w > .1 && Math.hypot(s.x - C.x, s.y - C.y) < Math.max(.05, .13 * C.f / s.w)) { G.x = P.p.x; G.y = P.p.y; G.z = P.p.z; G.hit = true; } } if (!G.self && K && K.d < (G.hit ? .02 : NEAR)) G.K = K; return G; } let t = far / hd; G.hit = false; if (d.y < -.01) { const u = (q.y - C.o.y) / d.y; if (u > 0 && u < t) { t = u; G.hit = true; } }
  G.x = C.o.x + d.x * t; G.z = C.o.z + d.z * t; if (!G.self && K && K.d < (G.hit ? .012 : NEAR) && !(G.hit && K.w > t) && (K.b.parent || K.s > .25)) G.K = K; return G;
}
/** flat direction to the pointer, for a leap with nowhere to land */
export function towards(p, o) {
  const C = p.cur, c = p.F.p; if (p.mode === 'ground') { const G = overGround(p, C, null, {}); o.set(G.x - p.p.x, 0, G.z - p.p.z); return G.self || o.lengthSq() < 1e-4 ? p.fwd(o) : o.normalize(); }
  C.at(c.x, c.y, c.z, sA); const cx = C.x - sA.x, cy = C.y - sA.y; o.set(C.d.x, 0, C.d.z).normalize().multiplyScalar(cy).addScaledVector(v4.set(C.r.x, 0, C.r.z), cx); if (o.lengthSq() < .004) p.fwd(o); o.y = 0; if (p.mode === 'climb') { const nx = nxOf(p), nz = nzOf(p); o.normalize(); const k = Math.max(0, .45 - o.x * nx - o.z * nz); o.x += nx * k; o.z += nz * k; } // never into the bark return o.lengthSq() > 1e-6 ? o.normalize() : o.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
}

/** Where a leap would land: of all places in reach, the one nearest to the pointer on the screen, provided the leap brings her closer to it. */
export function landing(p) {
  const T = p.tree, C = p.cur, o = p.F.p, J = p.def.jump, maxD = 2.05 * J, maxU = 1.15 * J, a = v3; C.at(o.x, o.y + .08, o.z, sA); const ox = sA.x, oy = sA.y, own = Math.hypot(C.x - ox, C.y - oy); let best = 1e9, R = null;
  for (const b of T.limbs) {
    if (b.leader || !T.climbable(b)) continue; const st = b.level === 1 ? .16 : .13;
    for (let s = T.exit(b) + (b.level === 1 ? .10 : .05); s < b.len - .08; s += st) {
      T.axis(b, s, a); const dx = a.x - o.x, dy = a.y - o.y, dz = a.z - o.z, h = Math.hypot(dx, dz); if (h > maxD || dy > maxU || dy < -1.9 || h < .30 && dy < .25 || h * h / (maxD * maxD) + Math.max(0, dy) ** 2 / (maxU * maxU) > 1 || p.mode === 'limb' && b === p.b && Math.abs(s - p.s) < 1) continue;
      const d = C.off(a); if (d > .10 && d > own * .9) continue; const sc = d + .03 * h - Math.min(T.radiusAt(b, s), .035) * 1.2; if (sc < best && !p.blocked(o, a)) { best = sc; R = { b, s, kind: 'limb', d: h, off: d }; }
    }
  }
  for (const tr of T.stems ||= [T.trunk, ...T.limbs.filter(b => b.leader)]) {
    if (tr.broken || p.mode === 'climb' && tr === p.b) continue; const top = T.topOf(tr);
    for (let s = tr.parent ? .3 : .7; s < top; s += .12) { T.axis(tr, s, a); const dx = a.x - o.x, dz = a.z - o.z, h = Math.hypot(dx, dz), r = T.radiusAt(tr, s); if (Math.abs(a.y - o.y - .4) > .5 || h - r > maxD * .85 || h < .25) continue; const w = C.at(a.x, a.y, a.z, sB).w, d = Math.max(0, C.off(a) - r * C.f / Math.max(w, .1)); if (d > .10 && d > own * .9) continue; const sc = d + .03 * h + .04; if (sc < best) { best = sc; R = { b: tr, s, kind: 'trunk', th: Math.atan2(-dz, -dx), d: h, off: d }; } }
  }
  if (T.site) R = pointed(p, C, R, best, own);
  const P = p.game.pigeon; if (P?.landed) { // on the bird, on the wood beside it, or nearer to it than to any other place
    const q = P.p, s = C.at(q.x, q.y + .1, q.z, sB), w = s.w, px = s.x - ox, py = s.y - oy, d = Math.hypot(s.x - C.x, s.y - C.y), co = (px * (C.x - ox) + py * (C.y - oy)) / (Math.hypot(px, py) * own + 1e-6), at = d < .14 || p.beside(R);
    if (w > 0 && (at || d < (R ? R.off : 9) && (d < Math.max(.28, .45 * C.f / w) || co > .77 && own > .1))) { const t = p.prey(at ? 1.8 : 1.5); if (t) { t.off = d; return t; } }
  }
  if (R && R.kind !== 'deck') R.p = p.spot(R, V()); return R;
}
