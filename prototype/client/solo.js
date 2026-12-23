// Одиночная проба: та же комната и симуляция, но прямо в браузере, без сервера.
import { startApp } from './main.js';
import { initPhysics } from '../server/ragdoll.js';
import { Room } from '../server/room.js';

async function connect(onMsg) {
  await initPhysics();
  const room = new Room('SOLO'); let id = null, last = performance.now();
  setInterval(() => { const n = performance.now(); room.tick((n - last) / 1000); last = n; }, 1000 / 60);
  const conn = { send: (s) => { const m = JSON.parse(s); queueMicrotask(() => onMsg(m)); } };
  return { room, send: (m) => { if (m.t === 'join') id ??= room.join(conn, m.name, m.noMic); else if (id) room.msg(id, m); } };
}
startApp({ connect, solo: true });
