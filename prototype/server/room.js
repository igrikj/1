// Комната: лобби, матч, финал. Соединение – любой объект с методом send(строка),
// поэтому комната живёт и на сервере, и внутри браузера (одиночная проба).
import { Game } from './game.js';
import { CFG, ORDERS } from '../shared/config.js';
import { CREW } from '../shared/body.js';

export const MAX = 8;

export class Room {
  constructor(code, { seed } = {}) {
    this.code = code; this.seed = seed;
    this.conns = new Map(); // id → { conn, name, noMic }
    this.nextId = 1;
    this.phase = 'lobby';
    this.game = null;
    this.sab = 'auto';
    this.acc = 0; this.snap = 0;
    this.emptyAt = Date.now();
  }

  join(conn, name, noMic) {
    if (this.conns.size >= MAX) { conn.send(JSON.stringify({ t: 'full' })); return null; }
    const id = this.nextId++;
    name = String(name || '').replace(/[<>&]/g, '').trim().slice(0, 14) || 'Гость ' + id;
    while ([...this.conns.values()].some((c) => c.name === name)) name = name.slice(0, 12) + ' ' + id;
    const look = CREW.findIndex((_, k) => !this.taken(k));
    this.conns.set(id, { conn, name, noMic: !!noMic, look });
    if (!this.host || !this.conns.has(this.host)) this.host = id;
    this.to(id, { t: 'welcome', id, room: this.code });
    if (this.phase === 'play') { this.game.addPlayer(id, name, !!noMic, look); this.begin(id); this.game.feed(`${name} опаздывает, но уже в деле.`); }
    if (this.phase === 'final') this.to(id, this.finalMsg);
    this.lobby();
    return id;
  }

  taken(k) { return [...this.conns.values()].some((c) => c.look === k); }

  leave(id) {
    const c = this.conns.get(id);
    if (!c) return;
    this.conns.delete(id);
    if (this.game && this.phase === 'play') { this.game.feed(`${c.name} уходит.`); this.game.removePlayer(id); this.roster(); }
    if (this.host === id) this.host = this.conns.keys().next().value;
    if (!this.conns.size) this.emptyAt = Date.now();
    this.lobby();
  }

  to(id, m) { this.conns.get(id)?.conn.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  all(m) { const s = JSON.stringify(m); for (const c of this.conns.values()) c.conn.send(s); }

  lobby() {
    this.all({
      t: 'lobby', phase: this.phase, host: this.host, sab: this.sab, room: this.code,
      players: [...this.conns].map(([id, c]) => ({ id, name: c.name, noMic: c.noMic, look: c.look })),
    });
  }

  msg(id, m) {
    const c = this.conns.get(id);
    if (!c || !m || typeof m !== 'object') return;
    const g = this.phase === 'play' ? this.game : null;
    switch (m.t) {
      case 'in': if (g) { g.input(id, m.s); if (m.v) g.voice(id, true); } break;
      case 'k': if (g && typeof m.k === 'string' && m.k.length === 1) g.key(id, m.k, !!m.d); break;
      case 'gorko': g?.gorko(id); break;
      case 'bet': g?.bet(id, m.n); break;
      case 'mic': c.noMic = !m.on; { const p = g?.players.get(id); if (p) p.noMic = c.noMic; } this.lobby(); break;
      case 'sab': if (id === this.host && ['auto', 'on', 'off'].includes(m.v)) { this.sab = m.v; this.lobby(); } break;
      case 'look': if (this.phase !== 'play' && Number.isInteger(m.k) && CREW[m.k] && !this.taken(m.k)) { c.look = m.k; this.lobby(); } break;
      case 'start': if (id === this.host && this.phase !== 'play') this.start(); break;
      case 'lobby': if (id === this.host && this.phase === 'final') { this.phase = 'lobby'; this.lobby(); } break;
      default:
    }
  }

  start() {
    this.game?.phys.free();
    this.game = new Game({ seed: this.seed ?? Math.floor(Math.random() * 1e9), sab: this.sab });
    this.phase = 'play';
    for (const [id, c] of this.conns) this.game.addPlayer(id, c.name, c.noMic, c.look);
    this.game.start();
    this.game.common();
    this.acc = 0; this.snap = 0;
    this.lobby();
    for (const id of this.conns.keys()) this.begin(id);
  }

  begin(id) {
    const g = this.game, p = g.players.get(id);
    this.to(id, {
      t: 'begin', you: id, dur: CFG.DURATION, props: g.allProps(), sab: p.sab, real: p.sab ? g.real : -1,
      orders: p.orders.map((o) => ({ id: o.id, txt: ORDERS[o.id].txt, need: ORDERS[o.id].need, pay: ORDERS[o.id].pay })),
      npcs: g.npcs.map((n) => ({ id: n.id, key: n.key, name: n.name })),
    });
    this.roster();
  }
  roster() { this.all({ t: 'roster', p: [...this.game.players.values()].map((p) => ({ id: p.id, name: p.name, look: p.look })) }); }

  /** dt – прошедшее реальное время в секундах. */
  tick(dt) {
    if (this.phase !== 'play') return;
    const g = this.game;
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= CFG.TICK && !g.over) { this.acc -= CFG.TICK; this.snap += CFG.TICK; g.step(); }
    if (this.snap < CFG.SNAP - 1e-6 && !g.over) return;
    this.snap = 0;
    const base = JSON.stringify({ t: 's', ...g.common() }).slice(0, -1);
    const ev = g.flush();
    for (const p of g.players.values()) {
      const e = p.ev.length ? [...ev, ...p.ev] : ev;
      p.ev = [];
      this.to(p.id, `${base},"me":${JSON.stringify(g.personal(p))}${e.length ? `,"ev":${JSON.stringify(e)}` : ''}}`);
    }
    if (g.over) {
      this.phase = 'final';
      this.finalMsg = { t: 'final', ...g.over };
      this.all(this.finalMsg);
      this.lobby();
    }
  }
}
