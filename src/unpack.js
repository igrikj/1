// Reads a cat packed by tools/blender/pack.py: triangles walked edge by edge, points stored as differences from what their neighbours predict.
const FIFO = 24;
export async function unpack(src) {
  if (!src.z) return src; const raw = Uint8Array.from(atob(src.z), c => c.charCodeAt(0)), b = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const { z, n, t: T, ...d } = src; let at = 0; const part = (len, w) => { const o = new Uint16Array(len); for (let k = 0; k < w; k++) for (let i = 0; i < len; i++) o[i] |= b[at++] << 8 * k; return o; }, un = v => v & 1 ? -(v + 1 >> 1) : v >> 1;
  const E = part(T, 1); let refs = 0; for (let i = 0; i < T; i++) refs += E[i] === FIFO ? 3 : 1; const R = part(refs, 2), idx = new Array(T * 3), P = new Int32Array(n * 3).fill(-1), ff = []; let m = 0, r = 0;
  for (let t = 0; t < T; t++) {
    let a, c, x, e = null; const ref = () => { const k = R[r++]; if (k) return m - k; if (e) P.set(e, m * 3); return m++; };
    if (E[t] === FIFO) { a = ref(); c = ref(); x = ref(); ff.push([a, c, x], [c, x, a], [x, a, c]); idx[t * 3] = a; idx[t * 3 + 1] = c; idx[t * 3 + 2] = x; }
    else { e = ff[ff.length - 1 - E[t]]; [a, c] = e; x = ref(); idx[t * 3] = c; idx[t * 3 + 1] = a; idx[t * 3 + 2] = x; ff.push([a, x, c], [x, c, a]); }
    if (ff.length > 4096) ff.splice(0, ff.length - FIFO);
  }
  const attr = (w, by, para) => { const u = part(n * w, by), o = by > 1 ? new Int16Array(n * w) : new Int8Array(n * w); for (let i = 0; i < n; i++) { const p = P[i * 3] * w, q = P[i * 3 + 1] * w, s = P[i * 3 + 2] * w; for (let k = 0; k < w; k++) o[i * w + k] = un(u[k * n + i]) + (p >= 0 ? para ? o[p + k] + o[q + k] - o[s + k] : o[p + k] + o[q + k] >> 1 : i ? o[(i - 1) * w + k] : 0); } return o; };
  const list = (a, k = 1) => Array.from(a, v => v * k), pos = attr(3, 2, true), oct = attr(2, 2), comb = attr(3, 2), fur = attr(1, 2), lay = attr(1, 1), mask = attr(1, 1), nor = new Array(n * 3);
  for (let i = 0; i < n; i++) { let x = oct[i * 2] / 511, y = oct[i * 2 + 1] / 511; const h = 1 - Math.abs(x) - Math.abs(y); if (h < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)]; const l = 1000 / Math.hypot(x, y, h); nor[i * 3] = x * l; nor[i * 3 + 1] = y * l; nor[i * 3 + 2] = h * l; }
  if (d.pre) { d.dp = list(attr(3, 2), 4); d.dn = list(attr(3, 2), 16); } const follow = by => { const u = part(n * 4, by), o = new Int16Array(n * 4); for (let i = 0; i < n; i++) { const p = P[i * 3] >= 0 ? P[i * 3] : i - 1; for (let k = 0; k < 4; k++) o[i * 4 + k] = un(u[k * n + i]) + (p >= 0 ? o[p * 4 + k] : 0); } return o; };
  const si = list(follow(1)), sw = list(follow(2), 1000 / 255); return Object.assign(d, { pos: list(pos, 2), nor, idx, si, sw, fur: list(fur, 4), comb: list(comb, 1000 / 127), lay: list(lay), mask: list(mask) });
}
