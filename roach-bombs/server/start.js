// Запуск игры: node server/start.js [--open]
import { spawn } from 'node:child_process';
import { startServer } from './index.js';

const want = Number(process.env.PORT) || 3000;
let s = null;
for (let port = want; !s; port++) {
  try { s = await startServer({ port }); } catch (e) {
    if (e.code !== 'EADDRINUSE' || port >= want + 10) { console.error('\nCould not start the game:', e.message); process.exit(1); }
  }
}
const home = `http://localhost:${s.port}`, [first, ...rest] = s.lan;
console.log(`
  Just Another Roach is running. Keep this window open while you play.

  You:      ${home}
  Friends:  ${first ? `http://${first}:${s.port}` : 'no network found, connect this computer to Wi-Fi'}${rest.length ? `\n            if that does not open: ${rest.map((a) => `http://${a}:${s.port}`).join('  ')}` : ''}

  Friends must be on the same Wi-Fi network.
`);
if (process.argv.includes('--open')) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', home]] : process.platform === 'darwin' ? ['open', [home]] : ['xdg-open', [home]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}
