import { BOUNDS, isFree } from '../shared/map.js';

const C = 0.4;
const W = Math.ceil((BOUNDS[2] - BOUNDS[0]) / C);
const H = Math.ceil((BOUNDS[3] - BOUNDS[1]) / C);
const R = 0.3;
const free = new Uint8Array(W * H);
const cx = (i) => BOUNDS[0] + ((i % W) + 0.5) * C;
const cz = (i) => BOUNDS[1] + (Math.floor(i / W) + 0.5) * C;
for (let i = 0; i < W * H; i++) free[i] = isFree(cx(i), cz(i), R) ? 1 : 0;

const cell = (x, z) => {
  const a = Math.max(0, Math.min(W - 1, Math.floor((x - BOUNDS[0]) / C)));
  const b = Math.max(0, Math.min(H - 1, Math.floor((z - BOUNDS[1]) / C)));
  return b * W + a;
};

// Помечаем клетки, до которых реально дойти из зала
const reach = new Uint8Array(W * H);
{
  const st = [cell(0, 0)];
  reach[st[0]] = 1;
  while (st.length) {
    const i = st.pop();
    for (const d of [1, -1, W, -W]) {
      const j = i + d;
      if (j < 0 || j >= W * H || reach[j] || !free[j]) continue;
      if (Math.abs((j % W) - (i % W)) > 1) continue;
      reach[j] = 1; st.push(j);
    }
  }
}

/** Ближайшая проходимая точка. */
export function nearest(x, z) {
  const s = cell(x, z);
  if (reach[s]) return [x, z];
  let best = -1, bd = 1e9;
  for (let i = 0; i < W * H; i++) {
    if (!reach[i]) continue;
    const d = (cx(i) - x) ** 2 + (cz(i) - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return [cx(best), cz(best)];
}

function clearLine(x0, z0, x1, z1) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.15);
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    if (!isFree(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, R - 0.04)) return false;
  }
  return true;
}

/** Путь A*. Возвращает список точек или null. */
export function findPath(x0, z0, x1, z1) {
  const [sx, sz] = nearest(x0, z0), [gx, gz] = nearest(x1, z1);
  if (clearLine(sx, sz, gx, gz)) return [[gx, gz]];
  const s = cell(sx, sz), g = cell(gx, gz);
  const G = new Float32Array(W * H).fill(1e9);
  const from = new Int32Array(W * H).fill(-1);
  const done = new Uint8Array(W * H);
  const h = (i) => Math.hypot((i % W) - (g % W), Math.floor(i / W) - Math.floor(g / W));
  const heap = [[h(s), s]];
  G[s] = 0;
  const push = (e) => {
    heap.push(e);
    let i = heap.length - 1;
    while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { const p = (i - 1) >> 1; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let m = i;
        const l = 2 * i + 1;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [, i] = pop();
    if (i === g) break;
    if (done[i]) continue;
    done[i] = 1;
    const a = i % W, b = Math.floor(i / W);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const na = a + dx, nb = b + dz;
      if (na < 0 || nb < 0 || na >= W || nb >= H) continue;
      const j = nb * W + na;
      if (!reach[j] || done[j]) continue;
      if (dx && dz && (!free[b * W + na] || !free[nb * W + a])) continue;
      const c = G[i] + (dx && dz ? 1.414 : 1);
      if (c < G[j]) { G[j] = c; from[j] = i; push([c + h(j), j]); }
    }
  }
  if (from[g] < 0) return null;
  const cells = [];
  for (let i = g; i !== -1 && i !== s; i = from[i]) cells.push([cx(i), cz(i)]);
  cells.reverse();
  cells[cells.length - 1] = [gx, gz];
  // спрямляем
  const out = [];
  let px = sx, pz = sz, k = 0;
  while (k < cells.length) {
    let far = k;
    for (let q = Math.min(cells.length - 1, k + 14); q > k; q--) if (clearLine(px, pz, ...cells[q])) { far = q; break; }
    out.push(cells[far]);
    [px, pz] = cells[far];
    k = far + 1;
  }
  return out;
}
