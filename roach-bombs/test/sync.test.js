import test from 'node:test'; import assert from 'node:assert/strict';
import { Game } from '../shared/game.js'; import { stepBody, newBody, girth } from '../shared/body.js'; import { CFG } from '../shared/config.js';
function lag(seed, crowd) {
const g = new Game({ seed, crowd, people: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] }), p = g.players.get(1); const up = [], dn = []; let pend = [], body = null, seq = 0, max = 0; const L = 3; let list = [], slow = 0; const near = () => ({ list, me: list[p.e.i], r: girth(p.e.kind) }); // соседи у игрока видны с опозданием
for (let t = 0; t < 900; t++) {
  while (up.length && up[0].at <= t) g.input(1, up.shift().m); g.step(); if (t % 2 === 0) dn.push({ at: t + L, m: g.personal(p), l: g.ents.map((e) => ({ x: e.b.x, y: e.b.y, z: e.b.z, kind: e.kind, dead: e.dead })) });
  while (dn.length && dn[0].at <= t) { const { m, l } = dn.shift(), b = newBody(); [b.x, b.z, b.yaw, b.vx, b.vz, b.y, b.vy, b.jump, b.fly] = m.b; list = l; slow = m.slow; pend = pend.filter((q) => q.s > m.ack); for (const q of pend) stepBody(b, q, m.lock, CFG.DT, g.props.solids, near()); if (body && t > 40) max = Math.max(max, Math.hypot(b.x - body.x, b.z - body.z)); body = b; }
  if (body) { const a = Math.floor(t / 25) * 1.7, go = t < 780, i = { s: ++seq, mx: go ? Math.round(Math.sin(a) * 100) / 100 : 0, mz: go ? Math.round(Math.cos(a) * 100) / 100 : 0, run: t % 90 < 45, jump: t % 70 === 0, slow }; stepBody(body, i, false, CFG.DT, g.props.solids, near()); pend.push(i); up.push({ at: t + L + (t % 7 === 0 ? 2 : 0), m: [[i.s, i.mx * 100, i.mz * 100, (i.run ? 1 : 0) | (i.jump ? 2 : 0)]] }); up.sort((x, y) => x.at - y.at); }
}
return { max, end: Math.hypot(body.x - p.e.b.x, body.z - p.e.b.z) };
}
test('предсказание на компьютере игрока сходится с сервером при задержке', () => { for (const seed of [1, 2, 3, 4]) { const q = lag(seed, 0); assert.ok(q.max < 0.4, 'поправка ' + q.max); assert.ok(q.end < 0.01); } });
// соседи видны с опозданием, поэтому в давке поправки больше, но они редкие и к покою сходятся
test('в толпе поправки остаются меньше корпуса таракана', () => { const l = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => lag(s, CFG.CROWD)), m = l.map((q) => q.max).sort((a, b) => a - b); assert.ok(m[4] < 0.6, 'обычно ' + m[4]); assert.ok(m[7] < 1.5, 'худшая ' + m[7]); for (const q of l) assert.ok(q.end < 0.05, 'в покое ' + q.end); });
