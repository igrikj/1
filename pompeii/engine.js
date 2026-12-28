/* Движок: время, пепел, силы, дорога, гибель и спасение. Без DOM, поэтому его можно проверять в Node.
   t: минуты от 13:00 первого дня. */
const T = { fall: 30, s1: 720, s3: 1050, s4: 1110, s6: 1140 }; // начало пемзы, 01:00, 06:30, 07:30, 08:00

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clock = t => { const m = (13 * 60 + Math.round(t)) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const span = m => { m = Math.max(5, Math.round(m / 5) * 5); const h = Math.floor(m / 60), r = m % 60; return (h ? h + ' ч ' : '') + (r ? r + ' мин' : ''); };

/* Доля пемзы относительно Помпей. Геркуланум лежал в стороне от ветра. */
const FALL = { home: 1, forum: 1, baths: 1, harbor: 1, northgate: 1, southgate: 1, fields: .8, stabiae: .6, oplontis: .75, hercul: .05, neapolis: 0, nuceria: .06, surrentum: .04 };
const CITY = ['home', 'forum', 'baths', 'harbor', 'northgate', 'southgate'];
const LETHAL = { oplontis: T.s1, hercul: T.s1, northgate: T.s3, home: T.s4, forum: T.s4, baths: T.s4, harbor: T.s4, southgate: T.s4, fields: T.s6 };

/* Дороги: базовое время пешком по чистой мостовой, минуты. */
const EDGES = [
  ['home', 'forum', 10], ['home', 'baths', 5], ['home', 'southgate', 12], ['home', 'northgate', 12],
  ['forum', 'baths', 8], ['forum', 'harbor', 10], ['forum', 'northgate', 10], ['baths', 'southgate', 8],
  ['northgate', 'oplontis', 55], ['oplontis', 'hercul', 125], ['hercul', 'neapolis', 120],
  ['southgate', 'stabiae', 80], ['southgate', 'fields', 65], ['fields', 'nuceria', 130], ['stabiae', 'surrentum', 230],
];

const depthAt = (t, loc) => clamp((t - T.fall) / 60, 0, 17) * .14 * (FALL[loc] ?? 1);
const darkAt = (t, loc) => {
  const ash = clamp((t - 50) / 80, 0, 1) * clamp((FALL[loc] ?? 1) * 1.6 + .15, 0, 1);
  const night = t < 700 ? clamp((t - 290) / 90, 0, 1) : clamp((1090 - t) / 110, 0, 1);
  const morning = t > 1000 ? .55 * (FALL[loc] ? 1 : .3) : 0;
  return clamp(Math.max(t > 1000 ? morning : ash, night), 0, 1);
};

function rnd(s) { s.seed = (s.seed + 0x6D2B79F5) | 0; let x = Math.imul(s.seed ^ s.seed >>> 15, 1 | s.seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }

function newGame(role, seed) {
  const r = ROLES[role];
  return { role, seed: seed ?? (Date.now() | 0), t: 0, loc: 'home', hp: 100, air: 100, items: { ...r.items }, donkey: !!r.donkey, dog: false,
    comp: r.comp.map(c => ({ ...c, hp: 100, carry: false, ok: true })), flags: {}, seenEv: {}, swept: 0, saved: [], lost: [],
    route: [['home', 0]], log: [], text: r.intro, ev: null, trip: null, over: null, leftCity: null };
}
const alive = s => s.comp.filter(c => c.ok);
const has = (s, i) => (s.items[i] || 0) > 0;
const carrying = s => alive(s).some(c => c.carry);
const cap = s => s.donkey ? 6 : 4;
const itemCount = s => Object.values(s.items).filter(n => n > 0).length;
const roofLoad = s => Math.max(0, depthAt(s.t, 'home') - s.swept);

function die(s, id) { if (!s.over) { s.over = id; for (const c of alive(s)) if (ENDINGS[id].dead && id !== 'pliny') c.ok = false; } }

/* Один шаг времени: 5 минут. loc: место, к которому человек сейчас ближе. */
function step(s, m, o) {
  const dt = m / 60, d = depthAt(s.t, o.loc), f = s.t > T.fall ? FALL[o.loc] : 0;
  s.t += m;
  const late = s.t > 700 ? 1.5 : 1;
  let hp = 0, air = 0;
  if (o.out) { hp += (has(s, 'pillow') ? 2 : 8) * f; air += (has(s, 'cloth') ? 2.6 : 7) * f * late + (f < .1 ? .5 : 0); }
  else air += (has(s, 'cloth') ? .8 : 2) * f * late;
  if (o.walk) hp += 6 + 4 * d + (carrying(s) ? 5 : 0) + (has(s, 'silver') && !s.donkey ? 2 : 0);
  if (o.rest) hp -= o.out ? 5 : 10;
  s.hp = clamp(s.hp - hp * dt, 0, 100); s.air = clamp(s.air - air * dt, 0, 100);
  for (const c of alive(s)) {
    const k = (c.kind === 'old' ? 1.9 : 1.45) * (s.role === 'doctor' ? .75 : 1) * (s.donkey && o.walk ? .45 : 1) * (c.carry && o.walk ? .5 : 1);
    c.hp = clamp(c.hp - (hp > 0 ? hp * k : hp) * dt - air * .35 * dt, 0, 100);
  }
  if (s.hp <= 0) return die(s, 'spent');
  if (s.air <= 0) return die(s, 'choke');
  if (LETHAL[o.loc] && s.t >= LETHAL[o.loc]) return die(s, o.loc === 'hercul' ? 'hercul' : o.loc === 'oplontis' ? 'road' : o.loc === 'fields' ? 'road' : o.loc === 'northgate' ? 'north' : 'city');
  if (o.loc === 'stabiae' && s.t >= T.s6) { for (const c of alive(s)) if (c.hp < 30) { c.ok = false; s.lost.push(c.id); } return die(s, s.air > (has(s, 'cloth') ? 40 : 82) ? 'stabiae' : 'pliny'); }
  if (!o.walk && o.loc === 'home' && !s.flags.ruin) {
    const load = roofLoad(s);
    if (load > .62) {
      s.flags.ruin = true;
      if (s.flags.creak && rnd(s) < .55) return die(s, 'roof');
      s.hp = clamp(s.hp - 38, 5, 100); for (const c of alive(s)) c.hp = clamp(c.hp - 30, 5, 100);
      s.shock = 'Балка лопается со звуком удара кнутом, и половина потолка ложится на пол вместе с тонной пемзы. Вас бьёт по плечу и вжимает в стену. Дома больше нет: есть дыра, сквозь которую сыплет.';
      return 'stop';
    }
    if (load > .42 && !s.flags.creak) { s.flags.creak = true; s.shock = 'С потолка сыплется штукатурка. Балки над головой скрипят: каждый час на плоскую крышу ложится ещё ладонь камня.'; return 'stop'; }
  }
}
function advance(s, min, o) {
  let left = min;
  while (left > 0 && !s.over) { const m = Math.min(5, left); left -= m; if (step(s, m, o) === 'stop') break; }
  if (!s.over) checkFall(s);
}
function checkFall(s) {
  if (s.ev && s.ev.fall) return;
  const c = alive(s).find(c => c.hp <= 0); if (!c) return;
  if (c.carry) { c.ok = false; c.carry = false; s.lost.push(c.id); s.shock = (s.shock ? s.shock + '\n' : '') + c.name + ' больше не отвечает. Вы несёте ещё немного, прежде чем это понять.'; return; }
  s.ev = { fall: c.id, back: s.ev ? s.ev.id : null };
}

function walkMin(s, a, b, base) {
  const d = (depthAt(s.t, a) + depthAt(s.t, b)) / 2, dk = Math.max(darkAt(s.t, a), darkAt(s.t, b));
  let k = 1 + d;
  if (dk > .6 && !has(s, 'lamp')) k *= s.dog ? 1.15 : 1.4;
  if (alive(s).some(c => c.kind === 'old' && !c.carry) && !s.donkey) k *= 1.25;
  if (carrying(s)) k *= 1.3;
  if (has(s, 'silver') && !s.donkey) k *= 1.1;
  return Math.max(5, Math.round(base * k / 5) * 5);
}
function exits(s) {
  if (s.role === 'slave' && !s.flags.free && s.loc === 'home') return [];
  if (s.role === 'doctor' && !s.flags.gaius) return [];
  return EDGES.filter(e => e[0] === s.loc || e[1] === s.loc).map(e => { const to = e[0] === s.loc ? e[1] : e[0]; return { to, min: walkMin(s, s.loc, to, e[2]) }; });
}
function actions(s) {
  if (s.over) return [];
  if (s.ev) return s.ev.fall ? fallChoices(s) : EVENTS[s.ev.id].acts(s);
  return LOC[s.loc].acts(s).filter(Boolean);
}

function note(s, txt) { s.log.push([s.t, txt]); }
function finishText(s, txt) { s.text = [txt, s.shock].filter(Boolean).join('\n'); s.shock = null; }

function doAct(s, a) {
  const L = LOC[s.loc]; s.shock = null; const t0 = s.t;
  if (a.min) advance(s, a.min, { loc: s.ev && s.trip ? near(s) : s.loc, out: a.out ?? !(L.inside && !(s.loc === 'home' && s.flags.ruin)), rest: a.rest });
  if (s.over) return finishText(s, '');
  const ev = s.ev; let txt = a.run ? a.run(s) : '';
  note(s, a.log || a.label);
  if (a.sail) { s.loc = 'stabiae'; s.route.push(['stabiae', s.t]); s.leftCity ??= t0; }
  if (ev && s.ev === ev) { s.ev = ev.back ? { id: ev.back } : null; }
  finishText(s, txt);
  if (!s.over && s.trip && !s.ev) { const x = s.text; go2(s); s.text = [x, s.text].filter(Boolean).join('\n'); }
}
const near = s => s.trip.done ? s.trip.to : s.trip.from;

function travel(s, to) {
  const x = exits(s).find(e => e.to === to); if (!x) return;
  s.shock = null; const from = s.loc;
  if (CITY.includes(from) && !CITY.includes(to)) s.leftCity ??= s.t;
  if (CITY.includes(to)) s.leftCity = null;
  if (s.donkey && (depthAt(s.t, from) > .75)) { s.donkey = false; s.shock = 'Осёл вязнет в пемзе по грудь и дальше не идёт. Вы перерезаете постромки, и он уходит в темноту сам.'; }
  s.trip = { from, to, left: x.min / 2, done: false };
  note(s, 'В путь: ' + LOC[to].to);
  advance(s, x.min / 2, { loc: from, out: true, walk: true });
  if (s.over) { s.route.push([to, s.t, .4]); return finishText(s, ''); }
  if (!s.ev) { const id = pickEvent(s, from, to); if (id) { s.ev = { id }; s.seenEv[id] = 1; } }
  if (s.ev) return finishText(s, '');
  go2(s);
}
function go2(s) {
  const tr = s.trip; tr.done = true;
  if (tr.left > 0) { const m = tr.left; tr.left = 0; advance(s, m, { loc: tr.to, out: true, walk: true }); }
  if (s.over) { s.route.push([tr.to, s.t, .8]); s.trip = null; return finishText(s, ''); }
  if (s.ev) return finishText(s, '');
  s.loc = tr.to; s.trip = null; s.route.push([s.loc, s.t]);
  if (WIN[s.loc]) die(s, WIN[s.loc]);
  finishText(s, '');
}
function pickEvent(s, from, to) {
  const long = !(CITY.includes(from) && CITY.includes(to));
  const L = Object.keys(EVENTS).filter(id => !s.seenEv[id] && EVENTS[id].when(s, { from, to, long }));
  if (!L.length || rnd(s) > (long ? .9 : .5)) return null;
  return L[Math.floor(rnd(s) * L.length)];
}
function useItem(s, id) {
  if (s.over || !has(s, id)) return;
  if (id === 'water') { s.items.water--; s.hp = clamp(s.hp + 14, 0, 100); s.air = clamp(s.air + 12, 0, 100); for (const c of alive(s)) c.hp = clamp(c.hp + 16, 0, 100); }
  if (id === 'bread') { s.items.bread--; s.hp = clamp(s.hp + 16, 0, 100); for (const c of alive(s)) c.hp = clamp(c.hp + 14, 0, 100); }
  if (id === 'silver') { s.items.silver = 0; }
}
