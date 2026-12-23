import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
import { score } from '../server/lan.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function client(port, name, room) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const c = { ws, got: [], last: {}, send: (m) => ws.send(JSON.stringify(m)) };
  ws.on('message', (d) => { const m = JSON.parse(d); c.got.push(m); c.last[m.t] = m; });
  c.ready = new Promise((ok) => ws.on('open', () => { c.send({ t: 'join', name, room, noMic: true }); ok(); }));
  return c;
}

/** Ждёт условие, а не время: под нагрузкой фиксированные паузы врут. */
const until = async (f, what) => { const end = Date.now() + 8000; while (Date.now() < end) { try { if (f()) return; } catch { /* ещё не пришло */ } await wait(15); } throw new Error('не дождались: ' + what); };

test('трое заходят в комнату, начинают игру, один выходит', async () => {
  const s = await startServer({ seed: 5 });
  try {
    // Аня входит первой: хозяин тот, кто раньше открыл соединение, а параллельные соединения иногда меняются местами
    const a = client(s.port, 'Аня', 'TEST'); await until(() => a.last.lobby.players.length === 1, 'хозяйка в лобби');
    const b = client(s.port, 'Боря', 'test'); await b.ready; await until(() => a.last.lobby.players.length === 2, 'двое в лобби');
    const c = client(s.port, 'Боря', 'TEST'); await c.ready; await until(() => a.last.lobby.players.length === 3, 'трое в лобби');
    assert.equal(a.last.lobby.players.length, 3);
    assert.equal(new Set(a.last.lobby.players.map((p) => p.name)).size, 3, 'имена не повторяются');
    b.send({ t: 'start' }); await wait(60);
    assert.equal(a.last.lobby.phase, 'lobby', 'начинает только хозяин');
    a.send({ t: 'start' }); await until(() => b.last.begin && b.last.s?.p.length === 3, 'начало игры');
    assert.ok(b.last.begin && b.last.s);
    assert.equal(b.last.s.p.length, 3);
    assert.equal(b.last.begin.real, -1, 'честному игроку не присылают ответ');
    assert.ok(!JSON.stringify(b.last.s).includes('"real":0') && b.last.s.me.real === -1);
    const x = b.last.s.me.x;
    let seq = 1;
    for (let i = 0; i < 20; i++) { b.send({ t: 'in', s: [[seq++, 0, 1, 0, 0, 0]] }); await wait(33); }
    await until(() => b.last.s.me.ack >= 18, 'подтверждение ввода');
    assert.ok(b.last.s.me.ack >= 18, 'ввод подтверждён');
    assert.ok(Math.abs(b.last.s.me.x - x) < 0.6);
    // мусор не роняет сервер
    b.ws.send('{{{'); b.send({ t: 'in', s: 'x' }); b.send({ t: 'in', s: [[1, 'a']] }); b.send({ t: 'k' }); b.send(null); b.send({ t: 'bet', n: 'q' });
    c.ws.close(); await until(() => a.last.s.p.length === 2 && a.last.roster.p.length === 2, 'уход третьего');
    assert.equal(a.last.s.p.length, 2);
    const d = client(s.port, 'Вася', 'TEST'); await d.ready; await until(() => d.last.begin && a.last.roster.p.length === 3, 'вход опоздавшего');
    assert.ok(d.last.begin, 'опоздавший сразу в игре');
    a.ws.close(); b.ws.close(); d.ws.close();
  } finally { await s.close(); }
});

test('персонажа выбирают в лобби, двух одинаковых не бывает', async () => {
  const s = await startServer({ seed: 5 });
  try {
    const a = client(s.port, 'Аня', 'LOOK'); await until(() => a.last.lobby.players.length === 1, 'первая в лобби');
    const b = client(s.port, 'Боря', 'LOOK'); await until(() => a.last.lobby.players.length === 2, 'второй в лобби');
    const look = (n) => a.last.lobby.players.find((p) => p.name === n).look;
    assert.notEqual(look('Аня'), look('Боря'), 'по умолчанию разные');
    b.send({ t: 'look', k: 5 }); await until(() => look('Боря') === 5, 'Боря стал тамадой');
    a.send({ t: 'look', k: 5 }); a.send({ t: 'look', k: 99 }); a.send({ t: 'look', k: -1 }); a.send({ t: 'look', k: 'x' }); a.send({ t: 'look', k: 2 });
    await until(() => look('Аня') === 2, 'занятого и несуществующего не дали, свободного дали');
    assert.equal(look('Боря'), 5);
    a.send({ t: 'start' }); await until(() => a.last.roster?.p.length === 2, 'начало игры');
    assert.deepEqual(a.last.roster.p.map((p) => p.look), [2, 5], 'в игре те же персонажи');
    b.send({ t: 'look', k: 1 }); const c = client(s.port, 'Вика', 'LOOK'); await until(() => a.last.roster.p.length === 3, 'опоздавшая');
    const looks = a.last.roster.p.map((p) => p.look); assert.equal(new Set(looks).size, 3, 'у опоздавшей свой персонаж'); assert.equal(looks[1], 5, 'посреди игры не переодеться');
    a.ws.close(); b.ws.close(); c.ws.close();
  } finally { await s.close(); }
});

test('сервер не отдаёт чужие файлы', async () => {
  const s = await startServer();
  try {
    const get = (u) => fetch(`http://localhost:${s.port}${u}`).then((r) => r.status);
    assert.equal(await get('/client/..%2fpackage.json'), 403);
    assert.equal(await get('/server/index.js'), 404);
    assert.equal(await get('/shared/map.js'), 200);
    assert.equal(await get('/vendor/three/three.module.js'), 200);
  } finally { await s.close(); }
});

test('хозяину на localhost приходит адрес для друзей, гостям – нет', async () => {
  const s = await startServer();
  try {
    s.lan.length || s.lan.push('192.168.0.10'); // машина без сети
    const first = (host) => new Promise((ok, no) => {
      const w = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { host } });
      w.on('error', no); w.on('open', () => w.send(JSON.stringify({ t: 'join', name: 'Х', room: host.includes('local') ? 'AAA' : 'BBB' })));
      w.on('message', (m) => { w.close(); ok(JSON.parse(m)); });
    });
    assert.deepEqual(await first(`localhost:${s.port}`), { t: 'lan', url: `http://${s.lan[0]}:${s.port}` });
    assert.notEqual((await first(`192.168.0.10:${s.port}`)).t, 'lan');
  } finally { await s.close(); }
});

test('домашняя сеть важнее виртуальных', () => {
  const list = [{ name: 'vEthernet (WSL)', address: '172.20.0.1' }, { name: 'Ethernet 3', address: '192.168.56.1' }, { name: 'Беспроводная сеть', address: '192.168.1.23' }, { name: 'NordVPN', address: '10.5.0.2' }];
  const best = (main) => [...list].sort((a, b) => score(a, main) - score(b, main))[0].address;
  assert.equal(best('192.168.1.23'), '192.168.1.23');
  assert.equal(best('10.5.0.2'), '192.168.1.23', 'даже если интернет идёт через VPN');
});

test('занятый порт – понятная ошибка, а не падение', async () => {
  const s = await startServer();
  try { await assert.rejects(startServer({ port: s.port }), { code: 'EADDRINUSE' }); } finally { await s.close(); }
});
