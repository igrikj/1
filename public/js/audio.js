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
    this.loop = loop;
    this.noise = noise;
    // snow squeaks and packs instead of rustling
    this.snowy = Array.from({ length: 5 }, () =>
      buf(0.34, (d, sr) => {
        let y = 0,
          z = 0;
        for (let i = 0; i < d.length; i++) {
          const t = i / sr,
            e = Math.min(1, t * 60) * Math.exp(-t * 13) + 0.5 * Math.exp(-((t - 0.13) ** 2) * 900);
          if (i % (3 + ((r() * 7) | 0)) === 0) z = r() * 2 - 1;
          y += (z - y) * 0.42;
          d[i] = y * e * 0.8;
        }
      }),
    );
    // forest echo for shouts from afar
    const ir = C.createBuffer(2, C.sampleRate * 1.6, C.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < d.length; i++) {
        const t = i / C.sampleRate;
        d[i] = (r() * 2 - 1) * Math.exp(-t * 4.2) * (t < 0.03 ? 0 : 1) * (0.4 + 0.6 * r() ** 6);
      }
    }
    this.echo = C.createConvolver();
    this.echo.buffer = ir;
    const wet = C.createGain();
    wet.gain.value = 0.55;
    this.echo.connect(wet).connect(this.out);
    this.fireS = loop('bandpass', 700, 0.4, 0);
    this.fireP = C.createStereoPanner();
    this.radioS = loop('bandpass', 1500, 1.6, 0);
    this.crankS = loop('bandpass', 320, 3, 0);
    this.hum = C.createOscillator();
    this.humG = C.createGain();
    this.humG.gain.value = 0;
    this.hum.type = 'sawtooth';
    this.hum.frequency.value = 41;
    const hl = C.createBiquadFilter();
    hl.type = 'lowpass';
    hl.frequency.value = 120;
    this.hum.connect(hl).connect(this.humG).connect(this.out);
    this.hum.start();
    this.snowK = 0;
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
    const snow = this.r() < this.snowK;
    s.buffer = snow ? this.snowy[(this.r() * 5) | 0] : this.leaf[(this.r() * 9) | 0];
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
  // --- voices: one long clip with an index, see tools/make_voices.mjs
  async voices(b64, idx) {
    const s = atob(b64),
      b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    this.idx = idx;
    this.vb = await this.c.decodeAudioData(b.buffer);
  }
  // rel = [right, forward] in metres; o.own: the wearer of the camera speaks, o.odd: he repeats after somebody
  talk(key, rel, o = {}) {
    const q = this.idx?.[key];
    if (!q || !this.vb) return;
    const C = this.c,
      s = C.createBufferSource(),
      d = Math.hypot(rel[0], rel[1]);
    s.buffer = this.vb;
    s.playbackRate.value = o.odd ? 0.93 : 1;
    const f = C.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.own ? 3200 : 9500 / (1 + d * 0.13);
    const g = C.createGain();
    g.gain.value = (o.own ? 0.75 : (o.loud ? 2.1 : 1.35) / (1 + (d / (o.loud ? 7 : 3.4)) ** 1.35)) * (o.odd ? 0.8 : 1);
    const p = C.createStereoPanner();
    p.pan.value = o.own ? 0 : clamp(rel[0] / (d + 0.9), -0.95, 0.95);
    s.connect(f).connect(g).connect(p).connect(this.out);
    if (!o.own && (d > 6 || o.odd)) {
      const w = C.createGain();
      w.gain.value = o.odd ? 0.5 : clamp((d - 5) / 18, 0, 0.8);
      g.connect(w).connect(this.echo);
    }
    s.start(C.currentTime + 0.02, q[0], q[1] + 0.04);
  }
  // short noises: burst of filtered noise with an envelope
  hiss(rel, vol, { f = 1200, q = 0.8, a = 0.005, t = 0.15, type = 'bandpass', to = f, wet = 0, at = 0 } = {}) {
    const C = this.c,
      T = C.currentTime + at,
      d = Math.hypot(rel[0], rel[1]),
      s = C.createBufferSource(),
      b = C.createBiquadFilter(),
      g = C.createGain(),
      p = C.createStereoPanner();
    s.buffer = this.noise;
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, T);
    b.frequency.exponentialRampToValueAtTime(to, T + a + t);
    g.gain.setValueAtTime(0, T);
    g.gain.linearRampToValueAtTime((vol * 4) / (1 + d * 0.3), T + a);
    g.gain.exponentialRampToValueAtTime(1e-4, T + a + t);
    p.pan.value = clamp(rel[0] / (d + 1), -0.95, 0.95);
    s.connect(b).connect(g).connect(p).connect(this.out);
    if (wet) p.connect(this.echo);
    s.start(T, this.r() * 5);
    s.stop(T + a + t + 0.05);
  }
  tone(rel, vol, f, t, { to = f, type = 'sine', a = 0.01, wet = 0, at = 0 } = {}) {
    const C = this.c,
      T = C.currentTime + at,
      d = Math.hypot(rel[0], rel[1]),
      o = C.createOscillator(),
      g = C.createGain(),
      p = C.createStereoPanner();
    o.type = type;
    o.frequency.setValueAtTime(f, T);
    o.frequency.exponentialRampToValueAtTime(to, T + t);
    g.gain.setValueAtTime(0, T);
    g.gain.linearRampToValueAtTime(vol / (1 + d * 0.15), T + a);
    g.gain.exponentialRampToValueAtTime(1e-4, T + t);
    p.pan.value = clamp(rel[0] / (d + 1), -0.95, 0.95);
    o.connect(g).connect(p).connect(this.out);
    if (wet) p.connect(this.echo);
    o.start(T);
    o.stop(T + t + 0.05);
  }
  sfx(n, rel, v = 1) {
    const r = this.r,
      H = (o, k = 1) => this.hiss(rel, v * k, o),
      T = (f, t, o, k = 1) => this.tone(rel, v * k, f, t, o);
    if (n === 't_buzz')
      for (let i = 0; i < 9; i++) this.tone(rel, v * 0.05, 90 + r() * 60, 0.03 + r() * 0.05, { type: 'square', at: r() * 0.9 });
    else if (n === 't_pop') H({ f: 2400, t: 0.05 }, 0.7);
    else if (n === 't_back' || n === 'click') {
      H({ f: 3200, t: 0.018, q: 2 }, 0.8);
      H({ f: 1700, t: 0.03, q: 2, at: 0.05 }, 0.5);
    } else if (n === 'slap') for (const at of [0, 0.17, 0.33]) H({ f: 700, to: 260, t: 0.07, at }, 1.3);
    else if (n === 'whoosh') H({ f: 500, to: 1500, a: 0.08, t: 0.16, q: 1.4 }, 0.4);
    else if (n === 'thud') {
      H({ f: 420, to: 140, t: 0.1 }, 1.6);
      T(130, 0.1, { to: 60 }, 0.4);
    } else if (n === 'splat') H({ f: 1500, to: 380, t: 0.13, q: 0.5 }, 1.2);
    else if (n === 'leaf') this.step(rel, 0.6 * v);
    else if (n === 'take') for (const at of [0, 0.07]) this.tone(rel, v * 0.1, 1900, 0.06, { type: 'triangle', at });
    else if (n === 'cloth') for (let i = 0; i < 5; i++) H({ f: 900 + r() * 900, a: 0.05, t: 0.14, at: i * 0.19 + r() * 0.05, q: 0.5 }, 0.5);
    else if (n === 'tape' || n === 'stop') {
      H({ f: 1400, t: 0.05, q: 1.5 }, 1.8);
      if (n === 'tape') T(180, 0.9, { to: 420, type: 'sawtooth', a: 0.2 }, 0.05);
    } else if (n === 'low') {
      T(46, 3.4, { to: 33, a: 0.5 }, 0.9);
      T(69, 2.8, { to: 48, a: 0.7 }, 0.35);
    } else if (n === 'reveal') {
      H({ f: 300, to: 2600, a: 1.1, t: 0.25, q: 2.5, wet: 1 }, 0.8);
      for (const f of [221, 233, 311]) T(f, 2.4, { to: f * 0.93, a: 0.7, type: 'triangle', wet: 1 }, 0.09);
      T(52, 3, { to: 38, a: 0.4 }, 0.8);
    } else if (n === 'ignite') H({ f: 260, to: 900, a: 0.5, t: 1.6, q: 0.4, wet: 1 }, 1.4);
    else if (n === 'pour')
      for (let i = 0; i < 22; i++) this.tone(rel, v * 0.06, 420 + i * 16 + r() * 160, 0.09, { to: 640 + i * 18, at: i * 0.08 });
    else if (n === 'behind') for (let i = 0; i < 4; i++) setTimeout(() => this.step(rel, 0.8 * v), i * 520);
    else if (n === 'crack') this.crack(rel, 0.8 * v);
    else if (n === 'owl')
      for (const [at, t] of [
        [0, 0.35],
        [0.55, 0.16],
        [0.78, 0.6],
      ])
        this.tone([rel[0] * 3, rel[1] * 3], v * 0.16, 392, t, { to: 350, a: 0.07, wet: 1, at });
    else if (n === 'radio')
      for (let i = 0; i < 12; i++) H({ f: 900 + r() * 1800, t: 0.02 + r() * 0.12, q: 3, at: r() * 1.3, wet: 1 }, 0.5 * r());
    else if (n === 'horn') T(640 + r() * 120, 0.5, { to: 560, type: 'sawtooth', wet: 1, a: 0.05 }, 0.03);
  }
  // steady sources: [distance, strength 0..1]
  near(fire, radio, crank, dread) {
    const T = this.c.currentTime,
      set = (p, x) => p.setTargetAtTime(x, T, 0.12);
    set(this.fireS.v.gain, (fire[1] * (0.5 + 0.5 * this.r() ** 3)) / (1 + fire[0] * 0.35));
    set(this.fireS.b.frequency, 400 + this.r() * 900);
    set(this.radioS.v.gain, (radio[1] * (0.25 + 0.3 * this.r())) / (1 + radio[0] * 0.8));
    set(this.crankS.v.gain, crank * (0.5 + 0.5 * Math.sin(this.t * 24)));
    set(this.humG.gain, dread * 0.16);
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
