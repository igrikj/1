// Клиент: управление, камера, сглаживание сети, интерфейс.
import * as THREE from 'three';
import { CFG, ACT, ACT_NAME, BTN, KINDS } from '../shared/config.js';
import { HX, HZ, FOODS, SOLID, FOOD0, HOME, FLOOR0, footprint, within, near, free, ground } from '../shared/map.js';
import { newBody, stepBody, girth } from '../shared/body.js';
import { makeWorld, CRUMB } from './world.js';
import { Fx } from './fx.js';
import { CatView } from './cat.js';
import { Post } from './post.js';
import { installLight, readBake } from './light.js';
import { file } from './files.js';
import { Game } from '../shared/game.js';
import { audio, sfx } from './sfx.js';

const K = CFG.SIZE, $ = (id) => document.getElementById(id), show = (id, v) => { $(id).hidden = !v; }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const DELAY = 0.13; // чужих показываем чуть в прошлом, зато плавно
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const plural = (n, one, many) => (n === 1 ? one : many);

export async function startApp({ connect, solo = false, online = null }) { // online: вторая кнопка, комната с друзьями
  const S = { phase: 'load', id: 0, lobby: null, me: null, i: -1, snaps: [], ents: [], who: null, dead: false, watch: 0, pend: [], seq: 0, body: null, prev: null, off: new THREE.Vector3(), acc: 0, cam: { yaw: 0, pitch: 0.2, d: 3.7 }, shake: 0, lock: false, fin: null, target: -1, lan: '', tk: 0 };
  let net = null, r; const low = !matchMedia('(any-pointer: fine)').matches; // телефон или планшет: картинка легче
  try { r = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' }); } catch { $('load').firstChild.textContent = 'Your browser can’t show 3D. Turn on hardware acceleration or open the game in Chrome.'; return; }
  const cap = Math.min(devicePixelRatio, 2, Math.sqrt((low ? 0.9e6 : 2.6e6) / (innerWidth * innerHeight)) + 0.12); let pr = cap, full = low ? 2 : 4; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  await document.fonts?.load('900 40px Rubik', 'Crunch').catch(() => {});
  let world, crowd, catBin; try { const [light, load, catB] = await Promise.all([file('light.bin'), import('./crowd.js'), file('cat.bin')]), bake = readBake(light); catBin = catB; installLight(bake); world = makeWorld(bake); world.reflect(r); crowd = await load.loadCrowd(); } catch (e) { $('load').firstChild.textContent = e.message; throw e; }
  const { scene, sun, dir } = world, cam = new THREE.PerspectiveCamera(50, 1, 0.1, 300), fx = new Fx(scene, world.flash, world.loose, low), post = new Post(r, low), cat = new CatView(scene, catBin); scene.add(crowd.obj); if (low) sun.shadow.mapSize.set(1536, 1536);
  const mark = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.38, 4), new THREE.MeshBasicMaterial({ color: '#ffc62e', depthTest: false, transparent: true })); mark.scale.setScalar(K); mark.renderOrder = 40; mark.rotation.x = Math.PI; mark.visible = false; scene.add(mark);
  const size = () => { r.setPixelRatio(pr); r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; const v = r.getDrawingBufferSize(new THREE.Vector2()); post.size(v.x, v.y); }; addEventListener('resize', size); size();

  // --- анимация одного таракана
  const mkEnt = () => ({ x: 0, y: 0, z: 0, yaw: 0, a: { name: 'idle', t: Math.random() * 9 }, b: { name: 'idle', t: 0 }, mix: 0, act: 0, bomb: false, gone: false, rate: 0.93 + Math.random() * 0.14 });
  const setAct = (e, name, dt) => {
    if (e.a.name !== name) { e.b = e.a; e.a = { name, t: crowd.clip[name].loop ? Math.random() * 3 : 0 }; e.mix = 1; }
    const k = name === 'walk' ? 0.95 : name === 'eat' ? 1.1 : 1; e.a.t += dt * k * (crowd.clip[name].loop ? e.rate : 1); e.b.t += dt; e.mix = Math.max(0, e.mix - dt * 8);
  };

  // взрывная волна: таракан кувыркается в полёте, падает плашмя и поднимается, когда придёт в себя
  function tumble(e, dt) {
    const hit = e.act === ACT.hit, vx = (e.x - (e.ox ?? e.x)) / (dt || 1), vz = (e.z - (e.oz ?? e.z)) / (dt || 1); e.ox = e.x; e.oz = e.z; if (!dt) return;
    if (hit && e.y > 0.05 && !e.tw) { const v = Math.hypot(vx, vz); if (v > 1 && v < 60) { e.tx = vz / v; e.tz = -vx / v; e.tw = Math.min(11, 1.5 + v * 0.55); e.ta ||= 0; } }
    if (!e.ta && !e.tw) return;
    if (e.tw && hit && e.y > 0.05) { e.ta += e.tw * dt; return; }
    const turn = Math.PI * 2, near2 = Math.round(e.ta / turn) * turn, flat = Math.floor(e.ta / Math.PI) * Math.PI + Math.PI / 2, to = hit && Math.abs(e.ta - near2) > 0.8 ? flat : near2; e.ta += (to - e.ta) * (1 - Math.exp(-dt * (hit ? 13 : 8))); if (!hit) { e.tw = 0; if (Math.abs(e.ta - near2) < 0.02) e.ta = 0; }
  }

  // --- сеть
  function onMsg(m) {
    if (m.t === 'welcome') { S.id = m.id; if (!solo) { try { history.replaceState(null, '', '#' + m.room); } catch { /* в рамке нельзя */ } } }
    if (m.t === 'lan') { S.lan = m.url; lobby(); }
    if (m.t === 'full') { net?.close?.(); net = null; const b = $('join').querySelector('.go'); b.disabled = $('alt').disabled = false; $('jerr').textContent = m.all ? 'All rooms are busy right now. Try again in a few minutes.' : 'This room is full.'; }
    if (m.t === 'lobby') { S.lobby = m; if (m.phase === 'lobby' && S.phase !== 'lobby') toLobby(); lobby(); if (solo && !S.solo1) { S.solo1 = true; net ? net.send({ t: 'start' }) : setTimeout(() => net.send({ t: 'start' })); } }
    if (m.t === 'begin') begin(m);
    if (m.t === 's' && S.phase === 'play') snap(m); else if (m.t === 's' && S.phase === 'final' && S.snaps.length) { S.snaps.push({ at: performance.now() / 1000, e: m.e, p: move(m.p), c: m.c, l: m.l }); if (S.snaps.length > 12) S.snaps.shift(); }
    if (m.t === 'final') final(m);
  }
  const onClose = () => { S.phase = 'lost'; show('load', true); $('load').firstChild.textContent = 'Connection lost. Refresh the page to come back.'; document.exitPointerLock?.(); };

  // --- предметы: где стоят сейчас (для столкновений) и что нарисовано
  function still() { S.poses = HOME; S.solids = [...FLOOR0]; S.foods = FOODS.map((f) => ({ ...f })); S.shown = []; world.loose.reset(); }
  function move(l) {
    if (!l?.length) return S.poses; S.poses = [...S.poses];
    for (let k = 0; k < l.length; k += 8) { const i = l[k], p = [l[k + 1] / 100, l[k + 2] / 100, l[k + 3] / 100, l[k + 4] / 2000, l[k + 5] / 2000, l[k + 6] / 2000, l[k + 7] / 2000]; S.poses[i] = p; S.solids[i] = footprint(i, p); if (i >= FOOD0) { S.foods[i - FOOD0].x = p[0]; S.foods[i - FOOD0].z = p[2]; } }
    return S.poses;
  }
  const lerped = [0, 0, 0, 0, 0, 0, 0];
  function things(a, b, k) {
    for (let i = 0; i < SOLID.length; i++) { const A = a.p[i], B = b.p[i]; if (SOLID[i].h > 40 || (A === B && S.shown[i] === A)) continue; if (A === B) { S.shown[i] = A; world.place(i, A); continue; } S.shown[i] = null; let d = 0; for (let q = 3; q < 7; q++) d += A[q] * B[q]; for (let q = 0; q < 7; q++) lerped[q] = A[q] + ((q > 2 && d < 0 ? -B[q] : B[q]) - A[q]) * k; world.place(i, lerped); }
  }
  // что высыпается из предметов, когда по ним бьёт волна
  const FILL = { cereal: ['#d98a2b', 46, 1], milk: ['#ffffff', 26], can: ['#c22a17', 12], onion: ['#d9a25a', 14], lump: ['#ffffff', 6], cork: ['#c08d55', 6], matches: ['#dcb97c', 10] };
  function spill(x, z) { const o = []; SOLID.forEach((s, i) => { if (s.h > 40) return; const p = S.poses[i], d = Math.hypot(p[0] - x, p[2] - z), k = 1 - d / 8.5, f = s.kind === 'food' ? [CRUMB[s.id], 34] : FILL[s.kind]; if (k > 0 && f) o.push({ x: p[0], y: Math.min(p[1], 3), z: p[2], c: f[0], n: Math.round(1.5 * f[1] * Math.min(1, 0.35 + k)), v: 7 + 12 * k, ring: f[2] }); }); return o; }

  function begin(m) {
    still();
    Object.assign(S, { phase: 'play', i: m.i ?? -1, snaps: [], who: null, dead: !!m.watch, spect: !!m.watch, me: null, body: null, pend: [], seq: 0, fin: null, watch: 0, acc: 0, target: -1, marks: new Set(), growls: [], outs: [], light: 0, lightT: 0, trace: null, tgn: null }); S.ents = Array.from({ length: m.n }, (_, i) => ({ ...mkEnt(), kind: m.k[i] })); move(m.p); fx.clear(); $('feed').replaceChildren(); $('tags').replaceChildren(); document.activeElement?.blur();
    show('lobby', false); show('final', false); show('hud', true); show('alarm', false); sfx.start(); say(m.watch ? 'Round in progress, you are watching' : m.round > 1 ? `Round ${m.round}` : 'Find your target');
  }
  const crew = () => ({ list: S.ents, me: S.ents[S.i], r: girth(S.ents[S.i]?.kind) }); // остальные там, где их видно на экране
  function snap(m) {
    const first = !S.snaps.length; S.snaps.push({ at: performance.now() / 1000, e: m.e, p: move(m.p), c: m.c, l: m.l }); if (S.snaps.length > 12) S.snaps.shift(); S.s = m; if (m.l !== S.light) { S.light = m.l; S.lightT = 0; if (m.l === 1) { sfx.warn(); } if (m.l === 2) sfx.flick(); if (m.l === 3) sfx.lamp(); }
    if (m.who) S.who = m.who;
    if (m.me) {
      S.me = m.me; S.i = m.me.i; const q = m.me.b, b = newBody(); [b.x, b.z, b.yaw, b.vx, b.vz, b.y, b.vy, b.jump, b.fly] = q; if (first) S.cam.yaw = b.yaw;
      if (!m.me.dead) { const old = S.body; S.pend = S.pend.filter((p) => p.s > m.me.ack); for (const p of S.pend) stepBody(b, p, m.me.lock, CFG.DT, S.solids, crew()); if (old) { S.off.x += old.x - b.x; S.off.z += old.z - b.z; if (S.off.length() > 3) S.off.set(0, 0, 0); S.prev.x += b.x - old.x; S.prev.z += b.z - old.z; } else S.prev = { ...b }; S.body = b; }
      if (m.me.dead && !S.dead) { S.dead = true; S.spect = true; }
    }
    for (const v of m.ev || []) event(v);
    hud();
  }
  const at = (i) => { const e = S.ents[i]; return e ? vol(e.x, e.z) : 0; }, vol = (x, z) => 1 / (1 + (Math.hypot(x - eye.x, z - eye.z) / 11) ** 2), eye = new THREE.Vector3();
  function event(v) {
    if (v.k === 'boom') { const k = vol(v.x, v.z); shock(v.x, v.z, k); world.loose.blast(v.x, v.z, CFG.WAVE + 2); fx.boom(v.x, v.z, spill(v.x, v.z), S.ents[v.i]?.kind); sfx.boom(Math.min(1, k * 1.4)); S.shake = Math.max(S.shake, k * 1.5); setTimeout(() => k > 0.15 && sfx.crash(k), 420); if (S.ents[v.i]) S.ents[v.i].gone = S.ents[v.i].dead = true; if (S.phase === 'play') feed(v.who ? `Player blown up: ${v.who}` : 'An innocent roach died'); }
    if (v.k === 'thud') setTimeout(() => { const k = vol(v.x, v.z); fx.thud(v.x, v.z, v.v); world.loose.blast(v.x, v.z, 5 + 3 * v.v); sfx.thud(Math.min(1, 0.25 + k)); S.shake = Math.max(S.shake, 0.12 + k * 0.7 * v.v); if (v.v === 1) { sfx.meow(0.7); if (S.phase === 'play') say('There’s a cat in the kitchen!'); } }, DELAY * 1000);
    if (v.k === 'splat') { const e = S.ents[v.i]; if (e) { e.gone = e.dead = true; fx.thud(v.x, v.z, 0.6, e.kind); } if (S.phase === 'play') feed(`Player killed by the blast: ${v.who}`); }
    if (v.k === 'hurt') { sfx.dead(); S.pain = 1; say(v.hp < 35 ? 'You’re barely alive! Eat from your list to heal' : 'The blast caught you'); }
    if (v.k === 'pounce') sfx.hiss(0.2 + vol(v.x, v.z) * 0.8);
    if (v.k === 'cateye') { sfx.onme(); say('The cat is looking at you! Dodge sideways or get under the table'); }
    if (v.k === 'eaten') setTimeout(() => { const e = S.ents[v.i]; if (e) { e.gone = e.dead = true; fx.thud(v.x, v.z, 0.6, e.kind); } if (S.phase === 'play') feed(v.who ? `The cat caught a player: ${v.who}` : 'The cat caught a roach'); }, DELAY * 1000);
    if (v.k === 'caught') { S.outs.push([v.i, S.t]); if (v.i === S.i) { sfx.miss(); say('You moved in the light: everyone saw you'); } else { sfx.trace(); feed('Someone moved in the light'); } }
    if (v.k === 'pass' && (v.i === S.i || at(v.i) > 0.3)) sfx.pass();
    if (v.k === 'planted') { sfx.plant(); say('Bomb planted. Walk away'); }
    if (v.k === 'busy') { sfx.no(); say('That one already has a bomb'); }
    if (v.k === 'onme') sfx.onme();
    if (v.k === 'ate') { sfx.ate(v.all); say(v.all ? `List finished: +${CFG.PTS.food + CFG.PTS.list}. Here’s a new one` : `${FOODS[v.f].name}: +${CFG.PTS.food}${v.heal ? '. You feel better' : ''}`); }
    if (v.k === 'kill') { sfx.kill(); say(v.hit ? `Target blown up: ${v.name}. +${CFG.PTS.target}` : `That was ${v.name}, not your target, but still +${CFG.PTS.kill}`); }
    if (v.k === 'trace') { sfx.trace(); S.trace = { f: v.f, at: S.t }; say(`Your target ate: ${FOODS[v.f].name.toLowerCase()}. Who was there?`); }
    if (v.k === 'growl') { S.growls.push([v.i, S.t]); sfx.growl(v.i === S.i ? 0.8 : 0.15 + at(v.i) * 0.7); if (v.i === S.i) say('The whole kitchen can hear your stomach. Eat from your list'); }
    if (v.k === 'sniff') { sfx.sniff(); say(v.tg ? (v.n > 1 ? `You smell ${v.n} players. Your target is one of them, a ${KINDS[v.kind]} roach` : `Your target is very close. It’s a ${KINDS[v.kind]} roach`) : v.n ? `${v.n} ${plural(v.n, 'player', 'players')} nearby, but not your target` : 'Only ordinary roaches nearby'); }
    if (v.k === 'miss') { sfx.miss(); say(`That was an ordinary roach: ${CFG.PTS.bot}`.replace('-', '−')); }
    if (v.k === 'dead') { sfx.dead(); say(v.by === 'cat' ? 'The cat caught you. Watch who’s left' : v.by === 'blast' ? 'The blast killed you. Watch who’s left' : 'You got blown up. Watch who’s left'); }
  }

  // --- интерфейс
  function say(t) { const e = $('say'); if (S.phase !== 'play') return; e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  function feed(t) { const d = el('div', t); $('feed').prepend(d); while ($('feed').children.length > 4) $('feed').lastChild.remove(); setTimeout(() => d.remove(), 6000); }
  const link = () => `${S.lan ? S.lan + '/' : location.origin + location.pathname}#${S.lobby.room}`;
  function lobby() {
    const L = S.lobby; if (!L) return; const host = L.host === S.id, n = L.players.length;
    show('join', false); show('room', true); show('link', !solo); $('link').firstElementChild.textContent = link();
    $('who').replaceChildren(...L.players.map((p) => el('li', p.name + (p.id === L.host && n > 1 ? ' (host)' : '')))); $('fn').textContent = L.fakes; $('fm').disabled = $('fp').disabled = !host;
    const ok = n + L.fakes >= 2; show('go', host); $('go').disabled = !ok; $('wait').textContent = !host ? 'The host will start the round.' : ok ? '' : 'You need at least one more player. Invite a friend or add a bot.';
    show('next', host); show('back', host); $('next').disabled = !ok; $('fwait').textContent = host ? '' : 'The host will start the next round.';
  }
  function toLobby() { S.phase = 'lobby'; show('hud', false); show('final', false); show('lobby', true); show('load', false); $('tags').replaceChildren(); $('sig').replaceChildren(); attract(); }
  function hud() {
    const s = S.s, me = S.me; $('time').textContent = `${Math.floor(s.left / 60)}:${String(s.left % 60).padStart(2, '0')}`; $('time').className = s.left <= 20 ? 'hot' : ''; $('men').textContent = `Players alive: ${s.men} of ${s.all}`;
    { const L = s.l, T = ['', 'The light is flickering: it’s about to go dark', 'It’s dark. Run while nobody can see', 'Freeze!'][L] || (s.c && s.c[4] !== 6 ? 'Cat in the kitchen. Don’t run, it’s safe under the table' : ''); if ($('evt').textContent !== T) $('evt').textContent = T; $('evt').className = L === 3 ? 'big' : ''; }
    const on = !!me && !S.dead; for (const k of ['list', 'bomb', 'pts', 'order', 'nose', 'dot']) show(k, on); if (!on) { show('seen', false); show('alarm', false); return; }
    const b = S.body, ul = $('list').querySelector('ul'), items = [...me.done.map((k) => [k, 'ok']), ...me.list.map((k) => [k, near(S.foods[k], b.x, b.z) ? 'near' : ''])], key = JSON.stringify(items); if (ul.dataset.k !== key) { ul.dataset.k = key; ul.replaceChildren(...items.map(([k, c]) => el('li', FOODS[k].name, c))); }
    $('eat').className = me.eat > 0 ? 'on' : ''; $('eat').firstChild.style.width = me.eat * 100 + '%'; S.cdMax = me.cd > (S.cdWas ?? 0) + 0.3 ? me.cd : S.cdMax || CFG.CD; S.cdWas = me.cd; $('ring').style.strokeDashoffset = me.cd / S.cdMax * 100; $('bomb').classList.toggle('wait', me.cd > 0); $('bs').textContent = me.cd > 0 ? Math.ceil(me.cd) + ' s' : 'Ready'; $('pts').textContent = `${me.pts} ${plural(Math.abs(me.pts), 'point', 'points')}`.replace('-', '−');
    const tg = me.tg, O = $('order'), ok = JSON.stringify([tg, S.trace?.f]); if (tg && tg.name !== S.tgn) { if (S.tgn) { feed(`New target: ${tg.name}`); S.trace = null; } S.tgn = tg.name; }
    if (O.dataset.k !== ok) { O.dataset.k = ok; show('order', !!tg); if (tg) { O.children[1].textContent = tg.name; O.children[0].textContent = tg.kind >= 0 ? `Your target, a ${KINDS[tg.kind]} roach` : 'Your target'; O.children[2].replaceChildren(...[...tg.done.map((k) => [k, 'ok']), ...tg.list.map((k) => [k, ''])].map(([k, c]) => el('li', FOODS[k].name, c))); } } const ago = S.trace ? Math.round(S.t - S.trace.at) : 0; O.children[3].textContent = S.trace ? `${FOODS[S.trace.f].name}: ${ago < 2 ? 'just now' : ago + ' s ago'}` : 'No signal yet';
    $('hp').style.width = me.hp / CFG.HP * 100 + '%'; $('fed').style.width = 100 - me.slow * 92 + '%'; $('vit').classList.toggle('low', me.hp < 35); $('vit').classList.toggle('weak', me.slow > 0.35);
    $('hun').textContent = me.hun > 0 && me.hun < 16 ? `Your stomach will growl in ${Math.ceil(me.hun)} s` : me.slow > 0.35 ? 'Hungry: you run slower' : ''; $('nose').className = me.nose > 0 ? 'wait' : ''; $('nose').lastElementChild.textContent = me.nose > 0 ? `sniff in ${Math.ceil(me.nose)} s` : 'sniff'; show('seen', !me.lock && !(me.fuse > 0) && s.l !== 2 && (b.fly || b.y > 0.3 || Math.hypot(b.vx, b.vz) > CFG.WALK * 1.35));
    show('alarm', me.fuse > 0); if (me.fuse > 0) { $('alarm').children[0].textContent = me.fuse.toFixed(1); $('alarm').children[1].textContent = T.on ? 'There’s a bomb on you! Run up to someone and press the bomb' : 'There’s a bomb on you! Run up to someone and click'; }
  }
  function hint() {
    const h = $('hint'), me = S.me; let k = '', t = '';
    if (S.phase === 'play') { if (S.spect) { k = T.on ? 'tap' : 'click'; t = 'watch another player'; } else if (me && S.body) { const f = S.foods.findIndex((q) => near(q, S.body.x, S.body.z)); if (S.target >= 0 && me.fuse > 0) { k = T.on ? 'bomb' : 'click'; t = T.on ? 'pass it on' : 'pass the bomb on'; } else if (S.target >= 0 && me.cd <= 0) { k = T.on ? 'bomb' : 'click'; t = T.on ? 'plant' : 'plant the bomb'; } else if (f >= 0) { k = T.on ? 'eat' : 'E'; t = me.list.includes(f) ? (T.on ? 'this is on your list' : 'hold to eat') : 'pretend to eat'; } if (T.eat && f < 0) T.eat = false; T.food = f; } }
    if (h.dataset.k === k + t) return; h.dataset.k = k + t; h.replaceChildren(...(t ? [el('kbd', k), ' ' + t] : []));
  }
  function final(m) {
    S.fin = m; S.who = m.rows.map((q) => [q.i, q.name]); S.phase = 'final'; mark.visible = false; for (const k of ['list', 'bomb', 'pts', 'order', 'nose', 'dot', 'seen']) show(k, false); $('sig').replaceChildren(); $('hint').replaceChildren(); $('hint').dataset.k = ''; show('alarm', false);
    const alive = m.rows.filter((q) => q.alive), top = m.rows[0], tb = $('final').querySelector('tbody');
    $('final').querySelector('h2').textContent = m.rows.length > 1 && m.rows[1].pts === top.pts ? 'The round is a draw' : `${top.name} wins the round`; $('fw').textContent = alive.length === 1 ? `${alive[0].name} is the only survivor: +${CFG.PTS.alive}` : alive.length ? `Survivors: ${alive.map((q) => q.name).join(', ')}. Each gets +${CFG.PTS.alive}` : 'Nobody survived';
    tb.replaceChildren(...m.rows.map((q) => { const tr = el('tr'), td = el('td', q.name); if (q.by) td.append(el('small', q.by === 'cat' ? 'caught by the cat' : 'blown up by ' + q.by)); else if (!q.alive) td.append(el('small', 'blown up by their own bomb')); tr.append(td, ...[q.kills, q.bots, q.ate, q.pts, q.total].map((v) => el('td', String(v).replace('-', '−')))); return tr; }));
    clearTimeout(S.ft); if (!S.snaps.length) { show('final', true); show('lobby', false); return; }
    $('say').textContent = ''; S.ft = setTimeout(() => { if (S.phase === 'final') { document.exitPointerLock?.(); show('hud', false); show('final', true); } }, CFG.REVEAL * 1000);
  }

  // --- ввод
  const T = { on: false, move: null, look: null, x: 0, y: 0, dx: 0, dy: 0, run: false, eat: false, food: -1 }, keys = new Set(); let drag = null, locked = false, nolock = false; const jumpQ = { v: false };
  const grab = () => { if (T.on) return full2(); if (nolock || document.pointerLockElement) return; try { const p = $('c').requestPointerLock?.(); p?.catch?.((e) => { if (e.name !== 'InvalidStateError' || !locked) nolock = e.name !== 'NotAllowedError' || !S.had; }); if (!$('c').requestPointerLock) nolock = true; } catch { nolock = true; } };
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === $('c'); if (locked) { S.had = true; nolock = false; } else keys.clear(); }); document.addEventListener('pointerlockerror', () => { if (!S.had) nolock = true; });
  const turn = (dx, dy) => { S.cam.yaw = wrap(S.cam.yaw - dx * 0.0026); S.cam.pitch = Math.max(-0.12, Math.min(1.15, S.cam.pitch + dy * 0.0022)); };
  // --- пальцы: слева плавающий джойстик, справа обзор и пометка тапом, действия на кнопках
  function touch(on) { if (T.on === on) return; T.on = on; document.body.classList.toggle('touch', on); if (!on) free2(); if (S.lobby) lobby(); }
  function full2() { if (document.fullscreenElement || self !== top) return; document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); }
  const R0 = 50, R1 = 80, knob = () => { const s = $('stick'), l = Math.hypot(T.dx, T.dy) || 1, k = Math.min(1, R1 / l); s.classList.toggle('on', T.move !== null); s.classList.toggle('run', T.run); s.style.transform = T.move === null ? '' : `translate(${T.x - s.offsetLeft - R1}px,${T.y - s.offsetTop - R1}px)`; s.children[1].style.transform = `translate(${T.dx * k}px,${T.dy * k}px)`; };
  function free2() { T.move = T.look = null; T.dx = T.dy = 0; T.run = T.eat = false; knob(); }
  function tapped(x, y) { let q = -1, best = 46; S.ents.forEach((e, i) => { if (i === S.i || e.gone) return; for (const h of [0.6, 1.6, 2.4]) { post.bend(tmp.set(e.x, e.y + h * K, e.z).project(cam)); if (tmp.z > 1) return; const d = Math.hypot((tmp.x + 1) / 2 * innerWidth - x, (1 - tmp.y) / 2 * innerHeight - y); if (d < best) { best = d; q = i; } } }); return q; }
  $('c').addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return; touch(true); if (S.phase !== 'play' && S.phase !== 'final') return; e.preventDefault(); try { $('c').setPointerCapture(e.pointerId); } catch { /* палец уже убран */ }
    if (T.move === null && !S.spect && S.phase === 'play' && e.clientX < innerWidth * 0.45 && e.clientY > innerHeight * 0.3) { Object.assign(T, { move: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, run: false }); knob(); } else if (T.look === null) Object.assign(T, { look: e.pointerId, lx: e.clientX, ly: e.clientY, far: 0, t0: e.timeStamp });
  });
  $('c').addEventListener('pointermove', (e) => {
    if (e.pointerId === T.move) { T.dx = e.clientX - T.x; T.dy = e.clientY - T.y; const l = Math.hypot(T.dx, T.dy); T.run = l > (T.run ? R1 - 12 : R1); if (l > 10) T.eat = false; knob(); }
    else if (e.pointerId === T.look) { const dx = e.clientX - T.lx, dy = e.clientY - T.ly; T.far += Math.hypot(dx, dy); T.lx = e.clientX; T.ly = e.clientY; turn(dx * 2.6, dy * 2); }
  });
  for (const k of ['pointerup', 'pointercancel']) $('c').addEventListener(k, (e) => {
    if (e.pointerId === T.move) { T.move = null; T.dx = T.dy = 0; T.run = false; knob(); }
    else if (e.pointerId === T.look) { T.look = null; if (k === 'pointerup' && T.far < 12 && e.timeStamp - T.t0 < 350 && S.phase === 'play') { if (S.spect) act(); else { const i = tapped(e.clientX, e.clientY); if (i >= 0) suspect(i); } } }
  });
  const press = (id, f) => $(id).addEventListener('pointerdown', (e) => { if (!T.on && e.pointerType !== 'touch') return; e.preventDefault(); audio.init(); if (S.phase === 'play' && (S.me || S.spect)) f(); });
  press('bomb', act); press('tj', () => { T.eat = false; jumpQ.v = true; }); press('te', () => { T.eat = !T.eat && T.food >= 0; if (!T.eat && !(T.food >= 0)) sfx.no(); }); press('tn', sniff); press('td', () => net.send({ t: 'emo', k: 'dance' })); press('tl', () => net.send({ t: 'emo', k: 'peek' })); press('ts', () => { audio.mute(audio.on); $('ts').classList.toggle('off', !audio.on); });
  const cls = (id, k, v) => $(id).classList.toggle(k, !!v);
  function pad() { if (!T.on || !S.me || S.phase !== 'play') return; const m = S.me; cls('pad', 'spect', S.spect); cls('bomb', 'go2', S.target >= 0 && (m.cd <= 0 || m.fuse > 0)); cls('te', 'hot', T.food >= 0 && !T.eat); cls('te', 'now', T.eat); cls('tn', 'wait', m.nose > 0); const t = m.nose > 0 ? `${Math.ceil(m.nose)} s` : 'Sniff'; if ($('tn').textContent !== t) $('tn').textContent = t; }
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') touch(false); }, true); addEventListener('gesturestart', (e) => e.preventDefault()); document.addEventListener('visibilitychange', () => { if (document.hidden) free2(); });
  addEventListener('pointermove', (e) => { S.ptr = { x: e.clientX / innerWidth * 2 - 1, y: e.clientY / innerHeight * 2 - 1, on: e.target === $('c') }; });
  addEventListener('mousemove', (e) => { if (S.phase !== 'play' && S.phase !== 'final') return; if (locked) turn(Math.max(-250, Math.min(250, e.movementX)), Math.max(-250, Math.min(250, e.movementY))); else if (drag) { turn((e.clientX - drag.x) * 1.8, (e.clientY - drag.y) * 1.8); drag.d += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; } });
  addEventListener('contextmenu', (e) => { if (e.target === $('c')) e.preventDefault(); });
  $('c').addEventListener('mousedown', (e) => { audio.init(); if (e.button === 2 && S.phase === 'play') { suspect(); return; } if (S.phase === 'lobby') { e.preventDefault(); S.ptr = { x: e.clientX / innerWidth * 2 - 1, y: e.clientY / innerHeight * 2 - 1, on: true }; hover(); if (S.target >= 0) { arm(S.sim.ents[S.target], 1.3, true); S.vic = S.target; sfx.plant(); S.next = 5; } return; } if (S.phase !== 'play' || e.button) return; if (locked) return act(); drag = { x: e.clientX, y: e.clientY, d: 0 }; if (!nolock) grab(); });
  addEventListener('mouseup', () => { if (drag && !locked && nolock && drag.d < 6) act(); drag = null; });
  addEventListener('wheel', (e) => { if (S.phase === 'play') S.cam.d = Math.max(2.8, Math.min(7, S.cam.d + Math.sign(e.deltaY) * 0.5)); }, { passive: true });
  addEventListener('blur', () => keys.clear());
  addEventListener('keydown', (e) => {
    if (e.code === 'F3') { e.preventDefault(); show('fps', $('fps').hidden); }
    if (e.target.tagName === 'INPUT' || e.repeat) return; if (e.code === 'KeyM') audio.mute(audio.on); if (S.phase !== 'play') return; if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault(); keys.add(e.code);
    if (e.code === 'Space') jumpQ.v = true; if (e.code === 'KeyF') act(); if (e.code === 'KeyR') suspect(); if (e.code === 'KeyQ') sniff(); if (e.code === 'Digit1') net.send({ t: 'emo', k: 'dance' }); if (e.code === 'Digit2') net.send({ t: 'emo', k: 'peek' });
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  function act() { if (S.spect) { S.watch++; return; } if (!S.me) return; if (S.target < 0 || (S.me.cd > 0 && !S.me.fuse)) { sfx.no(); return; } net.send({ t: 'bomb', i: S.target }); }
  function sniff() { if (!S.me || S.dead) return; if (S.me.nose > 0) sfx.no(); else net.send({ t: 'sniff' }); }
  const has = (...k) => k.some((q) => keys.has(q));
  function input() {
    let f = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0), s = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0); if (T.move !== null && Math.hypot(T.dx, T.dy) > 10) { f = -T.dy; s = T.dx; } // скорость не зависит от нажима: медленный шаг выдал бы игрока
    const l = Math.hypot(f, s) || 1, sn = Math.sin(S.cam.yaw), cs = Math.cos(S.cam.yaw);
    const mx = Math.round((sn * f - cs * s) / l * 100), mz = Math.round((cs * f + sn * s) / l * 100), btn = (has('ShiftLeft', 'ShiftRight') || T.run ? BTN.run : 0) | (jumpQ.v ? BTN.jump : 0) | (has('KeyE') || T.eat ? BTN.eat : 0); jumpQ.v = false; S.dash = btn & BTN.run ? (mx || mz ? 2 : S.dash) : 0; if (S.dash) S.dashAt = S.t; return { s: ++S.seq, mx: mx / 100, mz: mz / 100, run: btn & 1, jump: btn & 2, raw: [S.seq, mx, mz, btn], slow: S.me?.slow || 0 };
  }

  const both = !!online, hash = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };
  const modes = () => { if (!both || net) return; const h = hash(); $('join').querySelector('.go').textContent = h ? 'Join friends' : 'Play'; $('alt').hidden = false; $('alt').textContent = h ? 'Play against bots' : 'Play with friends'; };
  async function enter(friends) {
    audio.init(); if (both) solo = !friends; if (solo) grab(); const name = $('name').value.trim(), b = $('join').querySelector('.go'), lock = (v) => { b.disabled = $('alt').disabled = v; };
    try { localStorage.setItem('roach-name', name); } catch { /* нет хранилища */ }
    lock(true); $('jerr').textContent = '';
    try { net = await (both && friends ? online : connect)(onMsg, onClose); net.send({ t: 'join', name, room: hash() }); } catch (x) { net = null; lock(false); $('jerr').textContent = x.message; }
  }
  $('join').addEventListener('submit', (e) => { e.preventDefault(); enter(both ? !!hash() : !solo); }); $('alt').onclick = () => enter(!hash()); addEventListener('hashchange', modes);
  $('copy').onclick = async () => { if (T.on && navigator.share) { navigator.share({ title: 'Just Another Roach', url: link() }).catch(() => {}); return; } let ok = true; try { await navigator.clipboard.writeText(link()); } catch { const t = el('textarea', link()); document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove(); } $('copy').textContent = ok ? 'Copied' : 'Copy the address by hand'; setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1800); };
  $('fm').onclick = () => net.send({ t: 'fakes', n: S.lobby.fakes - 1 }); $('fp').onclick = () => net.send({ t: 'fakes', n: S.lobby.fakes + 1 });
  for (const b of ['go', 'next']) $(b).onclick = () => { grab(); net.send({ t: 'start' }); }; $('back').onclick = () => net.send({ t: 'lobby' });
  try { $('name').value = localStorage.getItem('roach-name') || ''; } catch { /* нет хранилища */ }

  // --- кадр
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), focus = new THREE.Vector3(0, 1.8, 0), fwd = new THREE.Vector3();
  function remote(now) {
    const T = now - DELAY, q = S.snaps; let a = q[0], b = q[q.length - 1]; for (let i = 1; i < q.length; i++) if (q[i].at >= T) { a = q[i - 1]; b = q[i]; break; } else a = q[i];
    const k = a === b ? 1 : Math.max(0, Math.min(1, (T - a.at) / (b.at - a.at))); things(a, b, k); S.cat = b.c && (!a.c || a.c === b.c ? unpack(b.c) : tween(a.c, b.c, k, b.at - a.at)); S.held = (k < 0.5 ? a : b).l === 3;
    S.ents.forEach((e, i) => { const o = i * 5, A = a.e, B = b.e, code = (k < 0.5 ? A : B)[o + 4]; e.gone = e.dead || B[o + 4] < 0; if (e.gone || A[o + 4] < 0) return; e.x = (A[o] + (B[o] - A[o]) * k) / 50; e.z = (A[o + 1] + (B[o + 1] - A[o + 1]) * k) / 50; e.yaw = A[o + 2] / 100 + wrap((B[o + 2] - A[o + 2]) / 100) * k; e.y = (A[o + 3] + (B[o + 3] - A[o + 3]) * k) / 50; e.act = code & 15; e.bomb = !!(code & 16); });
  }
  const unpack = (c) => ({ x: c[0] / 50, z: c[1] / 50, yaw: c[2] / 200, y: c[3] / 50, s: c[4], t: c[5] / 100, ax: c[6] / 50, az: c[7] / 50 });
  function tween(a, b, k, gap) { const A = unpack(a), B = unpack(b), L = (p, q) => p + (q - p) * k, same = A.s === B.s, o = k < 0.5 ? A : B; return { x: L(A.x, B.x), z: L(A.z, B.z), y: L(A.y, B.y), yaw: A.yaw + wrap(B.yaw - A.yaw) * k, s: o.s, t: same ? L(A.t, B.t) : k < 0.5 ? A.t + k * gap : Math.max(0, B.t - (1 - k) * gap), ax: o.ax, az: o.az }; }
  function own(dt) {
    const e = S.ents[S.i]; if (!e || !S.body || S.dead) return;
    S.acc = Math.min(S.acc + dt, 0.2); const out = [];
    while (S.acc >= CFG.DT) { S.acc -= CFG.DT; const p = input(); S.prev = { ...S.body }; stepBody(S.body, p, S.me.lock, CFG.DT, S.solids, crew()); S.pend.push(p); out.push(p.raw); } if (S.pend.length > 90) S.pend.splice(0, 30); if (out.length) net.send({ t: 'in', s: out });
    S.off.multiplyScalar(Math.exp(-dt * 12)); const k = S.acc / CFG.DT, a = S.prev, b = S.body; e.x = a.x + (b.x - a.x) * k + S.off.x; e.z = a.z + (b.z - a.z) * k + S.off.z; e.y = a.y + (b.y - a.y) * k; e.yaw = a.yaw + wrap(b.yaw - a.yaw) * k;
    const v = Math.hypot(b.vx, b.vz), last = S.snaps[S.snaps.length - 1].e[S.i * 5 + 4]; e.bomb = last >= 0 && !!(last & 16); const act = last & 15; e.act = S.me.lock ? act : b.fly ? ACT.jump : v > CFG.WALK * 1.35 ? ACT.run : v > 0.6 ? ACT.walk : [ACT.eat, ACT.dance, ACT.peek, ACT.bomb].includes(act) ? act : ACT.idle;
    if (e.act === ACT.eat && (S.mt = (S.mt || 0) - dt) < 0) { S.mt = 0.28; sfx.munch(); }
  }
  function pick() {
    S.target = -1; const m = S.ents[S.i]; if (S.phase !== 'play' || S.spect || !m || !S.me) return; let best = 9; const armed = S.me.cd <= 0 || S.me.fuse > 0;
    S.ents.forEach((e, i) => { if (i === S.i || e.gone) return; const dx = e.x - m.x, dz = e.z - m.z, d = Math.hypot(dx, dz); if (d > CFG.REACH) return; const a = Math.abs(wrap(Math.atan2(dx, dz) - S.cam.yaw)); if (a > 1.3) return; const q = d + a * 1.6; if (q < best) { best = q; S.target = i; } });
    mark.visible = S.target >= 0; if (mark.visible) { const e = S.ents[S.target]; mark.position.set(e.x, e.y + 3.35 * K + Math.sin(S.t * 7) * 0.08, e.z); mark.rotation.y = S.t * 2; mark.material.color.set(armed ? (S.me.fuse > 0 ? '#ff4a26' : '#ffc62e') : '#8d8078'); }
  }
  // --- метки: кого подозреваю, где чья еда, у кого заурчал живот
  function aimed() { let q = -1, best = 0.2; S.ents.forEach((e, i) => { if (i === S.i || e.gone) return; post.bend(tmp.set(e.x, e.y + 1.5 * K, e.z).project(cam)); if (tmp.z > 1) return; const d = Math.hypot(tmp.x * cam.aspect, tmp.y) / 1.2; if (d < best) { best = d; q = i; } }); return q; }
  function suspect(at = -1) { const i = S.spect ? -1 : at >= 0 ? at : aimed(); if (i < 0) { sfx.no(); return; } if (S.marks.has(i)) S.marks.delete(i); else { if (S.marks.size >= 6) S.marks.delete(S.marks.values().next().value); S.marks.add(i); } sfx.mark(S.marks.has(i)); }
  function signs() {
    const box = $('sig'), L = []; if (S.phase === 'play' && S.me) {
      S.growls = S.growls.filter(([, t]) => S.t - t < 3); for (const [i] of S.growls) { const e = S.ents[i]; if (e && !e.gone) L.push(['gr', 'grrrowl', e.x, e.y + 4.4 * K, e.z]); }
      S.outs = S.outs.filter(([, t]) => S.t - t < 6); for (const [i] of S.outs) { const e = S.ents[i]; if (e && !e.gone && i !== S.i) L.push(['out', 'player!', e.x, e.y + 4.4 * K, e.z]); }
      if (!S.spect) {
        for (const [i, t] of S.me.mine) { const e = S.ents[i]; if (e && !e.gone) L.push(['mine', `bomb ${Math.ceil(t)}`, e.x, e.y + 4.6 * K, e.z]); }
        for (const i of S.marks) { const e = S.ents[i]; if (!e || e.gone) S.marks.delete(i); else L.push(['sus', '?', e.x, e.y + 4.1 * K, e.z]); } const a = aimed(); if (a >= 0 && !S.marks.has(a) && a !== S.target) { const e = S.ents[a]; L.push(['aim', '', e.x, e.y + 3.6 * K, e.z]); }
        const tl = S.me.tg?.list || []; S.foods.forEach((f, k) => { const hot = S.trace?.f === k && S.t - S.trace.at < 9, tg = tl.includes(k), own = S.me.list.includes(k); if (hot || tg || own) L.push([hot ? 'hot' : tg ? 'tg' : 'own', (hot ? 'Your target ate here' : (tg ? 'target: ' : '') + (own && !tg ? 'yours: ' : '') + f.name.toLowerCase() + (tg && own ? ' (yours too)' : '')), f.x, 3.6, f.z, 1]); });
      }
    }
    while (box.children.length < L.length) box.append(el('span')); while (box.children.length > L.length) box.lastChild.remove(); const put = [];
    L.forEach(([c, t, x, y, z, edge], k) => { const s = box.children[k]; if (s.className !== c) s.className = c; if (s.textContent !== t) s.textContent = t; tmp.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); const back = tmp.z > -0.1, vx = tmp.x; let px, py, out = back; if (!back) { post.bend(tmp.applyMatrix4(cam.projectionMatrix)); px = tmp.x; py = tmp.y; out = Math.abs(px) > 0.9 || Math.abs(py) > 0.82; }
      if (out && edge) { if (back) { px = Math.sign(vx || 1); py = 0.1; } px = Math.sign(px) * Math.min(Math.abs(px), 1 - (s.offsetWidth + (T.on && px > 0 && innerWidth > innerHeight ? 350 : 40)) / innerWidth); py = Math.max(-0.3, Math.min(px < 0 ? 0.12 : 0.45, py)); }
      if (edge) { const w = (s.offsetWidth + 60) / innerWidth, h = 48 / innerHeight; for (let n = 0; n < 6; n++) { const o = put.find((q) => Math.abs(q[0] - px) < w && Math.abs(q[1] - py) < h); if (!o) break; py = o[1] - h - 0.001; } put.push([px, py]); } s.style.opacity = out && !edge ? 0 : out ? 0.6 : 1; s.style.transform = `translate(${((px || 0) * 0.5 + 0.5) * innerWidth}px,${(0.5 - (py || 0) * 0.5) * innerHeight}px) translate(-50%,-50%)`; });
  }
  const gap = (x, y, z) => S.solids.some((s) => s.h < 40 && y < s.h && within(s, x, z, 0.35));
  function camera(dt) {
    if (S.view) { cam.position.set(...S.view.p); focus.set(...S.view.t); cam.lookAt(focus); eye.copy(cam.position); cam.updateMatrixWorld(); return; } // только для проверочных кадров
    const c = S.cam; let who = null;
    if (S.phase === 'play' || (S.phase === 'final' && S.snaps.length)) {
      if (S.spect || S.phase === 'final') { const l = (S.who || []).filter(([i]) => S.ents[i] && !S.ents[i].gone); who = l.length ? S.ents[l[S.watch % l.length][0]] : S.ents[S.i]; } else who = S.ents[S.i];
      if (S.phase === 'final') { c.yaw += dt * 0.35; } if (who) { const base = who.g || 0; S.base = (S.base || 0) + (base - (S.base || 0)) * (1 - Math.exp(-dt * 9)); tmp.set(who.x, 2.3 * K + S.base + Math.max(0, who.y - S.base) * 0.5, who.z); if (S.spect || S.phase === 'final') focus.lerp(tmp, 1 - Math.exp(-dt * 5)); else focus.copy(tmp); }
      const D = S.phase === 'final' ? 10 : c.d, pi = S.phase === 'final' ? 0.62 : c.pitch; let d = 1; const ux = -Math.sin(c.yaw) * Math.cos(pi), uy = Math.sin(pi), uz = -Math.cos(c.yaw) * Math.cos(pi); while (d < D && !gap(focus.x + ux * d, focus.y + uy * d, focus.z + uz * d) && Math.abs(focus.x + ux * d) < HX - 0.3 && Math.abs(focus.z + uz * d) < HZ - 0.3) d += 0.25;
      d = Math.max(1.6, d - 0.25); S.cd = d < (S.cd ?? d) ? d : (S.cd ?? d) + (d - (S.cd ?? d)) * (1 - Math.exp(-dt * 6)); const lift = S.phase === 'final' ? 0.6 : 1.05; cam.position.set(focus.x + ux * S.cd, Math.max(0.45, focus.y + uy * S.cd + 0.35), focus.z + uz * S.cd); cam.lookAt(focus.x, focus.y + lift, focus.z); // взгляд чуть выше таракана: он внизу кадра, а кухня уходит вверх
    } else { // меню: камера ездит по кухне, пока толпа живёт своей жизнью
      if (S.vic < 0) S.shotT += dt; if (S.shotT > SHOTS[S.shot].t) { S.shotT = 0; S.shot = (S.shot + 1) % SHOTS.length; gather(); } const h = SHOTS[S.shot], k = S.shotT / h.t, L = (a, b2, i) => a[i] + (b2[i] - a[i]) * k; S.mx += ((S.ptr?.x ?? 0) - S.mx) * (1 - Math.exp(-dt * 5)); S.my += ((S.ptr?.y ?? 0) - S.my) * (1 - Math.exp(-dt * 5));
      focus.set(L(h.c, h.d || h.c, 0), L(h.c, h.d || h.c, 1), L(h.c, h.d || h.c, 2)); { const v = S.vic >= 0 && S.ents[S.vic]; S.vk = (S.vk || 0) + ((v ? 0.75 : 0) - (S.vk || 0)) * (1 - Math.exp(-dt * 3)); if (v) (S.vp ||= new THREE.Vector3()).set(v.x, 2.2, v.z); S.aim = tmp2.copy(focus); if (S.vp) S.aim.lerp(S.vp, S.vk); } tmp.set(L(h.a, h.b, 0), L(h.a, h.b, 1), L(h.a, h.b, 2)).sub(focus); const yw = -S.mx * 0.22, c1 = Math.cos(yw), s1 = Math.sin(yw); cam.position.set(focus.x + tmp.x * c1 + tmp.z * s1, Math.max(0.7, focus.y + tmp.y + S.my * 1.6), focus.z - tmp.x * s1 + tmp.z * c1); if (S.vp) { fwd.copy(cam.position).sub(S.vp); const dv = fwd.length(); S.bk = (S.bk || 0) + ((S.vic >= 0 ? Math.max(0, 6 - dv) : 0) - (S.bk || 0)) * (1 - Math.exp(-dt * 2.2)); fwd.y = 0; cam.position.addScaledVector(fwd.normalize(), S.bk); cam.position.y += S.bk * 0.22; cam.position.x = Math.max(-HX + 2, Math.min(HX - 1, cam.position.x)); cam.position.z = Math.max(-HZ + 1, Math.min(HZ - 1, cam.position.z)); } cam.lookAt(S.aim); }
    S.shake *= calm ? 0 : Math.exp(-dt * 6); if (S.shake > 0.01) { cam.position.x += (Math.random() - 0.5) * S.shake; cam.position.y += (Math.random() - 0.5) * S.shake; } eye.copy(cam.position); cam.updateMatrixWorld();
  }
  // ножки стола не толкают камеру, а становятся прозрачными, если загораживают таракана
  function ghost(dt) {
    const o = S.phase === 'lobby' && S.vk > 0.1 ? S.vp : focus, dx = o.x - eye.x, dz = o.z - eye.z, L = dx * dx + dz * dz || 1, on = S.phase === 'lobby' || S.phase === 'play' || (S.phase === 'final' && S.snaps.length);
    for (const p of world.posts) { const t = Math.max(0, Math.min(1, ((p.s.x - eye.x) * dx + (p.s.z - eye.z) * dz) / L)), hide = on && t < 0.97 && Math.hypot(eye.x + dx * t - p.s.x, eye.z + dz * t - p.s.z) < p.s.r + 0.9; p.k += ((hide ? 0.16 : 1) - p.k) * (1 - Math.exp(-dt * 12)); const tr = p.k < 0.98; for (const m of p.ms) { m.depthWrite = !tr; m.opacity = tr ? p.k : 1; } }
  }
  // --- живая заставка: та же игра, только без людей
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const SHOTS = [{ t: 13, a: [0, 1.7, -10], b: [-2, 2.2, -9], c: [-14, 2.6, -12.5], m: [-6, -11.5] }, { t: 10, a: [-12.5, 1.5, 18], b: [-14.5, 2, 16], c: [-24, 2.8, 8], m: [-19, 11] }, { t: 11, a: [26, 4.5, 8.5], b: [24, 6, 10], c: [17, 1.6, -1], m: [20, 0] }, { t: 10, a: [23, 1.5, -4], b: [21, 2.2, -5.5], c: [12, 2.4, -13], m: [17, -9] }]; Object.assign(S, { shot: 0, shotT: 0, mx: 0, my: 0 });
  const pack = (c) => ({ e: c.e, p: move(c.p) });
  function attract() { still(); S.sim = new Game({ seed: Math.random() * 1e9 | 0, people: Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: '', fake: true })), events: false }); S.sim.men = 0; S.ents = S.sim.ents.map((e) => ({ ...mkEnt(), kind: e.kind })); S.snaps = []; S.simA = 0.3; S.simN = 0; S.next = 2.5; S.vic = -1; S.who = null; fx.clear(); gather(); }
  // на склейке часть толпы оказывается в новом кадре: зритель этого не видит
  function gather() { for (const e of S.sim.ents) if (e.dead) { e.dead = false; e.bomb = null; e.stun = 0; S.ents[e.i].dead = false; } const [mx, mz] = SHOTS[S.shot].m, l = S.sim.ents.filter((e) => !e.dead && Math.hypot(e.b.x - mx, e.b.z - mz) > 8).slice(0, 15), put = []; for (const e of l) for (let k = 0; k < 40; k++) { const a = Math.random() * 6.283, r = 2 + Math.random() * 7, x = mx + Math.sin(a) * r, z = mz + Math.cos(a) * r; if (!free(x, z, 1, S.sim.props.solids) || put.some(([u, v]) => Math.hypot(u - x, v - z) < 1.8)) continue; put.push([x, z]); Object.assign(e.b, { x, z, vx: 0, vz: 0, yaw: Math.random() * 6 - 3 }); e.mind = { wait: Math.random() * 3 }; break; } S.snaps = []; S.simA = Math.max(S.simA, CFG.DT); S.vic = -1; }
  const arm = (e, t, keep = false) => { if (!e || e.dead || (e.bomb && (!keep || e.bomb.keep))) return; e.bomb = { t, own: [...S.sim.players.values()].find((p) => p.e !== e), passed: true, keep }; };
  function live(dt) {
    if (!S.sim || S.sim.over || (S.sim.t < 60 && S.vic < 0)) attract(); S.simA += dt; S.next -= dt;
    if (S.next < 0) { S.next = 4 + Math.random() * 3; cam.getWorldDirection(fwd); let best = null, q = 1e9; for (const e of S.sim.ents) { if (e.dead) continue; const dx = e.b.x - cam.position.x, dz = e.b.z - cam.position.z, d = Math.hypot(dx, dz), a = Math.abs(wrap(Math.atan2(dx, dz) - Math.atan2(fwd.x, fwd.z) + 0.2)), v = Math.abs(d - 13) + a * 26; if (v < q) { q = v; best = e; } } arm(best, 2.6); }
    while (S.simA >= CFG.DT) { S.simA -= CFG.DT; S.sim.step(); if (++S.simN % 2 === 0 || !S.snaps.length) { S.snaps.push({ at: S.vt - S.simA, ...pack(S.sim.common()) }); if (S.snaps.length > 12) S.snaps.shift(); const ev = S.sim.ev; S.sim.ev = []; for (const v of ev) { if (v.k === 'pass' && v.i === S.vic) S.vic = v.o; if (v.k === 'boom') { event(v); if (v.i === S.vic) { S.slo = 1.5; S.hits = (S.hits || 0) + 1; } } } } }
  }
  function hover() { // навёл мышь на таракана, щёлкнул – бах
    S.target = -1; let best = innerHeight * 0.12; if (S.ptr?.on) S.ents.forEach((e, i) => { if (e.gone || Math.hypot(e.x - eye.x, e.z - eye.z) < 2.2) return; post.bend(tmp.set(e.x, e.y + 1.4 * K, e.z).project(cam)); if (tmp.z > 1) return; const d = Math.hypot((tmp.x - S.ptr.x) * innerWidth / 2, (tmp.y + S.ptr.y) * innerHeight / 2); if (d < best) { best = d; S.target = i; } });
    mark.visible = S.target >= 0; if (mark.visible) { const e = S.ents[S.target]; mark.position.set(e.x, e.y + 3.35 * K + Math.sin(S.t * 7) * 0.08, e.z); mark.rotation.y = S.t * 2; mark.material.color.set('#ffc62e'); } $('c').style.cursor = mark.visible ? 'pointer' : '';
  }
  const shk = { t: 9, k: 0, p: new THREE.Vector3() }; function shock(x, z, k) { shk.t = 0; shk.k = Math.min(1, k * 1.5); shk.p.set(x, 1.4, z); S.punch = Math.max(S.punch || 0, k); }
  S.lens = { focus: 8, blur: 0, max: 0.01 }; S.fov = 94;
  /** Объектив: наводится на вашего таракана, в меню и на раскрытии диафрагма открыта шире. */
  function lens(dt, sdt) {
    const w = S.phase === 'lobby', fin = S.phase === 'final', L = S.lens; let f = cam.position.distanceTo(focus); if (w) { let b = 1e9; for (const e of S.ents) if (!e.gone) { tmp.set(e.x, 1.4 * K, e.z).project(cam); const d = cam.position.distanceTo(sph.center.set(e.x, 1.4 * K, e.z)); if (tmp.z < 1 && d > 2.6 && Math.abs(tmp.x - 0.35) < 0.45 && Math.abs(tmp.y) < 0.8) b = Math.min(b, d); } const vic = S.vic >= 0 && S.ents[S.vic]; if (vic && vic.gone && shk.t > 1.2) S.vic = -1; f = vic ? cam.position.distanceTo(sph.center.set(vic.x, 1.4 * K, vic.z)) : S.target >= 0 ? cam.position.distanceTo(mark.position) : b < 1e8 ? b : 14; }
    const k = 1 - Math.exp(-dt * (w ? 2.5 : 8)); L.focus += (f - L.focus) * k; L.blur += ((w ? 0.0022 - 0.0012 * Math.min(1, (S.vk || 0) * 1.4) : fin ? 0.0016 : 0.0007) - L.blur) * k; if (low && !w) L.blur = 0; L.max += ((w ? 0.009 : 0.004) - L.max) * k; S.punch = (S.punch || 0) * Math.exp(-dt * 7);
    const e = S.body, sp = S.phase === 'play' && e && !S.dead ? Math.hypot(e.vx, e.vz) : 0; S.halt = sp > CFG.WALK * 0.6 ? 0 : (S.halt || 0) + dt; // на развороте скорость на миг падает до нуля, но бег продолжается: угол не распахиваем, пока не упёрлись всерьёз
    const run = S.phase === 'play' && !S.dead && !S.me?.lock && S.halt < 0.8 && S.t - (S.dashAt ?? -9) < 0.3 ? 1 : Math.max(0, Math.min(1, (sp - CFG.WALK) / (CFG.RUN - CFG.WALK))), v = w ? 84 : 94 + run * 21 * (1 - 0.6 * (S.me?.slow || 0)); /* чем быстрее бежит, тем шире видит вокруг */ post.u.uBar.value = 0.5; S.fov += (v - S.fov) * (1 - Math.exp(-dt * (v > S.fov ? 4.5 : 3))); const side = w && innerWidth > 900 ? -0.17 : 0; cam.fov = S.fov + S.punch * 9; if (side) cam.setViewOffset(innerWidth, innerHeight, innerWidth * side, 0, innerWidth, innerHeight); else if (cam.view?.enabled) cam.clearViewOffset(); cam.updateProjectionMatrix();
    shk.t += sdt; tmp.copy(shk.p).project(cam); post.u.uShock.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, shk.t * 1.5, tmp.z < 1 ? shk.k * Math.max(0, 1 - shk.t / 0.55) : 0); S.pain = (S.pain || 0) * Math.exp(-dt * 1.8); const live = S.phase === 'play' && S.me && !S.dead; post.u.uHit.value += (Math.max(live && S.me.fuse > 0 ? 0.35 + 0.25 * Math.sin(S.t * 14) : 0, live && S.me.hp < 35 ? 0.22 + 0.06 * Math.sin(S.t * 5) : 0, S.pain * 0.8) - post.u.uHit.value) * (1 - Math.exp(-dt * 10));
  }
  let mt = 0, mn = 0; function meter(raw) { mt += raw; mn++; if (mt < 0.5) return; S.fps = mn / mt; mt = mn = 0; if (!$('fps').hidden) $('fps').textContent = `${S.fps.toFixed(0)} fps, ${post.w}×${post.h}, ${r.info.render.calls} draw calls, ${(r.info.render.triangles / 1e6).toFixed(2)} M triangles`; }
  function tags() {
    const box = $('tags'), l = S.who && (S.spect || S.phase === 'final') && S.phase !== 'lobby' && $('final').hidden ? S.who.filter(([i]) => S.ents[i] && !S.ents[i].gone) : []; while (box.children.length < l.length) box.append(el('span')); while (box.children.length > l.length) box.lastChild.remove();
    l.forEach(([i, n], k) => { const e = S.ents[i], s = box.children[k]; if (!s) return; post.bend(tmp.set(e.x, e.y + 3.8 * K, e.z).project(cam)); s.textContent = n; s.style.opacity = tmp.z < 1 ? 1 : 0; s.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * innerWidth}px,${(0.5 - tmp.y * 0.5) * innerHeight}px) translate(-50%,-50%)`; });
  }
  // --- свет: мигает, гаснет, вспыхивает лампа, потом снова день
  const D = { sun: 1, env: 1, r: 1, g: 1, b: 1 };
  function day(dt) {
    S.lightT = (S.lightT || 0) + dt; const L = S.phase === 'play' ? S.light : 0, t = S.lightT, fl = L === 1 ? 0.55 + 0.45 * Math.sign(Math.sin(t * 9) + Math.sin(t * 23) * 0.8) : 1;
    const to = L === 2 ? [0, 0.17, 0.62, 0.8, 1.3] : L === 3 ? [0.02, 1.9, 1.0, 0.97, 0.9] : L === 1 ? [fl * (1 - t / 3.4), 0.3 + 0.7 * fl * (1 - t / 4), 1, 1, 1] : [1, 1, 1, 1, 1], k = 1 - Math.exp(-dt * (L === 3 ? 40 : L === 1 ? 24 : L === 2 ? 9 : 2.2)); ['sun', 'env', 'r', 'g', 'b'].forEach((q, i) => { D[q] += (to[i] - D[q]) * k; });
    world.light(D.sun, D.env + (L === 3 ? Math.exp(-t * 7) * 3 : 0)); post.u.uDay.value = fx.u.uDay.value = D.sun; post.u.uEnv.value = Math.min(1, D.env); post.u.uTint.value.set(D.r, D.g, D.b);
  }
  let last = performance.now(), slow = 0; const order = [], sph = new THREE.Sphere(new THREE.Vector3(), 2.4);
  function frame() {
    requestAnimationFrame(frame); if (S.freeze) { last = performance.now(); return; } const n = performance.now(), raw = (n - last) / 1000, dt = Math.min(0.1, raw), draw = !globalThis.__FIXED || S.draw > 0; last = n; S.t = n / 1000; S.slo = S.phase === 'lobby' ? Math.max(0, (S.slo || 0) - dt) : 0; const sdt = dt * (S.slo ? 0.16 + 0.84 * Math.max(0, 1 - S.slo / 0.5) : 1); S.vt = (S.vt || 0) + sdt;
    // слабая видеокарта: сначала меньше подробных тараканов, потом ниже чёткость
    if (!document.hidden && !globalThis.__FIXED) { slow = Math.max(-12, slow + (raw > 1 / 50 ? Math.min(raw, 0.5) : raw < 1 / 57 ? -raw : 0)); if (slow > 1.2) { slow = 0; if (pr > 0.55) { pr = Math.max(0.5, pr * 0.86); size(); } else full = 1; } else if (slow <= -12 && pr < cap && !S.up) { S.up = 1; slow = 0; pr = Math.min(cap, pr * 1.12); size(); } }
    if (S.phase === 'play' && S.snaps.length) { remote(S.t); own(dt); } else if (S.phase === 'final' && S.snaps.length) remote(S.t); else if (S.phase === 'lobby') { live(sdt); remote(S.vt); }
    day(dt); for (const e of S.ents) e.g = e.y > 0.02 ? ground(e.x, e.z, e.y + 0.1, S.solids) : 0;
    if (S.cat && S.phase !== 'lobby') cat.update(dt, S.cat); else cat.hide();
    camera(dt); if (S.phase === 'lobby') hover(); else pick(); hint(); pad(); show('resume', S.phase === 'play' && !locked && !nolock && !!S.had);
    const men = S.phase === 'final' && S.who ? new Set(S.who.map((q) => q[0])) : null;
    crowd.begin(); fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); order.length = 0; let nb = 0; for (const b of fx.bombs) b.visible = false; S.tk -= dt; let tv = 0, hot = false;
    S.ents.forEach((e, i) => { if (e.gone || (S.phase === 'lobby' && Math.hypot(e.x - eye.x, e.z - eye.z) < 2.2)) return; const name = e.demo || (men ? (e.act === ACT.hit ? 'hit' : men.has(i) ? 'dance' : 'idle') : ACT_NAME[e.act]); setAct(e, name, S.held && e.act === ACT.idle && S.phase === 'play' ? 0 : sdt); if (name === 'eat' && Math.hypot(e.x - eye.x, e.z - eye.z) < 22 && Math.random() < dt * 9) { const f = S.foods.findIndex((q) => near(q, e.x, e.z)); if (f >= 0) fx.crumb(e.x + Math.sin(e.yaw) * 0.45, e.y + 1.75 * K, e.z + Math.cos(e.yaw) * 0.45, e.yaw, CRUMB[FOODS[f].id]); } tumble(e, sdt); sph.center.set(e.x, 1.5 * K, e.z); order.push([Math.hypot(e.x - eye.x, e.z - eye.z), e, fr.intersectsSphere(sph)]);
      const mine = !e.bomb && S.phase === 'play' && !S.spect && S.me?.mine.some((q) => q[0] === i); if (mine && nb < fx.bombs.length) { const b = fx.bombs[nb++]; b.visible = true; crowd.back(e, b.position); b.s.material.emissiveIntensity = 0; b.k.scale.setScalar(0.01); b.rotation.y = e.yaw + 1.2; } // чужие её ещё не видят
      if (e.bomb && S.phase !== 'final' && nb < fx.bombs.length) { const b = fx.bombs[nb++]; b.visible = true; crowd.back(e, b.position); const p = 0.5 + 0.5 * Math.sin(S.t * 18); b.s.material.emissiveIntensity = p ** 4 * 0.07; b.k.scale.setScalar(0.8 + Math.random() * 0.8); b.k.rotation.y = S.t * 9; b.rotation.y = e.yaw + 1.2; if (Math.random() < dt * 40) { b.k.getWorldPosition(tmp); fx.spark(tmp.x, tmp.y, tmp.z, 2.2, 3, 0.018, 0.4, 0.7); }; tv = Math.max(tv, i === S.i ? 1 : vol(e.x, e.z)); hot ||= i === S.i && S.me?.fuse < 1.6; } });
    if (tv && S.tk <= 0) { S.tk = hot ? 0.13 : 0.3; sfx.tick(tv, hot); }
    order.sort((a, b) => a[0] - b[0]); let k = 0; for (const [d, e, vis] of order) { const l = !vis ? -1 : k < full && d < 14 ? 0 : d < 26 ? 1 : 2; if (vis) k++; crowd.add(e, l, d < 44); }
    crowd.end(cam, dir, sun); cam.getWorldDirection(fwd); sun.target.position.set(Math.round(focus.x + fwd.x * 9), 0, Math.round(focus.z + fwd.z * 9)); sun.position.copy(sun.target.position).addScaledVector(dir, 60);
    fx.blobs(S.ents); world.loose.update(sdt); fx.update(sdt, eye, S.t, post.h); ghost(dt); tags(); signs(); lens(dt, sdt); if (draw) { r.info.reset(); const t0 = performance.now(); post.render(scene, cam, S.t % 1000, S.lens); meter(raw); if (S.draw && !--S.draw) { r.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4)); S.ms = performance.now() - t0; S.freeze = true; } } window.ready = true;
  }
  globalThis.__app = { S, cat, world, fx, post, arm, keys, act, T, crowd, r, get net() { return net; }, cam };
  if (low) touch(true); T.food = -1;
  toLobby(); show('room', false); if (solo) $('join').querySelector('.go').textContent = 'Play'; modes(); 
  // прогрев: один кадр со всем, что бывает на экране, чтобы первый взрыв не дёргал картинку
  const hid = [...fx.bombs, ...fx.marks.slice(0, 1), fx.rings[0]]; for (const q of hid) q.visible = true; crowd.begin(); for (const l of [0, 1, 2]) crowd.add(S.ents[l], l); crowd.end(cam, dir, sun); r.compile(scene, cam); for (const q of hid) q.visible = false; last = performance.now();
  frame();
}
