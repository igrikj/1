// Правила раунда. Ничего не знает о сети: этот же код работает и в одиночной пробе внутри браузера.
import { CFG, ACT, BTN, KINDS } from './config.js';
import { HX, HZ, FOODS, FOOD0, free, near, within, crown } from './map.js';
import { Props } from './props.js';
import { newBody, stepBody, girth } from './body.js';
import { Cat } from './cat.js';
import { botBrain, fakeBrain, dist, nodes } from './brain.js';

const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const NONE = { mx: 0, mz: 0, btn: 0 };

export class Game {
  /** people: [{ id, name, fake }] */
  constructor({ seed = 1, people = [], crowd = CFG.CROWD, events = true } = {}) {
    this.show = events ? 22 + (seed % 7) : Infinity; this.light = 0; this.lt = 0; this.cat = null; // до ближайшего события; свет: 1 мигает, 2 темно, 3 «замри»
    this.rnd = rng(seed); this.t = CFG.ROUND; this.over = null; this.ev = []; this.props = new Props(this.rnd); this.foods = FOODS.map((f) => ({ ...f })); this.nodes = nodes(this.props.solids); this.path = 0;
    this.ents = []; const n = Math.max(crowd, people.length * 4);
    for (let i = 0; i < n; i++) {
      let x, z, k = 0; do { x = (this.rnd() * 2 - 1) * (HX - 2); z = (this.rnd() * 2 - 1) * (HZ - 2); } while (k++ < 200 && (!free(x, z, 1.2) || this.ents.some((e) => Math.hypot(e.b.x - x, e.b.z - z) < 2.2)));
      // разная начальная задержка, чтобы толпа не стартовала по команде
      this.ents.push({ i, kind: 0, fright: 0, b: newBody(x, z, this.rnd() * 6.283 - Math.PI), act: 0, actT: 0, emo: null, stun: 0, shame: 0, bomb: null, dead: false, pl: null, mind: { wait: this.rnd() * 2.5 } });
    }
    const mix = this.ents.map((_, i) => i % KINDS.length).sort(() => this.rnd() - 0.5); this.ents.forEach((e, i) => { e.kind = mix[i]; });
    this.players = new Map(); const spots = [...this.ents].sort(() => this.rnd() - 0.5);
    for (const p of people) {
      const e = spots.pop(), pl = { id: p.id, name: p.name, fake: !!p.fake, e, q: [], last: NONE, miss: 0, ack: 0, cd: 3, eat: 0, list: [], pts: 0, kills: 0, bots: 0, ate: 0, by: null, ev: [], hp: CFG.HP, gut: 0, hun: 0, nose: 0, seen: [] };
      e.pl = pl; this.newList(pl); this.players.set(p.id, pl);
    }
    this.men = people.length; this.ring = [...this.players.values()].sort(() => this.rnd() - 0.5); this.late = [];
  }
  newList(p) { const old = p.list0 || [], all = FOODS.map((_, i) => i).filter((i) => !old.includes(i)).sort(() => this.rnd() - 0.5); p.list0 = all.slice(0, CFG.LIST); p.list = [...p.list0]; }
  /** Заказ: следующий живой по кругу. У каждого своя цель, и каждый чья-то цель. */
  target(p) { const l = this.ring, k = l.indexOf(p); for (let i = 1; i < l.length; i++) { const q = l[(k + i) % l.length]; if (!q.e.dead && !q.gone) return q; } return null; }
  /** Принюхаться: сколько игроков рядом и нет ли среди них цели. */
  sniff(p) { const e = p.e; if (e.dead || p.nose > 0 || e.stun > 0 || e.shame > 0) return; p.nose = CFG.SNIFF; this.emote(e, 'peek'); const l = this.alive().filter((q) => q !== p && dist(q.e, e) < CFG.NOSE); const t = this.target(p), tg = l.includes(t); if (tg) p.knows = t; p.ev.push({ k: 'sniff', n: l.length, tg, ...(tg ? { kind: t.e.kind } : {}) }); }
  alive() { return [...this.players.values()].filter((p) => !p.e.dead); }
  nearest(e, max) { let o = null, d = max; for (const x of this.ents) if (x !== e && !x.dead && !x.bomb) { const q = dist(x, e); if (q < d) { d = q; o = x; } } return o; }

  // --- действия игроков
  input(id, list) {
    const p = this.players.get(id); if (!p || !Array.isArray(list)) return;
    for (const a of list.slice(0, 12)) { if (!Array.isArray(a) || !a.every(Number.isFinite) || a.length !== 4) continue; const [s, x, z, btn] = a; if (s > p.ack && !(p.q.length && s <= p.q[p.q.length - 1].s)) p.q.push({ s, mx: Math.max(-1, Math.min(1, x / 100)), mz: Math.max(-1, Math.min(1, z / 100)), btn: btn & 7 }); }
    if (p.q.length > 15) p.q.splice(0, p.q.length - 6);
  }
  emote(e, name) { if (!e || e.dead || e.stun > 0 || e.shame > 0 || !['dance', 'peek'].includes(name)) return; e.emo = name; e.emoT = name === 'dance' ? 2.5 : 1.8; }
  /** Прицепить свою бомбу или передать ту, что тикает на тебе. */
  plant(e, i) {
    const p = e.pl, o = this.ents[i]; if (!p || e.dead || !o || o === e || o.dead || e.stun > 0 || e.shame > 0 || dist(e, o) > CFG.REACH + 0.5) return false;
    if (e.bomb && e.bomb.t <= CFG.TICK) return this.pass(e, o);
    if (p.cd > 0) return false;
    if (o.bomb) { p.ev.push({ k: 'busy' }); return false; }
    o.bomb = { t: CFG.FUSE, own: p, passed: false }; p.cd = CFG.CD; p.ev.push({ k: 'planted', i }); return true;
  }
  pass(e, o) {
    const b = e.bomb; if (!b || b.keep || o.bomb || o.dead) return false; // keep: бомба по клику в заставке
    e.bomb = null; o.bomb = b; b.t = Math.max(b.t, CFG.PASS); b.passed = true; if (e.pl) b.own = e.pl;
    this.ev.push({ k: 'pass', i: e.i, o: o.i }); return true;
  }
  /** Игрок ушёл: его таракан незаметно становится обычным. */
  leave(id) { const p = this.players.get(id); if (!p) return; p.e.pl = null; p.gone = true; this.players.delete(id); }

  step() {
    const dt = CFG.DT; if (this.over) { this.settle(dt); return; } this.t -= dt; this.things(dt); this.events(dt); const lit = this.light === 3;
    for (const e of this.ents) {
      if (e.dead) continue; const p = e.pl; let i;
      if (p && !p.fake) { // при потере связи последнее нажатие держится недолго
        if (p.q.length > 5) { const s = p.q.shift(); p.ack = s.s; }
        const c = p.q.shift(); if (c) { p.last = c; p.ack = c.s; p.miss = 0; } else if (++p.miss > 9) p.last = NONE; else if (p.last.btn & BTN.jump) p.last = { ...p.last, btn: p.last.btn & ~BTN.jump };
        i = p.last;
      } else i = e.stun > 0 || e.shame > 0 ? NONE : p ? fakeBrain(this, e, dt) : botBrain(this, e, dt);
      if (e.dead) continue; e.fright -= dt;
      if (lit && (!p || p.fake) && !(e.mind.flee > 0) && !(e.bomb?.t <= CFG.TICK) && this.lt > (e.i % 7) * 0.05 && !(p && p.slip)) { i = NONE; e.emo = null; } // свет: толпа замирает
      e.stun -= dt; e.shame -= dt; const held = e.stun > 0 || e.shame > 0, move = Math.hypot(i.mx, i.mz) > 0.1;
      const food = !held && !move && i.btn & BTN.eat && !e.b.fly ? this.foods.findIndex((f) => near(f, e.b.x, e.b.z)) : -1;
      if (e.emo) { e.emoT -= dt; if (move || held || i.btn & (BTN.jump | BTN.eat) || e.emoT <= 0) e.emo = null; }
      stepBody(e.b, { mx: i.mx, mz: i.mz, run: i.btn & BTN.run, jump: i.btn & BTN.jump, slow: p ? this.slow(p) : 0 }, held, dt, this.props.solids, { list: this.ents, me: e, r: girth(e.kind) });
      e.jam = !e.b.fly && this.props.solids.some((q) => within(q, e.b.x, e.b.z, 0.35) && (crown(q, e.b.x, e.b.z) < 0 ? q.h : crown(q, e.b.x, e.b.z)) > e.b.y + 0.3) ? (e.jam || 0) + 1 : 0; if (e.jam > 12) { e.jam = 0; e.b.fly = 1; e.b.vy = CFG.JUMP * 0.9; } // зажало между предметами: выпрыгивает наверх
      const v = Math.hypot(e.b.vx, e.b.vz), tick = e.bomb && e.bomb.t <= CFG.TICK;
      e.act = e.stun > 0 ? ACT.hit : e.shame > 0 ? ACT.tired : e.b.fly ? ACT.jump : v > CFG.WALK * 1.35 ? ACT.run : v > 0.6 ? ACT.walk : food >= 0 ? ACT.eat : e.emo ? ACT[e.emo] : tick ? ACT.bomb : ACT.idle;
      if (p) {
        if (lit && !p.shown && this.lt > CFG.GRACE && e.fright <= 0 && !held && !tick && ![ACT.idle, ACT.jump].includes(e.act)) { p.shown = true; this.ev.push({ k: 'caught', i: e.i }); }
        p.cd = Math.max(0, p.cd - dt); p.nose = Math.max(0, p.nose - dt); p.hun += dt; p.gut += dt; if (p.hun >= CFG.HUNGER) { p.hun -= CFG.GROWL; this.ev.push({ k: 'growl', i: e.i }); }
        const k = p.list.indexOf(food);
        if (k >= 0) { p.eat += dt; if (p.eat >= CFG.EAT) { p.eat = 0; p.hun = p.gut = 0; const heal = Math.min(CFG.HEAL, CFG.HP - p.hp); p.hp += heal; this.late.push({ t: CFG.TRACE, p, f: food }); p.list.splice(k, 1); p.ate++; p.pts += CFG.PTS.food; const all = !p.list.length; if (all) { p.pts += CFG.PTS.list; this.newList(p); } p.ev.push({ k: 'ate', f: food, all, heal }); } } else p.eat = 0;
      }
    }
    for (const e of this.ents) if (e.bomb && !e.dead) { const b = e.bomb, was = b.t; b.t -= dt; if (was > CFG.TICK && b.t <= CFG.TICK && e.pl) e.pl.ev.push({ k: 'onme' }); if (b.t <= 0) this.boom(e); }
    for (const l of this.late) if ((l.t -= dt) <= 0) for (const h of this.players.values()) if (!h.e.dead && this.target(h) === l.p) h.ev.push({ k: 'trace', f: l.f });
    this.late = this.late.filter((l) => l.t > 0);
    const live = this.alive();
    if (this.t <= 0 || (this.men > 1 ? live.length <= 1 : !live.length)) this.finish(live);
  }

  /** Предметы летят, катятся и сбивают с ног тех, в кого попали. */
  things(dt) {
    if (!this.props.step(dt)) return; const S = this.props.solids; this.foods.forEach((f, i) => { f.x = S[FOOD0 + i].x; f.z = S[FOOD0 + i].z; });
    for (const e of this.ents) if (!e.dead && e.stun <= 0) { const v = this.props.hit(e.b.x, e.b.z, e.b.y); if (v) { e.stun = CFG.STUN + 0.45; e.b.vx = v.x * 0.8; e.b.vz = v.z * 0.8; e.b.vy = 4.5; e.b.fly = 1; } }
    this.path -= dt; if (this.path <= 0 || !this.props.awake) { this.path = 0.4; this.nodes = nodes(S); }
  }
  /** Раунд окончен, но всё, что было в воздухе, должно упасть. */
  settle(dt) { this.things(dt); this.light = 0; if (this.cat) { this.cat.step(dt, true); if (this.cat.gone) this.cat = null; } for (const e of this.ents) if (!e.dead) { e.stun -= dt; stepBody(e.b, { mx: 0, mz: 0 }, e.stun > 0, dt, this.props.solids, { list: this.ents, me: e, r: girth(e.kind) }); e.act = e.stun > 0 ? ACT.hit : ACT.idle; } }

  /** События по очереди: то гаснет свет, то приходит кот. */
  events(dt) {
    if (this.cat) { this.cat.step(dt); if (this.cat.gone) this.cat = null; return; }
    if (this.light) { this.lt += dt; if (this.lt > [0, CFG.WARN, CFG.DARK, CFG.LIT][this.light]) { this.light = (this.light + 1) % 4; this.lt = 0; if (this.light === 3) for (const p of this.players.values()) { p.shown = false; p.slip = p.fake && this.rnd() < 0.3; } } return; }
    if ((this.show -= dt) > 0 || this.t < 25) return; this.show = CFG.EVENT[0] + this.rnd() * (CFG.EVENT[1] - CFG.EVENT[0]); this.was = this.was === undefined ? this.rnd() < 0.5 : !this.was; if (this.was) this.cat = new Cat(this); else { this.light = 1; this.lt = 0; }
  }
  /** Насколько ослаб от голода: 0 – сыт, 1 – еле ползёт. */
  slow(p) { return r2(Math.max(0, Math.min(1, (p.gut - CFG.STARVE[0]) / (CFG.STARVE[1] - CFG.STARVE[0])))); }
  /** Взрыв рядом ранит игроков, может и убить. Толпу волна только сбивает с ног. tg – чья голова была заказана хозяину бомбы. */
  hurt(o, own, tg, d) {
    const p = o.pl; if (!p || d >= CFG.HURT_R) return; p.hp = Math.max(0, Math.round(p.hp - CFG.HURT * (1 - d / CFG.HURT_R))); if (p.hp > 0) { p.ev.push({ k: 'hurt', hp: p.hp }); return; }
    o.bomb = null; o.dead = true; p.by = own === p ? null : own.name; p.ev.push({ k: 'dead', by: 'волна' }); this.ev.push({ k: 'splat', i: o.i, x: r2(o.b.x), z: r2(o.b.z), who: p.name });
    if (own !== p) { own.pts += tg === p ? CFG.PTS.target : CFG.PTS.kill; own.kills++; own.ev.push({ k: 'kill', name: p.name, hit: tg === p }); }
  }
  /** Попался коту. */
  caught(e) { const p = e.pl; e.bomb = null; e.dead = true; if (p) { p.by = 'кот'; p.ev.push({ k: 'dead', by: 'кот' }); } this.ev.push({ k: 'eaten', i: e.i, x: r2(e.b.x), z: r2(e.b.z), who: p ? p.name : null }); }
  /** Отбросить от точки; k – сила от 0 до 1. */
  throwOff(o, x, z, k) { const d = Math.hypot(o.b.x - x, o.b.z - z) || 1, vy = 2.6 + 8.4 * k; o.stun = 2 * vy / CFG.GRAV + CFG.STUN * (0.5 + k); o.emo = null; o.b.fly = 1; o.b.vy = vy; o.b.vx = (o.b.x - x) / d * (4 + 15 * k); o.b.vz = (o.b.z - z) / d * (4 + 15 * k); }
  scare(o, x, z, R) { if (Math.hypot(o.b.x - x, o.b.z - z) > R) return; o.fright = 2.4; if ((!o.pl || o.pl.fake) && this.rnd() < 0.75) { const a = Math.atan2(o.b.x - x, o.b.z - z) + (this.rnd() - 0.5) * 1.4; Object.assign(o.mind, { flee: 0.6 + this.rnd() * 1.6, fx: Math.sin(a), fz: Math.cos(a), wait: 0 }); } }

  boom(e) {
    const b = e.bomb, own = b.own, tg = this.target(own), hit = e.pl && tg === e.pl; e.bomb = null; e.dead = true;
    if (e.pl) {
      const p = e.pl; p.by = own === p ? null : own.name; p.ev.push({ k: 'dead', by: own === p ? 'своя же бомба' : '' });
      if (own !== p) { own.pts += hit ? CFG.PTS.target : CFG.PTS.kill; own.kills++; own.ev.push({ k: 'kill', name: p.name, hit }); }
      this.ev.push({ k: 'boom', i: e.i, x: r2(e.b.x), z: r2(e.b.z), who: p.name });
    } else {
      this.ev.push({ k: 'boom', i: e.i, x: r2(e.b.x), z: r2(e.b.z), who: null });
      if (!b.passed) { own.pts += CFG.PTS.bot; own.bots++; own.cd = CFG.CD_MISS; own.ev.push({ k: 'miss' }); if (!own.e.dead && !own.gone) { own.e.shame = CFG.SHAME; own.e.emo = null; } }
    }
    this.props.blast(e.b.x, e.b.z);
    for (const o of this.ents) {
      if (o.dead) continue; const d = dist(o, e); this.hurt(o, own, tg, d); if (o.dead) continue; if (d < CFG.WAVE) this.throwOff(o, e.b.x, e.b.z, 1 - d / CFG.WAVE); this.scare(o, e.b.x, e.b.z, CFG.FLEE);
    }
  }
  finish(live) {
    const last = this.men > 1; for (const p of live) if (last) { p.pts += CFG.PTS.alive; }
    this.over = { why: this.t <= 0 ? 'time' : 'last', rows: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, i: p.e.i, pts: p.pts, kills: p.kills, bots: p.bots, ate: p.ate, alive: !p.e.dead, by: p.by })).sort((a, b) => b.pts - a.pts) };
  }

  // --- что видно по сети
  /** Общая картина: пять чисел на таракана, без намёка на то, кто из них человек. */
  common() {
    const e = []; for (const o of this.ents) { if (o.dead) { e.push(0, 0, 0, 0, -1); continue; } e.push(Math.round(o.b.x * 50), Math.round(o.b.z * 50), Math.round(o.b.yaw * 100), Math.round(o.b.y * 50), o.act + (o.bomb && o.bomb.t <= CFG.TICK ? 16 : 0)); }
    return { left: Math.max(0, Math.ceil(this.t)), men: this.alive().length, all: this.men, e, p: this.props.changed(), l: this.light, ...(this.cat ? { c: this.cat.pack() } : {}) };
  }
  personal(p) {
    const b = p.e.b; return { i: p.e.i, dead: p.e.dead, ack: p.ack, b: [b.x, b.z, b.yaw, b.vx, b.vz, b.y, b.vy, b.jump, b.fly].map((v) => Math.round(v * 1000) / 1000), tg: this.order(p), mine: this.ents.filter((o) => o.bomb?.own === p && !o.dead && o !== p.e).map((o) => [o.i, r2(o.bomb.t)]), nose: r2(p.nose), hun: r2(Math.max(0, CFG.HUNGER - p.hun)), hp: p.hp, slow: this.slow(p), lock: p.e.stun > 0 || p.e.shame > 0, cd: r2(p.cd), eat: r2(p.eat / CFG.EAT), list: p.list, done: p.list0.filter((x) => !p.list.includes(x)), pts: p.pts, fuse: p.e.bomb && p.e.bomb.t <= CFG.TICK ? r2(p.e.bomb.t) : 0 };
  }
  order(p) { const q = this.target(p); return q && { name: q.name, kind: p.knows === q ? q.e.kind : -1, list: q.list, done: q.list0.filter((x) => !q.list.includes(x)) }; }
  who() { return [...this.players.values()].map((p) => [p.e.i, p.name]); }
}
const r2 = (v) => Math.round(v * 100) / 100;
