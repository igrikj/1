// Все звуки синтезируются на лету — без файлов.
let c, out, wind, windG, buf;
export const audio = {
  on: true,
  init() {
    if (c) { c.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    c = new A(); out = c.createGain(); out.gain.value = this.on ? 0.7 : 0; const cp = c.createDynamicsCompressor(); out.connect(cp).connect(c.destination);
    buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = buf.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = l * 0.6 + w * 0.4; d[i] = l; }
    wind = c.createBufferSource(); wind.buffer = buf; wind.loop = true; const f = this.wf = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.7; windG = c.createGain(); windG.gain.value = 0; wind.connect(f).connect(windG).connect(out); wind.start();
  },
  mute(m) { this.on = !m; if (out) out.gain.setTargetAtTime(m ? 0 : 0.7, c.currentTime, 0.03); },
  wind(speed, gust) { if (!c) return; windG.gain.setTargetAtTime(Math.min(0.5, speed * 0.07 + gust * 0.25), c.currentTime, 0.15); this.wf.frequency.setTargetAtTime(350 + speed * 220 + gust * 500, c.currentTime, 0.15); },
  tone(f0, f1, t, v = 0.2, type = 'sine', at = 0) { if (!c) return; const o = c.createOscillator(), g = c.createGain(), T = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f0, T); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), T + t); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(v, T + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, T + t); o.connect(g).connect(out); o.start(T); o.stop(T + t + 0.02); },
  noise(f, t, v = 0.2, q = 1, f1 = f, at = 0) { if (!c) return; const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), T = c.currentTime + at; s.buffer = buf; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f, T); b.frequency.exponentialRampToValueAtTime(f1, T + t); g.gain.setValueAtTime(v, T); g.gain.exponentialRampToValueAtTime(0.0001, T + t); s.connect(b).connect(g).connect(out); s.start(T, Math.random()); s.stop(T + t + 0.02); },
  step(k) { this.noise(k ? 900 : 700, 0.05, 0.10, 1.4, 300); },
  jump() { this.tone(260, 620, 0.18, 0.16, 'triangle'); this.noise(700, 0.28, 0.12, 0.8, 2600); },
  buzz() { this.tone(170, 210, 0.5, 0.05, 'sawtooth'); },
  land() { this.tone(150, 60, 0.12, 0.25); this.noise(400, 0.09, 0.16, 1, 150); },
  duck() { this.noise(1800, 0.16, 0.12, 1.2, 500); },
  crumb(n) { const f = 660 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, n)] / 12); this.tone(f, f * 1.01, 0.13, 0.14, 'triangle'); this.tone(f * 2, f * 2, 0.09, 0.05, 'sine', 0.03); },
  gum() { this.tone(180, 90, 0.25, 0.2, 'sawtooth'); this.noise(500, 0.2, 0.12, 4, 200); },
  water() { this.noise(2400, 0.22, 0.2, 0.8, 700); this.tone(500, 1100, 0.12, 0.08); },
  warn() { this.noise(300, 0.9, 0.35, 1.1, 1700); },
  racket() { this.tone(190, 48, 0.4, 0.7); this.tone(720, 240, 0.16, 0.25, 'triangle'); this.noise(1500, 0.18, 0.55, 0.7, 260); },
  whoosh() { this.noise(260, 0.55, 0.4, 0.8, 1500); this.noise(1500, 0.5, 0.25, 0.8, 220, 0.3); },
  court() { this.tone(150, 52, 0.22, 0.65); this.tone(900, 300, 0.05, 0.2, 'triangle'); this.noise(420, 0.16, 0.5, 0.7, 120); },
  // --- миры
  beat(on) { this.bt = on && c ? { n: 0, at: c.currentTime + 0.05 } : null; },
  hum(on) { if (!c) return; if (on && !this.hm) { const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 58; o2.type = 'triangle'; o2.frequency.value = 87.5; f.type = 'lowpass'; f.frequency.value = 260; g.gain.value = 0; g.gain.setTargetAtTime(0.14, c.currentTime, 0.4); o.connect(f); o2.connect(f); f.connect(g).connect(out); o.start(); o2.start(); this.hm = { o, o2, g }; } else if (!on && this.hm) { const h = this.hm; h.g.gain.setTargetAtTime(0, c.currentTime, 0.15); setTimeout(() => { h.o.stop(); h.o2.stop(); }, 900); this.hm = null; } },
  space(on) { if (!c) return; if (on && !this.sp) { const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.09, c.currentTime, 0.8); g.connect(out); const os = [110, 164.8, 220.6, 329].map((f, i) => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.detune.value = i * 4; o.connect(g); o.start(); return o; }); this.sp = { g, os }; } else if (!on && this.sp) { const h = this.sp; h.g.gain.setTargetAtTime(0, c.currentTime, 0.3); setTimeout(() => h.os.forEach((o) => o.stop()), 1500); this.sp = null; } },
  tick() { const b = this.bt; if (!b || !c) return; while (b.at < c.currentTime + 0.12) { const t = b.at - c.currentTime, n = b.n++; if (t > -0.1) { const T = Math.max(0, t); if (n % 2 === 0) { this.tone(140, 42, 0.16, 0.5, 'sine', T); } else this.noise(7000, 0.05, 0.10, 1.2, 9000, T); if (n % 4 === 2) this.noise(1900, 0.10, 0.16, 0.8, 1200, T); const bs = [55, 55, 82.4, 55, 65.4, 65.4, 98, 73.4][n % 8]; this.tone(bs * 2, bs * 2, 0.14, 0.12, 'sawtooth', T); if (n % 8 === 0) [220, 261.6, 329.6].forEach((f) => this.tone(f, f, 0.2, 0.05, 'square', T)); } b.at += 0.25; } },
  bark() { for (const a of [0, 0.22]) { this.tone(330, 130, 0.13, 0.5, 'sawtooth', a); this.noise(800, 0.12, 0.45, 1.2, 300, a); } },
  growl() { for (let i = 0; i < 9; i++) this.tone(75 + i * 3, 62, 0.09, 0.22, 'sawtooth', i * 0.07); },
  chomp() { this.noise(1500, 0.06, 0.8, 0.8, 300); this.tone(210, 60, 0.12, 0.6, 'square'); },
  slurp() { this.noise(500, 0.35, 0.35, 3, 2200); },
  spit() { this.noise(900, 0.3, 0.6, 0.7, 180); this.tone(200, 520, 0.22, 0.2, 'triangle'); },
  crack() { for (let i = 0; i < 5; i++) this.noise(2600 + i * 500, 0.03, 0.3, 2, 900, i * 0.025); },
  chick() { this.tone(2300, 3100, 0.07, 0.14, 'triangle'); this.tone(3000, 2200, 0.09, 0.12, 'triangle', 0.08); },
  sad() { [392, 369.9, 349.2, 329.6].forEach((f, i) => this.tone(f, f * (i === 3 ? 0.94 : 1), i === 3 ? 0.9 : 0.34, 0.2, 'sawtooth', i * 0.36)); },
  spinUp() { this.tone(90, 620, 1.1, 0.16, 'sawtooth'); this.noise(300, 1.0, 0.3, 0.8, 2400); },
  pop() { this.tone(500, 1400, 0.07, 0.25); this.noise(3000, 0.05, 0.25, 1); },
  juice() { this.noise(900, 0.25, 0.4, 0.9, 2600); this.tone(240, 700, 0.2, 0.15); },
  zap() { for (let i = 0; i < 6; i++) this.tone(1800 - i * 180, 300, 0.04, 0.25, 'square', i * 0.03); },
  // --- телевизор и тапок
  click() { this.tone(1500, 900, 0.03, 0.3, 'square'); },
  static(t = 0.4) { this.noise(3500, t, 0.5, 0.3, 2500); },
  loop(kind) { this.lp = kind && c ? { k: kind, n: 0, at: c.currentTime + 0.05 } : null; },
  loopTick() { const b = this.lp; if (!b || !c) return; const S = { silent: 0.125, pixel: 0.115, cook: 0.2, boss: 0.17 }[b.k] || 0.2; while (b.at < c.currentTime + 0.12) { const T = Math.max(0, b.at - c.currentTime), n = b.n++; b.at += S; if (T === 0 && n % 8) continue;
    if (b.k === 'silent') { const R = [523, 659, 784, 1047, 880, 784, 659, 587, 523, 622, 784, 932, 880, 784, 698, 622]; if (n % 2 === 0) { this.tone(n % 4 ? 392 : 131, n % 4 ? 392 : 131, 0.10, 0.10, 'triangle', T); if (n % 4) this.tone(523, 523, 0.10, 0.06, 'triangle', T); } if ((n * 7) % 5) this.tone(R[(n + ((n / 16) | 0) * 3) % 16], R[(n + ((n / 16) | 0) * 3) % 16], 0.10, 0.12, 'triangle', T); }
    if (b.k === 'pixel') { const A = [262, 330, 392, 523, 392, 330, 294, 370, 440, 587, 440, 370][n % 12], B = [131, 131, 98, 98][(n >> 3) % 4]; this.tone(A * 2, A * 2, 0.07, 0.07, 'square', T); if (n % 4 === 0) this.tone(B, B, 0.18, 0.12, 'triangle', T); if (n % 4 === 2) this.noise(5000, 0.03, 0.08, 1, 5000, T); }
    if (b.k === 'cook') { const A = [392, 0, 494, 587, 0, 494, 440, 0, 392, 0, 330, 392, 0, 440, 494, 0][n % 16]; if (A) this.tone(A, A, 0.14, 0.09, 'sine', T); if (n % 4 === 0) this.tone(196, 196, 0.12, 0.10, 'triangle', T); }
    if (b.k === 'boss') { const B = [73, 73, 87, 73, 69, 69, 98, 92][n % 8]; this.tone(B, B, 0.15, 0.22, 'sawtooth', T); if (n % 2 === 0) this.tone(120, 45, 0.12, 0.35, 'sine', T); if (n % 4 === 2) this.noise(1600, 0.08, 0.16, 0.8, 900, T); if (n % 16 === 12) this.tone(294, 277, 0.3, 0.08, 'square', T); } } },
  chop() { this.tone(260, 90, 0.07, 0.5, 'square'); this.noise(2200, 0.05, 0.5, 1, 500); },
  slap() { this.noise(900, 0.10, 0.9, 0.6, 200); this.tone(150, 50, 0.20, 0.8); },
  roar() { this.tone(110, 55, 0.7, 0.35, 'sawtooth'); this.tone(116, 60, 0.7, 0.25, 'square'); this.noise(300, 0.6, 0.3, 1, 150); },
  ouch() { this.tone(520, 180, 0.30, 0.3, 'sawtooth'); this.tone(700, 240, 0.26, 0.2, 'square', 0.03); },
  thunder() { this.noise(2500, 0.08, 0.6, 0.6, 600); this.noise(200, 0.7, 0.55, 0.6, 60, 0.05); },
  life() { [659, 784, 988, 1319].forEach((f, i) => this.tone(f, f, 0.18, 0.16, 'triangle', i * 0.08)); },
  hurt() { this.tone(420, 110, 0.32, 0.4, 'sawtooth'); this.noise(700, 0.14, 0.35, 0.8, 200); },
  bonk() { this.tone(330, 70, 0.28, 0.5, 'square'); this.noise(900, 0.14, 0.4, 0.8, 200); },
  splat() { this.noise(700, 0.22, 0.6, 0.9, 120); this.tone(120, 45, 0.25, 0.5); },
  squeak() { this.tone(900, 420, 0.9, 0.05, 'sine'); },
  fall() { this.tone(980, 130, 1.1, 0.16, 'triangle'); },
  record() { [0, 4, 7, 12].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 523 * 2 ** (n / 12), 0.26, 0.16, 'triangle', i * 0.1)); },
};
