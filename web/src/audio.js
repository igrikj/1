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
  bonk() { this.tone(330, 70, 0.28, 0.5, 'square'); this.noise(900, 0.14, 0.4, 0.8, 200); },
  splat() { this.noise(700, 0.22, 0.6, 0.9, 120); this.tone(120, 45, 0.25, 0.5); },
  squeak() { this.tone(900, 420, 0.9, 0.05, 'sine'); },
  fall() { this.tone(980, 130, 1.1, 0.16, 'triangle'); },
  record() { [0, 4, 7, 12].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 523 * 2 ** (n / 12), 0.26, 0.16, 'triangle', i * 0.1)); },
};
