// Deterministic bodycam clip: node tools/film.mjs out_dir '{"w","h","q","fps","from","to","every"}'. Several processes can each render a slice.
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public'),
  out = process.argv[2];
const o = { w: 960, h: 540, q: 'mid', fps: 30, from: 0, to: 1e9, every: 1, ...JSON.parse(process.argv[3] || '{}') };
const types = { html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp', bin: 'application/octet-stream' };
const srv = http
  .createServer((q, r) => {
    const f = path.join(root, new URL(q.url, 'http://x').pathname);
    if (!fs.existsSync(f)) {
      r.writeHead(404);
      return r.end();
    }
    r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' });
    fs.createReadStream(f).pipe(r);
  })
  .listen(0);
await new Promise((r) => srv.on('listening', r));
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const p = await b.newPage({ viewport: { width: o.w, height: o.h } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`http://localhost:${srv.address().port}/index.html?test=1&q=${o.q}`);
await p.waitForFunction(() => window.G?.ready, null, { timeout: 60000 });
await p.evaluate(() => {
  // keyframes: time, yaw, pitch, walk, torch
  const K = [
    [0, 0.02, -0.1, 0, 1],
    [1.6, 0.05, -0.12, 0, 1],
    [2.4, 0.28, -0.16, 0.75, 1],
    [4.2, 0.34, -0.22, 0.9, 1],
    [5.6, -0.05, -0.14, 0.9, 1],
    [7.2, -0.42, -0.12, 0.8, 1],
    [8.4, -0.3, -0.1, 0.2, 1],
    [9.6, 0.1, -0.08, 0, 1],
    [10.6, 0.3, -0.1, 0, 0],
    [12.6, 0.12, -0.12, 0, 0],
    [13.4, 0.0, -0.12, 0.3, 1],
    [15, -0.1, -0.14, 0.8, 1],
  ];
  window.pose = (t) => {
    let i = 0;
    while (i < K.length - 2 && K[i + 1][0] < t) i++;
    const a = K[i],
      c = K[i + 1],
      u = Math.min(1, Math.max(0, (t - a[0]) / (c[0] - a[0]))),
      s = u * u * (3 - 2 * u),
      m = (k) => a[k] + (c[k] - a[k]) * s;
    G.inp.yaw = m(1);
    G.inp.pitch = m(2);
    G.inp.y = m(3);
    G.g.me.bulb.on = !!a[4];
  };
});
const end = Math.min(o.to, Math.round(15 * o.fps)),
  warm = Math.max(0, o.from - 14);
await p.evaluate(
  ([n, fps]) => {
    for (let i = 0; i < n; i++) {
      pose(i / fps);
      G.step(1 / fps);
    }
    G.size();
  },
  [warm, o.fps],
);
for (let i = warm; i < end; i++) {
  const show = i >= o.from && i % o.every === 0,
    near = o.every === 1 || i % o.every === 0 || i % o.every > o.every - 5;
  const u = await p.evaluate(
    ([i, fps, draw, show, first]) => {
      pose(i / fps);
      G.step(1 / fps);
      if (!draw) return;
      G.snap = first;
      G.draw(1 / fps);
      return show ? document.getElementById('view').toDataURL('image/jpeg', 0.96) : 0;
    },
    [i, o.fps, near, show, i < warm + 3 || o.every > 1],
  );
  if (u) fs.writeFileSync(`${out}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
}
await b.close();
srv.close();
process.exit(0);
