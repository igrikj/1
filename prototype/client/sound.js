// Все звуки и музыка собираются на лету: никаких файлов и чужих мелодий.
let ac, out, music, muted = false, me = { x: 0, z: 0, yaw: 0 };
const now = () => ac.currentTime;

export function initSound() {
  if (ac) { ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
  out = ac.createGain(); out.gain.value = 0.55; out.connect(comp);
  music = ac.createGain(); music.gain.value = 0.16; music.connect(out);
  loop();
}
export const audio = () => ac;
export function toggleMute() { muted = !muted; if (out) out.gain.setTargetAtTime(muted ? 0 : 0.55, now(), 0.05); return muted; }
export function listener(x, z, yaw) { me = { x, z, yaw }; }

function place(x, z, r = 14) {
  const g = ac.createGain(), p = ac.createStereoPanner(); g.connect(p); p.connect(out);
  if (x !== undefined) {
    const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz);
    g.gain.value = Math.max(0.03, 1 / (1 + (d / (r * 0.3)) ** 2));
    const side = (dx * Math.cos(me.yaw) - dz * Math.sin(me.yaw)) / Math.max(1.5, d);
    p.pan.value = Math.max(-0.85, Math.min(0.85, side));
  }
  return g;
}
function tone(d, f0, f1, t, dur, v = 0.3, type = 'sine') {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(d); o.start(t); o.stop(t + dur + 0.03);
}
let nb;
function noise(d, t, dur, v, freq = 1000, q = 0.8, type = 'bandpass', f1) {
  if (!nb) { nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const a = nb.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  f.type = type; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(d); s.start(t, Math.random()); s.stop(t + dur + 0.03);
}
/** Голос толпы: пила через две форманты. */
function vowel(d, t, dur, f, F1, F2, v, slide = 1) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.06); g.gain.setValueAtTime(v, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  for (const [F, k] of [[F1, 1], [F2, 0.5]]) { const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = F; b.Q.value = 6; const k1 = ac.createGain(); k1.gain.value = k * 2; o.connect(b); b.connect(k1); k1.connect(g); }
  g.connect(d); o.start(t); o.stop(t + dur + 0.05);
}
const crowd = (d, t, dur, F1, F2, v, n = 7, slide = 1) => { for (let i = 0; i < n; i++) vowel(d, t + Math.random() * 0.07, dur * (0.9 + Math.random() * 0.2), (i % 2 ? 115 : 205) * (0.88 + Math.random() * 0.3), F1, F2, v / Math.sqrt(n), slide); };
const claps = (d, t, dur, n, v) => { for (let i = 0; i < n; i++) noise(d, t + Math.random() * dur, 0.05, v * (0.4 + Math.random() * 0.6), 1100 + Math.random() * 1400, 1.4); };

const S = {
  clang: (d, t) => { for (const [f, v] of [[830, 0.32], [1270, 0.24], [2140, 0.18], [3390, 0.1]]) tone(d, f, f * 0.985, t, 0.85, v, 'triangle'); noise(d, t, 0.06, 0.5, 3000, 0.6); },
  bonk: (d, t) => { tone(d, 330, 95, t, 0.16, 0.6, 'triangle'); noise(d, t, 0.05, 0.3, 700, 1); },
  fall: (d, t) => { tone(d, 110, 45, t, 0.22, 0.75); noise(d, t, 0.13, 0.35, 260, 0.7, 'lowpass'); },
  grab: (d, t) => noise(d, t, 0.13, 0.3, 900, 0.8, 'bandpass', 450),
  pick: (d, t) => tone(d, 520, 780, t, 0.08, 0.22, 'triangle'),
  swing: (d, t) => noise(d, t, 0.2, 0.42, 500, 1.6, 'bandpass', 2300),
  splat: (d, t) => { noise(d, t, 0.2, 0.75, 850, 0.9, 'lowpass', 180); tone(d, 230, 65, t, 0.13, 0.4); for (let i = 1; i < 4; i++) tone(d, 480 + Math.random() * 300, 180, t + 0.06 * i, 0.05, 0.12); },
  snore: (d, t) => { noise(d, t, 0.75, 0.4, 170, 3.5, 'bandpass', 270); tone(d, 72, 92, t, 0.7, 0.24, 'sawtooth'); noise(d, t + 1.0, 0.6, 0.14, 1900, 1.4, 'bandpass', 700); },
  bark: (d, t) => { for (const k of [0, 0.23]) { vowel(d, t + k, 0.13, 430, 850, 1500, 0.7, 0.55); noise(d, t + k, 0.09, 0.25, 1300, 1); } },
  gasp: (d, t) => { noise(d, t, 0.45, 0.4, 700, 1, 'bandpass', 2500); crowd(d, t + 0.12, 0.5, 750, 1200, 0.45, 5, 1.25); },
  ask: (d, t) => { tone(d, 420, 420, t, 0.12, 0.25, 'square'); tone(d, 560, 640, t + 0.14, 0.2, 0.25, 'square'); },
  gorko: (d, t) => { for (let k = 0; k < 3; k++) { crowd(d, t + k * 0.95, 0.4, 560, 900, 0.95, 9, 1.05); crowd(d, t + k * 0.95 + 0.42, 0.34, 520, 850, 0.85, 9, 0.92); } claps(d, t, 2.9, 30, 0.35); },
  cheer: (d, t) => { crowd(d, t, 1.4, 760, 1200, 0.95, 10, 1.15); claps(d, t + 0.15, 2.6, 90, 0.42); },
  fail: (d, t) => { [311, 294, 277, 220].forEach((f, i) => tone(d, f, i === 3 ? f * 0.88 : f, t + i * 0.26, i === 3 ? 0.8 : 0.24, 0.3, 'sawtooth')); },
  ding: (d, t) => { tone(d, 1320, 1320, t, 0.5, 0.25); tone(d, 1980, 1980, t + 0.09, 0.6, 0.18); },
  coin: (d, t) => { tone(d, 988, 988, t, 0.08, 0.22, 'square'); tone(d, 1319, 1319, t + 0.08, 0.3, 0.2, 'square'); },
  bad: (d, t) => { tone(d, 210, 150, t, 0.25, 0.25, 'square'); },
  gulp: (d, t) => { for (let i = 0; i < 3; i++) tone(d, 170 + i * 20, 330, t + i * 0.17, 0.1, 0.4); },
  drip: (d, t) => { for (let i = 0; i < 3; i++) tone(d, 900, 1700, t + i * 0.12, 0.05, 0.22); },
  sit: (d, t) => { noise(d, t, 0.16, 0.35, 340, 1, 'lowpass'); tone(d, 170, 120, t, 0.12, 0.3); },
  car: (d, t) => { tone(d, 440, 440, t, 0.16, 0.25, 'square'); tone(d, 440, 440, t + 0.24, 0.3, 0.25, 'square'); tone(d, 60, 170, t + 0.6, 1.8, 0.4, 'sawtooth'); noise(d, t + 0.6, 1.8, 0.2, 260, 0.8, 'lowpass', 800); },
  shutter: (d, t) => { noise(d, t, 0.03, 0.5, 3500, 1); noise(d, t + 0.07, 0.04, 0.4, 2600, 1); },
  drum: (d, t) => { for (let i = 0; i < 46; i++) noise(d, t + i * 0.06, 0.055, 0.12 + (i / 46) * 0.35, 240, 0.8, 'lowpass'); },
  tada: (d, t) => { for (const [f, k, l] of [[392, 0, 0.14], [523, 0.16, 0.9], [659, 0.16, 0.9], [784, 0.16, 0.9]]) tone(d, f, f, t + k, l, 0.2, 'sawtooth'); claps(d, t + 0.2, 1.5, 40, 0.3); },
  music: (d, t) => { tone(d, 110, 440, t, 0.3, 0.3, 'sawtooth'); }, waltz: () => {},
};
export function play(n, x, z) { if (ac && S[n] && !muted) S[n](place(x, z, n === 'gorko' || n === 'cheer' ? 60 : 14), now() + 0.005); }

// ---------- музыка ----------
let mode = 'lounge', step = 0, nextT = 0;
export const setMusic = (m) => { if (m !== mode) { mode = m; step = 0; } };
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const note = (n, t, l, v, type = 'triangle') => tone(music, hz(n), hz(n), t, l, v, type);
const kick = (t, v = 0.9) => tone(music, 140, 42, t, 0.16, v), hat = (t, v = 0.2) => noise(music, t, 0.035, v, 7500, 0.8, 'highpass'), snare = (t, v = 0.4) => noise(music, t, 0.12, v, 1700, 0.7);
const T = {
  // мягкий фон банкета
  lounge: { bpm: 104, vol: 0.13, f(s, t, q) { const C = [[60, 64, 67, 71], [57, 60, 64, 67], [62, 65, 69, 72], [55, 59, 62, 65]][Math.floor(s / 16) % 4], k = s % 16; if (k === 0 || k === 7 || k === 10) C.slice(1).forEach((n) => note(n, t, 0.35, 0.16)); if (k % 8 === 0) note(C[0] - 24, t, 0.5, 0.42); if (k % 8 === 6) note(C[2] - 24, t, 0.25, 0.3); if (k % 4 === 2) hat(t, 0.1); if (k % 8 === 4) noise(music, t, 0.09, 0.09, 3000, 0.6); const M = [76, 0, 74, 0, 72, 0, 0, 71, 72, 0, 67, 0, 0, 0, 0, 0, 72, 0, 71, 0, 69, 0, 0, 64, 67, 0, 69, 0, 0, 0, 0, 0]; const m = M[s % 32]; if (m && Math.floor(s / 32) % 2) note(m, t, q * 2.2, 0.2, 'sine'); } },
  // «музыка на полную»
  disco: { bpm: 128, vol: 0.4, f(s, t) { const r = [45, 45, 41, 43][Math.floor(s / 16) % 4], k = s % 16; if (k % 4 === 0) kick(t); if (k % 8 === 4) snare(t, 0.55); if (k % 4 === 2) hat(t, 0.35); note(r + (k % 4 === 2 ? 12 : 0), t, 0.11, k % 2 ? 0.12 : 0.4, 'sawtooth'); const M = [69, 0, 72, 69, 0, 76, 0, 74, 72, 0, 69, 0, 67, 69, 0, 0]; if (M[k]) note(M[k], t, 0.13, 0.2, 'square'); if (k % 4 === 2) [0, 3, 7].forEach((i) => note(r + 24 + i, t, 0.09, 0.12, 'sawtooth')); } },
  // первый танец
  waltz: { bpm: 160, vol: 0.34, f(s, t) { if (s % 2) return; const b = Math.floor(s / 2), k = b % 3, bar = Math.floor(b / 3) % 16, C = [[48, 64, 67], [48, 64, 67], [53, 65, 69], [53, 65, 69], [55, 62, 65], [55, 62, 65], [48, 64, 67], [48, 60, 64]][bar % 8]; if (k === 0) note(C[0] - 12, t, 0.45, 0.6); else { note(C[1], t, 0.2, 0.2); note(C[2], t, 0.2, 0.2); } const M = [79, 0, 76, 72, 0, 74, 77, 0, 81, 79, 0, 77, 74, 0, 71, 67, 0, 71, 76, 74, 72, 72, 0, 0]; const m = M[b % 24]; if (m) { note(m, t, 0.5, 0.26, 'sine'); note(m + 12, t, 0.4, 0.07); } } },
  off: { bpm: 100, vol: 0, f() {} },
};
function loop() {
  if (ac.state === 'running') {
    const c = T[mode], q = 60 / c.bpm / 4;
    if (nextT < now()) nextT = now() + 0.05;
    music.gain.setTargetAtTime(c.vol, now(), 0.15);
    while (nextT < now() + 0.2) { c.f(step++, nextT, q); nextT += q; }
  }
  setTimeout(loop, 70);
}
