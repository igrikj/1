// The page around the game: menu, windows, devices, rooms, pause, results and the frame loop.
import * as THREE from 'three';
import { stats, clamp } from './core.js';
import * as A from './assets.js';
import { Game, TIERS, levelSpec } from './game.js';
import { CATS, CAT_KEYS, prepare } from './cat.js';
import { Hud, TINT } from './hud.js';
import { Sync } from './sync.js';
import { connect, makeCode, cleanCode, cleanName } from './net.js';
import { bindCanvas, bindTouch, flush, hit, padCount, touch, mouse } from './input.js';
import * as audio from './audio.js';

const $ = id => document.getElementById(id), wait = ms => new Promise(f => setTimeout(f, ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- what the player chose, kept between visits
const S = { cat: 'ginger', mode: 'solo', bots: 1, hard: 'easy', name: '', code: '', quality: 'auto', volume: 80, sens: 100, best: 0, seats: [{ key: 'ginger', dev: 'kbm' }, { key: 'siamese', dev: 'kb2' }], seen: {} };
try { Object.assign(S, JSON.parse(localStorage.getItem('cats') || '{}')); } catch { }
const tidy = () => {
  if (!CATS[S.cat]) S.cat = 'ginger'; if (!['solo', 'split', 'net'].includes(S.mode)) S.mode = 'solo'; S.bots = clamp(S.bots | 0, 0, 3); S.name = cleanName(S.name); S.code = cleanCode(S.code);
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
  if (game.menu && game.views[0]) { const low = h < 520, tall = !wide && w <= 760; game.views[0].shot = tall ? { yaw: .72, el: .05, dist: 1.0, sx: 0, sy: -.235, body: .30 } : { yaw: .66, el: .04, dist: low ? 1.05 : 1.12, sx: w > 760 ? -.10 : -.15, sy: low ? -.08 : -.13, body: .36 }; }
}

// ---------------------------------------------------------------- menu
const radio = (box, value, pick) => { for (const b of box.querySelectorAll('button')) { b.setAttribute('aria-checked', String(b.dataset.v === String(value))); b.tabIndex = b.dataset.v === String(value) ? 0 : -1; if (!b.onclick) { b.onclick = () => pick(b.dataset.v); b.onkeydown = e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const l = [...box.children], q = l[(l.indexOf(b) + d + l.length) % l.length]; q.focus(); q.click(); }; } } };
const DEV = { kbm: 'WASD и мышь', kb2: 'Стрелки и Enter', pad0: 'Геймпад 1', pad1: 'Геймпад 2', pad2: 'Геймпад 3', pad3: 'Геймпад 4' };
const devOK = d => d.startsWith('pad') ? +d.slice(3) < padCount() : !touch.on || matchMedia('(any-pointer: fine)').matches;
function paint() {
  tidy(); const phone = touch.on && !matchMedia('(any-pointer: fine)').matches && !padCount(); if (phone && S.mode === 'split') S.mode = 'solo'; $('mode').querySelector('[data-v=split]').hidden = phone; const c = CATS[S.cat]; $('cat-name').textContent = c.name; $('cat-trait').textContent = `${c.trait} · ${c.breed.toLowerCase()}`; $('cat-bio').textContent = c.bio;
  $('cat-stats').replaceChildren(...Object.entries(c.stars).map(([k, n]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = k[0].toUpperCase() + k.slice(1); v.setAttribute('aria-label', `${n} из 5`); for (let i = 0; i < 5; i++) { const o = document.createElement('i'); if (i < n) o.className = 'on'; v.append(o); } d.append(t, v); return d; }));
  radio($('cats'), S.cat, choose); radio($('mode'), S.mode, v => { S.mode = v; paint(); }); radio($('bots'), S.bots, v => { S.bots = +v; paint(); }); radio($('hard'), S.hard, v => { S.hard = v; paint(); }); for (const m of ['solo', 'split', 'net']) $('p-' + m).hidden = S.mode !== m;
  $('play').textContent = busy ? 'Минутку…' : S.mode === 'net' ? 'Создать комнату' : 'На дерево'; $('play').disabled = busy; $('name').placeholder = c.name; if (document.activeElement !== $('name')) $('name').value = S.name; if (document.activeElement !== $('code')) $('code').value = S.code; seats(); save();
}
function seats() {
  const opt = (v, t, on) => { const o = document.createElement('option'); o.value = v; o.textContent = t; o.selected = on; return o; };
  $('seats').replaceChildren(...S.seats.map((s, i) => { const li = document.createElement('li'), dot = document.createElement('i'), cat = document.createElement('select'), dev = document.createElement('select'), del = document.createElement('button'); dot.style.background = TINT[s.key]; cat.setAttribute('aria-label', `Кошка игрока ${i + 1}`); dev.setAttribute('aria-label', `Управление игрока ${i + 1}`); cat.append(...CAT_KEYS.map(k => opt(k, CATS[k].name, k === s.key))); dev.append(...Object.entries(DEV).map(([k, t]) => opt(k, devOK(k) ? t : t + ' — нет', k === s.dev))); cat.onchange = () => { s.key = cat.value; paint(); }; dev.onchange = () => { const o = S.seats.find(q => q !== s && q.dev === dev.value); if (o) o.dev = s.dev; s.dev = dev.value; paint(); }; del.type = 'button'; del.textContent = '×'; del.setAttribute('aria-label', `Убрать игрока ${i + 1}`); del.disabled = S.seats.length < 3; del.onclick = () => { S.seats.splice(i, 1); paint(); }; li.append(dot, cat, dev, del); return li; }));
  $('add-seat').hidden = S.seats.length > 3; const bad = S.seats.filter(s => !devOK(s.dev)); $('seat-note').textContent = bad.length ? `Не подключено: ${bad.map(s => DEV[s.dev].toLowerCase()).join(', ')}. Подключи и нажми на нём любую кнопку.` : S.seats.length < 4 ? 'Для третьего и четвёртого игрока нужны геймпады.' : '';
}
$('add-seat').onclick = () => { const used = S.seats.map(s => s.dev), dev = Object.keys(DEV).sort((a, b) => devOK(b) - devOK(a)).find(d => !used.includes(d)) || 'pad0', key = CAT_KEYS.find(k => !S.seats.some(s => s.key === k)) || 'ginger'; S.seats.push({ key, dev }); paint(); };
let swapping = null;
const turn = d => choose(CAT_KEYS[(CAT_KEYS.indexOf(S.cat) + d + CAT_KEYS.length) % CAT_KEYS.length]);
async function choose(k) { // the chosen cat takes the branch
  if (k === S.cat) return; S.cat = k; paint(); audio.start(); if (swapping) return; swapping = (async () => { try { while (sitter && sitter.key !== S.cat && state === 'menu') { const key = S.cat, b = sitter.b, s = sitter.s, dir = sitter.dir; await A.cat(key); await prepare(key, game.q); await game.recast(sitter, key); Object.assign(sitter, { b, s, mode: 'limb', dir, x: 0, xv: 0, v: 0 }); sitter.anchors(1); game.fx('land', sitter.F.p, .4, sitter); game.fx('rustle', sitter.F.p, .5); setTimeout(() => state === 'menu' && audio.play('meow', sitter.F.p, .8, CATS[key].voice), 350); } } finally { swapping = null; } })();
}
$('cats').append(...CAT_KEYS.map(k => { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = k; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', CATS[k].name); b.title = CATS[k].name; return b; }));
$('prev').onclick = () => turn(-1); $('next').onclick = () => turn(1);
$('name').oninput = e => { S.name = cleanName(e.target.value); save(); }; $('code').oninput = e => { S.code = cleanCode(e.target.value); save(); }; $('code').onkeydown = e => { if (e.key === 'Enter') $('join').click(); };
$('join').onclick = () => { if (S.code.length < 3) return note('Введи код, который прислал друг.', true); start({ mode: 'net', code: S.code, join: true }); };
$('play').onclick = () => start({ mode: S.mode, code: S.mode === 'net' ? makeCode() : '' });
const note = (t, bad) => { $('net-note').textContent = t; $('net-note').classList.toggle('bad', !!bad); };

// drag the menu picture: turn around the cat, flick to change it
{ let x0 = null, lx = 0; const m = $('menu'); m.addEventListener('pointerdown', e => { if (e.target.closest('button,input,select,#how')) return; x0 = lx = e.clientX; }); addEventListener('pointermove', e => { if (x0 === null || state !== 'menu') return; const v = game.views[0]; if (v) v.drag = clamp((v.drag || 0) - (e.clientX - lx) * .006, -2.4, 2.4); lx = e.clientX; }); addEventListener('pointerup', () => { x0 = null; }); }

async function toMenu() {
  state = 'menu'; awake(false); sync?.close(); sync = null; run = null; for (const d of document.querySelectorAll('dialog[open]')) d.close(); hideAll(); if (location.hash.startsWith('#room-')) history.replaceState(null, '', location.pathname + location.search);
  document.body.classList.add('dark'); await wait(stats.done && !document.body.classList.contains('loading') ? 420 : 0); game.menu = true; game.host = true; game.frozen = false; game.scaleT = game.slow = 1; game.zoomT = 0; game.clearCast(); await game.build(1, menuSeed);
  await A.cat(S.cat); sitter = await game.addPlayer({ key: S.cat, kind: 'menu', name: CATS[S.cat].name, id: 'menu' }); game.pose(sitter); game.addView(sitter, 'none'); layout(); $('menu').hidden = false; paint(); await wait(60); document.body.classList.remove('dark');
}
const hideAll = () => { $('menu').hidden = $('pads').hidden = $('corner').hidden = $('banner').hidden = $('tip').hidden = true; hud?.clear(); };

// ---------------------------------------------------------------- a match
const seedNow = () => 1 + Math.floor(Math.random() * 2e9);
let lock = null; const awake = async on => { try { if (on && !lock) { lock = await navigator.wakeLock?.request('screen') || null; lock?.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch { lock = null; } };
const wide = async () => { if (!touch.on || document.fullscreenElement) return; try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { } }; // a phone gets the whole screen, if the page around us allows it
async function start(o) {
  if (busy) return; busy = true; wide(); awake(true); audio.start(); audio.volume(S.volume / 100); note(o.mode === 'net' ? 'Подключаемся…' : $('net-note').textContent); paint(); let link = null;
  try {
    if (o.mode === 'split' && S.seats.some(s => !devOK(s.dev))) { S.mode = 'split'; return; }
    if (o.mode === 'net') { link = await connect(o.code); if (link === 'full') return note('В этой комнате уже четыре кошки.', true); if (!link) return note('Не получилось подключиться. Если страница открыта не из Claude, запусти сервер из папки server.', true); note(link.local ? 'Сеть недоступна: увидят друг друга только вкладки этого браузера.' : 'Создай комнату и отправь друзьям код — они открывают эту же страницу и входят, до четырёх кошек на дереве.', link.local); }
    await swapping; document.body.classList.add('dark'); await wait(420); state = 'play'; hideAll(); sitter = null; game.menu = false; game.clearCast(); game.seed = 0; game.phase = 'none'; game.easy = S.hard !== 'hard'; game.goal = 5; game.host = o.mode !== 'net'; run = { ...o, t: 0 };
    if (o.mode === 'net') {
      S.code = o.code; S.mode = 'net'; const me = { key: S.cat, name: S.name || CATS[S.cat].name }; me.player = await game.addPlayer({ key: me.key, name: me.name, kind: 'local', id: link.id, slot: Math.random() * 6 | 0 }); game.addView(me.player, 'all');
      sync = new Sync(game, link, me, { level: (l, s) => level(l, s || seedNow()), over: () => results(), full: () => { toMenu(); note('В этой комнате уже четыре кошки.', true); }, lost: () => toast('Связь пропала — играешь без друзей'), people: (p, on) => { toast(on ? `На дереве ${p.name}` : `Кошка ушла: ${p.name}`); tag(); } });
      try { history.replaceState(null, '', '#room-' + o.code); } catch { } $('room-tag').hidden = false; tag();
    } else {
      $('room-tag').hidden = true; if (o.mode === 'solo') { const p = await game.addPlayer({ key: S.cat, name: S.name || CATS[S.cat].name, kind: 'local', id: 'p0', slot: 0 }); game.addView(p, 'all'); const rest = o.pals?.length ? o.pals : CAT_KEYS.filter(k => k !== S.cat).map(k => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 3); if (run) run.pals = rest; for (let i = 0; i < S.bots; i++) await game.addPlayer({ key: rest[i], name: CATS[rest[i]].name, kind: 'bot', id: 'b' + i, slot: i + 1, skill: game.easy ? .45 + .1 * i : .85 + .05 * i }); }
      else for (const [i, s] of S.seats.entries()) { const twin = S.seats.filter((q, j) => j < i && q.key === s.key).length, p = await game.addPlayer({ key: s.key, name: CATS[s.key].name + (twin ? ' ' + (twin + 1) : ''), kind: 'local', id: 'p' + i, slot: i }); game.addView(p, s.dev); }
      if (o.f) for (const p of game.players) p.feathers = o.f[p.id] || 0; await level(o.level || 1, o.seed || seedNow());
    }
    mouse.off(); $('corner').hidden = false; pads(); if (o.mode === 'net') { if (link.local) toast('Сеть недоступна: видны только вкладки этого браузера'); else if (o.join) setTimeout(() => { if (sync && game.players.length < 2) toast('В комнате пока никого. Проверь код или подожди друга'); }, 7000); }
  } catch (e) { console.error(e); toast('Что-то сломалось: ' + (e.message || e)); await toMenu(); } finally { busy = false; paint(); }
}
const tag = () => { const b = $('room-tag'); if (run?.mode === 'net') b.textContent = `Код ${run.code} · ${game.players.length} из 4`; };
$('room-tag').onclick = async () => { const t = run?.code || '', link = window.claude ? t : location.href; try { await navigator.clipboard.writeText(link); toast(window.claude ? 'Код скопирован: ' + t : 'Ссылка скопирована'); } catch { toast('Код комнаты: ' + t); } };
let building = Promise.resolve();
function level(n, seed) { // one tree after another, behind a short blackout
  return building = building.catch(() => { }).then(async () => {
    document.body.classList.add('dark'); await wait(game.phase === 'none' ? 0 : 420); if ($('result').open) $('result').close(); const s = await game.build(n, seed); if (state !== 'play') return; layout(); for (const v of game.views) v.intro = calm ? 0 : 1; pace.t = pace.n = 0; pace.up = 1; await wait(80); document.body.classList.remove('dark'); banner(s.name, `Уровень ${n} · ${s.tree.toLowerCase()}`); tag();
  });
}
function banner(a, b) { const e = $('banner'); e.hidden = true; void e.offsetWidth; e.children[0].textContent = a; e.children[1].textContent = b; e.hidden = false; clearTimeout(banner.t); banner.t = setTimeout(() => { e.hidden = true; }, 4200); }
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }
const meters = h => h.toFixed(1).replace('.', ',') + ' м';
function onEvent(k, d) {
  if (state !== 'play') return; const mine = p => game.views.some(v => v.p === p), solo = game.views.length === 1;
  if (k === 'catch') toast(mine(d) && solo ? 'Есть! Голубь в лапах' : `Голубь пойман: ${d.name}`);
  if (k === 'miss') { d.p.rig.sulk = 2.5; if (mine(d.p)) audio.play('miss'); } if (k === 'miss' && mine(d.p)) toast({ seen: 'Голубь тебя заметил', far: 'Далековато — подползи ближе', close: 'Почти! Ещё чуть-чуть' }[d.why]);
  if (k === 'snap' && mine(d)) toast('Ветка сломалась'); if (k === 'fell' && mine(d.p) && d.h > 1.6) toast(`${meters(d.h)} вниз — и на четыре лапы`);
  if (k === 'swat' && (mine(d.x) || mine(d.y))) toast(`${d.x.name}: лапой по соседу`);
  if (k === 'next') { if (game.players.some(p => p.feathers >= game.goal)) { game.phase = 'over'; results(); } else level(game.level + 1, seedNow()); }
}
const clock = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
function results() {
  const L = [...game.players].sort((a, b) => b.feathers - a.feathers); $('r-title').textContent = L.length > 1 ? `Победа: ${L[0].name}` : 'Пять перьев!'; if (run) { const t = Math.round(run.t), fresh = L.length < 2 && !(S.best > 0 && S.best <= t); if (fresh) { S.best = t; save(); } $('r-time').textContent = `Время ${clock(t)}` + (L.length < 2 ? fresh ? ' — твой рекорд' : ` · рекорд ${clock(S.best)}` : ''); } $('r-list').replaceChildren(...L.map(p => { const li = document.createElement('li'), i = document.createElement('i'), n = document.createElement('span'), s = document.createElement('small'), b = document.createElement('b'); i.style.background = TINT[p.key]; n.textContent = p.name; const f = p.falls || 0; s.textContent = p.kind === 'remote' ? '' : f ? `падений: ${f}` : 'ни одного падения'; b.textContent = p.feathers; li.append(i, n, s, b); return li; }));
  const boss = !sync || sync.host; $('again').disabled = !boss; $('again').textContent = boss ? 'Ещё раз' : 'Ждём хозяина комнаты'; if (!$('result').open) $('result').showModal();
}
$('again').onclick = () => { for (const p of game.players) { p.feathers = 0; p.falls = 0; } run.t = 0; run.trees = 0; $('result').close(); level(game.level + 1, seedNow()); };
$('r-leave').onclick = $('leave').onclick = () => toMenu();

// ---------------------------------------------------------------- pause, settings, help
const paused = () => $('pause').open || $('settings').open || $('help').open;
function pause() { if (state !== 'play' || paused() || $('result').open || document.body.classList.contains('dark')) return; $('pause').showModal(); }
$('menu-btn').onclick = pause; $('resume').onclick = () => $('pause').close();
document.addEventListener('visibilitychange', () => { audio.sleep(document.hidden); if (!document.hidden && state === 'play') awake(true); if (document.hidden && !sync) pause(); }); document.addEventListener('click', e => { const b = e.target.closest?.('button'); if (b && !b.disabled && !b.closest('#pads')) audio.play(b.matches('[aria-pressed],[role=radio],.cat') ? 'pick' : 'tick'); }); addEventListener('gamepadconnected', () => state === 'menu' && paint()); addEventListener('gamepaddisconnected', () => state === 'menu' && paint());
$('open-set').onclick = $('p-set').onclick = () => { $('quality').value = S.quality; $('volume').value = S.volume; $('sens').value = S.sens; setNote(); $('settings').showModal(); };
const NAMES = { low: 'быстрая', mid: 'средняя', high: 'высокая', ultra: 'предельная' }; const setNote = () => { $('set-note').textContent = S.quality === 'auto' ? `Сейчас ${NAMES[tier]}. Если станет дёргаться, картинка сама упростится.` : state === 'play' ? 'Дерево и шерсть обновятся на следующем уровне.' : ''; };
$('quality').onchange = async e => { S.quality = e.target.value; save(); pace.lite = 0; game.res = 1; game.setQuality(quality()); setNote(); resize(); if (state === 'menu') { $('settings').close(); await toMenu(); } };
$('volume').oninput = e => { S.volume = +e.target.value; audio.start(); audio.volume(S.volume / 100); save(); }; $('sens').oninput = e => { S.sens = +e.target.value; game.sens = S.sens / 100; save(); };
const HELP = [['', 'Клавиатура 1', 'Клавиатура 2', 'Геймпад', 'Экран'], ['Идти и лезть', 'W, клик или левая кнопка: туда, где курсор', 'Стрелки', 'Левый стик', 'Левый стик'], ['Назад, отпустить ветку', 'S', 'Стрелка вниз', 'Левый стик', 'Левый стик'], ['Держать равновесие', 'A и D', 'Стрелки', 'Левый стик', 'Левый стик'], ['Прыжок', 'Пробел: туда, где курсор', 'Enter', 'A', 'Прыжок'], ['Когти: вцепиться, ударить', 'E, в падении и клик', '/', 'X, R2', 'Когти'], ['Красться', 'Shift', 'Правый Shift', 'B, L2', 'Красться'], ['Мяукнуть', 'Q', 'Точка', 'Y', 'Мяу'], ['Осмотреться', 'Курсор к краю кадра или правая кнопка', '—', 'Правый стик', 'Палец справа']];
$('open-help').onclick = $('p-help').onclick = () => { const cols = touch.on ? [0, 4, 3] : [0, 1, 2, 3], t = document.createElement('table'); HELP.forEach((r, i) => { const tr = t.insertRow(); for (const c of cols) { const x = document.createElement(i && c ? 'td' : 'th'); x.textContent = r[c]; tr.append(x); } }); $('keys').replaceChildren(t); $('help').showModal(); $('help').scrollTop = 0; };
for (const b of document.querySelectorAll('dialog .close')) b.onclick = () => b.closest('dialog').close(); for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d && d.id !== 'result') d.close(); }); $('result').addEventListener('cancel', e => e.preventDefault());

// ---------------------------------------------------------------- first-time hints, each shown until it has been done once
const T = (pc, ph, keys) => touch.on ? ph : keys && !game.views[0].live ? keys : pc;
const TIPS = [
  ['goal', () => game.levelT > .6, () => game.players.length > 1 ? 'Поймай голубя раньше других. Пять перьев — победа' : 'Поймай голубя пять раз — он каждый раз на новом дереве', (p, t) => t > 3.6],
  ['save', p => p.mode === 'limb' && Math.abs(p.x) > .66, () => T('Срываешься! E или клик — вцепиться когтями',  'Срываешься! Жми «Когти»'), p => p.mode === 'hang' || p.in.claw],
  ['pull', p => p.mode === 'hang' && p.t - p.modeT > .4, () => T('Держи W или левую кнопку — подтянуться обратно на ветку',  'Веди стик вперёд — подтянуться на ветку'), p => p.mode === 'limb'],
  ['go2', p => p.mode === 'ground' && game.levelT > 2.6, () => T('Наведи курсор на дерево и держи W или левую кнопку мыши',  'Веди стик вперёд, прямо в ствол. Дальше кошка полезет сама', 'W — вперёд, прямо в ствол. Или веди кошку мышью: куда курсор, туда и она'), p => p.mode === 'climb'],
  ['up2', p => p.mode === 'climb' && p.t - p.modeT > .8, () => T('Кошка лезет туда, где курсор. Наведи на ветку — выберется на неё сама',  'Держи вперёд, вбок — вокруг ствола. На ветку кошка выберется сама', 'Держи W. A и D — вокруг ствола. На ветку кошка выберется сама'), p => p.mode === 'limb'],
  ['bal', p => p.mode === 'limb' && p.thin > .3, () => T('Тонко! Клонит вправо — жми A, влево — D', 'Тонко! Веди стик против наклона'), (p, t) => t > 3.5 && p.mode === 'limb' && Math.abs(p.x) < .3],
  ['jump2', p => p.mode === 'limb' && p.target && !p.target.prey && p.t - p.modeT > 2, () => T('Пробел — прыжок к курсору. Светлая метка — куда допрыгнет',  'Светлая метка — куда допрыгнет. Жми «Прыжок»', 'Светлая метка — куда допрыгнет. Пробел'), p => p.mode === 'air' && p.air?.tgt],
  ['sneak', p => p.mode === 'limb' && game.pigeon.landed && p.preyD < 2.6, () => T('Голубь близко. Shift — красться, он слышит шаги', 'Голубь близко. «Красться» — он слышит шаги'), (p, t) => p.crouch > .6 && t > 1.2],
  ['cam2', p => p.mode === 'limb' && p.t > 14 && !game.views[0].hand, () => T('Веди курсор к краю или держи правую кнопку — кадр повернётся',  'Проведи пальцем справа — кадр повернётся'), () => game.views[0].hand],
  ['pounce', p => p.target?.prey && p.odds > .6 && p.mode !== 'air', () => T('Достанешь! Пробел', 'Достанешь! «Прыжок»'), p => p.mode === 'air'],
];
const tip = { k: null, t: 0, gap: 0 };
function tips(dt) {
  const e = $('tip'), v = game.views.length === 1 && state === 'play' && game.phase === 'play' ? game.views[0] : null; if (!v) { e.hidden = true; tip.k = null; return; } const p = v.p; tip.gap -= dt; { const slow = tip.k?.[0] === 'save' && p.mode === 'limb'; if (slow !== !!tip.slow) { tip.slow = slow; $('b-claw').classList.toggle('pulse', slow); if (!sync && game.phase === 'play') game.scaleT = slow ? .32 : 1; } }
  e.classList.toggle('up', p.mode === 'limb' || p.mode === 'hang'); if (tip.k) { tip.t += dt; const [k, on, , done] = tip.k; if (done(p, tip.t)) { S.seen[k] = 1; save(); } if (S.seen[k] ? tip.t > .6 : !on(p) && tip.t > 1.5) { tip.k = null; e.hidden = true; tip.gap = .8; } return; }
  if (tip.gap > 0 && !(Math.abs(p.x) > .66 && !S.seen.save)) return; tip.k = TIPS.find(([k, on]) => !S.seen[k] && on(p)) || null; if (tip.k) { tip.t = 0; e.textContent = tip.k[2](); e.hidden = false; }
}

// ---------------------------------------------------------------- touch
const pads = () => { const on = touch.on && state === 'play' && game.views.length === 1; $('pads').hidden = !on; hud.touch = on; };
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !touch.on) { touch.on = true; pads(); } }, true); addEventListener('keydown', () => { if (touch.on && state === 'play' && matchMedia('(any-pointer: fine)').matches) { touch.on = false; pads(); } });

// ---------------------------------------------------------------- frame loop
let last = 0, shown = 0, curs = '';
/** the cursor is a paw: plain = come here, ringed = a leap lands there (on the pigeon: it may work), orange = leap now, she gets it. No cursor: the keys follow the picture */
function pointer(plain) { const v = !plain && game?.views.find(v => v.dev === 'all' || v.dev === 'kbm'), p = v && (v.live || mouse.on()) && v.p, t = p && p.mode !== 'air' && p.cur ? p.target : null, c = plain ? '' : !p ? 'off' : t?.prey ? p.odds > .6 ? 'prey' : p.odds > .3 ? 'leap' : 'go' : t && t.off < .12 ? 'leap' : 'go'; if (c !== curs) canvas.dataset.cur = curs = c; }
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000 || 0); adapt((now - last) / 1000 || 0); last = now; if (!game?.tree) return;
  if (state === 'play' && hit('Escape')) pause(); const hold = state === 'play' && (paused() || $('result').open); pointer(state !== 'play' || hold || touch.on); if (hold && !sync) { flush(); return; }
  game.frozen = hold; if (game.phase !== 'load') game.tick(dt); flush(); if (sync) sync.tick(dt); if (run) run.t += dt; if (game.phase === 'load' || !game.views.length) return;
  game.render(renderer.domElement.width, renderer.domElement.height); shown++; if (state === 'play') { hud.draw(game, dt); tips(dt); }
}

async function boot(old) {
  try {
    if (old?.S) Object.assign(S, old.S); tidy(); const room = /^#room-([a-z0-9]{3,6})$/i.exec(location.hash); if (room) { S.code = cleanCode(room[1]); S.mode = 'net'; }
    stats.on = () => { $('bar').firstElementChild.style.width = Math.round(100 * stats.done / Math.max(stats.total, 26)) + '%'; };
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); canvas.addEventListener('webglcontextlost', () => { $('load-text').textContent = 'Видеокарта сбросила картинку. Обнови страницу.'; document.body.classList.add('loading'); });
    game = new Game(renderer, quality()); game.sens = S.sens / 100; game.events = onEvent; hud = new Hud($('hud')); hud.keys = { all: { l: 'A', r: 'D', jump: 'Пробел' }, kbm: { l: 'A', r: 'D', jump: 'Пробел' }, kb2: { l: '', r: '', jump: 'Enter' }, pad0: { jump: 'A' }, pad1: { jump: 'A' }, pad2: { jump: 'A' }, pad3: { jump: 'A' } };
    bindCanvas(canvas, () => state === 'play' && game.views.some(v => v.dev === 'all' || v.dev === 'kbm') && !touch.on); bindTouch($('pads'), $('stick'), $('stick').firstElementChild, { jump: $('b-jump'), claw: $('b-claw'), crouch: $('b-crouch'), meow: $('b-meow') });
    await Promise.all([game.init(), A.cat(S.cat), document.fonts.load('700 20px Unbounded', 'Кот'), document.fonts.load('600 16px Onest', 'Кот')]); addEventListener('resize', resize); requestAnimationFrame(frame); resize(); await toMenu(); resize();
    while (shown < 3) await wait(30); document.body.classList.remove('loading');
    if (old?.run) { if (old.run.mode === 'net') await start({ mode: 'net', code: cleanCode(old.run.code) }); else { S.mode = old.run.mode; await start(old.run); pause(); } }
    for (const n = CAT_KEYS.length, i0 = CAT_KEYS.indexOf(S.cat), l = [1, -1, 2, -2, 3, -3]; l.length;) { const k = CAT_KEYS[(i0 + l.shift() + n) % n]; await wait(900); if (state === 'menu') { await A.cat(k); await prepare(k, game.q); } }
  } catch (e) { console.error(e); document.body.classList.add('loading'); $('load-text').textContent = /webgl/i.test(e.message || '') ? 'Браузеру не хватает WebGL 2. Обнови его или включи аппаратное ускорение.' : 'Не загрузилось: ' + (e.message || e) + '. Обнови страницу.'; }
}
if (/[?&]debug\b/.test(location.search)) window.__cats = { get game() { return game; }, get sync() { return sync; }, get state() { return state; }, S, start, level, toMenu, pace };
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ S, run: run && state === 'play' ? { mode: run.mode, code: run.code, level: game.level, seed: game.seed, f: Object.fromEntries(game.players.map(p => [p.id, p.feathers])) } : null }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
