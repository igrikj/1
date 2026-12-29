// How computer cats find their way through rooms, over roofs and along ropes: a sparse net of places with the walks and leaps between them, woven a little every frame.
import * as THREE from 'three';
import { STEP, DROP } from './site.js'; import { flight } from './player.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), a = V(), b = V(), D = 1.90, U = 1.06;

export class Way {
  constructor(T, arena) {
    this.T = T; const N = this.N = [], free = (x, y, z, d) => { for (const n of N) if (!n.b && Math.abs(n.y - y) < .22 && (n.x - x) ** 2 + (n.z - z) ** 2 < d * d) return false; return true; }, S = T.spots;
    for (let i = 0; i < S.length; i += 3) if (free(S[i], S[i + 1], S[i + 2], .40)) N.push({ x: S[i], y: S[i + 1], z: S[i + 2] });
    if (!T.void) for (let x = -arena; x <= arena; x += .85) for (let z = -arena; z <= arena; z += .85) { if (Math.hypot(x, z) > arena - .2) continue; const y = T.floor(x, z, -5) > -4.9 ? T.floor(x, z, -5) : T.floor(x, z, .35); if (T.fits(x, z, y) && free(x, y, z, .62)) N.push({ x, y, z }); }
    for (const l of [...T.real, ...T.stems]) if (T.climbable(l)) for (let s = .15, top = l.level ? l.len - .05 : T.topOf(l); s <= top; s += .45) { T.axis(l, s, a); N.push({ x: a.x, y: a.y, z: a.z, b: l, s }); }
    this.out = N.map(() => []); this.back = N.map(() => []); this.i = 0; this.ready = false; this.d = null; this.e = V(1e9, 0, 0);
  }
  /** a few milliseconds of weaving */
  weave(ms = 1.5) { const t = performance.now(); while (this.i < this.N.length) { this.knot(this.i++); if (performance.now() - t > ms) return false; } return this.ready = true; }
  /** can she simply walk from o to (x, y, z)? */
  walk(o, x, y, z) {
    const T = this.T, dx = x - o.x, dz = z - o.z, L = Math.hypot(dx, dz), n = Math.ceil(L / .09), ux = dx / L * .09, uz = dz / L * .09; let h = o.y; for (let k = 1; k <= n; k++) { const X = o.x + dx * k / n, Z = o.z + dz * k / n, q = T.floor(X, Z, h + STEP); if (q < h - .20 || !T.fits(X, Z, q) || q > h + .03 && T.floor(X + ux, Z + uz, q + STEP) - q > .135) return false; h = q; } return Math.abs(h - y) < .14;
  }
  leap(o, n) { const h = Math.hypot(n.x - o.x, n.z - o.z), dy = n.y - o.y; if (h < .24 || dy < -DROP || dy > U || (h / D) ** 2 + (Math.max(0, dy) / U) ** 2 > 1) return 0; return this.T.arc(a.set(o.x, o.y, o.z), b.set(n.x, n.y, n.z), flight(false, h, dy)) ? h + Math.abs(dy) * .5 + .35 : 0; }
  knot(i) {
    const N = this.N, o = N[i], add = (j, w, k) => { this.out[i].push([j, w, k]); this.back[j].push([i, w]); };
    for (let j = 0; j < N.length; j++) { const n = N[j]; if (j === i) continue; const h = Math.hypot(n.x - o.x, n.z - o.z), dy = n.y - o.y;
      if (o.b && o.b === n.b) { if (Math.abs(n.s - o.s) < .5) add(j, Math.abs(n.s - o.s) * 1.25, 'along'); continue; } if (h > D || dy > U || dy < -DROP) continue;
      if (!o.b && n.b && !n.b.level && n.s < .7 && h < .75 && Math.abs(dy) < .8) { add(j, h + .7, 'climb'); continue; } if (o.b && !o.b.level && !n.b && o.s < .4 && h < .7 && dy < .1) { add(j, h + .4, 'along'); continue; }
      if (!o.b && !n.b && h < 1.3 && Math.abs(dy) < .8 && this.walk(o, n.x, n.y, n.z)) { add(j, h, 'walk'); continue; } if (n.b && !n.b.level) continue; const w = this.leap(o, n); if (w) add(j, w, 'leap'); }
  }
  /** how far every place is from the bird sitting at E */
  field(E) {
    if (this.d && this.e.distanceTo(E) < .25) return this.d; this.e.copy(E); const N = this.N, d = this.d = new Float32Array(N.length).fill(1e9), done = new Uint8Array(N.length); let any = false; this.seat = new Uint8Array(N.length);
    for (let i = 0; i < N.length; i++) { const n = N[i], h = Math.hypot(n.x - E.x, n.z - E.z), dy = E.y - n.y; if (h > 1.35 || dy > .85 || dy < -1.2) continue; if (h < .12 || this.T.arc(a.set(n.x, n.y, n.z), b.copy(E), flight(true, h, dy))) { d[i] = Math.abs(h - .6) + Math.abs(dy) * .4; this.seat[i] = 1; any = true; } }
    if (!any) for (let i = 0; i < N.length; i++) { const n = N[i], q = Math.hypot(n.x - E.x, n.y - E.y, n.z - E.z); if (q < 2.4) d[i] = q * 2; }
    for (; ;) { let k = -1, m = 1e8; for (let i = 0; i < d.length; i++) if (!done[i] && d[i] < m) { m = d[i]; k = i; } if (k < 0) return d; done[k] = 1; for (const [j, w] of this.back[k]) if (m + w < d[j]) d[j] = m + w; }
  }
  /** the place she is at */
  at(p) { const o = p.F.p, N = this.N, on = p.mode === 'limb' || p.mode === 'climb' ? p.b : null; let k = -1, m = 1e9; for (let i = 0; i < N.length; i++) { const n = N[i]; if (on) { if (n.b !== on) continue; const e = Math.abs(n.s - p.s); if (e < m) { m = e; k = i; } } else if (!n.b) { const dy = Math.abs(n.y - o.y), e = Math.hypot(n.x - o.x, n.z - o.z); if (dy > .45 || e > 1.2) continue; const q = e + dy * 2; if (q < m && (e < .12 || this.walk(o, n.x, n.y, n.z))) { m = q; k = i; } } } return k; }
  /** what to do next to get to E: { k: 'walk' | 'leap' | 'climb' | 'along' | 'here', n }, or nothing */
  next(p, E, ban) {
    const d = this.field(E), i = this.at(p); if (i < 0) return null; const N = this.N, o = p.F.p, c = [], me = N[i], e0 = Math.hypot(me.x - o.x, me.z - o.z); if (this.seat[i] && d[i] < 1.2) return { k: 'here', n: me, i };
    for (const [j, w, k] of this.out[i]) if (d[j] < 1e8 && !(ban?.get(j) > p.t)) c.push([w + d[j], j, k]); if (e0 > .14 && !me.b) c.push([e0 + d[i] + .08, i, 'walk']); c.sort((x, y) => x[0] - y[0]);
    for (const [q, j, k] of c.slice(0, 9)) { if (q > d[i] + e0 + .6) break; const n = N[j]; if (k === 'walk' ? this.walk(o, n.x, n.y, n.z) : k === 'leap' ? this.leap(o, n) : true) return { k, n, i: j }; } return e0 > .14 && !me.b ? { k: 'walk', n: me, i } : null;
  }
}
