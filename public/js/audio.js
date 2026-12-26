// Everything you hear is synthesised: leaf crunch from random grains, wind, breath, cloth against the chest mic.
import { rngFrom, clamp } from './math.js';
export class Sound {
  constructor() {
    const C = (this.c = new (window.AudioContext || window.webkitAudioContext)()),
      r = (this.r = rngFrom(Date.now() & 0xffff));
    this.out = C.createGain();
    this.out.gain.value = 0.9;
    const comp = C.createDynamicsCompressor();
    comp.threshold.value = -20;
    const lp = C.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 9500;
    this.out.connect(lp).connect(comp).connect(C.destination);
    const buf = (s, f) => {
      const b = C.createBuffer(1, (s * C.sampleRate) | 0, C.sampleRate),
        d = b.getChannelData(0);
      f(d, C.sampleRate);
      return b;
    };
    const noise = buf(6, (d) => {
      let b = 0;
      for (let i = 0; i < d.length; i++) {
        b = b * 0.985 + (r() * 2 - 1) * 0.12;
        d[i] = b;
      }
      for (let i = 0; i < 4000; i++) {
        const t = i / 4000;
        d[i] = d[i] * t + d[d.length - 4000 + i] * (1 - t);
      }
    });
    this.leaf = Array.from({ length: 9 }, () =>
      buf(0.42, (d, sr) => {
        const g = 90 + r() * 90;
        for (let k = 0; k < g; k++) {
          const t0 = (r() ** 1.7 * 0.3 * sr) | 0,
            n = (20 + r() * 150) | 0,
            a = r() ** 3 * Math.exp((-t0 / sr) * 6),
            w = 0.25 + r() * 0.7;
          let y = 0;
          for (let i = 0; i < n && t0 + i < d.length; i++) {
            y += (r() * 2 - 1 - y) * w;
            d[t0 + i] += y * a * Math.exp((-i / n) * 4);
          }
        }
        let lo = 0;
        for (let i = 0; i < d.length; i++) {
          const t = i / sr;
          lo += (r() * 2 - 1 - lo) * 0.02;
          d[i] = d[i] * 0.8 + lo * 1.6 * Math.exp(-t * 26);
        }
      }),
    );
    this.snap = buf(0.2, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        d[i] = (r() * 2 - 1) * (Math.exp(-t * 180) + 0.35 * Math.exp(-Math.abs(t - 0.035) * 260)) * 0.7;
      }
    });
    const loop = (type, f, q, g) => {
      const s = C.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      s.loopStart = r();
      const b = C.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      const v = C.createGain();
      v.gain.value = g;
      s.connect(b).connect(v).connect(this.out);
      s.start(0, r() * 5);
      return { b, v };
    };
    this.wind = loop('bandpass', 260, 0.5, 0.16);
    this.air = loop('highpass', 1800, 0.3, 0.05);
    this.breath = loop('bandpass', 900, 1.1, 0);
    this.rub = loop('bandpass', 420, 0.8, 0);
    this.t = 0;
    this.eff = 0;
    this.next = 7;
  }
  step(rel, vol) {
    const C = this.c,
      s = C.createBufferSource();
    s.buffer = this.leaf[(this.r() * 9) | 0];
    s.playbackRate.value = 0.8 + this.r() * 0.45;
    const g = C.createGain(),
      d = Math.hypot(rel[0], rel[1]);
    g.gain.value = vol / (1 + d * d * 0.1);
    const p = C.createStereoPanner();
    p.pan.value = clamp(rel[0] / (d + 1.2), -0.9, 0.9);
    const f = C.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 9000 / (1 + d * 0.22);
    s.connect(f).connect(g).connect(p).connect(this.out);
    s.start();
    if (this.r() < 0.06) this.crack(rel, vol * 0.5);
  }
  crack(rel, vol) {
    const C = this.c,
      s = C.createBufferSource();
    s.buffer = this.snap;
    s.playbackRate.value = 0.5 + this.r() * 0.8;
    const g = C.createGain(),
      d = Math.hypot(rel[0], rel[1]);
    g.gain.value = vol / (1 + d * 0.3);
    const p = C.createStereoPanner();
    p.pan.value = clamp(rel[0] / (d + 1), -1, 1);
    s.connect(g).connect(p).connect(this.out);
    s.start();
  }
  update(dt, v) {
    this.t += dt;
    this.eff += ((v > 1.6 ? 1 : v > 0.2 ? 0.35 : 0.12) - this.eff) * dt * 0.25;
    const T = this.c.currentTime,
      set = (p, x) => p.setTargetAtTime(x, T, 0.08),
      rate = 1.5 + this.eff * 2.6;
    this.bp = (this.bp || 0) + dt * rate;
    const b = Math.sin(this.bp),
      ex = b > 0;
    set(this.breath.v.gain, Math.max(0, Math.abs(b) ** 1.5 * (0.05 + this.eff * 0.22) * (ex ? 1 : 0.6)));
    set(this.breath.b.frequency, ex ? 720 : 1350);
    set(this.wind.v.gain, 0.13 + 0.07 * Math.sin(this.t * 0.31) + 0.05 * Math.sin(this.t * 0.83 + 1));
    set(this.wind.b.frequency, 240 + 90 * Math.sin(this.t * 0.23));
    set(this.rub.v.gain, clamp(v, 0, 2) * 0.1 * (1 + 0.6 * Math.sin(this.t * 9)));
    if ((this.next -= dt) < 0) {
      this.next = 9 + this.r() * 22;
      this.crack([(this.r() - 0.5) * 24, 6 + this.r() * 9], 0.5);
    }
  }
}
