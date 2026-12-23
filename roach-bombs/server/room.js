// Комната: лобби, раунд, раскрытие, таблица. Соединение – любой объект с методом send(строка).
import { Game } from '../shared/game.js';
import { CFG } from '../shared/config.js';
export const MAX = 10;
const FAKES = ['Геннадий', 'Зинаида', 'Аркадий', 'Лариса', 'Валера', 'Тамара'];

export class Room {
  constructor(code, { seed, fakes = 0 } = {}) { Object.assign(this, { code, seed, fakes, conns: new Map(), nextId: 1, phase: 'lobby', game: null, acc: 0, snap: 0, round: 0, total: new Map(), emptyAt: Date.now() }); }
  join(conn, name) {
    if (this.conns.size >= MAX) { conn.send(JSON.stringify({ t: 'full' })); return null; }
    const id = this.nextId++; name = String(name || '').replace(/[<>&]/g, '').trim().slice(0, 14) || 'Таракан ' + id;
    while ([...this.conns.values()].some((c) => c.name === name)) name = name.slice(0, 11) + ' ' + id;
    this.conns.set(id, { conn, name }); if (!this.conns.has(this.host)) this.host = id;
    this.to(id, { t: 'welcome', id, room: this.code });
    if (this.game && this.phase !== 'lobby') { this.to(id, { t: 'begin', n: this.game.ents.length, k: this.game.ents.map((e) => e.kind), round: this.round, watch: true, p: this.game.props.full() }); if (this.phase === 'final') this.to(id, this.fin); }
    this.lobby(); return id;
  }
  leave(id) {
    if (!this.conns.delete(id)) return; if (this.phase === 'play') this.game.leave(id); this.total.delete(id);
    if (this.host === id) this.host = this.conns.keys().next().value; if (!this.conns.size) this.emptyAt = Date.now(); this.lobby();
  }
  to(id, m) { this.conns.get(id)?.conn.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  all(m) { const s = JSON.stringify(m); for (const c of this.conns.values()) c.conn.send(s); }
  lobby() { this.all({ t: 'lobby', phase: this.phase, host: this.host, room: this.code, fakes: this.fakes, players: [...this.conns].map(([id, c]) => ({ id, name: c.name })) }); }
  msg(id, m) {
    if (!m || typeof m !== 'object' || !this.conns.has(id)) return; const g = this.phase === 'play' ? this.game : null, p = g?.players.get(id), host = id === this.host;
    switch (m.t) {
      case 'in': g?.input(id, m.s); break;
      case 'bomb': if (p && Number.isInteger(m.i)) g.plant(p.e, m.i); break;
      case 'sniff': if (p) g.sniff(p); break;
      case 'emo': if (p) g.emote(p.e, m.k); break;
      case 'fakes': if (host && this.phase !== 'play' && Number.isInteger(m.n)) { this.fakes = Math.max(0, Math.min(FAKES.length, m.n)); this.lobby(); } break;
      case 'start': if (host && this.phase !== 'play' && this.conns.size + this.fakes >= 2) this.start(); break;
      case 'lobby': if (host && this.phase === 'final') { this.phase = 'lobby'; this.total.clear(); this.round = 0; this.lobby(); } break;
      default:
    }
  }
  start() {
    const people = [...this.conns].map(([id, c]) => ({ id, name: c.name })), taken = new Set(people.map((p) => p.name));
    FAKES.filter((n) => !taken.has(n)).slice(0, this.fakes).forEach((name, i) => people.push({ id: -1 - i, name, fake: true }));
    this.game = new Game({ seed: this.seed ?? Math.floor(Math.random() * 1e9), people }); this.phase = 'play'; this.round++; this.acc = this.snap = 0; this.lobby();
    for (const id of this.conns.keys()) this.to(id, { t: 'begin', n: this.game.ents.length, k: this.game.ents.map((e) => e.kind), i: this.game.players.get(id).e.i, round: this.round });
  }
  tick(dt) {
    const g = this.game; if (this.phase === 'final' && this.tail > 0) { this.tail -= dt; this.acc = Math.min(this.acc + dt, 0.25); while (this.acc >= CFG.DT) { this.acc -= CFG.DT; this.snap += CFG.DT; g.step(); if (this.snap >= CFG.SNAP - 1e-6) { this.snap = 0; this.all({ t: 's', ...g.common() }); } } return; } // последние обломки ещё падают
    if (this.phase !== 'play') return; this.acc = Math.min(this.acc + dt, 0.25); let sent = false;
    while (this.acc >= CFG.DT && !g.over) { this.acc -= CFG.DT; this.snap += CFG.DT; g.step(); if (this.snap >= CFG.SNAP - 1e-6 || g.over) { sent = true; this.snap = 0; this.send(); } }
    if (sent && g.over) {
      for (const r of g.over.rows) this.total.set(r.id, (this.total.get(r.id) || 0) + r.pts);
      this.phase = 'final'; this.tail = CFG.REVEAL + 2; this.fin = { t: 'final', round: this.round, ...g.over, rows: g.over.rows.map((r) => ({ ...r, total: this.total.get(r.id) })) }; this.all(this.fin); this.lobby();
    }
  }
  send() {
    const g = this.game, base = JSON.stringify({ t: 's', ...g.common() }).slice(0, -1), ev = g.ev; g.ev = [];
    for (const id of this.conns.keys()) {
      const p = g.players.get(id), all = p?.ev.length ? [...ev, ...p.ev] : ev; if (p) p.ev = [];
      // кто есть кто, узнают только погибшие и опоздавшие зрители
      this.to(id, `${base}${p ? `,"me":${JSON.stringify(g.personal(p))}` : ''}${!p || p.e.dead ? `,"who":${JSON.stringify(g.who())}` : ''}${all.length ? `,"ev":${JSON.stringify(all)}` : ''}}`);
    }
  }
}
