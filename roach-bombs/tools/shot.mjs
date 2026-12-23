// node tools/shot.mjs файл.html кадр.png [ширина высота]
import { createRequire } from 'node:module'; const { chromium } = createRequire('/')('playwright');
const [, , f, o, w = 1600, h = 800] = process.argv; const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 1500))); p.on('pageerror', (e) => console.log('ОШИБКА', e.stack.slice(0, 900)));
await p.goto('file://' + process.cwd() + '/' + f); await p.waitForFunction('window.ready', null, { timeout: 90000 }).catch((e) => console.log(e.message)); await p.screenshot({ path: o }); await b.close();
