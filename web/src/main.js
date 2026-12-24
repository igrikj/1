// Таракан на мяче — игра.
// Геометрия: мяч радиуса R в нуле. al — угол впереди таракана (0 = верх мяча, растёт к камере),
// phi — боковой угол. psi — куда повёрнута ось вращения (меняется после удара ракеткой).
// Мяч стоит в центре сцены, а корт (court.js) летит вокруг него по траектории розыгрыша (Rally).
import * as THREE from 'three';
import roachGlb from '../assets/roach.glb';
import propsGlb from '../assets/props.glb';
import worldsGlb from '../assets/worlds.glb';
import tvGlb from '../assets/tv.glb';
import dogGlb from '../assets/dog.glb';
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
import { Skins } from './skins.js';
import { Dog } from './dog.js';
import { SpaceBg, CreditsBg, DrumSet, FloorSet, RHO } from './sets.js';
import { makeWorlds, CREDIT_LINES } from './worlds.js';
import { Room, CanvasBg, PAINT } from './tv.js';
import { STICKERS } from './peel.js';
import { Slipper } from './boss.js';

const $ = (i) => document.getElementById(i), M = THREE.MathUtils, V3 = THREE.Vector3;
const BAND = 0.60, WARN = 0.38, SPAWN = 2.3, GONE = -0.5, LANE = 0.70, ARC = 0.667;      // LANE/ARC — перевод «дорожек» узоров в углы большого мяча
const W0 = 0.92, W1 = 1.78, JT = 0.76, JH = 1.42, DUCK = 0.66;
const LAND = 1.0;                                                   // всё, что падает сверху, лежит на мяче минимум за столько секунд до таракана
const LIFE = 50, MAXL = 5;                                         // столько крошек стоит жизнь; больше пяти не копится
const LOCK = { tile: 1.15, spikes: 1.25 };                          // на каком расстоянии плитка или иголки уже не передумают
const HW = 0.058, HD = 0.05, TALL = 2.5, LOW = 1.85;
const KIND = {                    // полуширина, полудлина (рад), низ, верх, что делать (j — прыгать, d — пригнуться, a — обходить, s — не опасно)
  pebble: [0.087, 0.067, 0, 0.42, 'a'], twig: [0.267, 0.03, 0, 0.3, 'j'], bug: [0.087, 0.087, 0, 0.45, 'a'], fly: [0.125, 0.087, 2.0, 3.0, 'd'],
  gum: [0.113, 0.1, 0, 0, 's'], water: [0.113, 0.1, 0, 0, 's'], crumb: [0.087, 0.067, 0, 0, 's'],
  seed: [0.08, 0.10, 0, 0.55, 'a'], jet: [0.10, 0.08, 0, 0, 's'], apple: [0.095, 0.085, 0, 0.9, 'a'], mushroom: [0.095, 0.085, 0, 0.9, 'a'], spikes: [0.15, 0.07, 0, 1.05, 'a'], tile: [0.125, 0.082, 0, 0.3, 'a'],
  letter: [0.075, 0.03, 0, 0.6, 'j'], bone: [0.27, 0.045, 0, 0.42, 'j'], flea: [0.075, 0.09, 0, 0.7, 'a'], sock: [0.18, 0.09, 0, 0.5, 'a'], button: [0.095, 0.045, 0, 0.8, 'a'], rib: [0.72, 0.035, 0, 0.42, 'j'],
  banana: [0.12, 0.10, 0, 0, 's'], bomb: [0.095, 0.085, 0, 0.92, 'a'], cake: [0.15, 0.09, 1.98, 2.9, 'd'], block: [0.072, 0.09, 0, 0.92, 'a'], bolt: [0.085, 0.07, 0, 9, 'a'], cloud: [0.27, 0.10, 2.0, 3.2, 'd'], tomato: [0.095, 0.085, 0, 0.85, 'a'], pin: [0.6, 0.06, 0, 0.62, 'j'],
  foam: [0.24, 0.12, 0, 0, 's'], bubble: [0.15, 0.10, 0, 0, 's'], crater: [0.165, 0.10, -1, 0.10, 'a'], meteor: [0.115, 0.09, 0, 0.95, 'a'], sat: [0.37, 0.07, 2.0, 3.0, 'd'],
};
const WHY = { pebble: 'Камень оказался крепче', twig: 'Споткнулся о ветку', bug: 'Божья коровка не уступила дорогу', fly: 'Муха прямо в лоб', fall: 'Не удержался на мяче',
  seed: 'Косточка попалась', apple: 'Сбило яблоком', mushroom: 'Гриб оказался несъедобным', spikes: 'Ёжик был не в духе', tile: 'Танцпол бьёт током', letter: 'Споткнулся о титры', bone: 'Косточка была чужая', flea: 'Сбила блоха', chomp: 'Собака щёлкнула зубами',
  sock: 'Запутался в носке', button: 'Переехала пуговица', rib: 'Не перепрыгнул ребро барабана', rolled: 'Мяч укатился без тебя', crater: 'Провалился в кратер', meteor: 'Метеорит был первым', sat: 'Спутник спешил на работу',
  bomb: 'Немое кино, громкий финал', cake: 'Торт в лицо', block: 'Кубик не сдвинулся', bolt: 'Прогноз сбылся', cloud: 'Туча была чугунной', tomato: 'Помидор переспел', pin: 'Раскатало в блин', knife: 'Мелко нашинкован', slipper: 'Тапок попал' };
const BAM = { fly: 'БЗЗ!', tile: 'БЗЗТ!', chomp: 'КЛАЦ!', spikes: 'АЙ!', crater: 'УУУП!', rolled: 'ОЙ!', button: 'ВЖУХ!', letter: 'КОНЕЦ!', cake: 'ШМЯК!', bolt: 'БАБАХ!', knife: 'ЧИК!', slipper: 'ШЛЁП!', fall: 'ОЙ-ОЙ!', bomb: 'БАБАХ!' };
const qs = new URLSearchParams(location.search), TEST = window.__TEST || qs.has('test');

const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('roach.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('roach.' + k, JSON.stringify(v)); } catch {} } };

const TIERS = [
  { dpr: 2, msaa: 4, steps: 20, volDiv: 3, shells: 22 }, { dpr: 1.55, msaa: 4, steps: 14, volDiv: 3, shells: 16 },
  { dpr: 1.3, msaa: 2, steps: 11, volDiv: 4, shells: 13 }, { dpr: 1.05, msaa: 0, steps: 10, volDiv: 4, shells: 11 }, { dpr: 0.8, msaa: 0, steps: 8, volDiv: 5, shells: 8 },
];

const rally = new Rally();
let W, skins, dog, drum, floor, spaceBg, credBg, room, boss, knife, arrowM, marks = []; const papers = {};
let bubbleM; let gfx, ball, streams, roach, props, fx, racket, tier = 0;
const G = window.__G = { state: 'load', auto: false };
const axis = new V3(1, 0, 0), frameQ = new THREE.Quaternion(), YA = new V3(0, 1, 0);
let obs = [], t = 0, scale = 1;

function reset() {
  for (const o of obs) if (o.m) { props.free(o.m); } obs = [];
  Object.assign(G, { phi: 0, vis: 0, h: 0, vy: 0, g: 0, air: false, om: 0, omT: W0, dist: 0, crumbs: 0, time: 0, duck: 0, gum: 0, wet: 0, steer: 0, streak: 0, streakT: 0, gap: 0.9,
    wind: 0, windT: 0, windC: 5, sw: -1, hitN: 0, sq: 1, sqV: 0, toss: false, peekT: 0, coast: 1, zoomK: 0, camLag: 0, safe: 0, bub: 0, slv: 0, goal: null, edgeV: null, ranked: true, lives: 3, prog: 0, hurtT: 0, pull: 0, pullTo: 0, raw: 0, stat: 0, shake: 0, landT: 0, flip: false, dieT: 0, flash: 0, tumble: 0, dead: null, buzzT: 0, wPhase: Math.random() * 9 });
}

// ---------------------------------------------------------------- размещение на мяче
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new V3(), _w = new V3(), XA = new V3(1, 0, 0), ZA = new V3(0, 0, 1);
const sqz = (p) => { const s = G.sq || 1; if (s !== 1) { p.y *= s; p.x /= Math.sqrt(s); p.z /= Math.sqrt(s); } return p; };          // мяч сплющен ударом
function place(o, al, phi, h, k = 1) {
  if (G.geo !== 'ball') {                                        // плоский пол или внутренность барабана
    const s = al * R, a = s / RHO, drumG = G.geo === 'drum'; o.quaternion.copy(frameQ); if (drumG) o.quaternion.multiply(_q.setFromAxisAngle(XA, -a));
    o.position.set(phi * R, drumG ? R + RHO - (RHO - h) * Math.cos(a) : R + h, drumG ? (RHO - h) * Math.sin(a) : s).applyQuaternion(frameQ); o.scale.setScalar(k); return;
  }
  o.quaternion.copy(frameQ).multiply(_q.setFromAxisAngle(XA, al)).multiply(_q2.setFromAxisAngle(ZA, -phi));
  o.position.set(0, 1, 0).applyQuaternion(o.quaternion).multiplyScalar(R + h); sqz(o.position);
  o.scale.setScalar(k);
}

// ---------------------------------------------------------------- появление препятствий
function spawn(kind, phi, da = 0, h = 0, extra = {}) {
  const k = KIND[kind], o = { kind, act: k[4], on: true, al: SPAWN + da * ARC, phi: M.clamp(phi, -0.72, 0.72) * LANE, h, hw: k[0], hd: k[1], lo: k[2], hi: k[3], own: 0, used: false, seed: Math.random() * 9, s: 1, ...extra };
  if (kind === 'fly') o.h = 2.42;
  if (kind === 'bug') o.own = 0.24;
  if (kind === 'twig') { o.s = extra.s || M.randFloat(0.72, 1.05); o.hw *= o.s; }
  if (kind === 'sat') o.h = 2.5; if (kind === 'cake') { o.h = 2.4; o.own = 0.35; } if (kind === 'cloud') o.h = 2.55; if (kind === 'spikes' || kind === 'tile') o.on = false;
  if (o.fall) { o.vh = 15; o.fd = (o.d || 0); }
  if (kind !== 'crumb') { o.m = props.make(kind); o.m.userData.init?.(o); gfx.scene.add(o.m); if (kind === 'pebble') { o.s = M.randFloat(0.9, 1.15); o.m.children[0].rotation.y = Math.random() * 6.28; } }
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

function clearObs() { for (const o of obs) if (o.m) props.free(o.m); obs = []; }
const UI = {
  /** Мордочки-жизни; следом — прозрачная, она наполняется крошками. */
  lives(gain) { const e = $('lives'), u = (c) => `<svg class="${c}" viewBox="0 0 24 30"><use href="#rl"/></svg>`; e.innerHTML = Array.from({ length: G.lives }, (_, i) => `<b class="${gain && i === G.lives - 1 ? 'new' : ''}">${u('')}</b>`).join('') + (G.lives < MAXL ? `<b>${u('g')}${u('f')}</b>` : ''); UI.prog(); e.classList.remove('hit'); void e.offsetWidth; if (G.state === 'play' && !gain) e.classList.add('hit'); },
  prog() { $('lives').style.setProperty('--p', Math.min(1, G.prog / LIFE)); if (!UI.broken) $('cn').textContent = G.crumbs; },
  osd(n, name) { const e = $('osd'); e.hidden = n === null; if (n !== null) e.innerHTML = `<b>${String(n).padStart(2, '0')}</b><span>${name}</span>`; },
  sub(s) { const e = $('sub'); e.textContent = s; e.hidden = !s; },
  /** Реплика зрителя. */
  say2(s, loud) { const e = $('bub'); e.hidden = !s; e.textContent = s; e.className = loud ? 'loud' : ''; if (s) { void e.offsetWidth; e.classList.add('on'); } },
  boss(hp) { const e = $('boss'); e.hidden = hp === null; if (hp !== null) [...e.querySelectorAll('i')].forEach((c, i) => c.classList.toggle('off', i >= hp)); },
  wake() { const e = $('lids'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); },
  title(a, b) { const e = $('title'); e.children[0].textContent = a; e.children[1].textContent = b; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); $('say').classList.remove('on'); $('bam').classList.remove('on'); },
  titleOff() { $('title').classList.remove('on'); $('say').classList.remove('on'); $('bam').classList.remove('on'); },
  fin(k) { const e = $('fin'); e.className = k === 1 ? 'a' : k === 2 ? 'b' : ''; if (k === 1) { e.children[0].innerHTML = [...'КОНЕЦ'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join(''); e.children[1].textContent = 'Спасибо за игру'; e.children[1].className = ''; UI.titleOff(); $('how').classList.remove('on'); } },
  joke() { const p = $('fin').children[1]; p.textContent = 'Шутка! Беги дальше!'; p.className = 'joke'; },
  /** Круг света держится на таракане. */
  iris() { const v = roach.obj.position.clone().addScaledVector(YA, 1.3).project(gfx.cam), s = $('fin').style; s.setProperty('--x', `${(v.x * 50 + 50).toFixed(1)}%`); s.setProperty('--y', `${(50 - v.y * 50).toFixed(1)}%`); },
  /** Цифры счёта трясутся и падают, муха уносит печеньку. */
  breakHud() { const n = String(Math.floor(G.dist)), e = $('dn'); UI.broken = true; e.innerHTML = [...n].map((c, i) => `<i style="--i:${i}">${c}</i>`).join(''); e.className = 'shake'; const T = (f, ms) => setTimeout(() => { if (UI.broken) f(); }, ms); T(() => { e.className = 'fall'; }, 560); T(() => { const h = $('thief'); h.className = ''; void h.offsetWidth; h.className = 'on'; audio.buzz(); T(() => { h.className = 'on has'; $('crumbs').classList.add('gone'); $('cn').textContent = '0?!'; }, 1250); }, 1500); return [...n]; },
  fixHud() { if (!UI.broken) return; UI.broken = false; const e = $('dn'); e.className = ''; e.textContent = Math.floor(G.dist || 0); $('cn').textContent = G.crumbs || 0; $('crumbs').classList.remove('gone'); $('thief').className = ''; const d = $('dist'); d.classList.remove('pop'); void d.offsetWidth; d.classList.add('pop'); },
};
function toMenu() { reset(); W.reset(); rally.reset(); G.state = 'menu'; roach.play('idle', 0); roach.face = 'scared'; show('menu', true); show('hud', false); show('over', false); const b = store.get('best', 0); $('mb').textContent = b ? `Рекорд ${b} м · крошек ${store.get('crumbs', 0)}` : 'Держись на мяче, пока идёт розыгрыш'; G.waveT = 2.2; }
/** Забег начинается с подачи: таракан оборачивается, ракетка бьёт — и полетели. */
function start(world = 'court') {
  if (typeof world !== 'string') world = 'court'; if (G.state === 'serve' || G.state === 'play') return;
  audio.init(); const again = G.state === 'over'; reset(); W.reset(); rally.reset(); G.world = world; G.ranked = world === 'court'; if (again) { gfx.court.first = true; G.flash = 0.8; }
  G.state = 'serve'; G.serveT = 0; rally.turnT = 0; show('menu', false); show('over', false); $('best').textContent = store.get('best', 0) ? `рекорд ${store.get('best', 0)}` : ''; $('dn').textContent = $('cn').textContent = 0;
  roach.obj.visible = true; roach.pivot.rotation.set(0, 0, 0); roach.pivot.scale.setScalar(1); roach.play('peek', 0.12, { once: true, speed: 1.0 }); roach.face = 'scream'; roach.bump(3); audio.warn();
}
const SERVE = 1.18;
function serve(dt) {
  G.serveT += dt; if (G.sw < 0 && G.serveT > SERVE - SWING) swingStart();
  if (G.serveT >= SERVE) {
    G.state = 'play'; rally.live = true; show('hud', true); UI.lives(); strike(true); W.begin(G.world);
    if ((seen.how || 0) < 2) { seen.how = (seen.how || 0) + 1; store.set('seen', seen); $('how').classList.add('on'); clearTimeout(sayTo); sayTo = setTimeout(() => $('how').classList.remove('on'), 5600); }
  }
}
function setPause(p) { if (G.state !== 'play' && G.state !== 'serve' && p) return; G.paused = p; show('pause', p); if (p) audio.wind(0, 0); }

// ---------------------------------------------------------------- действия
function jump() { if (G.state !== 'play' || G.air || W.hold) return; if (W.cur?.jump?.()) return; const k = G.gum > 0 ? 0.62 : 1, jt = G.mod.jt, jh = G.mod.jh; G.g = 8 * jh / (jt * jt); G.vy = 4 * jh / jt * Math.sqrt(k); G.air = true; G.h = 0.001; G.duck = 0; roach.play('jump', 0.05, { once: true, speed: 0.75 / (jt * Math.sqrt(k)) }); roach.bump(4); roach.face = 'focus'; roach.blinkT = 1.2; audio.jump(); puff(5); }
function duck() { if (G.state !== 'play' || W.hold) return; if (G.air) { if (!G.flip) G.vy = Math.min(G.vy, -9); G.bub = 0; G.duckBuf = true; return; } G.duck = DUCK; roach.play('duck', 0.07, { speed: 1 + G.om * 0.2 }); roach.face = 'strain'; roach.bump(-2.5); audio.duck(); }
function steer(d) { if (G.state === 'play') G.steer += d * (G.gum > 0 ? 0.42 : 1) * (Math.cos(W.roll) < 0 ? -1 : 1); }          // вверх ногами палец всё равно ведёт куда надо

/** Из-под лап летит то, по чему бежим. */
function footFx(p) { const k = skins.name, W0 = G.geo; if (W0 === 'drum') fx.burst(3, 3, p, 1.8, { size: 0.12, color: [0.8, 1.0, 1.25], up: 1.8, g: 10, life: 0.5 }); else if (k === 'orange') fx.burst(3, 3, p, 1.6, { size: 0.11, color: [1.3, 0.55, 0.04], up: 1.7, g: 10, life: 0.5 }); else if (k === 'disco') fx.burst(1, 1, p, 1.4, { size: 0.3, color: [[1.8, 0.4, 1.4], [0.4, 1.4, 1.8], [1.8, 1.5, 0.4]], g: 1, life: 0.35 }); else if (k === 'planet' || k === 'egg' || W0 === 'flat') fx.burst(2, 2, p, 1.0, { size: 0.3, color: k === 'planet' ? [0.55, 0.58, 0.3] : [0.7, 0.75, 0.85], g: 0.5, life: 0.5 }); else if (k === 'tennis') fx.burst(2, 0, p, 1.1, { size: 0.13, color: FUZZ, up: 0.8, life: 0.5 }); }
const FUZZ = [[0.35, 0.72, 0.02], [0.55, 0.9, 0.06], [0.75, 1, 0.25]];
const footP = [new V3(), new V3()];
function puff(n, big = 1) { if (skins?.name !== 'tennis' || G.geo !== 'ball') { for (const p of footP) for (let i = 0; i < n / 3; i++) footFx(p); return; } for (const p of footP) fx.burst(n, 0, p, 1.6 * big, { size: 0.16, color: FUZZ, up: 1.2, life: 0.7 }); }

/** Крошки: каждые LIFE — плюс жизнь. Если жизней уже предел, запас ждёт, пока понадобится. */
function gain(n) {
  G.crumbs += n; G.prog = Math.min(LIFE + 20, G.prog + n); if (G.crumbs >= 8) hint('crumblife', `${LIFE} крошек — новая жизнь`);
  if (G.prog >= LIFE && G.lives < MAXL) { G.prog -= LIFE; G.lives++; UI.lives(true); say('+1 жизнь!'); audio.life(); roach.face = 'happy'; G.faceT = 1.4; fx.burst(18, 1, roach.obj.position.clone().addScaledVector(YA, 1.3), 4, { size: 0.6, color: [2.0, 1.3, 0.4], g: 1.5, up: 2 }); } else UI.prog();
}
/** Минус жизнь. Возвращает true, если это была последняя. */
function lose(kind) {
  if (G.state !== 'play') return true; if (G.god) { G.hits = (G.hits || 0) + 1; G.log?.push([+G.time.toFixed(2), kind, W.cur?.id, W.seenCh || '', +G.phi.toFixed(2), +G.h.toFixed(2)]); return false; } if (G.safe > 0) return false;
  G.lives--; UI.lives(); if (G.lives <= 0) { die(kind); return true; }
  G.hurtT = 2.4; G.flash = 0.3; G.shake = 0.8; G.stop = 0.09; G.om *= 0.55; G.gum = G.wet = 0; G.steer = 0; G.slv = 0; bam(BAM[kind] || 'БУМ!'); audio.hurt(); if (kind === 'tile' || kind === 'bolt') audio.zap(); if (navigator.vibrate) try { navigator.vibrate(60); } catch {}
  if (kind === 'fall') { G.pull = 1.1; G.pullTo = 0; launch(1.25, 2.9, 'fall'); } else launch(0.85, 1.7, 'hit');           // с края возвращается на крыльях
  G.safe = 2.4; for (const o of obs) if (o.m && o.al < 0.85 && o.al > -0.2) { fx.burst(5, 2, o.m.position, 2.5, { size: 0.6, life: 0.5, color: [0.9, 0.95, 1.1], g: 1 }); o.used = o.gone = true; }
  hint('life', G.lives === 1 ? 'Последняя жизнь!' : 'Минус жизнь'); return false;
}
function die(kind) {
  G.state = 'die'; G.dieT = 0; rally.live = false; G.coast = 0.8; G.dead = kind; G.duck = 0; $('how').classList.remove('on');
  G.from = roach.obj.position.clone(); G.fromQ = roach.obj.quaternion.clone();
  W.rollT = 0; if (kind === 'fall') {
    roach.play('fall', 0.1); roach.face = 'scream'; audio.fall();
    const s = Math.sign(G.phi); _v.set(s * 0.44, 0.60, 0.42).applyQuaternion(frameQ); G.fv = _v.clone().multiplyScalar(5.2); G.fs = s;
  } else { roach.play('hit', 0.03, { once: true }); roach.face = 'scream'; G.shake = 0.55; G.stop = 0.09; bam(BAM[kind] || 'БУМ!'); audio.bonk(); if (kind === 'tile') audio.zap(); G.flash = 0.35; fx.burst(12, 1, roach.obj.position.clone().addScaledVector(YA, 1), 4, { size: 0.55, color: [1.6, 1.2, 0.4], g: 2 }); }
}
function gameOver() {
  const nx = W.toNext(), at = W.cur?.name; W.reset(); roach.obj.scale.setScalar(1); G.flash = 0.5; gfx.court.first = true;
  G.state = 'over'; const d = Math.floor(G.dist), b = store.get('best', 0), rec = G.ranked && d > b; if (rec) store.set('best', d); store.set('crumbs', store.get('crumbs', 0) + G.crumbs);
  $('oh').textContent = rec && b ? 'Новый рекорд!' : WHY[G.dead]; $('od').textContent = d; $('ob').textContent = `${!G.ranked ? 'Старт не с корта, рекорд не считается' : !b ? 'Первый результат записан' : rec ? `Было ${b} м` : `Рекорд ${b} м`} · крошек +${G.crumbs}`;
  $('on').textContent = nx ? (store.get('worlds', {})[nx.id] ? `До мира «${nx.name}» оставалось ${nx.m} м` : `До следующего мира оставалось ${nx.m} м. Что там? Сюрприз`) : at || '';
  show('hud', false); UI.titleOff(); show('over', true); $('wind').style.opacity = 0;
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
/** Подбросить таракана: FT — время, FH — высота. */
function launch(FT, FH, clip = 'jump') { G.air = true; G.toss = true; G.duck = 0; G.bub = 0; G.h = Math.max(G.h, 0.01); G.g = 8 * FH / (FT * FT); G.vy = 4 * FH / FT; roach.play(clip, 0.05, { once: true, speed: (clip === 'flip' ? 0.95 : 0.75) / FT }); roach.face = 'scream'; roach.bump(5); }
/** Момент удара: вспышка, сплющивание, сальто, новое направление вращения. */
function strike(first) {
  G.hitN++; G.flash = first ? 0.8 : 0.7; G.shake = 1.05; G.stop = 0.1; G.sqV = -7; G.duck = 0; G.zoomK = 0.28;
  G.flip = true; G.air = true; G.h = 0.01; const FT = 0.98, FH = 2.5; G.g = 8 * FH / (FT * FT); G.vy = 4 * FH / FT; roach.play('flip', 0.04, { once: true, speed: 0.95 / FT }); roach.face = 'scream'; roach.bump(7);
  G.tumbleAx = new V3(M.randFloatSpread(1), M.randFloatSpread(1.4), M.randFloatSpread(2)).normalize(); G.tumble = 13; let n; do n = M.randFloat(-0.34, 0.34); while (Math.abs(n - G.psiT) < 0.2); G.psiT = n;
  G.omT = first ? W0 : Math.min(W1, G.omT + 0.05); if (first) G.om = 2.2; bam('БАМ!'); audio.racket(); $('say').classList.remove('on');
  for (let i = 0; i < 44; i++) { const a = Math.random() * 6.28, r = R * (0.92 + Math.random() * 0.15); fx.emit(0, { x: Math.cos(a) * r, y: Math.sin(a) * r, z: -0.5 }, { x: Math.cos(a) * 7 * Math.random(), y: Math.sin(a) * 7 * Math.random(), z: 3 }, { size: 0.24, life: 1.1, color: FUZZ[i % 3], g: 3 }); }
}
const onRally = {
  net() { if (W.cur?.rally) audio.whoosh(); },
  turn() { audio.warn(); G.peekT = 1.6; hint('racket', 'Вторая ракетка!'); },
  bounce() {                                  // удар о корт: всех подбрасывает
    G.shake = Math.max(G.shake, 0.72); G.sqV = -6.2; G.stop = 0.045; G.zoomK = 0.16; audio.court(); G.toss = true; G.duck = 0;
    const FT = 0.84, FH = 1.75; G.g = 8 * FH / (FT * FT); G.vy = 4 * FH / FT; G.air = true; G.h = Math.max(G.h, 0.01); roach.play('jump', 0.05, { once: true, speed: 0.75 / FT }); roach.face = 'scream'; roach.bump(5); hint('bounce', 'Отскок! Держись');
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.28, v = 5 + Math.random() * 5; fx.emit(2, { x: Math.cos(a) * 4.7, y: -0.8 + Math.random(), z: Math.sin(a) * 3 - 1.5 }, { x: Math.cos(a) * v * 0.7, y: 5 + Math.random() * 6, z: Math.sin(a) * v * 0.6 }, { size: 1.6 + Math.random() * 1.6, life: 0.9, color: [0.55, 0.72, 0.95], g: 4, drag: 2.5 }); }
  },
  hit() { strike(false); W.onStrike(); },
  duration: () => M.lerp(12.5, 9.2, M.clamp(G.time / 90, 0, 1)),
};
/** Можно ли, чтобы препятствие с углом al пришло к таракану: не в момент отскока и не у ракетки. */
function fair(al, own = 0) {
  const ta = al / (Math.max(G.om, G.omT * (G.mod?.speed || 1)) + own); if (W.blocked(ta)) return false; if (!rally.live) return true; const tb = rally.toBounce, th = rally.toHit;
  return !(ta > tb - 0.45 && ta < tb + 1.05) && !(ta > th - 0.95 && ta < th + 1.2);
}

// ---------------------------------------------------------------- такт игры
function play(dt) {
  G.time += dt; const d = M.clamp(G.time / 100, 0, 1);
  if (G.time > 0.1) G.omT = Math.min(W1, G.omT + dt * 0.0082);
  const md = G.mod; W.update(dt); if (G.state !== 'play') return;
  G.om += (G.omT * md.speed * (G.gum > 0 ? 0.62 : 1) - G.om) * (1 - Math.exp(-dt * (G.time < 1.2 ? 3.2 : 5)));
  G.dist += G.om * dt * 3.9;
  // баланс: склон, качка, ветер
  if (!md.wind) { G.windT = 0; G.windC = 3; } G.windC -= dt;
  if (G.windC < 0) { if (G.windT === 0 && G.time > 7) { G.windT = (Math.random() < 0.5 ? -1 : 1) * M.randFloat(0.13, 0.21) * (1 + d * 0.7); G.windC = M.randFloat(1.5, 2.6); } else { G.windT = 0; G.windC = M.randFloat(3.2, 6.5); } }
  G.wind += M.clamp(G.windT - G.wind, -dt * 0.42, dt * 0.42);
  const slope = (0.18 + 0.22 * d) * Math.sin(G.phi) / Math.sin(BAND), wob = (0.034 * Math.sin(G.time * 1.7 + G.wPhase) + 0.022 * Math.sin(G.time * 3.3)) * (1 + d);
  let drift = (md.edge ? slope : -slope) * md.drift + wob * md.drift + G.wind + W.drift; if (G.wet > 0) drift = drift * 1.9 + 0.12 * Math.sin(G.time * 9); if (G.air) drift *= 0.5; if (G.flip) drift *= 0.1;
  if (G.auto) autopilot(dt);
  const mv = G.steer * (1 - Math.exp(-dt * 26)); G.steer -= mv; const p0 = G.phi; if (md.slip) { G.slv = (G.slv + mv * 1.7) * Math.exp(-dt * 3.2); G.phi += mv * 0.55 + G.slv * dt; } else { G.slv = 0; if (!md.lanes) G.phi += mv; } if (W.hold) { drift = 0; G.phi *= Math.exp(-dt * 4); } if (md.lanes) { G.raw = M.clamp(G.raw + mv, -0.46, 0.46); G.phi += (Math.round(G.raw / 0.2) * 0.2 - G.phi) * (1 - Math.exp(-dt * 24)); } if (G.pull > 0) { G.pull -= dt; G.phi += (G.pullTo - G.phi) * (1 - Math.exp(-dt * 4.5)); } else G.phi += drift * dt; G.hurtT = Math.max(0, G.hurtT - dt); if (G.flip || G.toss) G.phi = M.clamp(G.phi, -0.46, 0.46);
  G.vis += ((G.phi - p0) / dt - G.vis) * (1 - Math.exp(-dt * 14));
  G.gum = Math.max(0, G.gum - dt); G.wet = Math.max(0, G.wet - dt); G.duck = Math.max(0, G.duck - dt); G.landT = Math.max(0, G.landT - dt); G.safe = Math.max(0, G.safe - dt);
  if (G.bub > 0) {                                               // летим в мыльном пузыре
    G.bub -= dt; G.air = true; G.vy = 0; G.h += (2.45 + Math.sin(t * 3) * 0.12 - G.h) * (1 - Math.exp(-dt * 3.2)); if (G.bub <= 0) { G.g = 13; G.toss = true; audio.pop(); fx.burst(12, 3, _w.copy(roach.obj.position).addScaledVector(YA, 1.2), 3, { size: 0.16, color: [0.9, 1.1, 1.3], g: 5 }); }
  } else if (G.air) {
    G.vy -= G.g * dt; G.h += G.vy * dt;
    if (G.h <= 0 && G.vy < 0) { G.h = 0; G.air = false; const hard = G.flip || G.toss; G.flip = G.toss = false; if (hard) G.safe = Math.max(G.safe, 0.45); /* после подброса — миг неуязвимости */ roach.bump(hard ? -7 : -4.5); G.landT = 0.2; roach.play('land', 0.04, { once: true, speed: 1.3 }); audio.land(); puff(hard ? 14 : 6, hard ? 1.6 : 1); if (hard) G.shake = Math.max(G.shake, 0.25); W.cur?.land?.(); if (G.duckBuf) { G.duckBuf = false; duck(); } }
  }
  // появление
  G.gap -= G.om * dt; G.peekT = Math.max(0, G.peekT - dt);
  if (G.gap < 0) { if (fair(SPAWN) && fair(SPAWN + 0.4) && fair(SPAWN, 0.24)) G.gap = Math.max(((W.cur?.pattern ? W.cur.pattern(d) : pattern(d)) * M.lerp(1, 0.85, d)) * ARC + G.om * 0.12, G.om * Math.max(M.lerp(1.12, 0.94, d), (G.mod.jt - 0.76) * 1.25 + 0.94)); else G.gap = 0.06; }
  // движение и столкновения
  const tall = G.duck > 0 ? LOW : TALL;
  for (const o of obs) {
    o.al -= (G.om + o.own) * dt; behave(o, dt); if (o.used) continue;
    const da = Math.abs(o.al), dp = Math.abs(o.phi - G.phi);
    if (o.kind === 'crumb') { if (da < 0.12 && dp < 0.14 && Math.abs(o.h - G.h - 0.7) < 1.25) { o.used = o.gone = true; gain(1); G.streak = G.streakT > 0 ? G.streak + 1 : 0; G.streakT = 0.6; audio.crumb(G.streak); wpos(o, _w); fx.burst(5, 1, _w, 1.6, { size: 0.34, color: [1.7, 1.15, 0.35], g: 1, life: 0.45 }); if (roach.face === 'panic') { roach.face = 'happy'; G.faceT = 0.6; } } continue; }
    if (da > o.hd + HD || dp > o.hw + HW) continue;
    if (SOFT[o.kind]) { SOFT[o.kind](o); continue; } if (!o.on || o.vh > 0.4) continue;
    if (o.kind === 'gum') { if (!G.air) { o.used = true; G.gum = 1.25; audio.gum(); hint('gum', 'Жвачка — липко!'); } continue; }
    if (o.kind === 'water') { if (!G.air) { o.used = true; G.wet = 1.8; audio.water(); hint('wet', 'Скользко — держись!'); for (const p of footP) fx.burst(12, 3, p, 3, { size: 0.16, color: [0.5, 0.85, 1.1], up: 2.4, g: 11 }); } continue; }
    if (G.bub <= 0 && G.safe <= 0 && !W.hold && G.h + tall > o.lo + 0.05 && G.h < o.hi - 0.04) { o.used = true; if (o.free) { bam('ОЙ!'); audio.bonk(); G.shake = Math.max(G.shake, 0.4); hint('letters', 'Через буквы надо прыгать'); continue; } if (lose(o.kind)) return; continue; }
  }
  G.streakT -= dt;
  if (!md.edge) G.phi = M.clamp(G.phi, -0.56, 0.56); else if (G.pull <= 0 && Math.abs(G.phi) > BAND) { if (!G.god) { if (lose('fall')) return; if (G.pull <= 0) G.phi = Math.sign(G.phi) * BAND * 0.97; } else if (G.god) G.phi = Math.sign(G.phi) * BAND * 0.98; else { die('fall'); return; } }
  // анимация и мимика
  const edge = G.edgeV != null ? M.clamp((Math.abs(G.edgeV) - 0.17) / 0.19, 0, 1) : md.edge ? M.clamp((Math.abs(G.phi) - WARN) / (BAND - WARN), 0, 1) : 0; G.edge = edge; G.faceT = (G.faceT || 0) - dt;
  if (!G.air && G.landT <= 0) {
    if (G.duck > 0) roach.play('duck', 0.07, { speed: 1 + G.om * 0.2 });
    else if (G.peekT > 0.04) { roach.play('peek', 0.14, { once: roach.cur !== 'peek', speed: 0.75 }); roach.face = 'scream'; }
    else if (md.spin === 0) { roach.play('surf', 0.15, { speed: 1 }); if (G.faceT <= 0) roach.face = edge > 0.4 ? 'scream' : 'scared'; }
    else if (G.gum > 0) { roach.play('sticky', 0.1); roach.face = 'strain'; }
    else if (G.wet > 0) { roach.play('slip', 0.1, { speed: 1.2 }); roach.face = 'scared'; }
    else if (edge > 0.25) { roach.play('teeter', 0.12, { speed: 1 + edge * 0.6 }); roach.face = edge > 0.65 ? 'scream' : 'scared'; }
    else { const fast = G.om > 1.42; roach.play(fast ? 'sprint' : 'run', 0.2, { speed: (fast ? 0.60 + G.om * 0.32 : 0.52 + G.om * 0.56) * md.run }); if (G.faceT <= 0) roach.face = Math.abs(G.wind) > 0.09 ? 'strain' : 'panic'; }
  }
  if (!obs.length || G.time % 0.2 < dt) { if (!UI.broken) $('dn').textContent = Math.floor(G.dist); }
  const ws = Math.abs(G.wind) / 0.19; const we = $('wind'); we.style.opacity = Math.min(1, ws * 1.2 - 0.15); if (ws > 0.1) we.classList.toggle('l', G.wind < 0);
}
/** Собственная жизнь препятствий: падают, скачут, мигают, катятся. */
function behave(o, dt) {
  if (o.vh > 0) { if (!o.fv) { const T = (o.al - o.hd) / (G.om + o.own) - LAND; o.fd = M.clamp(T - 0.3, 0, o.fd); o.fv = Math.max(o.kind === 'meteor' ? 15 : 19, o.vh / Math.max(0.2, T - o.fd)); }
    if ((o.fd -= dt) < 0) { o.vh -= dt * o.fv; if (o.kind === 'meteor' && Math.random() < 0.6) { place(dummy, o.al, o.phi, o.vh + 0.6); fx.emit(2, dummy.position, { x: M.randFloatSpread(1), y: 5, z: 0 }, { size: 0.7, life: 0.45, color: [2.2, 0.8, 0.15], g: -2 }); } if (o.vh <= 0) { o.vh = 0; place(dummy, o.al, o.phi, 0.1); const mt = o.kind === 'meteor'; G.shake = Math.max(G.shake, mt ? 0.42 : 0.2); audio.land(); fx.burst(mt ? 10 : 4, 2, dummy.position, mt ? 4 : 2, { size: 0.7, life: 0.6, color: mt ? [0.8, 0.75, 0.45] : [0.8, 0.85, 1], g: 2 }); } } }
  if (o.kind === 'flea') { o.ph += dt * 5.2; o.vh = Math.abs(Math.sin(o.ph)) * 1.15; o.lo = o.vh; o.hi = o.vh + 0.75; }
  if (o.kind === 'button') { o.phi += o.vx * dt; if (Math.abs(o.phi) > 0.56) o.vx = -Math.sign(o.phi) * Math.abs(o.vx); }
  if (o.kind === 'tile' || o.kind === 'spikes') { const was = o.on; if (o.al > LOCK[o.kind]) o.on = ((W.beat / (o.kind === 'tile' ? 0.5 : 0.85) + o.ph * 1.0) | 0) % 2 === 0; else o.on = o.fin; if (o.on && !was && o.al < LOCK[o.kind] + 0.06) audio.duck(); }
}
const SOFT = {
  banana(o) { if (G.air) return; o.used = true; G.wet = 1.5; audio.water(); G.steer += (Math.random() < 0.5 ? -1 : 1) * 0.10; hint('banana', 'Банан! Скользко'); },
  jet(o) { if (G.air) return; o.used = true; launch(1.15, 2.7); audio.juice(); fx.burst(18, 3, roach.obj.position, 4.5, { size: 0.2, color: [1.3, 0.55, 0.05], up: 4, g: 11 }); },
  foam(o) { o.used = true; o.gone = true; audio.pop(); wpos(o, _w); fx.burst(16, 2, _w.addScaledVector(YA, 0.4), 4, { size: 1.0, life: 0.7, color: [1.1, 1.2, 1.3], g: 1, up: 1.5 }); },
  bubble(o) { if (o.used || G.bub > 0) return; o.used = true; o.gone = true; G.bub = 2.3; G.air = true; G.duck = 0; G.vy = 0; roach.play('surf', 0.2); roach.face = 'happy'; G.faceT = 2; audio.pop(); },
};
function wpos(o, v) { place(dummy, o.al, o.phi, o.h); return v.copy(dummy.position); }

function autopilot(dt) {
  // G.react — играть как человек: видеть только то, что уже легло и на экране, и отвечать с задержкой (для проверки честности)
  const re = G.react || 0; if (re) { for (const o of obs) { o.seen = o.al < 1.5 && !(o.fall && o.vh > 0.3) && !(LOCK[o.kind] && o.al > LOCK[o.kind]) ? (o.seen || 0) + dt : 0; } if (G.goal !== G.goalWas) { G.goalAge = Math.abs((G.goal ?? 9) - (G.goalWas ?? 9)) > 0.15 ? 0 : G.goalAge; G.goalWas = G.goal; } G.goalAge = (G.goalAge || 0) + dt; }
  const goal = re && G.goalAge < re ? null : G.goal;
  // человек, увернувшись, стоит где встал, а к середине возвращается, только когда впереди пусто
  if (re && !obs.some((o) => !o.used && o.act !== 's' && o.al > -0.15 && o.al < 1.3)) G.stay = 0;
  let tgt = goal ?? (G.mod.lanes ? G.raw : re ? G.stay || 0 : 0), act = null;
  for (const o of obs) {
    if (re && !(o.seen >= re)) continue;
    if (o.used || o.al < -0.1 || o.al > (re ? 1.3 : 0.95) || o.act === 's' || o.fin === false) continue; const w = o.hw + HW + 0.03, tt = (o.al - o.hd - HD) / (G.om + o.own);
    const op = o.phi + (o.vx || 0) * Math.max(0, tt);
    if (Math.abs(op - G.phi) < w || Math.abs(o.phi - G.phi) < w) {
      if (o.act === 'd') { if (tt < 0.12) act = 'duck'; } else if (o.act === 'j') { if (tt < 0.13) act = 'jump'; }
      else { let best = null; for (const c of [op + w + 0.05, op - w - 0.05, -0.42, -0.21, 0, 0.21, 0.42]) { if (Math.abs(c) > 0.47) continue; if (obs.some((q) => !q.used && q.act === 'a' && q.fin !== false && Math.abs(q.al - o.al) < 0.32 && Math.abs(q.phi - c) < q.hw + HW + 0.015)) continue; if (best === null || Math.abs(c - G.phi) < Math.abs(best - G.phi)) best = c; } if (best !== null && goal == null) tgt = best; if (tt < 0.1 && o.hi < 1.15) act = 'jump'; }
      break;
    }
  }
  if (re) G.stay = tgt; if (act === 'jump') jump(); if (act === 'duck' && G.duck < 0.15) duck();
  if (G.mod.lanes) G.raw = tgt; else G.phi += M.clamp((tgt - G.phi) * (re ? 9 : W.cur?.id === 'slipper' ? 7 : 5), re ? -2.2 : -1.3, re ? 2.2 : 1.3) * dt;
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
  // миры и розыгрыш
  if (G.state !== 'play') W.update(dt);
  if (rally.live) { if (G.state === 'play' && G.sw < 0 && rally.toHit < SWING && rally.toHit > 0) swingStart(); rally.update(dt, onRally); }
  else { if (G.state === 'die' || G.state === 'over') { G.coast *= Math.exp(-dt * 0.9); const lim = rally.t < rally.tb ? rally.tb - 0.35 : rally.T - 0.3; rally.t = Math.min(lim, rally.t + dt * G.coast); } rally.update(dt, onRally); if (G.state === 'menu' || G.state === 'serve') rally.pos.y += Math.sin(t * 1.1) * 3; }
  racketAnim(dt); if (W.cur?.path && (G.state === 'play' || G.state === 'die')) W.cur.path(rally.pos, rally.vel, dt * (G.state === 'die' ? 0.3 : 1));
  audio.tick(); audio.loopTick(); gfx.tickLook(dt); room.update(dt, gfx.cam.aspect, t); G.stat = Math.max(0, G.stat - dt * 2.6); { const C = gfx.compM.uniforms; C.uStatic.value = G.stat; C.uMode.value = G.tvm || 0; C.uTV.value = G.tvk || 0; C.uMir.value = G.tvx || 0; }
  G.sqV += ((1 - G.sq) * 520 - G.sqV * 17) * dt; G.sq = M.clamp(G.sq + G.sqV * dt, 0.74, 1.14); if (Math.abs(1 - G.sq) < 0.001 && Math.abs(G.sqV) < 0.01) G.sq = 1; ball.u.uSq.value = G.sq;
  // мяч
  G.psi += (G.psiT - G.psi) * (1 - Math.exp(-dt * 4)); frameQ.setFromAxisAngle(YA, G.psi); axis.set(1, 0, 0).applyQuaternion(frameQ);
  const rock = G.state === 'menu' ? Math.cos(t * 0.8) * 0.02 : 0; const sp0 = G.mod?.spin ?? 1; ball.rotate(axis, -G.om * dt * sp0 - rock * dt);
  if (G.tumble > 0.05) { ball.rotate(G.tumbleAx, G.tumble * dt, false); G.tumble *= Math.exp(-dt * 3.4); }
  // таракан
  const o = roach.obj;
  if (G.state !== 'die') { place(o, 0, G.phi, G.h - 0.02); const y = M.clamp(G.vis * 0.5, -0.6, 0.6); roach.pivot.rotation.set(0, y, M.clamp(-G.vis * 0.24, -0.34, 0.34) - (G.wind || 0) * 0.35 * (G.air ? 0 : -1) * 0.6); }
  if (G.state === 'play') o.visible = !(G.hurtT > 0 && G.hurtT < 2.0 && Math.sin(t * 40) > 0.35); arrowM.visible = arrowM.on > 0; arrowM.on -= dt;
  let near = null; for (const x of obs) if (!x.used && x.kind !== 'crumb' && x.al > 0.17 && x.al < 1.2 && (!near || x.al < near.al)) near = x;
  if (near) look.set(M.clamp((near.phi - G.phi) * 2.2, -0.9, 0.9), -0.5); else look.set(M.clamp(G.vis * 0.8, -0.8, 0.8) + Math.sin(t * 0.9) * 0.3, 0.1);
  roach.update(dt, { wind: (G.wind || 0) / 0.19, vx: G.vis * 1.5, vy: G.air ? G.vy : 0, speed: (G.state === 'play' || G.state === 'die' ? 0.75 + G.om * 0.5 : 0) * (G.mod?.blow ?? 1), look });
  o.updateMatrixWorld(true);
  // следы ног
  const fu = ball.u.uFoot.value; ['footL', 'footR'].forEach((n, i) => { roach.b[n].getWorldPosition(footP[i]); const l = footP[i].length(), k = G.state === 'die' || G.geo !== 'ball' ? (G.geo === 'ball' || G.state === 'die' ? 0 : footP[i].y < R + 0.24 ? 0.75 : 0) : M.clamp(1 - (l - R - 0.13) / 0.14, 0, 1); fu[i].set(footP[i].x / l, footP[i].y / l, footP[i].z / l, k); if (k > 0.7 && !(G.fk?.[i] > 0.7) && G.state === 'play' && G.om > 0.5) { audio.step(i); footFx(footP[i]); } (G.fk ||= [0, 0])[i] = k; });
  // препятствия
  const pr = ball.u.uPress.value; let pi = 0, ci = 0;
  for (const x of obs) {
    if (x.kind === 'crumb') { if (!x.gone && ci < 40) { place(dummy, x.al, x.phi, x.h + Math.sin(t * 4 + x.seed) * 0.05, M.clamp((2.25 - x.al) * 6, 0, 1) * 1.1); dummy.rotateY(t * 2.6 + x.seed); dummy.updateMatrix(); props.crumbs.setMatrixAt(ci++, dummy.matrix); } continue; }
    place(x.m, x.al, x.phi, x.act === 'd' ? 0 : -0.03 + (x.vh || 0), x.s * M.clamp((2.36 - x.al) * 8, 0.01, 1)); x.m.userData.anim?.(t, x);
    if (pi < PRESS && G.geo === 'ball' && !(x.vh > 0.3) && x.lo < 1 && x.al < 2.2) { const p = x.m.position, l = p.length(); pr[pi++].set(p.x / l, p.y / l, p.z / l, x.kind === 'twig' ? 0.08 : x.hw * 1.15); }
    if (x.kind === 'fly' && x.al < 1.5 && !x.bz) { x.bz = true; audio.buzz(); }
  }
  for (; pi < PRESS; pi++) pr[pi].w = 0;
  props.crumbs.count = ci; props.crumbs.instanceMatrix.needsUpdate = true;
  for (const x of obs) if ((x.al < GONE || x.gone) && x.m) { props.free(x.m); x.m = null; } obs = obs.filter((x) => x.al >= GONE && !x.gone);
  // камера
  camera(dt);
  // свет для материалов
  lights(); const vi = gfx.cam.matrixWorldInverse;
  const sp = gfx.volU.uSph.value, far = G.state === 'die' ? 0.01 : 1; roach.b.head.getWorldPosition(_v); sp[1].set(_v.x, _v.y, _v.z, 0.40 * far); roach.b.spine.getWorldPosition(_v); sp[2].set(_v.x, _v.y, _v.z, 0.48 * far); sp[0].w = G.geo === 'ball' ? R + 0.05 : 0.01;
  skins.update(dt, t, frameQ, vi, G.sq); bubbleM.visible = G.bub > 0; if (G.bub > 0) { bubbleM.position.copy(o.position).addScaledVector(YA, 1.25); const q = 1 + Math.sin(t * 6) * 0.04; bubbleM.scale.set(q * 1.75, 1.75 / q * 1.05, 1.75); }
  for (const m of marks) if (m.visible) { m.k = Math.min(1, m.k + dt * 3); place(m, 0, m.phi, 0.12, (0.9 + 0.12 * Math.sin(t * 9)) * (m.sz || 1)); m.material.opacity = m.k * (0.6 + 0.3 * Math.sin(t * 12)); }
  const fl = 0.10 + G.om * 0.13; gfx.skyU.uScroll.value.x += dt * fl * 0.35 * (1 + (G.wind || 0)); gfx.skyU.uScroll.value.y += dt * fl * 0.12; gfx.volU.uDrift.value.addScalar(dt * (0.18 + G.om * 0.3));
  ball.update(axis, M.clamp((G.om - 0.12) * 0.52 + G.tumble * 0.05, 0, 0.95), t);
  streams.mesh.visible = G.state !== 'menu' && G.geo !== 'drum' && (G.mod?.blow ?? 1) > 0.5; streams.tint(W?.cur?.id === 'dog' && !W.cur.in ? 'court' : W?.cur?.id); streams.update(dt, G.state === 'serve' ? 0 : G.om * 1.35, (G.wind || 0) / 0.21, roach.obj.position); fx.update(dt);
  audio.wind(G.paused || G.state === 'menu' ? 0 : G.om * 1.3, Math.abs(G.wind || 0));
  G.flash = Math.max(0, G.flash - dt * 3.2); const C = gfx.compM.uniforms; C.uFlash.value = G.flash * G.flash; C.uSpeed.value = M.clamp((G.om - 1.05) * 0.8, 0, 1) + G.shake;
  gfx.shutter = 0.024 / Math.max(dt, 0.0015); if (gfx.bg === spaceBg) spaceBg.update(dt, gfx.cam, t); else if (gfx.bg === credBg) credBg.update(dt, gfx.cam, W.cred || 0); else if (gfx.bg instanceof CanvasBg) gfx.bg.update(dt, gfx.cam, t); else if (gfx.bg) gfx.court.update(dt, gfx.cam, rally.pos, rally.yaw + Math.atan2(rally.vel.x * Math.cos(rally.yaw), Math.abs(rally.vel.z)), t);
  const side = Math.sign((G.edgeV != null ? -G.edgeV : G.phi) || 1), e = G.state === 'play' ? G.edge || 0 : 0; C.uEdge.value.set(side < 0 ? e : 0, side > 0 ? e : 0); C.uSat.value = 1;
}

function lights() { const vi = gfx.cam.matrixWorldInverse; roachU.uSunV.value.copy(SUN).transformDirection(vi); roachU.uUpV.value.set(0, 1, 0).transformDirection(vi); roachU.uSunC.value.copy(gfx.sun.color).multiplyScalar(gfx.sun.intensity / Math.PI); }
function camera(dt) {
  const c = gfx.cam, asp = c.aspect, menu = G.state === 'menu', over = G.state === 'over', on = G.state === 'play', wide = asp >= 1;
  const D0 = 17, el = 0.30, half = Math.max(3.28 / asp, wide ? 6.0 : 5.6);
  camK += ((menu ? 1 : over ? 2 : 0) - camK) * (1 - Math.exp(-dt * 3.5));
  const k1 = Math.max(0, 1 - Math.abs(camK - 1)), k2 = Math.max(0, camK - 1), low = asp > 0.75 ? 0.25 : 1;
  // камера дышит: то отъезжает и показывает корт, то наезжает на таракана
  const want = on ? 0.115 * Math.sin(t * 0.47) + 0.06 * Math.sin(t * 1.13 + 1) + (G.peekT > 0 ? 0.30 : 0) + (rally.toBounce < 0.9 ? 0.16 : 0) + (G.edge || 0) * -0.10 + (G.mod?.zoom || 0) : G.state === 'serve' ? 0.22 : menu ? -0.04 : 0;
  G.zoomS = (G.zoomS || 0) + (want - (G.zoomS || 0)) * (1 - Math.exp(-dt * 2.6)); G.zoomK = Math.max(0, (G.zoomK || 0) - dt * 0.55);
  const zoom = 1 + G.zoomS + G.zoomK * (0.5 + 0.5 * Math.sin(G.zoomK * 20)) * 0.8, D = D0 * zoom;
  G.camX = (G.camX || 0) + ((on || G.state === 'die' ? 3.3 * Math.sin(G.phi || 0) * (wide ? 0.5 : 1) : 0) - (G.camX || 0)) * (1 - Math.exp(-dt * 7));
  const cx = G.camX + (wide ? -(k1 * 0.40 + k2 * 0.42) * half * Math.min(asp, 1.8) : 0), cy = R + (wide ? 0.2 : 0.45) + k1 * (1.75 * low) - k2 * 1.5 * low + G.zoomS * 1.2;
  c.fov = 2 * Math.atan(half / D0) * M.RAD2DEG; c.updateProjectionMatrix();
  G.shake = Math.max(0, G.shake - dt * 1.9); const s = G.shake * G.shake * 0.6, lag = rally.live ? M.clamp(-rally.vel.y * 0.0052, -1.3, 1.5) : 0; G.camLag += (lag - G.camLag) * (1 - Math.exp(-dt * 5));
  const turn = rally.turnT >= 0 ? Math.sin(Math.min(1, rally.turnT) * Math.PI) : 0, az = Math.sin(t * 0.31) * 0.07 + (G.phi || 0) * 0.08, e = el + Math.sin(t * 0.23 + 2) * 0.025;
  c.position.set(cx + Math.sin(az) * Math.cos(e) * D, cy + Math.sin(e) * D + G.camLag, Math.cos(az) * Math.cos(e) * D); c.lookAt(cx, cy + G.camLag * 0.25, 0);
  c.position.x += M.randFloatSpread(2) * s; c.position.y += M.randFloatSpread(2) * s; c.rotateZ(M.randFloatSpread(1) * s * 0.06 - (G.vis || 0) * 0.012 + turn * 0.16 + Math.sin(t * 0.37) * 0.018 + W.roll); if (W.roll) { const k = Math.sin(W.roll * 0.5) ** 2; c.position.y += k * 0.9; c.translateY(k * -1.5); } c.updateMatrixWorld();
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
  $('play').onclick = () => start(); $('again').onclick = () => start(G.world); $('home').onclick = toMenu; $('ws').innerHTML = W.worlds.slice(1).map((w) => `<button data-w="${w}">${W.S[w].name}</button>`).join(''); $('ws').onclick = (e) => { const w = e.target.dataset?.w; if (w) start(w); }; $('bp').onclick = () => setPause(true); $('res').onclick = () => setPause(false);
  const mu = () => { $('mute').textContent = audio.on ? 'Звук: включён' : 'Звук: выключен'; }; audio.on = !store.get('mute', false); mu(); $('mute').onclick = () => { audio.mute(audio.on); store.set('mute', !audio.on); mu(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });
}

// ---------------------------------------------------------------- запуск
function setTier(i) { tier = M.clamp(i, 0, TIERS.length - 1); const q = TIERS[tier]; gfx.setQuality({ ...q, dpr: Math.min(q.dpr, Math.max(1, devicePixelRatio || 1)) * (q.dpr < 1 ? q.dpr : 1) }); ball.setShells(q.shells); dog?.setShells(Math.round(q.shells * 0.62)); streams?.setAmount([1, 0.85, 0.7, 0.55, 0.4][tier]); gfx.resize(innerWidth, innerHeight); }
async function boot() {
  try { gfx = new Gfx($('c')); } catch (e) { $('lp').textContent = 'Этому браузеру не хватает WebGL 2. Обновите браузер или откройте игру в другом.'; return; }
  const [rg, pg, wg, tg, dgl] = await Promise.all([loadGLB(roachGlb), loadGLB(propsGlb), loadGLB(worldsGlb), loadGLB(tvGlb), loadGLB(dogGlb)]); const wgeo = {}; for (const q of [wg, tg]) q.scene.traverse((o) => { if (o.isMesh) wgeo[o.name] = o.geometry; });
  await new Promise((r) => setTimeout(r, 30)); $('lp').textContent = 'Натягиваю сетку, чешу мяч…'; await new Promise((r) => setTimeout(r, 30));
  const mob = matchMedia('(pointer:coarse)').matches;
  ball = new Ball(gfx.r, gfx.sun, TEST ? 512 : mob ? 768 : 1024); gfx.scene.add(ball.group);
  roach = new RoachView(rg); gfx.scene.add(roach.obj); skins = new Skins(ball, wgeo, gfx.noise, gfx.r, TEST && !qs.has('hi') && !window.__HI ? 512 : 1024); gfx.scene.add(skins.root); props = new Props(pg, roach.mats.membrane, wgeo, skins.quillGeo);
  dog = new Dog(dgl, gfx.envs.plain); drum = new DrumSet(wgeo, props.m.foam); floor = new FloorSet(); gfx.scene.add(dog.root, drum.root, floor.root); spaceBg = new SpaceBg(gfx.noise); await document.fonts?.load?.('italic 900 58px Rubik', 'Я').catch(() => {}); credBg = new CreditsBg(CREDIT_LINES);
  bubbleM = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 26), props.m.bubble); bubbleM.renderOrder = 26; bubbleM.visible = false; gfx.scene.add(bubbleM);
  marks = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.86, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.2, 0.5), transparent: true, depthWrite: false, depthTest: false })); m.renderOrder = 9; m.visible = false; m.k = 0; gfx.scene.add(m); return m; });
  for (const k in PAINT) papers[k] = new CanvasBg(PAINT[k]); room = gfx.room = new Room(wgeo, gfx.envs.plain); boss = new Slipper(wgeo); gfx.scene.add(boss.root);
  knife = new THREE.Mesh(wgeo.knife, props.m.metal); knife.castShadow = true; knife.scale.setScalar(1.25); knife.visible = false; gfx.scene.add(knife);
  arrowM = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 0.2) })); arrowM.on = 0; arrowM.visible = false; gfx.scene.add(arrowM);
  W = makeWorlds({ gain, MAXL, onSticker: (phi) => { place(dummy, SPAWN, phi, 0); const p = dummy.position.clone().normalize(); return STICKERS.some((v) => v.clone().applyQuaternion(ball.q).dot(p) > 0.86); }, G, lose, boss, knife, jump, duck, tvMode: (m, k, x) => { G.tvm = m; G.tvk = k; G.tvx = x; }, arrow: (x, tt) => { arrowM.on = 0.05; arrowM.position.set(x * R, R * Math.cos(x) + 3.6 + Math.sin(tt * 9) * 0.3, 0.6); arrowM.rotation.y = tt * 3; },
    dust: (x, big) => { place(dummy, 0, x, 0.1); fx.burst(big ? 22 : 16, 2, dummy.position, 5, { size: 1.0, life: 0.6, color: [0.95, 0.85, 0.7], g: 1 }); if (big) fx.burst(14, 1, dummy.position, 5, { size: 0.6, color: [2, 1.5, 0.4], g: 3, up: 3 }); }, fluff: (p) => fx.burst(2, 2, p, 2.5, { size: 0.9, life: 0.9, color: [1.1, 1.0, 0.9], g: 0.5 }),
    rain: (w) => { fx.emit(3, { x: M.randFloatSpread(9), y: 13, z: M.randFloatSpread(5) }, { x: w * 22, y: -17, z: 0 }, { size: 0.10, life: 0.7, color: [0.5, 0.8, 1.2], g: 6, drag: 0 }); }, rally, SPAWN, spawn, ui: UI, say, hint, bam, show, launch, strike, die, clear: clearObs, skins, dog, drum, floor, gfx, ball, audio, roach, fx, look: (l, now) => gfx.look(l, now || G.state !== 'play'), seen: (id) => { const w = store.get('worlds', {}); w[id] = 1; store.set('worlds', w); },
    bounce: (k) => { roachU.uBounce.value.set(...({ tennis: [0.32, 0.5, 0.06], orange: [0.62, 0.26, 0.03], hedgehog: [0.3, 0.19, 0.1], disco: [0.35, 0.16, 0.55], egg: [0.5, 0.43, 0.32], planet: [0.26, 0.3, 0.14], chick: [0.62, 0.42, 0.04], drum: [0.28, 0.38, 0.5], globe: [0.1, 0.28, 0.55], meatball: [0.35, 0.14, 0.05], toon: [0.3, 0.45, 0.1], flat: [0.08, 0.2, 0.5] }[k] || [0.3, 0.3, 0.3])); gfx.scene.environment = k === 'tennis' ? gfx.envs.green : gfx.envs.plain; },
    setBg: (b) => { if (papers[b]) { gfx.fine(false); gfx.bg = papers[b]; gfx.bg.first = true; return; } gfx.fine(b === 'space' || b === 'credits'); gfx.bg = b === 'space' ? spaceBg : b === 'credits' ? credBg : b === 'court' ? gfx.court : null; if (gfx.bg) gfx.bg.first = true; }, mark: (i, phi, k, bad, sz) => { const m = marks[i]; m.visible = phi !== null; m.sz = sz || 1; m.material.color.setRGB(...(bad === 'aim' ? [2.4, 1.5, 0.15] : bad ? [2.8, 0.15, 0.08] : [1.2, 2.2, 0.5])); if (phi !== null) m.phi = phi; else m.k = 0; }, logHit: (k) => { G.hits = (G.hits || 0) + 1; G.log?.push([+G.time.toFixed(2), k]); },
    shards: () => { for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, u = Math.random(), r = R * 1.02; _v.set(Math.cos(a) * r * Math.sqrt(1 - u * u), u * r, Math.sin(a) * r * Math.sqrt(1 - u * u)); fx.emit(4, _v, { x: _v.x * 1.6, y: 3 + Math.random() * 6, z: _v.z * 1.6 }, { size: 0.9 + Math.random() * 0.9, life: 1.5, color: [0.95, 0.84, 0.68], g: 13, spin: 9, drag: 0.4 }); } },
    foamFx: (one) => { _v.set(M.randFloatSpread(7), R + 1 + Math.random() * 7, -4 - Math.random() * 6 + (one ? 0 : 5)); fx.emit(2, _v, { x: M.randFloatSpread(1), y: 0.6, z: 1.5 }, { size: 0.5 + Math.random() * 1.1, life: 1.8, color: [1.1, 1.2, 1.3], g: -0.3 }); },
    fire: () => { const a = M.randFloatSpread(2.2), r = R * 1.02; fx.emit(2, { x: Math.sin(a) * r, y: Math.cos(a) * r * 0.9 - 0.6, z: 2 - Math.random() * 3 }, { x: Math.sin(a) * 2, y: 7 + Math.random() * 5, z: -4 }, { size: 1.4, life: 0.5, color: [2.6, 0.85, 0.12], g: -3 }); } }); gfx.scene.add(props.crumbs); streams = new Streams(gfx.scene, gfx.noise); fx = new Fx(gfx.scene); racket = makeRacket(); gfx.scene.add(racket);
  roach.onDrip = (b) => { if (G.state === 'menu') return; b.getWorldPosition(_v); fx.emit(3, _v, { x: M.randFloatSpread(1.4), y: 1.6 + Math.random(), z: -5 }, { size: 0.12, life: 0.6, color: [0.6, 0.85, 1.1], g: 5 }); };
  Object.assign(G, { W, skins, dog, gfx, ball, roach, props, rally, psi: 0.12, psiT: 0.12, spawn, start, doJump: jump, doDuck: duck, step, die, setTier, THREE, getObs: () => obs, render: () => gfx.render(t), lights, clear() { for (const o of obs) if (o.m) props.free(o.m); obs = []; } });
  // видеопамять отобрали (бывает на слабых телефонах) — сохраняем результат и перезапускаемся с настройками полегче
  $('c').addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (G.lostGL) return; G.lostGL = true; if (G.ranked && G.dist > store.get('best', 0)) store.set('best', Math.floor(G.dist)); store.set('light', Math.min(TIERS.length - 1, tier + 1)); show('lost', true); setTimeout(() => location.reload(), 1800); });
  toMenu(); bindInput(); setTier(TEST ? +(qs.get('tier') ?? 1) : Math.max(mob ? 1 : 0, store.get('light', 0)));
  addEventListener('resize', () => gfx.resize(innerWidth, innerHeight));
  // прогрев шейдеров: показываем всё по разу, чтобы не дёргалось в забеге
  const warm = Object.keys(KIND).filter((k) => k !== 'crumb').map((k) => { const m = props.make(k); m.userData.init?.({ ch: 'Я', seed: 0, vh: 0 }); place(m, 0.5, 0, 0); gfx.scene.add(m); return m; }); racket.visible = true; props.crumbs.count = 1; 
  room.k = 0.6; room.update(0.016, gfx.cam.aspect, 0); gfx.render(0); room.k = 0; boss.root.visible = knife.visible = arrowM.visible = true; for (const n of ['toon', 'globe', 'meatball', 'orange', 'hedgehog', 'disco', 'egg', 'planet', 'chick', 'tennis']) { skins.set(n); dog.root.visible = drum.root.visible = floor.root.visible = n === 'orange'; bubbleM.visible = marks[0].visible = true; gfx.render(0); } boss.root.visible = knife.visible = arrowM.visible = false; for (const b of [spaceBg, credBg, papers.home, gfx.court]) { gfx.bg = b; gfx.render(0); } dog.root.visible = drum.root.visible = floor.root.visible = bubbleM.visible = marks[0].visible = false; step(0.016); gfx.render(0.016); warm.forEach((m) => props.free(m)); racket.visible = false;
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
