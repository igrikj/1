// Computer cats: they plan along the tree's skeleton but walk, wobble and miss like everybody else.
import * as THREE from 'three';
import { clamp, angDiff } from './core.js'; import { roam } from './deck.js';
const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), a = V(), b = V();
const chain = b => { const c = []; for (let k = b; k; k = k.parent) c.unshift(k); return c; };

export function think(p, dt, g) {
  const I = p.in, T = g.tree, P = g.pigeon, M = p.brain ||= { wait: 1 + Math.random() * 2.5, t: 0, mood: Math.random(), cool: 0, stuck: 0, ls: 0 }; I.x = I.y = 0; I.jump = I.claw = I.meow = false; I.crouch = false; M.t += dt; M.cool -= dt; if ((M.wait -= dt) > 0) return; const sk = p.skill ??= .6;
  const goal = P.landed || P.mode === 'fly' && P.fly?.to.b ? (P.b && P.landed ? P : P.fly?.to) : null, head = (x, z) => { p.camYaw = Math.atan2(x, z); I.y = 1; };
  if (g.phase !== 'play') { if (Math.random() < dt * .3) M.wait = 2; return; }
  if (p.mode === 'hang') { I.y = M.t % 3 > .6 ? 1 : 0; return; }
  if (p.mode === 'air') { if (p.air?.fall && Math.random() < dt * 5 * sk) { I.claw = true; } return; }
  if (Math.random() < dt * .035) { M.wait = .8 + Math.random() * 2.2; if (Math.random() < .3) I.meow = true; return; }
  if (T.site) return roam(p, dt, g, goal);
  if (p.mode === 'ground') { const T0 = T.axis(T.trunk, .55, a); head(T0.x - p.p.x, T0.z - p.p.z); if (p.v < .2 && (M.stuck += dt) > 2) { p.camYaw += 1.2; if (M.stuck > 3) M.stuck = 0; } else if (p.v > .3) M.stuck = 0; return; }
  const path = goal ? chain(goal.b) : null, tr = T.trunk;
  if (p.mode === 'climb') { // spiral to the azimuth of the wanted limb, then step out on it
    const cur = p.b, r = T.radiusAt(cur, p.s); p.camYaw = Math.atan2(-Math.cos(p.th), -Math.sin(p.th)); if (!path) return; const i = path.indexOf(cur), L = path[i + 1]; if (i < 0 || !L) { I.y = -1; return; }
    const ds = L.s0 - p.s; T.tan(L, .12, a); const az = Math.atan2(a.z, a.x), da = angDiff(p.th, az), near = Math.abs(ds) < .45, dodge = !near && cur.kids.some(k => { if (k === L || k.broken || !T.climbable(k)) return false; const e = k.s0 - p.s, up = Math.sign(ds); if (e * up < -.05 || e * up > .5) return false; T.tan(k, .12, b); return Math.abs(angDiff(p.th, Math.atan2(b.z, b.x))) < (k.leader ? 1 : (k.rad[0] + .07) / r + .22); });
    // a fork takes any cat that climbs into it: pass it on the far side, and come to the wanted limb from above
    let floor = L.s0 - .35, hold = false; if (!L.leader) for (const k of cur.kids) { if (k === L || !k.leader || k.broken || !T.climbable(k) || L.s0 < k.s0 - .08 || k.s0 < L.s0 - .75) continue; floor = Math.max(floor, k.s0 + .20); const e = p.s - k.s0; if (e < -.25 || e > .16) continue; T.tan(k, .12, b); const af = angDiff(p.th, Math.atan2(b.z, b.x)); if (Math.abs(af) < .95) { I.x = M.fs ||= af < 0 ? -1 : 1; I.y = -.25; return; } hold = true; }
    M.fs = 0; if (L.leader && near && Math.abs(da) < .7) { if (ds < -.13) M.down = true; else if (ds > .04) M.down = false; I.y = M.down ? -1 : 1; return; }
    if (hold && !dodge) { I.y = 1; return; }
    if (dodge) { M.side ||= Math.random() < .5 ? 1 : -1; I.x = -M.side; I.y = .15 * Math.sign(ds); } else { M.side = 0; I.y = Math.abs(ds) > .06 ? clamp(ds * 4, -1, 1) : 0; if (Math.abs(da) > .12 && Math.abs(ds) < 1.2) { I.x = -Math.sign(da) * clamp(Math.abs(da) * 3, .3, 1); if (Math.abs(da) > .6 && near) I.y = clamp((floor - p.s) * 3, -1, 1); } if (Math.abs(da) < (L.leader ? .7 : .3) && near) I.y = ds < -.09 ? -.5 : ds < .1 ? .7 : I.y; } return;
  }
  // on a limb
  const cur = p.b, tn = T.tan(cur, p.s, a), i = path ? path.indexOf(cur) : -1; let dir = -1, end = null; if (path && i >= 0) { const nx = path[i + 1]; if (nx) { end = nx; dir = nx.s0 > p.s - .03 ? 1 : -1; } else dir = goal.s > p.s ? 1 : -1; }
  const d = goal ? P.p.distanceTo(p.F.p) : 9, seen = P.landed && d < 2.4, thin = p.thin || 0;
  const shy = g.level === 1 && g.levelT < 60; // beginners get a minute to find the tree
  if (seen && M.cool < 0 && shy) I.crouch = true; else if (seen && M.cool < 0) { a.set(P.p.x - p.F.p.x, 0, P.p.z - p.F.p.z).normalize(); const reach = clamp(.85 + sk * .55 + (Math.random() - .5) * .3, .6, 1.6); if (d < reach && Math.random() < dt * (1.2 + sk * 2)) { p.camYaw = Math.atan2(a.x, a.z); const t = p.findTarget(a.clone()); if (t?.prey) { p.target = t; I.jump = true; M.cool = 1.6 + Math.random() * 2; M.wait = .05; return; } } I.crouch = Math.random() < .3 + sk * .7 || p.crouch > .5; }
  if (end && Math.abs(end.s0 - p.s) < .16 && dir > 0) { T.tan(end, .1, b); head(b.x, b.z); } else head(tn.x * dir, tn.z * dir);
  const slow = Math.abs(p.x) > .45 ? 0 : seen ? .7 : 1; I.y *= slow; if (dir < 0 && p.dir > 0 && p.s < T.exit(cur) + .15) I.y = 1; if (Math.abs(p.x) > .75) I.claw = true; if (thin > .7 && p.strain > .75) I.y *= Math.sin(M.t * 3) > 0 ? .55 : 0; /* listens to the creak, goes on anyway */ p.target = null;
  if (Math.abs(p.s - M.ls) < .02 && cur === M.lb) { if ((M.stuck += dt) > 3.2) { M.stuck = 0; const f = V().set(-tn.x * p.dir, 0, -tn.z * p.dir); p.camYaw = Math.atan2(f.x, f.z); const t = p.findTarget(f); if (t) { p.target = t; I.jump = true; } M.wait = .3; } } else { M.stuck = Math.max(0, M.stuck - dt * .5); M.ls = p.s; M.lb = cur; }
}
