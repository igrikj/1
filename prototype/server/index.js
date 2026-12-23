import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { initPhysics } from './ragdoll.js';
import { Room } from './room.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
// Наружу отдаём только эти папки
const PUBLIC = { '/shared/': 'shared', '/vendor/three/': 'node_modules/three/build', '/vendor/addons/': 'node_modules/three/examples/jsm', '/client/': 'client', '/': 'client' };

export async function startServer({ port = 0, seed } = {}) {
  await initPhysics();
  const rooms = new Map();

  const server = http.createServer(async (req, res) => {
    let url;
    try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (url === '/') url = '/index.html';
    if (url === '/health') { res.writeHead(200).end('ok'); return; }
    const pre = Object.keys(PUBLIC).find((p) => url.startsWith(p));
    const base = path.join(ROOT, PUBLIC[pre]);
    const file = path.join(base, url.slice(pre.length));
    if (!file.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
    try {
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(data);
    } catch { res.writeHead(404).end('Нет такого файла'); }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024, perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 3 } } });
  wss.on('connection', (ws) => {
    let room = null, id = null;
    const conn = { send: (s) => { if (ws.readyState === 1 && ws.bufferedAmount < 2e6) ws.send(s); } };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!room) {
        if (m?.t !== 'join') return;
        const code = String(m.room || '').toUpperCase().replace(/[^A-ZА-Я0-9]/g, '').slice(0, 8) || newCode();
        if (!rooms.has(code)) {
          if (rooms.size >= 50) { conn.send(JSON.stringify({ t: 'full' })); return; }
          rooms.set(code, new Room(code, { seed }));
        }
        const r = rooms.get(code);
        id = r.join(conn, m.name, m.noMic);
        if (id) room = r;
        return;
      }
      try { room.msg(id, m); } catch (e) { console.error('Ошибка в сообщении', e); }
    });
    ws.on('close', () => { room?.leave(id); room = null; });
  });
  function newCode() {
    const A = 'ABCDEFGHKMNPRSTUVWXYZ';
    let c;
    do c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join(''); while (rooms.has(c));
    return c;
  }

  let last = performance.now();
  const loop = setInterval(() => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    for (const [code, r] of rooms) {
      try { r.tick(dt); } catch (e) { console.error('Ошибка в комнате', code, e); }
      if (!r.conns.size && Date.now() - r.emptyAt > 60_000) { r.game?.phys.free(); rooms.delete(code); }
    }
  }, 1000 / 60);
  const ping = setInterval(() => wss.clients.forEach((ws) => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); }), 15000);

  await new Promise((ok) => server.listen(port, ok));
  return {
    port: server.address().port, rooms,
    close: () => { clearInterval(loop); clearInterval(ping); wss.clients.forEach((c) => c.terminate()); return new Promise((ok) => server.close(ok)); },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startServer({ port: Number(process.env.PORT) || 3000 });
  console.log(`\n«Горько!» запущена.\n  На этом компьютере: http://localhost:${s.port}`);
  for (const list of Object.values(networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  В одной сети Wi-Fi:  http://${a.address}:${s.port}  (микрофон в браузере там не включится, играйте клавишей Q)`);
  console.log('');
}
