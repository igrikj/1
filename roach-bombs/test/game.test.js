import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/game.js';
import { CFG, ACT, BTN } from '../shared/config.js';
import { Cat, CAT, underTable } from '../shared/cat.js';
import { stepBody, newBody, girth } from '../shared/body.js';
import { FOODS, FOOD0, SOLID, HX, HZ, HOME, free, within, FLOOR0, crown } from '../shared/map.js';
const mk = (n = 3, o = {}) => new Game({ seed: 7, events: false, people: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'И' + (i + 1) })), ...o });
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
    for (let i = 0; i < CFG.ROUND / CFG.DT + 5 && !g.over; i++) { g.step(); for (const e of g.ents) if (!e.dead) { n++; sum += e.act === ACT.walk || e.act === ACT.run; eat += e.act === ACT.eat; still += e.act === ACT.idle; assert.ok(Math.abs(e.b.x) <= HX - 0.5 && Math.abs(e.b.z) <= HZ - 0.5, `вне поля ${e.b.x} ${e.b.z}`); e.in = g.props.solids.some((q) => within(q, e.b.x, e.b.z, 0.35) && e.b.y < 0.2) ? (e.in || 0) + 1 : 0; assert.ok(e.in < 45, `застрял в предмете ${e.b.x} ${e.b.z}`); } }
    assert.ok(g.over); const moved = g.ents.filter((e, i) => Math.hypot(e.b.x - from[i].x, e.b.z - from[i].z) > 3).length; assert.ok(moved > g.ents.length * 0.7);
    console.log(`сид ${seed}: осталось ${g.t.toFixed(0)} с, живых ${g.alive().length}, убито толпы ${g.ents.filter((e) => e.dead && !e.pl).length}, в движении ${(sum / n * 100).toFixed(0)}%, едят ${(eat / n * 100).toFixed(0)}%, стоят ${(still / n * 100).toFixed(0)}%, очки ${g.over.rows.map((r) => r.pts)}`);
  }
});

test('взрывная волна отбрасывает тараканов: ближних дальше, дальних не трогает', () => {
  const g = mk(), v = g.ents.find((e) => !e.pl), [a, b, c] = g.ents.filter((e) => e !== v); put(v, 0, -1); put(a, -2, -1); put(b, -7, -1); put(c, 20, -10); for (const e of [a, b, c]) e.mind = { wait: 99 }; const own = P(g, 1);
  v.bomb = { t: 0.01, own, passed: true, keep: true }; g.step(); assert.ok(v.dead && a.stun > b.stun && b.stun > 0 && !(c.stun > 0), [v.dead, a.stun, b.stun, c.stun].join()); let top = 0; for (let i = 0; i < 40; i++) { a.mind = b.mind = { wait: 99 }; g.step(); top = Math.max(top, a.b.y); }
  assert.ok(top > 1.5, 'высота ' + top); const da = -2 - a.b.x, db = -7 - b.b.x; assert.ok(da > 8, 'отлетел на ' + da); assert.ok(db > 0.5 && db < da); run(g, 2); assert.ok(a.stun <= 0 && !a.b.fly);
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
  const g = new Game({ seed: 3, events: false, people: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }] }); for (let i = 0; i < 40 / CFG.DT; i++) { g.step(); for (const e of g.ents) if (!e.pl) assert.ok(e.act !== ACT.run && e.act !== ACT.jump); }
});

test('на предметы можно запрыгнуть, пройти по ним и спрыгнуть; шагом на них не забраться', () => {
  const at = (id) => FLOOR0.find((s) => s.id === id || s.kind === id);
  for (const id of ['matches', 'cheese', 'donut', 'cookie', 'egg', 'pizza', 'sausage', 'sugar', 'cork', 'melon']) {
    let ok = 0; const s = at(id); for (let k = 0; k < 16; k++) { const a = k * 0.3927, D = (s.r || Math.hypot(s.hx, s.hz)) + 1.6, x = s.x + Math.sin(a) * D, z = s.z + Math.cos(a) * D; if (!free(x, z)) continue;
      const go = (jump) => { const b = newBody(x, z, 0), mx = -Math.sin(a), mz = -Math.cos(a); let top = 0; for (let i = 0; i < 26; i++) { const over = Math.hypot(b.x - s.x, b.z - s.z) < 0.4; stepBody(b, { mx: over ? 0 : mx, mz: over ? 0 : mz, run: true, jump: jump && i === 0 }, false, CFG.DT, FLOOR0); if (!b.fly) top = Math.max(top, b.y); } return top; };
      assert.equal(go(false), 0, id + ' без прыжка'); if (go(true) > 0.3) ok++; }
    assert.ok(ok >= 4, `${id}: запрыгнул с ${ok} сторон`);
  }
  const m = at('matches'), b = newBody(m.x, m.z, 0); b.y = 3; b.fly = 1; for (let i = 0; i < 30; i++) stepBody(b, {  mx: 0, mz: 0 }, false, CFG.DT, FLOOR0); assert.equal(b.y, 1.5); let jerk = 0; for (let i = 0; i < 60; i++) { const x = b.x; stepBody(b, { mx: 1, mz: 0 }, false, CFG.DT, FLOOR0); jerk = Math.max(jerk, b.x - x); } assert.equal(b.y, 0); assert.ok(jerk < 0.3, 'рывок ' + jerk);
});
test('свою бомбу хозяин видит сразу, остальные – когда затикает', () => {
  const g = mk(), a = P(g, 1), b = P(g, 2); put(a.e, 0, -2); put(b.e, 1, -2); a.cd = 0; g.plant(a.e, b.e.i); assert.deepEqual(g.personal(a).mine, [[b.e.i, CFG.FUSE]]); assert.deepEqual(g.personal(b).mine, []); assert.deepEqual(g.personal(P(g, 3)).mine, []);
});
test('свет: толпа замирает, а игрок, который пошевелился, выдаёт себя', () => {
  const g = mk(3), a = P(g, 1), b = P(g, 2); g.light = 2; g.lt = CFG.DARK; put(a.e, 0, -1); put(b.e, 20, -8); let s = 0; const seen = []; for (let i = 0; i < 3 / CFG.DT; i++) { g.input(1, [[++s, 100, 0, 0]]); g.step(); if (g.lt > 0.7 && g.light === 3) assert.ok(g.ents.every((e) => e.pl || e.act === ACT.idle)); seen.push(...g.ev.filter((v) => v.k === 'caught').map((v) => v.i)); g.ev = []; } assert.deepEqual(seen, [a.e.i]);
});
test('кот ловит бегущего на открытом месте, а под столом и стоя на месте от него спасаются', () => {
  let got = 0;
  for (let seed = 1; seed < 33; seed++) {
    const g = mk(3, { seed, crowd: 12 }), [a, b, c] = [1, 2, 3].map((i) => P(g, i)); for (const e of g.ents) if (!e.pl) e.mind = { wait: 999 }; g.cat = new Cat(g); g.cat.x = g.cat.x0 = 0; put(b.e, 0, 0); put(c.e, -30, 21.5); let s = 0, t = 0; const st = new Set();
    while (g.cat && t < 60) { t += CFG.DT; for (const e of g.ents) if (!e.pl) { e.mind = { wait: 9 }; } const w = Math.floor(t * 1.5) % 2 ? 100 : -100; if (!a.e.dead) { g.input(1, [[++s, w, 0, 1]]); if (Math.abs(a.e.b.x) > 24 || a.e.b.z > -15) put(a.e, 0, -19); } g.input(2, [[s, w / 3, 0, 0]]); if (underTable(b.e.b.x, b.e.b.z) === false) put(b.e, 0, 0); if (g.cat) st.add(g.cat.s); g.step(); if (g.over) g.over = null; }
    assert.ok(!g.cat, 'кот ушёл'); assert.ok(t < 45, 'гулял ' + t); assert.ok(!b.e.dead && !c.e.dead); got += a.e.dead && a.by === 'кот';
  } assert.ok(got >= 12, 'поймал в ' + got + ' заходах из 32');
});

test('тараканы не проходят друг сквозь друга', () => {
  const g = mk(2), [a, b] = [g.ents[0], g.ents[1]]; for (const e of g.ents) { e.mind = { wait: 1e9 }; if (e !== a && e !== b) e.dead = true; } a.pl ||= null;
  Object.assign(b.b, { x: 24, z: 0, vx: 0, vz: 0 }); const m = girth(a.kind) + girth(b.kind), S = g.props.solids, near = { list: g.ents, me: a, r: girth(a.kind) };
  for (const [dx, run] of [[0, 0], [0.3, 1]]) { const p = newBody(24 + dx, -4, 0); let min = 9; for (let i = 0; i < 90; i++) { stepBody(p, { mx: 0, mz: 1, run }, false, CFG.DT, S, near); min = Math.min(min, Math.hypot(p.x - b.b.x, p.z - b.b.z)); } assert.ok(min > m - 0.05, `сошлись до ${min}`); if (dx) assert.ok(p.z > 2, 'соскользнул вбок и прошёл мимо'); }
  assert.equal(b.b.x, 24); assert.equal(b.b.z, 0);
});

test('голодный слабеет, своя еда возвращает силы и лечит', () => {
  const g = mk(2), a = P(g, 1), S = FLOOR0, dist = (slow, run) => { const b = newBody(24, -8, 0); for (let i = 0; i < 40; i++) stepBody(b, { mx: 0, mz: 1, run, slow }, false, CFG.DT, S); return b.z + 8; };
  assert.equal(g.slow(a), 0); a.gut = CFG.STARVE[1] + 5; assert.equal(g.slow(a), 1); assert.ok(dist(1, 1) < dist(0, 1) * 0.7); assert.ok(dist(1, 0) < dist(0, 0) * 0.85); assert.ok(dist(1, 1) > dist(0, 0), 'бег всегда быстрее шага');
  a.hp = 30; const f = g.foods[a.list[0]]; put(a.e, f.x + f.r + 1.2, f.z); for (let i = 1; i < 120; i++) { g.input(1, [[i, 0, 0, BTN.eat]]); g.step(); }
  assert.equal(a.hp, 30 + CFG.HEAL); assert.equal(g.slow(a), 0); assert.ok(g.personal(a).hp === 70);
});
test('взрыв рядом ранит игрока, второй убивает; толпа от волны не гибнет', () => {
  const g = mk(3), [a, b, c] = [1, 2, 3].map((i) => P(g, i)), l = g.ents.filter((e) => !e.pl), at = (e) => { e.b.fly = 0; e.b.y = 0; put(e, 24, 1.3); }; put(c.e, -25, -5);
  const bang = () => { const v = l.pop(); put(v, 24, 0); at(a.e); l.forEach((e, i) => { if (i < 3) put(e, 23 + i, 1.5); }); v.bomb = { t: 1e-3, own: b, passed: true }; put(b.e, -20, -5); g.boom(v); };
  bang(); assert.ok(!a.e.dead && a.hp > 5 && a.hp < 60, 'осталось ' + a.hp); assert.equal(c.hp, CFG.HP); assert.ok(l.every((e) => !e.dead)); const was = b.pts; g.ev = []; bang();
  assert.ok(a.e.dead); assert.equal(a.by, b.name); assert.ok(b.pts > was); assert.ok(g.ev.some((v) => v.k === 'splat' && v.who === a.name)); assert.ok(l.every((e) => !e.dead));
});
