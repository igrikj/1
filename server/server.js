// Serves the game and passes player states around inside a room. It never interprets the states:
// the page checks everything it receives. Start with: npm install && npm start
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8080, MAX = 4, OPEN = ['index.html', 'style.css', 'src', 'vendor', 'assets'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(ROOT, p)), rel = path.relative(ROOT, file);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !OPEN.includes(rel.split(path.sep)[0])) { res.writeHead(404).end('Not found'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
  });
});

const rooms = new Map(); let next = 1;
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });
wss.on('connection', (ws, req) => {
  const code = String(new URL(req.url, 'http://x').searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (code.length < 3) { ws.close(1008); return; }
  const room = rooms.get(code) || new Map(); if (room.size >= MAX) { ws.send('{"t":"full"}'); ws.close(); return; }
  rooms.set(code, room); const id = 'p' + String(next++).padStart(6, '0'); room.set(id, ws); ws.alive = true; let budget = 60, stamp = Date.now();
  const send = o => { const s = JSON.stringify(o); for (const [k, c] of room) if (k !== id && c.readyState === 1 && c.bufferedAmount < 262144) c.send(s); };
  ws.send(JSON.stringify({ t: 'hi', id }));
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', raw => { // about 30 states a second per player is plenty
    const now = Date.now(); budget = Math.min(60, budget + (now - stamp) * .04); stamp = now; if (budget < 1) return; budget--;
    let s; try { s = JSON.parse(raw); } catch { return; } if (s && typeof s === 'object' && !Array.isArray(s)) send({ t: 's', id, s });
  });
  ws.on('close', () => { room.delete(id); send({ t: 'bye', id }); if (!room.size) rooms.delete(code); });
  ws.on('error', () => ws.terminate());
});
setInterval(() => { for (const c of wss.clients) { if (!c.alive) { c.terminate(); continue; } c.alive = false; c.ping(); } }, 15000);
server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
