// Комнаты по WebSocket: общие для домашнего сервера (index.js) и сервиса на сайте (online.js).
import { WebSocketServer } from 'ws';
import { Room } from './room.js';

/** sameHost: пускать только страницу с того же адреса, что и сервер. sameHost, perIp, maxConns, rate нужны только серверу, открытому в интернет. */
export function serveRooms(server, { path = '/ws', seed, maxRooms = 50, maxConns = Infinity, perIp = Infinity, rate = Infinity, sameHost = false, ipOf = (req) => req.socket.remoteAddress, hello } = {}) {
  const rooms = new Map(), ips = new Map();
  const own = (origin, host) => { try { return !!host && new URL(origin).host === host.toLowerCase(); } catch { return false; } };
  const verifyClient = ({ req, origin }, ok) => {
    if (sameHost && !own(origin, req.headers.host)) return ok(false, 403);
    if (wss.clients.size >= maxConns || (ips.get(ipOf(req)) || 0) >= perIp) return ok(false, 503);
    ok(true);
  };
  const wss = new WebSocketServer({ server, path, verifyClient, maxPayload: 16 * 1024, perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 3 } } });
  wss.on('error', () => {}); // о занятом порте сообщает server.listen
  wss.on('connection', (ws, req) => {
    let room = null, id = null, left = rate, at = Date.now(); const ip = ipOf(req); ips.set(ip, (ips.get(ip) || 0) + 1);
    const conn = { send: (s) => { if (ws.readyState === 1 && ws.bufferedAmount < 2e6) ws.send(s); } };
    hello?.(conn, req);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      if (rate < Infinity) { const n = Date.now(); left = Math.min(rate, left + (n - at) / 1000 * rate); at = n; if (--left < 0) return ws.terminate(); }
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!room) {
        if (m?.t !== 'join') return;
        const code = String(m.room || '').toUpperCase().replace(/[^A-ZА-Я0-9]/g, '').slice(0, 8) || newCode();
        if (!rooms.has(code)) {
          if (rooms.size >= maxRooms) { conn.send(JSON.stringify({ t: 'full', all: true })); return; }
          rooms.set(code, new Room(code, { seed }));
        }
        const r = rooms.get(code);
        id = r.join(conn, m.name);
        if (id) room = r;
        return;
      }
      try { room.msg(id, m); } catch (e) { console.error('Message error', e); }
    });
    ws.on('close', () => { room?.leave(id); room = null; const n = ips.get(ip) - 1; if (n > 0) ips.set(ip, n); else ips.delete(ip); });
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
      try { r.tick(dt); } catch (e) { console.error('Room error', code, e); }
      if (!r.conns.size && Date.now() - r.emptyAt > 60_000) { rooms.delete(code); }
    }
  }, 1000 / 60);
  const ping = setInterval(() => wss.clients.forEach((ws) => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; ws.ping(); }), 15000);
  return { rooms, wss, stop: () => { clearInterval(loop); clearInterval(ping); wss.clients.forEach((c) => c.terminate()); } };
}
