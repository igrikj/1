import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/game.js';
import { CFG, ACT, BTN } from '../shared/config.js';
import { FOODS, free } from '../shared/map.js';
const mk = (n = 3, o = {}) => new Game({ seed: 7, people: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'И' + (i + 1) })), ...o });
const run = (g, s) => { for (let i = 0; i < s / CFG.DT; i++) g.step(); };
const put = (e, x, z) => { e.b.x = x; e.b.z = z; e.b.vx = e.b.vz = 0; };
const P = (g, i) => g.players.get(i);

test('бомба убивает игрока, очки получает хозяин', () => {
  const g = mk(), a = P(g, 1), b = P(g, 2); put(a.e, 0, -2); put(b.e, 1.5, -2); a.cd = 0;
  assert.ok(g.plant(a.e, b.e.i)); assert.equal(g.common().e[b.e.i * 5 + 4] & 16, 0, 'сначала бомбу не видно');
  assert.equal(g.personal(b).fuse, 0, 'и жертва о ней не знает');
  run(g, 3.2); assert.ok(g.common().e[b.e.i * 5 + 4] & 16); run(g, 4);
  assert.ok(b.e.dead); assert.equal(a.pts, CFG.PTS.kill); assert.ok(!g.over);
});
test('невиновный: минус очко, долгая перезарядка, стыд', () => {
  const g = mk(), a = P(g, 1); a.cd = 0; const o = g.ents.find((e) => !e.pl); put(a.e, 0, -2); put(o, 1, -2); g.plant(a.e, o.i);
  o.mind.gift = 99; for (let i = 0; i < 8 / CFG.DT && !o.dead; i++) { o.mind.gift = 99; g.step(); }
  assert.ok(o.dead); assert.equal(a.pts, CFG.PTS.bot); assert.ok(a.cd > 10); g.step(); assert.ok([ACT.tired, ACT.hit].includes(a.e.act));
});
test('издалека и во время перезарядки бомба не цепляется', () => {
  const g = mk(), a = P(g, 1), b = P(g, 2); a.cd = 0; put(a.e, 0, -2); put(b.e, 6, -2); assert.ok(!g.plant(a.e, b.e.i)); put(b.e, 1, -2); assert.ok(g.plant(a.e, b.e.i)); assert.ok(!g.plant(a.e, P(g, 3).e.i));
});
test('тикающую бомбу можно передать, и убийство запишут передавшему', () => {
  const g = mk(), [a, b, c] = [1, 2, 3].map((i) => P(g, i)); a.cd = 0; put(a.e, 0, -2); put(b.e, 1, -2); put(c.e, 2, -2); g.plant(a.e, b.e.i); run(g, 3.5);
  assert.ok(g.plant(b.e, c.e.i)); assert.ok(!b.e.bomb && c.e.bomb.t >= CFG.PASS); put(b.e, 20, -8); run(g, 4); assert.ok(c.e.dead && !b.e.dead); assert.equal(b.pts, CFG.PTS.kill); assert.equal(a.pts, 0);
});
test('еда из списка даёт очки, полный список – премию и новый список', () => {
  const g = mk(), a = P(g, 1); let s = 0; const first = [...a.list];
  for (const k of first) { const f = FOODS[k]; let q = 0; while (!free(a.e.b.x, a.e.b.z) || q === 0) { const t = q++ * 0.7; put(a.e, f.x + Math.sin(t) * (f.r + 1.3), f.z + Math.cos(t) * (f.r + 1.3)); } for (let i = 0; i < 3 / CFG.DT; i++) { g.input(1, [[++s, 0, 0, BTN.eat]]); g.step(); } }
  assert.equal(a.pts, 3 * CFG.PTS.food + CFG.PTS.list); assert.equal(a.list.length, 3); assert.ok(a.list.every((k) => !first.includes(k)));
});
test('общая картина не выдаёт людей', () => {
  const g = mk(), j = JSON.stringify(g.common()); assert.ok(!j.includes('И1')); assert.equal(g.common().e.length, g.ents.length * 5);
  assert.ok(new Set([1, 2, 3].map((i) => P(g, i).e.i)).size === 3);
});
test('ушедший игрок становится ботом, раунд заканчивается последним выжившим', () => {
  const g = mk(2), e = P(g, 2).e; g.leave(2); assert.ok(!e.pl && !e.dead); g.step(); assert.ok(g.over); assert.equal(g.over.rows[0].pts, CFG.PTS.alive);
});
test('мусор во вводе не ломает раунд', () => { const g = mk(); for (const x of [null, 'x', [[1]], [[1, 'a', 0, 0]], [[1, NaN, 0, 0]], [[5, 1e9, -1e9, 255]]]) g.input(1, x); run(g, 1); assert.ok(Number.isFinite(P(g, 1).e.b.x)); });
test('целые раунды с подсадными: никто не застревает и не уходит за стены', () => {
  for (let seed = 1; seed < 7; seed++) {
    const g = new Game({ seed, people: Array.from({ length: 5 }, (_, i) => ({ id: -i - 1, name: 'П' + i, fake: true })) }); let sum = 0, n = 0, eat = 0, still = 0; const from = g.ents.map((e) => ({ ...e.b }));
    for (let i = 0; i < CFG.ROUND / CFG.DT + 5 && !g.over; i++) { g.step(); for (const e of g.ents) if (!e.dead) { n++; sum += e.act === ACT.walk || e.act === ACT.run; eat += e.act === ACT.eat; still += e.act === ACT.idle; assert.ok(free(e.b.x, e.b.z, 0.6), `вне поля ${e.b.x} ${e.b.z}`); } }
    assert.ok(g.over); const moved = g.ents.filter((e, i) => Math.hypot(e.b.x - from[i].x, e.b.z - from[i].z) > 3).length; assert.ok(moved > g.ents.length * 0.7);
    console.log(`сид ${seed}: осталось ${g.t.toFixed(0)} с, живых ${g.alive().length}, убито толпы ${g.ents.filter((e) => e.dead && !e.pl).length}, в движении ${(sum / n * 100).toFixed(0)}%, едят ${(eat / n * 100).toFixed(0)}%, стоят ${(still / n * 100).toFixed(0)}%, очки ${g.over.rows.map((r) => r.pts)}`);
  }
});
