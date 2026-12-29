// Cats among floors and walls: walking, stepping up, letting oneself down, leaps to a place on a roof or a seat, and how computer cats find their way.
import * as THREE from 'three';
import { clamp, lerp, smooth, damp, angDiff } from './core.js';
import { STEP, BODY, DROP } from './site.js'; import { flight } from './player.js'; import { Way } from './way.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), v1 = V(), v2 = V(), v3 = V();

/** one step on her feet */
export function walk(p, dt) {
  const g = p.game, T = p.tree, d = p.def, w = p.want, q = p.p, y0 = q.y; p.low = damp(p.low || 0, smooth(.34, .23, T.room(q.x, q.z, q.y)), 10, dt); p.x = damp(p.x, 0, 6, dt); p.dy = (p.dy || 0) * Math.exp(-13 * dt);
  const close = !T.fits(q.x + Math.sin(p.yaw) * .30, q.z + Math.cos(p.yaw) * .30, q.y), max = lerp(3.0, .55, p.crouch) * d.speed * (T.under(q) ? .66 : 1) * (close ? .7 : 1), sp = p.mag * (p.mag > .92 ? max : max * .55);
  if (p.mag > .06) { const df = angDiff(p.yaw, Math.atan2(w.x, w.z)); p.yaw += clamp(df, -1, 1) * Math.min(1, dt * lerp(10, 6, clamp(p.v / 3))); p.v = damp(p.v, sp * clamp(1.15 - Math.abs(df) * .6, .1, 1), 5, dt); } else p.v = damp(p.v, 0, 7, dt);
  const dx = Math.sin(p.yaw), dz = Math.cos(p.yaw), l = p.v * dt; let h = y0;
  const can = (x, z) => { h = T.floor(x, z, y0 + STEP); if (h < y0 - .21) return 2; if (!T.fits(x, z, h) && T.fits(q.x, q.z, y0)) return 0; if (h > y0 + .03 && T.floor(x + dx * .09, z + dz * .09, h + STEP) - h > .135) return 0; return 1; }; // walls, and slopes too steep for paws
  let c = 1; if (l > 1e-5) {
    const R = g.arena, x = q.x + dx * l, z = q.z + dz * l; c = can(x, z); if (c === 1) { q.x = x; q.z = z; } else { let ok = false; for (const [ax, az] of Math.abs(dx) > Math.abs(dz) ? [[dx, 0], [0, dz]] : [[0, dz], [dx, 0]]) if (Math.abs(ax + az) > (c === 2 ? .62 : .28) && can(q.x + ax * l, q.z + az * l) === 1) { q.x += ax * l; q.z += az * l; ok = true; break; } if (!ok) { h = y0; p.v *= Math.exp(-9 * dt); } }
    const r = Math.hypot(q.x, q.z); if (r > R) { q.x *= R / r; q.z *= R / r; h = T.floor(q.x, q.z, y0 + STEP); }
  } else h = Math.max(T.floor(q.x, q.z, y0 + .06), y0 - .3);
  if (Math.abs(h - y0) > .012 + l * 1.2) p.dy += y0 - h; q.y = h; if (h < y0 - .25) { q.y = y0; p.vel.set(dx * p.v, 0, dz * p.v); return p.fall(0); }
  p.push2 = c === 1 || p.mag < .3 ? 0 : (p.push2 || 0) + dt; if (p.push2 > (c === 2 ? .16 : .10) && p.cool <= 0 && !p.coil) { p.push2 = 0; const t = c === 2 ? below(p, dx, dz) : above(p, dx, dz); if (t) { p.target = null; p.aimed = t; p.jump(); return; } }
  for (const b of T.stems) { const A = b.pts[0].y, B = b.pts[b.n - 1].y, s = clamp((q.y + .02 - A) / (B - A)) * b.len; if (q.y < A || B < q.y + .45) continue; T.axis(b, s, v1); const ex = q.x - v1.x, ez = q.z - v1.z, e = Math.hypot(ex, ez), rr = T.radiusAt(b, s) + .105; if (e > rr) continue; const nx = ex / e, nz = ez / e; if (p.mag > .3 && -(dx * nx + dz * nz) > .35) { p.b = b; p.th = Math.atan2(nz, nx); p.s = Math.min(s + .30, T.topOf(b)); p.vs = 1.2 + p.v * .35; p.foot = s + .15; p.setMode('climb'); p.fx('claw', null, 1); p.v = 0; return; } }
}
/** the ledge in front of her nose, if a small hop gets her onto it */
export function above(p, dx, dz) { const q = p.p, T = p.tree; for (const r of [.17, .24, .32, .42]) { const x = q.x + dx * r, z = q.z + dz * r, h = T.ledge(x, z, q.y + STEP * .8, q.y + .66 * p.def.jump); if (h > -1e8) return reach(p, x, h, z); } return null; }
/** somewhere to let herself down to */
export function below(p, dx, dz) { const q = p.p, T = p.tree; for (const r of [.30, .40, .52, .68]) { const x = q.x + dx * r, z = q.z + dz * r, h = T.floor(x, z, q.y - .15); if (h > q.y - DROP && T.fits(x, z, h)) { const t = reach(p, x, h, z); if (t) return t; } } return null; }
/** a leap to this spot if nothing is in the way */
export function reach(p, x, y, z) { const o = p.F.p, e = V(x, y, z), h = Math.hypot(x - o.x, z - o.z); return Math.hypot(x, z) < p.game.arena && p.tree.arc(o, e, flight(false, h, y - o.y)) ? { kind: 'deck', p: e, d: h } : null; }
const span = p => [2.05 * p.def.jump, 1.15 * p.def.jump];
const near = (p, x, y, z, D, U) => { const o = p.F.p, dx = x - o.x, dy = y - o.y, dz = z - o.z, h = Math.hypot(dx, dz); return h > D || dy > U || dy < -DROP || h < .24 || p.mode === 'ground' && Math.abs(dy) < .22 && h < .7 || h * h / (D * D) + Math.max(0, dy) ** 2 / (U * U) > 1 ? -1 : h; };

/** landing places on floors for the keys and the gamepad: best in the direction of view. b is the best mark so far */
export function ahead(p, dir, look, b) {
  const T = p.tree, S = T.spots, o = p.F.p, [D, U] = span(p); const rate = (x, y, z, k) => { const h = near(p, x, y, z, D, U); if (h < 0) return; const c = ((x - o.x) * dir.x + (z - o.z) * dir.z) / h; if (c < .5) return; const v = Math.atan2(y - o.y, h), sc = c * 2.6 - Math.abs(v - look * .9) * 1.0 - Math.abs(h - .95) * .5 + .55 + Math.min(.4, Math.max(0, y - o.y)) + k; if (sc > b.sc && T.arc(o, v1.set(x, y, z), flight(false, h, y - o.y))) { b.sc = sc; b.kind = 'deck'; b.p = V(x, y, z); b.d = h; b.b = null; } };
  for (let i = 0; i < S.length; i += 3) rate(S[i], S[i + 1], S[i + 2], 0); for (const r of [.7, 1.1, 1.5]) { const x = o.x + dir.x * r, z = o.z + dir.z * r, h = T.floor(x, z, o.y - .3); if (h > o.y - DROP && T.fits(x, z, h)) rate(x, h, z, -.5); } return b;
}
/** what the cursor lies on: a point of the floor or a wall; t is the distance from the lens */
export function under(p, C) {
  if (p.unT === p.t && p.un?.k === C.x + C.y) return p.un; const T = p.tree, o = C.o, d = C.d, skip = C.skip || 0; v2.copy(o).addScaledVector(d, skip); let t = T.ray(v2, d, 16 - skip); if (t) t += skip; let soil = false; if (!T.void && d.y < -.01) { let u = -o.y / d.y; for (let i = 0; i < 3; i++) u = (p.game.env.gy(o.x + d.x * u, o.z + d.z * u) - o.y) / d.y; if (u > 0 && (!t || u < t)) { t = u; soil = true; } }
  p.unT = p.t; if (!t) return p.un = { k: C.x + C.y, t: 0 }; const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, h = T.floor(x, z, y + .07); return p.un = { k: C.x + C.y, t, x, y: Math.abs(h - y) < .10 ? h : y, z, flat: soil || Math.abs(h - y) < .10, soil };
}
/** the same for the mouse: the very spot under the cursor when she can get there, else the nearest known place. R: best mark so far, best: its score */
export function pointed(p, C, R, best, own) {
  const T = p.tree, S = T.spots, o = p.F.p, [D, U] = span(p), H = under(p, C); if (H.t && H.flat) { let { x, y, z } = H; const h = near(p, x, y, z, D, U); if (h > 0 && T.fits(x, z, y)) { const t = reach(p, x, y, z); if (t) { t.off = 0; return t; } } }
  for (let i = 0; i < S.length; i += 3) { const x = S[i], y = S[i + 1], z = S[i + 2], h = near(p, x, y, z, D, U); if (h < 0) continue; const e = C.off(v1.set(x, y, z)); if (e > .10 && e > own * .9) continue; const sc = e + .03 * h + (H.t && H.y < y - .5 ? .03 : 0); if (sc < best && T.arc(o, v1, flight(false, h, y - o.y))) { best = sc; R = { kind: 'deck', p: V(x, y, z), d: h, off: e }; } } return R;
}
/** paws on a floor after a leap */
export function touchdown(p, e, vy, sp) { p.p.copy(e); p.dy = 0; p.setMode('ground'); p.b = null; p.v = clamp(sp * .4, 0, 1.4); p.stun = 0; p.H.p.copy(e).addScaledVector(v1.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)), -p.L); }

/** a computer cat in such a place: towards the bird on foot, up and down by the leap that gets her nearest */
export function roam(p, dt, g, goal) {
  const I = p.in, T = g.tree, P = g.pigeon, M = p.brain, o = p.F.p, sk = p.skill, E = goal ? P.landed ? P.p : P.fly?.e || P.p : null, head = (x, z) => { p.camYaw = Math.atan2(x, z); I.y = 1; }; M.hop = (M.hop || 0) - dt; M.turn = (M.turn || 0) - dt; if (!E) { if (M.turn < -2) { M.turn = 1 + Math.random(); M.ya = Math.random() * 6.3; } if (p.mode === 'ground' && M.turn > 0) { p.camYaw = M.ya; I.y = .5; } return; }
  const d = o.distanceTo(E), dx = E.x - o.x, dz = E.z - o.z, h = Math.hypot(dx, dz), shy = g.level === 1 && g.levelT < 40; if (P.landed && d < 2.4 && M.cool < 0) { I.crouch = d < 1.9 && (Math.random() < .3 + sk * .7 || p.crouch > .5); if (!shy && d < clamp(.9 + sk * .6 + (Math.random() - .5) * .3, .6, 1.7) && Math.random() < dt * (1.2 + sk * 2)) { const t = p.prey(1.5); if (t) { p.camYaw = Math.atan2(dx, dz); p.target = t; I.jump = true; M.cool = 1.5 + Math.random() * 2; M.wait = .05; return; } } }
  // the net of ways, once it is woven
  const W = T.way ||= new Way(T, g.arena); if (T.wayT !== g.t0f) { T.wayT = g.t0f; if (!W.ready) W.weave(); } if (W.ready) {
    M.ban ||= new Map(); if (!M.lp) { M.lp = o.clone(); M.lt = 0; } if (M.lp.distanceTo(o) > .22) { M.lp.copy(o); M.lt = 0; } else M.lt += dt; M.think = (M.think || 0) - dt; if (M.lt > 1.6 && M.go && M.go.k !== 'here') { M.ban.set(M.go.i, p.t + 6); M.lt = .6; M.think = 0; M.stk = (M.stk || 0) + 1; } else if (M.lt === 0) M.stk = 0;
    if (M.think <= 0 || !M.go) { M.think = .16 + Math.random() * .08; M.go = M.stk > 3 ? null : W.next(p, E, M.ban); } const G = M.go; if (G) { const n = G.n, gx = n.x - o.x, gz = n.z - o.z, e = Math.hypot(gx, gz), soft = P.landed && d < 2.2 ? .6 : 1;
      if (G.k === 'here') { if (h > .9 && p.mode === 'ground' && W.walk(o, o.x + dx / h * .2, o.y, o.z + dz / h * .2)) { p.camYaw = Math.atan2(dx, dz); I.y = .5; } else { p.camYaw = Math.atan2(dx, dz); if (M.lt > 3) { M.lt = 0; const t = p.prey(1.5); if (t) { p.target = t; I.jump = true; M.wait = .05; } else M.stk = 4; } } return; }
      if (G.k === 'leap') { if (p.coil || M.hop > 0) return; M.hop = .30 + Math.random() * .4 * (1.2 - sk); p.camYaw = Math.atan2(gx, gz); v3.set(n.x, n.y, n.z); p.target = n.b ? { kind: 'limb', b: n.b, s: n.s, d: e, p: v3.clone() } : { kind: 'deck', p: v3.clone(), d: e }; I.jump = true; M.wait = .12; M.go = null; return; }
      if (G.k === 'walk' || G.k === 'climb') { if (e < .07) { M.think = 0; return; } p.camYaw = Math.atan2(gx, gz); I.y = Math.max(soft, G.k === 'climb' ? .9 : 0) * (e < .2 && G.k === 'walk' ? .6 : 1); return; }
      if (G.k === 'along' && !p.b) { M.go = null; M.think = 0; return; } /* she has just come off that limb */
      if (G.k === 'along') { if (p.mode === 'climb') { p.camYaw = Math.atan2(-Math.cos(p.th), -Math.sin(p.th)); I.y = n.b === p.b && n.s > p.s ? 1 : -1; } else { const t = T.tan(p.b, p.s, v1), s = n.s > p.s ? 1 : -1; head(t.x * s, t.z * s); I.y = soft; if (Math.abs(p.x) > .75) I.claw = true; } return; } }
    if (M.stk > 3) { M.stk = 0; M.since = 7; M.hop = 0; M.ban.clear(); }
  }
  const cost = (x, y, z) => Math.hypot(E.x - x, E.z - z) + Math.abs(E.y - y) * 1.15, now = cost(o.x, o.y, o.z); if (now < (M.best ?? 99) - .25) { M.best = now; M.since = 0; } else M.since = (M.since || 0) + dt; if (M.gn !== P.n) { M.gn = P.n; M.best = 99; M.since = 0; }
  if (M.hop < 0 && !p.coil && d > .7 && (Math.abs(E.y - o.y) > .3 || (p.push2 || 0) > .05 || M.since > 2.5 || p.mode !== 'ground')) { // look for a leap
    M.hop = .35 + Math.random() * .5; const lost = M.since > 6, S = T.spots, [D, U] = span(p), c = []; for (let i = 0; i < S.length; i += 3) { const e = near(p, S[i], S[i + 1], S[i + 2], D * .94, U * .94); if (e < 0) continue; const k = lost ? Math.random() * 3 : cost(S[i], S[i + 1], S[i + 2]) + Math.random() * .3; if (lost || k < now - .3) c.push([k, S[i], S[i + 1], S[i + 2], e]); }
    for (const b of T.real) if (T.climbable(b) && b !== p.b) for (let s = .15; s < b.len; s += .3) { T.axis(b, s, v2); const e = near(p, v2.x, v2.y, v2.z, D * .9, U * .9); if (e < 0) continue; const k = lost ? Math.random() * 3 + .6 : cost(v2.x, v2.y, v2.z) + .35 + Math.random() * .3 - (b === P.b ? .5 : 0); if (lost || k < now - .3) c.push([k, v2.x, v2.y, v2.z, e, b, s]); }
    c.sort((a, b) => a[0] - b[0]); for (const q of c.slice(0, 7)) { v3.set(q[1], q[2], q[3]); if (!T.arc(o, v3, flight(false, q[4], q[2] - o.y))) continue; p.target = q[5] ? { kind: 'limb', b: q[5], s: q[6], d: q[4], p: v3.clone() } : { kind: 'deck', p: v3.clone(), d: q[4] }; p.camYaw = Math.atan2(q[1] - o.x, q[3] - o.z); I.jump = true; M.wait = .12; if (lost) { M.since = 0; M.best = 99; } return; }
  }
  if (p.mode === 'climb') { const k = p.b.kids[0]; p.camYaw = Math.atan2(-Math.cos(p.th), -Math.sin(p.th)); I.y = E.y > o.y - .2 ? 1 : -1; if (k && I.y > 0) { T.tan(k, .12, v1); const a = angDiff(p.th, Math.atan2(v1.z, v1.x)); if (Math.abs(a) > .2) I.x = -Math.sign(a); } if (p.s >= T.topOf(p.b) - .02 && M.since > 1.5) I.y = -1; return; }
  if (p.mode === 'limb') { const t = T.tan(p.b, p.s, v1), s = t.x * dx + t.z * dz > 0 ? 1 : -1; if (p.b === P.b && Math.abs(P.s - p.s) < .5 && h < .6) return; head(t.x * s, t.z * s); if (Math.abs(p.x) > .75) I.claw = true; if (P.landed && d < 2) I.y = .7; return; }
  if ((p.push2 || 0) > .07 && M.turn < 0) { M.turn = .5 + Math.random() * .7; M.ya = (Math.random() < .5 ? -1 : 1) * (.7 + Math.random() * .8); } if (h > .25 || M.turn > 0) { const a = Math.atan2(dx, dz) + (M.turn > 0 ? M.ya : 0); p.camYaw = a; I.y = P.landed && d < 2.2 ? .6 : 1; }
}
