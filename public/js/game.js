// The plot and its rules. No DOM and no WebGL here: the same code runs in the page, on the host of a network game and in the tests.
// One machine (the host) owns the friends run by the computer, the Extra and the story; every player owns only their own body and torch.
import { rngFrom, clamp, lerp, damp, smooth } from './math.js';
import { Friend } from './people.js';
import { CAST, options } from './cast.js';
import { Torch } from './torch.js';
import { LINES } from './lines.js';
import { POSTS, FIRE, WS } from './world.js';
export const IDS = CAST.map((c) => c.id);
const NAME = Object.fromEntries(CAST.map((c) => [c.id, c]));
// phases: 0 together, 1 scattered, 2 radio posts, 4 jackets, 5 campfire, 6 over
export const GOAL = {
  1: 'Найди друзей: зови и иди на голос',
  2: 'Найдите радиопост: красная лампа и треск',
  4: 'Выверните куртки наизнанку',
  5: 'Идите к костру',
};
export const TOAST = {
  hint: 'Кто-то здесь лишний. Проверяй: кинь шишку, посвети в лицо, сделай перекличку',
  slap: 'Фонарь заело. Стукни по нему',
  black: 'Погасло сразу у всех. Пересчитайтесь',
  snow: 'Снег: теперь видны следы и пар изо рта. Не у всех',
  coat: 'Бабушкин способ: куртку наизнанку. Он так не умеет',
  tea: 'У вас есть термос. Чай ещё тёплый',
  mute: 'Пост глохнет: рядом тот, кого он не считает своим',
  nobody: 'Без своих не уходим: кто-то потерялся',
  taken: 'Тебя увели. Рядом с друзьями сейчас не ты. Кричи!',
};
export class Game {
  constructor(W, rigs, o = {}) {
    this.W = W;
    this.rigs = rigs;
    this.fx = o.fx || (() => {});
    this.dur = o.dur || (() => 2);
    this.seed = o.seed || (Date.now() % 99991) + 1;
    this.r = rngFrom(this.seed);
    this.host = true;
    this.reset(o.me || 'tema');
  }
  make(id, extra) {
    const c = NAME[id],
      p = new Friend(this.rigs[id], options(c, this.rigs[id], { pos: [0, 0, 0], ...extra }));
    p.id = id;
    p.c = c;
    p.bulb = new Torch(this.r);
    p.bulb.next *= 0.6 + this.r();
    p.ctl = 'bot';
    p.stat = { voice: 0, hit: 0, wrong: 0, right: 0, slap: 0, bat: 0, crank: 0, dist: 0, trip: 0, help: 0 };
    return p;
  }
  reset(me) {
    const S = this.W.start,
      at = [
        [0.15, -0.55, 0.35, 5, [-0.75, -0.62]],
        [3.4, 3, -0.9, 3, [0.1, -0.35]],
        [-3, 2.6, 1.9, 4, [0.2, -0.58]],
      ];
    this.P = {};
    let k = 0;
    for (const id of ['tema', 'lera', 'gosha', 'max']) {
      const a = id === me ? null : at[k++];
      this.P[id] = this.make(
        id,
        a ? { pos: [S[0] + a[0], 0, S[1] + a[1]], yaw: a[2], hold: a[3], focus: a[4] } : { pos: [S[0], 0, S[1] - 4.2], yaw: 0 },
      );
      if (a) this.P[id].mood = 'wait';
    }
    this.setMe(me);
    this.t = 0;
    this.ph = 0;
    this.pt = 0; // time in the phase
    this.timers = [];
    this.log = [];
    this.seq = 0;
    this.queue = []; // my own actions on their way to the host
    this.qn = 0;
    this.X = null;
    this.nx = 0;
    this.shows = 0;
    this.posts = [0, 0, 0, 0];
    this.done = 0;
    this.tape = null;
    this.snowT = -1;
    this.fire = 0;
    this.therm = 0; // 1 lies at the last post, 2 taken
    this.busy = 0; // somebody is talking until then
    this.last = 'here.max.1'; // the last line said by anyone, he repeats it
    this.chatAt = 40;
    this.voiceAt = -9;
    this.fly = [];
    this.balls = 0;
    this.cones = 3;
    this.bat = 1;
    this.over = null;
    this.heard = [];
    this.tripAt = 30;
    this.sy = this.me.yaw;
    this.sp = -0.13;
    this.vel = [0, 0];
    this.items = this.scatter();
    this.show();
  }
  setMe(id) {
    if (this.me) {
      this.me.isPlayer = false;
      this.me.ctl = 'bot';
      this.me.o.slot ||= NAME[this.me.id].o.slot;
    }
    this.id = id;
    this.me = this.P[id];
    this.me.isPlayer = true;
    this.me.ctl = 'me';
    this.me.mood = 'follow';
  }
  get list() {
    return Object.values(this.P);
  }
  get everyone() {
    return this.X ? [...this.list, this.X] : this.list;
  }
  ent(id) {
    return id === 'X' ? this.X : this.P[id];
  }
  d(a, b) {
    return Math.hypot(this.W.wrap(a[0], b[0]), this.W.wrap(a[2] ?? a[1], b[2] ?? b[1]));
  }
  // batteries and cones lying about: the same for everybody, the host only tells which are gone
  scatter() {
    const r = rngFrom(4242),
      L = [],
      free = (x, z) => {
        const p = [x, 0, z];
        return !this.W.collide(p, 0.3) && POSTS.every((q) => this.d(p, [q[0], 0, q[1]]) > 2) && this.d(p, [FIRE[0], 0, FIRE[1]]) > 2;
      };
    for (let i = 0; i < 26;) {
      const x = r() * WS,
        z = r() * WS;
      if (!free(x, z)) continue;
      L.push({ k: i < 9 ? 'bat' : 'cone', x, z, a: r() * 6.28 });
      i++;
    }
    return L;
  }
  show() {
    const W = this.W,
      B = W.props.bat,
      C = W.props.cone,
      T = W.props.s_therm;
    B.length = C.length = T.length = W.props.ball.length = 0;
    for (const i of this.items)
      if (i && !i.gone)
        (i.k === 'bat' ? B : C).push([
          i.x,
          W.height(i.x, i.z) + (i.k === 'bat' ? 0.012 : 0.03),
          i.z,
          1,
          Math.cos(i.a),
          Math.sin(i.a),
          2,
          0.5,
        ]);
    if (this.therm === 1) {
      const p = POSTS[this.thermAt ?? 3],
        x = p[0] + Math.cos(p[2]) * 0.62,
        z = p[1] - Math.sin(p[2]) * 0.62;
      T.push([x, W.height(x, z), z, 1, Math.cos(1.2), Math.sin(1.2), 1, 0.5]);
    }
    this.still = [B.length, C.length];
  }
  // --- telling everybody -------------------------------------------------------------------------------------------
  emit(...a) {
    this.fx(...a);
    this.log.push([++this.seq, ...a]);
    if (this.log.length > 12) this.log.shift();
  }
  later(t, f) {
    this.timers.push([this.t + t, f]);
  }
  // cat = kind of line, who = character or 'X'; returns how long it takes
  say(cat, who, o = {}) {
    const p = this.ent(who);
    let key = o.key;
    if (!key) {
      const l = LINES[cat]?.[o.as || who];
      if (!l) return 0;
      const n =
        o.n ?? (l.length > 1 ? (this['n_' + cat + who] = ((this['n_' + cat + who] ?? Math.floor(this.r() * l.length)) + 1) % l.length) : 0);
      key = `${cat}.${o.as || who}.${n}`;
    }
    const at = o.at || p?.pos || this.me.pos,
      d = this.dur(key);
    this.busy = Math.max(this.busy, this.t + d);
    if (who !== 'X' && !/^(tape|boy)/.test(key)) this.last = key;
    this.emit('say', key, who, +at[0].toFixed(1), +at[2].toFixed(1), o.loud ? 1 : 0);
    return d;
  }
  // several lines one after another: [cat, who, options, pause before]
  chain(list, t = 0, end) {
    const next = (i) => {
      if (i >= list.length) return end?.();
      const [cat, who, o = {}, gap = 0.25] = list[i];
      this.later(gap, () => {
        if (who !== 'X' ? !this.ent(who) && !o.at : !this.X) return next(i + 1);
        const d = this.say(cat, who, o);
        o.then?.();
        this.later(d, () => next(i + 1));
      });
    };
    this.later(t, () => next(0));
  }
  bots(f = () => true) {
    return this.list.filter((p) => p.ctl === 'bot' && !p.lost && !p.sulk && f(p));
  }
  any(a) {
    return a[(this.r() * a.length) | 0];
  }
  get humans() {
    return this.list.filter((p) => p.ctl !== 'bot');
  }
  near(p, list = this.humans) {
    let b = null,
      m = 1e9;
    for (const q of list)
      if (q !== p) {
        const d = this.d(p.pos, q.pos);
        if (d < m) {
          m = d;
          b = q;
        }
      }
    return [b, m];
  }
  // free ground about `dist` metres from p, off the paths of the story
  spot(p, dist, ang) {
    for (let k = 0; k < 40; k++) {
      const a = ang === undefined ? this.r() * 6.283 : ang + (this.r() - 0.5) * (0.5 + k * 0.06),
        d = dist * (0.9 + this.r() * 0.25),
        q = [p[0] + Math.sin(a) * d, 0, p[2] + Math.cos(a) * d],
        t = q.slice();
      if (!this.W.collide(t, 1.1 - k * 0.015) && this.d(q, [FIRE[0], 0, FIRE[1]]) > 4) return q;
    }
    return [p[0] + dist, 0, p[2]];
  }
  black(t, toast) {
    this.emit('black', t);
    if (toast) this.later(t + 1, () => this.emit('toast', toast));
  }
  phase(n) {
    this.ph = n;
    this.pt = 0;
  }
  // --- one step ----------------------------------------------------------------------------------------------------
  step(dt, inp) {
    this.t += dt;
    this.pt += dt;
    this.move(dt, inp);
    const me = this.me,
      all = this.everyone;
    for (const q of all)
      if (q !== me) {
        // everybody lives in the copy of the forest nearest to me
        const kx = Math.round((me.pos[0] - q.pos[0]) / WS),
          kz = Math.round((me.pos[2] - q.pos[2]) / WS);
        if (kx || kz) q.shift(kx * WS, kz * WS);
      }
    for (const q of all) {
      if (q === me) continue;
      if (q.net && (q.ctl === 'net' || !this.host)) q.puppet(dt, this.W, this.netAt(q));
      else if (this.host) this.think(q, dt, all);
      else q.update(dt, this.W);
      for (const o of all)
        if (o !== q && !q.net) {
          const x = q.pos[0] - o.pos[0],
            z = q.pos[2] - o.pos[2],
            d = Math.hypot(x, z);
          if (d < 0.62 && d > 1e-4) {
            q.pos[0] += (x / d) * (0.62 - d);
            q.pos[2] += (z / d) * (0.62 - d);
          }
        } // nobody walks through anybody
    }
    this.torches(dt);
    this.balls = smooth(20, 60, this.snowT);
    this.flight(dt);
    this.pick();
    if (this.host) this.story(dt);
    if (this.snowT >= 0) this.snowT += dt;
  }
  netAt(q) {
    const n = q.net,
      me = this.me.pos;
    return { ...n, x: me[0] + this.W.wrap(n.x, me[0]), z: me[2] + this.W.wrap(n.z, me[2]) };
  }
  move(dt, inp) {
    const me = this.me,
      W = this.W,
      mx = clamp(inp.x, -1, 1),
      my = clamp(inp.y, -1, 1),
      free = me.down < 0.25 && !this.crank && this.ph < 6,
      sp = free ? (inp.run ? 2.75 : 1.4) : 0;
    this.sy = lerp(this.sy, inp.yaw, damp(12, dt));
    this.sp = lerp(this.sp, inp.pitch, damp(12, dt));
    me.yaw = this.sy;
    const f = [Math.sin(this.sy), Math.cos(this.sy)],
      r = [-f[1], f[0]],
      l = Math.max(1, Math.hypot(mx, my)),
      tv = [((f[0] * my + r[0] * mx * 0.8) * sp) / l, ((f[1] * my + r[1] * mx * 0.8) * sp) / l];
    this.vel = this.vel.map((v, i) => lerp(v, tv[i], damp(5, dt)));
    const ox = me.pos[0],
      oz = me.pos[2];
    me.pos[0] += this.vel[0] * dt;
    me.pos[2] += this.vel[1] * dt;
    // against a trunk the legs stop too
    this.bump = W.collide(me.pos, 0.28);
    if (this.bump && dt > 0)
      this.vel = [(me.pos[0] - ox) / dt, (me.pos[2] - oz) / dt].map((v, i) =>
        clamp(v, -Math.abs(this.vel[i]) - 0.3, Math.abs(this.vel[i]) + 0.3),
      );
    me.v = Math.hypot(...this.vel);
    me.stat.dist += me.v * dt;
    // running through roots at night ends the usual way
    if (me.v > 2.3 && (this.tripAt -= dt) < 0 && this.r() < dt * 0.05) {
      this.tripAt = 55;
      this.trip(me);
      this.act('trip');
    }
    if (me.downTo && (me.lie -= dt) < 0) me.downTo = 0;
    me.crouchTo = inp.crouch ? 1 : 0;
    me.look = [0, this.sp * 0.6];
    me.aim = [0.03, this.sp - 0.1];
    me.crank = !!this.crank;
    me.update(dt, W);
  }
  trip(p) {
    p.downTo = 1;
    p.lie = 0.9;
    p.stat.trip++;
  }
  think(q, dt, all) {
    if (q.ctl !== 'bot' && q !== this.X) return q.update(dt, this.W);
    const [h] = this.near(q),
      L = q.lead && !q.lead.lost ? q.lead : h || this.me,
      lead = { pos: [q.pos[0] + this.W.wrap(L.pos[0], q.pos[0]), 0, q.pos[2] + this.W.wrap(L.pos[2], q.pos[2])], yaw: L.yaw };
    if (q.downTo && (q.lie -= dt) < 0) q.downTo = 0;
    // by the fire the torches are put out. All but one
    if (this.ph >= 5 && q !== this.X && !q.lost && !q.sulk) {
      const d = this.d(q.pos, [FIRE[0], 0, FIRE[1]]);
      if (d < 5 && !q.doused) ((q.doused = 1), (q.bulb.on = false));
      else if (d > 7 && q.doused) ((q.doused = 0), (q.bulb.on = true));
    }
    q.think(dt, this.W, lead, all);
  }
  torches(dt) {
    const x = this.X;
    for (const p of this.everyone) {
      if (p.ctl === 'net') continue; // its owner tells
      if (!this.host && p !== this.me) continue;
      const by = x && p !== x && !x.gone && this.d(p.pos, x.pos) < 5.5,
        b = p.bulb;
      b.update(
        dt,
        (p === this.me ? 1 : 0.7) * (by ? 3 : 1) * (this.ph === 0 || this.ph === 6 ? 0 : 1),
        this.ph === 0 ? 0 : by ? 4.5 : p === this.me ? 1 : 0.7,
      );
      for (const s of b.sounds) this.fx('sfx', 't_' + s, p.pos[0], p.pos[2], p === this.me ? 1 : 0.5);
      if (p === this.me && b.dead && !this.toldSlap && b.sounds.includes('pop')) {
        this.toldSlap = 1;
        this.fx('toast', 'slap');
      }
      if (this.host && p.ctl === 'bot' && p !== x && b.sounds.includes('buzz') && this.quiet() && this.r() < 0.5)
        this.later(0.7, () => this.say('bad', p.id));
      b.sounds.length = 0;
      // a friend slaps their own torch
      if (p.ctl === 'bot' && b.dead && this.r() < dt * 0.6) {
        p.gesture('smack');
        b.slap();
      }
      if (this.host && p.ctl === 'bot' && p !== x && b.ch <= 0 && !p.lost && (p.asked = (p.asked ?? 1) - dt) < 0) {
        p.asked = 45;
        this.say('dead', p.id);
      }
    }
  }
  quiet() {
    return this.t > this.busy + 0.6 && !this.tape && this.ph < 6;
  }
  // --- things in the air -------------------------------------------------------------------------------------------
  throwIt() {
    const me = this.me,
      snow = this.balls > 0.5;
    if (this.ph < 1 || this.ph > 5 || this.t < (this.thrown || 0) || (!snow && this.cones < 1)) return false;
    this.thrown = this.t + 0.9;
    if (!snow) this.cones--;
    me.gesture('throw');
    const go = () => {
      const c = me.camPos,
        y = this.sy,
        p = this.sp + 0.1,
        v = 13,
        d = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)],
        side = [Math.cos(y) * 0.12, 0, -Math.sin(y) * 0.12],
        a = [c[0] + side[0] + d[0] * 0.35, c[1] + 0.12 + d[1] * 0.35, c[2] + side[2] + d[2] * 0.35, d[0] * v, d[1] * v, d[2] * v].map(
          (x) => +x.toFixed(2),
        );
      this.launch(...a, snow ? 1 : 0, this.id);
      this.act('throw', ...a, snow ? 1 : 0);
    };
    this.swing = [this.t + 0.24, go]; // it leaves the hand in the middle of the swing
    return true;
  }
  launch(x, y, z, a, b, c, snow, who) {
    this.fly.push({ p: [x, y, z], v: [a, b, c], snow, who, t: 0, s: this.r() * 6 });
    this.fx('sfx', 'whoosh', x, z, 0.6);
  }
  flight(dt) {
    const W = this.W,
      go = this.swing;
    if (go && this.t >= go[0]) {
      this.swing = null;
      go[1]();
    }
    W.props.cone.length = this.still[1];
    W.props.ball.length = 0;
    for (const f of this.fly) {
      f.t += dt;
      f.v[1] -= 9.8 * dt;
      for (let i = 0; i < 3; i++) f.p[i] += f.v[i] * dt;
      if (f.t > 0.05)
        for (const q of this.everyone) {
          if (q.id === f.who && q !== this.X) continue;
          const dx = W.wrap(f.p[0], q.pos[0]),
            dz = W.wrap(f.p[2], q.pos[2]),
            y0 = W.height(q.pos[0], q.pos[2]),
            top = q.P?.head ? q.P.head[1] + 0.2 : y0 + 1.7;
          if (Math.hypot(dx, dz) < 0.34 && f.p[1] < top && f.p[1] > y0) {
            f.dead = 1;
            this.fx('sfx', f.snow ? 'splat' : 'thud', f.p[0], f.p[2], 1);
            if (this.host) this.struck(q, f);
            break;
          }
        }
      const t = [f.p[0], 0, f.p[2]];
      if (!f.dead && f.p[1] < W.height(t[0], t[2]) + 0.03) {
        f.dead = 1;
        this.fx('sfx', 'leaf', t[0], t[2], 0.6);
        if (!f.snow) this.items.push({ k: 'cone', x: t[0], z: t[2], a: f.s, own: 1 });
      } else if (!f.dead && f.t > 0.1 && W.collide(t, 0.02)) {
        f.dead = 1;
        this.fx('sfx', 'thud', t[0], t[2], 0.8);
        if (!f.snow) this.items.push({ k: 'cone', x: t[0], z: t[2], a: f.s, own: 1 });
      }
      if (f.dead) continue;
      const a = f.s + f.t * 9;
      (f.snow ? W.props.ball : W.props.cone).push([f.p[0], f.p[1], f.p[2], 1, Math.cos(a), Math.sin(a), 1, 0.5]);
    }
    if (this.fly.some((f) => f.dead)) {
      this.fly = this.fly.filter((f) => !f.dead);
      this.show();
    }
  }
  struck(q, f) {
    const who = this.P[f.who];
    if (who) who.stat.hit++;
    if (q === this.X) {
      // no "ow", he only looks
      q.stare = { p: () => who.pos, t: 5, up: 0.02 };
      return;
    }
    this.emit('gest', q.id, 'flinch');
    if (q.ctl === 'bot' && who) q.lookAt(() => who.pos, 2.4);
    if (this.t > (q.ow || 0)) {
      q.ow = this.t + 2.5;
      this.later(0.12, () => this.say('hit', q.id));
    }
  }
  pick() {
    const m = this.me.pos;
    this.items.forEach((i, n) => {
      if (i.gone || Math.hypot(this.W.wrap(i.x, m[0]), this.W.wrap(i.z, m[2])) > 0.75) return;
      if (i.k === 'cone' && this.cones >= 6) return;
      if (this.t < (i.at || 0)) return;
      i.gone = 1;
      if (i.k === 'bat') {
        this.bat++;
        this.me.stat.bat++;
      } else this.cones++;
      this.me.gesture('dig');
      this.fx('sfx', i.k === 'bat' ? 'take' : 'leaf', m[0], m[2], 0.8);
      this.fx('got', i.k);
      if (!i.own) this.act('take', n);
      this.show();
    });
  }
  // --- what the player can do right now, at most two things --------------------------------------------------------
  aimed(max = 3.8) {
    const m = this.me.pos;
    let b = null,
      s = 0.24;
    for (const q of this.everyone) {
      if (q === this.me) continue;
      const x = this.W.wrap(q.pos[0], m[0]),
        z = this.W.wrap(q.pos[2], m[2]),
        d = Math.hypot(x, z),
        a = Math.abs(Math.atan2(Math.sin(Math.atan2(x, z) - this.sy), Math.cos(Math.atan2(x, z) - this.sy)));
      if (d < max && a < Math.max(s, 0) && a < 0.12 + 0.3 / Math.max(1, d)) {
        s = a;
        b = q;
      }
    }
    return b;
  }
  tag(q) {
    return q === this.X ? 'X' : q.id;
  }
  context() {
    const L = [],
      m = this.me,
      A = (k, label, hold, a) => L.push({ k, label, hold, a });
    if (this.ph < 1 || this.ph > 5 || m.down > 0.3) return L;
    for (const q of this.list) {
      if (q === m || this.d(q.pos, m.pos) > 3) continue;
      if (q.lost && q.ctl === 'bot') A('help', `Помочь: ${q.c.name}`, 1, q.id);
      else if (q.sulk) A('sorry', `Извиниться: ${q.c.name}`, 1.2, q.id);
      else if (q.ctl === 'bot' && q.bulb.ch <= 0.02 && this.bat > 0) A('give', `Дать батарейки ${q.c.dat}`, 0.8, q.id);
    }
    const i = POSTS.findIndex((p, n) => this.posts[n] < 1 && this.d(m.pos, [p[0], 0, p[1]]) < 1.75);
    if (i >= 0 && this.ph === 2 && !this.tape) A('crank', 'Крутить ручку', 0, i);
    if (this.therm === 1 && this.d(m.pos, [POSTS[this.thermAt][0], 0, POSTS[this.thermAt][1]]) < 1.9) A('therm', 'Забрать термос', 0.7);
    if (this.ph === 5 && this.d(m.pos, [FIRE[0], 0, FIRE[1]]) < 3) A('leave', 'Посчитаться и уйти', 1.8);
    const q = this.ph >= 2 && !this.tape ? this.aimed() : null;
    if (q && !q.lost && !q.sulk && !q.gone) {
      if (this.therm === 2 && this.ph === 5) A('tea', `Налить чаю: ${q.c.name}`, 1.6, this.tag(q));
      if (this.done > 0) A('accuse', '«Ты лишний!»', 1.4, this.tag(q));
    }
    if (this.ph === 4 && !m.inside) A('coat', 'Вывернуть куртку', 1.5);
    if (m.bulb.ch < 0.3 && this.bat > 0) A('swap', 'Сменить батарейки', 0.9);
    return L.slice(0, 2);
  }
  // my own action: does what concerns me at once, the rest goes to the host
  use(c) {
    const m = this.me;
    if (c.k === 'swap' || c.k === 'give') this.bat--;
    if (c.k === 'swap') {
      m.bulb.fill();
      m.bulb.on = true;
      return this.fx('sfx', 't_back', m.pos[0], m.pos[2], 1);
    }
    if (c.k === 'coat') m.inside = true;
    this.act(c.k, c.a);
  }
  voice() {
    if (this.t < this.voiceAt || this.ph < 1 || this.ph > 5) return false;
    this.voiceAt = this.t + 5;
    this.act('voice');
    return true;
  }
  torch() {
    const m = this.me,
      b = m.bulb;
    if (b.on && b.faulty) {
      m.gesture('smack');
      m.stat.slap++;
      this.fx('sfx', 'slap', m.pos[0], m.pos[2], 1);
      const ok = b.slap();
      this.act('slap');
      return ok ? 'fixed' : 'slap';
    }
    b.on = !b.on;
    this.fx('sfx', 'click', m.pos[0], m.pos[2], 0.7);
    return b.on ? 'on' : 'off';
  }
  act(k, ...a) {
    if (this.host) return this.acted(this.id, k, ...a);
    this.queue.push([++this.qn, k, ...a]);
    if (this.queue.length > 8) this.queue.shift();
  }
  // --- the host answers an action of any player --------------------------------------------------------------------
  acted(id, k, ...a) {
    const p = this.P[id],
      q = this.ent(a[0]);
    if (!p) return;
    if (k === 'voice') return this.call(p);
    if (k === 'throw') {
      if (id !== this.id) {
        this.launch(...a.slice(0, 7), id);
        this.emit('thr', ...a.slice(0, 7), id);
      } else this.emit('thr', ...a.slice(0, 7), id);
    } else if (k === 'take') {
      const i = this.items[a[0]];
      if (i) i.gone = 1;
      this.show();
    } else if (k === 'slap') this.emit('gest', id, 'smack');
    else if (k === 'trip') {
      this.emit('trip', id);
      this.later(0.7, () => this.say('trip', id));
    } else if (k === 'help' && q?.lost) this.found(q, p);
    else if (k === 'sorry' && q?.sulk) {
      q.sulk = 0;
      q.mood = 'follow';
      q.bulb.on = true;
      this.say('sorry', q.id);
    } else if (k === 'give' && q) {
      q.bulb.fill();
      q.bulb.on = true;
      p.stat.help++;
      this.emit('gest', q.id, 'wave');
    } else if (k === 'coat') {
      p.inside = true;
      this.emit('sfx', 'cloth', p.pos[0], p.pos[2], 1);
      if (LINES.coat[id]) this.say('coat', id);
    } else if (k === 'therm' && this.therm === 1) {
      this.therm = 2;
      this.show();
      this.emit('got', 'therm', id);
      const g = this.P.gosha;
      this.chain(
        [
          ['therm', id === 'gosha' || g.lost ? id : 'gosha'],
          ['therm', this.any(this.bots((b) => b.id !== 'gosha'))?.id || id],
        ],
        0.3,
      );
      this.later(8, () => this.emit('toast', 'tea'));
    } else if (k === 'accuse' && q) this.accuse(p, q);
    else if (k === 'tea' && q) this.tea(p, q);
    else if (k === 'leave') this.leave(p);
  }
  call(p) {
    p.stat.voice++;
    this.emit('gest', p.id, 'wave');
    const away = this.list.filter((q) => q.lost && q !== p && q.ctl === 'bot'),
      by = this.list
        .filter((q) => q !== p && !q.lost && !q.sulk && q.ctl === 'bot' && this.d(q.pos, p.pos) < 15)
        .sort((a, b) => this.d(a.pos, p.pos) - this.d(b.pos, p.pos));
    const X = this.X && !this.X.gone && this.d(this.X.pos, p.pos) < 16 ? this.X : null,
      rolling = this.ph > 1 && !this.tape,
      L = [];
    let t = this.say(rolling ? 'roll' : 'shout', p.id, { loud: 1 });
    // he answers where the missing one would, and only with words somebody has already said
    if (rolling) {
      by.forEach((q) => L.push(['here', q.id, { then: () => q.lookAt(() => p.pos, 1.5) }, 0.15]));
      if (X) L.splice(X.mode === 'dup' ? L.length : Math.floor(this.r() * (L.length + 1)), 0, null);
    }
    for (const q of away)
      L.push([this.ph === 1 ? 'answer' : X?.as === q.id ? 'notme' : 'lost', q.id, { loud: 1, then: () => this.flare(q) }, 0.5]);
    const go = (i) => {
      if (i >= L.length) return;
      if (L[i]) {
        const [cat, who, o, gap] = L[i];
        this.later(gap, () => {
          const d = this.say(cat, who, o);
          o.then();
          this.later(d, () => go(i + 1));
        });
      } else
        this.later(0.9, () => {
          if (!this.X) return go(i + 1);
          const d = this.say('', 'X', { key: this.last });
          this.later(d, () => go(i + 1));
        });
    };
    this.later(t + 0.3, () => go(0));
  }
  // a lost friend shows where they are
  flare(q) {
    this.emit('rip', +q.pos[0].toFixed(1), +q.pos[2].toFixed(1), 0);
    if (q.bulb.ch > 0) {
      q.bulb.on = true;
      const p = this.near(q)[0];
      if (p) q.lookAt(() => p.pos, 5);
    }
    q.gesture('wave');
  }
  found(q, by) {
    q.lost = false;
    q.mood = 'follow';
    q.crouchTo = 0;
    q.until = 0;
    q.asked = 45;
    if (q.bulb.ch < 0.5) q.bulb.fill(0.7);
    q.bulb.on = true;
    if (by) by.stat.help++;
    this.emit('sfx', 'cloth', q.pos[0], q.pos[2], 0.6);
    this.say(this.ph === 1 ? 'found' : 'saved', q.id);
    if (by) q.lookAt(() => by.pos, 3);
    if (this.ph === 1 && !this.list.some((p) => p.lost)) this.later(4.5, () => this.count());
  }
  lose(q, p) {
    if (q.ctl === 'net' || q === this.me) {
      this.emit('tp', q.id, +p[0].toFixed(1), +p[2].toFixed(1));
      if (q === this.me) q.place(p[0], p[2]);
      q.lost = true;
      q.away = this.t + 4; // the news needs a moment to reach the other screen
      return;
    }
    q.place(p[0], p[2], this.r() * 6.28);
    q.lost = true;
    q.mood = this.r() < 0.5 ? 'hide' : 'wait';
    q.crouchTo = q.mood === 'hide' ? 1 : 0;
    q.cry = 14 + this.r() * 10;
    if (q.mood === 'hide') q.bulb.on = false;
  }
  // everybody is back: count off, and somebody else goes on counting
  count() {
    if (this.ph !== 1) return;
    this.phase(1.5);
    const ids = [this.id, ...IDS.filter((i) => i !== this.id)];
    this.list.forEach((q) => q.ctl === 'bot' && (q.mood = 'wait'));
    const me = this.me,
      back = [me.pos[0] - Math.sin(me.yaw) * 7, 0, me.pos[2] - Math.cos(me.yaw) * 7];
    this.chain(
      ids.map((id, i) => ['n' + (i + 1), id, {}, 0.12]),
      0.4,
      () => {
        this.later(1.5, () => {
          this.say('boy', 'far', { key: 'boy.boy.0', at: back });
          this.later(1.1, () => {
            this.black(1.6);
            this.later(2.6, () => {
              const b = this.bots();
              this.chain(
                [
                  ['five', (b.find((x) => x.id === 'gosha') || b[0] || me).id],
                  ['five', (b.find((x) => x.id === 'max') || b[1] || me).id],
                ],
                0,
                () => {
                  this.phase(2);
                  this.list.forEach((q) => !q.lost && q.ctl === 'bot' && (q.mood = 'follow'));
                  this.nx = 1e9; // the first one comes after the first tape
                },
              );
            });
          });
        });
      },
    );
  }
  // --- the Extra ---------------------------------------------------------------------------------------------------
  // dup: a second copy of somebody joins the line. rep: he takes the place of a friend who is led away.
  appear(mode, as) {
    const me = this.me,
      pool = this.list.filter(
        (q) =>
          !q.lost &&
          !q.sulk &&
          (mode === 'dup' || q.ctl === 'bot' || this.humans.length > 1) &&
          !(mode === 'rep' && q === me && this.humans.length < 2),
      );
    const src = as
      ? this.P[as]
      : this.any(pool.filter((q) => q.id !== this.lastAs).length ? pool.filter((q) => q.id !== this.lastAs) : pool);
    if (!src) return;
    const o = NAME[src.id].o,
      X = this.make(src.id, { slot: [(o.slot?.[0] ?? 0) + 0.8, 5.2], still: 1, seed: o.seed + 5 });
    X.mode = mode;
    X.as = this.lastAs = src.id;
    X.bulb.steady = true;
    X.ctl = 'bot';
    X.age = 0;
    X.watch = 6;
    if (mode === 'dup') {
      const h = this.near(src)[0] || me,
        p = this.spot(h.pos, 14, h.yaw + Math.PI);
      X.place(p[0], p[2], h.yaw);
      X.inside = false;
      this.X = X;
    } else {
      // everybody's torch goes out for a moment
      this.black(1.5, this.shows < 3 ? 'black' : '');
      this.later(0.7, () => {
        X.place(src.pos[0], src.pos[2], src.yaw);
        X.mood = 'follow';
        this.lose(src, this.spot(src.pos, 23));
        this.X = X;
      });
    }
    this.shows++;
    this.emit('sfx', 'low', me.pos[0], me.pos[2], 0.8);
  }
  extra(dt) {
    const X = this.X;
    if (!X || X.gone) return;
    X.age += dt;
    const [h, d] = this.near(X),
      src = this.P[X.as];
    // he looks at you while you look away
    if ((X.watch -= dt) < 0 && h) {
      X.watch = 7 + this.r() * 8;
      const a = Math.atan2(this.W.wrap(X.pos[0], h.pos[0]), this.W.wrap(X.pos[2], h.pos[2])) - h.yaw;
      if (Math.cos(a) < 0.75) X.stare = { p: () => [h.pos[0], 0, h.pos[2]], t: 3.5, up: 0.02 };
    }
    if (X.mode === 'dup') {
      if (!X.told && d < 7 && X.age > 6 && this.quiet()) {
        X.told = 1;
        const w = this.bots((q) => q.id !== X.as),
          L = [];
        if (w[0]) L.push(['five', this.any(w).id]);
        if (src.ctl === 'bot' && !src.lost) L.push(['twin', X.as]);
        if (L.length) this.chain(L, 0.3);
        if (!this.hinted) {
          this.hinted = 1;
          this.later(7, () => this.emit('toast', 'hint'));
        }
      }
      // nobody dealt with him: he leads the real one away and stays in his place
      if (X.age > 105 && !src.lost && src.ctl === 'bot' && !src.sulk) {
        this.black(1.5, 'black');
        X.mode = 'rep';
        X.age = 0;
        this.later(0.7, () => this.lose(src, this.spot(src.pos, 22)));
      }
    }
    // the real one is found while he is still here: now there are two of them side by side
    if (X.mode === 'rep' && !src.lost) {
      X.mode = 'dup';
      X.age = 0;
      X.told = 0;
    }
  }
  accuse(p, q) {
    if (q.gone || this.ph > 5) return;
    this.emit('gest', p.id, 'point');
    if (q !== this.X) {
      p.stat.wrong++;
      this.later(0.4, () => this.say('wrong', q.id));
      if (q.ctl === 'bot') {
        q.sulk = 1;
        q.mood = 'sulk';
        q.bulb.on = false;
        q.lookAt(() => [q.pos[0] * 2 - p.pos[0], 0, q.pos[2] * 2 - p.pos[2]], 6); // turns away
      }
      return;
    }
    p.stat.right++;
    const X = this.X;
    X.gone = 1;
    X.extra = 1; // the light stops answering
    X.mood = 'wait';
    X.v = 0;
    X.stare = { p: () => p.pos, t: 9, up: 0.03 };
    X.bulb.on = false;
    this.emit('face', 1);
    this.emit('sfx', 'reveal', X.pos[0], X.pos[2], 1);
    this.chain(
      [
        ['', 'X', { key: this.last }, 0.7],
        ['', 'X', { key: 'boy.boy.' + (this.shows % 2 ? 3 : 1) }, 0.5],
      ],
      0,
      () => {
        this.black(0.9);
        this.later(0.45, () => {
          if (!this.X) return;
          for (const s of [-0.2, 0.25])
            this.items.push({ k: 'bat', x: X.pos[0] + s, z: X.pos[2] + s * 0.6, a: this.r() * 6, at: this.t + 1 });
          this.X = null;
          this.nx = 50 + this.r() * 45;
          this.show();
        });
        const b = this.any(this.bots()),
          src = this.P[X.as];
        this.later(2, () => b && this.say('gone', b.id));
        if (src.lost) this.later(5.5, () => src.lost && (src.ctl === 'bot' ? this.say('lost', src.id, { loud: 1 }) : 0, this.flare(src)));
      },
    );
  }
  tea(p, q) {
    if (q !== this.X) {
      this.emit('gest', q.id, 'wave');
      return this.say('here', q.id);
    }
    const X = this.X;
    X.gone = 1;
    X.mood = 'wait';
    X.stare = { p: () => p.pos, t: 20, up: 0.05 };
    this.emit('sfx', 'pour', X.pos[0], X.pos[2], 1);
    this.phase(6);
    this.later(2.2, () => {
      this.say('boy', 'X', { key: 'boy.boy.2' });
      this.later(4.6, () => this.finish('tea'));
    });
  }
  leave(p) {
    if (this.ph !== 5) return;
    const lost = this.list.filter((q) => q.lost || q.sulk),
      X = this.X && !this.X.gone ? this.X : null;
    if (lost.some((q) => !(X && X.mode === 'rep' && X.as === q.id))) {
      this.emit('toast', 'nobody');
      return;
    }
    this.phase(6);
    const here = this.list.filter((q) => !q.lost),
      L = here.map((q, i) => ['n' + (i + 1), q.id, {}, 0.2]);
    if (X) L.push(['', 'X', X.mode === 'dup' ? { key: 'boy.boy.0' } : { key: `n${here.length}.${here.at(-1).id}.0` }, 1]);
    this.chain(L, 0.3, () => this.later(1.4, () => this.finish(X ? (X.mode === 'dup' ? 'five' : 'three') : 'four', X?.as)));
  }
  finish(kind, as) {
    const st = {};
    for (const p of this.list) st[p.id] = [p.ctl === 'bot' ? 0 : 1, ...Object.values(p.stat).map((x) => Math.round(x))];
    this.emit('end', kind, as || '', Math.round(this.t), st);
  }
  // --- story -------------------------------------------------------------------------------------------------------
  story(dt) {
    const due = this.timers.filter((q) => q[0] <= this.t);
    if (due.length) {
      this.timers = this.timers.filter((q) => q[0] > this.t);
      due.forEach((q) => q[1]());
    }
    const me = this.me;
    if (this.ph === 0) {
      if (!this.begun) {
        this.begun = 1;
        const L = [
          ['intro', 'gosha', { n: 0 }, 2.5],
          ['intro', 'lera', {}, 0.5],
          ['intro', 'max', {}, 0.6],
          ['intro', 'gosha', { n: 1 }, 0.5],
          ['intro', 'tema', {}, 0.5],
        ].filter((l) => l[1] !== this.id);
        this.chain(L, 0, () => this.later(1.2, () => this.split()));
      }
      return;
    }
    // lost friends call now and then, humans are found as soon as they reach somebody
    for (const q of this.list)
      if (q.lost) {
        if (q.ctl !== 'bot') {
          if (this.t < (q.away || 0)) continue;
          if (
            this.d(
              q.pos,
              this.near(
                q,
                this.list.filter((o) => !o.lost),
              )[0]?.pos || [1e3, 0, 1e3],
            ) < 3
          ) {
            q.lost = false;
            q.stat.help++;
          }
          continue;
        }
        if ((q.cry -= dt) < 0) {
          q.cry = 24 + this.r() * 12;
          if (this.quiet()) {
            this.say(this.ph === 1 ? 'answer' : this.X?.as === q.id ? 'notme' : 'lost', q.id, { loud: 1 });
            this.flare(q);
          }
        }
        const [h, d] = this.near(q);
        // the ones who only wait come up to you themselves
        if (h && !h.lost && d < 3.4 && q.mood === 'wait') this.found(q, h);
      } else if (q.sulk && this.near(q)[1] > 17) {
        q.sulk = 0;
        q.lost = true;
        q.mood = 'hide';
        q.crouchTo = 1;
        q.cry = 8;
      }
    this.extra(dt);
    this.glare(dt);
    if (this.ph === 2) this.radio(dt);
    if (this.ph === 4) this.coats(dt);
    if (this.ph === 5) this.fire = Math.min(1, this.fire + dt / 5);
    // when he comes again
    if ((this.ph === 2 || this.ph === 5) && !this.X && !this.tape && !this.list.some((q) => q.lost || q.sulk) && (this.nx -= dt) < 0) {
      this.nx = 60;
      this.appear(
        this.ph === 5
          ? (this.fireN = (this.fireN ?? (this.r() < 0.5 ? 1 : 0)) + 1) % 2
            ? 'rep'
            : 'dup'
          : this.shows === 0
            ? 'dup'
            : this.shows === 1
              ? 'rep'
              : this.r() < 0.4
                ? 'dup'
                : 'rep',
      );
    }
    // somebody hurries after you and falls
    for (const q of this.bots())
      if (q.v > 1.9 && !q.downTo && this.t > (this.fell || 40) && this.r() < dt * 0.04) {
        this.fell = this.t + 70;
        this.trip(q);
        this.emit('trip', q.id);
        this.later(0.7, () => this.say('trip', q.id));
      }
    if (this.quiet() && this.ph === 2 && this.t > this.chatAt) {
      this.chatAt = this.t + 32 + this.r() * 25;
      const b = this.any(this.bots((q) => this.near(q)[1] < 9));
      if (b) {
        this.say('chat', b.id);
        // he likes the sound of it
        if (this.X && !this.X.gone && this.r() < 0.6) {
          const k = this.last;
          this.later(this.dur(k) + 1.6, () => this.X && !this.X.gone && this.say('', 'X', { key: k }));
        }
      }
    }
    if (this.t > (this.odd ?? 90)) {
      this.odd = this.t + 45 + this.r() * 50;
      const a = this.r() * 6.28;
      this.emit('sfx', this.any(['behind', 'crack', 'owl']), me.pos[0] + Math.sin(a) * 7, me.pos[2] + Math.cos(a) * 7, 0.8);
    }
  }
  // torch in the face: people shield their eyes, he does not even blink
  glare(dt) {
    for (const h of this.humans) {
      if (h.bulb.level < 0.3 || !h.lightPos) continue;
      for (const q of this.everyone) {
        if (q === h || q.lost) continue;
        const x = this.W.wrap(q.pos[0], h.pos[0]),
          z = this.W.wrap(q.pos[2], h.pos[2]),
          d = Math.hypot(x, z);
        if (d > 4.2 || d < 0.4 || !q.P?.head) continue;
        const v = [x / d, (q.P.head[1] - h.lightPos[1]) / d, z / d],
          n = Math.hypot(...v),
          c = (v[0] * h.lightDir[0] + v[1] * h.lightDir[1] + v[2] * h.lightDir[2]) / n,
          face = -(x * Math.sin(q.yaw) + z * Math.cos(q.yaw)) / d;
        q.glare = c > 0.95 && face > 0.25 ? (q.glare || 0) + dt : 0;
        if (q.glare > 0.7 && this.t > (q.blind || 0)) {
          q.blind = this.t + 16;
          q.glare = 0;
          if (q === this.X) q.stare = { p: () => h.pos, t: 5, up: 0.03 };
          else {
            this.emit('gest', q.id, 'shield');
            if (q.ctl === 'bot' && this.quiet()) this.say('eyes', q.id);
          }
        }
      }
    }
  }
  // the torches die together, and when they come back the friends are gone
  split() {
    this.black(3.2);
    this.emit('sfx', 'low', this.me.pos[0], this.me.pos[2], 1);
    this.later(1.6, () => {
      this.phase(1);
      const a0 = this.r() * 6.28,
        B = this.list.filter((p) => p !== this.me);
      const order = B.sort(() => this.r() - 0.5);
      order.forEach((q, i) => {
        const p = this.spot(this.me.pos, 17 + i * 4, a0 + i * 2.1);
        this.lose(q, p);
        if (q.ctl === 'bot') {
          // the last one sits in the dark and has to be helped up
          q.mood = i === 2 ? 'hide' : 'wait';
          q.crouchTo = i === 2 ? 1 : 0;
          q.bulb.on = i !== 2;
          q.cry = 9 + i * 8;
        }
      });
    });
  }
  // who turns the handle of which post, and the tapes
  radio(dt) {
    if (this.tape) return;
    for (let i = 0; i < 4; i++) {
      if (this.posts[i] >= 1) continue;
      const at = [POSTS[i][0], 0, POSTS[i][1]],
        who = this.humans.filter((h) => h.cranking === i + 1 && this.d(h.pos, at) < 2.2);
      const help = who.length ? this.bots((b) => this.d(b.pos, at) < 5).length : 0;
      if (!who.length) {
        this.posts[i] = Math.max(0, this.posts[i] - dt * 0.03);
        continue;
      }
      who.forEach((h) => (h.stat.crank += dt));
      // the post does not talk while he stands near
      const mute = this.X && !this.X.gone && this.d(this.X.pos, at) < 11;
      if (mute && this.t > (this.muted || 0)) {
        this.muted = this.t + 40;
        this.emit('toast', 'mute');
        this.emit('sfx', 'radio', at[0], at[2], 1.5);
      }
      this.posts[i] = Math.min(mute ? 0.9 : 1, this.posts[i] + (dt / 9) * (who.length + 0.25 * help) * (mute ? 0.3 : 1));
      if (this.posts[i] >= 1) this.play(i, at);
    }
  }
  play(i, at) {
    const n = this.done;
    this.tape = { i, n };
    this.emit('sfx', 'tape', at[0], at[2], 1);
    this.bots().forEach((b, k) => {
      const a = POSTS[i][2] + 0.4 + (k - 1) * 0.75;
      b.mood = 'goto';
      b.to = [b.pos[0] + this.W.wrap(at[0] + Math.sin(a) * 2, b.pos[0]), b.pos[2] + this.W.wrap(at[2] + Math.cos(a) * 2, b.pos[2])];
      b.lookAt(() => [b.pos[0] + this.W.wrap(at[0], b.pos[0]), 0, b.pos[2] + this.W.wrap(at[2], b.pos[2])], 40);
    });
    this.emit('note', n);
    this.chain(
      [
        ['tape' + n, 'post', { as: 'nik', at }, 1.2],
        ['tape' + n, 'post', { as: 'vera', at }, 0.5],
      ],
      0,
      () => {
        this.tape = null;
        this.done++;
        this.emit('sfx', 'stop', at[0], at[2], 1);
        this.emit('gift', '*', 1);
        this.bots().forEach((b) => {
          b.mood = 'follow';
          b.stare = null;
          b.until = 0;
        });
        const b = () => this.any(this.bots())?.id || this.id;
        if (n === 0) {
          this.nx = 7;
          this.later(1, () => this.say('chat', b(), {}));
        } else if (n === 1) this.nx = 11;
        else if (n === 2) {
          this.snowT = 0;
          this.nx = 28;
          this.later(6, () => {
            const x = this.bots();
            this.chain(
              [
                ['snow', (x.find((q) => q.id === 'lera') || x[0] || this.me).id],
                ['snow', (x.find((q) => q.id === 'gosha') || x[1] || this.me).id],
                ['snow', (x.find((q) => q.id === 'max') || x[2] || this.me).id],
              ],
              0,
            );
            this.later(9, () => this.emit('toast', 'snow'));
          });
        } else if (n === 3) {
          this.therm = 1;
          this.thermAt = i;
          this.show();
          this.phase(4);
          this.coatAt = 1e9;
          this.later(2, () => this.emit('toast', 'coat'));
        }
        this.nx = Math.min(this.nx, 30);
      },
    );
  }
  // jackets: friends copy the first player who does it; the Extra cannot
  coats() {
    const first = this.humans.find((h) => h.inside);
    if (first && this.coatAt > 1e8) {
      this.coatAt = this.t;
      this.bots().forEach((b, i) =>
        this.later(2.6 + i * 3, () => {
          if (b.inside) return;
          b.inside = true;
          this.emit('sfx', 'cloth', b.pos[0], b.pos[2], 0.8);
          this.emit('gest', b.id, 'dig');
          this.say('coat', b.id);
        }),
      );
    }
    if (this.therm < 2 || this.list.some((q) => !q.inside && !q.lost && !q.sulk) || this.pt < 8) return;
    this.phase(5);
    this.list.forEach((q) => (q.inside = true));
    this.nx = 14;
    this.emit('sfx', 'ignite', FIRE[0], FIRE[1], 1);
    const b = this.bots();
    if (b.length)
      this.chain(
        [
          ['fire', this.any(b).id],
          ['fire', b.at(-1).id],
        ],
        2.5,
      );
  }
  goal() {
    const l = this.list.filter((q) => q.lost && q !== this.me && !(this.X && this.X.as === q.id && this.X.mode === 'rep'));
    if (this.ph === 1) return `${GOAL[1]} (${this.list.filter((q) => !q.lost).length - 1} из 3)`;
    if (this.me.lost) return 'Ты один в лесу. Найди своих';
    if (this.ph >= 2 && this.ph < 6 && l.length) return `Потеря: ${l.map((q) => q.c.name).join(', ')}. Зови и иди на голос`;
    if (this.ph === 2) return this.tape ? '' : `${GOAL[2]} (${this.done} из 4)`;
    if (this.ph === 4) return this.therm === 1 ? 'Заберите термос и выверните куртки наизнанку' : GOAL[4];
    if (this.ph === 5 && this.d(this.me.pos, [FIRE[0], 0, FIRE[1]]) < 6) return 'Проверьте, все ли здесь свои, и уходите';
    return GOAL[this.ph] || '';
  }
  // --- network -----------------------------------------------------------------------------------------------------
  mine() {
    const m = this.me,
      f = (x, n = 2) => +x.toFixed(n),
      w = (x) => f(((x % WS) + WS) % WS);
    return {
      c: this.id,
      p: [
        w(m.pos[0]),
        w(m.pos[2]),
        f(m.yaw % 6.2832),
        f(this.sp),
        f(m.v),
        f(m.look[0]),
        f(m.bulb.level),
        f(m.bulb.ch),
        m.inside ? 1 : 0,
        f(m.crouchTo, 0),
        this.crank ? this.crank : 0,
      ],
      q: this.queue,
    };
  }
  body(p) {
    const f = (x, n = 2) => +x.toFixed(n),
      w = (x) => f(((x % WS) + WS) % WS);
    return [
      w(p.pos[0]),
      w(p.pos[2]),
      f(p.yaw % 6.2832),
      f(p.aim[1] + 0.1),
      f(p.v),
      f(p.look[0]),
      f(p.bulb.level),
      f(p.bulb.ch),
      p.inside ? 1 : 0,
      f(p.crouchTo, 0),
      p.crank ? 1 : 0,
      p.lost ? 1 : 0,
      p.sulk ? 1 : 0,
    ];
  }
  snapshot() {
    const B = {};
    for (const p of this.list) B[p.id] = p.ctl === 'bot' ? this.body(p) : [p.lost ? 1 : 0];
    return {
      b: B,
      x: this.X ? [this.X.as, this.X.extra ? 1 : 0, this.X.gone ? 1 : 0, this.X.mode === 'dup' ? 1 : 0, ...this.body(this.X)] : 0,
      s: [
        this.ph,
        this.done,
        +this.snowT.toFixed(1),
        +this.fire.toFixed(2),
        this.therm,
        this.thermAt ?? -1,
        this.tape ? 1 : 0,
        ...this.posts.map((v) => +v.toFixed(2)),
      ],
      i: this.items.map((i, n) => (i.gone && n < 26 ? n : -1)).filter((n) => n >= 0),
      e: this.items.filter((i, n) => n >= 26 && i.k === 'bat' && !i.gone).map((i) => [+i.x.toFixed(1), +i.z.toFixed(1)]),
      l: this.log,
    };
  }
  read(a) {
    return { x: a[0], z: a[1], yaw: a[2], pitch: a[3], v: a[4], look: a[5] };
  }
  wear(p, a) {
    p.net = this.read(a);
    p.bulb.level = clamp(a[6], 0, 1.5);
    p.bulb.ch = clamp(a[7], 0, 1);
    p.inside = !!a[8];
    p.crouchTo = a[9] ? 1 : 0;
    p.crank = !!a[10];
  }
  // everything that arrives from other people is checked before use
  static nums(a, n) {
    return Array.isArray(a) && a.length >= n && a.slice(0, n).every((x) => typeof x === 'number' && isFinite(x) && Math.abs(x) < 1e6);
  }
  fromHost(s) {
    if (!s || typeof s !== 'object' || !Game.nums(s.s, 11)) return;
    const [ph, done, sn, fire, th, ta, tp, ...posts] = s.s;
    if (ph !== this.ph) this.pt = 0;
    const show = th !== this.therm || JSON.stringify(s.i) !== this.lastI || JSON.stringify(s.e) !== this.lastE;
    this.ph = ph;
    this.done = done;
    if (Math.abs(sn - this.snowT) > 2) this.snowT = sn;
    this.fire = fire;
    this.therm = th;
    this.thermAt = clamp(ta | 0, 0, 3);
    this.tape = tp ? {} : null;
    this.posts = posts.slice(0, 4);
    for (const id of IDS) {
      const a = s.b?.[id],
        p = this.P[id];
      if (!Array.isArray(a)) continue;
      if (a.length === 1) p.lost = !!a[0];
      else if (Game.nums(a, 13) && p !== this.me && p.ctl !== 'net') {
        this.wear(p, a);
        p.lost = !!a[11];
        p.sulk = a[12];
      }
    }
    if (Array.isArray(s.x) && NAME[s.x[0]] && Game.nums(s.x.slice(1), 14)) {
      const [as, ex, gone, dup, ...a] = s.x;
      if (!this.X || this.X.as !== as) {
        this.X = this.make(as, { still: 1 });
        this.X.as = as;
        this.X.place(a[0], a[1], a[2]);
      }
      this.wear(this.X, a);
      this.X.extra = ex;
      this.X.gone = gone;
      this.X.mode = dup ? 'dup' : 'rep';
    } else this.X = null;
    if (show && Array.isArray(s.i) && Array.isArray(s.e)) {
      this.lastI = JSON.stringify(s.i);
      this.lastE = JSON.stringify(s.e);
      const own = this.items.slice(26).filter((i) => i.own);
      this.items.length = 26;
      this.items.forEach((i, n) => (i.gone = i.gone || s.i.includes(n)));
      this.items.push(...own);
      for (const e of s.e.slice(0, 8))
        if (Game.nums(e, 2) && !(this.eaten || []).some((q) => q === e.join()))
          this.items.push({ k: 'bat', x: e[0], z: e[1], a: 1, own: 1 });
      this.show();
    }
    if (Array.isArray(s.l))
      for (const e of s.l) {
        if (!Array.isArray(e) || !(e[0] > this.seq)) continue;
        this.seq = e[0];
        const [, k, ...a] = e;
        if (typeof k === 'string') this.remote(k, a);
      }
  }
  remote(k, a) {
    if (k === 'thr') {
      if (a[7] !== this.id && Game.nums(a, 7)) this.launch(...a.slice(0, 8));
      return;
    }
    this.fx(k, ...a);
  }
  // the host reads another player
  fromPeer(id, m) {
    const p = this.P[id];
    if (!p || p === this.me || !m || !Game.nums(m.p, 11)) return;
    p.ctl = 'net';
    this.wear(p, m.p);
    p.cranking = m.p[10];
    p.lightLevel = m.p[6];
    if (!this.host || !Array.isArray(m.q)) return;
    p.seen ??= 0;
    for (const a of m.q) {
      if (!Array.isArray(a) || !(a[0] > p.seen)) continue;
      p.seen = a[0];
      if (
        ['voice', 'throw', 'take', 'slap', 'trip', 'help', 'sorry', 'give', 'coat', 'therm', 'accuse', 'tea', 'leave'].includes(a[1]) &&
        a.slice(2).every((x) => (typeof x === 'number' ? isFinite(x) : typeof x === 'string' && x.length < 8))
      )
        this.acted(id, ...a.slice(1));
    }
  }
  // the one who ran the story has left: go on from what is known
  adopt() {
    this.timers = [];
    this.busy = 0;
    if (this.tape) {
      this.tape = null;
      this.posts = this.posts.map((v) => (v >= 1 && this.done < this.posts.filter((x) => x >= 1).length ? 0.9 : v));
    }
    if (this.ph === 0) this.split();
    else if (this.ph === 1.5) this.phase(2);
    else if (this.ph === 1 && !this.list.some((q) => q.lost)) this.count();
    if (this.X?.gone) this.X = null;
    this.nx = 40;
    this.coatAt = 1e9;
    for (const q of this.list)
      if (q.ctl === 'bot') {
        q.net = null;
        q.mood = q.lost ? 'hide' : q.sulk ? 'sulk' : 'follow';
        q.cry = 10;
        q.bulb.on = !q.sulk;
      }
    if (this.X) {
      this.X.net = null;
      this.X.ctl = 'bot';
      this.X.age = 0;
      this.X.watch = 5;
      this.X.bulb.steady = true;
      this.X.bulb.on = true;
    }
  }
  // somebody else came first for this friend: play another one from the same place
  swap(id) {
    const o = this.me,
      n = this.P[id];
    if (!n || n === o) return;
    this.setMe(id);
    n.net = null;
    n.place(o.pos[0] + 0.8, o.pos[2], o.yaw);
    n.lost = false;
    n.crouchTo = 0;
    n.inside = o.inside;
  }
  // a player left: the computer takes over where they stood
  release(id) {
    const p = this.P[id];
    if (!p || p === this.me) return;
    p.ctl = 'bot';
    p.net = null;
    p.seen = 0;
    p.cranking = 0;
    p.crank = false;
    p.mood = 'follow';
    p.bulb.on = true;
  }
}
