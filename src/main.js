// The page around the game: menu, windows, devices, rooms, pause, results and the frame loop.
import * as THREE from 'three';
import { stats, clamp } from './core.js';
import * as A from './assets.js';
import { Game, TIERS, MENU, levelSpec } from './game.js';
import { PLACES } from './env.js';
import { CATS, CAT_KEYS } from './cat.js';
import { Hud, TINT } from './hud.js';
import { Sync } from './sync.js';
import { connect, makeCode, cleanCode, cleanName } from './net.js';
import { bindCanvas, bindTouch, flush, hit, padCount, touch, mouse } from './input.js';
import * as audio from './audio.js';

const $ = id => document.getElementById(id), wait = ms => new Promise(f => setTimeout(f, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- what the player chose, kept between visits
const S = { cat: 'silver', mode: 'solo', bots: 1, hard: 'easy', name: '', code: '', quality: 'auto', volume: 80, sens: 100, best: 0, seats: [{ key: 'ginger', dev: 'kbm' }, { key: 'siamese', dev: 'kb2' }], seen: {} };
try { Object.assign(S, JSON.parse(localStorage.getItem('cats') || '{}')); S.code = ''; /* last visit's room is over */ } catch { }
const tidy = () => {
  if (!CATS[S.cat]) S.cat = 'silver'; if (!['solo', 'split', 'net'].includes(S.mode)) S.mode = 'solo'; S.bots = clamp(S.bots | 0, 0, 3); S.name = cleanName(S.name); S.code = cleanCode(S.code);
  if (!Array.isArray(S.seats) || S.seats.length < 2) S.seats = [{ key: 'ginger', dev: 'kbm' }, { key: 'siamese', dev: 'kb2' }]; S.seats = S.seats.slice(0, 4).map(s => ({ key: CATS[s?.key] ? s.key : 'ginger', dev: String(s?.dev || 'kbm') })); if (!S.seen || typeof S.seen !== 'object') S.seen = {}; S.best = Math.max(0, Math.min(1e6, +S.best || 0));
};
const save = () => { try { localStorage.setItem('cats', JSON.stringify(S)); } catch { } };

// ---------------------------------------------------------------- renderer, quality
const canvas = $('view'); let renderer = null, game = null, hud = null, tier = 'mid', dpr = 1, state = 'load', sync = null, run = null, sitter = null, busy = false, menuSeed = 331;
function guess() {
  const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'), n = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  if (/swiftshader|llvmpipe|software|basic render/i.test(n)) return 'low';
  if (matchMedia('(pointer: coarse)').matches) return /adreno[^0-9]*(7[3-9]\d|8\d\d)|apple|mali-g[67]1\d|immortalis|xclipse 9/i.test(n) ? 'mid' : 'low';
  return /nvidia|geforce|rtx|radeon (rx|pro)|apple m\d|arc/i.test(n) ? 'high' : 'mid';
}
const quality = () => { tier = TIERS[S.quality] ? S.quality : guess(); return { ...TIERS[tier] }; };
const pace = { t: 0, n: 0, calm: 0, lite: 0, undo: null, up: 1 };
/** Keep it smooth. What the eye misses least goes first: lens effects, contact shade, shadow rate, the densest fur. Pixels go last. */
const CUTS = [
  q => { const o = { dof: q.dof, vol: q.vol }; q.dof = q.vol = false; return o; },
  q => { const o = { ao: q.ao, every: q.every }; q.ao = false; q.every = Math.max(q.every, 3); return o; },
  q => { const o = { hair: q.hair, shells: q.shells }; q.hair *= .6; q.shells = Math.min(q.shells, 5); return o; },
];
const coats = () => { const q = game.q; for (const p of game.players) if (p.cat) { p.cat.q.hair = q.hair; p.cat.nShell = Math.min(p.cat.shells ??= p.cat.nShell, q.shells); } };
function adapt(dt) {
  if (dt > .25 || document.hidden || busy) return; pace.t += dt; pace.n++; if (pace.t < 1.4) return; const ms = pace.t / pace.n * 1000; pace.t = pace.n = 0; pace.ms = ms;
  if (ms > 24 && S.quality === 'auto' && pace.lite < CUTS.length) { do pace.undo = CUTS[pace.lite++](game.q); while (ms > 45 && pace.lite < CUTS.length); coats(); pace.calm = 0; }
  else if (ms > (S.quality === 'auto' ? 26 : 30) && game.res > .8) { game.res = Math.max(.8, game.res - .1); pace.calm = 0; } else if (ms > 40 && game.res > .6) { game.res -= .1; pace.calm = 0; }
  else if (ms < 18) { if (++pace.calm > 14 && pace.up > 0) { pace.calm = 0; if (game.res < 1) game.res = Math.min(1, game.res + .1); else if (pace.undo) { pace.up--; pace.lite--; Object.assign(game.q, pace.undo); pace.undo = null; coats(); } } } else pace.calm = 0;
}
function resize() { const w = innerWidth, h = innerHeight; if (!w || !h) return; dpr = Math.min(devicePixelRatio || 1, game.q.px * (touch.on ? 1.5 : 1)); renderer.setPixelRatio(1); renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false); hud.resize(w, h, Math.min(devicePixelRatio || 1, 2)); layout(); }
function layout() {
  const w = innerWidth, h = innerHeight, n = game.views.length, wide = w > h * 1.05, F = Math.round;
  const cells = n < 2 ? [[0, 0, 1, 1]] : n === 2 ? wide ? [[0, 0, .5, 1], [.5, 0, .5, 1]] : [[0, 0, 1, .5], [0, .5, 1, .5]] : n === 3 ? [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, 1, .5]] : [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]];
  game.views.forEach((v, i) => { const [x, y, a, b] = cells[i]; v.css = { x: x * w, y: y * h, w: a * w, h: b * h }; v.rect = { x: F(x * w * dpr), y: F((1 - y - b) * h * dpr), w: F(a * w * dpr), h: F(b * h * dpr) }; });
  if (game.menu && game.views[0]) { const low = h < 520, tall = !wide && w <= 760; game.views[0].shot = tall ? { yaw: .72, el: .05, dist: 1.0, sx: 0, sy: -.235, body: .30 } : { yaw: .95, el: -.055, dist: 1.02, sx: -.04, sy: -.085, body: .62 }; }
}

// ---------------------------------------------------------------- menu
const radio = (box, value, pick) => { for (const b of box.querySelectorAll('button')) { b.setAttribute('aria-checked', String(b.dataset.v === String(value))); b.tabIndex = b.dataset.v === String(value) ? 0 : -1; if (!b.onclick) { b.onclick = () => pick(b.dataset.v); b.onkeydown = e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const l = [...box.children], q = l[(l.indexOf(b) + d + l.length) % l.length]; q.focus(); q.click(); }; } } };
const DEV = { kbm: 'WASD, mouse', kb2: 'Arrows', pad0: 'Gamepad 1', pad1: 'Gamepad 2', pad2: 'Gamepad 3', pad3: 'Gamepad 4' };
const devOK = d => d.startsWith('pad') ? +d.slice(3) < padCount() : !touch.on || matchMedia('(any-pointer: fine)').matches;
const NET_NOTE = 'Create a room and send friends the code: they open this page and press Join. Up to four cats in one place.';
const face = (e, k) => { e.style.setProperty('--face', `url(assets/ui/face-${k}.webp)`); e.style.setProperty('--coat', `url(assets/ui/coat-${k}.webp)`); };
const el = (tag, cls, o = {}) => { const e = Object.assign(document.createElement(tag), o); if (cls) e.className = cls; return e; }, icon = k => { const n = 'http://www.w3.org/2000/svg', s = document.createElementNS(n, 'svg'), u = document.createElementNS(n, 'use'); u.setAttribute('href', '#i-' + k); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); s.append(u); return s; };
let seat = 0; // whose cat the portraits change on a split screen
const shownCat = () => S.mode === 'split' ? S.seats[Math.min(seat, S.seats.length - 1)].key : S.cat;
function paint() {
  tidy(); const phone = touch.on && !matchMedia('(any-pointer: fine)').matches && !padCount(); if (phone && S.mode === 'split') S.mode = 'solo'; $('mode').querySelector('[data-v=split]').hidden = phone; seat = Math.min(seat, S.seats.length - 1); const key = shownCat(), c = CATS[key];
  $('cat-name').firstElementChild.textContent = c.name; $('cat-breed').textContent = c.breed; $('cat-breed').title = c.bio; $('cats').setAttribute('aria-description', `${c.name}, ${c.breed}. ${c.trait}. ${c.bio}`);
  $('cat-stats').replaceChildren(...Object.entries(c.stars).map(([k, n]) => { const d = el('div'), v = el('dd'); v.setAttribute('role', 'img'); v.setAttribute('aria-label', `${n} of 5`); for (let i = 0; i < 5; i++) v.append(el('i', i < n ? 'on' : '')); d.append(icon(k), el('dt', '', { textContent: k }), v); return d; }));
  radio($('cats'), key, pick); radio($('coats'), key, pick); radio($('mode'), S.mode, v => { S.mode = v; paint(); if (sitter) choose(shownCat(), true); }); radio($('bots'), S.bots, v => { S.bots = +v; paint(); }); radio($('hard'), S.hard, v => { S.hard = v; paint(); }); for (const m of ['solo', 'split', 'net']) $('p-' + m).hidden = S.mode !== m; $('card').hidden = S.mode === 'split'; $('menu').dataset.mode = S.mode; centre();
  const go = $('play'), t = busy ? 'Wait…' : S.mode === 'net' ? 'Create room' : 'Climb'; go.lastElementChild.textContent = t; go.classList.toggle('long', t.length > 6); go.disabled = busy; $('name').placeholder = c.name; if (document.activeElement !== $('name')) $('name').value = S.name; if (document.activeElement !== $('code')) $('code').value = S.code; if (!$('net-note').textContent) note(NET_NOTE); seats(); save();
}
/** the row of portraits shows five of eight: keep the chosen one in the middle */
function centre() { const box = $('cats'), b = box.querySelector('[aria-checked=true]'); if (b && box.clientWidth) box.scrollTo({ left: b.offsetLeft - box.offsetLeft - (box.clientWidth - b.offsetWidth) / 2, behavior: calm || state !== 'menu' ? 'auto' : 'smooth' }); }
function seats() {
  const opt = (v, t, on) => el('option', '', { value: v, textContent: t, selected: on });
  $('seats').replaceChildren(...S.seats.map((s, i) => { const li = el('li'), who = el('button', 'face', { type: 'button' }), cat = el('select'), dev = el('select'), del = el('button', 'del', { type: 'button', textContent: '×' }); face(who, s.key); who.setAttribute('aria-pressed', String(i === seat)); who.setAttribute('aria-label', `Player ${i + 1}: pick a cat below`); who.onclick = () => { seat = i; paint(); choose(s.key, true); }; cat.setAttribute('aria-label', `Cat of player ${i + 1}`); dev.setAttribute('aria-label', `Controls of player ${i + 1}`); cat.append(...CAT_KEYS.map(k => opt(k, CATS[k].name, k === s.key))); dev.append(...Object.entries(DEV).map(([k, t]) => opt(k, devOK(k) ? t : t + ' (not connected)', k === s.dev))); cat.onchange = () => { seat = i; pick(cat.value); }; dev.onchange = () => { const o = S.seats.find(q => q !== s && q.dev === dev.value); if (o) o.dev = s.dev; s.dev = dev.value; paint(); }; del.setAttribute('aria-label', `Remove player ${i + 1}`); del.disabled = S.seats.length < 3; del.onclick = () => { S.seats.splice(i, 1); paint(); choose(shownCat(), true); }; li.append(who, cat, dev, del); return li; }));
  $('add-seat').hidden = S.seats.length > 3; const bad = S.seats.filter(s => !devOK(s.dev)); $('seat-note').textContent = bad.length ? `Not connected: ${bad.map(s => DEV[s.dev]).join(', ')}. Plug it in and press any button on it.` : S.seats.length < 4 ? 'Players three and four need gamepads.' : '';
}
$('add-seat').onclick = () => { const used = S.seats.map(s => s.dev), dev = Object.keys(DEV).sort((a, b) => devOK(b) - devOK(a)).find(d => !used.includes(d)) || 'pad0', key = CAT_KEYS.find(k => !S.seats.some(s => s.key === k)) || 'ginger'; S.seats.push({ key, dev }); seat = S.seats.length - 1; paint(); choose(key, true); };
let swapping = null, want = null;
const pick = k => { if (S.mode === 'split') S.seats[seat].key = k; else S.cat = k; choose(k, true); }, turn = d => pick(CAT_KEYS[(CAT_KEYS.indexOf(shownCat()) + d + CAT_KEYS.length) % CAT_KEYS.length]);
/** the name, the portrait and the figures change at once; the cat herself comes as soon as she is brushed, and the ring shows how far that is */
const brush = (k, v) => { const on = k !== null; $('brush').hidden = !on; for (const b of $('cats').children) b.classList.toggle('busy', b.dataset.v === k); if (!on) return; $('brush').lastElementChild.textContent = `Brushing ${CATS[k].name}…`; $('ring').style.strokeDasharray = `${Math.round(100 * v)} 100`; };
async function choose(k) {
  want = k; paint(); if (sitter?.key === k && !swapping) return; audio.start(); if (swapping) return;
  swapping = (async () => { try { while (sitter && sitter.key !== want && state === 'menu' && !busy) { const key = want, { b, s, dir } = sitter; brush(key, .04); await game.rehearse(key, v => { if (want === key && state === 'menu') brush(key, v); }); if (want !== key) continue; if (state !== 'menu' || !sitter || busy) break; await game.recast(sitter, key); Object.assign(sitter, { b, s, mode: 'limb', dir, x: 0, xv: 0, v: 0 }); sitter.anchors(1); game.settle(sitter); game.fx('land', sitter.F.p, .4, sitter); game.fx('rustle', sitter.F.p, .5); setTimeout(() => state === 'menu' && audio.play('meow', sitter.F.p, .8, CATS[key].voice), 350); } }
    catch (e) { console.error(e); if (sitter && state === 'menu') { toast(`Could not load ${CATS[want].name}. Check the connection and try again`); want = sitter.key; if (S.mode !== 'split') S.cat = want; } } finally { swapping = null; brush(null); if (state === 'menu') { paint(); understudies(); } } })();
}
/** while nobody is waiting, the other cats get ready: nearest portraits first */
let turnNo = 0;
async function understudies() {
  const me = ++turnNo, ok = () => me === turnNo && state === 'menu' && !swapping, n = CAT_KEYS.length, i = CAT_KEYS.indexOf(shownCat()), near = [1, -1, 2, -2, 3, -3].map(d => CAT_KEYS[(i + d + n) % n]); await wait(500); if (!ok()) return;
  try { await Promise.all(near.map(k => A.cat(k))); for (const k of near.slice(0, touch.on ? 2 : 6)) { if (!ok()) return; await game.rehearse(k); await wait(60); } } catch { /* offline for a moment: they load when they are picked */ }
}
for (const [id, l] of [['cats', CAT_KEYS], ['coats', [...CAT_KEYS.slice(1), CAT_KEYS[0]]]]) $(id).append(...l.map(k => { const b = el('button', '', { type: 'button', title: `${CATS[k].name}, ${CATS[k].breed}` }); b.dataset.v = k; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', CATS[k].name); face(b, k); return b; }));
$('prev').onclick = () => turn(-1); $('next').onclick = () => turn(1);
$('name').oninput = e => { S.name = cleanName(e.target.value); save(); }; $('code').oninput = e => { S.code = cleanCode(e.target.value); save(); }; $('code').onfocus = $('code').onclick = e => e.target.select(); $('code').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
$('join').onclick = () => { if (S.code.length < 3) return note('Type the code your friend sent you.', true); start({ mode: 'net', code: S.code, join: true }); };
$('play').onclick = () => start({ mode: S.mode, code: S.mode === 'net' ? makeCode() : '' });
const note = (t, bad) => { $('net-note').textContent = t; $('net-note').classList.toggle('bad', !!bad); };

// drag the menu picture: turn around the cat, flick to change it
{ let x0 = null, lx = 0; const m = $('menu'); m.addEventListener('pointerdown', e => { if (e.target.closest('button,input,select,.sl')) return; x0 = lx = e.clientX; }); addEventListener('pointermove', e => { if (x0 === null || state !== 'menu') return; const v = game.views[0]; if (v) v.drag = clamp((v.drag || 0) - (e.clientX - lx) * .006, -2.4, 2.4); lx = e.clientX; }); addEventListener('pointerup', () => { x0 = null; }); }

async function toMenu() {
  state = 'menu'; awake(false); sync?.close(); sync = null; run = null; for (const d of document.querySelectorAll('dialog[open]')) d.close(); hideAll(); if (location.hash.startsWith('#room-')) history.replaceState(null, '', location.pathname + location.search);
  document.body.classList.add('dark'); await wait(stats.done && !document.body.classList.contains('loading') ? 420 : 0); game.menu = true; game.host = true; game.frozen = false; game.scaleT = game.slow = 1; game.zoomT = 0; game.clearCast(); await game.build(1, menuSeed, MENU); step(.82, 'Brushing the cats…');
  const first = want = shownCat(); sitter = await game.addPlayer({ key: first, kind: 'menu', name: CATS[first].name, id: 'menu' }); await game.warm(sitter.cat.meshes); game.pose(sitter); game.addView(sitter, 'none'); layout(); $('menu').hidden = false; paint(); await wait(60); hold.drop(); document.body.classList.remove('dark'); understudies(); PICS.forEach((_, i) => fetchPic(i));
}
const hideAll = () => { $('menu').hidden = $('pads').hidden = $('corner').hidden = $('banner').hidden = $('tip').hidden = true; hud?.clear(); };

// ---------------------------------------------------------------- the picture shown while a place is being built: a leap, the controls, a bar
const KEYS = {
  mouse: [[['W', '~mouse-l'], 'Walk and climb towards the cursor'], [['Space'], 'Jump to the cursor', 1], [['A', 'D'], 'Keep your balance'], [['Shift'], 'Sneak up on the pigeon'], [['E'], 'Claws: grab on when you slip'], [['~mouse-r'], 'Hold to look around'], [['Q'], 'Meow']],
  kbm: [[['W', '~mouse-l'], 'Walk and climb'], [['Space'], 'Jump', 1], [['A', 'D'], 'Balance'], [['Shift'], 'Sneak'], [['E'], 'Claws'], [['Q'], 'Meow']],
  kb2: [[['↑', '↓'], 'Walk and climb'], [['Enter'], 'Jump', 1], [['←', '→'], 'Balance'], [['R Shift'], 'Sneak'], [['/'], 'Claws'], [['.'], 'Meow']],
  pad: [[['~stick'], 'Walk, climb, balance'], [['A'], 'Jump', 1], [['B'], 'Sneak'], [['X'], 'Claws'], [['Y'], 'Meow']],
  touch: [[['~stick'], 'Left stick: walk, climb, keep your balance'], [['Jump'], 'Leap to the bright mark', 1], [['Sneak'], 'Creep up on the pigeon'], [['Claws'], 'Grab on when you slip'], [['~swipe'], 'Swipe on the right to look around'], [['Meow'], 'Just because']],
};
const GLYPH = { 'mouse-l': '<rect x="6" y="2.500" width="12" height="19" rx="6"/><path d="M12 2.500v7.500M6 10h12"/><path class="hot" d="M11 3.700C8.600 4.100 7.200 6 7.200 8.900H11z"/>', 'mouse-r': '<rect x="6" y="2.500" width="12" height="19" rx="6"/><path d="M12 2.500v7.500M6 10h12"/><path class="hot" d="M13 3.700c2.400.4 3.800 2.300 3.800 5.200H13z"/>', stick: '<circle cx="12" cy="12" r="9.500"/><circle class="hot" cx="14.200" cy="9.800" r="4.300"/>', swipe: '<path d="M2.500 12h19M6 8.500 2.500 12 6 15.500M18 8.500l3.500 3.500-3.500 3.500"/><circle class="hot" cx="12" cy="12" r="4"/>' };
const ADVICE = ['The pigeon hears footsteps. Sneak for the last few steps, then jump.', 'On a thin branch watch the arc at the bottom and lean against the tilt.', 'Slipped? Claws in time and your cat hangs on. Jump pulls it back up.', 'Dry grey branches without leaves break first.', 'A gust of wind hides your steps, and rocks you harder.', 'You can take the pigeon from the next branch too, if it is within reach of a leap.', 'A tired pigeon reacts later. Keep chasing it.'];
const PICS = [1, 2].map(i => `./assets/ui/leap-${i}.webp`), pics = {}; const fetchPic = i => pics[i] ||= Object.assign(new Image(), { src: PICS[i] });
const hold = {
  on: false, at: 0, n: 0,
  /** what the players of this match hold in their hands */
  hands() { const seats = run?.mode === 'split' ? S.seats.map(s => [s.dev.startsWith('pad') ? 'pad' : s.dev, CATS[s.key].name, TINT[s.key]]) : [[touch.on ? 'touch' : 'mouse']]; if (run?.mode !== 'split' && !touch.on && padCount() > 0) return [['kbm', 'Keyboard and mouse'], ['pad', 'Gamepad']]; return seats; },
  show(level, spec) {
    const n = level - 1, first = !this.on; if (first) { this.on = true; this.at = performance.now(); this.n++; const i = n % PICS.length, e = $('hold-pic'), im = fetchPic(i); e.dataset.i = i; e.classList.remove('in'); const put = () => { e.src = im.src; e.classList.add('in'); }; im.complete && im.naturalWidth ? put() : im.addEventListener('load', put, { once: true }); this.v = 0; this.go(0, 0, 'Looking for the place…'); void $('hold-bar').offsetWidth; $('hold-tip').textContent = ADVICE[(n + this.n - 1) % ADVICE.length];
      const H = this.hands(), box = $('hold-keys'); $('hold').dataset.n = H.length; box.replaceChildren(...H.map(([k, name, tint]) => { const s = document.createElement('section'); if (H.length > 1 && name) { const h = document.createElement('h3'); h.textContent = name; if (tint) h.style.setProperty('--c', tint); s.append(h); } const u = document.createElement('ul'); for (const [caps, text, main] of H.length > 2 ? KEYS[k].slice(0, -1) : KEYS[k]) { const li = document.createElement('li'), c = document.createElement('span'); if (main) li.className = 'main'; c.className = 'caps'; for (const x of caps) { const b = document.createElement('kbd'); if (x[0] === '~') { b.className = 'pic'; b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${GLYPH[x.slice(1)]}</svg>`; } else { b.textContent = x; if (k === 'touch') b.className = 'round'; } c.append(b); } const t = document.createElement('span'); t.textContent = text; li.append(c, t); u.append(li); } s.append(u); return s; })); }
    $('hold-lv').textContent = `Level ${level}`; $('hold-name').textContent = spec?.name || ''; $('hold-sub').textContent = spec?.tree && !spec.name.toLowerCase().includes(spec.tree.toLowerCase()) ? spec.tree : ''; document.body.classList.add('hold');
  },
  /** the bar creeps to v within sec seconds; the browser moves it by itself while the page is busy building */
  go(v, sec = .5, text) { if (!this.on || v < this.v) return; this.v = v; const i = $('hold-bar').querySelector('i'); i.style.transitionDuration = sec + 's'; i.style.transform = `translateX(${Math.round(-1000 * (1 - v)) / 10}%)`; if (text) $('hold-text').textContent = text; },
  /** long enough to read a line or two, never longer than that on purpose */
  async hide() { if (!this.on) return; this.go(1, .3, 'Go!'); await wait(clamp((this.n < 2 ? 2600 : 1300) - (performance.now() - this.at), 260, 2600)); this.on = false; document.body.classList.remove('hold'); },
  drop() { this.on = false; document.body.classList.remove('hold'); }
};

// ---------------------------------------------------------------- a match
const seedNow = () => 1 + Math.floor(Math.random() * 2e9);
let lock = null; const awake = async on => { try { if (on && !lock) { lock = await navigator.wakeLock?.request('screen') || null; lock?.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch { lock = null; } };
const wide = async () => { if (!touch.on || document.fullscreenElement) return; try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { } }; // a phone gets the whole screen, if the page around us allows it
async function start(o) {
  if (busy) return; busy = true; wide(); awake(true); audio.start(); audio.volume(S.volume / 100); note(o.mode === 'net' ? 'Connecting…' : $('net-note').textContent); paint(); let link = null;
  try {
    if (o.mode === 'split' && S.seats.some(s => !devOK(s.dev))) { S.mode = 'split'; return; }
    if (o.mode === 'net') { link = await connect(o.code); if (link === 'full') return note('This room already has four cats.', true); if (!link) return note('Could not connect. If this page was not opened from Claude, start the server from the server folder.', true); note(link.local ? 'No network: only tabs of this browser will see each other.' : NET_NOTE, link.local); }
    await swapping; run = { ...o, t: 0 }; hold.show(o.level || 1, levelSpec(o.level || 1)); hold.go(.10, .6, 'Waking the cats…'); await wait(420); state = 'play'; hideAll(); sitter = null; game.menu = false; game.clearCast(); game.seed = 0; game.phase = 'none'; game.easy = S.hard !== 'hard'; game.goal = 5; game.host = o.mode !== 'net'; const crew = o.mode === 'net' ? 1 : o.mode === 'split' ? S.seats.length : 1 + S.bots; let inn = 0; const cast = async a => { const i = inn++, p = await game.addPlayer(a, k => hold.go(.10 + .30 * (i + k) / crew, .25, 'Waking the cats…')); hold.go(.10 + .30 * (i + 1) / crew, .25); return p; };
    if (o.mode === 'net') {
      S.code = o.code; S.mode = 'net'; const me = { key: S.cat, name: S.name || CATS[S.cat].name }; me.player = await cast({ key: me.key, name: me.name, kind: 'local', id: link.id, slot: Math.random() * 6 | 0 }); game.addView(me.player, 'all'); if (o.join) hold.go(.45, 6, 'Looking for your friends…');
      sync = new Sync(game, link, me, { level: (l, s) => level(l, s || seedNow()), over: () => results(), full: () => { toMenu(); note('This room already has four cats.', true); }, lost: () => toast('Connection lost. You are playing alone'), people: (p, on) => { toast(on ? `${p.name} joined` : `${p.name} left`); tag(); } });
      try { history.replaceState(null, '', '#room-' + o.code); } catch { } $('room-tag').hidden = false; tag();
    } else {
      $('room-tag').hidden = true; if (o.mode === 'solo') { const p = await cast({ key: S.cat, name: S.name || CATS[S.cat].name, kind: 'local', id: 'p0', slot: 0 }); game.addView(p, 'all'); const rest = o.pals?.length ? o.pals : CAT_KEYS.filter(k => k !== S.cat).map(k => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 3); if (run) run.pals = rest; for (let i = 0; i < S.bots; i++) await cast({ key: rest[i], name: CATS[rest[i]].name, kind: 'bot', id: 'b' + i, slot: i + 1, skill: game.easy ? .45 + .1 * i : .85 + .05 * i }); }
      else for (const [i, s] of S.seats.entries()) { const twin = S.seats.filter((q, j) => j < i && q.key === s.key).length, p = await cast({ key: s.key, name: CATS[s.key].name + (twin ? ' ' + (twin + 1) : ''), kind: 'local', id: 'p' + i, slot: i }); game.addView(p, s.dev); }
      if (o.f) for (const p of game.players) p.feathers = o.f[p.id] || 0; await level(o.level || 1, o.seed || seedNow());
    } game.strike();
    mouse.off(); $('corner').hidden = false; pads(); if (o.mode === 'net') { if (link.local) toast('No network: only tabs of this browser are visible'); else if (o.join) setTimeout(() => { if (sync && game.players.length < 2) toast('Nobody here yet. Check the code or wait for your friend'); }, 7000); }
  } catch (e) { console.error(e); toast('Something broke: ' + (e.message || e)); await toMenu(); } finally { busy = false; paint(); if (state === 'menu') choose(shownCat()); }
}
const tag = () => { const b = $('room-tag'); if (run?.mode === 'net') b.textContent = `Code ${run.code} · ${game.players.length} of 4`; };
$('room-tag').onclick = async () => { const t = run?.code || '', link = window.claude ? t : location.href; try { await navigator.clipboard.writeText(link); toast(window.claude ? 'Code copied: ' + t : 'Link copied'); } catch { toast('Room code: ' + t); } };
let building = Promise.resolve();
function level(n, seed) { // one tree after another, behind the picture of a leap
  return building = building.catch(() => { }).then(async () => {
    const spec = levelSpec(n), was = hold.on; hold.show(n, spec); if (!was) await wait(420); if ($('result').open) $('result').close(); const b = hold.v, slow = k => clamp(pace.load * k, .5, 9), t0 = performance.now(); game.tell = k => [() => hold.go(b + (1 - b) * .25, 4, 'Looking for the place…'), () => hold.go(b + (1 - b) * .70, slow(.6), PLACES[spec.place].site ? 'Setting the scene…' : 'Growing the tree…'), () => hold.go(b + (1 - b) * .95, slow(.8), 'Calling the pigeon…')][k](); let s; try { s = await game.build(n, seed); } finally { game.tell = null; } pace.load = clamp((performance.now() - t0) / 1000, .5, 12); if (state !== 'play') return hold.drop(); layout(); for (const v of game.views) v.intro = calm ? 0 : 1; pace.t = pace.n = 0; pace.up = 1; await wait(80); await hold.hide(); if (state !== 'play') return; banner(s.name, `Level ${n} · ${s.tree}`); tag(); clearTimeout(level.t); level.t = setTimeout(() => { if (state === 'play' && game.level === n) game.ahead(); }, 5000);
  });
}
function banner(a, b) { const e = $('banner'); e.hidden = true; void e.offsetWidth; e.children[0].textContent = a; e.children[1].textContent = b; e.hidden = false; clearTimeout(banner.t); banner.t = setTimeout(() => { e.hidden = true; }, 4200); }
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }
const meters = h => h.toFixed(1) + ' m';
function onEvent(k, d) {
  if (state !== 'play') return; const mine = p => game.views.some(v => v.p === p), solo = game.views.length === 1;
  if (k === 'catch') toast(mine(d) && solo ? 'Got it! The pigeon is yours' : `${d.name} caught the pigeon`);
  if (k === 'miss') { d.p.rig.sulk = 2.5; if (mine(d.p)) audio.play('miss'); } if (k === 'miss' && mine(d.p)) toast({ seen: 'The pigeon saw you', far: 'Too far. Creep closer', close: 'So close!' }[d.why]);
  if (k === 'snap' && mine(d)) toast('The branch snapped'); if (k === 'fell' && mine(d.p) && d.h > 1.6) toast(`${meters(d.h)} down, and on all four paws`);
  if (k === 'swat' && (mine(d.x) || mine(d.y))) toast(`${d.x.name} swatted ${d.y?.name || 'a neighbour'}`);
  if (k === 'next') { if (game.players.some(p => p.feathers >= game.goal)) { game.phase = 'over'; results(); } else level(game.level + 1, seedNow()); }
}
const clock = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
function results() {
  const L = [...game.players].sort((a, b) => b.feathers - a.feathers); $('r-title').textContent = L.length > 1 ? `${L[0].name} wins!` : 'Five feathers!'; if (run) { const t = Math.round(run.t), fresh = L.length < 2 && !(S.best > 0 && S.best <= t); if (fresh) { S.best = t; save(); } $('r-time').textContent = `Time ${clock(t)}` + (L.length < 2 ? fresh ? ' · your new best' : ` · best ${clock(S.best)}` : ''); } $('r-list').replaceChildren(...L.map(p => { const li = document.createElement('li'), i = document.createElement('i'), n = document.createElement('span'), s = document.createElement('small'), b = document.createElement('b'); i.style.background = TINT[p.key]; n.textContent = p.name; const f = p.falls || 0; s.textContent = p.kind === 'remote' ? '' : f ? `${f} fall${f > 1 ? 's' : ''}` : 'not a single fall'; b.textContent = p.feathers; li.append(i, n, s, b); return li; }));
  const boss = !sync || sync.host; $('again').disabled = !boss; $('again').textContent = boss ? 'Play again' : 'Waiting for the host'; if (!$('result').open) $('result').showModal();
}
$('again').onclick = () => { for (const p of game.players) { p.feathers = 0; p.falls = 0; } run.t = 0; run.trees = 0; $('result').close(); level(game.level + 1, seedNow()); };
$('r-leave').onclick = $('leave').onclick = () => toMenu();

// ---------------------------------------------------------------- pause, settings, help
const paused = () => $('pause').open || $('settings').open || $('help').open;
function pause() { if (state !== 'play' || paused() || $('result').open || hold.on || document.body.classList.contains('dark')) return; $('pause').showModal(); }
$('menu-btn').onclick = pause; $('resume').onclick = () => $('pause').close();
document.addEventListener('visibilitychange', () => { audio.sleep(document.hidden); if (!document.hidden && state === 'play') awake(true); if (document.hidden && !sync) pause(); }); document.addEventListener('click', e => { const b = e.target.closest?.('button'); if (b && !b.disabled && !b.closest('#pads')) audio.play(b.matches('[aria-pressed],[role=radio],.cat') ? 'pick' : 'tick'); }); addEventListener('gamepadconnected', () => state === 'menu' && paint()); addEventListener('gamepaddisconnected', () => state === 'menu' && paint());
$('open-set').onclick = $('p-set').onclick = () => { $('quality').value = S.quality; $('volume').value = S.volume; $('sens').value = S.sens; setNote(); $('settings').showModal(); };
const NAMES = { low: 'Fast', mid: 'Medium', high: 'High', ultra: 'Ultra' }; const setNote = () => { $('set-note').textContent = S.quality === 'auto' ? `Now: ${NAMES[tier]}. If it starts to stutter, the picture simplifies itself.` : state === 'play' ? 'The tree and the fur will change on the next level.' : ''; };
$('quality').onchange = async e => { S.quality = e.target.value; save(); pace.lite = 0; game.res = 1; game.setQuality(quality()); setNote(); resize(); if (state === 'menu') { $('settings').close(); await toMenu(); } };
$('volume').oninput = e => { S.volume = +e.target.value; audio.start(); audio.volume(S.volume / 100); save(); }; $('sens').oninput = e => { S.sens = +e.target.value; game.sens = S.sens / 100; save(); };
const HELP = [['', 'Keyboard 1', 'Keyboard 2', 'Gamepad', 'Touch'], ['Walk and climb', 'W, click or left button: towards the cursor', 'Arrows', 'Left stick', 'Left stick'], ['Back, let go of the branch', 'S', 'Down arrow', 'Left stick', 'Left stick'], ['Keep balance', 'A and D', 'Arrows', 'Left stick', 'Left stick'], ['Jump', 'Space: towards the cursor', 'Enter', 'A', 'Jump'], ['Claws: grab, swat', 'E, or click while falling', '/', 'X, R2', 'Claws'], ['Sneak', 'Shift', 'Right Shift', 'B, L2', 'Sneak'], ['Meow', 'Q', 'Period', 'Y', 'Meow'], ['Look around', 'Cursor to the edge or right button', '—', 'Right stick', 'Finger on the right']];
$('open-help').onclick = $('p-help').onclick = () => { const cols = touch.on ? [0, 4, 3] : [0, 1, 2, 3], t = document.createElement('table'); HELP.forEach((r, i) => { const tr = t.insertRow(); for (const c of cols) { const x = document.createElement(i && c ? 'td' : 'th'); x.textContent = r[c]; tr.append(x); } }); $('keys').replaceChildren(t); $('help').showModal(); $('help').scrollTop = 0; };
for (const b of document.querySelectorAll('dialog .close')) b.onclick = () => b.closest('dialog').close(); for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d && d.id !== 'result') d.close(); }); $('result').addEventListener('cancel', e => e.preventDefault());

// ---------------------------------------------------------------- first-time hints, each shown until it has been done once
const T = (pc, ph, keys) => touch.on ? ph : keys && !game.views[0].live ? keys : pc;
const TIPS = [
  ['goal', () => game.levelT > .6, () => game.players.length > 1 ? 'Catch the pigeon before the others. Five feathers win' : 'Catch the pigeon five times. It moves to a new place every time', (p, t) => t > 3.6],
  ['save', p => p.mode === 'limb' && Math.abs(p.x) > .66, () => T('You are slipping! E or click to grab on', 'You are slipping! Press Claws'), p => p.mode === 'hang' || p.in.claw],
  ['pull', p => p.mode === 'hang' && p.t - p.modeT > .4, () => T('Hold W or the left button to pull yourself back up', 'Push the stick forward to pull yourself up'), p => p.mode === 'limb'],
  ...[['wreck', 'An old wreck in the woods. Windows, door and boot are open: climb in'], ['roofs', 'Rooftops of the old town. Mind the gaps between the houses'], ['tide', 'Low tide. The hold and the wheelhouse are open: have a look inside']].map(([k, s]) => ['at_' + k, () => game.spec?.place === k && game.levelT > .8, () => s, (p, t) => t > 4.2]),
  ['hop', p => game.tree?.site && p.mode === 'ground' && p.target && !p.target.prey && game.levelT > 5, () => T('Space jumps to the cursor: onto a roof, through a window, down into the hold', 'The bright mark is where you will land. Press Jump', 'The bright mark is where you will land. Press Space'), p => p.mode === 'air' && p.air?.tgt],
  ['go2', p => !game.tree?.site && p.mode === 'ground' && game.levelT > 2.6, () => T('Point at the tree and hold W or the left mouse button', 'Push the stick forward, straight into the trunk. Your cat will climb by itself', 'W goes forward, straight into the trunk. Or lead your cat with the mouse'), p => p.mode === 'climb'],
  ['up2', p => p.mode === 'climb' && p.t - p.modeT > .8, () => T('Your cat climbs towards the cursor. Point at a branch and it gets there by itself', 'Hold forward; sideways goes round the trunk. Your cat steps onto branches by itself', 'Hold W. A and D go round the trunk. Your cat steps onto branches by itself'), p => p.mode === 'limb'],
  ['bal', p => p.mode === 'limb' && p.thin > .3, () => T('Thin branch! Leaning right, press A. Leaning left, press D', 'Thin branch! Push the stick against the lean'), (p, t) => t > 3.5 && p.mode === 'limb' && Math.abs(p.x) < .3],
  ['jump2', p => p.mode === 'limb' && p.target && !p.target.prey && p.t - p.modeT > 2, () => T('Space jumps to the cursor. The bright mark is where you will land', 'The bright mark is where you will land. Press Jump', 'The bright mark is where you will land. Press Space'), p => p.mode === 'air' && p.air?.tgt],
  ['sneak', p => p.mode === 'limb' && game.pigeon.landed && p.preyD < 2.6, () => T('The pigeon is near and it hears steps. Hold Shift to sneak', 'The pigeon is near and it hears steps. Use Sneak'), (p, t) => p.crouch > .6 && t > 1.2],
  ['cam2', p => p.mode === 'limb' && p.t > 14 && !game.views[0].hand, () => T('Move the cursor to the edge or hold the right button to look around', 'Swipe on the right to look around'), () => game.views[0].hand],
  ['pounce', p => p.target?.prey && p.odds > .6 && p.mode !== 'air', () => T('In reach! Space', 'In reach! Jump'), p => p.mode === 'air'],
];
const tip = { k: null, t: 0, gap: 0 };
function tips(dt) {
  const e = $('tip'), v = game.views.length === 1 && state === 'play' && game.phase === 'play' ? game.views[0] : null; if (!v) { e.hidden = true; tip.k = null; return; } const p = v.p; tip.gap -= dt; { const slow = tip.k?.[0] === 'save' && p.mode === 'limb'; if (slow !== !!tip.slow) { tip.slow = slow; $('b-claw').classList.toggle('pulse', slow); if (!sync && game.phase === 'play') game.scaleT = slow ? .32 : 1; } }
  e.classList.toggle('up', p.mode === 'limb' || p.mode === 'hang'); if (tip.k) { tip.t += dt; const [k, on, , done] = tip.k; if (done(p, tip.t)) { S.seen[k] = 1; save(); } if (S.seen[k] ? tip.t > .6 : !on(p) && tip.t > 1.5) { tip.k = null; e.hidden = true; tip.gap = .8; } return; }
  if (tip.gap > 0 && !(Math.abs(p.x) > .66 && !S.seen.save)) return; tip.k = TIPS.find(([k, on]) => !S.seen[k] && on(p)) || null; if (tip.k && tip.k[0] !== 'save' && !$('banner').hidden) tip.k = null; /* one text at a time: the name of the place first */ if (tip.k) { tip.t = 0; e.textContent = tip.k[2](); e.hidden = false; }
}

// ---------------------------------------------------------------- touch
const pads = () => { const on = touch.on && state === 'play' && game.views.length === 1; $('pads').hidden = !on; hud.touch = on; };
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !touch.on) { touch.on = true; pads(); } }, true); addEventListener('keydown', () => { if (touch.on && state === 'play' && matchMedia('(any-pointer: fine)').matches) { touch.on = false; pads(); } });

// ---------------------------------------------------------------- frame loop
let last = 0, shown = 0, faults = 0, curs = '';
/** the cursor is a paw: plain = come here, ringed = a leap lands there (on the pigeon: it may work), orange = leap now, she gets it. No cursor: the keys follow the picture */
function pointer(plain) { const v = !plain && game?.views.find(v => v.dev === 'all' || v.dev === 'kbm'), p = v && (v.live || mouse.on()) && v.p, t = p && p.mode !== 'air' && p.cur ? p.target : null, c = plain ? '' : !p ? 'off' : t?.prey ? p.odds > .6 ? 'prey' : p.odds > .3 ? 'leap' : 'go' : t && t.off < .12 ? 'leap' : 'go'; if (c !== curs) canvas.dataset.cur = curs = c; }
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000 || 0); adapt((now - last) / 1000 || 0); last = now; if (!game?.tree) return;
  if (state === 'play' && hit('Escape')) pause(); const hold = state === 'play' && (paused() || $('result').open); pointer(state !== 'play' || hold || touch.on); if (hold && !sync) { flush(); return; }
  game.frozen = hold; if (game.phase !== 'load') try { game.tick(dt); } catch (e) { if (faults++ < 5) (self.reportError || console.error)(e); } /* the picture goes on */ flush(); if (sync) sync.tick(dt); if (run) run.t += dt; if (game.phase === 'load' || !game.views.length) return;
  game.render(renderer.domElement.width, renderer.domElement.height); shown++; if (state === 'play') { hud.draw(game, dt); tips(dt); }
}

/** the loading bar only ever moves forward */
let far = 0; const step = (v, t) => { if (!document.body.classList.contains('loading') || v < far) return; far = v; $('bar').firstElementChild.style.width = Math.round(100 * v) + '%'; $('load-text').textContent = t; };
async function boot(old) {
  try {
    if (old?.S) Object.assign(S, old.S); tidy(); const room = /^#room-([a-z0-9]{3,6})$/i.exec(location.hash); if (room) { S.code = cleanCode(room[1]); S.mode = 'net'; }
    stats.on = () => step(.70 * stats.done / Math.max(stats.total, 24), 'Fetching the forest…');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); canvas.addEventListener('webglcontextlost', () => { $('load-text').textContent = 'The graphics card dropped the picture. Reload the page.'; document.body.classList.add('loading'); });
    game = new Game(renderer, quality()); game.sens = S.sens / 100; game.events = onEvent; hud = new Hud($('hud')); hud.keys = { all: { l: 'A', r: 'D', jump: 'Space' }, kbm: { l: 'A', r: 'D', jump: 'Space' }, kb2: { l: '', r: '', jump: 'Enter' }, pad0: { jump: 'A' }, pad1: { jump: 'A' }, pad2: { jump: 'A' }, pad3: { jump: 'A' } };
    bindCanvas(canvas, () => state === 'play' && game.views.some(v => v.dev === 'all' || v.dev === 'kbm') && !touch.on); bindTouch($('pads'), $('stick'), $('stick').firstElementChild, { jump: $('b-jump'), claw: $('b-claw'), crouch: $('b-crouch'), meow: $('b-meow') });
    await Promise.all([game.init(), A.cat(shownCat()), document.fonts.load('italic 1000 20px Nunito', 'Cat'), document.fonts.load('800 16px Nunito', 'Cat')]); step(.72, 'Growing the tree…'); addEventListener('resize', resize); requestAnimationFrame(frame); resize(); await toMenu(); resize();
    step(1, 'Here they come…'); while (shown < 3) await wait(30); document.body.classList.remove('loading');
    if (old?.run) { if (old.run.mode === 'net') await start({ mode: 'net', code: cleanCode(old.run.code) }); else { S.mode = old.run.mode; await start(old.run); pause(); } }
  } catch (e) { console.error(e); document.body.classList.add('loading'); $('load-text').textContent = /webgl/i.test(e.message || '') ? 'This browser has no WebGL 2. Update it or turn on hardware acceleration.' : 'Could not load: ' + (e.message || e) + '. Reload the page.'; }
}
if (/[?&]debug\b/.test(location.search)) window.__cats = { get game() { return game; }, get sync() { return sync; }, get state() { return state; }, S, start, level, toMenu, pace, hold };
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ S, run: run && state === 'play' ? { mode: run.mode, code: run.code, level: game.level, seed: game.seed, f: Object.fromEntries(game.players.map(p => [p.id, p.feathers])) } : null }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
