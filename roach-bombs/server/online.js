// Сервис комнат для сайта Labs. Только WebSocket: саму игру отдаёт Caddy. Сборка: npm run build:online
import http from 'node:http';
import { serveRooms } from './rooms.js';
const PORT = Number(process.env.PORT) || 4312, HOST = '127.0.0.1', list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
const origins = list(process.env.ORIGINS || 'https://labs.lustrafx.com');
const server = http.createServer((req, res) => { if (req.url === '/health') res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'); else res.writeHead(404).end(); });
// адрес игрока дописывает Caddy, последним в списке
const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').at(-1).trim();
const { stop } = serveRooms(server, { path: '/just-another-roach/ws', maxRooms: Number(process.env.MAX_ROOMS) || 12, maxConns: 130, perIp: 20, rate: 150, origins, ipOf });
server.listen(PORT, HOST, () => console.log(`Roach rooms on ${HOST}:${PORT}`));
const bye = () => { stop(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); };
process.on('SIGTERM', bye); process.on('SIGINT', bye);
