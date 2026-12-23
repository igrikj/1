import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';
const until = async (f, what) => { const end = Date.now() + 8000; while (Date.now() < end) { try { if (f()) return; } catch { /* ещё не пришло */ } await new Promise((r) => setTimeout(r, 15)); } throw new Error('не дождались: ' + what); };
const client = async (port, name, room) => { const ws = new WebSocket(`ws://localhost:${port}/ws`), c = { ws, last: {}, send: (m) => ws.send(JSON.stringify(m)) }; ws.on('message', (d) => { const m = JSON.parse(d); c.last[m.t] = m; }); await new Promise((ok) => ws.on('open', ok)); c.send({ t: 'join', name, room }); return c; };
test('двое играют по сети, ввод доходит, чужая личность не утекает', async () => {
  const s = await startServer({ seed: 5 });
  try {
    const a = await client(s.port, 'Аня', 'TEST'), b = await client(s.port, 'Боря', 'test'); await until(() => a.last.lobby.players.length === 2, 'лобби');
    b.send({ t: 'start' }); a.send({ t: 'start' }); await until(() => a.last.s?.me && b.last.s?.me, 'раунд');
    const p = [...b.last.s.me.b]; for (let i = 1; i < 25; i++) { b.send({ t: 'in', s: [[i, 0, i < 13 ? 100 : -100, 1]] }); await new Promise((r) => setTimeout(r, 33)); }
    await until(() => b.last.s.me.ack >= 24, 'подтверждение'); assert.ok(b.last.s.me.b.some((v, i) => Math.abs(v - p[i]) > 0.01));
    const { tg } = a.last.s.me; assert.equal(tg.name, 'Боря', 'имя цели известно'); assert.deepEqual(Object.keys(tg).sort(), ['done', 'kind', 'list', 'name'], 'но не то, какой это таракан'); assert.equal(tg.kind, -1, 'вид неизвестен, пока не унюхал');
    const j = JSON.stringify([{ ...a.last.s, me: { ...a.last.s.me, tg: 0 } }, a.last.begin]); assert.ok(!j.includes('Боря') && !j.includes('"who"')); assert.notEqual(a.last.begin.i, b.last.begin.i);
    b.ws.send('{{{'); b.send(null); b.send({ t: 'bomb', i: 'x' }); b.send({ t: 'emo' }); b.ws.close(); await until(() => a.last.final, 'финал'); assert.equal(a.last.final.rows.length, 1); a.ws.close();
  } finally { await s.close(); }
});
test('сервер отдаёт только игру', async () => { const s = await startServer(); try { const get = (u) => fetch(`http://localhost:${s.port}${u}`).then((r) => r.status); assert.equal(await get('/client/..%2fpackage.json'), 403); assert.equal(await get('/server/index.js'), 404); assert.equal(await get('/shared/map.js'), 200); assert.equal(await get('/client/assets/roach.glb'), 200); } finally { await s.close(); } });
