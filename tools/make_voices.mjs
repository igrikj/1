// Speaks public/js/lines.js with RHVoice (Debian packages rhvoice, rhvoice-russian) -> public/assets/voices.txt (base64 mp3) + voices.json.
// Only voices under free licences are used: aleksandr, anna, elena (LGPL in the Debian package), aleksandr-hq (CC BY-SA).
import { execFileSync, execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { LINES } from '../public/js/lines.js';
const OUT = process.argv[2] || 'public/assets',
  TMP = process.argv[3] || '/tmp/voices';
fs.mkdirSync(TMP, { recursive: true });
// voice, speech rate %, pitch %, then resampling factor k (>1 = smaller body, younger) with the tempo kept
const V = {
  tema: { p: 'aleksandr', r: 118, t: 104, k: 1.1 },
  lera: { p: 'anna', r: 112, t: 104, k: 1.05 },
  gosha: { p: 'aleksandr', r: 112, t: 92, k: 0.97 },
  max: { p: 'aleksandr-hq', r: 108, t: 98, k: 1.05 },
  boy: { p: 'anna', r: 88, t: 118, k: 1.2 },
  nik: { p: 'aleksandr-hq', r: 100, t: 86, k: 0.92 },
  vera: { p: 'elena', r: 100, t: 96, k: 0.98 },
};
const radio =
  'highpass=f=420,lowpass=f=2700,acrusher=bits=9:mix=0.35:mode=log,compand=attacks=0.01:decays=0.2:points=-60/-40|-30/-14|0/-5,vibrato=f=0.9:d=0.05,aecho=0.8:0.5:22:0.18';
const loud = 'highpass=f=140,compand=attacks=0.005:decays=0.12:points=-60/-50|-30/-16|0/-3,treble=g=3:f=3000';
const jobs = [];
for (const [cat, by] of Object.entries(LINES))
  for (const [who, list] of Object.entries(by)) list.forEach((text, i) => jobs.push({ key: `${cat}.${who}.${i}`, cat, who, text }));
const run = (j) =>
  new Promise((ok, no) => {
    const v = V[j.who],
      w = path.join(TMP, j.key + '.wav'),
      m = path.join(TMP, j.key + '.raw');
    const p = execFile('RHVoice-test', ['-p', v.p, '-r', v.r, '-t', v.t, '-o', w], (e) => {
      if (e) return no(e);
      const fx = j.cat.startsWith('tape') ? radio : j.who === 'boy' ? 'highpass=f=200,lowpass=f=5200,aecho=0.8:0.6:60|140:0.25|0.15' : loud;
      const f = `asetrate=24000*${v.k},aresample=24000,atempo=${(1 / v.k).toFixed(4)},silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,${fx},dynaudnorm=f=250:g=5:p=0.85,apad=pad_dur=0.06`;
      execFile('ffmpeg', ['-y', '-v', 'error', '-i', w, '-af', f, '-ar', '24000', '-ac', '1', '-f', 's16le', m], (e2) =>
        e2 ? no(e2) : ok(),
      );
    });
    p.stdin.end(j.text);
  });
const q = [...jobs];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (q.length) await run(q.shift());
  }),
);
// one long clip, silence between the lines; the index holds start and length in seconds
const idx = {},
  parts = [];
let n = 0;
for (const j of jobs) {
  const b = fs.readFileSync(path.join(TMP, j.key + '.raw'));
  idx[j.key] = [+(n / 48000).toFixed(3), +(b.length / 48000).toFixed(3)];
  const gap = Buffer.alloc(4800);
  parts.push(b, gap);
  n += b.length + gap.length;
}
fs.writeFileSync(path.join(TMP, 'all.raw'), Buffer.concat(parts));
execFileSync('ffmpeg', [
  '-y',
  '-v',
  'error',
  '-f',
  's16le',
  '-ar',
  '24000',
  '-ac',
  '1',
  '-i',
  path.join(TMP, 'all.raw'),
  '-c:a',
  'libmp3lame',
  '-b:a',
  '48k',
  path.join(TMP, 'all.mp3'),
]);
const mp3 = fs.readFileSync(path.join(TMP, 'all.mp3'));
fs.writeFileSync(path.join(OUT, 'voices.txt'), mp3.toString('base64'));
fs.writeFileSync(path.join(OUT, 'voices.json'), JSON.stringify(idx));
console.log(jobs.length, 'lines', (n / 48000).toFixed(0), 's', (mp3.length / 1e6).toFixed(2), 'MB');
