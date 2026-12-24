// Проба в одиночку: та же комната и те же правила, но внутри браузера.
import glb from './assets/roach.glb';
import lods from './assets/roach-lods.bin';
import light from './assets/light.bin';
import cat from './assets/cat.bin';
import { startApp } from './main.js';
import { Room } from '../server/room.js';
globalThis.__FILES = { 'roach.glb': glb, 'roach-lods.bin': lods, 'light.bin': light, 'cat.bin': cat };
startApp({ solo: true, connect: async (onMsg) => {
  const room = new Room('SOLO', { fakes: 4 }); let id = null, last = performance.now();
  setInterval(() => { const n = performance.now(); room.tick((n - last) / 1000); last = n; }, 1000 / 60);
  const conn = { send: (s) => { const m = JSON.parse(s); queueMicrotask(() => onMsg(m)); } };
  return { room, send: (m) => { if (m.t === 'join') id ??= room.join(conn, m.name); else if (id) room.msg(id, m); } };
} });
