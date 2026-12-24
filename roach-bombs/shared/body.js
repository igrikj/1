// Движение таракана. Одна и та же функция у ботов, у игроков на сервере и в предсказании на компьютере игрока.
import { CFG, BODY, KIND_K } from './config.js';
import { solve, ground } from './map.js';
export const newBody = (x, z, yaw) => ({ x, z, yaw, vx: 0, vz: 0, y: 0, vy: 0, jump: 0, fly: 0 });
export const girth = (kind) => BODY * KIND_K[kind || 0][0];
/** Тараканы не проходят друг сквозь друга: кто идёт, тот упирается и соскальзывает вбок, стоящего не сдвинуть. near: { list, me, r } */
function part(b, { list, me, r }, lock) { // сбитый взрывом скользит мимо, не теряя скорости
  for (const o of list) {
    if (o === me || o.dead || o.gone) continue; const q = o.b?.vx === undefined ? o : o.b, /* на сервере место в теле, на экране – у самого таракана */ dx = b.x - q.x, dz = b.z - q.z, m = r + girth(o.kind); if (!(Math.abs(dx) < m && Math.abs(dz) < m && Math.abs(b.y - q.y) < 1.7)) continue;
    let d = Math.hypot(dx, dz); if (d >= m) continue; let nx = dx / d, nz = dz / d; if (d < 0.01) { const a = (o.i ?? 0) * 2.4 + 1; nx = Math.sin(a); nz = Math.cos(a); d = 0; }
    const k = Math.min(m - d, 0.24); b.x += nx * k; b.z += nz * k; const v = b.vx * nx + b.vz * nz; if (v < 0 && !(lock && b.fly)) { b.vx -= v * nx; b.vz -= v * nz; }
  }
}
/** i: { mx, mz (направление в мире, длина до 1), run, jump, slow (голод от 0 до 1) }, lock – стоять на месте */
export function stepBody(b, i, lock, dt = CFG.DT, solids, near) {
  let mx = lock ? 0 : i.mx, mz = lock ? 0 : i.mz; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  const h = i.slow || 0, sp = i.run ? CFG.RUN * (1 - CFG.HRUN * h) : CFG.WALK * (1 - CFG.HWALK * h), dx = mx * sp - b.vx, dz = mz * sp - b.vz, d = Math.hypot(dx, dz), a = Math.min(1, (lock ? b.fly ? 0.6 : 15 : CFG.ACC) * dt / (d || 1)); // сбитый с ног летит по инерции и скользит по полу
  b.vx += dx * a; b.vz += dz * a;
  if (l > 0.1 && !lock) { let q = Math.atan2(mx, mz) - b.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); b.yaw += Math.max(-CFG.TURN * dt, Math.min(CFG.TURN * dt, q)); b.yaw = Math.atan2(Math.sin(b.yaw), Math.cos(b.yaw)); }
  if (i.jump && !lock && !b.fly && b.jump <= 0) { b.vy = CFG.JUMP; b.fly = 1; b.jump = 0.95; }
  b.jump -= dt; const step = b.fly ? 0.5 : 0.25; // в прыжке таракан подтягивается на край
  b.x += b.vx * dt; b.z += b.vz * dt; if (near) part(b, near, lock); const x = b.x, z = b.z; solve(b, solids, b.y, step);
  if (lock && b.fly) { if (Math.abs(b.x - x) > 0.02) b.vx *= -0.35; if (Math.abs(b.z - z) > 0.02) b.vz *= -0.35; } // отскок от стены
  const g = ground(b.x, b.z, b.y + step, solids);
  if (b.fly) { b.vy -= CFG.GRAV * dt; b.y += b.vy * dt; if (b.vy <= 0 && b.y <= g) { b.y = g; if (lock && b.vy < -5) { b.y += 0.001; b.vy *= -0.34; b.vx *= 0.62; b.vz *= 0.62; } else { b.vy = 0; b.fly = 0; } } }
  else if (g < b.y - 0.3) { b.fly = 1; b.vy = 0; } else b.y = g;
}
