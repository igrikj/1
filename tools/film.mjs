// The clip: tools/clip.js played frame by frame, without a video card.
//   node tools/film.mjs out_dir '{"w","h","q","fps","from","to","every"}'   frames; several processes can each take a slice
//   node tools/film.mjs out_dir '{"sound":1,"fps":25}'                      sound.wav + lines.json (what is said and when), a few seconds
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)),
  root = process.env.FILM_ROOT || path.join(here, '..', 'public'),
  out = process.argv[2];
const o = { w: 960, h: 540, q: 'mid', fps: 25, from: 0, to: 1e9, every: 1, ...JSON.parse(process.argv[3] || '{}') };
const types = { html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp' };
const srv = http
  .createServer((q, r) => {
    const f = path.join(root, new URL(q.url, 'http://x').pathname);
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) {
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
await p.addInitScript(() => {
  let s = 1234567;
  Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
});
await p.goto(`http://localhost:${srv.address().port}/index.html?test=1&q=${o.sound ? 'low' : o.q}`);
await p.waitForFunction(() => window.G?.ready, null, { timeout: 60000 });
await p.addScriptTag({ content: fs.readFileSync(path.join(here, 'clip.js'), 'utf8') });
const len = await p.evaluate(() => CLIP_LEN),
  end = Math.min(o.to, Math.round(len * o.fps));
if (o.sound) {
  const [wav, lines] = await p.evaluate(
    async ([n, fps, len]) => {
      const C = new OfflineAudioContext(2, Math.ceil(len * 48000), 48000);
      window.AudioContext = function () {
        return C;
      };
      const { Sound } = await import('/js/audio.js'),
        { LINES } = await import('/js/lines.js'),
        L = [];
      G.sound = new Sound();
      await G.sound.voices(await (await fetch('/assets/voices.txt')).text(), await (await fetch('/assets/voices.json')).json());
      let now = 0;
      G.hud.say = (key, who, d, far) => {
        const [c, w, i] = key.split('.');
        L.push({ t: now, d, who: G.hud.name(who, key) + (far ? ', издалека' : ''), text: LINES[c][w][+i], key });
      };
      for (let i = 0; i < n; i++)
        C.suspend(i / fps).then(() => {
          now = i / fps;
          const k = tell(now, 1 / fps);
          if (L.length && L.at(-1).k === undefined) for (const l of L) l.k ??= k;
          C.resume();
        });
      const B = await C.startRendering(),
        a = B.getChannelData(0),
        c = B.getChannelData(1),
        w = new Int16Array(a.length * 2);
      for (let i = 0; i < a.length; i++) {
        w[i * 2] = Math.max(-1, Math.min(1, a[i])) * 32767;
        w[i * 2 + 1] = Math.max(-1, Math.min(1, c[i])) * 32767;
      }
      const u = new Uint8Array(w.buffer);
      let s = '';
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      return [btoa(s), L];
    },
    [end, o.fps, len],
  );
  const d = Buffer.from(wav, 'base64'),
    h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + d.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(48000, 24);
  h.writeUInt32LE(192000, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(d.length, 40);
  fs.writeFileSync(path.join(out, 'sound.wav'), Buffer.concat([h, d]));
  fs.writeFileSync(path.join(out, 'lines.json'), JSON.stringify(lines, null, 1));
  console.log('frames', end, 'seconds', len.toFixed(1));
  for (const l of lines) console.log(l.k, l.t.toFixed(2), l.d.toFixed(1), l.who + ':', l.text);
} else {
  const warm = Math.max(0, o.from - 14);
  await p.evaluate(
    ([n, fps]) => {
      for (let i = 0; i < n; i++) tell(i / fps, 1 / fps);
      G.size?.();
    },
    [warm, o.fps],
  );
  let first = 3;
  for (let i = warm; i < end; i++) {
    const show = i >= o.from && i % o.every === 0,
      near = o.every === 1 || show || i % o.every > o.every - 5;
    const u = await p.evaluate(
      ([i, fps, draw, show, first]) => {
        G.snap = 0;
        tell(i / fps, 1 / fps);
        if (!draw) return;
        G.snap ||= first;
        G.draw(1 / fps);
        return show ? document.getElementById('view').toDataURL('image/jpeg', 0.95) : 0;
      },
      [i, o.fps, near, show, first-- > 0 || o.every > 1],
    );
    if (u) fs.writeFileSync(`${out}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
  }
}
await b.close();
srv.close();
process.exit(0);
