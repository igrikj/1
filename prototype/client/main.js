import { Clock } from './clock.js';
import { World } from './world.js';
import { Hud, $, lobbyHtml, finalHtml } from './hud.js';
import { Mic } from './mic.js';
import { initSound, audio, play, setMusic, listener, toggleMute } from './sound.js';
import { moveStep } from '../shared/map.js';
import { CFG } from '../shared/config.js';
import { CREW } from '../shared/body.js';

const CODES = { KeyE: 'E', KeyR: 'R', KeyF: 'F', KeyQ: 'Q', KeyX: 'X', KeyV: 'V', KeyZ: 'Z', Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4' };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } } };

export async function startApp({ connect, solo = false }) {
  await Promise.race([Promise.all(['20px Lobster', '700 16px Rubik', '900 16px Rubik'].map((f) => document.fonts.load(f, 'Саша'))), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
  const world = new World($('#c')), mic = new Mic();
  const A = window.app = { world, last: null, id: null, lobby: null, play: false, solo };
  const hud = A.hud = new Hud(A);
  const touch = matchMedia('(pointer: coarse)').matches; document.body.classList.toggle('touch', touch);
  const q = new URLSearchParams(location.search); if (q.get('q')) { world.auto = false; world.quality({ high: 0, mid: 1, low: 3 }[q.get('q')] ?? 1); }
  let net = null, seq = 0, pend = [], final = null, stage = 0, gHold = 0, micSent = false;
  const pos = { x: 14.5, z: -2.6 }, prev = { x: 14.5, z: -2.6 }, err = { x: 0, z: 0 };
  const look = { yaw: 0.6, pitch: 0 }, keys = new Set(), stick = { x: 0, y: 0 };
  let speed = 0, third = false, swingT = 0, menuYaw = 0;

  // ---------- вход ----------
  $('#name').value = store.get('name') || ''; if (solo) { $('#roomL').hidden = true; $('#join .big').textContent = 'Начать'; }
  $('#room').value = decodeURIComponent(location.hash.slice(1)).slice(0, 8);
  const say = (t) => { $('#err').textContent = t; };
  $('#join form').onsubmit = async (e) => {
    e.preventDefault(); initSound(); say(''); const name = $('#name').value.trim(); store.set('name', name);
    const btn = $('#join .big'); btn.disabled = true;
    try { net ??= await connect(onMsg, onClose); net.send({ t: 'join', name, room: $('#room').value.trim(), noMic: true }); } catch (x) { say(x.message); net = null; }
    btn.disabled = false;
  };
  function onClose() { net = null; A.play = false; document.exitPointerLock?.(); show('join'); say('Связь с сервером прервалась. Войдите ещё раз, комната ещё жива.'); }
  function show(id) { for (const s of ['join', 'lobby', 'final']) $('#' + s).hidden = s !== id; $('#menu').classList.toggle('off', !id); $('#hud').hidden = !!id; $('#touch').hidden = !!id || !touch; $('#menu').scrollTop = 0; }
  const drawLobby = () => { if (A.lobby?.phase === 'lobby') { $('#lobby').innerHTML = lobbyHtml(A.lobby, A.id, mic, !solo, A.lan, faces); show('lobby'); snapFaces(); } };
  // портреты лепим по одному, чтобы лобби открывалось сразу
  const faces = {}; let snapping = false;
  function snapFaces() {
    if (snapping || !world) return; snapping = true;
    const next = () => { const c = CREW.find((q) => !faces[q.key]); if (!c || A.play) { snapping = false; return; } faces[c.key] = world.portrait(c.key); const b = document.querySelector(`[data-look="${CREW.indexOf(c)}"]`), s = b?.querySelector('span'); if (s) { const i = new Image(); i.src = faces[c.key]; i.alt = ''; s.replaceWith(i); } setTimeout(next, 30); };
    setTimeout(next, 60);
  }

  $('#menu').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sab) net.send({ t: 'sab', v: b.dataset.sab });
    if (b.dataset.look) net.send({ t: 'look', k: Number(b.dataset.look) });
    const d = b.dataset.do;
    if (d === 'start') { net.send({ t: 'start' }); lock(); }
    if (d === 'lobby') net.send({ t: 'lobby' });
    if (d === 'copy') { const u = `${A.lan || location.origin}${location.pathname}#${encodeURIComponent(A.lobby.room)}`; try { await navigator.clipboard.writeText(u); b.textContent = 'Ссылка скопирована'; } catch { prompt('Скопируйте ссылку:', u); } }
    if (d === 'mic') { if (mic.on) mic.stop(); else await mic.start(audio()); if (mic.on !== micSent) { micSent = mic.on; net.send({ t: 'mic', on: mic.on }); } drawLobby(); }
  });

  // ---------- сообщения ----------
  function onMsg(m) {
    if (m.t === 'lan') { A.lan = m.url; return; }
    if (m.t === 'full') say('В комнате уже 8 человек.');
    else if (m.t === 'welcome') { A.id = m.id; if (!solo) history.replaceState(null, '', '#' + encodeURIComponent(m.room)); $('#room').value = m.room; }
    else if (m.t === 'lobby') { A.lobby = m; drawLobby(); if (m.phase === 'final' && final) drawFinal(); }
    else if (m.t === 'begin') {
      world.begin(m); hud.begin(m); A.play = true; final = null; pend = []; A.last = null; look.yaw = 0.72; look.pitch = -0.04; err.x = err.z = 0; keys.clear(); show(null); setMusic('lounge'); A.fresh = true;
    } else if (m.t === 'roster') world.roster(m.p);
    else if (m.t === 's') snap(m);
    else if (m.t === 'final') {
      final = m; stage = 0; A.play = false; document.exitPointerLock?.(); setMusic('off'); play('drum'); hud.toggleNote(false);
      setTimeout(() => { if (final !== m) return; stage = 1; play(m.right ? 'tada' : 'fail'); drawFinal(); }, 3300);
      setTimeout(() => { if (final !== m) return; stage = 2; drawFinal(); setMusic('lounge'); }, 5600);
      setTimeout(() => { if (final === m) drawFinal(); }, 250);
    }
  }
  const drawFinal = () => { $('#final').innerHTML = finalHtml(final, stage, world.photos, A.lobby?.host === A.id); show('final'); };

  function snap(m) {
    A.last = m; world.snap(m); const me = m.me;
    // сверяемся с сервером: он прав, а неподтверждённые шаги повторяем поверх
    const ox = pos.x + err.x, oz = pos.z + err.z; pend = pend.filter((p) => p[0] > me.ack);
    pos.x = me.x; pos.z = me.z; if (!me.sleep) for (const p of pend) moveStep(pos, p[1], p[2], p[4] ? me.sr : me.sw, CFG.TICK);
    prev.x = pos.x; prev.z = pos.z; const ex = ox - pos.x, ez = oz - pos.z;
    if (A.fresh || Math.hypot(ex, ez) > 2.5 || me.sleep) { err.x = err.z = 0; A.fresh = false; } else { err.x = ex; err.z = ez; }
    hud.update(m); for (const e of m.ev || []) event(e);
    setMusic(m.mu ? 'disco' : m.goal?.s.startsWith('ТАНЕЦ') ? 'waltz' : 'lounge');
  }
  function event(e) {
    switch (e.e) {
      case 'say': hud.say(e.i, e.s, e.d); world.say(e.i, e.d); break;
      case 'feed': hud.feed(e.s, e.c); if (e.c === 'big') play('ding'); break;
      case 'snd': { play(e.n, e.x, e.z); const d = Math.hypot(e.x - pos.x, e.z - pos.z); if ((e.n === 'clang' || e.n === 'bonk' || e.n === 'fall') && d < 3) world.shake = Math.max(world.shake || 0, 1 - d / 3); break; }
      case 'count': hud.count(e.s); break;
      case 'photo': world.photo(e); play('shutter', e.x, e.z); if (Math.hypot(e.x - pos.x, e.z - pos.z) < 7 || e.g) A.flash = e.g ? 0.9 : 0.45; break;
      case 'splat': world.splat(e); break;
      case 'tip': hud.float(e.v, e.why); play(e.v > 0 ? 'coin' : 'bad'); break;
      case 'order': hud.feed(`Тайный заказ выполнен: ${e.s}`, 'good'); play('tada'); break;
      default:
    }
  }

  // ---------- управление ----------
  const cv = $('#c'), locked = () => document.pointerLockElement === cv;
  let drag = null, noLock = false;
  function lock() { if (touch || noLock) return; try { const p = cv.requestPointerLock?.(); p?.catch?.(() => { noLock = true; }); if (!cv.requestPointerLock) noLock = true; } catch { noLock = true; } }
  document.addEventListener('pointerlockerror', () => { noLock = true; });
  document.addEventListener('pointerlockchange', () => { if (!locked()) releaseAll(); });
  $('#pause').onclick = () => { initSound(); lock(); if (noLock) A.go = true; };
  const turn = (dx, dy, k) => { look.yaw -= dx * k; look.pitch = Math.max(-1.35, Math.min(1.35, look.pitch - dy * k)); };
  document.addEventListener('mousemove', (e) => { if (locked()) turn(e.movementX, e.movementY, 0.0022); });
  const key = (k, d) => { if (!A.play || !net) return; net.send({ t: 'k', k, d: d ? 1 : 0 }); if (d && k === 'M' && A.last?.me.item === 'tray') swingT = 0.35; };
  const active = () => A.play && !hud.note;
  cv.addEventListener('pointerdown', (e) => {
    if (!A.play) return; initSound();
    if (e.pointerType === 'mouse' && locked()) { if (e.button === 0) key('M', true); if (e.button === 2) key('P', true); return; }
    if (e.pointerType === 'mouse' && !noLock) { lock(); return; }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch { /* окно без захвата */ }
    if (e.pointerType === 'mouse') { A.go = true; if (e.button === 0) key('M', true); if (e.button === 2) key('P', true); }
  });
  cv.addEventListener('pointermove', (e) => { if (drag?.id === e.pointerId) { turn(e.clientX - drag.x, e.clientY - drag.y, touch ? 0.0062 : 0.0042); drag.x = e.clientX; drag.y = e.clientY; } });
  addEventListener('pointerup', (e) => { if (drag?.id === e.pointerId) drag = null; if (e.pointerType === 'mouse' && A.play) { if (e.button === 0) key('M', false); if (e.button === 2) key('P', false); } });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || !A.play) return;
    if (e.code === 'Tab' || e.code === 'Space' || CODES[e.code]) e.preventDefault(); if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Tab') { const on = !hud.note; hud.toggleNote(on); if (on) document.exitPointerLock?.(); else lock(); return; }
    if (hud.note && /^Digit[123]$/.test(e.code)) { net.send({ t: 'bet', n: +e.code[5] - 1 }); return; }
    if (e.code === 'KeyC') { third = !third; return; }
    if (e.code === 'KeyM') { hud.feed(toggleMute() ? 'Звук выключен' : 'Звук включён'); return; }
    if (e.code === 'KeyG') { if (!mic.on) net.send({ t: 'gorko' }); else gHold = 0.001; return; }
    if (CODES[e.code]) key(CODES[e.code], true);
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyG') gHold = 0; if (CODES[e.code]) key(CODES[e.code], false); });
  function releaseAll() { for (const c of keys) if (CODES[c]) key(CODES[c], false); keys.clear(); key('M', false); gHold = 0; }
  addEventListener('blur', releaseAll);
  $('#acts').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); const k = b.dataset.k; key(k, true); const up = () => { key(k, false); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); });
  $('#gorko').onclick = () => net?.send({ t: 'gorko' });
  $('#note').addEventListener('click', (e) => { const b = e.target.closest('[data-bet]'); if (b) net.send({ t: 'bet', n: +b.dataset.bet }); else if (touch) hud.toggleNote(false); });
  // сенсорный экран
  const st = $('#stick'), knob = $('#stick i'); let sid = null;
  const mv = (e) => { const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * 0.8), y = (e.clientY - r.top - R) / (R * 0.8); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`; };
  st.addEventListener('pointerdown', (e) => { sid = e.pointerId; st.setPointerCapture(sid); mv(e); }); st.addEventListener('pointermove', (e) => { if (e.pointerId === sid) mv(e); });
  for (const n of ['pointerup', 'pointercancel']) st.addEventListener(n, () => { sid = null; stick.x = stick.y = 0; knob.style.transform = ''; });
  document.querySelectorAll('#touch button').forEach((b) => { b.onpointerdown = (e) => { e.preventDefault(); if (b.dataset.t === 'Tab') hud.toggleNote(); else key('Q', true); }; b.onpointerup = () => { if (b.dataset.t === 'Q') key('Q', false); }; });

  // ---------- шаг ввода: 30 раз в секунду, как на сервере ----------
  function tick() {
    const me = A.last?.me; if (!me) return;
    let f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - stick.y, r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + stick.x;
    if (!active()) f = r = 0;
    const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; }
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.95 ? 1 : 0;
    const y = look.yaw + (me.drunk ? Math.sin(performance.now() / 900) * 0.5 * Math.min(1, me.drunk / 15) : 0);
    const mx = Math.round((-Math.sin(y) * f + Math.cos(y) * r) * 1000) / 1000, mz = Math.round((-Math.cos(y) * f - Math.sin(y) * r) * 1000) / 1000;
    const s = [++seq, mx, mz, Math.round(look.yaw * 1000) / 1000, run, Math.round(look.pitch * 1000) / 1000];
    prev.x = pos.x; prev.z = pos.z; if (!me.sleep) moveStep(pos, mx, mz, run ? me.sr : me.sw, CFG.TICK);
    speed = Math.hypot(pos.x - prev.x, pos.z - prev.z) / CFG.TICK;
    pend.push(s); if (pend.length > 60) pend.shift();
    net?.send({ t: 'in', s: [s], v: mic.talking ? 1 : 0 });
  }

  const clock = new Clock(performance.now(), CFG.TICK);
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = clock.frame(now);
    mic.update(dt); if (mic.on) { const i = $('.meter i'); if (i) i.style.width = `${mic.level * 100}%`; }
    const v = $('#voice'); if (A.play) { v.className = mic.talking || keys.has('KeyQ') ? 'on' : ''; v.lastElementChild.textContent = mic.on ? 'Микрофон слышит вас' : 'Без микрофона: Q – болтать'; }
    if (gHold > 0) { gHold += dt; if (mic.loud && gHold > 0.25) { net.send({ t: 'gorko' }); gHold = 0; } else if (gHold > 1.2) { hud.feed('Громче! Кричите «Горько!», пока держите G', 'big'); gHold = 0.3; } }
    if (A.play) for (let n = clock.steps(dt); n > 0; n--) tick();
    const e = Math.exp(-dt * 12); err.x *= e; err.z *= e; swingT = Math.max(0, swingT - dt); A.flash = Math.max(0, (A.flash || 0) - dt * 2.2); $('#flash').style.opacity = A.flash;
    $('#pause').hidden = !A.play || touch || locked() || hud.note || (noLock && A.go) || !!q.get('bot');
    const me = A.last?.me;
    if (A.play && me) {
      const k = clock.part, x = prev.x + (pos.x - prev.x) * k + err.x, z = prev.z + (pos.z - prev.z) * k + err.z;
      listener(x, z, look.yaw); world.frame(dt, { x, z, yaw: look.yaw, pitch: look.pitch, v: speed, third, sleep: me.sleep, held: me.item, charge: me.charge, swing: Math.sin((swingT / 0.35) * Math.PI), drunk: me.drunk }); hud.drawLabels(world, A.id);
    } else if (!final || stage < 2) { menuYaw += dt * 0.05; world.fp = false; world.frame(dt, { x: Math.sin(menuYaw) * 5, z: Math.cos(menuYaw) * 3.5, yaw: menuYaw + 0.4, pitch: -0.06, v: 0, third: false }); world.fp = true; hud.drawLabels(world, -1); }
  }
  requestAnimationFrame(frame);
  Object.assign(A, { look, pos, keys, key, send: (m) => net?.send(m), mic, setThird: (x) => { third = x; } });
  if (q.get('bot')) { $('#name').value = q.get('bot'); $('#join form').requestSubmit(); }
}
