// Запуск игры: node server/start.js [--open]
import { spawn } from 'node:child_process';
import { startServer } from './index.js';

const want = Number(process.env.PORT) || 3000;
let s = null;
for (let port = want; !s; port++) {
  try { s = await startServer({ port }); } catch (e) {
    if (e.code !== 'EADDRINUSE' || port >= want + 10) { console.error('\nНе удалось запустить игру:', e.message); process.exit(1); }
  }
}
const home = `http://localhost:${s.port}`, [first, ...rest] = s.lan;
console.log(`
  «Горько!» запущена. Не закрывайте это окно, пока играете.

  Вам:      ${home}
  Друзьям:  ${first ? `http://${first}:${s.port}` : 'сеть не найдена, подключите компьютер к Wi-Fi'}${rest.length ? `\n            если не открылось: ${rest.map((a) => `http://${a}:${s.port}`).join('  ')}` : ''}

  Друзья должны быть в той же сети Wi-Fi. Микрофон работает только у вас, друзья болтают клавишей Q.
`);
if (process.argv.includes('--open')) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', home]] : process.platform === 'darwin' ? ['open', [home]] : ['xdg-open', [home]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}
