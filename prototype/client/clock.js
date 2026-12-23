// Часы кадра: сколько прошло времени и сколько шагов ввода сделать. Шагов всегда 30 в секунду, на любом мониторе.
export class Clock {
  constructor(now, step, maxSteps = 5) { this.last = now; this.step = step; this.max = maxSteps; this.acc = 0; }
  /** Секунды с прошлого кадра. Первый кадр бывает «раньше» загрузки страницы, поэтому не меньше нуля. */
  frame(now) {
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    return dt;
  }
  steps(dt) {
    this.acc += dt;
    const n = Math.min(this.max, Math.floor(this.acc / this.step + 1e-9));
    this.acc = Math.max(0, this.acc - n * this.step);
    if (this.acc >= this.step) this.acc = 0; // долго стояли: не догоняем рывком
    return n;
  }
  get part() { return Math.min(1, this.acc / this.step); }
}
