import test from 'node:test';
import assert from 'node:assert/strict';
import { initPhysics, Physics } from '../server/ragdoll.js';
import { SHAPES, skeleton } from '../shared/body.js';
import { Game } from '../server/game.js';
import { CFG } from '../shared/config.js';
import { SEATS, TAXI, MIC, DANCE, SHELF, DJ, yawTo, canSee, isFree } from '../shared/map.js';
import { findPath } from '../server/nav.js';

await initPhysics();

function make(n = 3, o = {}) {
  const g = new Game({ seed: 7, sab: 'off', ...o });
  const ps = [];
  for (let i = 1; i <= n; i++) ps.push(g.addPlayer(i, 'И' + i));
  g.start();
  g.log = [];
  const emit = g.emit.bind(g);
  g.emit = (e) => { g.log.push(e); emit(e); };
  return { g, ps };
}
const run = (g, s, each) => { for (let i = 0; i < s / CFG.TICK && !g.over; i++) { each?.(); g.step(); } };
/** Ставит игрока сзади или спереди гостя лицом к нему. */
function place(p, n, side = 'back', d = 0.9) {
  const s = side === 'back' ? 1 : -1;
  p.x = n.x + Math.sin(n.yaw) * d * s; p.z = n.z + Math.cos(n.yaw) * d * s;
  p.yaw = yawTo(p.x, p.z, n.x, n.z);
}
/** Ставит гостя в пустое место и замораживает. */
function park(n, x, z, yaw = 0) { n.x = x; n.z = z; n.yaw = yaw; n.path = null; n.q = [{ wait: 999 }]; n.anim = 'i'; }
const press = (g, p, k) => { g.key(p.id, k, true); g.key(p.id, k, false); };

test('из зала можно дойти до всех комнат, а закрытая дверь прячет', () => {
  for (const [x, z] of [[22, -6], [-14, 6], [21, 5], [16, -3], [0, -7]]) {
    const path = findPath(0, 0, x, z);
    assert.ok(path, `нет пути в ${x},${z}`);
    for (const [a, b] of path) assert.ok(isFree(a, b, 0.25), `путь идёт сквозь стену: ${a},${b}`);
  }
  assert.equal(canSee(8, -5.6, 16, -5.6, new Set()), false);
  assert.equal(canSee(8, -5.6, 16, -5.6, new Set(['kitchen'])), true);
});

test('обнять сзади: спереди нельзя, сзади за 2 секунды, тихо', () => {
  const { g, ps: [p] } = make();
  const v = g.N.valera;
  park(v, 16, 5);
  place(p, v, 'front');
  assert.ok(!g.actions(p).some((a) => a.k === 'F'), 'спереди обнять нельзя');
  place(p, v, 'back');
  g.key(1, 'F', true);
  run(g, 1);
  assert.equal(v.body, null, 'рано');
  run(g, 1.3);
  assert.ok(v.body, 'спит');
  assert.equal(v.known, null, 'не помнит, кто');
});

test('тело падает, лежит на полу и не разлетается', () => {
  const { g, ps: [p] } = make();
  const v = g.N.uncle;
  park(v, 16, 5); place(p, v); p.item = 'tray';
  press(g, p, 'M');
  run(g, 3);
  const pts = v.body.map((b) => b.translation());
  for (const q of pts) assert.ok(q.y > -0.05 && q.y < 0.7, `часть тела на высоте ${q.y}`);
  const spread = Math.max(...pts.map((q) => Math.hypot(q.x - pts[0].x, q.y - pts[0].y, q.z - pts[0].z)));
  assert.ok(spread < 1.35, `тело растянулось на ${spread}`);
});

test('вдвоём нести быстрее, дядю в одиночку почти не сдвинуть', () => {
  const { g, ps: [a, b] } = make();
  const move = (v, who) => {
    park(v, 14.5, 5); g.sleepNow(v); run(g, 1.5);
    for (const p of who) { p.x = v.x + 0.6; p.z = v.z + (p === a ? 0.3 : -0.3); p.yaw = yawTo(p.x, p.z, v.x, v.z); }
    for (const p of who) { press(g, p, 'E'); assert.ok(p.grab, 'не схватил ' + v.name); }
    const x0 = v.x;
    let seq = 1;
    run(g, 2, () => who.forEach((p) => g.input(p.id, [[seq++, 1, 0, p.yaw, 0]])));
    const d = v.x - x0;
    who.forEach((p) => g.release(p));
    g.unbody(v); v.sleep = 0; park(v, 0, 3);
    a.ack = b.ack = 0;
    return d;
  };
  const one = move(g.N.gena, [a]), two = move(g.N.pasha, [a, b]), fat = move(g.N.uncle, [a]);
  assert.ok(one > 1.5, `один протащил ${one}`);
  assert.ok(two > one * 1.2, `вдвоём ${two}, один ${one}`);
  assert.ok(fat < one * 0.7, `дядя ${fat}, обычный ${one}`);
});

test('гости замечают тело, а под «Горько!» – нет', () => {
  const { g, ps: [p] } = make();
  run(g, 1);
  g.gorko(1);
  assert.ok(g.gorkoT > 0);
  park(g.N.valera, 1, 1); g.sleepNow(g.N.valera);
  const s = g.sus;
  run(g, 5);
  assert.ok(g.sus <= s + 0.01, 'под «Горько!» не видят');
  run(g, 8);
  assert.ok(g.sus > 5, `подозрение ${g.sus}`);
  g.gorko(1);
  assert.equal(g.gorkoT <= 0, true, 'перезарядка');
});

test('музыка глушит звон подноса', () => {
  const { g, ps: [p] } = make();
  p.x = DJ.x; p.z = DJ.z; p.yaw = 0;
  assert.ok(g.noise({ x: 0, z: 3 }, 9) > 0);
  press(g, p, 'E');
  assert.ok(g.musicT > 0);
  assert.equal(g.noise({ x: 0, z: 3 }, 9), 0);
});

test('такси увозит насовсем и стоит 30 чаевых', () => {
  const { g, ps: [p] } = make();
  const v = g.N.ex;
  park(v, TAXI.x - 0.4, TAXI.z); g.sleepNow(v); run(g, 1);
  p.x = TAXI.x - 1; p.z = TAXI.z; p.yaw = yawTo(p.x, p.z, v.x, v.z);
  press(g, p, 'E'); assert.ok(p.grab);
  press(g, p, 'E');
  assert.ok(v.gone && !v.body && !p.grab);
  assert.equal(p.tips, -30);
});

test('живой гость: ответил голосом – хорошо, промолчал – подозрение', () => {
  for (const answer of [true, false]) {
    const { g, ps: [p] } = make();
    const v = g.N.pasha;
    run(g, 1);
    g.sleepNow(v); run(g, 0.5);
    g.seatBody(v, SEATS[10], p);
    p.x = SEATS[10].x + 0.6; p.z = SEATS[10].z; 
    v.askT = 0.1; run(g, 0.4);
    assert.ok(v.ask, 'вопрос задан');
    const s = g.sus;
    if (answer) { g.voice(1, true); run(g, 0.5); assert.equal(v.ask, null); assert.equal(p.tips, CFG.TIPS.answer); assert.ok(v.seated); }
    else { run(g, 6); assert.ok(g.sus > s + 8); assert.equal(v.seated, null); assert.ok(v.body); }
  }
});

test('заболтать: 10 секунд без пауз успокаивают, пауза сбивает', () => {
  const { g, ps: [p] } = make();
  const v = g.N.uncle;
  park(v, 16, 5); place(p, v, 'front', 1.4);
  let t = 0;
  run(g, 11, () => { if ((t += CFG.TICK) > 0.8) { t = 0; press(g, p, 'Q'); } });
  assert.ok(v.calm > 20, 'успокоился');
  assert.equal(p.tips, CFG.TIPS.calm);
  const m = g.N.mil;
  park(m, 16, 5); place(p, m, 'front', 1.4);
  press(g, p, 'Q');
  assert.equal(m.listen, 1);
  run(g, 5);
  assert.equal(m.listen, null, 'заскучала');
});

test('капли: выпил – уснул, в том числе игрок', () => {
  const { g, ps: [p] } = make();
  p.x = SHELF.x; p.z = SHELF.z; p.yaw = Math.PI / 2;
  press(g, p, 'R'); assert.equal(p.item, 'drops');
  p.x = 8.4; p.z = 1.5; p.yaw = -Math.PI / 2;
  press(g, p, 'E'); assert.equal(g.spiked.bar, 1);
  press(g, p, 'R');
  run(g, CFG.DROPS_DELAY);
  assert.ok(p.body, 'сам выпил и уснул');
  g.spiked.t1 = 1; g.N.uncle.drinkT = 0.1; 
  g.N.uncle.x = SEATS[0].x; g.N.uncle.z = SEATS[0].z; g.N.uncle.calm = 60; g.N.uncle.q = [];
  run(g, CFG.DROPS_DELAY + 1.5);
  assert.ok(g.N.uncle.body || g.N.valera.body || g.N.granny.body, 'гость выпил и уснул');
});

test('приметы однозначно указывают на настоящего жениха, но не по первым двум', () => {
  for (let s = 1; s < 200; s++) {
    const g = new Game({ seed: s });
    const r = g.traits[g.real].join();
    assert.equal(g.traits.filter((t) => t.join() === r).length, 1, `сид ${s}`);
    const two = g.traits.filter((t) => t.slice(0, 2).join() === g.traits[g.real].slice(0, 2).join()).length;
    assert.equal(two, 2, `сид ${s}: по двум строкам должно оставаться двое`);
    g.phys.free();
  }
});

test('весь вечер: тост, танец, фото и верная ставка дают победу', () => {
  const { g, ps: [p, q] } = make(3);
  g.sofaHack = true;
  g.choose(p, g.cands[g.real]);
  g.bet(1, g.real); g.bet(2, (g.real + 1) % 3);
  // буянов увозит такси, чтобы не мешали
  for (const k of ['ex', 'uncle']) { g.N[k].gone = true; }
  let t = 0;
  run(g, CFG.DURATION + 1, () => {
    for (const c of g.cands) if (c !== g.chosen) c.calm = 5;
    if (g.t > CFG.TOAST[0] && !g.toast.done) { p.x = MIC.x; p.z = MIC.z + 0.5; if ((t += CFG.TICK) > 0.5) { t = 0; press(g, p, 'Q'); } }
  });
  const o = g.over;
  assert.equal(o.events.toast, 'ok'); assert.equal(o.events.dance, 'ok'); assert.equal(o.events.photo, 'ok');
  assert.ok(o.win, o.ending + ' ' + o.love);
  assert.ok(o.right);
  assert.equal(o.bets[0].pay, 100); assert.equal(o.bets[1].pay, 0);
  assert.equal(o.champion, 'И1');
});

test('спящий гость в кадре считается, только если его держат', () => {
  const { g, ps: [p] } = make();
  g.t = CFG.PHOTO[0] + 1;
  const v = g.N.valera;
  v.x = 0; v.z = -6.5; g.sleepNow(v); run(g, 0.6);
  const a = g.inPhoto();
  p.x = v.x + 0.5; p.z = v.z; p.yaw = yawTo(p.x, p.z, v.x, v.z);
  press(g, p, 'E'); assert.ok(p.grab);
  assert.equal(g.inPhoto(), a + 1);
});

test('вредитель и наклейки: большинство увольняет', () => {
  const { g, ps } = make(5, { sab: 'on' });
  const bad = ps.find((p) => p.sab), good = ps.filter((p) => !p.sab);
  assert.equal(ps.filter((p) => p.sab).length, 1);
  for (let i = 0; i < 3; i++) {
    assert.equal(bad.fired, false);
    good[i].x = 16; good[i].z = 5; bad.x = 16; bad.z = 4; good[i].yaw = yawTo(16, 5, 16, 4);
    ps.forEach((o) => { if (o !== bad && o !== good[i]) { o.x = 0; o.z = 0; } });
    press(g, good[i], 'V');
  }
  assert.ok(bad.fired);
  assert.equal(good[0].tips, CFG.TIPS.stickRight);
});

test('пакость будит спящего и пачкает перчатки', () => {
  const { g, ps } = make(4, { sab: 'on' });
  const bad = ps.find((p) => p.sab);
  bad.sabCd = 0;
  const v = g.N.gena;
  park(v, 16, 5); g.sleepNow(v); run(g, 1);
  bad.x = v.x + 0.7; bad.z = v.z; bad.yaw = yawTo(bad.x, bad.z, v.x, v.z);
  g.key(bad.id, 'X', true); run(g, 2);
  assert.equal(v.body, null, 'проснулся');
  assert.ok(bad.cream > 0 && bad.tips === CFG.TIPS.sabotage);
});

test('взять стул и кинуть: сбивает с ног, стул летит по физике', () => {
  const { g, ps: [p] } = make();
  const v = g.N.pasha;
  run(g, 0.5);
  const q = g.chairs[11];
  q.b.setTranslation({ x: 16, y: 0.47, z: 7 }, true); run(g, 0.3);
  p.x = 16; p.z = 6; p.yaw = Math.PI; p.pitch = -0.6;
  press(g, p, 'P'); assert.equal(p.item, 'chair');
  park(v, 16, 3, 0); p.yaw = 0; p.pitch = 0.05;
  g.key(1, 'M', true); run(g, 0.25); g.key(1, 'M', false);
  assert.equal(p.prop, null);
  run(g, 1);
  assert.ok(v.body, 'упал');
  const t = q.b.translation();
  assert.ok(t.y > 0 && t.y < 2 && t.z < 5.5, `стул в ${t.x},${t.y},${t.z}`);
  run(g, 130);
  assert.ok(!v.tumble);
});

test('выдернуть стул из-под сидящего', () => {
  const { g, ps: [p] } = make();
  run(g, 0.6);
  const v = g.N.sveta, s = v.home;
  assert.equal(v.anim, 's');
  p.x = s.x + Math.sin(s.yaw) * 1; p.z = s.z + Math.cos(s.yaw) * 1; p.yaw = yawTo(p.x, p.z, s.x, s.z); p.pitch = -0.8;
  press(g, p, 'P');
  assert.equal(p.item, 'chair'); assert.ok(v.body && v.tumble);
});

test('торт в лицо ослепляет, помидор начинает потасовку', () => {
  const { g, ps: [p] } = make();
  const m = g.N.mil;
  p.x = 8.6; p.z = -5.9; p.yaw = 0; p.pitch = -1.2;
  press(g, p, 'P'); assert.equal(p.item, 'cake'); assert.equal(g.cakeLeft, 11);
  p.x = 16; p.z = 7; p.yaw = 0; p.pitch = 0.05; park(m, 16, 4, Math.PI);
  g.key(1, 'M', true); run(g, 0.6); g.key(1, 'M', false); run(g, 0.6);
  assert.ok(m.blind > 5, 'тёща ослеплена'); assert.equal(g.watchful(m), false);
  assert.ok(g.log.some((e) => e.e === 'splat' && e.k === 'cake'));
  const v = g.N.gena; park(v, 16, 4, Math.PI); m.x = 0; m.z = 2;
  g.takeProp(p, g.addProp('tomato', 16, 1, 7));
  g.key(1, 'M', true); run(g, 0.6); g.key(1, 'M', false); run(g, 0.5);
  assert.ok(v.fight, 'Гена зол');
  run(g, 3);
  assert.ok(g.log.filter((e) => e.e === 'splat').length >= 1);
  assert.ok(g.props.size > 30);
});

test('гости не застревают и предметы не копятся бесконечно', () => {
  const { g, ps } = make(4);
  let k = 0;
  g.addLove = () => {}; g.addSus = () => {};
  run(g, 300, () => {
    if (++k % 40 === 0) { const f = g.npcs[4 + (k % 9)], w = g.npcs[4 + ((k * 7) % 9)]; if (!f.body && !w.body && f !== w && f.key !== 'granny') g.startFight(f, w); }
  });
  assert.ok(g.props.size <= 85, `предметов ${g.props.size}`);
  for (const n of g.npcs) assert.ok(Number.isFinite(n.x) && n.x > -17 && n.x < 27 && Math.abs(n.z) < 10, n.name);
});

test('гость, который встал из-за стола, не стоит внутри стула', () => {
  const { g } = make();
  run(g, 0.6);
  const n = g.N.pasha;
  assert.equal(n.anim, 's');
  g.startFight(n, g.N.gena);
  run(g, 0.3);
  assert.notEqual(n.anim, 's');
  assert.ok(Math.hypot(n.x - n.home.x, n.z - n.home.z) > 0.5);
  assert.ok(isFree(n.x, n.z, 0.25));
});

test('«Горько!»: жених добегает до невесты, и они целуются рядом', () => {
  const { g, ps: [p] } = make();
  run(g, 0.5);
  const c = g.cands[0], b = g.N.bride;
  g.choose(p, c);
  g.gorko(p.id);
  run(g, CFG.GORKO_TIME - 2);
  assert.ok(g.gorkoT > 0);
  assert.ok(Math.hypot(c.x - b.x, c.z - b.z) < 0.9, 'стоят рядом');
  assert.equal(c.anim, 'k'); assert.equal(b.anim, 'k');
});

test('упавшие тела гнутся в суставах только в пределах и не разъезжаются', () => {
  // угол между осями двух частей
  const up = (q) => [2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x)];
  for (const shape of Object.keys(SHAPES)) {
    const p = new Physics(), b = p.spawn(0, -1.6, 0.7, { shape, px: 1.2, pz: -1.4 }), { parts, joints } = skeleton(shape);
    for (let i = 0; i < 120; i++) p.step([]);
    for (const j of joints) {
      const at = [j.a, j.b].map((k) => {
        const q = b[k].rotation(), t = b[k].translation(), v = j.p.map((x, i) => x - parts[k].c[i]);
        const c = [q.y * v[2] - q.z * v[1] + q.w * v[0], q.z * v[0] - q.x * v[2] + q.w * v[1], q.x * v[1] - q.y * v[0] + q.w * v[2]];
        return [t.x + v[0] + 2 * (q.y * c[2] - q.z * c[1]), t.y + v[1] + 2 * (q.z * c[0] - q.x * c[2]), t.z + v[2] + 2 * (q.x * c[1] - q.y * c[0])];
      });
      assert.ok(Math.hypot(at[0][0] - at[1][0], at[0][1] - at[1][1], at[0][2] - at[1][2]) < 0.03, `${shape}: сустав ${j.a}–${j.b} разъехался`);
      if (!j.hinge) continue;
      const u = up(b[j.a].rotation()), w = up(b[j.b].rotation()), a = Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1] + u[2] * w[2])));
      assert.ok(a < Math.max(...j.hinge.map(Math.abs)) + 0.12, `${shape}: сустав ${j.a}–${j.b} согнут на ${(a * 57.3).toFixed(0)}°`);
    }
    p.free();
  }
});
