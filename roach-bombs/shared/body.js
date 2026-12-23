// Движение таракана. Одна и та же функция у ботов, у игроков на сервере и в предсказании на компьютере игрока.
import { CFG } from './config.js';
import { solve } from './map.js';
export const newBody = (x, z, yaw) => ({ x, z, yaw, vx: 0, vz: 0, y: 0, vy: 0, jump: 0 });
/** i: { mx, mz (направление в мире, длина до 1), run, jump }, lock – стоять на месте */
export function stepBody(b, i, lock, dt = CFG.DT, solids) {
  let mx = lock ? 0 : i.mx, mz = lock ? 0 : i.mz; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  const sp = i.run ? CFG.RUN : CFG.WALK, dx = mx * sp - b.vx, dz = mz * sp - b.vz, d = Math.hypot(dx, dz), a = Math.min(1, (lock ? b.y > 0 ? 0.6 : 15 : CFG.ACC) * dt / (d || 1)); // сбитый с ног летит по инерции и скользит по полу
  b.vx += dx * a; b.vz += dz * a;
  if (l > 0.1 && !lock) { let q = Math.atan2(mx, mz) - b.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); b.yaw += Math.max(-CFG.TURN * dt, Math.min(CFG.TURN * dt, q)); b.yaw = Math.atan2(Math.sin(b.yaw), Math.cos(b.yaw)); }
  if (i.jump && !lock && b.y === 0 && b.jump <= 0) { b.vy = CFG.JUMP; b.jump = 0.9; }
  b.jump -= dt;
  if (b.vy || b.y) { b.vy -= CFG.GRAV * dt; b.y += b.vy * dt; if (b.y <= 0) { b.y = 0; if (lock && b.vy < -5) { b.y = 0.001; b.vy *= -0.34; b.vx *= 0.62; b.vz *= 0.62; } else b.vy = 0; } }
  b.x += b.vx * dt; b.z += b.vz * dt; const x = b.x, z = b.z; solve(b, solids);
  if (lock && b.y > 0) { if (Math.abs(b.x - x) > 0.02) b.vx *= -0.35; if (Math.abs(b.z - z) > 0.02) b.vz *= -0.35; } // отскок от стены
}
