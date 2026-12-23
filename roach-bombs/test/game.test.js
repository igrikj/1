import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/game.js';
import { CFG, ACT, BTN } from '../shared/config.js';
import { FOODS, FOOD0, SOLID, HX, HZ, HOME, free, within } from '../shared/map.js';
const mk = (n = 3, o = {}) => new Game({ seed: 7, people: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'И' + (i + 1) })), ...o });
const run = (g, s) => { for (let i = 0; i < s / CFG.DT; i++) g.step(); };
const put = (e, x, z) => { e.b.x = x; e.b.z = z; e.b.vx = e.b.vz = 0; };
const P = (g, i) => g.players.get(i);

test('бомба убивает игрока, очки получает хозяин', () => {
  const g = mk(), a = P(g, 1), b = P(g, 2); put(a.e, 0, -2); put(b.e, 1.5, -2); a.cd = 0;
  const aim = g.target(a) === b; assert.ok(g.plant(a.e, b.e.i)); assert.equal(g.common().e[b.e.i * 5 + 4] & 16, 0, 'сначала бомбу не видно');
  assert.equal(g.personal(b).fuse, 0, 'и жертва о ней не знает');
  run(g, 3.2); assert.ok(g.common().e[b.e.i * 5 + 4] & 16); run(g, 4);
  assert.ok(b.e.dead); assert.equal(a.pts, [CFG.PTS.target, CFG.PTS.kill][+!aim]); assert.ok(!g.over);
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
  const g = mk(), [a, b, c] = [1, 2, 3].map((i) => P(g, i)); a.cd = 0; put(a.e, 0, -2); put(b.e, 1, -2); put(c.e, 2, -2); g.plant(a.e, b.e.i); run(g, 3.5); const aim = g.target(b) === c;
  assert.ok(g.plant(b.e, c.e.i)); assert.ok(!b.e.bomb && c.e.bomb.t >= CFG.PASS); put(b.e, 20, -8); run(g, 4); assert.ok(c.e.dead && !b.e.dead); assert.equal(b.pts, aim ? CFG.PTS.target : CFG.PTS.kill); assert.equal(a.pts, 0);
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
    for (let i = 0; i < CFG.ROUND / CFG.DT + 5 && !g.over; i++) { g.step(); for (const e of g.ents) if (!e.dead) { n++; sum += e.act === ACT.walk || e.act === ACT.run; eat += e.act === ACT.eat; still += e.act === ACT.idle; assert.ok(Math.abs(e.b.x) <= HX - 0.5 && Math.abs(e.b.z) <= HZ - 0.5, `вне поля ${e.b.x} ${e.b.z}`); e.in = g.props.solids.some((q) => within(q, e.b.x, e.b.z, 0.35)) ? (e.in || 0) + 1 : 0; assert.ok(e.in < 45, `застрял в предмете ${e.b.x} ${e.b.z}`); } }
    assert.ok(g.over); const moved = g.ents.filter((e, i) => Math.hypot(e.b.x - from[i].x, e.b.z - from[i].z) > 3).length; assert.ok(moved > g.ents.length * 0.7);
    console.log(`сид ${seed}: осталось ${g.t.toFixed(0)} с, живых ${g.alive().length}, убито толпы ${g.ents.filter((e) => e.dead && !e.pl).length}, в движении ${(sum / n * 100).toFixed(0)}%, едят ${(eat / n * 100).toFixed(0)}%, стоят ${(still / n * 100).toFixed(0)}%, очки ${g.over.rows.map((r) => r.pts)}`);
  }
});

test('взрывная волна отбрасывает тараканов: ближних дальше, дальних не трогает', () => {
  const g = mk(), v = g.ents.find((e) => !e.pl), [a, b, c] = g.ents.filter((e) => e !== v); put(v, 0, -1); put(a, -2, -1); put(b, -7, -1); put(c, 20, -10); for (const e of [a, b, c]) e.mind = { wait: 99 }; const own = P(g, 1);
  v.bomb = { t: 0.01, own, passed: true, keep: true }; g.step(); assert.ok(v.dead && a.stun > b.stun && b.stun > 0 && !(c.stun > 0), [v.dead, a.stun, b.stun, c.stun].join()); let top = 0; for (let i = 0; i < 40; i++) { a.mind = b.mind = { wait: 99 }; g.step(); top = Math.max(top, a.b.y); }
  assert.ok(top > 1.5, 'высота ' + top); const da = -2 - a.b.x, db = -7 - b.b.x; assert.ok(da > 8, 'отлетел на ' + da); assert.ok(db > 0.5 && db < da); run(g, 2); assert.ok(a.stun <= 0 && a.b.y === 0);
});
test('взрыв раскидывает предметы, они остаются на кухне и замирают, а клиент видит те же места', () => {
  for (let seed = 1; seed < 9; seed++) {
    const g = mk(2, { seed }), seen = HOME.map((p) => [...p]), take = () => { const l = g.common().p; for (let k = 0; k < l.length; k += 8) seen[l[k]] = l.slice(k + 1, k + 4).map((v) => v / 100); return l.length; };
    for (const [x, z] of [[-21, -1], [2, -4], [24, -14], [-28, 3]]) { g.props.blast(x, z); for (let i = 0; i < 40; i++) { g.step(); take(); } } let i = 0; while (g.props.awake && i++ < 600) { g.step(); take(); } assert.ok(i < 600, 'не замерли'); g.step(); take(); assert.equal(take(), 0, 'покой не шлём');
    SOLID.forEach((s, k) => { const p = g.props.pose(k); assert.ok(Math.abs(p[0]) < HX + 0.5 && Math.abs(p[2]) < HZ + 0.5 && p[1] > 0 && (p[1] < 12 || s.h > 40), s.kind + ' ' + p); if (s.h < 40) assert.ok(Math.hypot(p[0] - seen[k][0], p[1] - seen[k][1], p[2] - seen[k][2]) < 0.05, s.kind); else assert.deepEqual(p, HOME[k]); });
    const c = SOLID.findIndex((s) => s.kind === 'cereal'); assert.ok(Math.hypot(g.props.pose(c)[0] - HOME[c][0], g.props.pose(c)[2] - HOME[c][2]) > 2, 'коробка улетела'); assert.equal(g.foods[0].x, g.props.solids[FOOD0].x);
  }
});

test('заказ: у каждого своя цель, сигнал о её еде приходит только охотнику, после гибели цель меняется', () => {
  const g = mk(4), all = [1, 2, 3, 4].map((i) => P(g, i)), tg = all.map((p) => g.target(p)); assert.equal(new Set(tg).size, 4); assert.ok(all.every((p, i) => tg[i] !== p));
  const h = all[0], t = tg[0], k = t.list[0], f = g.foods[k]; for (let a = 0; ; a += 0.3) { put(t.e, f.x + Math.sin(a) * (f.r + 1), f.z + Math.cos(a) * (f.r + 1)); if (free(t.e.b.x, t.e.b.z)) break; }
  let s = 0; for (let i = 0; i < (CFG.EAT + CFG.TRACE + 0.3) / CFG.DT; i++) { g.input(t.id, [[++s, 0, 0, BTN.eat]]); g.step(); } for (const p of all) assert.equal(p.ev.some((v) => v.k === 'trace' && v.f === k), p === h);
  t.e.dead = true; assert.equal(g.target(h), tg[all.indexOf(t)]);
});
test('кто долго не ест своё, у того урчит живот; нюх считает игроков рядом', () => {
  const g = mk(3), [a, b, c] = [1, 2, 3].map((i) => P(g, i)); let n = 0; for (let i = 0; i < (CFG.HUNGER + 1) / CFG.DT; i++) { g.step(); n += g.ev.filter((v) => v.k === 'growl' && v.i === a.e.i).length; g.ev = []; } assert.equal(n, 1);
  put(a.e, 0, -1); put(b.e, 2, -1); put(c.e, 20, -10); a.ev = []; a.e.stun = a.e.shame = 0; g.sniff(a); g.sniff(a); assert.deepEqual(a.ev, [{ k: 'sniff', n: 1, tg: g.target(a) === b }]);
});
test('обычные тараканы без причины не бегают и не прыгают', () => {
  const g = new Game({ seed: 3, people: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] }); for (let i = 0; i < 40 / CFG.DT; i++) { g.step(); for (const e of g.ents) if (!e.pl) assert.ok(e.act !== ACT.run && e.act !== ACT.jump); }
});
