// Таракан на мяче — игра.
// Геометрия: мяч радиуса R в нуле. al — угол впереди таракана (0 = верх мяча, растёт к камере),
// phi — боковой угол. psi — куда повёрнута ось вращения (меняется после удара ракеткой).
// Мяч стоит в центре сцены, а корт (court.js) летит вокруг него по траектории розыгрыша (Rally).
import * as THREE from 'three';
import roachGlb from '../assets/roach.glb';
import propsGlb from '../assets/props.glb';
import { Gfx, SUN } from './gfx.js';
import { Ball, R, PRESS } from './ball.js';
import { Streams } from './streams.js';
import { RoachView, SCALE } from './roach.js';
import { Props, makeRacket } from './props.js';
import { Fx } from './fx.js';
import { roachU } from './roach_mat.js';
import { loadGLB } from './load.js';
import { audio } from './audio.js';
import { Rally } from './court.js';

const $ = (i) => document.getElementById(i), M = THREE.MathUtils, V3 = THREE.Vector3;
const BAND = 0.60, WARN = 0.38, SPAWN = 2.3, GONE = -0.5, LANE = 0.70, ARC = 0.667;      // LANE/ARC — перевод «дорожек» узоров в углы большого мяча
const W0 = 0.92, W1 = 1.78, JT = 0.76, JH = 1.42, DUCK = 0.66;
const HW = 0.058, HD = 0.05, TALL = 2.5, LOW = 1.85;
const KIND = {                    // полуширина, полудлина (рад), низ, верх
  pebble: [0.087, 0.067, 0, 0.42], twig: [0.267, 0.03, 0, 0.3], bug: [0.087, 0.087, 0, 0.45], fly: [0.125, 0.087, 2.0, 3.0],
  gum: [0.113, 0.1, 0, 0], water: [0.113, 0.1, 0, 0], crumb: [0.087, 0.067, 0, 0],
};
const WHY = { pebble: 'Камень оказался крепче', twig: 'Споткнулся о ветку', bug: 'Божья коровка не уступила дорогу', fly: 'Муха прямо в лоб', fall: 'Не удержался на мяче' };
const qs = new URLSearchParams(location.search), TEST = window.__TEST || qs.has('test');

const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('roach.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('roach.' + k, JSON.stringify(v)); } catch {} } };

const TIERS = [
  { dpr: 2, msaa: 4, steps: 20, volDiv: 3, shells: 22 }, { dpr: 1.55, msaa: 4, steps: 14, volDiv: 3, shells: 16 },
  { dpr: 1.3, msaa: 2, steps: 11, volDiv: 4, shells: 13 }, { dpr: 1.05, msaa: 0, steps: 10, volDiv: 4, shells: 11 }, { dpr: 0.8, msaa: 0, steps: 8, volDiv: 5, shells: 8 },
];

const rally = new Rally();
let gfx, ball, streams, roach, props, fx, racket, tier = 0;
const G = window.__G = { state: 'load', auto: false };
const axis = new V3(1, 0, 0), frameQ = new THREE.Quaternion(), YA = new V3(0, 1, 0);
let obs = [], t = 0, scale = 1;

function reset() {
  for (const o of obs) if (o.m) { props.free(o.m); } obs = [];
  Object.assign(G, { phi: 0, vis: 0, h: 0, vy: 0, g: 0, air: false, om: 0, omT: W0, dist: 0, crumbs: 0, time: 0, duck: 0, gum: 0, wet: 0, steer: 0, streak: 0, streakT: 0, gap: 0.9,
    wind: 0, windT: 0, windC: 5, sw: -1, hitN: 0, sq: 1, sqV: 0, toss: false, peekT: 0, coast: 1, zoomK: 0, camLag: 0, shake: 0, landT: 0, flip: false, dieT: 0, flash: 0, tumble: 0, dead: null, buzzT: 0, wPhase: Math.random() * 9 });
}

// ---------------------------------------------------------------- размещение на мяче
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new V3(), _w = new V3(), XA = new V3(1, 0, 0), ZA = new V3(0, 0, 1);
const sqz = (p) => { const s = G.sq || 1; if (s !== 1) { p.y *= s; p.x /= Math.sqrt(s); p.z /= Math.sqrt(s); } return p; };          // мяч сплющен ударом
function place(o, al, phi, h, k = 1) {
  o.quaternion.copy(frameQ).multiply(_q.setFromAxisAngle(XA, al)).multiply(_q2.setFromAxisAngle(ZA, -phi));
  o.position.set(0, 1, 0).applyQuaternion(o.quaternion).multiplyScalar(R + h); sqz(o.position);
  o.scale.setScalar(k);
}

// ---------------------------------------------------------------- появление препятствий
function spawn(kind, phi, da = 0, h = 0, extra = {}) {
  const k = KIND[kind], o = { kind, al: SPAWN + da * ARC, phi: M.clamp(phi, -0.72, 0.72) * LANE, h, hw: k[0], hd: k[1], lo: k[2], hi: k[3], own: 0, used: false, seed: Math.random() * 9, s: 1, ...extra };
  if (kind === 'fly') o.h = 2.42;
  if (kind === 'bug') o.own = 0.24;
  if (kind === 'twig') { o.s = extra.s || M.randFloat(0.72, 1.05); o.hw *= o.s; }
  if (kind !== 'crumb') { o.m = props.make(kind); gfx.scene.add(o.m); if (kind === 'pebble') { o.s = M.randFloat(0.9, 1.15); o.m.children[0].rotation.y = Math.random() * 6.28; } }
  obs.push(o); return o;
}
const rp = (k = 0.62) => M.randFloat(-k, k);
function crumbLine(phi, n = 5, da = 0, arc = false, dphi = 0) { for (let i = 0; i < n; i++) spawn('crumb', phi + dphi * i, da + i * 0.19, arc ? 0.4 + Math.sin((i + 0.5) / n * Math.PI) * 1.15 : 0.32); }
function pattern(d) {
  const T = G.time, r = Math.random(), a = rp();
  if (T < 5) { spawn('pebble', a); crumbLine(-Math.sign(a || 1) * 0.35, 5); return 1.15; }
  if (r < 0.16) { spawn('pebble', a); if (d > 0.25) spawn('pebble', a > 0 ? a - 0.55 : a + 0.55, 0.12); else crumbLine(-a, 4); return 0.95; }
  if (r < 0.34) { const p = rp(0.3); spawn('twig', p, 0, 0, { s: 1.05 }); crumbLine(p, 5, -0.27, true); return 1.05; }
  if (r < 0.42 && d > 0.2) { spawn('twig', -0.4, 0, 0, { s: 1 }); spawn('twig', 0.4, 0.03, 0, { s: 1 }); crumbLine(rp(0.4), 5, -0.27, true); return 1.2; }
  if (r < 0.56 && T > 8) { spawn('bug', a); if (d > 0.45) spawn('bug', a > 0 ? a - 0.5 : a + 0.5, 0.3); return 1.0; }
  if (r < 0.70 && T > 10) { const p = rp(0.45); spawn('fly', p); if (d > 0.3) spawn('fly', p > 0 ? p - 0.42 : p + 0.42, 0.05); crumbLine(p, 5, -0.2); hint('fly', 'Муха! Свайп вниз справа'); return 1.1; }
  if (r < 0.79) { spawn('gum', a); if (d > 0.3) spawn('pebble', -a, 0.1); return 0.85; }
  if (r < 0.88) { spawn('water', a); crumbLine(a, 4, 0.35); return 0.85; }
  crumbLine(rp(0.5), 9, 0, false, (Math.random() < 0.5 ? 1 : -1) * 0.055); return 1.15;
}

// ---------------------------------------------------------------- интерфейс
let sayTo; const seen = store.get('seen', {});
function say(s) { const e = $('say'); e.textContent = s; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function hint(k, s) { if (seen[k] > 1) return; seen[k] = (seen[k] || 0) + 1; store.set('seen', seen); say(s); }
function bam(s) { $('bamt').textContent = s; const e = $('bam'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
const show = (id, v) => { $(id).hidden = !v; };

function toMenu() { reset(); rally.reset(); G.state = 'menu'; roach.play('idle', 0); roach.face = 'scared'; show('menu', true); show('hud', false); show('over', false); const b = store.get('best', 0); $('mb').textContent = b ? `Рекорд ${b} м · крошек ${store.get('crumbs', 0)}` : 'Держись на мяче, пока идёт розыгрыш'; G.waveT = 2.2; }
/** Забег начинается с подачи: таракан оборачивается, ракетка бьёт — и полетели. */
function start() {
  if (G.state === 'serve' || G.state === 'play') return;
  audio.init(); const again = G.state === 'over'; reset(); rally.reset(); if (again) { gfx.court.first = true; G.flash = 0.8; }
  G.state = 'serve'; G.serveT = 0; rally.turnT = 0; show('menu', false); show('over', false); $('best').textContent = store.get('best', 0) ? `рекорд ${store.get('best', 0)}` : ''; $('dn').textContent = $('cn').textContent = 0;
  roach.obj.visible = true; roach.pivot.rotation.set(0, 0, 0); roach.pivot.scale.setScalar(1); roach.play('peek', 0.12, { once: true, speed: 1.0 }); roach.face = 'scream'; roach.bump(3); audio.warn();
}
const SERVE = 1.18;
function serve(dt) {
  G.serveT += dt; if (G.sw < 0 && G.serveT > SERVE - SWING) swingStart();
  if (G.serveT >= SERVE) {
    G.state = 'play'; rally.live = true; show('hud', true); strike(true);
    if ((seen.how || 0) < 2) { seen.how = (seen.how || 0) + 1; store.set('seen', seen); $('how').classList.add('on'); clearTimeout(sayTo); sayTo = setTimeout(() => $('how').classList.remove('on'), 5600); }
  }
}
function setPause(p) { if (G.state !== 'play' && G.state !== 'serve' && p) return; G.paused = p; show('pause', p); if (p) audio.wind(0, 0); }

// ---------------------------------------------------------------- действия
function jump() { if (G.state !== 'play' || G.air) return; const k = G.gum > 0 ? 0.62 : 1; G.g = 8 * JH / (JT * JT); G.vy = 4 * JH / JT * Math.sqrt(k); G.air = true; G.h = 0.001; G.duck = 0; roach.play('jump', 0.05, { once: true, speed: 0.75 / (JT * Math.sqrt(k)) }); roach.bump(4); roach.face = 'focus'; roach.blinkT = 1.2; audio.jump(); puff(5); }
function duck() { if (G.state !== 'play') return; if (G.air) { if (!G.flip) G.vy = Math.min(G.vy, -9); G.duckBuf = true; return; } G.duck = DUCK; roach.play('duck', 0.07, { speed: 1 + G.om * 0.2 }); roach.face = 'strain'; roach.bump(-2.5); audio.duck(); }
function steer(d) { if (G.state === 'play') G.steer += d * (G.gum > 0 ? 0.42 : 1); }

const FUZZ = [[0.35, 0.72, 0.02], [0.55, 0.9, 0.06], [0.75, 1, 0.25]];
const footP = [new V3(), new V3()];
function puff(n, big = 1) { for (const p of footP) fx.burst(n, 0, p, 1.6 * big, { size: 0.16, color: FUZZ, up: 1.2, life: 0.7 }); }

function die(kind) {
  G.state = 'die'; G.dieT = 0; rally.live = false; G.coast = 0.8; G.dead = kind; G.duck = 0; $('how').classList.remove('on');
  G.from = roach.obj.position.clone(); G.fromQ = roach.obj.quaternion.clone();
  if (kind === 'fall') {
    roach.play('fall', 0.1); roach.face = 'scream'; audio.fall();
    const s = Math.sign(G.phi); _v.set(s * 0.44, 0.60, 0.42).applyQuaternion(frameQ); G.fv = _v.clone().multiplyScalar(5.2); G.fs = s;
  } else { roach.play('hit', 0.03, { once: true }); roach.face = 'scream'; G.shake = 0.55; G.stop = 0.09; bam(kind === 'fly' ? 'БЗЗ!' : 'БУМ!'); audio.bonk(); G.flash = 0.35; fx.burst(12, 1, roach.obj.position.clone().addScaledVector(YA, 1), 4, { size: 0.55, color: [1.6, 1.2, 0.4], g: 2 }); }
}
function gameOver() {
  G.state = 'over'; const d = Math.floor(G.dist), b = store.get('best', 0), rec = d > b; if (rec) store.set('best', d); store.set('crumbs', store.get('crumbs', 0) + G.crumbs);
  $('oh').textContent = rec && b ? 'Новый рекорд!' : WHY[G.dead]; $('od').textContent = d; $('ob').textContent = `${!b ? 'Первый результат записан' : rec ? `Было ${b} м` : `Рекорд ${b} м`} · крошек +${G.crumbs}`;
  show('hud', false); show('over', true); $('wind').style.opacity = 0;
  for (const o of obs) if (o.m) props.free(o.m); obs = [];
  G.rec = rec; G.phi = 0; G.h = 7; G.vy = 0; G.g = 16; G.air = true; G.om = Math.min(G.om, 0.5); G.omT = 0; G.back = 0; roach.obj.visible = true; roach.pivot.rotation.set(0, 0, 0); roach.play('fall', 0); roach.face = rec ? 'happy' : 'dizzy'; racket.visible = false; if (rec) audio.record();
}

// ---------------------------------------------------------------- розыгрыш: удары ракеткой и отскок
const SWING = 0.62;
function swingStart() { G.sw = 0; racket.visible = true; G.swS = -1; gfx.court.swing(-Math.cos(rally.yaw)); }
function racketAnim(dt) {
  if (G.sw < 0) return; G.sw += dt; const s = G.sw / SWING, c = -34, e = Math.min(1, s) ** 1.7;
  const a = s < 1 ? M.lerp(34, c, e) : c - (G.sw - SWING) * 400 * Math.min(1, 0.4 + (G.sw - SWING) * 3);
  racket.position.set(20 * Math.sin(c * M.DEG2RAD) * G.swS, -20 * Math.cos(c * M.DEG2RAD) + 0.6, M.lerp(-95, -R - 1.3, e)); racket.rotation.set(-0.12, 0.05, a * M.DEG2RAD * G.swS);
  if (G.sw > SWING + 0.42) { racket.visible = false; G.sw = -1; }
}
/** Момент удара: вспышка, сплющивание, сальто, новое направление вращения. */
function strike(first) {
  G.hitN++; G.flash = first ? 0.8 : 0.7; G.shake = 1.05; G.stop = 0.1; G.sqV = -7; G.duck = 0; G.zoomK = 0.28;
  G.flip = true; G.air = true; G.h = 0.01; const FT = 0.98, FH = 2.5; G.g = 8 * FH / (FT * FT); G.vy = 4 * FH / FT; roach.play('flip', 0.04, { once: true, speed: 0.95 / FT }); roach.face = 'scream'; roach.bump(7);
  G.tumbleAx = new V3(M.randFloatSpread(1), M.randFloatSpread(1.4), M.randFloatSpread(2)).normalize(); G.tumble = 13; let n; do n = M.randFloat(-0.34, 0.34); while (Math.abs(n - G.psiT) < 0.2); G.psiT = n;
  G.omT = first ? W0 : Math.min(W1, G.omT + 0.05); if (first) G.om = 2.2; bam('БАМ!'); audio.racket(); $('say').classList.remove('on');
  for (let i = 0; i < 44; i++) { const a = Math.random() * 6.28, r = R * (0.92 + Math.random() * 0.15); fx.emit(0, { x: Math.cos(a) * r, y: Math.sin(a) * r, z: -0.5 }, { x: Math.cos(a) * 7 * Math.random(), y: Math.sin(a) * 7 * Math.random(), z: 3 }, { size: 0.24, life: 1.1, color: FUZZ[i % 3], g: 3 }); }
}
const onRally = {
  net() { audio.whoosh(); },
  turn() { audio.warn(); G.peekT = 1.6; hint('racket', 'Вторая ракетка!'); },
  bounce() {                                  // удар о корт: всех подбрасывает
    G.shake = Math.max(G.shake, 0.72); G.sqV = -6.2; G.stop = 0.045; G.zoomK = 0.16; audio.court(); G.toss = true; G.duck = 0;
    const FT = 0.84, FH = 1.75; G.g = 8 * FH / (FT * FT); G.vy = 4 * FH / FT; G.air = true; G.h = Math.max(G.h, 0.01); roach.play('jump', 0.05, { once: true, speed: 0.75 / FT }); roach.face = 'scream'; roach.bump(5); hint('bounce', 'Отскок! Держись');
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.28, v = 5 + Math.random() * 5; fx.emit(2, { x: Math.cos(a) * 4.7, y: -0.8 + Math.random(), z: Math.sin(a) * 3 - 1.5 }, { x: Math.cos(a) * v * 0.7, y: 5 + Math.random() * 6, z: Math.sin(a) * v * 0.6 }, { size: 1.6 + Math.random() * 1.6, life: 0.9, color: [0.55, 0.72, 0.95], g: 4, drag: 2.5 }); }
  },
  hit() { strike(false); },
  duration: () => M.lerp(12.5, 9.2, M.clamp(G.time / 90, 0, 1)),
};
/** Можно ли, чтобы препятствие с углом al пришло к таракану: не в момент отскока и не у ракетки. */
function fair(al, own = 0) {
  const ta = al / (Math.max(G.om, G.omT) + own), tb = rally.toBounce, th = rally.toHit;
  return !(ta > tb - 0.45 && ta < tb + 1.05) && !(ta > th - 0.95 && ta < th + 1.2);
}

// ---------------------------------------------------------------- такт игры
function play(dt) {
  G.time += dt; const d = M.clamp(G.time / 100, 0, 1);
  if (G.time > 0.1) G.omT = Math.min(W1, G.omT + dt * 0.0082);
  G.om += (G.omT * (G.gum > 0 ? 0.62 : 1) - G.om) * (1 - Math.exp(-dt * (G.time < 1.2 ? 3.2 : 5)));
  G.dist += G.om * dt * 3.9;
  // баланс: склон, качка, ветер
  G.windC -= dt;
  if (G.windC < 0) { if (G.windT === 0 && G.time > 7) { G.windT = (Math.random() < 0.5 ? -1 : 1) * M.randFloat(0.13, 0.21) * (1 + d * 0.7); G.windC = M.randFloat(1.5, 2.6); } else { G.windT = 0; G.windC = M.randFloat(3.2, 6.5); } }
  G.wind += M.clamp(G.windT - G.wind, -dt * 0.42, dt * 0.42);
  const slope = (0.18 + 0.22 * d) * Math.sin(G.phi) / Math.sin(BAND), wob = (0.034 * Math.sin(G.time * 1.7 + G.wPhase) + 0.022 * Math.sin(G.time * 3.3)) * (1 + d);
  let drift = slope + wob + G.wind; if (G.wet > 0) drift = drift * 1.9 + 0.12 * Math.sin(G.time * 9); if (G.air) drift *= 0.5; if (G.flip) drift *= 0.1;
  if (G.auto) autopilot(dt);
  const mv = G.steer * (1 - Math.exp(-dt * 26)); G.steer -= mv; const p0 = G.phi; G.phi += mv + drift * dt; if (G.flip || G.toss) G.phi = M.clamp(G.phi, -0.46, 0.46);
  G.vis += ((G.phi - p0) / dt - G.vis) * (1 - Math.exp(-dt * 14));
  G.gum = Math.max(0, G.gum - dt); G.wet = Math.max(0, G.wet - dt); G.duck = Math.max(0, G.duck - dt); G.landT = Math.max(0, G.landT - dt);
  if (G.air) {
    G.vy -= G.g * dt; G.h += G.vy * dt;
    if (G.h <= 0 && G.vy < 0) { G.h = 0; G.air = false; const hard = G.flip || G.toss; G.flip = G.toss = false; roach.bump(hard ? -7 : -4.5); G.landT = 0.2; roach.play('land', 0.04, { once: true, speed: 1.3 }); audio.land(); puff(hard ? 14 : 6, hard ? 1.6 : 1); if (hard) G.shake = Math.max(G.shake, 0.25); if (G.duckBuf) { G.duckBuf = false; duck(); } }
  }
  // появление
  G.gap -= G.om * dt; G.peekT = Math.max(0, G.peekT - dt);
  if (G.gap < 0) { if (fair(SPAWN) && fair(SPAWN + 0.4) && fair(SPAWN, 0.24)) G.gap = Math.max((pattern(d) * M.lerp(1, 0.85, d)) * ARC + G.om * 0.12, G.om * M.lerp(1.12, 0.94, d)); else G.gap = 0.06; }
  // движение и столкновения
  const tall = G.duck > 0 ? LOW : TALL;
  for (const o of obs) {
    o.al -= (G.om + o.own) * dt; if (o.used) continue;
    const da = Math.abs(o.al), dp = Math.abs(o.phi - G.phi);
    if (o.kind === 'crumb') { if (da < 0.12 && dp < 0.14 && Math.abs(o.h - G.h - 0.7) < 1.25) { o.used = o.gone = true; G.crumbs++; $('cn').textContent = G.crumbs; G.streak = G.streakT > 0 ? G.streak + 1 : 0; G.streakT = 0.6; audio.crumb(G.streak); wpos(o, _w); fx.burst(5, 1, _w, 1.6, { size: 0.34, color: [1.7, 1.15, 0.35], g: 1, life: 0.45 }); if (roach.face === 'panic') { roach.face = 'happy'; G.faceT = 0.6; } } continue; }
    if (da > o.hd + HD || dp > o.hw + HW) continue;
    if (o.kind === 'gum') { if (!G.air) { o.used = true; G.gum = 1.25; audio.gum(); hint('gum', 'Жвачка — липко!'); } continue; }
    if (o.kind === 'water') { if (!G.air) { o.used = true; G.wet = 1.8; audio.water(); hint('wet', 'Скользко — держись!'); for (const p of footP) fx.burst(12, 3, p, 3, { size: 0.16, color: [0.5, 0.85, 1.1], up: 2.4, g: 11 }); } continue; }
    if (G.h + tall > o.lo + 0.05 && G.h < o.hi - 0.04) { if (G.god) { o.used = true; G.hits = (G.hits || 0) + 1; G.log?.push([+G.time.toFixed(2), o.kind, +rally.toBounce.toFixed(2), +rally.toHit.toFixed(2)]); continue; } die(o.kind); return; }
  }
  G.streakT -= dt;
  if (Math.abs(G.phi) > BAND) { if (G.god) G.phi = Math.sign(G.phi) * BAND * 0.98; else { die('fall'); return; } }
  // анимация и мимика
  const edge = M.clamp((Math.abs(G.phi) - WARN) / (BAND - WARN), 0, 1); G.edge = edge; G.faceT = (G.faceT || 0) - dt;
  if (!G.air && G.landT <= 0) {
    if (G.duck > 0) roach.play('duck', 0.07, { speed: 1 + G.om * 0.2 });
    else if (G.peekT > 0.04) { roach.play('peek', 0.14, { once: roach.cur !== 'peek', speed: 0.75 }); roach.face = 'scream'; }
    else if (G.gum > 0) { roach.play('sticky', 0.1); roach.face = 'strain'; }
    else if (G.wet > 0) { roach.play('slip', 0.1, { speed: 1.2 }); roach.face = 'scared'; }
    else if (edge > 0.25) { roach.play('teeter', 0.12, { speed: 1 + edge * 0.6 }); roach.face = edge > 0.65 ? 'scream' : 'scared'; }
    else { const fast = G.om > 1.42; roach.play(fast ? 'sprint' : 'run', 0.2, { speed: fast ? 0.60 + G.om * 0.32 : 0.52 + G.om * 0.56 }); if (G.faceT <= 0) roach.face = Math.abs(G.wind) > 0.09 ? 'strain' : 'panic'; }
  }
  if (!obs.length || G.time % 0.2 < dt) { $('dn').textContent = Math.floor(G.dist); }
  const ws = Math.abs(G.wind) / 0.19; const we = $('wind'); we.style.opacity = Math.min(1, ws * 1.2 - 0.15); if (ws > 0.1) we.classList.toggle('l', G.wind < 0);
}
function wpos(o, v) { return v.set(0, 1, 0).applyQuaternion(_q.setFromAxisAngle(ZA, -o.phi)).applyQuaternion(_q.setFromAxisAngle(XA, o.al)).applyQuaternion(frameQ).multiplyScalar(R + o.h); }

function autopilot(dt) {
  let tgt = 0, act = null;
  for (const o of obs) { if (o.used || o.al < -0.1 || o.al > 0.95 || o.kind === 'crumb') continue; const w = o.hw + HW + 0.03; if (Math.abs(o.phi - G.phi) < w) { const tt = (o.al - o.hd - HD) / (G.om + o.own); if (o.kind === 'fly') { if (tt < 0.12) act = 'duck'; } else if (o.kind === 'twig') { if (tt < 0.1) act = 'jump'; } else { tgt = o.phi + (G.phi > o.phi ? 1 : -1) * (w + 0.05); if (Math.abs(tgt) > 0.44) tgt = o.phi - (G.phi > o.phi ? 1 : -1) * (w + 0.05); if (tt < 0.1) act = 'jump'; } break; } }
  if (act === 'jump') jump(); if (act === 'duck' && G.duck < 0.15) duck();
  G.phi += M.clamp((tgt - G.phi) * 5, -1.1, 1.1) * dt;
}

function dying(dt) {
  G.dieT += dt; const T = G.dieT, o = roach.obj; G.om += (0.35 - G.om) * (1 - Math.exp(-dt * 2)); for (const x of obs) x.al -= (G.om + x.own) * dt; $('wind').style.opacity = 0;
  if (G.dead === 'fall') {
    G.fv.y -= 15 * dt; o.position.addScaledVector(G.fv, dt); _q.setFromAxisAngle(_w.set(0.3, 0.2, -G.fs).normalize(), dt * 4.2); o.quaternion.premultiply(_q);
    if (T > 1.35) gameOver(); return;
  }
  // врезался — летит прямо в «стекло» экрана, сплющивается и сползает
  const c = gfx.cam, F = 0.5; _v.set(0, 0, -1).applyQuaternion(c.quaternion); const up = _w.set(0, 1, 0).applyQuaternion(c.quaternion);
  const D = 6.4, tx = c.position.clone().addScaledVector(_v, D).addScaledVector(up, -1.45), face = c.quaternion.clone();
  if (T < F) { const s = T / F, e = s * s * (3 - 2 * s); o.position.lerpVectors(G.from, tx, e); o.position.y += Math.sin(s * Math.PI) * 1.2; o.quaternion.slerpQuaternions(G.fromQ, face, e); _q.setFromAxisAngle(_v.set(1, 0, 0), -Math.PI * 2 * e); o.quaternion.multiply(_q); }
  else {
    if (!G.splat) { G.splat = true; G.shake = 0.8; audio.splat(); roach.face = 'dizzy'; G.sqz = 0.25; setTimeout(() => audio.squeak(), 250); }
    G.sqz += (0.62 - G.sqz) * (1 - Math.exp(-dt * 7)); const s = T - F, sl = Math.max(0, s - 0.35); o.position.copy(tx).addScaledVector(up, -sl * sl * 2.6); o.quaternion.copy(face); o.scale.set(1.12, 1.05, G.sqz);
    if (s > 1.35) { G.splat = false; gameOver(); }
  }
}

function idle(dt) {                 // меню и экран проигрыша
  G.om += (G.omT * (G.state === 'over' ? 1 : 0) - G.om) * (1 - Math.exp(-dt * 3)); G.wind *= 0.95; G.vis *= 0.9; G.edge = 0;
  if (G.state === 'menu') { G.waveT -= dt; if (roach.cur === 'peek' && G.waveT < 3.6) { roach.play('idle', 0.3); roach.face = 'scared'; } if (G.waveT < 0) { G.waveT = 5; roach.play('peek', 0.2, { once: true, speed: 0.8 }); roach.face = 'scream'; } }
  if (G.state === 'over' && G.air) { G.vy -= G.g * dt; G.h += G.vy * dt; if (G.h < 0) { G.h = 0; G.air = false; roach.bump(-6); puff(12, 1.4); audio.land(); roach.play(G.rec ? 'dance' : 'tired', 0.12); roach.face = G.rec ? 'happy' : 'tired'; } }
}

// ---------------------------------------------------------------- кадр
const look = new THREE.Vector2(), dummy = new THREE.Object3D();
let camK = 1;
function step(dt) {
  if (G.stop > 0) { G.stop -= dt; dt *= 0.06; }
  t += dt;
  if (G.state === 'play') play(dt); else if (G.state === 'serve') { serve(dt); G.om += (0 - G.om) * dt * 4; } else if (G.state === 'die') dying(dt); else idle(dt);
  // розыгрыш
  if (rally.live) { if (G.state === 'play' && G.sw < 0 && rally.toHit < SWING && rally.toHit > 0) swingStart(); rally.update(dt, onRally); }
  else { if (G.state === 'die' || G.state === 'over') { G.coast *= Math.exp(-dt * 0.9); const lim = rally.t < rally.tb ? rally.tb - 0.35 : rally.T - 0.3; rally.t = Math.min(lim, rally.t + dt * G.coast); } rally.update(dt, onRally); if (G.state === 'menu' || G.state === 'serve') rally.pos.y += Math.sin(t * 1.1) * 3; }
  racketAnim(dt);
  G.sqV += ((1 - G.sq) * 520 - G.sqV * 17) * dt; G.sq = M.clamp(G.sq + G.sqV * dt, 0.74, 1.14); if (Math.abs(1 - G.sq) < 0.001 && Math.abs(G.sqV) < 0.01) G.sq = 1; ball.u.uSq.value = G.sq;
  // мяч
  G.psi += (G.psiT - G.psi) * (1 - Math.exp(-dt * 4)); frameQ.setFromAxisAngle(YA, G.psi); axis.set(1, 0, 0).applyQuaternion(frameQ);
  const rock = G.state === 'menu' ? Math.cos(t * 0.8) * 0.02 : 0; ball.rotate(axis, -G.om * dt - rock * dt);
  if (G.tumble > 0.05) { ball.rotate(G.tumbleAx, G.tumble * dt, false); G.tumble *= Math.exp(-dt * 3.4); }
  // таракан
  const o = roach.obj;
  if (G.state !== 'die') { place(o, 0, G.phi, G.h - 0.02); const y = M.clamp(G.vis * 0.5, -0.6, 0.6); roach.pivot.rotation.set(0, y, M.clamp(-G.vis * 0.24, -0.34, 0.34) - (G.wind || 0) * 0.35 * (G.air ? 0 : -1) * 0.6); }
  let near = null; for (const x of obs) if (!x.used && x.kind !== 'crumb' && x.al > 0.17 && x.al < 1.2 && (!near || x.al < near.al)) near = x;
  if (near) look.set(M.clamp((near.phi - G.phi) * 2.2, -0.9, 0.9), -0.5); else look.set(M.clamp(G.vis * 0.8, -0.8, 0.8) + Math.sin(t * 0.9) * 0.3, 0.1);
  roach.update(dt, { wind: (G.wind || 0) / 0.19, vx: G.vis * 1.5, vy: G.air ? G.vy : 0, speed: G.state === 'play' || G.state === 'die' ? 0.75 + G.om * 0.5 : 0, look });
  o.updateMatrixWorld(true);
  // следы ног
  const fu = ball.u.uFoot.value; ['footL', 'footR'].forEach((n, i) => { roach.b[n].getWorldPosition(footP[i]); const l = footP[i].length(), k = G.state === 'die' ? 0 : M.clamp(1 - (l - R - 0.13) / 0.14, 0, 1); fu[i].set(footP[i].x / l, footP[i].y / l, footP[i].z / l, k); if (k > 0.7 && !(G.fk?.[i] > 0.7) && G.state === 'play' && G.om > 0.5) { audio.step(i); fx.burst(2, 0, footP[i], 1.1, { size: 0.13, color: FUZZ, up: 0.8, life: 0.5 }); } (G.fk ||= [0, 0])[i] = k; });
  // препятствия
  const pr = ball.u.uPress.value; let pi = 0, ci = 0;
  for (const x of obs) {
    if (x.kind === 'crumb') { if (!x.gone && ci < 40) { place(dummy, x.al, x.phi, x.h + Math.sin(t * 4 + x.seed) * 0.05, M.clamp((2.25 - x.al) * 6, 0, 1) * 1.1); dummy.rotateY(t * 2.6 + x.seed); dummy.updateMatrix(); props.crumbs.setMatrixAt(ci++, dummy.matrix); } continue; }
    place(x.m, x.al, x.phi, x.kind === 'fly' ? 0 : -0.03, x.s * M.clamp((2.36 - x.al) * 8, 0.01, 1)); x.m.userData.anim?.(t, x);
    if (pi < PRESS && x.kind !== 'fly' && x.al < 2.2) { const p = x.m.position, l = p.length(); pr[pi++].set(p.x / l, p.y / l, p.z / l, x.kind === 'twig' ? 0.08 : x.hw * 1.15); }
    if (x.kind === 'fly' && x.al < 1.5 && !x.bz) { x.bz = true; audio.buzz(); }
  }
  for (; pi < PRESS; pi++) pr[pi].w = 0;
  props.crumbs.count = ci; props.crumbs.instanceMatrix.needsUpdate = true;
  for (const x of obs) if ((x.al < GONE || x.gone) && x.m) { props.free(x.m); x.m = null; } obs = obs.filter((x) => x.al >= GONE && !x.gone);
  // камера
  camera(dt);
  // свет для материалов
  const vi = gfx.cam.matrixWorldInverse; roachU.uSunV.value.copy(SUN).transformDirection(vi); roachU.uUpV.value.set(0, 1, 0).transformDirection(vi); roachU.uSunC.value.copy(gfx.sun.color).multiplyScalar(gfx.sun.intensity / Math.PI);
  const sp = gfx.volU.uSph.value, far = G.state === 'die' ? 0.01 : 1; roach.b.head.getWorldPosition(_v); sp[1].set(_v.x, _v.y, _v.z, 0.40 * far); roach.b.spine.getWorldPosition(_v); sp[2].set(_v.x, _v.y, _v.z, 0.48 * far);
  const fl = 0.10 + G.om * 0.13; gfx.skyU.uScroll.value.x += dt * fl * 0.35 * (1 + (G.wind || 0)); gfx.skyU.uScroll.value.y += dt * fl * 0.12; gfx.volU.uDrift.value.addScalar(dt * (0.18 + G.om * 0.3));
  ball.update(axis, M.clamp((G.om - 0.12) * 0.52 + G.tumble * 0.05, 0, 0.95), t);
  streams.mesh.visible = G.state !== 'menu'; streams.update(dt, G.state === 'serve' ? 0 : G.om * 1.35, (G.wind || 0) / 0.21); fx.update(dt);
  audio.wind(G.paused || G.state === 'menu' ? 0 : G.om * 1.3, Math.abs(G.wind || 0));
  G.flash = Math.max(0, G.flash - dt * 3.2); const C = gfx.compM.uniforms; C.uFlash.value = G.flash * G.flash; C.uSpeed.value = M.clamp((G.om - 1.05) * 0.8, 0, 1) + G.shake;
  gfx.shutter = 0.024 / Math.max(dt, 0.0015); gfx.court.update(dt, gfx.cam, rally.pos, rally.yaw + Math.atan2(rally.vel.x * Math.cos(rally.yaw), Math.abs(rally.vel.z)), t);
  const side = Math.sign(G.phi || 1), e = G.state === 'play' ? G.edge || 0 : 0; C.uEdge.value.set(side < 0 ? e : 0, side > 0 ? e : 0); C.uSat.value = 1;
}

function camera(dt) {
  const c = gfx.cam, asp = c.aspect, menu = G.state === 'menu', over = G.state === 'over', on = G.state === 'play', wide = asp >= 1;
  const D0 = 17, el = 0.30, half = Math.max(3.28 / asp, wide ? 6.0 : 5.6);
  camK += ((menu ? 1 : over ? 2 : 0) - camK) * (1 - Math.exp(-dt * 3.5));
  const k1 = Math.max(0, 1 - Math.abs(camK - 1)), k2 = Math.max(0, camK - 1), low = asp > 0.75 ? 0.25 : 1;
  // камера дышит: то отъезжает и показывает корт, то наезжает на таракана
  const want = on ? 0.115 * Math.sin(t * 0.47) + 0.06 * Math.sin(t * 1.13 + 1) + (G.peekT > 0 ? 0.30 : 0) + (rally.toBounce < 0.9 ? 0.16 : 0) + (G.edge || 0) * -0.10 : G.state === 'serve' ? 0.22 : menu ? -0.04 : 0;
  G.zoomS = (G.zoomS || 0) + (want - (G.zoomS || 0)) * (1 - Math.exp(-dt * 2.6)); G.zoomK = Math.max(0, (G.zoomK || 0) - dt * 0.55);
  const zoom = 1 + G.zoomS + G.zoomK * (0.5 + 0.5 * Math.sin(G.zoomK * 20)) * 0.8, D = D0 * zoom;
  G.camX = (G.camX || 0) + ((on || G.state === 'die' ? 3.3 * Math.sin(G.phi || 0) * (wide ? 0.5 : 1) : 0) - (G.camX || 0)) * (1 - Math.exp(-dt * 7));
  const cx = G.camX + (wide ? -(k1 * 0.40 + k2 * 0.42) * half * Math.min(asp, 1.8) : 0), cy = R + (wide ? 0.2 : 0.45) + k1 * (1.75 * low) - k2 * 1.5 * low + G.zoomS * 1.2;
  c.fov = 2 * Math.atan(half / D0) * M.RAD2DEG; c.updateProjectionMatrix();
  G.shake = Math.max(0, G.shake - dt * 1.9); const s = G.shake * G.shake * 0.6, lag = rally.live ? M.clamp(-rally.vel.y * 0.0052, -1.3, 1.5) : 0; G.camLag += (lag - G.camLag) * (1 - Math.exp(-dt * 5));
  const turn = rally.turnT >= 0 ? Math.sin(Math.min(1, rally.turnT) * Math.PI) : 0, az = Math.sin(t * 0.31) * 0.07 + (G.phi || 0) * 0.08, e = el + Math.sin(t * 0.23 + 2) * 0.025;
  c.position.set(cx + Math.sin(az) * Math.cos(e) * D, cy + Math.sin(e) * D + G.camLag, Math.cos(az) * Math.cos(e) * D); c.lookAt(cx, cy + G.camLag * 0.25, 0);
  c.position.x += M.randFloatSpread(2) * s; c.position.y += M.randFloatSpread(2) * s; c.rotateZ(M.randFloatSpread(1) * s * 0.06 - (G.vis || 0) * 0.012 + turn * 0.16 + Math.sin(t * 0.37) * 0.018); c.updateMatrixWorld();
}

// ---------------------------------------------------------------- ввод
const P = {};
function bindInput() {
  const cv = $('c'), th = $('thumb');
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.init(); if (G.state === 'menu') { if (G.waveT < 4) G.waveT = 0; return; } const left = e.clientX < innerWidth * 0.5; P[e.pointerId] = { left, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), done: false }; try { cv.setPointerCapture(e.pointerId); } catch {} if (left && G.state === 'play') { th.style.opacity = 0.75; th.style.translate = `${e.clientX}px ${e.clientY}px`; } });
  cv.addEventListener('pointermove', (e) => { const p = P[e.pointerId]; if (!p) return; if (p.left) { steer((e.clientX - p.x) * (2 * BAND) / Math.min(innerWidth * 0.46, 230)); th.style.translate = `${e.clientX}px ${p.sy}px`; } else if (!p.done) { const dy = e.clientY - p.sy; if (dy > 26) { p.done = true; duck(); } else if (dy < -26) { p.done = true; jump(); } } p.x = e.clientX; });
  const up = (e) => { const p = P[e.pointerId]; if (!p) return; delete P[e.pointerId]; if (p.left) th.style.opacity = 0; else if (!p.done && e.type === 'pointerup') jump(); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  for (const n of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu']) document.addEventListener(n, (e) => { if (!e.target.closest?.('button')) e.preventDefault(); }, { passive: false });
  const K = G.keys = {};
  addEventListener('keydown', (e) => { K[e.code] = 1; if (e.repeat) return; if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); if (G.state === 'play') jump(); else if (G.state === 'menu' || G.state === 'over') start(); } if (['ArrowDown', 'KeyS'].includes(e.code)) { e.preventDefault(); duck(); } if (e.code === 'Escape' || e.code === 'KeyP') setPause(!G.paused); });
  addEventListener('keyup', (e) => { K[e.code] = 0; });
  $('play').onclick = start; $('again').onclick = start; $('bp').onclick = () => setPause(true); $('res').onclick = () => setPause(false);
  const mu = () => { $('mute').textContent = audio.on ? 'Звук: включён' : 'Звук: выключен'; }; audio.on = !store.get('mute', false); mu(); $('mute').onclick = () => { audio.mute(audio.on); store.set('mute', !audio.on); mu(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });
}

// ---------------------------------------------------------------- запуск
function setTier(i) { tier = M.clamp(i, 0, TIERS.length - 1); const q = TIERS[tier]; gfx.setQuality({ ...q, dpr: Math.min(q.dpr, Math.max(1, devicePixelRatio || 1)) * (q.dpr < 1 ? q.dpr : 1) }); ball.setShells(q.shells); gfx.resize(innerWidth, innerHeight); }
async function boot() {
  try { gfx = new Gfx($('c')); } catch (e) { $('lp').textContent = 'Этому браузеру не хватает WebGL 2. Обновите браузер или откройте игру в другом.'; return; }
  const [rg, pg] = await Promise.all([loadGLB(roachGlb), loadGLB(propsGlb)]);
  await new Promise((r) => setTimeout(r, 30)); $('lp').textContent = 'Натягиваю сетку, чешу мяч…'; await new Promise((r) => setTimeout(r, 30));
  const mob = matchMedia('(pointer:coarse)').matches;
  ball = new Ball(gfx.r, gfx.sun, TEST ? 512 : mob ? 768 : 1024); gfx.scene.add(ball.group);
  roach = new RoachView(rg); gfx.scene.add(roach.obj); props = new Props(pg, roach.mats.membrane); gfx.scene.add(props.crumbs); streams = new Streams(gfx.scene); fx = new Fx(gfx.scene); racket = makeRacket(); gfx.scene.add(racket);
  roach.onDrip = (b) => { if (G.state === 'menu') return; b.getWorldPosition(_v); fx.emit(3, _v, { x: M.randFloatSpread(1.4), y: 1.6 + Math.random(), z: -5 }, { size: 0.12, life: 0.6, color: [0.6, 0.85, 1.1], g: 5 }); };
  Object.assign(G, { gfx, ball, roach, props, rally, psi: 0.12, psiT: 0.12, spawn, start, doJump: jump, doDuck: duck, step, die, setTier, THREE, get obs() { return obs; }, render: () => gfx.render(t), clear() { for (const o of obs) if (o.m) props.free(o.m); obs = []; } });
  toMenu(); bindInput(); setTier(TEST ? +(qs.get('tier') ?? 1) : mob ? 1 : 0);
  addEventListener('resize', () => gfx.resize(innerWidth, innerHeight));
  // прогрев шейдеров: показываем всё по разу, чтобы не дёргалось в забеге
  const warm = ['pebble', 'twig', 'bug', 'fly', 'gum', 'water'].map((k) => { const m = props.make(k); place(m, 0.5, 0, 0); gfx.scene.add(m); return m; }); racket.visible = true; props.crumbs.count = 1; 
  gfx.render(0); step(0.016); gfx.render(0.016); warm.forEach((m) => props.free(m)); racket.visible = false;
  $('load').style.opacity = 0; setTimeout(() => show('load', false), 500); G.ready = true;
  if (TEST) return;
  let last = performance.now(), avg = 16, slow = 0, frames = 0;
  const loop = (now) => {
    requestAnimationFrame(loop); const raw = now - last; last = now; const dt = Math.min(0.05, raw / 1000);
    if (G.keys?.ArrowLeft || G.keys?.KeyA) steer(-1.5 * dt); if (G.keys?.ArrowRight || G.keys?.KeyD) steer(1.5 * dt);
    if (!G.paused) step(dt); gfx.render(t);
    if (raw < 200 && ++frames > 40) { avg += (raw - avg) * 0.05; if (avg > 21.5) { if (++slow > 45 && tier < TIERS.length - 1) { setTier(tier + 1); slow = 0; avg = 16; frames = 0; } } else slow = Math.max(0, slow - 2); }
  };
  requestAnimationFrame(loop);
}
boot();
