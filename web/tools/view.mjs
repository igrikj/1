// node tools/view.mjs out.png W H cols "<js-массив ячеек>"
import { createRequire } from 'node:module';
const require = createRequire('/opt/pw-browsers/'); let pw; try { pw = require('playwright'); } catch { pw = createRequire(import.meta.url)('playwright'); }
const [, , out, W, H, cols, cells] = process.argv;
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +W, height: +H } });
p.on('console', (m) => { if (m.type() !== 'log') console.log(m.type(), m.text().slice(0, 1500)); }); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('file://' + process.cwd() + '/dist/viewer.html'); await p.waitForFunction('window.ready', null, { timeout: 60000 });
await p.evaluate(`window.sheet(${cells}, ${cols})`);
await p.screenshot({ path: out }); await b.close();
