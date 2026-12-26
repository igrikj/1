// Headless capture: node tools/shot.mjs out.png '{"w":960,"h":540,"q":"mid","frames":6,"warm":1.0,"eval":"..."}'
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2],
  o = { w: 960, h: 540, q: 'mid', frames: 6, warm: 0, dt: 1 / 30, eval: '', ...JSON.parse(process.argv[3] || '{}') };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public');
const mt = { html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp' };
const srv = http
  .createServer((q, r) => {
    const f = path.join(root, decodeURI(q.url.split('?')[0]));
    fs.readFile(f, (e, d) => {
      if (e) {
        r.writeHead(404);
        return r.end();
      }
      r.writeHead(200, { 'content-type': mt[f.split('.').pop()] || 'application/octet-stream' });
      r.end(d);
    });
  })
  .listen(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }),
  p = await b.newPage({ viewport: { width: o.w, height: o.h }, deviceScaleFactor: 1 });
p.on('console', (m) => {
  if (m.type() === 'error' || o.log) console.log(m.text().slice(0, 3000));
});
p.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 2000)));
const T = Date.now();
await p.goto(`http://localhost:${srv.address().port}/index.html?test=1&q=${o.q}`);
await p.waitForFunction(() => window.G && (window.G.ready || window.G.error), null, { timeout: 100000 });
const err = await p.evaluate(() => G.error);
if (err) {
  console.log(err.slice(0, 3000));
  process.exit(1);
}
console.log('ready', Date.now() - T, 'ms');
const shots = Array.isArray(o.shots) ? o.shots : [{ eval: o.eval, warm: o.warm, out }];
for (const s of shots) {
  const t = Date.now();
  const r = await p.evaluate(
    async ([o, s]) => {
      if (s.eval) await (0, eval)('(async()=>{' + s.eval + '})()');
      for (let t = 0; t < (s.warm || 0); t += 1 / 60) G.step(1 / 60);
      G.size();
      G.snap = true;
      for (let i = 0; i < o.frames; i++) {
        if (i === Math.min(3, o.frames - 2)) G.snap = false;
        if (!o.freeze) G.step(o.dt);
        G.draw(o.dt);
        await new Promise((r) => setTimeout(r));
      }
      G.draw(o.dt);
      const u = document.getElementById('view').toDataURL('image/png');
      return { u, info: { tris: Math.round(G.R.tris), w: G.R.w, h: G.R.h, me: G.g.me.pos, note: window.__p } };
    },
    [o, s],
  );
  fs.writeFileSync(s.out, Buffer.from(r.u.split(',')[1], 'base64'));
  console.log(s.out, JSON.stringify(r.info), Date.now() - t, 'ms');
}
await b.close();
srv.close();
