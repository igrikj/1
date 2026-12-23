// Звуки игры поверх синтезатора из «Таракана на мяче».
import { audio } from './audio.js';
export { audio };
export const sfx = {
  boom(v) { if (v < 0.03) return; audio.noise(700, 0.7, 0.9 * v, 0.5, 60); audio.tone(150, 32, 0.6, 0.9 * v); audio.noise(3000, 0.12, 0.4 * v, 0.6, 500); },
  crash(v) { audio.noise(420, 0.16, 0.5 * v, 0.7, 120); audio.tone(120, 48, 0.18, 0.5 * v); audio.noise(900, 0.12, 0.3 * v, 0.8, 240, 0.16); audio.tone(90, 45, 0.14, 0.3 * v, 'sine', 0.2); },
  meow(v) { audio.tone(330, 640, 0.28, 0.3 * v, 'sawtooth'); audio.tone(640, 300, 0.6, 0.3 * v, 'sawtooth', 0.26); audio.noise(1500, 0.8, 0.12 * v, 4, 800); }, hiss(v) { audio.noise(4200, 0.5, 0.6 * v, 0.7, 2500); audio.tone(240, 90, 0.4, 0.3 * v, 'sawtooth'); },
  thud(v) { audio.tone(82, 26, 0.5, 1 * v); audio.noise(260, 0.3, 0.7 * v, 0.6, 60); }, flick() { audio.tone(1500, 900, 0.03, 0.3, 'square'); audio.noise(2600, 0.05, 0.3, 1, 900, 0.03); }, lamp() { audio.tone(1900, 1300, 0.03, 0.5, 'square'); audio.tone(120, 120, 0.5, 0.15, 'sawtooth', 0.03); }, warn() { [523, 494, 466].forEach((f, i) => audio.tone(f, f, 0.12, 0.2, 'triangle', i * 0.16)); },
  growl(v) { audio.tone(95, 62, 0.5, 0.5 * v, 'sawtooth'); audio.noise(190, 0.6, 0.6 * v, 3, 90); audio.tone(70, 110, 0.35, 0.35 * v, 'sawtooth', 0.45); },
  trace() { audio.tone(660, 990, 0.16, 0.3, 'triangle'); audio.tone(990, 1320, 0.22, 0.25, 'triangle', 0.15); }, sniff() { for (const a of [0, 0.16, 0.32]) audio.noise(2300, 0.09, 0.25, 1.4, 3600, a); }, mark(on) { audio.tone(on ? 520 : 390, on ? 700 : 300, 0.07, 0.2, 'triangle'); },
  tick(v, hot) { if (v > 0.03) audio.tone(hot ? 1700 : 1150, hot ? 1650 : 1100, 0.045, 0.22 * v, 'square'); },
  plant() { audio.tone(300, 150, 0.09, 0.25, 'square'); audio.noise(1800, 0.05, 0.2, 2, 700); },
  pass() { audio.tone(420, 980, 0.13, 0.25, 'triangle'); },
  no() { audio.tone(190, 150, 0.12, 0.12, 'square'); },
  ate(all) { audio.crumb(all ? 7 : 3); if (all) audio.life(); },
  munch() { audio.noise(1300, 0.06, 0.13, 1.5, 500); },
  onme() { [0, 0.13, 0.26].forEach((t) => audio.tone(880, 880, 0.08, 0.28, 'square', t)); },
  kill() { audio.life(); }, miss() { audio.sad(); }, dead() { audio.hurt(); }, start() { [392, 523, 659].forEach((f, i) => audio.tone(f, f, 0.14, 0.18, 'triangle', i * 0.12)); },
};
