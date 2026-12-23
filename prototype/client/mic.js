// Микрофон: меряем только громкость. Звук никуда не отправляется и не записывается.
export class Mic {
  constructor() { this.on = false; this.level = 0; this.talking = false; this.loud = false; this.floor = 0.008; this.err = ''; this.hold = 0; }
  async start(ctx) {
    this.err = '';
    if (!navigator.mediaDevices?.getUserMedia) { this.err = 'Браузер даёт микрофон только на https или localhost.'; return false; }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
      this.an = ctx.createAnalyser(); this.an.fftSize = 1024; this.buf = new Float32Array(1024);
      ctx.createMediaStreamSource(this.stream).connect(this.an);
      this.on = true; this.floor = 0.02;
      return true;
    } catch (e) { this.err = e.name === 'NotAllowedError' ? 'Доступ к микрофону запрещён.' : 'Микрофон не найден.'; return false; }
  }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.on = false; this.talking = this.loud = false; this.level = 0; }
  update(dt) {
    if (!this.on) return;
    this.an.getFloatTimeDomainData(this.buf);
    let s = 0; for (const v of this.buf) s += v * v;
    const r = Math.sqrt(s / this.buf.length);
    // шум комнаты: быстро вниз, медленно вверх
    this.floor += (r - this.floor) * (r < this.floor ? Math.min(1, dt * 6) : dt * 0.06);
    this.floor = Math.min(Math.max(this.floor, 0.0015), 0.05);
    const th = this.floor * 2.6 + 0.007;
    if (r > th) this.hold = 0.22; else this.hold -= dt;
    this.talking = this.hold > 0;
    this.loud = r > Math.max(0.13, this.floor * 9);
    this.level += (Math.min(1, r / 0.22) - this.level) * Math.min(1, dt * 18);
  }
}
