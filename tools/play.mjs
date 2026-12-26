// Plays the whole story without a browser: node tools/play.mjs [seeds]. Checks that every ending can be reached and that nothing gets stuck.
import fs from 'fs';
import { buildWorld, FIRE, POSTS, WS } from '../public/js/world.js';
import { Game, IDS } from '../public/js/game.js';
import { rngFrom } from '../public/js/math.js';
const read = (n) => JSON.parse(fs.readFileSync(new URL('../public/assets/' + n, import.meta.url)));
const pj = read('people.json'),
  vj = read('voices.json');
const W = buildWorld(7);
// goal: four | five | three | tea; how the machine player behaves when the Extra comes
// the way through the forest: a grid of free cells and a distance field from the goal
const C = 160,
  U = WS / C,
  free = new Uint8Array(C * C).map((_, i) => {
    const p = [((i % C) + 0.5) * U, 0, (Math.floor(i / C) + 0.5) * U],
      q = [...p];
    return W.collide(q, 0.34) ? 0 : 1;
  }),
  cell = (x, z) => {
    const m = (v) => Math.floor((((v % WS) + WS) % WS) / U) % C;
    return m(z) * C + m(x);
  },
  fields = new Map();
const around = (i) => {
  const x = i % C,
    y = (i / C) | 0,
    L = [];
  for (const [a, b] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    L.push(((y + b + C) % C) * C + ((x + a + C) % C));
  return L;
};
function field(to) {
  if (fields.has(to)) return fields.get(to);
  if (fields.size > 60) fields.clear();
  const D = new Float32Array(C * C).fill(1e9),
    Q = [to];
  D[to] = 0;
  for (let k = 0; k < Q.length; k++) {
    const i = Q[k];
    for (const n of around(i)) if ((free[n] || D[i] < 5) && D[n] > D[i] + 1) ((D[n] = D[i] + 1), Q.push(n));
  }
  fields.set(to, D);
  return D;
}
function path(a, b) {
  const D = field(cell(b[0], b[2]));
  let i = cell(a[0], a[2]);
  if (D[i] >= 1e9) i = around(i).find((n) => D[n] < 1e9) ?? i;
  for (let k = 0; k < 3; k++) i = around(i).reduce((m, n) => (D[n] < D[m] ? n : m), i);
  return D[i] >= 1e9 ? null : [((i % C) + 0.5) * U, (((i / C) | 0) + 0.5) * U];
}
const make = (me, seed, tell) => {
  let g;
  const fx = (k, ...a) => {
    if (k === 'say' && !vj[a[0]]) throw new Error('no voice for ' + a[0]);
    if (k === 'black') for (const p of g.everyone) p.bulb.out = a[0];
    if (k === 'gift' && (a[0] === '*' || a[0] === g.id)) g.bat += a[1];
    if (k === 'tp' && a[0] === g.id && !g.host)
      g.me.place(g.me.pos[0] + W.wrap(a[1], g.me.pos[0]), g.me.pos[2] + W.wrap(a[2], g.me.pos[2]));
    if (k === 'end') g.over = a[0];
    tell(g, k, a);
  };
  return (g = new Game(W, Object.fromEntries(IDS.map((i) => [i, pj[i]])), { me, fx, dur: (k) => vj[k]?.[1] ?? 2, seed }));
};
// a player who knows the way; returns a function that makes one step
function driver(goal, seen, seed = 1) {
  const rnd = rngFrom(seed);
  const inp = { yaw: 0, pitch: -0.1, x: 0, y: 0, run: 0 };
  let held = 0,
    key = '',
    next = 0,
    xm = '';
  return (g, dt) => {
    const go = (p, stop = 0.8) => {
      const x = W.wrap(p[0], g.me.pos[0]),
        z = W.wrap(p[2], g.me.pos[2]),
        d = Math.hypot(x, z),
        q = path(g.me.pos, p);
      inp.yaw = d < 1.2 || !q ? Math.atan2(x, z) : Math.atan2(W.wrap(q[0], g.me.pos[0]), W.wrap(q[1], g.me.pos[2]));
      inp.y = d > stop ? 1 : 0;
      inp.run = d > 4;
      return d;
    };
    const face = (p) => {
      inp.yaw = Math.atan2(W.wrap(p[0], g.me.pos[0]), W.wrap(p[2], g.me.pos[2]));
      inp.y = 0;
    };
    inp.y = 0;
    let want = null;
    const me = g.me,
      acts = g.context(),
      has = (k, a) => acts.find((c) => c.k === k && (a === undefined || c.a === a)),
      lost = g.list.filter((q) => q.lost && q !== me);
    if (g.X && xm !== g.X.mode + g.shows) {
      xm = g.X.mode + g.shows;
      seen[g.X.mode]++;
    }
    const deal = goal === 'four' || g.ph < 5 || (goal === 'five' && g.X?.mode === 'rep') || (goal === 'three' && g.X?.mode === 'dup');
    if (g.ph >= 1 && g.ph < 6) {
      if (g.t > next) {
        g.voice();
        next = g.t + 14;
      }
      if (me.bulb.faulty && rnd() < 0.1) g.torch();
      if (has('swap')) want = has('swap');
      else if (has('sorry')) want = has('sorry');
      else if (has('help')) want = has('help');
      else if (has('give')) want = has('give');
      else if (g.ph === 5 && goal === 'tea' && g.X && !g.X.gone && !lost.some((q) => q.id !== g.X.as)) {
        if (go(g.X.pos, 1.8) < 2.6) {
          face(g.X.pos);
          want = has('tea', 'X');
        }
      } else if (g.X && !g.X.gone && deal) {
        if (go(g.X.pos, 1.8) < 2.6) {
          face(g.X.pos);
          if (rnd() < 0.01) g.throwIt();
          want = has('accuse', 'X');
        }
      } else if (lost.length && !(g.ph === 5 && goal === 'three' && g.X?.mode === 'rep')) {
        lost.sort((a, b) => g.d(a.pos, me.pos) - g.d(b.pos, me.pos));
        go(lost[0].pos, 1.6);
        seen.lost++;
      } else if (g.ph === 2 && !g.tape) {
        const L = POSTS.map((p, i) => [p, i])
          .filter(([, i]) => g.posts[i] < 1)
          .sort((a, b) => g.d([a[0][0], 0, a[0][1]], me.pos) - g.d([b[0][0], 0, b[0][1]], me.pos));
        // one false accusation per game, to see the quarrel and the making up
        const b = g.bots().find((q) => g.d(q.pos, me.pos) < 3);
        if (!seen.wrong && g.done === 1 && !g.X && b) {
          face(b.pos);
          want = has('accuse', b.id);
          if (g.list.some((q) => q.sulk)) seen.wrong = 1;
        } else if (L.length && go([L[0][0][0], 0, L[0][0][1]], 0.95) < 1.7) want = has('crank');
      } else if (g.list.some((q) => q.sulk)) {
        seen.wrong = 1;
        go(g.list.find((q) => q.sulk).pos, 1.4);
      } else if (g.ph === 4) {
        if (g.therm === 1) {
          const p = POSTS[g.thermAt];
          go([p[0], 0, p[1]], 0.9);
          want = has('therm') || has('coat');
        } else want = has('coat');
      } else if (g.ph === 5) {
        if (
          go([FIRE[0], 0, FIRE[1]], 1.6) < 3 &&
          (goal === 'four' ? g.pt > 40 && !g.X : g.X && g.X.mode === (goal === 'five' ? 'dup' : 'rep') && g.X.age > 3)
        )
          want = has('leave');
      }
    }
    if (want?.k === 'crank') me.cranking = g.crank = want.a + 1;
    else g.crank = me.cranking = 0;
    if (want && want.k !== 'crank') {
      held = key === want.k + want.a ? held + dt : 0;
      key = want.k + want.a;
      if (held > want.hold) {
        g.use(want);
        held = 0;
      }
    } else held = 0;
    g.step(dt, inp);
  };
}
const sound = (g) => {
  let bad = 0;
  for (const p of g.everyone) {
    if (![...p.pos, ...p.bones, p.bulb.level, p.bulb.ch].every(Number.isFinite)) bad++;
    if (Math.abs(p.pos[0] - g.me.pos[0]) > WS / 2 + 3 || Math.abs(p.pos[2] - g.me.pos[2]) > WS / 2 + 3) p.off = (p.off || 0) + 1;
    else p.off = 0;
    if (p.off > 1) bad++;
    p.steps.length = 0;
  }
  return bad;
};
const dt = 1 / 30;
export function play(goal, seed, me = IDS[seed % 4], verbose) {
  const seen = { dup: 0, rep: 0, wrong: 0, lost: 0 },
    drive = driver(goal, seen, seed);
  let n = 0,
    bad = 0;
  const g = make(me, seed, (g, k, a) => {
    if (k === 'say') n++;
    if (verbose && k !== 'gest' && k !== 'sfx') console.log(g?.t.toFixed(1), k, JSON.stringify(a));
  });
  while (!g.over && g.t < 1200) {
    drive(g, dt);
    bad += sound(g);
    if (process.env.TRACE && g.t > +process.env.TRACE && Math.floor(g.t) !== Math.floor(g.t - dt) && g.t < +process.env.TRACE + 24)
      console.log(
        g.t.toFixed(0),
        g.ph,
        'me',
        g.me.pos.map((x) => +x.toFixed(1)).join(),
        'v',
        g.me.v.toFixed(1),
        'lost',
        g.list
          .filter((q) => q.lost)
          .map((q) => q.id + ' ' + q.mood + ' ' + g.d(q.pos, g.me.pos).toFixed(1) + ' @' + q.pos.map((x) => +x.toFixed(1)).join())
          .join(' | '),
        g
          .context()
          .map((c) => c.k)
          .join(),
      );
  }
  return {
    goal,
    seed,
    me,
    end: g.over || 'STUCK',
    min: +(g.t / 60).toFixed(1),
    ph: g.ph,
    done: g.done,
    shows: g.shows,
    seen,
    bat: g.bat,
    ch: +g.me.bulb.ch.toFixed(2),
    lines: n,
    bad,
    dist: Math.round(g.me.stat.dist),
    slap: g.me.stat.slap,
    // where everybody was if it got stuck
    ...(g.over
      ? {}
      : {
          at: g.me.pos,
          who: g.list.map((q) => [q.id, q.lost, q.sulk, q.mood, +g.d(q.pos, g.me.pos).toFixed(1), ...q.pos]),
          x: g.X && [g.X.mode, g.X.as, g.X.gone, g.X.age, ...g.X.pos],
        }),
  };
}
// two machines: the first leaves in the middle, the second has to finish the story
export function pair(seed) {
  const seen = { dup: 0, rep: 0, wrong: 1, lost: 0 },
    none = () => {},
    A = make('tema', seed, none),
    heard = [],
    B = make('max', seed + 1, (g, k) => heard.push(k));
  B.host = false;
  const a = driver('four', seen, seed),
    b = driver('four', { ...seen }, seed);
  let n = 0,
    most = 0,
    gap = 0,
    bad = 0,
    left = 0;
  const inp = { yaw: 0, pitch: -0.1, x: 0, y: 0, run: 0 };
  while (!B.over && B.t < 1200) {
    n++;
    if (!left) {
      a(A, dt);
      bad += sound(A);
      if (n % 2 === 0) {
        const s = JSON.stringify({ j: 1, c: 'tema', on: 1, m: A.mine(), s: A.snapshot() });
        most = Math.max(most, Buffer.byteLength(s));
        const p = JSON.parse(s);
        B.fromHost(p.s);
        B.fromPeer('tema', p.m);
        A.fromPeer('max', JSON.parse(JSON.stringify(B.mine())));
      }
      // the second player trots after the first, shouts and throws
      const x = W.wrap(A.me.pos[0], B.me.pos[0]),
        z = W.wrap(A.me.pos[2], B.me.pos[2]);
      inp.yaw = Math.atan2(x, z);
      inp.y = Math.hypot(x, z) > 2 ? 1 : 0;
      inp.run = Math.hypot(x, z) > 5;
      if (n % 700 === 0) B.voice();
      if (n % 911 === 0) B.throwIt();
      const c = B.context().find((q) => q.k === 'coat');
      if (c) B.use(c);
      B.step(dt, inp);
      if (n % 30 === 0 && A.ph === B.ph)
        for (const id of ['lera', 'gosha'])
          gap = Math.max(
            gap,
            B.P[id].v < 3 ? Math.hypot(W.wrap(A.P[id].pos[0], B.P[id].pos[0]), W.wrap(A.P[id].pos[2], B.P[id].pos[2])) : 0,
          );
      if (A.done === 2 && !A.tape) {
        left = A.t;
        B.release('tema');
        B.host = true;
        B.adopt();
      }
    } else b(B, dt);
    bad += sound(B);
  }
  return {
    pair: seed,
    end: B.over || 'STUCK',
    left: +(left / 60).toFixed(1),
    min: +(B.t / 60).toFixed(1),
    bytes: most,
    gap: +gap.toFixed(2),
    bad,
    voices: heard.filter((k) => k === 'say').length,
    hits: A.P.max.stat,
  };
}
if (process.argv[1].endsWith('play.mjs')) {
  const n = +process.argv[2] || 2,
    only = process.argv[3];
  let fail = 0;
  for (const goal of only ? [only] : ['four', 'five', 'three', 'tea', 'pair'])
    for (let s = 1; s <= n; s++) {
      const r = goal === 'pair' ? pair(s * 13) : play(goal, s * 17 + goal.length, undefined, process.argv[4]);
      if (r.end !== (goal === 'pair' ? 'four' : goal) || r.bad || r.bytes > 4096) fail++;
      console.log(JSON.stringify(r));
    }
  console.log(fail ? `FAILED: ${fail}` : 'all endings reached');
  process.exit(fail ? 1 : 0);
}
