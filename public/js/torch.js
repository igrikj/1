// A cheap torch: the charge runs out in about seven minutes, the light yellows and sinks, and now and then a contact goes bad.
import { clamp, lerp, smooth } from './math.js';
export class Torch {
  constructor(rnd, ch = 1) {
    this.r = rnd;
    this.ch = ch; // 0..1
    this.on = true;
    this.next = 45 + rnd() * 70; // seconds to the next failure
    this.bad = 0; // how long the present one still lasts
    this.dead = false; // went out and waits for a slap
    this.out = 0; // forced darkness, everybody at once
    this.level = 1; // what the lamp gives right now
    this.tick = 0;
    this.val = 1;
    this.sounds = []; // 'buzz' | 'pop' | 'back'
    this.steady = false; // the one who is not a person: never fails, never runs down
  }
  // drain: 1 is normal, more when something stands near; fear: how likely the contact is to fail
  update(dt, drain = 1, fear = 1) {
    if (this.steady) {
      this.level = this.on && this.out <= 0 ? 1 : 0;
      this.out -= dt;
      return;
    }
    if (this.on) this.ch = Math.max(0, this.ch - (dt / 430) * drain);
    const low = smooth(0.28, 0, this.ch);
    let v = this.ch > 0 ? lerp(1, 0.16, low) : 0;
    if (this.on && this.ch > 0) {
      this.next -= dt * fear * (1 + 2.2 * low);
      if (this.next < 0 && !this.bad) {
        this.bad = 0.7 + this.r() ** 2 * 3.2 + low * 2;
        this.tick = 0;
        this.dead = false;
        this.sounds.push('buzz');
      }
      if (this.bad > 0) {
        if ((this.tick -= dt) < 0) {
          this.tick = this.r() < 0.3 ? 0.12 + this.r() * 0.3 : 0.025 + this.r() * 0.07;
          const q = this.r();
          this.val = q < 0.38 ? 0.015 : q < 0.62 ? 0.25 + this.r() * 0.3 : 0.75 + this.r() * 0.4;
        }
        if (!this.dead) this.bad -= dt;
        if (this.dead) this.val = this.r() < 0.02 ? 0.12 : 0.004;
        if (this.bad <= 0) {
          this.bad = 0;
          this.next = (50 + this.r() * 100) * lerp(1, 0.35, low);
          // one time in three it does not come back by itself
          if (!this.dead && this.r() < 0.33) {
            this.dead = true;
            this.bad = 1;
            this.sounds.push('pop');
          } else this.sounds.push('back');
        }
        v *= this.val;
      }
    }
    if (this.out > 0) {
      this.out -= dt;
      v = 0;
      if (this.out <= 0) this.sounds.push('back');
    }
    this.level = this.on ? v : 0;
  }
  // slap it: usually helps, sometimes needs a second one
  slap() {
    if (this.ch <= 0) return false;
    if (this.bad > 0 && (this.r() < 0.65 || (this.tries = (this.tries || 0) + 1) > 2)) {
      this.bad = 0;
      this.dead = false;
      this.tries = 0;
      this.next = 45 + this.r() * 90;
      this.sounds.push('back');
      return true;
    }
    return false;
  }
  fill(ch = 1) {
    this.ch = Math.max(this.ch, ch);
    this.bad = 0;
    this.dead = false;
    this.next = 50 + this.r() * 80;
  }
  get faulty() {
    return this.bad > 0;
  }
  // colour shift of a tired battery
  tint(c) {
    const k = this.steady ? 0 : smooth(0.35, 0.02, this.ch) * 0.75;
    return [c[0], c[1] * lerp(1, 0.68, k), c[2] * lerp(1, 0.32, k)].map((x) => clamp(x, 0, 2));
  }
}
