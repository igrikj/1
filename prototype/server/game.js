// Симуляция банкета. Не знает ни про сеть, ни про картинку:
// один и тот же код работает на сервере и в одиночной версии внутри браузера.
import { CFG, TRAITS, TRAIT_OPEN, BOWS, ORDERS } from '../shared/config.js';
import { L } from '../shared/lines.js';
import {
  DOORS, SEATS, COUPLE_SEATS, SOFA_SEATS, MIC, DJ, DANCE, PHOTO_ZONE, PHOTO_CAM, TAXI, COLD, CLOAK,
  SHELF, BAR, SPAWN, DRINK_SPOTS, inRect, moveStep, canSee, forward, yawTo, angDiff, isFree } from '../shared/map.js';
import { SHAPES, BODY_OF, CREW } from '../shared/body.js';
import { KINDS, KIND_IDS, FOOD_SPOTS, CHAIR_SPOTS, CAKE_PIECES } from '../shared/props.js';
import { Physics, pull, tether, pack } from './ragdoll.js';
import { findPath, nearest } from './nav.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// look – внешность для клиента
const CAST = [
  { key: 'bride', name: 'Невеста' },
  { key: 'groom0', name: 'Саша' },
  { key: 'groom1', name: 'Саша' },
  { key: 'groom2', name: 'Саша' },
  { key: 'uncle', name: 'Дядя Толя', w: 3 },
  { key: 'mil', name: 'Людмила Петровна' },
  { key: 'ex', name: 'Бывший Артур' },
  { key: 'granny', name: 'Бабушка Нюра' },
  { key: 'valera', name: 'Валера' },
  { key: 'sveta', name: 'Света' },
  { key: 'gena', name: 'Гена' },
  { key: 'olya', name: 'Оля' },
  { key: 'pasha', name: 'Паша' },
  { key: 'photo', name: 'Фотограф' },
  { key: 'dog', name: 'Шарик' },
];
const COUNTED = new Set(['uncle', 'mil', 'ex', 'granny', 'valera', 'sveta', 'gena', 'olya', 'pasha']);
const UNTOUCH = new Set(['bride', 'granny', 'dog']);

export class Game {
  constructor({ seed = Date.now(), sab = 'auto' } = {}) {
    this.rand = rng(seed);
    this.sabMode = sab;
    this.phys = new Physics();
    this.t = 0;
    this.over = null;
    this.ev = [];
    this.players = new Map();
    this.love = CFG.LOVE_START;
    this.sus = 0;
    this.gorkoT = 0; this.gorkoCd = 0; this.gorkoN = 0;
    this.musicT = 0; this.musicCd = 0;
    this.lastSeen = -99;
    this.open = new Set();
    this.spiked = Object.fromEntries(DRINK_SPOTS.map((d) => [d.id, 0]));
    this.toast = { p: 0, done: null, by: new Map() };
    this.dance = { p: 0, done: null, stand: new Map() };
    this.photoDone = null;
    this.photos = 0;
    this.sleepId = 1;
    this.seeT = 0;
    this.traitsOpen = 2;
    this.sofaT = 8;
    this.chosen = null;
    this.sabotages = 0;
    this.sabLog = [];
    this.sent = new Set();
    this.setupGrooms();
    this.setupNpcs();
    this.props = new Map();
    this.propId = 1;
    this.cakeLeft = CAKE_PIECES;
    this.foodT = FOOD_SPOTS.map(() => 0);
    this.foodAt = FOOD_SPOTS.map((f, i) => this.addProp(f.k, f.x, f.y, f.z, i, { spot: i }));
    this.chairs = CHAIR_SPOTS.map((c) => this.addProp('chair', c.x, c.y, c.z, c.yaw, { seat: c.seat }));
  }

  addProp(k, x, y, z, yaw = 0, o = {}) {
    const q = { id: this.propId++, k, b: this.phys.addProp(k, x, y, z, yaw), held: null, thrown: null, ...o };
    this.props.set(q.id, q);
    return q;
  }
  dropProp(q) {
    if (q.held) { q.held.prop = null; q.held.item = null; }
    this.phys.w.removeRigidBody(q.b);
    this.props.delete(q.id);
    q.dead = true;
  }

  pick(a) { return a[Math.floor(this.rand() * a.length)]; }
  range(a, b) { return a + this.rand() * (b - a); }

  // ---------- подготовка ----------
  setupGrooms() {
    const b = () => this.rand() < 0.5;
    const real = [b(), b(), b(), b()];
    this.real = Math.floor(this.rand() * 3);
    // первый двойник совпадает по двум открытым приметам, второй отличается хотя бы по одной из них
    const A = [real[0], real[1], b(), b()];
    if (A[2] === real[2] && A[3] === real[3]) A[2 + (b() ? 1 : 0)] ^= 1;
    const B = [b(), b(), b(), b()];
    if (B[0] === real[0] && B[1] === real[1]) B[b() ? 1 : 0] ^= 1;
    const other = [A, B].map((t) => t.map(Boolean));
    if (b()) other.reverse();
    this.traits = [0, 1, 2].map((i) => (i === this.real ? real : other.pop()));
  }

  setupNpcs() {
    const seatOf = { uncle: 0, mil: 1, granny: 2, valera: 3, ex: 4, sveta: 5, gena: 6, olya: 8, pasha: 10 };
    this.npcs = CAST.map((c, i) => {
      const n = {
        id: i, ...c, shape: BODY_OF[c.key], w: c.w || 1, x: 0, z: 0, yaw: 0, anim: 'i', q: [], calm: 0,
        sleep: 0, body: null, holders: new Set(), seated: null, gone: false, seen: new Set(), sayT: this.range(3, 14), blind: 0, dirt: 0, fight: null, tumble: false, chairT: 0, kin: this.phys.addKin(),
        drinkT: this.range(12, 26), listen: null, listenAcc: 0, angry: null, path: null, talked: 0, next: 0,
      };
      if (c.key === 'bride') n.home = COUPLE_SEATS.bride;
      else if (c.key.startsWith('groom')) { n.cand = Number(c.key[5]); n.home = SOFA_SEATS[n.cand]; }
      else if (c.key in seatOf) n.home = SEATS[seatOf[c.key]];
      else n.home = c.key === 'photo' ? { x: 7, z: -1.5, yaw: 1.2 } : { x: 3, z: 1.5, yaw: 0 };
      n.x = n.home.x; n.z = n.home.z; n.yaw = n.home.yaw;
      if (c.key !== 'photo' && c.key !== 'dog') n.anim = 's';
      return n;
    });
    this.N = Object.fromEntries(this.npcs.map((n) => [n.key, n]));
    this.cands = [this.N.groom0, this.N.groom1, this.N.groom2];
  }

  addPlayer(id, name, noMic = true, look = this.players.size % CREW.length) {
    const k = this.players.size;
    const p = {
      id, name, noMic, player: true, x: SPAWN.x + (k % 4) * 0.9 - 1, z: SPAWN.z + Math.floor(k / 4) * 0.9, yaw: Math.PI / 2,
      inputs: [], ack: 0, budget: 0, moving: 0, speakT: -9, talkUntil: -9, keys: new Set(), hold: null, item: null, grab: null,
      sleep: 0, body: null, holders: new Set(), lying: false, drops: 0, w: 1, shape: CREW[look].body, look,
      tips: 0, log: {}, sab: false, fired: false, sticker: null, bet: null, gorkoT: 0, cream: 0, sabCd: 12, sabN: 0,
      swing: 0, swingCd: 0, drunk: 0, spikeT: 0, wave: false, ev: [], orders: [], blind: 0, dirt: 0, prop: null, charge: null, pitch: 0, kin: this.phys.addKin(),
      st: { dropped: 0, carried: 0, knocked: 0, friends: 0, drinks: 0, talk: 0, slept: 0, lazy: 0, standin: 0, run: 0 },
    };
    this.players.set(id, p);
    const pool = Object.keys(ORDERS).filter((o) => this.players.size > 1 || o !== 'carried');
    for (let i = 0; i < 2; i++) {
      const o = pool.splice(Math.floor(this.rand() * pool.length), 1)[0];
      p.orders.push({ id: o, v: 0, done: false });
    }
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.release(p);
    if (p.prop) this.dropProp(p.prop);
    if (p.body) this.unbody(p);
    this.phys.dropKin(p.kin);
    this.players.delete(id);
    for (const o of this.players.values()) if (o.sticker === id) o.sticker = null;
    for (const n of this.npcs) { if (n.listen === id) n.listen = null; if (n.angry?.id === id) n.angry = null; if (n.fight?.who === p) n.fight = null; }
  }

  start() {
    // если к старту игроков стало больше одного, у первых в заказах могло не быть переноски – это нормально
    const ps = [...this.players.values()];
    const n = ps.length;
    let on = this.sabMode === 'on' ? n >= 2 : this.sabMode === 'off' ? false : n >= 6 ? this.rand() < 0.8 : n >= 4 ? this.rand() < 0.5 : false;
    if (on) this.pick(ps).sab = true;
    this.diff = n <= 2 ? 0.6 : n <= 5 ? 1 : 1.2;
    this.feed('Банкет начался! Найдите жениха среди трёх Саш и не дайте сорвать свадьбу.', 'big');
  }

  // ---------- события ----------
  emit(e) { this.ev.push(e); }
  say(who, txt, d = 2.6) { this.emit({ e: 'say', i: who.player ? 'p' + who.id : 'n' + who.id, s: txt, d }); }
  feed(s, c = '') { this.emit({ e: 'feed', s, c }); }
  snd(n, o) { this.emit({ e: 'snd', n, x: +o.x.toFixed(1), z: +o.z.toFixed(1) }); }
  tell(p, s, c = '') { p.ev.push({ e: 'feed', s, c }); }
  tip(p, v, why) {
    p.tips += v;
    p.log[why] = (p.log[why] || 0) + v;
    p.ev.push({ e: 'tip', v, why });
  }
  addLove(v) { this.love = clamp(this.love + v, 0, 100); }
  addSus(v) { this.sus = clamp(this.sus + v * (v > 0 ? this.diff || 1 : 1), 0, 100); }

  // ---------- ввод ----------
  input(id, arr) {
    const p = this.players.get(id);
    if (!p || !Array.isArray(arr)) return;
    for (const s of arr) {
      if (p.inputs.length > 40 || !Array.isArray(s)) break;
      const [seq, mx, mz, yaw, run, pitch] = s.map(Number);
      if (![seq, mx, mz, yaw].every(Number.isFinite)) continue;
      p.inputs.push([seq, clamp(mx, -1, 1), clamp(mz, -1, 1), yaw, run ? 1 : 0, clamp(pitch || 0, -1.5, 1.5)]);
    }
  }

  voice(id, on) {
    const p = this.players.get(id);
    if (p && on) p.speakT = this.t;
  }
  speaking(p) { return this.t - p.speakT < 0.45 && !p.body; }

  bet(id, n) {
    const p = this.players.get(id);
    if (!p || this.over || ![0, 1, 2].includes(n)) return;
    if (p.bet?.n === n) return;
    p.bet = { n, tier: this.t < CFG.TOAST[0] ? 0 : this.t < CFG.DANCE[0] ? 1 : 2 };
    this.tell(p, `Тайная ставка принята: ${BOWS[n]} бабочка.`);
  }

  gorko(id) {
    const p = this.players.get(id);
    if (!p || p.body || this.over || this.gorkoCd > 0) return;
    this.gorkoT = CFG.GORKO_TIME;
    this.gorkoCd = CFG.GORKO_CD;
    this.gorkoN++;
    if (this.gorkoN <= 3) this.addLove(3);
    this.feed(`${p.name}: «ГОРЬКО!» Все смотрят на пару ${CFG.GORKO_TIME} секунд!`, 'big');
    this.say(p, 'ГОРЬКО!!!', 2);
    if (!this.chosen || this.chosen.body || this.chosen.gone) this.feed('Горько-то горько, а целовать некого!', 'bad');
    this.snd('gorko', p);
    this.gorkoCount = 0;
    for (const n of this.npcs) if (!n.body && !n.seated && n.key !== 'dog') { n.listen = null; }
  }

  key(id, k, down) {
    const p = this.players.get(id);
    if (!p || this.over) return;
    if (!down) {
      p.keys.delete(k);
      if (p.hold?.k === k) p.hold = null;
      if (k === 'E') p.wave = false;
      if (k === 'M' && p.charge !== null) this.throwProp(p);
      return;
    }
    p.keys.add(k);
    if (k === 'Z') return this.toggleLie(p);
    if (p.body) return;
    if (k === 'Q') {
      if (p.noMic) { p.speakT = this.t + 0.35; }
      this.startTalk(p);
      return;
    }
    const act = this.actions(p).find((a) => a.k === k);
    if (!act) return;
    if (act.need) p.hold = { k, t: 0, need: act.need, fn: act.fn, ok: act.ok, tgt: act.tgt, label: act.l };
    else act.fn();
  }

  // ---------- что игрок может сделать прямо сейчас ----------
  near(p, list, r, ang = 1.05) {
    let best = null, bd = 1e9;
    for (const o of list) {
      if (o === p) continue;
      const d = dist(p, o);
      if (d > r) continue;
      const a = Math.abs(angDiff(yawTo(p.x, p.z, o.x, o.z), p.yaw));
      if (d > 0.7 && a > ang) continue;
      const s = d + a * 0.8;
      if (s < bd) { bd = s; best = o; }
    }
    return best;
  }

  actions(p) {
    const A = [];
    const add = (k, l, fn, o = {}) => { if (!A.some((a) => a.k === k)) A.push({ k, l, fn, ...o }); };
    if (p.body) return A;
    const awake = (o) => !o.gone && !o.body && !o.seated;
    const people = [...this.npcs.filter(awake), ...[...this.players.values()].filter((o) => !o.body)];

    if (p.grab) {
      const b = p.grab.who;
      if (!b.player) {
        const seat = SEATS.find((s) => dist(s, p) < 2.1 && this.seatFree(s, b) && this.chairAt(s));
        if (dist(TAXI, p) < TAXI.r) add('E', 'Отправить домой на такси (−30 чаевых)', () => this.taxi(p, b));
        else if (seat) add('E', 'Усадить за стол, будто живой', () => this.seatBody(b, seat, p));
      }
      add('R', 'Отпустить', () => this.release(p, true));
      add('E', 'Отпустить', () => this.release(p, true));
      return A;
    }

    // предметы в руках и вокруг
    if (p.prop) {
      add('M', 'Кинуть (держать – сильнее)', () => { p.charge = this.t; });
      add('P', 'Положить', () => this.putDown(p));
    } else {
      const q = this.aimProp(p);
      if (q) add('P', `Взять: ${KINDS[q.k].name}`, () => this.takeProp(p, q));
      else if (this.cakeLeft > 0 && Math.hypot(p.x - 8.6, p.z + 7.2) < 1.8) add('P', `Отломить кусок торта (${this.cakeLeft})`, () => this.takeCake(p));
    }

    // спящее тело рядом
    const bodies = [...this.npcs, ...this.players.values()].filter((o) => o.body && o !== p);
    const b = this.nearBody(p, bodies);
    if (b) {
      add('E', `Схватить: ${b.who.name}`, () => this.grabBody(p, b.who, b.part));
      if (p.sab && !p.fired) this.sabAct(p, add, 'Разбудить (держать)', () => { b.who.known = null; b.who.sleep = 0.01; }, b.who, 1.4);
    }
    const seated = this.near(p, this.npcs.filter((n) => n.seated), 1.7);
    if (seated) {
      add('E', 'Махать его рукой (держать)', () => { p.wave = true; });
      add('R', 'Стащить со стула', () => this.unseat(seated, p));
      if (p.sab && !p.fired) this.sabAct(p, add, 'Разбудить (держать)', () => { seated.sleep = 0.01; }, seated, 1.4);
    }

    // обнять сзади
    const v = this.near(p, people.filter((o) => o.key !== 'dog'), 1.25);
    if (v && this.behind(p, v)) {
      add('F', `Обнять сзади (держать): ${v.name}`, () => this.knock(v, p, 'hug'), {
        need: CFG.HUG_TIME, tgt: v, ok: () => dist(p, v) < 1.5 && !v.body && !v.gone,
      });
    }
    if (p.item === 'tray') add('M', 'Ударить подносом', () => this.swing(p));

    const cand = this.near(p, this.cands.filter(awake), 1.8);
    if (cand && !this.dance.done) {
      if (this.chosen !== cand) add('E', `Надеть бутоньерку: этот – жених (${BOWS[cand.cand]} бабочка)`, () => this.choose(p, cand));
      TRAITS.forEach((tr, i) => add(String(i + 1), tr.act, () => this.testTrait(p, cand, i)));
    }

    const dog = this.near(p, [this.N.dog], 1.6);
    if (dog && dog.calm <= 0) add('E', 'Почесать пёсика (держать)', () => { dog.calm = 30; dog.q = []; dog.anim = 'i'; this.say(dog, this.pick(L.dogOk)); this.reward(p, dog); }, { need: 2, tgt: dog, ok: () => dist(p, dog) < 2 });

    if (dist(p, SHELF) < 1.7) {
      if (p.item !== 'tray') add('E', 'Взять поднос', () => { if (p.prop) this.putDown(p); p.item = 'tray'; this.snd('pick', p); });
      if (p.item !== 'drops') add('R', 'Взять сонные капли (3)', () => { if (p.prop) this.putDown(p); p.item = 'drops'; p.drops = 3; this.snd('pick', p); });
    }
    if (dist(p, DJ) < 1.7) {
      add('E', this.musicCd > 0 ? `Музыка отдыхает: ${Math.ceil(this.musicCd)} с` : 'Музыку на полную (12 с)', () => this.loudMusic(p));
    }
    const spot = DRINK_SPOTS.find((d) => dist(d, p) < d.reach && Math.abs(angDiff(yawTo(p.x, p.z, d.x, d.z), p.yaw)) < 0.9);
    if (spot) {
      if (p.item === 'drops' && p.drops > 0) add('E', `Капнуть в бокал (${p.drops})`, () => this.spike(p, spot));
      add(p.item === 'drops' ? 'R' : 'E', 'Выпить', () => this.drink(p, spot));
      if (p.sab && !p.fired) this.sabAct(p, add, 'Капнуть не в тот бокал', () => { this.spiked[spot.id]++; }, spot, 0.8);
    }
    const mil = this.near(p, [this.N.mil].filter(awake), 2);
    if (mil && p.sab && !p.fired) this.sabAct(p, add, 'Шепнуть тёще, где тела', () => this.snitch(mil), mil, 1);

    const pal = this.near(p, [...this.players.values()], 1.8);
    if (pal && p.sticker !== pal.id) add('V', `Наклейка «ЭТО ОН» на спину: ${pal.name}`, () => this.stick(p, pal));
    return A;
  }

  /** Предмет, на который игрок смотрит. */
  aimProp(p) {
    const [fx, fz] = forward(p.yaw);
    const c = Math.cos(p.pitch), dx = fx * c, dy = Math.sin(p.pitch), dz = fz * c;
    let best = null, bs = 1e9;
    for (const q of this.props.values()) {
      if (q.held) continue;
      const t = q.b.translation();
      const x = t.x - p.x, y = t.y - 1.6, z = t.z - p.z;
      const h = Math.hypot(x, z);
      if (h > 1.9) continue;
      if (q.seat !== undefined && this.npcs.some((n) => n.seated?.i === q.seat)) continue;
      const l = Math.hypot(x, y, z) || 1;
      const a = Math.acos(clamp((x * dx + y * dy + z * dz) / l, -1, 1));
      const s = a + h * 0.12;
      if (a < 0.5 && s < bs) { bs = s; best = q; }
    }
    return best;
  }
  takeProp(p, q) {
    if (q.held || q.dead) return;
    if (p.item === 'tray') p.item = null;
    q.held = p; q.thrown = null; p.prop = q; p.item = q.k;
    q.b.setEnabled(false);
    this.snd('pick', p);
    // выдернули стул из-под сидящего
    if (q.seat !== undefined) {
      const n = this.npcs.find((o) => !o.body && !o.gone && !o.seated && o.anim.startsWith('s') && o.anim !== 'sing' && o.home === SEATS[q.seat] && dist(o, o.home) < 0.3);
      if (n) { this.tumble(n, p, 0, 0); this.feed(`${p.name} выдёргивает стул! ${n.name} на полу.`); }
    }
  }
  takeCake(p) {
    this.cakeLeft--;
    const q = this.addProp('cake', p.x, 1.2, p.z);
    this.takeProp(p, q);
    if (this.cakeLeft === 0) { this.addLove(-6); this.feed('Торт кончился. Невеста это заметила.', 'bad'); }
  }
  letGo(p) {
    const q = p.prop;
    p.prop = null; p.item = null; p.charge = null;
    q.held = null;
    q.b.setEnabled(true);
    const [fx, fz] = forward(p.yaw);
    q.b.setTranslation({ x: p.x + fx * 0.45, y: q.k === 'chair' ? 1.1 : 1.35, z: p.z + fz * 0.45 }, true);
    q.b.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true);
    return q;
  }
  putDown(p) {
    const q = this.letGo(p);
    const [fx, fz] = forward(p.yaw);
    q.b.setLinvel({ x: fx, y: 0, z: fz }, true); q.b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (q.k === 'chair') {
      const s = SEATS.find((o) => dist(o, p) < 1.6 && !this.chairAt(o));
      if (s) this.resetChair(q, s); else q.b.setTranslation({ x: p.x + fx * 0.7, y: 0.5, z: p.z + fz * 0.7 }, true);
    }
  }
  resetChair(q, s) {
    q.seat = s.i;
    q.b.setTranslation({ x: s.x, y: 0.47, z: s.z }, true);
    q.b.setRotation({ x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) }, true);
    q.b.setLinvel({ x: 0, y: 0, z: 0 }, true); q.b.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  chairAt(s) {
    return this.chairs.find((q) => { if (q.held) return false; const t = q.b.translation(); return Math.hypot(t.x - s.x, t.z - s.z) < 0.55 && t.y < 0.7 && t.y > 0.3; });
  }
  throwProp(p) {
    if (!p.prop) { p.charge = null; return; }
    const f = 0.35 + 0.65 * clamp((this.t - p.charge) / CFG.CHARGE, 0, 1);
    const q = this.letGo(p);
    const v = KINDS[q.k].v * f, up = p.pitch + 0.12;
    const [fx, fz] = forward(p.yaw), c = Math.cos(up);
    this.launch(q, p, fx * c * v, Math.sin(up) * v, fz * c * v);
    p.swing = 0.3; p.st.thrown = (p.st.thrown || 0) + 1;
  }
  launch(q, by, vx, vy, vz) {
    q.b.setLinvel({ x: vx, y: vy, z: vz }, true);
    const r = () => (this.rand() - 0.5) * 14;
    q.b.setAngvel({ x: r(), y: r(), z: r() }, true);
    q.thrown = by; q.thrownT = this.t; q.lp = null;
    this.snd('swing', by);
  }

  /** Сбить с ног: полежит пару секунд и встанет. */
  tumble(v, by, px, pz) {
    if (v.body || v.gone || v.seated || v.key === 'dog') return;
    if (v.player) { this.sleepNow(v, px, pz); v.sleep = 3.5; return; }
    this.sleepNow(v, px, pz, null);
    v.sleep = CFG.TUMBLE; v.tumble = true; v.grudge = by && by !== v ? by : null;
    this.say(v, this.pick(L.tumble));
  }

  /** Летящий предмет попал в человека. */
  propHit(q, o, speed) {
    const by = q.thrown, K = KINDS[q.k], vel = q.b.linvel();
    const l = Math.hypot(vel.x, vel.z) || 1, px = (vel.x / l) * 2.6, pz = (vel.z / l) * 2.6;
    q.thrown = null;
    if (by?.player && !o.player) by.st.hits = (by.st.hits || 0) + 1;
    if (o.player && by !== o) o.st.hit = (o.st.hit || 0) + 1;
    const sacred = o.key && UNTOUCH.has(o.key);
    if (K.heavy) {
      this.snd('bonk', o);
      if (sacred) { this.addSus(18); this.addLove(-5); this.say(o, this.pick(L.untouch)); }
      else if (speed > CFG.HARD_HIT && by?.player && !o.player) this.knock(o, by, 'throw', px, pz);
      else this.tumble(o, by, px, pz);
    } else if (q.k === 'cake') {
      o.blind = o.player ? CFG.BLIND * 0.6 : CFG.BLIND; o.dirt = 1;
      if (!o.player) { this.say(o, this.pick(L.cake)); o.listen = null; o.angry = null; o.q = []; }
      if (sacred) this.addLove(-4);
    } else if (K.fruit) {
      if (q.k === 'tomato') o.dirt = 2;
      if (o.player) o.splat = 1.5;
      else if (o.key !== 'dog' && !sacred && by) this.startFight(o, by);
      else if (o.key === 'dog' && q.k === 'chicken') { o.calm = 45; o.q = [{ wait: 6 }]; this.say(o, '*счастливо ест курицу*'); if (by?.player) this.reward(by, o); this.dropProp(q); return; }
      else if (sacred) { this.addLove(-2); this.say(o, this.pick(L.untouch)); }
    } else { this.snd('bonk', o); if (!o.player) { this.say(o, this.pick(L.bonk)); o.grabbed = 1.5; } }
    if (!o.player) this.addLove(-0.7);
    if (K.splat) { this.splat(q); return; }
    q.b.setLinvel({ x: -vel.x * 0.2, y: 1.2, z: -vel.z * 0.2 }, true);
  }
  splat(q) {
    const t = q.b.translation();
    this.emit({ e: 'splat', k: q.k, x: +t.x.toFixed(2), y: +t.y.toFixed(2), z: +t.z.toFixed(2) });
    this.dropProp(q);
  }

  // Гость кидается едой в ответ
  startFight(n, who) {
    if (n === who || n.fight || this.npcs.filter((o) => o.fight).length >= CFG.MAX_FIGHTERS) { this.say(n, this.pick(L.fruit)); return; }
    n.fight = { who, n: 2 + Math.floor(this.rand() * 2), cd: 0.9, t: 9 };
    n.q = []; n.path = null; n.listen = null;
    this.say(n, this.pick(L.fruit));
    if (this.npcs.filter((o) => o.fight).length === 3) this.feed('ПОТАСОВКА ЕДОЙ! Гости заняты, самое время выносить тела.', 'big');
  }
  stepFight(n, dt) {
    const f = n.fight, w = f.who;
    f.t -= dt; f.cd -= dt;
    if (w.gone || f.t <= 0 || f.n <= 0 || (w.player && !this.players.has(w.id))) { n.fight = null; n.q = []; return; }
    this.face(n, w.x, w.z, dt * 2);
    const d = dist(n, w);
    if (d > 9 || !canSee(n.x, n.z, w.x, w.z, this.open)) { this.goto(n, w.x, w.z, 2.6, dt, 2); return; }
    n.anim = f.cd < 0.35 ? 'th' : 'i';
    if (f.cd > 0) return;
    f.cd = this.range(1.1, 1.8); f.n--;
    if (this.props.size > 70) return;
    const k = this.pick(['tomato', 'apple', 'orange', 'tomato', 'cake']);
    const [fx, fz] = forward(n.yaw);
    const q = this.addProp(k, n.x + fx * 0.45, 1.45, n.z + fz * 0.45);
    q.litter = this.t + 30;
    const v = 10, T = Math.max(0.15, d / v), e = 0.13 * d * 0.5;
    const ty = w.body ? 0.3 : 1.35;
    this.launch(q, n, (w.x - n.x) / T + (this.rand() - 0.5) * e * 2, (ty - 1.45) / T + 4.9 * T, (w.z - n.z) / T + (this.rand() - 0.5) * e * 2);
  }

  stepProps(dt) {
    for (const q of [...this.props.values()]) {
      if (q.held) continue;
      const t = q.b.translation();
      if (t.y < -1 || Math.abs(t.x) > 45 || Math.abs(t.z) > 30) {
        if (q.k === 'chair') this.resetChair(q, SEATS[q.seat]); else this.dropProp(q);
        continue;
      }
      if (q.litter && this.t > q.litter) { this.dropProp(q); continue; }
      if (!q.thrown) continue;
      const v = q.b.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      const r = 0.36 + (KINDS[q.k].r || 0.16);
      const a = q.lp || [t.x, t.y, t.z];
      let hit = null;
      for (let i = 1; i <= 3 && !hit; i++) {
        const x = a[0] + ((t.x - a[0]) * i) / 3, y = a[1] + ((t.y - a[1]) * i) / 3, z = a[2] + ((t.z - a[2]) * i) / 3;
        for (const o of [...this.npcs, ...this.players.values()]) {
          if (o.body || o.gone || o.seated || (o === q.thrown && this.t - q.thrownT < 0.5)) continue;
          const B = SHAPES[o.shape], top = !B ? 0.8 : 0.15 + (o.anim?.startsWith('s') && o.anim !== 'sing' ? B.h - B.hip + 0.5 + B.seat : B.h);
          if (y < top && y > 0.05 && Math.hypot(o.x - x, o.z - z) < r) { hit = o; break; }
        }
      }
      if (hit && sp > 2.2) { this.propHit(q, hit, sp); continue; }
      if (hit) { q.thrown = null; continue; }
      // мягкое размазывается о стены, пол и тела
      if (q.lv && this.t - q.thrownT > 0.05 && Math.hypot(v.x - q.lv[0], v.y - q.lv[1], v.z - q.lv[2]) > 3) {
        if (KINDS[q.k].splat) { this.splat(q); continue; }
        this.snd(KINDS[q.k].heavy ? 'crash' : 'thud', { x: t.x, z: t.z });
        if (KINDS[q.k].heavy && sp > 1 && !q.loud) { q.loud = true; this.noise({ x: t.x, z: t.z }, 6); }
      }
      q.lp = [t.x, t.y, t.z]; q.lv = [v.x, v.y, v.z];
      if (this.t - q.thrownT > 0.3 && sp < 0.6) { q.thrown = null; q.lv = null; q.loud = false; }
    }
    // еду подносят снова
    FOOD_SPOTS.forEach((f, i) => {
      const q = this.foodAt[i];
      const ok = q && !q.dead && !q.held && Math.hypot(q.b.translation().x - f.x, q.b.translation().z - f.z) < 0.9 && q.b.translation().y > 0.5;
      if (ok) { this.foodT[i] = 0; return; }
      this.foodT[i] += dt;
      if (this.foodT[i] > CFG.FOOD_RESPAWN && this.props.size < 60) {
        if (q && !q.dead) { q.litter = this.t + 25; delete q.spot; }
        this.foodAt[i] = this.addProp(f.k, f.x, f.y, f.z, i, { spot: i });
        this.foodT[i] = 0;
      }
    });
  }

  behind(p, v) { return Math.abs(angDiff(yawTo(v.x, v.z, p.x, p.z), v.yaw)) > 1.75; }

  nearBody(p, list) {
    let best = null, bd = 1.9;
    for (const who of list) {
      who.body.forEach((b, i) => {
        if ([...who.holders].some((h) => h.grab?.part === i)) return;
        const q = b.translation();
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        const a = Math.abs(angDiff(yawTo(p.x, p.z, q.x, q.z), p.yaw));
        if (d > 0.6 && a > 1.1) return;
        // удобнее брать за руки, ноги и туловище, чем за голову
        const s = d + (i === 1 ? 0.4 : 0) + a * 0.2;
        if (d < 1.7 && s < bd) { bd = s; best = { who, part: i }; }
      });
    }
    return best;
  }

  seatFree(s, b) {
    return !this.npcs.some((n) => n !== b && !n.gone && (n.seated === s || (!n.body && !n.seated && n.home === s && dist(n, s) < 0.8)));
  }

  // ---------- действия ----------
  release(p, drop = false) {
    if (!p.grab) return;
    const b = p.grab.who;
    b.holders.delete(p);
    p.grab = null;
    if (!drop) return;
    p.st.dropped++;
    if (!b.player && b.body && !b.hidden && b.holders.size === 0 && (inRect(COLD, b.x, b.z) || inRect(CLOAK, b.x, b.z))) {
      b.hidden = true;
      for (const id of b.carriers) { const q = this.players.get(id); if (q) this.tip(q, CFG.TIPS.hide, 'Тело спрятано'); }
      this.tell(p, `${b.name}: тело спрятано. Пока спит.`);
    }
  }

  grabBody(p, who, part) {
    if (!who.body || p.grab) return;
    if (p.prop) this.putDown(p);
    if (p.item === 'tray') p.item = null; // руки заняты
    p.grab = { who, part };
    who.holders.add(p);
    who.carriers?.add(p.id);
    this.snd('grab', p);
  }

  taxi(p, b) {
    const name = b.name;
    const hs = [...b.holders];
    this.unbody(b);
    b.gone = true; b.sleep = 0;
    hs.forEach((h) => { h.grab = null; });
    this.tip(p, CFG.TIPS.taxi, 'Такси');
    this.snd('car', TAXI);
    this.feed(`${name} уезжает домой на такси.`);
  }

  seatBody(b, seat, p) {
    [...b.holders].forEach((h) => { h.grab = null; });
    this.unbody(b);
    b.seated = seat; b.x = seat.x; b.z = seat.z; b.yaw = seat.yaw; b.anim = 'S';
    b.askT = this.range(9, 16); b.ask = null;
    this.snd('sit', b);
    this.feed(`${b.name} «отдыхает» за столом. Если спросят – отвечайте за него голосом!`);
    if (p) p.st.puppet = (p.st.puppet || 0) + 1;
  }

  unseat(n, p) {
    if (!n.seated) return;
    n.seated = null; n.ask = null;
    this.embody(n, 0, 0);
    if (p) { const b = this.nearBody(p, [n]); if (b) this.grabBody(p, n, b.part); }
  }

  embody(o, px, pz) {
    o.body = this.phys.spawn(o.x, o.z, o.yaw, { shape: o.shape, px, pz });
    o.holders = new Set(); o.carriers = new Set(); o.hidden = false;
    o.sleepId = this.sleepId++;
  }
  unbody(o) {
    if (o.body) this.phys.remove(o.body);
    o.body = null;
    [...o.holders].forEach((h) => { h.grab = null; });
    o.holders.clear();
  }

  toggleLie(p) {
    if (p.body) { if (p.lying) p.sleep = 0; return; }
    p.lying = true; p.sleep = 40;
    this.release(p);
    if (p.prop) this.putDown(p);
    this.embody(p, ...forward(p.yaw).map((v) => v * 0.8));
    this.say(p, '*прикинулся спящим*', 1.5);
  }

  swing(p) {
    if (p.swingCd > 0 || p.item !== 'tray') return;
    p.swingCd = 0.9; p.swing = 0.35;
    const v = this.near(p, [...this.npcs.filter((n) => !n.gone && !n.body && !n.seated), ...[...this.players.values()].filter((o) => !o.body)], 1.75, 0.95);
    if (!v) { this.snd('swing', p); return; }
    this.snd('clang', p);
    this.knock(v, p, 'tray');
  }

  knock(v, p, how, px = 0, pz = 0) {
    if (v.body || v.gone || v.seated) return;
    if (v.key && UNTOUCH.has(v.key)) {
      this.addSus(how === 'tray' ? 40 : 20);
      this.addLove(v.key === 'bride' ? -15 : -5);
      this.say(v, this.pick(L.untouch));
      this.feed(`${p.name} поднимает руку на святое: ${v.name}!`, 'bad');
      return;
    }
    // кто это видел
    if (!v.player || how === 'tray') {
      let saw = 0;
      for (const n of this.npcs) {
        if (n === v || !this.watchful(n)) continue;
        if (this.sees(n, p.x, p.z) && dist(n, p) < CFG.SEE_DIST) {
          saw += v.player ? 3 : CFG.WITNESS;
          if (saw <= CFG.WITNESS * 2) this.say(n, this.pick(L.hit));
        }
      }
      if (saw) this.addSus(Math.min(saw, CFG.WITNESS_MAX));
    }
    const front = how === 'tray' && !this.behind(p, v);
    const [fx, fz] = forward(p.yaw);
    const f = how === 'tray' ? 3.2 : 0.4;
    if (how === 'throw') this.sleepNow(v, px, pz, null);
    else this.sleepNow(v, fx * f, fz * f, front ? p.id : null);
    if (how === 'tray') this.noise(p, CFG.TRAY_NOISE);
    if (v.player) { p.st.friends++; this.feed(`${p.name} вырубает своего: ${v.name}!`, 'bad'); }
    else {
      p.st.knocked++;
      if (this.gorkoT > 0) this.order(p, 'gorko', 1);
    }
  }

  sleepNow(v, px = 0, pz = 0, known = null) {
    if (v.player) { this.release(v); if (v.prop) this.putDown(v); v.item = v.item === 'tray' ? null : v.item; v.hold = null; v.lying = false; v.sleep = CFG.PLAYER_SLEEP; v.st.slept++; }
    else { v.sleep = CFG.SLEEP; v.known = known; v.q = []; v.path = null; v.listen = null; v.angry = null; v.fight = null; v.tumble = false; }
    this.embody(v, px, pz);
    this.snd('fall', v);
  }

  noise(o, r) {
    if (this.musicT > 0 || this.gorkoT > 0) return 0;
    let heard = 0;
    for (const n of this.npcs) {
      if (!this.watchful(n) || dist(n, o) > r) continue;
      heard++;
      if (heard <= 3) {
        if (heard === 1) this.say(n, this.pick(L.noise));
        n.q = [{ go: [o.x + this.range(-1, 1), o.z + this.range(-1, 1)], sp: 1.9 }, { wait: 4, face: [o.x, o.z] }];
      }
    }
    if (heard) this.addSus(5);
    return heard;
  }

  /** «Горько!»: жених бежит к невесте, и только рядом они целуются. */
  stepKiss(n, dt) {
    const b = this.N.bride, c = this.chosen, up = (o) => o && !o.body && !o.gone && !o.seated;
    const o = n === b ? c : b;
    if (!up(o)) { n.anim = 'k'; return; } // целует воздух
    const d = dist(n, o);
    if (n === c && d > 1.7) { this.goto(n, o.x, o.z, 3.4, dt, 1.6); return; }
    n.path = null;
    if (n === c && d > 0.6) { const k = Math.min(1, ((d - 0.6) / d), (1.8 * dt) / d); n.x += (o.x - n.x) * k; n.z += (o.z - n.z) * k; }
    this.face(n, o.x, o.z, dt);
    n.anim = d < 1.7 ? 'k' : 'i';
  }
  /** Встал из-за стола: шаг вбок, чтобы не стоять сквозь стул. */
  stepAside(n) {
    const c = Math.cos(n.home.yaw), s = Math.sin(n.home.yaw);
    for (const d of [0.62, -0.62]) {
      const x = n.home.x + c * d + s * 0.15, z = n.home.z - s * d + c * 0.15;
      if (isFree(x, z, 0.25)) { n.x = x; n.z = z; return; }
    }
  }
  watchful(n) {
    if (this.t < (n.groggy || 0)) return false; // только проснулся и ничего не соображает
    return !n.gone && !n.body && !n.seated && !n.listen && !n.fight && !(n.blind > 0) && this.gorkoT <= 0 && !(n.grabbed > 0)
      && (COUNTED.has(n.key) || (n.cand !== undefined && n !== this.chosen && !n.sofa));
  }
  sees(n, x, z) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d > 1.2 && Math.abs(angDiff(yawTo(n.x, n.z, x, z), n.yaw)) > CFG.SEE_FOV) return false;
    return canSee(n.x, n.z, x, z, this.open);
  }

  choose(p, c) {
    const prev = this.chosen;
    this.chosen = c;
    c.home = COUPLE_SEATS.groom; c.q = [];
    if (prev && prev !== c) { prev.home = SOFA_SEATS[prev.cand]; prev.q = []; this.say(prev, 'Э! А я?!'); }
    this.say(c, this.pick(L.chosen));
    this.snd('ding', c);
    this.feed(`${p.name} назначает женихом Сашу: ${BOWS[c.cand]} бабочка. Наверное, это он.`);
  }

  testTrait(p, c, i) {
    if (c.testCd > this.t) return;
    c.testCd = this.t + 1.2;
    const yes = this.traits[c.cand][i];
    this.say(c, yes ? TRAITS[i].ryes : TRAITS[i].rno, 4);
    this.snd(['giggle', 'splat', yes ? 'sneeze' : 'munch', 'hm'][i], c);
    c.react = { a: i === 0 && yes ? 'lol' : i === 1 ? (yes ? 'cl' : 'cr') : i === 2 && yes ? 'sn' : 't', t: 1.2 };
  }

  loudMusic(p) {
    if (this.musicCd > 0) return;
    this.musicT = CFG.MUSIC_TIME; this.musicCd = CFG.MUSIC_TIME + CFG.MUSIC_CD;
    this.feed(`${p.name} врубает музыку. ${CFG.MUSIC_TIME} секунд никто не услышит звона.`);
    this.snd('music', DJ);
  }

  spike(p, spot) {
    if (p.drops <= 0) return;
    p.drops--; this.spiked[spot.id]++;
    if (p.drops === 0) p.item = null;
    this.snd('drip', spot);
    this.tell(p, 'Капли в бокале. Кто-нибудь его выпьет. Главное, не вы.');
  }

  drink(p, spot) {
    if (p.drinkCd > this.t) return;
    p.drinkCd = this.t + 1.5;
    p.drunk = Math.min(p.drunk + 14, 40); p.st.drinks++;
    this.snd('gulp', p);
    this.order(p, 'drink', 1);
    if (this.spiked[spot.id] > 0) { this.spiked[spot.id]--; p.spikeT = CFG.DROPS_DELAY * 0.6; }
  }

  sabAct(p, add, label, fn, tgt, need) {
    if (p.sabCd > 0) return add('X', `Пакость готовится: ${Math.ceil(p.sabCd)} с`, () => {});
    add('X', 'ПАКОСТЬ. ' + label, () => {
      fn();
      p.sabCd = CFG.SAB_CD; p.cream = 22; p.sabN++;
      this.sabLog.push(label.replace(' (держать)', ''));
      if (p.sabN <= CFG.SAB_MAX) this.tip(p, CFG.TIPS.sabotage, 'Пакость');
      this.tell(p, 'Сделано. Но перчатки 20 секунд будут в креме!', 'bad');
    }, { need, tgt, ok: () => dist(p, tgt) < 2.6 });
  }

  snitch(mil) {
    const b = this.npcs.filter((n) => n.body).sort((a, c) => dist(a, mil) - dist(c, mil))[0];
    const at = b ? [b.x, b.z] : [COLD[0] + 2, COLD[1] + 2];
    mil.calm = 0;
    mil.q = [{ go: at, sp: 2.3 }, { wait: 6, face: at }];
    this.say(mil, 'Что-о?! Где?!');
  }

  stick(p, pal) {
    p.sticker = pal.id;
    this.tell(p, `Вы наклеили «ЭТО ОН» на спину. ${pal.name} не знает.`);
    const c = [...this.players.values()].filter((o) => o.sticker === pal.id);
    if (c.length > this.players.size / 2 && !pal.fired) {
      pal.fired = true;
      this.release(pal);
      if (pal.sab) {
        this.tip(pal, CFG.TIPS.sabFired, 'Увольнение');
        c.forEach((o) => this.tip(o, CFG.TIPS.stickRight, 'Вредитель пойман'));
        this.feed(`Увольнение: ${pal.name}! Это БЫЛ вредитель. Дальше – в костюме лебедя.`, 'big');
      } else {
        this.addLove(-15);
        c.forEach((o) => this.tip(o, CFG.TIPS.stickWrong, 'Уволен честный'));
        this.feed(`Увольнение: ${pal.name}! Но это был ЧЕСТНЫЙ сотрудник. Теперь по залу ходит обиженный лебедь.`, 'bad');
      }
      this.snd('fail', pal);
    }
  }

  order(p, id, v, set = false) {
    const o = p.orders.find((q) => q.id === id && !q.done);
    if (!o) return;
    o.v = set ? v : o.v + v;
    if (o.v >= ORDERS[id].need - 1e-6) {
      o.done = true; o.v = ORDERS[id].need;
      this.tip(p, ORDERS[id].pay, 'Тайный заказ');
      p.ev.push({ e: 'order', s: ORDERS[id].txt });
    }
  }

  reward(p, n) {
    if (n.paid > this.t) return;
    n.paid = this.t + 40;
    this.tip(p, CFG.TIPS.calm, 'Мирно и без подноса');
  }

  startTalk(p) {
    const n = this.near(p, this.npcs.filter((q) => !q.gone && !q.body && !q.seated && !['dog', 'bride'].includes(q.key)), 2.7, 0.9);
    if (!n || n.angry) return;
    if (p.noMic) p.talkUntil = this.t + 1.3;
    if (n.listen === p.id) return;
    if (n.listen) return;
    n.listen = p.id; n.listenAcc = 0; n.gapT = 0;
  }

  // ---------- шаг симуляции ----------
  step(dt = CFG.TICK) {
    if (this.over) return;
    this.t += dt;
    this.gorkoCd = Math.max(0, this.gorkoCd - dt);
    this.musicCd = Math.max(0, this.musicCd - dt);
    this.musicT = Math.max(0, this.musicT - dt);
    if (this.gorkoT > 0) {
      this.gorkoT -= dt;
      const c = Math.floor(CFG.GORKO_TIME - this.gorkoT);
      if (c > this.gorkoCount && c <= 10) {
        this.gorkoCount = c;
        const w = ['РАЗ!', 'ДВА!', 'ТРИ!', 'ЧЕТЫРЕ!', 'ПЯТЬ!', 'ШЕСТЬ!', 'СЕМЬ!', 'ВОСЕМЬ!', 'ДЕВЯТЬ!', 'ДЕСЯТЬ!'][c - 1];
        this.emit({ e: 'count', s: w });
        const g = this.npcs.filter((n) => COUNTED.has(n.key) && !n.body && !n.gone && !n.seated);
        if (g.length) this.say(this.pick(g), w, 0.9);
      }
    }
    const open = TRAIT_OPEN.filter((t) => this.t >= t).length;
    if (open > this.traitsOpen) { this.traitsOpen = open; this.feed('В анкете проступила новая строка о женихе! (Tab)', 'big'); }

    for (const p of this.players.values()) this.stepPlayer(p, dt);
    this.stepDoors();
    for (const n of this.npcs) {
      const sat = n.anim === 's' || n.anim === 'sc';
      this.stepNpc(n, dt);
      if (sat && n.anim !== 's' && n.anim !== 'sc' && n.anim !== 'h' && !n.body && !n.gone && n.home?.table && dist(n, n.home) < 0.3) this.stepAside(n);
    }
    this.stepBodies(dt);
    for (const o of [...this.npcs, ...this.players.values()]) this.phys.moveKin(o.kin, o.x, o.z, !o.body && !o.gone && !o.seated, !!(o.player && o.runT > 0));
    this.kins = [...this.npcs, ...this.players.values()].map((o) => o.kin);
    this.phys.step(this.kins);
    this.stepProps(dt);
    this.stepEyes(dt);
    this.stepSchedule(dt);
    if (this.sus >= 100) this.finish('police');
    else if (this.love <= 0) this.finish('love');
    else if (this.t >= CFG.DURATION) this.finish('time');
  }

  speedOf(p, run) {
    if (p.body) return 0;
    if (p.hold && p.hold.k === 'F') return 1.2;
    if (p.grab) {
      const w = p.grab.who.w === 3 ? 3 : 1;
      const n = p.grab.who.holders.size;
      const f = CFG.CARRY[w][Math.min(n, 3) - 1];
      return CFG.WALK * f * (run && n > 1 ? CFG.RUN_CARRY : 1);
    }
    if (p.prop && KINDS[p.prop.k].heavy) return CFG.WALK * (run ? 1.05 : 0.9);
    return (run ? CFG.RUN : CFG.WALK) * (p.fired ? 0.92 : 1);
  }

  stepPlayer(p, dt) {
    p.budget = Math.min(p.budget + dt, 0.35);
    p.moving = Math.max(0, p.moving - dt);
    p.runT = Math.max(0, (p.runT || 0) - dt);
    while (p.inputs.length && p.budget > 0) {
      const [seq, mx, mz, yaw, run, pitch] = p.inputs.shift();
      p.pitch = pitch;
      p.budget -= CFG.TICK;
      p.ack = seq;
      if (p.body) continue;
      p.yaw = yaw;
      const x = p.x, z = p.z;
      moveStep(p, mx, mz, this.speedOf(p, run), CFG.TICK);
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > 0.005) { p.moving = 0.12; if (run) { p.runT = 0.12; p.st.run += d; } }
      if (p.grab) p.st.carried += d;
    }
    p.blind = Math.max(0, p.blind - dt); p.splat = Math.max(0, (p.splat || 0) - dt); if (!p.blind && !p.splat) p.dirt = 0;
    p.swing = Math.max(0, p.swing - dt); p.swingCd = Math.max(0, p.swingCd - dt);
    p.drunk = Math.max(0, p.drunk - dt); p.cream = Math.max(0, p.cream - dt); p.sabCd = Math.max(0, p.sabCd - dt);
    if (p.spikeT > 0) { p.spikeT -= dt; if (p.spikeT <= 0 && !p.body) { this.feed(`${p.name} пьёт не тот бокал…`, 'bad'); this.sleepNow(p); } }
    if (p.hold) {
      const h = p.hold;
      if (p.body || !h.ok?.()) p.hold = null;
      else {
        if (h.k === 'F') { h.tgt.grabbed = 0.2; }
        h.t += dt;
        if (h.t >= h.need) { p.hold = null; h.fn(); }
      }
    }
    if (this.speaking(p)) p.st.talk += dt;
    if (!p.moving && !p.body) p.st.lazy += dt;

    // тайные заказы, которые копятся временем
    if (!p.body) {
      if (dist(p, MIC) < 1.4) p.micT = (p.micT || 0) + dt; else p.micT = 0;
      this.order(p, 'stage', p.micT, true);
      const g = this.N.granny;
      if (!g.gone && dist(p, g) < 1.9) this.order(p, 'granny', dt);
      if (p.grab && !p.grab.who.player && dist(p.grab.who, DANCE) < DANCE.r) this.order(p, 'slow', dt);
      if (p.grab && !p.grab.who.player) {
        const inside = p.x < 12;
        if (p.wasIn && !inside && p.z > 3.6) this.order(p, 'main', 1);
        p.wasIn = inside;
      } else p.wasIn = false;
    }
  }

  stepDoors() {
    this.open.clear();
    const near = (o, d) => Math.hypot(o.x - d.x, o.z - d.z) < 1.35;
    for (const d of DOORS) {
      if ([...this.players.values()].some((o) => near(o, d)) || this.npcs.some((o) => !o.gone && near(o, d))) this.open.add(d.id);
    }
  }

  stepBodies(dt) {
    for (const p of this.players.values()) {
      if (!p.grab) continue;
      const b = p.grab.who;
      if (!b.body) { p.grab = null; continue; }
      const part = b.body[p.grab.part];
      const [fx, fz] = forward(p.yaw);
      const heavy = b.w === 3 && b.holders.size < 2;
      const hand = { x: p.x + fx * 0.55, y: heavy ? 0.55 : 0.95, z: p.z + fz * 0.55 };
      pull(part, hand.x, hand.y, hand.z);
      tether(b.body, p.grab.part, hand);
      const q = part.translation();
      if (Math.hypot(q.x - p.x, q.z - p.z) > 1.9) { p.slip = (p.slip || 0) + dt; if (p.slip > 0.5) { this.release(p); this.tell(p, 'Выскользнул!'); p.st.dropped++; } }
      else p.slip = 0;
    }
    for (const o of [...this.npcs, ...this.players.values()]) {
      if (!o.body) continue;
      const t = o.body[0].translation();
      if (t.y < -1 || Math.abs(t.x) > 40) { this.unbody(o); [o.x, o.z] = nearest(o.x, o.z); this.embody(o, 0, 0); continue; }
      const moved = Math.hypot(t.x - o.x, t.z - o.z);
      if (o.player && o.holders.size && moved < 0.5) this.order(o, 'carried', moved);
      o.x = t.x; o.z = t.z;
      if (o.player) {
        o.sleep -= dt;
        if (o.sleep <= 0) { [o.x, o.z] = nearest(o.x, o.z); this.unbody(o); o.lying = false; }
      }
    }
  }

  // Замечают ли гости лежащих
  stepEyes(dt) {
    this.seeT -= dt;
    if (this.seeT > 0) return;
    const D = 0.25;
    this.seeT = D;
    let hot = false;
    const inZone = (b) => (this.t >= CFG.PHOTO[0] && !this.photoDone && inRect(PHOTO_ZONE, b.x, b.z) && b.holders.size > 0)
      || (this.t >= CFG.DANCE[0] && !this.dance.done && b === this.chosen && dist(b, DANCE) < DANCE.r + 0.6);
    const watchers = this.npcs.filter((n) => this.watchful(n));
    for (const b of [...this.npcs, ...this.players.values()]) {
      if (!b.body || b.tumble || inZone(b)) continue;
      let vis = false;
      for (const n of watchers) {
        if (n === b || dist(n, b) > CFG.SEE_DIST || !this.sees(n, b.x, b.z)) continue;
        vis = true;
        if (n.seen.has(b.sleepId)) continue;
        n.seen.add(b.sleepId);
        const mil = n.key === 'mil';
        // куча тел с одного взгляда: полный испуг только от первого
        const again = this.t - (n.gaspT ?? -99) < 6;
        n.gaspT = this.t;
        this.addSus(b.player || again ? 3 : mil ? CFG.SEE_FIRST_MIL : CFG.SEE_FIRST);
        if (again) continue;
        this.say(n, this.pick(mil ? L.seenMil : L.seen));
        this.snd('gasp', n);
        for (const h of b.holders) if (!b.player && !(h.caughtT > this.t)) { h.caughtT = this.t + 20; this.tip(h, -15, 'Поймали с телом'); }
        if (!b.player && !(this.t >= CFG.PHOTO[0]) && this.rand() < 0.6) {
          n.q = [{ go: [b.x, b.z], sp: 1.8, near: 1.2 }, { wait: 4, face: [b.x, b.z], say: this.pick(L.poke) }];
        }
      }
      if (vis) { hot = true; this.addSus((b.player ? 0.3 : CFG.SEE_HOLD) * D); }
      // громкий храп слышно рядом
      if (!b.player && b.sleep < CFG.SNORE && this.musicT <= 0 && !vis && watchers.some((n) => dist(n, b) < 5)) this.addSus(0.5 * D);
    }
    if (hot) this.lastSeen = this.t;
    else if (this.t - this.lastSeen > 6) this.sus = Math.max(0, this.sus - CFG.SUS_DECAY * D);
  }

  // ---------- гости ----------
  goto(n, x, z, sp, dt, near = 0.12) {
    if (Math.hypot(n.x - x, n.z - z) <= near) { n.path = null; return true; }
    if (!n.path || Math.hypot(n.pt[0] - x, n.pt[1] - z) > 0.6) {
      n.path = findPath(n.x, n.z, x, z) || [[x, z]];
      n.path.push([x, z]);
      n.pt = [x, z]; n.stuck = 0;
    }
    let left = sp * dt;
    while (left > 0 && n.path.length) {
      const [px, pz] = n.path[0];
      const d = Math.hypot(px - n.x, pz - n.z);
      if (d > 0.03) n.yaw += clamp(angDiff(yawTo(n.x, n.z, px, pz), n.yaw), -9 * dt, 9 * dt);
      if (d <= left) { n.x = px; n.z = pz; left -= d; n.path.shift(); }
      else { n.x += ((px - n.x) / d) * left; n.z += ((pz - n.z) / d) * left; left = 0; }
    }
    n.anim = sp > 2.4 ? 'r' : 'w';
    if (!n.path.length) { n.path = null; return true; }
    return Math.hypot(n.x - x, n.z - z) <= near;
  }
  face(n, x, z, dt) { n.yaw += clamp(angDiff(yawTo(n.x, n.z, x, z), n.yaw), -7 * dt, 7 * dt); }

  stepNpc(n, dt) {
    if (n.gone) return;
    n.calm = Math.max(0, n.calm - dt);
    if (n.react) { n.react.t -= dt; if (n.react.t <= 0) n.react = null; }

    if (n.dirt && !(n.blind > 0)) { n.dirtT = (n.dirtT || 0) + dt; if (n.dirtT > 14) { n.dirt = 0; n.dirtT = 0; } }
    if (n.body || n.seated) return this.stepAsleep(n, dt);
    if (n.spikeT > 0) { n.spikeT -= dt; if (n.spikeT <= 0) { this.say(n, 'Что-то я… хррр…'); return this.sleepNow(n); } }
    if (n.grabbed > 0) { n.grabbed -= dt; n.anim = 'h'; return; }
    const dog = n.key === 'dog';
    if (n.blind > 0) { n.blind -= dt; if (n.anim !== 's' || dog) n.anim = 'bl'; else n.anim = 's'; n.yaw += Math.sin(this.t * 2 + n.id) * dt * (n.anim === 's' ? 0 : 1.5); return; }
    if (n.fight && this.gorkoT <= 0) return this.stepFight(n, dt);

    if (n.angry) return this.stepAngry(n, dt);
    if (this.gorkoT > 0 && !dog) {
      if (n.key === 'bride' || n === this.chosen) return this.stepKiss(n, dt);
      this.face(n, COUPLE_SEATS.bride.x, 0, dt);
      n.anim = dist(n, n.home) < 0.3 && n.anim !== 'w' && n.anim !== 'c' ? 'sc' : 'c';
      if (n.key === 'uncle' || n.key === 'ex') return;
      return;
    }
    if (n.listen) return this.stepListen(n, dt);
    if (this.t >= CFG.PHOTO[0] && !this.photoDone && !dog) return this.stepGather(n, dt);

    // просто болтовня
    n.sayT -= dt;
    if (n.sayT <= 0) {
      n.sayT = this.range(11, 24);
      if (COUNTED.has(n.key) && !['uncle', 'mil', 'ex'].includes(n.key)) this.say(n, this.pick(n.key === 'granny' ? L.granny : L.chat));
      else if (n.sofa) this.say(n, this.pick(L.sofa));
    }

    if (!n.q.length) this.brain(n);
    const s = n.q[0];
    if (!s) { n.anim = 'i'; return; }
    if (s.go) {
      if (this.goto(n, s.go[0], s.go[1], s.sp || 1.5, dt, s.near)) { n.q.shift(); if (s.done) s.done(); }
    } else if (s.sit) {
      if (dist(n, n.home) > 0.05) { if (dist(n, n.home) < 1) { n.x = n.home.x; n.z = n.home.z; } else { this.goto(n, n.home.x, n.home.z, 1.5, dt); return; } }
      n.yaw += clamp(angDiff(n.home.yaw, n.yaw), -7 * dt, 7 * dt);
      if (n.home.table && !this.chairAt(n.home)) {
        // стул украли: постоит, повозмущается и найдёт другой
        n.anim = 'i'; n.chairT += dt;
        if (n.chairT > 1 && n.chairT - dt <= 1) this.say(n, this.pick(L.noChair));
        if (n.chairT > 9) {
          const q = this.chairs.find((c) => !c.held && !c.thrown && !SEATS.some((o) => this.chairAt(o) === c));
          if (q) this.resetChair(q, n.home);
          n.chairT = 0;
        }
        return;
      }
      n.chairT = 0;
      n.anim = 's';
      s.sit -= dt;
      this.sip(n, dt);
      if (s.sit <= 0) n.q.shift();
    } else {
      if (s.say) { this.say(n, s.say); s.say = null; }
      if (s.face) this.face(n, s.face[0], s.face[1], dt);
      n.anim = s.anim || 'i';
      if (s.each) s.each(dt);
      s.wait -= dt;
      if (s.wait <= 0) { n.q.shift(); if (s.done) s.done(); }
    }
  }

  // гость пьёт из бокала на своём столе
  sip(n, dt) {
    if (!COUNTED.has(n.key) || n.key === 'granny') return;
    n.drinkT -= dt;
    if (n.drinkT > 0) return;
    n.drinkT = this.range(13, 24);
    const spot = DRINK_SPOTS.find((d) => Math.hypot(d.x - n.x, d.z - n.z) < 2.3);
    if (!spot) return;
    n.react = { a: 'dr', t: 1.3 };
    if (this.spiked[spot.id] > 0) { this.spiked[spot.id]--; n.spikeT = CFG.DROPS_DELAY; this.say(n, 'Интересный букет…'); }
    else if (this.rand() < 0.5) this.say(n, this.pick(L.drank));
  }

  stepAsleep(n, dt) {
    if (n.body && n.sleep > CFG.SLEEP) n.sleep = CFG.SLEEP;
    n.sleep -= dt;
    if (n.sleep < CFG.SNORE && !n.tumble) {
      n.snoreT = (n.snoreT || 0) - dt;
      if (n.snoreT <= 0) { n.snoreT = 3.2; this.say(n, this.pick(L.snore), 2.4); this.snd('snore', n); }
    }
    if (n.sleep <= 0) return this.wake(n);
    if (!n.seated) return;
    // «Живой гость»: иногда задают вопрос, надо ответить голосом
    const helpers = [...this.players.values()].filter((p) => !p.body && dist(p, n) < 3.4);
    n.waved = helpers.some((p) => p.wave);
    if (n.ask) {
      const p = helpers.find((q) => this.speaking(q));
      if (p) {
        this.say(n, this.pick(L.answer)); this.tip(p, CFG.TIPS.answer, 'Ответ за спящего');
        n.ask = null; n.askT = this.range(15, 26);
      } else if (this.t > n.ask) {
        n.ask = null;
        const a = this.npcs[n.asker];
        if (a && !a.body) this.say(a, this.pick(L.askFail));
        this.addSus(14);
        this.feed(`За гостя (${n.name}) никто не ответил. Гости что-то поняли…`, 'bad');
        n.seated = null; this.embody(n, 0.6, 0.3);
      }
    } else {
      n.askT -= dt * (n.waved ? 0.4 : 1);
      if (n.askT <= 0) {
        const a = this.npcs.filter((o) => this.watchful(o) && dist(o, n) < 7).sort((o, r) => dist(o, n) - dist(r, n))[0];
        if (!a) { n.askT = 8; return; }
        n.asker = a.id; n.ask = this.t + 5.5;
        const s = this.pick(L.ask).replace('{n}', n.name);
        this.say(a, s, 5);
        this.snd('ask', n);
        this.feed(`${a.name}: «${s}» – ответьте за спящего голосом!`, 'ask');
      }
    }
  }

  wake(n) {
    n.groggy = this.t + CFG.GROGGY;
    const known = n.known;
    n.sleep = 0; n.ask = null;
    if (n.body) { [...n.holders].forEach((h) => this.tell(h, `${n.name} просыпается у вас в руках!`, 'bad')); this.unbody(n); }
    n.seated = null;
    [n.x, n.z] = nearest(n.x, n.z);
    n.known = null; n.q = []; n.path = null; n.snoreT = 0;
    if (n.tumble) {
      n.tumble = false; n.q = [{ wait: 1 }];
      if (n.grudge && !n.grudge.body && !n.grudge.gone) this.startFight(n, n.grudge);
      n.grudge = null;
      return;
    }
    n.calm = 14;
    const p = known && this.players.get(known);
    if (p) { n.angry = { id: known, t: 16 }; this.say(n, this.pick(L.angry)); this.feed(`${n.name} просыпается и помнит, чья это работа: ${p.name}!`, 'bad'); }
    else { this.say(n, this.pick(L.wake), 4); n.q = [{ wait: 3 }]; }
  }

  stepAngry(n, dt) {
    const p = this.players.get(n.angry.id);
    n.angry.t -= dt;
    if (!p || n.angry.t <= 0 || p.body) { n.angry = null; n.q = []; return; }
    if (this.goto(n, p.x, p.z, 3.7, dt, 0.8)) {
      const [fx, fz] = forward(yawTo(n.x, n.z, p.x, p.z));
      this.sleepNow(p, fx * 3, fz * 3);
      this.snd('clang', p);
      this.feed(`${n.name} мстит: ${p.name} отдыхает.`, 'bad');
      n.angry = null; n.q = [];
    }
  }

  stepListen(n, dt) {
    const p = this.players.get(n.listen);
    const active = p && !p.body && dist(p, n) < 3.1 && (p.noMic ? this.t < p.talkUntil + 0.7 : this.speaking(p) && p.keys.has('Q'));
    if (!p || p.body || dist(p, n) > 3.4) { n.listen = null; return; }
    this.face(n, p.x, p.z, dt);
    n.anim = 'l';
    if (active) { n.gapT = 0; n.listenAcc += dt; } else n.gapT += dt;
    if (n.gapT > CFG.TALK_GAP) { n.listen = null; this.say(n, this.pick(L.bored)); return; }
    n.sayT -= dt;
    if (n.sayT <= 0) { n.sayT = this.range(2.5, 5); this.say(n, this.pick(L.listen), 1.6); }
    if (n.listenAcc >= CFG.TALK_NEED) {
      n.listen = null; n.calm = CFG.CALM; n.q = [];
      this.say(n, this.pick(n.key === 'mil' ? L.milCalm : L.calm));
      this.addSus(-4);
      if (['uncle', 'mil', 'ex'].includes(n.key) || (n.cand !== undefined && n !== this.chosen)) { this.reward(p, n); this.feed(`${p.name} заговаривает зубы: ${n.name} больше не буянит. Пока.`); }
    }
  }

  // Что гость хочет делать дальше
  brain(n) {
    const t = this.t;
    const sit = (d) => n.q.push({ sit: d });
    const say = (arr, every) => { let k = 0; return (dt) => { k -= dt; if (k <= 0) { k = every; this.say(n, this.pick(arr), 3); } }; };
    const dancing = t >= CFG.DANCE[0] && !this.dance.done;
    n.sofa = false;

    if (n.key === 'bride') return dancing ? n.q.push({ go: [DANCE.x + 0.55, DANCE.z], sp: 1.6 }, { wait: 1.5, anim: this.dance.p > 0 ? 'd' : 'i', face: [DANCE.x - 1, DANCE.z] }) : sit(1);
    if (n.cand !== undefined) {
      if (n === this.chosen) return dancing ? n.q.push({ go: [DANCE.x - 0.55, DANCE.z], sp: 1.6 }, { wait: 1.5, anim: 'd', face: [DANCE.x + 1, DANCE.z] }) : sit(1);
      const b = this.N.bride;
      if (t > 140 && n.calm <= 0 && !this.cands.some((c) => c !== n && c.claim) ) {
        n.claim = true;
        const drain = say(L.claim, 4.5);
        n.q.push({ go: dancing ? [b.x + 1, b.z + 0.4] : [-8.5, 1], sp: 1.7 }, {
          wait: 6, face: [b.x, b.z], anim: 'y', each: (dt) => { drain(dt); this.addLove(-CFG.DRAIN.claim * this.diff * dt); }, done: () => { n.claim = false; if (this.rand() < 0.35) n.calm = 18; },
        });
        return;
      }
      n.claim = false; n.sofa = true;
      return sit(2);
    }

    switch (n.key) {
      case 'uncle': {
        if (t < 24 || n.calm > 0) return sit(3);
        const sing = say(L.uncle, 3.6);
        n.q.push({ go: [MIC.x, MIC.z + 0.35], sp: 1.6 }, {
          wait: 9, anim: 'sing', face: [0, 3], each: (dt) => { n.atMic = this.t; sing(dt); this.addLove(-CFG.DRAIN.uncle * this.diff * dt); },
        });
        return;
      }
      case 'ex': {
        if (t < 46 || n.calm > 0) return sit(3);
        const b = this.N.bride, cry = say(L.ex, 4);
        n.q.push({ go: dancing ? [b.x + 0.9, b.z - 0.5] : [-8.5, 0.6], sp: 1.7 }, {
          wait: 7, anim: 'y', face: [b.x, b.z], each: (dt) => { cry(dt); this.addLove(-CFG.DRAIN.ex * this.diff * dt); },
        });
        if (dancing) n.q[1].wait = 1.5;
        return;
      }
      case 'mil': {
        if (n.calm > 0) return sit(4);
        const r = this.rand();
        const at = r < 0.32 ? [this.range(13.5, 18), this.range(-7, -5.8)] : r < 0.5 ? [this.range(-14.5, -13), this.range(4.5, 8)]
          : r < 0.64 ? [this.range(21, 24), this.range(-7.5, -5)] : r < 0.75 ? [18, 4] : [this.range(-7, 8), this.range(-4, 3)];
        n.q.push({ go: at, sp: 1.4 }, { wait: 4.5, anim: 'i', say: this.rand() < 0.7 ? this.pick(L.mil) : null });
        if (this.rand() < 0.3) sit(12);
        return;
      }
      case 'granny':
        sit(this.range(20, 34));
        n.q.push({ go: [DANCE.x + this.range(-1.5, 1.5), DANCE.z + 1.2], sp: 0.9 }, { wait: 14, anim: 'd' });
        return;
      case 'photo': {
        const all = [...this.npcs, ...this.players.values()].filter((o) => o !== n && !o.gone && o.x < 12 && o.x > -12);
        const juicy = all.filter((o) => (o.body || o.grab || o.claim) && canSee(n.x, n.z, o.x, o.z, this.open));
        const tgt = juicy.length ? this.pick(juicy) : this.pick(all);
        if (!tgt) { n.q.push({ wait: 5 }); return; }
        const a = this.rand() * 6.28;
        const [gx, gz] = nearest(tgt.x + Math.cos(a) * 3.2, tgt.z + Math.sin(a) * 3.2);
        n.q.push({ go: [gx, gz], sp: 1.7 }, { wait: 1.1, face: [tgt.x, tgt.z], anim: 'ph', done: () => this.shoot(n, tgt) }, { wait: this.range(9, 15) });
        return;
      }
      case 'dog': {
        const b = this.npcs.filter((o) => o.body && !o.hidden);
        const h = this.npcs.filter((o) => o.body && o.hidden);
        if (n.calm <= 0 && t > 40 && (b.length || (h.length && this.rand() < 0.4))) {
          const v = this.pick(b.length ? b : h);
          n.q.push({ go: [v.x, v.z], sp: 2.2, near: 1 }, { wait: 3.5, face: [v.x, v.z], anim: 'bark', say: this.pick(L.bark), done: () => { this.snd('bark', n); this.noise(n, 8); n.calm = Math.max(n.calm, 16); } });
        } else n.q.push({ go: nearest(this.range(-9, 10), this.range(-6, 4)), sp: 1.5 }, { wait: this.range(3, 8) });
        return;
      }
      default: {
        if (dancing) {
          const a = n.id * 1.3;
          n.q.push({ go: nearest(DANCE.x + Math.cos(a) * 3.6, DANCE.z + 0.4 + Math.sin(a) * 3), sp: 1.6 }, { wait: 6, face: [DANCE.x, DANCE.z], anim: 'c' });
          return;
        }
        sit(this.range(16, 38));
        const r = this.rand();
        if (r < 0.35) n.q.push({ go: [BAR.x + this.range(-0.3, 0.2), BAR.z + this.range(-1, 1)], sp: 1.5 }, { wait: 6, face: [9.6, BAR.z], anim: 'i', done: () => { n.react = { a: 'dr', t: 1.2 }; if (this.spiked.bar > 0) { this.spiked.bar--; n.spikeT = CFG.DROPS_DELAY; } } });
        else if (r < 0.65) n.q.push({ go: [DANCE.x + this.range(-2, 2), DANCE.z + this.range(-1.6, 1.6)], sp: 1.5 }, { wait: this.range(9, 15), anim: 'd' });
        else if (r < 0.85) n.q.push({ go: [this.range(14, 19), this.range(4, 7.5)], sp: 1.5 }, { wait: this.range(9, 15), anim: 'i' });
        else n.q.push({ go: [this.range(-14.4, -13), this.range(5, 8)], sp: 1.5 }, { wait: 6 });
      }
    }
  }

  // ---------- фотографии ----------
  shoot(n, tgt) {
    if (n.body) return;
    const x = n.x, z = n.z, yaw = tgt ? yawTo(x, z, tgt.x, tgt.z) : n.yaw;
    this.takePhoto(x, z, yaw, this.pick(L.caps), false);
  }
  takePhoto(x, z, yaw, cap, group) {
    this.photos++;
    this.emit({ e: 'photo', x: +x.toFixed(2), z: +z.toFixed(2), yaw: +yaw.toFixed(3), cap, g: group ? 1 : 0, t: Math.round(this.t) });
    const inFrame = (o) => Math.hypot(o.x - x, o.z - z) < 11 && Math.abs(angDiff(yawTo(x, z, o.x, o.z), yaw)) < 0.6 && canSee(x, z, o.x, o.z, this.open);
    for (const p of this.players.values()) if (inFrame(p)) this.order(p, 'photo', 1);
    if (!group && this.npcs.some((o) => o.body && inFrame(o))) { this.addSus(6); this.feed('Фотограф снял спящего гостя. Это останется в альбоме.', 'bad'); }
  }

  stepGather(n, dt) {
    const list = this.npcs.filter((o) => !o.gone && o.key !== 'dog' && o.key !== 'photo');
    if (n.key === 'photo') { if (this.goto(n, PHOTO_CAM.x, PHOTO_CAM.z, 2.2, dt)) { this.face(n, 0, -7, dt); n.anim = 'ph'; } return; }
    let sx, sz;
    if (n.key === 'bride') [sx, sz] = [0.4, -5.9];
    else if (n === this.chosen) [sx, sz] = [-0.4, -5.9];
    else {
      const i = list.filter((o) => o.key !== 'bride' && o !== this.chosen).indexOf(n);
      sx = -3.4 + (i % 6) * 1.36; sz = i < 6 ? -6.9 : -8;
    }
    if (this.goto(n, sx, sz, 2.1, dt)) { this.face(n, 0, 1, dt); n.anim = 'c'; }
  }

  // ---------- расписание ----------
  stepSchedule(dt) {
    const t = this.t;
    const at = (x) => t >= x && t - dt < x;
    // Тост
    if (at(CFG.TOAST[0] - 12)) this.feed('Через 12 секунд ТОСТ. Уберите дядю от микрофона!', 'big');
    if (at(CFG.TOAST[0])) this.feed('ТОСТ! Кто-нибудь, к микрофону на сцене, и говорите 8 секунд!', 'big');
    if (t >= CFG.TOAST[0] && !this.toast.done) {
      const busy = this.npcs.some((n) => n.key === 'uncle' && !n.body && !n.gone && dist(n, MIC) < 1.3 && !n.listen);
      const sp = [...this.players.values()].find((p) => !p.body && dist(p, MIC) < 1.7 && (this.speaking(p) || (p.noMic && t < p.talkUntil)));
      this.toast.busy = busy;
      if (sp && !busy) {
        this.toast.p += dt; this.toast.by.set(sp.id, (this.toast.by.get(sp.id) || 0) + dt);
        for (const n of this.npcs) if (n.anim === 's' && !n.listen) this.face(n, MIC.x, MIC.z, dt * 2);
      }
      if (this.toast.p >= CFG.TOAST_NEED) {
        this.toast.done = 'ok'; this.addLove(12); this.addSus(-8);
        const [id] = [...this.toast.by].sort((a, b) => b[1] - a[1])[0];
        const p = this.players.get(id);
        if (p) this.tip(p, CFG.TIPS.toast, 'Тост');
        this.feed('Тост удался! Любовь растёт.', 'good'); this.snd('cheer', MIC);
      } else if (t >= CFG.TOAST[1]) { this.toast.done = 'fail'; this.addLove(-10); this.feed('Тоста не было. Гости переглядываются…', 'bad'); }
    }
    // Первый танец
    if (at(CFG.DANCE[0] - 15)) this.feed('Скоро ПЕРВЫЙ ТАНЕЦ. Последний шанс поменять жениха!', 'big');
    if (at(CFG.DANCE[0])) {
      this.npcs.forEach((n) => { if (!n.body && !n.seated && n.key !== 'dog') n.q = []; });
      if (!this.chosen) {
        const a = this.cands.filter((c) => !c.body && !c.gone && !c.seated);
        if (a.length) { this.chosen = this.pick(a); this.chosen.home = COUPLE_SEATS.groom; this.chosen.q = []; this.addLove(-5); this.feed(`Жениха никто не выбрал. Саша (${BOWS[this.chosen.cand]} бабочка) вызвался сам!`, 'bad'); }
      }
      this.feed('ПЕРВЫЙ ТАНЕЦ! Освободите танцпол. Нет жениха – танцуйте за него сами!', 'big');
      this.snd('waltz', DANCE);
    }
    if (t >= CFG.DANCE[0] && !this.dance.done) {
      const b = this.N.bride, c = this.chosen;
      const bOk = dist(b, DANCE) < DANCE.r;
      let g = false, stand = null;
      if (c && !c.gone) {
        if (c.body) g = c.holders.size > 0 && dist(c, DANCE) < DANCE.r;
        else g = !c.seated && dist(c, DANCE) < DANCE.r;
      }
      if (!g) { stand = [...this.players.values()].find((p) => !p.body && dist(p, b) < 1.6); g = !!stand; }
      const bad = this.npcs.find((n) => n !== b && n !== c && !n.body && !n.gone && !n.seated && !n.listen && (n.key === 'ex' || n.key === 'uncle' || n.cand !== undefined) && dist(n, b) < 1.7);
      this.dance.bad = bad ? bad.name : null;
      this.dance.need = !g;
      if (bOk && g && !bad) { this.dance.p += dt; if (stand) { stand.st.standin += dt; this.dance.stand.set(stand.id, (this.dance.stand.get(stand.id) || 0) + dt); } }
      if (this.dance.p >= CFG.DANCE_NEED) {
        this.dance.done = 'ok'; this.addLove(15);
        this.feed('Первый танец состоялся! Пара утверждена окончательно.', 'good'); this.snd('cheer', DANCE);
      } else if (t >= CFG.DANCE[1]) { this.dance.done = 'fail'; this.addLove(-15); this.feed('Танец сорван. Невеста вытирает слёзы. Пара утверждена как есть.', 'bad'); }
      if (this.dance.done) this.npcs.forEach((n) => { if (!n.body && !n.seated && n.key !== 'dog') { n.q = []; n.claim = false; } });
    }
    // Общее фото
    if (at(CFG.PHOTO[0] - 14)) this.feed('Скоро ОБЩЕЕ ФОТО. Нужно 7 гостей из 9. Доставайте тела!', 'big');
    if (at(CFG.PHOTO[0])) { this.feed('ОБЩЕЕ ФОТО! Тащите спящих на сцену и ДЕРЖИТЕ их, будто живых!', 'big'); this.npcs.forEach((n) => { if (!n.body && !n.seated) { n.q = []; n.path = null; n.listen = null; } }); }
    if (t >= CFG.PHOTO[0] && !this.photoDone) {
      this.photoNow = this.inPhoto();
      if (t >= CFG.PHOTO[1]) {
        const c = this.photoNow, need = Math.ceil(CFG.PHOTO_SHARE * COUNTED.size);
        this.photoDone = c >= need ? 'ok' : 'fail';
        this.takePhoto(PHOTO_CAM.x, PHOTO_CAM.z, 0, 'Общее фото', true);
        this.addLove(c >= need ? 15 : -15);
        this.feed(c >= need ? `Щёлк! В кадре ${c} из ${COUNTED.size}. Все почти живые.` : `Щёлк! В кадре только ${c} из ${COUNTED.size}. Где остальные?!`, c >= need ? 'good' : 'bad');
      }
    }
  }

  inPhoto() {
    return this.npcs.filter((n) => COUNTED.has(n.key) && !n.gone && inRect(PHOTO_ZONE, n.x, n.z) && !n.seated && (!n.body || n.holders.size > 0)).length;
  }

  // ---------- финал ----------
  finish(why) {
    const ps = [...this.players.values()];
    const love = Math.round(this.love);
    const win = why === 'time' && love >= CFG.WIN_LOVE;
    const sab = ps.find((p) => p.sab);
    const sabWin = sab && !sab.fired && !win;
    if (!this.chosen) this.chosen = this.pick(this.cands);
    const chosen = this.chosen.cand, right = chosen === this.real;
    if (win) ps.filter((p) => !p.sab || p.fired).forEach((p) => this.tip(p, CFG.TIPS.win, 'Свадьба состоялась'));
    if (sabWin) this.tip(sab, CFG.TIPS.sabWin, 'Свадьба сорвана');
    if (right) ps.forEach((p) => this.tip(p, CFG.TIPS.groom, 'Жених настоящий'));
    else if (sab && !sab.fired) this.tip(sab, CFG.TIPS.sabWrongGroom, 'Жених не тот');
    const bets = ps.map((p) => {
      const ok = p.bet && p.bet.n === this.real;
      const pay = ok && !p.sab ? CFG.TIPS.bet[p.bet.tier] : 0;
      if (pay) this.tip(p, pay, 'Жених угадан');
      return { name: p.name, n: p.bet ? p.bet.n : null, ok: !!ok, pay, void: !!(ok && p.sab) };
    });
    const table = ps.map((p) => ({ id: p.id, name: p.name, tips: p.tips, log: p.log, sab: p.sab, fired: p.fired })).sort((a, b) => b.tips - a.tips);
    const aw = [];
    const top = (f, title, min) => { const b = [...ps].sort((x, y) => f(y) - f(x))[0]; if (b && f(b) >= min) aw.push({ title, name: b.name, v: Math.round(f(b)) }); };
    top((p) => p.st.dropped, 'Чемпион по уроненным гостям', 2);
    top((p) => p.st.friends, 'Гроза своих', 1);
    top((p) => p.st.drinks, 'Здесь просто ради бара', 2);
    top((p) => p.st.carried, 'Грузчик года, метров с телом', 15);
    top((p) => p.st.talk, 'Рот не закрывался, секунд', 20);
    top((p) => p.st.slept, 'Любит поспать на работе', 1);
    top((p) => p.st.standin, 'Подставной жених, секунд танца', 3);
    top((p) => p.st.puppet || 0, 'Кукловод', 1);
    top((p) => p.st.hits || 0, 'Снайпер: попаданий едой и мебелью', 3);
    top((p) => p.st.hit || 0, 'Живая мишень', 3);
    const ending = why === 'police' ? 'Гости вызвали полицию. Агентство уезжает через кухню.'
      : love >= 80 ? 'Жили долго и счастливо' : love >= 50 ? 'Ну, поженились' : love >= 20 ? 'Поженились и уже не разговаривают' : 'Невеста уехала с бывшим';
    const who = ['курьер. Он пиццу привёз', 'сосед снизу. Пришёл пожаловаться на шум', 'водитель такси. Счётчик всё ещё тикает', 'свидетель с другой свадьбы'];
    this.over = {
      win, why, love, ending, chosen, real: this.real, right,
      wrongWho: right ? null : this.pick(who),
      traits: this.traits, sab: sab ? { name: sab.name, fired: sab.fired, win: !!sabWin, log: this.sabLog } : null,
      events: { toast: this.toast.done, dance: this.dance.done, photo: this.photoDone },
      bets, table, awards: aw,
      champion: love >= 20 && table.length ? table[0].name : null,
      loser: table.length > 1 ? table[table.length - 1].name : null,
    };
    this.emit({ e: 'over' });
  }

  // ---------- состояние для клиентов ----------
  common() {
    const r2 = (v) => Math.round(v * 100) / 100;
    const T = this.t;
    let goal = null;
    if (T >= CFG.TOAST[0] && !this.toast.done) goal = { s: this.toast.busy ? 'ТОСТ: дядя занял микрофон! Уберите его!' : 'ТОСТ: говорите у микрофона на сцене', p: this.toast.p / CFG.TOAST_NEED, t: CFG.TOAST[1] - T };
    else if (T >= CFG.DANCE[0] && !this.dance.done) goal = { s: this.dance.bad ? `ТАНЕЦ: мешает ${this.dance.bad}!` : this.dance.need ? 'ТАНЕЦ: нет жениха! Встаньте рядом с невестой сами' : 'ТАНЕЦ: не подпускайте никого к паре', p: this.dance.p / CFG.DANCE_NEED, t: CFG.DANCE[1] - T };
    else if (T >= CFG.PHOTO[0] && !this.photoDone) goal = { s: `ОБЩЕЕ ФОТО: в кадре ${this.photoNow || 0} из 9, нужно 7. Спящих держать!`, p: (this.photoNow || 0) / 7, t: CFG.PHOTO[1] - T };
    const next = [['Тост', CFG.TOAST[0]], ['Первый танец', CFG.DANCE[0]], ['Общее фото', CFG.PHOTO[0]], ['Конец', CFG.DURATION]].find((e) => e[1] > T);
    const bodies = [];
    const p = [...this.players.values()].map((o) => {
      if (o.body) bodies.push(['p' + o.id, pack(o.body)]);
      const st = [...this.players.values()].filter((q) => q.sticker === o.id).length;
      const a = o.body ? 'z' : o.runT > 0 ? 'r' : o.moving > 0 ? 'w' : 'i';
      const f = (o.grab ? 1 : 0) | (o.hold?.k === 'F' ? 2 : 0) | (o.swing > 0 ? 4 : 0) | (o.cream > 0 ? 8 : 0) | (o.fired ? 16 : 0) | (this.speaking(o) ? 32 : 0) | (o.wave ? 64 : 0) | (o.blind > 0 ? 128 : 0) | (o.charge !== null ? 256 : 0);
      return [o.id, r2(o.x), r2(o.z), r2(o.yaw), a, o.item || '', f, st];
    });
    const n = this.npcs.map((o) => {
      if (o.body) bodies.push(['n' + o.id, pack(o.body)]);
      const a = o.gone ? 'x' : o.body ? 'z' : o.seated ? (o.waved ? 'SW' : 'S') : o.react ? (o.anim === 's' ? 's+' : '') + o.react.a : o.anim;
      return [r2(o.x), r2(o.z), r2(o.yaw), a, o.dirt || 0];
    });
    // предметы: шлём только те, что сдвинулись
    const pr = [];
    for (const q of this.props.values()) {
      let s;
      if (q.held) s = '0';
      else {
        const v = q.b.translation(), w = q.b.rotation();
        s = [v.x * 100, v.y * 100, v.z * 100, w.x * 1000, w.y * 1000, w.z * 1000, w.w * 1000].map(Math.round).join();
      }
      if (q.last !== s) { q.last = s; pr.push([q.id, KIND_IDS.indexOf(q.k), ...s.split(',').map(Number)]); }
    }
    for (const id of this.sent) if (!this.props.has(id)) { pr.push([id, -1]); this.sent.delete(id); }
    for (const id of this.props.keys()) this.sent.add(id);
    return {
      T: r2(T), love: r2(this.love), sus: r2(this.sus), goal, next: next ? [next[0], Math.ceil(next[1] - T)] : null,
      left: Math.max(0, Math.ceil(CFG.DURATION - T)),
      g: r2(Math.max(0, this.gorkoT)), gc: Math.ceil(this.gorkoCd), mu: this.musicT > 0 ? 1 : 0,
      d: DOORS.map((q) => (this.open.has(q.id) ? 1 : 0)).join(''), ch: this.chosen ? this.chosen.cand : -1, p, n, b: bodies, pr, ck: this.cakeLeft,
    };
  }
  /** Полный список предметов для того, кто только подключился. */
  allProps() {
    return [...this.props.values()].map((q) => [q.id, KIND_IDS.indexOf(q.k), ...(q.held ? [0] : (q.last || '0').split(',').map(Number))]);
  }

  personal(p) {
    const b = p.grab?.who;
    return {
      ack: p.ack, x: Math.round(p.x * 1000) / 1000, z: Math.round(p.z * 1000) / 1000,
      sw: this.speedOf(p, 0), sr: this.speedOf(p, 1),
      acts: this.actions(p).map((a) => [a.k, a.l]), hold: p.hold ? [p.hold.label, p.hold.t / p.hold.need] : null,
      item: p.item, drops: p.drops, tips: p.tips, bet: p.bet ? p.bet.n : -1, drunk: Math.round(p.drunk),
      carry: b ? [b.name, b.holders.size, b.w === 3 ? 3 : 2] : null,
      blind: Math.ceil(p.blind), splat: p.splat > 0 ? p.dirt || 1 : 0, charge: p.charge !== null ? clamp((this.t - p.charge) / CFG.CHARGE, 0, 1) : 0,
      sleep: p.body ? Math.ceil(p.sleep) : 0, lying: p.lying ? 1 : 0,
      orders: p.orders.map((o) => [o.id, Math.floor(o.v), o.done ? 1 : 0]),
      sab: p.sab && !p.fired ? 1 : 0, sabCd: Math.ceil(p.sabCd), real: p.sab ? this.real : -1, open: this.traitsOpen,
      quiz: this.traits[this.real].slice(0, this.traitsOpen).map((v) => (v ? 1 : 0)),
      talk: (() => { const n = this.npcs.find((q) => q.listen === p.id); return n ? [n.name, n.listenAcc / CFG.TALK_NEED, n.gapT > 0.7 ? 1 : 0] : null; })(),
    };
  }

  flush() { const e = this.ev; this.ev = []; return e; }
}
