// Keeps an online match together. Everyone publishes their own cat; the host also publishes the match:
// level, seed, score and where the pigeon sits. The host is simply whoever has been here longest, so when
// that person leaves the next one carries on from the last state they saw.
import { CAT_KEYS } from './cat.js';
import { clamp } from './core.js';
import { cleanName, num } from './net.js';

const RATE = 1 / 15, WAIT = 1.6, MAX = 4;

export class Sync {
  /** me: { name, key } ; on: { level(level, seed), over(), full(), people(list) } */
  constructor(game, link, me, on) {
    Object.assign(this, { game, link, me, on, rank: 0, t: 0, sendT: 0, i: 0, host: false, birdN: -1, adding: new Set(), lost: new Map(), seq: new Map() });
    this.vis = () => {
      if (document.hidden) this.link.send({ ...this.state(), h: 1 });
      else if (this.others().some(p => p.s.r > 0 && !p.s.h)) this.rank = this.top() + 1; // someone else has been running the match
    };
    document.addEventListener('visibilitychange', this.vis);
  }
  others() { return this.link.peers().filter(p => p.s && typeof p.s === 'object').slice(0, 12); }
  top() { return this.others().reduce((m, p) => Math.max(m, num(p.s.r, 0, 1e6)), 0); }

  /** who runs the pigeon: visible, earliest, then by id */
  elect(peers) {
    const all = peers.filter(p => num(p.s.r, 0, 1e6) > 0).map(p => ({ id: p.id, r: num(p.s.r, 0, 1e6), h: p.s.h ? 1 : 0, s: p.s }));
    if (this.rank) all.push({ id: this.link.id, r: this.rank, h: 0, me: true });
    return all.sort((a, b) => a.h - b.h || a.r - b.r || (a.id < b.id ? -1 : 1));
  }
  state() {
    const g = this.game, p = this.me.player, P = g.pigeon, o = { v: 1, i: ++this.i, r: this.rank, h: 0, n: this.me.name, k: this.me.key, q: g.seed, s: p && g.phase !== 'load' ? p.pack() : null, c: g.askCatch ?? -1, x: g.askScare ?? -1, b: g.snaps, m: null };
    if (this.host && g.tree && g.phase !== 'load') {
      const f = {}; for (const q of g.players) f[q.id] = q.feathers;
      o.m = { l: g.level, s: g.seed, f, ph: g.phase, w: g.winner || '', p: [P.n, P.fly?.to.b?.id ?? P.b?.id ?? -1, Math.round((P.fly?.to.s ?? P.s) * 1000) / 1000], a: Math.round(P.alert * 100) / 100, y: Math.round(P.tired * 100) / 100, e: g.easy ? 1 : 0, g: g.goal };
    }
    return o;
  }

  tick(dt) {
    const g = this.game; this.t += dt; const peers = this.others(), order = this.elect(peers);
    if (!this.rank) { // listen first: is a match already going?
      const live = order.length > 0; if (live && order.length >= MAX) { this.on.full(); return; }
      const first = !peers.some(p => !(num(p.s.r, 0, 1e6) > 0) && p.id < this.link.id);
      if (live || this.t > WAIT && first || this.t > WAIT * 4) this.rank = this.top() + 1;
    } else if (order.length > MAX && order.slice(MAX).some(o => o.me)) { this.on.full(); return; }
    const chief = this.rank ? this.elect(peers)[0] : null, wasHost = this.host; this.host = !!chief?.me; g.host = this.host;
    if (this.host && !wasHost) { g.askCatch = g.askScare = undefined; if (!g.tree || g.phase === 'none' || !this.joined) { this.joined = true; this.on.level(1, null); } if (g.pigeon.wait) { g.pigeon.wait = false; g.relocate(); } }
    if (!this.host && chief?.s?.m) this.obey(chief.s.m);
    this.cast(order.slice(0, MAX).filter(o => !o.me), peers);
    if (this.host) this.judge();
    this.sendT += dt; if (this.sendT >= RATE) { this.sendT %= RATE; this.link.send(this.state()); }
    if (this.link.dead && !this.told) { this.told = true; this.on.lost(); }
  }

  /** guests follow the host's word on level, score and pigeon */
  obey(m) {
    const g = this.game, P = g.pigeon, seed = num(m.s, 1, 4e9), level = num(m.l, 1, 999) | 0; if (!seed || !level) return; g.easy = !!m.e; g.goal = num(m.g, 1, 99, 5); this.joined = true;
    if ((seed !== g.seed || level !== g.level) && !this.loading) { this.loading = true; this.birdN = -1; Promise.resolve(this.on.level(level, seed)).finally(() => { this.loading = false; }); return; }
    if (this.loading || g.phase === 'load' || seed !== g.seed) return;
    for (const p of g.players) p.feathers = num(m.f?.[p.id], 0, 99);
    const [n, id, s] = Array.isArray(m.p) ? m.p : []; const b = g.tree.branches[num(id, -1, 9999, -1) | 0];
    if (m.ph === 'play' && num(n, 0, 1e6) !== this.birdN && b && !b.broken) { this.birdN = num(n, 0, 1e6); g.pnc = null; g.askCatch = g.askScare = undefined; if (P.mode === 'caught') { P.by = null; g.scaleT = 1; g.zoomT = 0; } g.bird.visible(true); P.wait = false; g.goPerch(b, clamp(num(s, 0, 30), .02, b.len)); P.n = this.birdN; }
    P.alert += (num(m.a, 0, 1) - P.alert) * .2; P.tired = num(m.y, 0, 1);
    if (m.ph === 'caught' && g.phase === 'play') { const w = g.players.find(p => p.id === m.w); g.phase = 'caught'; g.phaseT = 0; g.winner = m.w; if (w) { if (P.mode !== 'caught') g.holdBird(w); g.emit('catch', w); } }
    if (m.ph === 'over' && g.phase !== 'over') { g.phase = 'over'; this.on.over(); }
  }

  /** the host decides who really caught it */
  judge() {
    const g = this.game, P = g.pigeon; if (g.phase !== 'play') return;
    for (const p of g.players) { const s = p.last; if (p.kind !== 'remote' || !s || s.q !== g.seed) continue; if (num(s.c, -1, 1e6, -1) === P.n && (P.landed || P.fly && P.fly.t < .6)) { g.award(p); return; } if (num(s.x, -1, 1e6, -1) === P.n && P.mode === 'perch') { g.relocate(); return; } }
  }

  /** add, move and remove the other cats */
  cast(order, peers) {
    const g = this.game; if (g.phase === 'load') return; const here = new Set();
    for (const o of order) {
      const s = o.s, key = CAT_KEYS.includes(s.k) ? s.k : 'ginger'; here.add(o.id); this.lost.delete(o.id); const p = g.players.find(x => x.id === o.id);
      if (!p) { if (!this.adding.has(o.id)) { this.adding.add(o.id); g.addPlayer({ key, id: o.id, name: cleanName(s.n) || 'Cat', kind: 'remote', slot: o.r % 6 }).then(q => { this.adding.delete(o.id); this.on.people(q, true); }); } continue; }
      p.name = cleanName(s.n) || 'Cat'; if (p.key !== key && !p.busy) { p.busy = true; g.recast(p, key).finally(() => { p.busy = false; }); }
      if (this.seq.get(o.id) === s.i) continue; this.seq.set(o.id, s.i); p.last = s; if (s.q !== g.seed) continue;
      p.unpack(s.s, num); if (Array.isArray(s.b)) for (const k of s.b.slice(0, 40)) { const n = num(k, 0, 1e5, -1) | 0; if (n > 0 && !g.snaps.includes(n) && n < g.tree.nodes) g.snapBranch(n, null, true); }
    }
    for (const p of [...g.players]) if (p.kind === 'remote' && !here.has(p.id)) { const t = this.lost.get(p.id) ?? this.t; this.lost.set(p.id, t); if (this.t - t > 2.5) { g.removePlayer(p); this.on.people(p, false); this.lost.delete(p.id); } }
  }
  close() { document.removeEventListener('visibilitychange', this.vis); try { this.link.send({ v: 1, r: 0, h: 1, m: null, s: null }); } catch { } this.link.close(); this.game.host = true; }
}
