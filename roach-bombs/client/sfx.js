// Звуки игры поверх синтезатора из «Таракана на мяче».
import { audio } from './audio.js';
export { audio };
export const sfx = {
  boom(v) { if (v < 0.03) return; audio.noise(700, 0.7, 0.9 * v, 0.5, 60); audio.tone(150, 32, 0.6, 0.9 * v); audio.noise(3000, 0.12, 0.4 * v, 0.6, 500); },
  crash(v) { audio.noise(420, 0.16, 0.5 * v, 0.7, 120); audio.tone(120, 48, 0.18, 0.5 * v); audio.noise(900, 0.12, 0.3 * v, 0.8, 240, 0.16); audio.tone(90, 45, 0.14, 0.3 * v, 'sine', 0.2); },
  tick(v, hot) { if (v > 0.03) audio.tone(hot ? 1700 : 1150, hot ? 1650 : 1100, 0.045, 0.22 * v, 'square'); },
  plant() { audio.tone(300, 150, 0.09, 0.25, 'square'); audio.noise(1800, 0.05, 0.2, 2, 700); },
  pass() { audio.tone(420, 980, 0.13, 0.25, 'triangle'); },
  no() { audio.tone(190, 150, 0.12, 0.12, 'square'); },
  ate(all) { audio.crumb(all ? 7 : 3); if (all) audio.life(); },
  munch() { audio.noise(1300, 0.06, 0.13, 1.5, 500); },
  onme() { [0, 0.13, 0.26].forEach((t) => audio.tone(880, 880, 0.08, 0.28, 'square', t)); },
  kill() { audio.life(); }, miss() { audio.sad(); }, dead() { audio.hurt(); }, start() { [392, 523, 659].forEach((f, i) => audio.tone(f, f, 0.14, 0.18, 'triangle', i * 0.12)); },
};
