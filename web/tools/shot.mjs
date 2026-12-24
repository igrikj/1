// Проверочные кадры: node tools/shot.mjs <папка> <ширина> <высота> <dpr> <сценарий.js>
// Сценарий — асинхронная функция (h) => {...}; h.run(сек), h.shot(имя), h.eval(код)
import { createRequire } from 'node:module'; import { readFileSync, mkdirSync } from 'node:fs';
const pw = createRequire(import.meta.url)('playwright');
const [, , dir, W, H, dpr, sc] = process.argv; mkdirSync(dir, { recursive: true });
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: +dpr });
let ready = false; const errs = []; p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|fallback/.test(m.text()))) { errs.push(m.text()); console.log(m.type(), m.text().slice(0, 1200)); } }); p.on('pageerror', (e) => { errs.push(e.message); console.log('ERR', e.stack.slice(0, 800)); if (!ready) process.exit(1); });
await p.addInitScript(() => { window.__TEST = true; window.__HI = true; let s = 7; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; });
const T0 = Date.now(); await p.goto('file://' + process.cwd() + '/dist/index.html'); await p.waitForFunction('window.__G && __G.ready', null, { timeout: 45000 }); ready = true; console.log('загрузка', Date.now() - T0, 'мс');
const h = { p, eval: (c) => p.evaluate(c), run: (s, fps = 60) => p.evaluate(([s, f]) => { for (let i = 0; i < s * f; i++) __G.step(1 / f); }, [s, fps]), shot: async (n) => { await p.evaluate(() => __G.render()); await p.screenshot({ path: `${dir}/${n}.png` }); } };
await (await import('data:text/javascript;base64,' + Buffer.from('export default ' + readFileSync(sc, 'utf8')).toString('base64'))).default(h);
await b.close(); console.log(errs.length ? 'ОШИБОК: ' + errs.length : 'ошибок нет');
