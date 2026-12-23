import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';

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
    const a = client(s.port, 'Аня', 'TEST'), b = client(s.port, 'Боря', 'test');
    await a.ready; await b.ready; await until(() => a.last.lobby.players.length === 2, 'двое в лобби');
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
