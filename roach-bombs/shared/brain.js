// Мозги: обычные тараканы толпы и подсадные, которые играют как люди.
import { CFG, BTN, BODY } from './config.js';
import { HX, HZ, clear, free, near, R } from './map.js';

/** Точки, через которые можно обходить препятствия; пересчитываются, когда взрыв всё раскидал. */
export function nodes(S) { const l = []; for (let x = -HX + 3; x < HX - 1; x += 4) for (let z = -HZ + 3; z < HZ - 1; z += 4) if (free(x, z, R + 0.5, S)) l.push([x, z]); return l; }
const stop = { mx: 0, mz: 0, btn: 0 };

/** Ведёт к точке; если прямой дороги нет, через промежуточную. Возвращает расстояние. */
function go(g, m, b, r, dt) {
  const S = g.props.solids;
  const d = Math.hypot(m.tx - b.x, m.tz - b.z);
  m.think = (m.think || 0) - dt;
  if (m.think <= 0) {
    m.think = 0.5 + r() * 0.4;
    if (clear(b.x, b.z, m.tx, m.tz, R, S)) m.via = null;
    else if (!m.via || !clear(b.x, b.z, m.via[0], m.via[1], R, S) || Math.hypot(m.via[0] - b.x, m.via[1] - b.z) < 1) {
      let best = null, bd = 1e9;
      for (const n of g.nodes) if (clear(b.x, b.z, n[0], n[1], R, S)) { const q = Math.hypot(n[0] - b.x, n[1] - b.z) + Math.hypot(n[0] - m.tx, n[1] - m.tz) + (clear(n[0], n[1], m.tx, m.tz, R, S) ? 0 : 14) + r() * 5; if (q < bd) { bd = q; best = n; } }
      m.via = best;
    }
  }
  const [x, z] = m.via || [m.tx, m.tz]; let a = Math.atan2(x - b.x, z - b.z) + (m.wob || 0);
  // обходит встречных стороной, а если всё-таки упёрся – пробует другую дорогу
  const gx = Math.sin(a), gz = Math.cos(a); let side = 0; for (const o of g.ents) { if (o.b === b || o.dead) continue; const dx = o.b.x - b.x, dz = o.b.z - b.z, f = dx * gx + dz * gz, s = dx * gz - dz * gx; if (f < 0 || f > 2.6 || Math.abs(s) > BODY * 2.3 || f > d + 0.4) continue; const k = (1 - f / 3.4) * (1 - Math.abs(s) / (BODY * 3)); if (k > Math.abs(side)) side = (Math.abs(s) < 0.12 ? -1 : -Math.sign(s)) * k; }
  m.veer = (m.veer || 0) + (side * 1.35 - (m.veer || 0)) * Math.min(1, dt * 7); a += m.veer; m.slow = Math.hypot(b.vx, b.vz) < CFG.WALK * 0.35 ? (m.slow || 0) + dt : 0; if (m.slow > 0.7) { m.slow = 0; m.think = 0; m.off = 0.5 + r() * 0.5; m.offA = (r() < 0.5 ? -1 : 1) * (1.1 + r() * 0.8); } if (m.off > 0) { m.off -= dt; a += m.offA; }
  m.out = { mx: Math.sin(a), mz: Math.cos(a), btn: m.run ? BTN.run : 0 };
  return d;
}
const foodSpot = (g, m, f, r) => { m.tx = f.x; m.tz = f.z; for (let i = 0; i < 12; i++) { const a = r() * 6.283, x = f.x + Math.sin(a) * (f.r + 1.1), z = f.z + Math.cos(a) * (f.r + 1.1); if (free(x, z, R, g.props.solids) && !g.ents.some((o) => !o.dead && o.mind !== m && Math.hypot(o.b.x - x, o.b.z - z) < BODY * 2.4)) { m.tx = x; m.tz = z; return; } } };

function plan(g, m, r) {
  const k = r(); m.run = false; // толпа ходит шагом: бегом и вприпрыжку двигаются только люди и те, кого напугал взрыв
  m.via = null; m.think = 0; m.hold = 0; m.wob = 0;
  if (k < 0.62) { m.do = 'food'; m.food = g.foods[Math.floor(r() * g.foods.length)]; foodSpot(g, m, m.food, r); }
  else if (k < 0.84) { m.do = 'walk'; const n = g.nodes[Math.floor(r() * g.nodes.length)] || [0, 0]; m.tx = n[0] + (r() - 0.5) * 3; m.tz = n[1] + (r() - 0.5) * 3; }
  else { m.do = 'stand'; m.t = 0.6 + r() * 3.2; m.emo = r() < 0.4 ? (r() < 0.5 ? 'dance' : 'peek') : null; if (r() < 0.15) m.t += 4; }
}

/** Обычный таракан. */
export function botBrain(g, e, dt) {
  const r = g.rnd, b = e.b, m = e.mind; m.clock = (m.clock || 0) + dt;
  if (e.bomb && e.bomb.t <= CFG.TICK) { // тикает: паника, иногда перекидывает на соседа
    if (m.gift === undefined) m.gift = r() < 0.45 ? 0.6 + r() * 1.6 : 99;
    if (CFG.TICK - e.bomb.t > m.gift) { const o = g.nearest(e, CFG.REACH); if (o) { g.pass(e, o); m.gift = undefined; return stop; } }
    m.pt = (m.pt || 0) - dt; if (m.pt <= 0) { m.pt = 0.3 + r() * 0.7; m.pa = r() * 6.283; }
    return { mx: Math.sin(m.pa), mz: Math.cos(m.pa), btn: BTN.run };
  }
  m.gift = undefined;
  if (m.flee > 0) { m.flee -= dt; if (m.flee <= 0) plan(g, m, r); return { mx: m.fx, mz: m.fz, btn: BTN.run }; }
  if (g.cat && !g.cat.gone && (m.eye = (m.eye || 0) - dt) <= 0 && Math.hypot(g.cat.x - b.x, g.cat.z - b.z) < 17) { m.eye = 2 + r() * 2; if (r() < 0.55) m.wait = 1 + r() * 2; } // рядом кот: многие замирают
  if (m.wait > 0) { m.wait -= dt; return stop; }
  if (!m.do) plan(g, m, r);
  if (m.do === 'stand') { if (m.emo) { g.emote(e, m.emo); m.emo = null; } m.t -= dt; if (m.t <= 0) plan(g, m, r); return stop; }
  if (m.do === 'eat') { m.t -= dt; if (m.t <= 0) plan(g, m, r); return { mx: 0, mz: 0, btn: BTN.eat }; }
  const d = go(g, m, b, r, dt);
  m.age = (m.age || 0) + dt;
  if (m.do === 'food' && d < 3 && m.slow > 0.4 && !near(m.food, b.x, b.z)) { m.slow = 0; foodSpot(g, m, m.food, r); } // место заняли
  if (d < (m.do === 'food' ? 0.7 : 1.4) || m.age > 24 || (m.do === 'food' && d < 2.6 && m.slow > 0.3 && near(m.food, b.x, b.z))) {
    m.age = 0;
    if (m.do === 'food' && near(m.food, b.x, b.z)) { m.do = 'eat'; m.t = CFG.EAT + r() * 2.5; } else plan(g, m, r);
    return stop;
  }
  // подсадной игрок водит как человек: виляет, срывается на бег, подпрыгивает. На этом его и ловят
  m.fid = (m.fid ?? 1) - dt;
  if (m.fid <= 0) { m.fid = 0.7 + r() * 2; m.wob = 0; if (e.pl) { if (r() < 0.35) m.wob = (r() - 0.5) * 1.3; m.run = r() < 0.12; if (r() < 0.03) m.hop = true; } else if (r() < 0.12) m.wait = 0.4 + r() * 1.2; }
  const o = m.out; if (m.hop) { m.hop = false; o.btn |= BTN.jump; }
  return o;
}

/** Подсадной игрок: ест по списку, иногда выбирает жертву, передаёт бомбу. */
export function fakeBrain(g, e, dt) {
  const r = g.rnd, m = e.mind, p = e.pl;
  if (e.bomb && e.bomb.t <= CFG.TICK) {
    m.lag = (m.lag ?? 0.5 + r() * 0.9) - dt; const o = g.nearest(e, 40);
    if (!o || m.lag > 0) return m.out || stop;
    if (Math.hypot(o.b.x - e.b.x, o.b.z - e.b.z) < CFG.REACH - 0.2) { g.pass(e, o); m.lag = undefined; return stop; }
    m.tx = o.b.x; m.tz = o.b.z; m.run = true; m.via = null; go(g, m, e.b, r, dt); return m.out;
  }
  m.lag = undefined;
  if (m.flee > 0) return botBrain(g, e, dt);
  m.hunt = (m.hunt ?? 12 + r() * 14) - dt;
  if (m.hunt <= 0 && p.cd <= 0) {
    if (!m.prey || m.prey.dead) { const live = g.ents.filter((o) => o !== e && !o.dead), men = live.filter((o) => o.pl); const by = (l) => l.sort((a, b) => dist(a, e) - dist(b, e))[Math.floor(r() * Math.min(3, l.length))]; const q = r(), tg = g.target(p); m.prey = q < 0.3 && tg ? tg.e : q < 0.42 && men.length ? by(men) : by(live); m.chase = 10; }
    if (!m.prey) return stop;
    m.chase -= dt; m.tx = m.prey.b.x; m.tz = m.prey.b.z; m.run = dist(m.prey, e) > 9;
    if (dist(m.prey, e) < CFG.REACH - 0.3) { g.plant(e, m.prey.i); m.prey = null; m.hunt = 14 + r() * 16; m.do = null; return stop; }
    if (m.chase <= 0) { m.prey = null; m.hunt = 8; m.do = null; return stop; }
    go(g, m, e.b, r, dt); return m.out;
  }
  if (m.do === 'food' && m.own && !p.list.some((k) => g.foods[k] === m.food)) m.own = false;
  if (p.list.length && m.do !== 'eat' && !m.own && (m.do ? p.hun > 16 : r() < 0.6)) { const f = g.foods[p.list[Math.floor(r() * p.list.length)]]; plan(g, m, r); m.do = 'food'; m.food = f; m.own = true; m.age = 0; foodSpot(g, m, f, r); }
  const was = m.do, o = botBrain(g, e, dt); if (was === 'eat' && m.do !== 'eat') m.do = null; if (m.do !== 'food' && m.do !== 'eat') m.own = false;
  return o;
}
export const dist = (a, b) => Math.hypot(a.b.x - b.b.x, a.b.z - b.b.z);
