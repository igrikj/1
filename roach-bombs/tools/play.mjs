// Проходит одиночную сборку от меню до второго раунда, без кадров (кадры снимает look.mjs): node tools/play.mjs
import { createRequire } from 'node:module'; const { chromium } = createRequire('/')('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 640, height: 400 } });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text()) && console.log(m.type(), m.text().slice(0, 700))); p.on('pageerror', (e) => console.log('ОШИБКА', e.stack.slice(0, 700)));
await p.addInitScript('globalThis.__FIXED = true'); await p.goto('file://' + process.cwd() + '/dist/roaches-solo.html'); await p.waitForFunction('window.ready', null, { timeout: 90000 }); await p.waitForTimeout(1500); 
await p.fill('#name', 'Игорь'); await p.click('#join button'); await p.waitForFunction('__app.S.me'); await p.waitForTimeout(2500); 
const pos = () => p.evaluate(() => [__app.S.body.x, __app.S.body.z]); const a = await pos(); await p.keyboard.down('KeyW'); await p.keyboard.down('ShiftLeft'); await p.waitForTimeout(2500);  await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft'); console.log('сдвиг', a, await pos());
console.log(await p.evaluate(() => ({ locked: !!document.pointerLockElement, off: __app.S.off.length() })));
// бомба на соседе, потом на мне
await p.evaluate(() => { const g = __app.net.room.game, me = [...g.players.values()][0]; const o = g.ents.find((e) => e.pl && e !== me.e); o.b.x = me.e.b.x + 1.6; o.b.z = me.e.b.z; me.cd = 0; __app.S.cam.yaw = Math.PI / 2; o.shame = 99; }); await p.waitForTimeout(900);  await p.evaluate(() => __app.act()); await p.waitForTimeout(4200); 
await p.waitForFunction(() => __app.net.room.game.players.get(1).kills > 0, null, { timeout: 30000 }).catch(() => console.log('подрыва нет')); await p.waitForTimeout(250); 
await p.evaluate(() => { const g = __app.net.room.game, [me, x] = [...g.players.values()]; me.e.bomb = { t: 4.05, own: x, passed: false }; }); await p.waitForTimeout(1200);  await p.waitForFunction('__app.S.dead', null, { timeout: 30000 }); await p.waitForTimeout(1800); 
await p.evaluate(() => { __app.net.room.game.t = 0.2; }); await p.waitForTimeout(3000);  await p.waitForSelector('#final:not([hidden])', { timeout: 20000 }); await p.waitForTimeout(400);  await p.click('#next'); await p.waitForTimeout(1500); console.log('второй раунд', await p.evaluate(() => [__app.S.phase, __app.S.dead, __app.net.room.round])); await b.close();
