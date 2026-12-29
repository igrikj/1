import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveRooms } from './rooms.js';
import { lanAddresses } from './lan.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.glb': 'model/gltf-binary' };
// Наружу отдаём только эти папки
const PUBLIC = { '/shared/': 'shared', '/vendor/three/': 'node_modules/three/build', '/vendor/cannon/': 'node_modules/cannon-es/dist', '/vendor/addons/': 'node_modules/three/examples/jsm', '/client/': 'client', '/': 'client' };

export async function startServer({ port = 0, seed } = {}) {
  const lan = await lanAddresses();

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
    } catch { res.writeHead(404).end('No such file'); }
  });

  // хозяин сидит на localhost, а друзьям нужен адрес в сети
  const hello = (conn, req) => { if (lan.length && /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '')) conn.send(JSON.stringify({ t: 'lan', url: `http://${lan[0]}:${server.address().port}` })); };
  const { rooms, stop } = serveRooms(server, { seed, hello });

  await new Promise((ok, no) => { server.once('error', no); server.listen(port, ok); }).catch((e) => { stop(); throw e; });
  return {
    port: server.address().port, rooms, lan,
    close: () => { stop(); return new Promise((ok) => server.close(ok)); },
  };
}
