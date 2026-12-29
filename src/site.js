// Places that are not trees: a wreck, roofs, a stranded boat. Same interface as the tree (beams, posts, ropes and rods are its branches),
// plus floors: a map of what is solid, taken from the finished mesh, tells where paws can stand and what a body cannot pass.
import * as THREE from 'three';
import { clamp, lerp, smooth, TAU } from './core.js';
import { Tree, SPECIES } from './tree.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), a1 = V(), a2 = V(), a3 = V();
export const STEP = .17, BODY = .20, DROP = 2.1; // what a cat steps up without a leap, how low she can make herself, how far she lets herself down

export class Site extends Tree {
  constructor(data, seed, species, level) { super(seed, species, level, { site: data }); this.site = true; }
  grow() {
    const D = this.data0 = this.quality.site, B = D.beams; this.sp = { ...SPECIES[this.key], flare: 0, moss: 0 }; this.map(D); this.trunk = null; this.height = D.vox.ny * D.vox.h + D.vox.y0; this.R0 = .1; this.void = D.void;
    const posts = []; for (const q of B) if (q.k === 'post') { const b = this.addBranch(null, 0, q.p.map(p => V(...p)), q.r, 0); b.leader = b.stem = true; b.kind = 'post'; b.name = q.n; q.b = b; posts.push(b); }
    for (const q of B) { if (q.k === 'post') continue; let P = q.p.map(p => V(...p)), r = q.r.slice(), end = p => { for (const o of posts) { const s = this.along(o, p); if (s > .3 && s < o.len + .05 && this.pointAt(o, clamp(s, 0, o.len), a1).distanceTo(p) < this.radiusAt(o, clamp(s, 0, o.len)) + .16) return { b: o, s }; } return null; };
      let A = q.k === 'rod' ? null : end(P[0]), Z = q.k === 'rod' ? null : end(P.at(-1)); if (!A && Z) { q.rv = true; P.reverse(); r.reverse(); [A, Z] = [Z, null]; } const b = this.addBranch(A?.b || null, A?.s || 0, P, r, 1); b.kind = q.k; b.name = q.n; b.end = Z; b.sag = q.sag || 0; b.T = q.T || 90; q.b = b; }
    for (const g of D.ghosts || []) { const b = this.addBranch(null, 0, [V(g[0] - Math.cos(g[3]) * .15, g[1], g[2] - Math.sin(g[3]) * .15), V(...g), V(g[0] + Math.cos(g[3]) * .15, g[1], g[2] + Math.sin(g[3]) * .15)], [.004, .004, .004], 1); b.kind = 'ghost'; b.ghost = true; b.climb = false; }
    this.links();
    for (const b of this.branches) if (b.level && !b.ghost && b.kind !== 'rod') { if (!b.parent) b.from = this.onto(b, 0); if (!b.end) b.end = this.onto(b, b.len); } // where a beam meets a floor she walks off it
  }
  along(b, p) { let best = 1e9, s = 0; for (let i = 1; i < b.n; i++) { a2.subVectors(b.pts[i], b.pts[i - 1]); const t = clamp(a3.subVectors(p, b.pts[i - 1]).dot(a2) / a2.lengthSq()), d = a3.copy(b.pts[i - 1]).addScaledVector(a2, t).distanceTo(p); if (d < best) { best = d; s = lerp(b.cum[i - 1], b.cum[i], t); } } return s; }
  onto(b, s) { const p = this.pointAt(b, s, V()), t = this.tangentAt(b, s, V()).multiplyScalar(s ? 1 : -1); for (const d of [.02, .08, .16, .24]) { const x = p.x + t.x * d, z = p.z + t.z * d, y = this.sup(x, z, p.y + .16); if (y > p.y - .22 && this.fits(x, z, y)) return { p: V(x, y, z) }; } return null; }
  links() { this.limbs = this.branches.filter(b => b.level > 0); this.stems = this.branches.filter(b => b.level === 0); this.real = this.limbs.filter(b => !b.ghost); }
  finishNodes() { super.finishNodes(); this.rope = []; this.stiff = new Uint8Array(this.nodes); this.ghostN = new Uint8Array(this.nodes); for (const b of this.branches) for (let i = 0; i < b.n; i++) { const k = b.first + i; if (b.kind !== 'rod') this.stiff[k] = 1; if (b.ghost) this.ghostN[k] = 1; } for (const b of this.limbs) if (b.kind === 'rope') this.rope.push(b); }
  flareAt() { return 1; }

  // ------------------------------------------------------------ floors and walls
  map(D) {
    const q = D.vox, b = D.bytes, n = q.n, m = q.m; this.n = n; this.h = q.h; this.half = q.half; this.y0 = q.y0; let o = b.vox; const u = b.u8; this.cnt = u.subarray(o, o += n * n); this.lo = u.subarray(o, o += m); this.hi = u.subarray(o, o += m); const lo = u.subarray(o, o += m), hi = u.subarray(o, o += m); this.top = new Float32Array(m); for (let i = 0; i < m; i++) this.top[i] = (lo[i] | hi[i] << 8) / 4000 + q.y0;
    this.at0 = new Int32Array(n * n + 1); for (let i = 0; i < n * n; i++) this.at0[i + 1] = this.at0[i] + this.cnt[i]; const s = D.spots, S = this.spots = new Float32Array(s * 3); for (let k = 0; k < 3; k++) for (let i = 0; i < s; i++) S[i * 3 + k] = (u[o + k * s + i] | u[o + (3 + k) * s + i] << 8) / 2500 - (k === 1 ? -q.y0 : q.half);
  }
  cell(x, z) { const i = Math.floor((x + this.half) / this.h), j = Math.floor((z + this.half) / this.h); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : i * this.n + j; }
  /** top of the highest solid in this column that is not above y; -1e9 where there is none */
  topIn(c, y) { if (c < 0) return -1e9; for (let i = this.at0[c + 1] - 1, e = this.at0[c]; i >= e; i--) if (this.top[i] <= y) return this.top[i]; return -1e9; }
  /** height of the floor under (x, z), nothing higher than y: smooth across cells that belong to one surface */
  sup(x, z, y = 1e9) {
    const c = this.cell(x, z), h0 = this.topIn(c, y); if (h0 < -1e8) return h0; const u = (x + this.half) / this.h - .5, v = (z + this.half) / this.h - .5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; let s = 0, w = 0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const I = i + a, J = j + b, k = (a ? f : 1 - f) * (b ? g : 1 - g); if (I < 0 || J < 0 || I >= this.n || J >= this.n) continue; const t = this.topIn(I * this.n + J, h0 + .075); if (Math.abs(t - h0) < .075) { s += t * k; w += k; } } return w > .01 ? s / w : h0;
  }
  /** is anything solid in this column between these heights */
  solid(x, z, y0, y1) { const c = this.cell(x, z); if (c < 0) return false; for (let i = this.at0[c], e = this.at0[c + 1]; i < e; i++) if (this.top[i] > y0 && this.lo[i] * this.h + this.y0 < y1) return true; return false; }
  /** room for a body of this height standing on y */
  fits(x, z, y, H = BODY, r = .062) { const lo = y + STEP * .75, hi = y + H; return !(this.solid(x, z, lo, hi) || this.solid(x + r, z, lo, hi) || this.solid(x - r, z, lo, hi) || this.solid(x, z + r, lo, hi) || this.solid(x, z - r, lo, hi)); }
  /** free height over a floor */
  room(x, z, y) { const c = this.cell(x, z); if (c < 0) return 9; for (let i = this.at0[c], e = this.at0[c + 1]; i < e; i++) { const l = this.lo[i] * this.h + this.y0; if (l > y + .08) return l - y; } return 9; }
  /** lowest standing place between two heights */
  ledge(x, z, y0, y1) { const c = this.cell(x, z); if (c < 0) return -1e9; for (let i = this.at0[c], e = this.at0[c + 1]; i < e; i++) { const t = this.top[i]; if (t > y0 && t < y1 && this.fits(x, z, t)) return t; } return -1e9; }
  under(p) { return this.room(p.x, p.z, p.y) < 1.15; }
  inside(x, y, z) { const c = this.cell(x, z); if (c < 0) return false; for (let i = this.at0[c], e = this.at0[c + 1]; i < e; i++) if (this.top[i] > y + .012 && this.lo[i] * this.h + this.y0 + .01 < y) return true; return false; }
  /** first solid thing along a ray: distance, or 0 */
  ray(o, d, far = 14, step = .035) { const st = step; for (let t = .05; t < far; t += t < 3 ? st : st * 1.6) if (this.inside(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t)) return t; return 0; }
  /** share of a straight line that runs through solids, from 0 to 1 (saturates at `full` metres) */
  through(A, B, full = .10) { const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, L = Math.hypot(dx, dy, dz), n = Math.ceil(L / .045); let s = 0; for (let i = 1; i < n; i++) { const t = i / n; if (L * (1 - t) < .10) break; if (this.inside(A.x + dx * t, A.y + dy * t, A.z + dz * t)) { s += L / n; if (s >= full) return 1; } } return s / full; }
  /** time of flight for a leap that touches nothing on the way, or 0. Lower and higher arcs are tried when the usual one is blocked */
  arc(o, e, T0, ghost) {
    const dx = e.x - o.x, dy = e.y - o.y, dz = e.z - o.z, L = Math.hypot(dx, dz), n = Math.max(6, Math.ceil(L / .09)); for (const k of [1, .8, 1.22, .66, 1.45]) { const T = T0 * k; if (T < .17) continue; let ok = true;
      for (let i = 1; i < n && ok; i++) { const u = i / n, t = u * T, x = o.x + dx * u, z = o.z + dz * u, y = o.y + (dy / T + 4.9 * T) * t - 4.9 * t * t, end = Math.min(u, 1 - u) * L; if (end < .09) continue; const r = .055, l = y + .045, h = y + .165; if (this.solid(x, z, l, h) || this.solid(x + r, z, l, h) || this.solid(x - r, z, l, h) || this.solid(x, z + r, l, h) || this.solid(x, z - r, l, h)) ok = false; } if (ok) return T; } return 0;
  }
  /** a paw finds the nearest bit of floor at the height the body stands on, instead of reaching down over the edge */
  foot(p, n, y) {
    let h = this.sup(p.x, p.z, y + .19); if (h < y - .24) { const c = this.h; let best = 1e9, bx = 0, bz = 0; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const X = (Math.floor((p.x + this.half) / c) + i + .5) * c - this.half, Z = (Math.floor((p.z + this.half) / c) + j + .5) * c - this.half, t = this.topIn(this.cell(X, Z), y + .19); if (t < y - .24) continue; const d = Math.hypot(X - p.x, Z - p.z) + Math.abs(t - y) * .5; if (d < best) { best = d; bx = X; bz = Z; h = t; } } if (best > 1e8) return false; p.x = bx; p.z = bz; }
    p.y = h; this.slope(p.x, p.z, h, n); return true;
  }
  slope(x, z, y, n) { const e = .055, q = (X, Z) => { const t = this.floor(X, Z, y + .09); return Math.abs(t - y) < .09 ? t : y; }; return n.set(q(x - e, z) - q(x + e, z), 2 * e, q(x, z - e) - q(x, z + e)).normalize(); }
  /** set by the game: floor of the place, soil included */
  floor(x, z, y) { return this.sup(x, z, y); }

  // ------------------------------------------------------------ beams give way a little, ropes a lot
  gather(p, rad, out) { super.gather(p, rad, out); let j = 0; for (let i = 0; i < out.length; i++) if (!this.ghostN[out[i]]) out[j++] = out[i]; out.length = j; return out; }
  step(dt, wind, t) {
    const { th, om, tgt, EI, par, cur, rest, segL, freq } = this; tgt.fill(0); const wx = wind.x, wz = wind.z, wp = Math.hypot(wx, wz);
    for (const L of this.loads) { const b = L.b; if (!b || b.ghost || b.level === 0) continue; if (b.kind === 'rope') { const s = clamp(L.s, .05, b.len - .05), A = L.w * s * (b.len - s) / (b.len * b.T * 9.8); for (let i = 1; i < b.n - 1; i++) { const x = b.cum[i], k = (b.first + i) * 3; tgt[k + 1] -= Math.min(A, .42) * (x < s ? x / s : (b.len - x) / (b.len - s)); } } else if (b.kind === 'rod') { this.axis(b, L.s, a1); for (let k = this.nodeAt(b, Math.max(0, L.s - .06)); k >= b.first; k--) { const C = segL[k] / EI[k] * L.w; tgt[k * 3] += (a1.z - cur[k * 3 + 2]) * C; tgt[k * 3 + 2] -= (a1.x - cur[k * 3]) * C; } } }
    for (const b of this.limbs) {
      if (b.kind === 'rope') { const ph = b.id * 1.7, w = TAU * clamp(2.6 / Math.sqrt(b.len), .8, 2.4), A = Math.min(.16, wp * .035 * b.len * .5) * (.45 + .55 * Math.sin(t * w * .42 + ph)), n = Math.hypot(wx, wz) || 1; for (let i = 1; i < b.n - 1; i++) { const k = (b.first + i) * 3, u = Math.sin(b.cum[i] / b.len * Math.PI); tgt[k] += wx / n * A * u; tgt[k + 2] += wz / n * A * u; for (let j = 0; j < 3; j++) { const W = w * 2.2, z = j === 1 ? .14 : .10, e = tgt[k + j] - th[k + j]; om[k + j] += (e * W * W - 2 * z * W * om[k + j]) * dt; th[k + j] += om[k + j] * dt; } } }
      else if (b.kind === 'rod') for (let i = 1; i < b.n; i++) { const k = b.first + i, q = k * 3, a = .010 * i, o = Math.sin(t * 3.1 + b.id) * .8 + Math.sin(t * 7.3 + b.id) * .35 + .4; tgt[q] += wz * a * o; tgt[q + 2] -= wx * a * o; const w = freq[k] * 1.4; for (let j = 0; j < 3; j++) { const e = clamp(tgt[q + j], -.42, .42) - th[q + j]; om[q + j] += (e * w * w - .20 * w * om[q + j]) * dt; th[q + j] += om[q + j] * dt; } }
    }
    this.pose(); this.upload();
  }
  pose() {
    super.pose(this.stiff); const { th, cur, rest, rot } = this; for (const b of this.rope || []) for (let i = 0; i < b.n; i++) { const k = b.first + i, q = k * 3; cur[q] = rest[q] + th[q]; cur[q + 1] = rest[q + 1] + th[q + 1]; cur[q + 2] = rest[q + 2] + th[q + 2]; }
  }
  impulse(b, s, v) {
    if (b.kind === 'rope') { for (let i = 1; i < b.n - 1; i++) { const x = b.cum[i]; this.om[(b.first + i) * 3 + 1] -= clamp(v * .035, 0, 2.4) * (x < s ? x / Math.max(s, .05) : (b.len - x) / Math.max(b.len - s, .05)); } } else if (b.kind === 'rod') { let k = this.nodeAt(b, s); this.axis(b, s, a1); for (; k >= b.first; k--) { const C = this.segL[k] / this.EI[k] * v; this.om[k * 3] += clamp((a1.z - this.cur[k * 3 + 2]) * C, -2.5, 2.5); this.om[k * 3 + 2] -= clamp((a1.x - this.cur[k * 3]) * C, -2.5, 2.5); } }
  }
  strain() { this.strainNode = -1; return 0; }
  snap() { return null; }
  climbable(b) { return !b.ghost && b.kind !== 'rod' && !b.broken; }
  topOf(b) { return b.len - .16; }

  // ------------------------------------------------------------ the bird
  perch(R, cats, prev) {
    let best = null, bs = -1e9; const n = V(), p = V(), t = V(), L = this.limbs;
    for (let i = 0; i < 60; i++) {
      const b = R.pick(L), s = b.ghost ? .15 : b.kind === 'rod' ? b.len * R.range(.72, .97) : b.len * R.range(.12, .88); if (!b.ghost && this.pointAt(b, s, p).y < .35) continue; this.surf(b, s, UP, p, n, t); if (b.ghost && this.floor(p.x, p.z, p.y + .12) < p.y - .10) continue; if (this.room(p.x, p.z, p.y + .03) < .26) continue;
      let d = 9; for (const c of cats) d = Math.min(d, c.distanceTo(p) + Math.abs(c.y - p.y) * .4); const dp = prev ? prev.distanceTo(p) : 3, sc = Math.min(d, 4) * 1.2 + Math.min(dp, 3.2) - Math.max(0, dp - 5) * .8 + R() * 2.2 + (b.hot || 0); if (sc > bs) { bs = sc; best = { b, s, p: p.clone() }; }
    }
    return best;
  }
}

/** bytes of a packed place: geometry of every chunk, the map, the landing spots */
export async function openSite(d) {
  const bin = atob(d.z), a = new Uint8Array(bin.length); for (let i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i); const u = new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); delete d.z; let o = 0;
  const planes = (n, k) => { const lo = u.subarray(o, o += n * k), hi = u.subarray(o, o += n * k); return (c, i) => lo[c * n + i] | hi[c * n + i] << 8; }, zz = x => x & 1 ? -(x + 1) / 2 : x / 2;
  for (const c of d.chunks) {
    const n = c.n, P = c.pos = new Float32Array(n * 3), N = c.nor = new Int8Array(n * 3), U = c.uv = new Float32Array(n * 2), M = c.mat = new Uint8Array(n * 4), C = c.col = new Uint8Array(n * 4), g = planes(n, 3); for (let k = 0; k < 3; k++) { let v = 0; for (let i = 0; i < n; i++) { v += zz(g(k, i)); P[i * 3 + k] = v * c.sc; } } for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) N[i * 3 + k] = u[o + k * n + i] << 24 >> 24; o += n * 3;
    const w = planes(n, 2); for (let k = 0; k < 2; k++) { let v = 0; for (let i = 0; i < n; i++) { v += zz(w(k, i)); U[i * 2 + k] = v / c.us; } } for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) C[i * 4 + k] = u[o + k * n + i]; o += n * 3; for (let i = 0; i < n; i++) C[i * 4 + 3] = u[o + i]; o += n; for (let k = 0; k < 4; k++) { for (let i = 0; i < n; i++) M[i * 4 + k] = u[o + i]; o += n; }
    if (c.dyn) { c.bind = [0, 1, 2].map(() => u.subarray(o, o += n)); } const m = c.t * 3, ix = c.ix = n > 65535 ? new Uint32Array(m) : new Uint16Array(m); let top = 0; for (let i = 0; i < m; i++) { const r = u[o + i] | u[o + m + i] << 8 | u[o + 2 * m + i] << 16, f = top - r; ix[i] = f; if (r === 0) top++; } o += m * 3;
  }
  d.bytes = { u8: u, vox: o }; return d;
}
