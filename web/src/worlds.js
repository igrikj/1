// Сценарий путешествия: миры, подлянки между ними, порядок и правила.
// Мир — это набор: на чём бежим (geo + skin), что вокруг (bg + set), свет (look), поправки к правилам (mod) и свои препятствия.
import * as THREE from 'three';
import { R } from './ball.js';
// Каналы телевизора: mode — обработка кадра (1 немое кино, 2 пиксели, 5 помехи), остальное — как у миров.

export const LOOKS = {
  day:   { sun: [1.0, 0.91, 0.76], si: 3.9, env: 0.5, vc: [1.0, 0.90, 0.68], vk: 1.0, blur: 0.0125 },
  disco: { sun: [0.85, 0.72, 1.0], si: 2.9, env: 0.42, vc: [0.9, 0.4, 1.0], vk: 1.5, blur: 0.0125 },
  void:  { sun: [1.0, 0.95, 0.85], si: 4.0, env: 0.22, vc: [0.75, 0.8, 1.0], vk: 0.55, blur: 0.0022 },
  mouth: { sun: [1.0, 0.86, 0.76], si: 3.7, env: 0.5, vc: [1.0, 0.72, 0.6], vk: 0.35, blur: 0.0125 },
  drum:  { sun: [0.92, 0.96, 1.0], si: 3.6, env: 0.85, vc: [0.75, 0.92, 1.0], vk: 0.35, blur: 0.01 },
  studio: { sun: [1.0, 0.95, 0.86], si: 4.1, env: 0.65, vc: [1.0, 0.92, 0.8], vk: 0.30, blur: 0.0075 },
  home:  { sun: [1.0, 0.82, 0.56], si: 4.0, env: 0.38, vc: [1.0, 0.72, 0.40], vk: 0.85, blur: 0.0100 },
  space: { sun: [1.0, 0.97, 0.9], si: 4.6, env: 0.24, vc: [0.5, 0.65, 1.0], vk: 0.10, blur: 0.0022 },
};
const T_DOG = 2.3;                                  // сколько собака летит к мячу
const MOD = { jt: 0.76, jh: 1.42, slip: 0, drift: 1, wind: true, speed: 1, spin: 1, edge: true, zoom: 0, run: 1, blow: 1, lanes: 0 };
const CREDITS = [['ТАРАКАН НА МЯЧЕ', 1], ['', 0], ['в главной роли', 0], ['ТАРАКАН', 1], ['дублёр таракана', 0], ['ДРУГОЙ ТАРАКАН', 1], ['мяч', 0], ['№ 7 ИЗ КОРОБКИ', 1], ['ворс расчёсан', 0], ['ВРУЧНУЮ', 1], ['крошки', 0], ['ИЗ-ПОД ДИВАНА', 1], ['ни одна муха', 0], ['НЕ ПОСТРАДАЛА', 1], ['(почти)', 0], ['', 0], ['а почему ты', 0], ['ЕЩЁ БЕЖИШЬ?', 1], ['', 0], ['всё уже закончилось', 0], ['ИДИ ДОМОЙ', 1], ['', 0], ['погоди-ка...', 0], ['ЭТО ЧТО, СОБАКА?', 1]];
export const CREDIT_LINES = CREDITS;

export function makeWorlds(A) {
  const { G, rally } = A, M = THREE.MathUtils, rnd = Math.random, pick = (a) => a[(rnd() * a.length) | 0], shuf = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const W = { cur: null, t: 0, leg: 0, lap: 0, queue: [], tweens: [], roll: 0, rollT: 0, drift: 0 };
  const put = (k, phi, da = 0, h = 0, x = {}) => A.spawn(k, phi / 0.70, da / 0.667, h, x);          // углы в радианах большого мяча
  const crumbs = (phi, n, da = 0, h = null, dp = 0, step = 0.127) => { for (let i = 0; i < n; i++) put('crumb', phi + dp * i, da + i * step, h === null ? 0.32 : typeof h === 'function' ? h((i + 0.5) / n) : h); };
  const arc = (k) => (u) => 0.4 + Math.sin(u * Math.PI) * k, rp = (k = 0.42) => M.randFloat(-k, k), other = (p, d = 0.36) => (p > 0 ? p - d : p + d);
  const tween = (T, f, end) => W.tweens.push({ t: 0, T, f, end });
  const path = (y, v, x = 0) => { const s = { z: -1500, y, v, x }; return (p, vel, dt) => { s.z += s.v * dt; if (s.z > 1500) s.z = -1500; p.set(s.x + Math.sin(s.z * 0.002) * 160, typeof s.y === 'function' ? s.y() : s.y, s.z); vel.set(0, 0, s.v); }; };
  const near = (ta, te, a, b) => ta > te - a && ta < te + b;

  // -------------------------------------------------------------- миры
  const S = {
    court: { num: 1, name: 'Корт', rally: true, legs: 2, look: 'day', skin: 'tennis',
      enter() { this.broke = false; }, update() { if (!this.broke && rally.live && W.leg === (W.lap ? 0 : 1) && rally.t > 1.7 && (W.lap === 0 || rnd() < 0.006)) { this.broke = true; hudBreak(); } } },

    orange: { num: 2, name: 'Это не мяч', rally: true, legs: 1, look: 'day', skin: 'orange', juice: [1.0, 0.45, 0.03],
      pattern(d) { const r = rnd(), a = rp();
        if (r < 0.30 && !A.onSticker(a)) { put('jet', a); crumbs(a, 6, -0.42, arc(2.5), 0, 0.15); return 1.15; }
        if (r < 0.52) { put('seed', a); put('seed', other(a), 0.1); return 0.95; }
        if (r < 0.72) { const p = rp(0.2); put('twig', p, 0, 0, { s: 1.05 }); crumbs(p, 5, -0.18, arc(1.15)); return 1.05; }
        if (r < 0.88) { const p = rp(0.3); put('fly', p); put('fly', other(p, 0.3), 0.04); crumbs(p, 5, -0.14); return 1.1; }
        crumbs(rp(0.3), 8, 0, null, pick([1, -1]) * 0.04); return 1.0; } },

    hedgehog: { name: 'И это не мяч', rally: true, legs: 1, look: 'day', skin: 'hedgehog',
      pattern(d) { const r = rnd();
        if (r < 0.55) { const k = [-0.4, 0, 0.4], safe = this.a = M.clamp((this.a ?? 1) + pick([-1, 0, 1]), 0, 2); k.forEach((p, i) => put('spikes', p, 0, 0, { fin: i !== safe, ph: i })); crumbs(k[safe], 4, -0.1); A.hint('spikes', 'Иголки! Беги где легли'); return 1.15; }
        const a = rp(); put(pick(['apple', 'mushroom']), a); if (rnd() < 0.6) put(pick(['apple', 'mushroom']), other(a), 0.12); else crumbs(other(a), 4); return 0.95; } },

    disco: { name: 'Да вы издеваетесь', rally: true, legs: 1, look: 'disco', skin: 'disco', mod: { slip: 1, drift: 0.7 },
      enter() { A.audio.beat(true); A.gfx.court.u.uDisco.value = 1; A.hint('disco', 'Скользко! Красное бьёт током'); }, leave() { A.audio.beat(false); A.gfx.court.u.uDisco.value = 0; },
      pattern(d) { if (rnd() < 0.75) { const s = [-0.42, -0.14, 0.14, 0.42], a = this.a = M.clamp((this.a ?? 1) + pick([-1, 0, 1]), 0, 2); s.forEach((p, i) => put('tile', p, 0, 0, { fin: i !== a && i !== a + 1, ph: i })); crumbs((s[a] + s[a + 1]) / 2, 4, -0.1); return 1.1; } const p = rp(0.3); crumbs(p, 7, 0, arc(1.2)); return 0.8; } },

    credits: { time: 17, look: 'void', skin: 'tennis', bg: 'credits', mod: { wind: false, drift: 0.5, speed: 0.78 },
      enter() { A.show('hud', false); A.ui.fin(1); A.audio.sad(); this.st = 0; this.jk = this.first = false; G.gap = 9; A.roach.face = 'scream'; G.faceT = 2.4; },
      leave() { A.ui.fin(0); },
      // круг света сжался на таракане — через полторы секунды выясняется, что это шутка; тап открывает сразу
      jump() { if (this.st === 0 && W.t > 0.8) { W.t = Math.max(W.t, 2.7); return true; } return false; },
      update() { if (this.st === 0) { A.ui.iris(); if (W.t > 1.55 && !this.jk) { this.jk = true; A.ui.joke(); A.audio.pop(); A.roach.face = 'happy'; G.faceT = 1.6; } }
        if (this.st === 0 && W.t > 2.7) { this.st = 1; G.shake = 0.4; A.audio.whoosh(); A.ui.fin(2); A.show('hud', true); G.gap = 9; A.audio.court(); }
        // сначала экран полностью открывается, потом падает первое слово — оно никого не ранит
        if (this.st === 1 && W.t > 3.5 && !this.first) { this.first = true; word('КОНЕЦ', A.SPAWN, true); A.say('Прыгай через буквы!'); G.gap = G.om * 1.7; } W.cred = Math.max(0, (W.t - 2.2) / 13); if (this.st === 1 && W.t > 15.8) { this.st = 2; A.audio.bark(); A.say('ГАВ!'); } },
      pattern() { if (rnd() < 0.45) { word(pick(['ТИТРЫ', 'ФИНАЛ', 'СТОП', 'КОНЕЦ', 'УХОДИ', 'ХВАТИТ']), A.SPAWN); return 1.35; } const a = rp(), L = 'АБВГДЖКМНПРСТФХЯ'; put('letter', a, 0, 0, { ch: pick(L), fall: true, face: rp(0.5) }); put('letter', other(a), 0.1, 0, { ch: pick(L), fall: true, face: rp(0.5) }); crumbs(rp(), 4, 0.25); return 0.95; } },

    dog: { num: 3, name: 'Пасть собаки', time: 24, look: 'mouth', skin: 'tennis', set: 'dog', mod: { wind: false, drift: 0.8, zoom: 0.24 },
      enter() { this.path = path(() => 95 + Math.abs(Math.sin(W.t * 6)) * 14, 300, 120); this.in = false; this.ch = [7.2, 11.6, 15.8, 19.6].map((t) => ({ t, g: (rnd() * 6) | 0, s: 0 })); this.toss = [9.4, 17.7]; this.open = 0.8; A.dog.approach(0.016, 0, 0); A.roach.play('peek', 0.1, { once: true }); A.roach.face = 'scream'; G.peekT = 1.2; G.gap = 9; A.audio.bark(); },
      update(dt) {
        const D = A.dog, t = W.t; let op = 0.34 + Math.sin(t * 6) * 0.012, gap = -1;
        if (t < T_DOG) { this.open = 0.60; D.approach(dt, t, t / T_DOG); return; }
        if (!this.in) { this.in = true; D.root.position.set(0, 0, 0); D.root.rotation.set(0, 0, 0); G.shake = 0.9; A.bam('ХВАТЬ!'); A.audio.chomp(); G.gap = G.om * 0.7; W.title(this); A.launch(0.8, 1.5); }
        for (const c of this.ch) { const u = t - c.t; if (u > -1.7 && u < 0.7) { const cx = (c.g - 2.5) * 0.86 / R; gap = c.g; G.goal = u < 0.1 ? cx : null;
            if (!c.s) { c.s = 1; A.say('Клац! Беги в щербину'); crumbs(cx, 5, Math.max(0, G.om * 1.15) - A.SPAWN); A.audio.growl(); }
            A.mark(0, u < 0 ? cx : null, Math.min(1, (u + 1.7) * 2)); op = u < -0.12 ? M.lerp(0.34, 0.25, M.smoothstep(u, -1.7, -0.2)) + Math.sin(t * 40) * 0.004 : u < 0 ? M.lerp(0.25, 0.012, (u + 0.12) / 0.12) : u < 0.2 ? 0.012 : M.lerp(0.012, 0.34, Math.min(1, (u - 0.2) / 0.4));
            if (u >= 0 && c.s === 1) { c.s = 2; A.mark(0, null); G.goal = null; G.shake = 0.7; A.audio.chomp(); if (Math.abs(G.phi - cx) > 0.175) { A.lose('chomp'); } else { A.gain(3); A.roach.face = 'happy'; G.faceT = 0.8; } } } }
        this.open += (op - this.open) * (op < 0.03 ? 1 : 1 - Math.exp(-dt * 30)); D.update(dt, t, this.open, gap);
        if (this.toss.length && t > this.toss[0]) { this.toss.shift(); A.launch(0.95, 2.1); G.shake = 0.35; A.audio.slurp(); }
      },
      leave() { G.goal = null; A.mark(0, null); const D = A.dog; A.audio.spit(); D.root.visible = true; D.t = W.t; tween(1.7, (k) => { D.root.visible = true; D.retreat(0.016, D.t + k * 1.7, k); }, () => { D.root.visible = false; }); },
      blocked(ta) { return this.ch.some((c) => near(ta, c.t - W.t, 1.0, 0.6)) || this.toss.some((t) => near(ta, t - W.t, 0.3, 1.1)) || W.t + ta < T_DOG + 1.25; },
      pattern(d) { const r = rnd(), a = rp();
        if (r < 0.32) { put('bone', rp(0.2)); crumbs(rp(0.2), 5, -0.18, arc(1.15)); return 1.05; }
        if (r < 0.62) { put('flea', a, 0, 0, { ph: rnd() * 6 }); if (rnd() < 0.5) put('flea', other(a), 0.18, 0, { ph: rnd() * 6 }); A.hint('flea', 'Блохи скачут!'); return 1.0; }
        if (r < 0.8) { put('water', a); crumbs(a, 4, 0.2); return 0.85; } put('gum', a); crumbs(other(a), 4); return 0.85; } },

    egg: { name: 'Яйцо?!', time: 18, look: 'day', skin: 'egg', mod: { drift: 1.1 },
      enter() { this.path = path(() => (this.h ? 8 + Math.abs(Math.sin(W.t * 3.8)) * 9 : 190 + Math.sin(W.t) * 30), 420, -60); this.h = false; this.cr = 0; G.gap = G.om * 0.6; },
      update(dt) {
        if (!this.h) { this.cr = Math.max(this.cr, W.t / 8.6 * 1.0); A.skins.U.uCrack.value += (Math.min(1, this.cr) - A.skins.U.uCrack.value) * Math.min(1, dt * 6);
          if (W.t > 8.6) { this.h = true; A.clear(); A.skins.set('chick'); A.bounce('chick'); A.bam('ЧИК!'); A.audio.crack(); A.audio.chick(); G.shake = 0.8; G.flash = 0.5; A.launch(0.9, 2.2); A.shards(); W.sub('Цып-цып', 'Держи равновесие'); Object.assign(G.mod, { spin: 0, wind: false, drift: 0.6 }); G.gap = G.om * 0.3; } }
        else { const k = W.t - 8.6; W.drift = Math.sin(k * 1.9) * (0.24 + 0.022 * k) + Math.sin(k * 3.8) * 0.06; if (((k * 1.21) | 0) !== this.st) { this.st = (k * 1.21) | 0; A.audio.chick(); } } },
      land() { this.cr += 0.13; if (!this.h) A.audio.crack(); },
      blocked(ta) { return !this.h && ta + W.t > 7.9; },
      pattern(d) { if (this.h) { crumbs(rp(0.34), 6, 0, null, rp(0.05)); return 0.75; } const r = rnd(), a = rp(); if (r < 0.4) { put('pebble', a); put('pebble', other(a), 0.1); return 1; } if (r < 0.7) { put('twig', rp(0.2), 0, 0, { s: 1.05 }); return 1.05; } put('bug', a); crumbs(other(a), 4); return 1; } },

    wash: { num: 4, name: 'В стирку', time: 24.5, look: 'drum', skin: 'tennis', geo: 'drum', set: 'drum', bg: null, mod: { wind: false, drift: 0.5, edge: false, zoom: 0.06 },
      enter() { this.fl = [6.8, 12.6, 18.6]; this.up = false; G.gap = G.om * 0.7; A.audio.hum(true); for (let i = 0; i < 40; i++) A.foamFx(); },
      update(dt) { const t = W.t; A.drum.update(dt, G.om * dt * R, t); const z = -15 + Math.sin(t * 0.8) * 3, a = z / 44; A.ball.u.uPos.value.set(Math.sin(t * 0.63) * 3.4, R + 44 - 44 * Math.cos(a) + R - 0.1, z); if (rnd() < dt * 9) A.foamFx(true);
        if (this.fl.length && t > this.fl[0]) { this.fl.shift(); this.up = !this.up; W.rollT = this.up ? Math.PI : 0; A.say(this.up ? 'ОТЖИМ! Вверх ногами' : 'Обратно!'); A.launch(1.15, 2.7, 'flip'); G.shake = 0.6; A.audio.spinUp(); } },
      leave() { W.rollT = 0; A.audio.hum(false); A.ball.u.uPos.value.set(0, 0, 0); },
      blocked(ta) { return this.fl.some((t) => near(ta, t - W.t, 0.35, 1.45)); },
      pattern(d) { const r = rnd(), a = rp();
        if (r < 0.24) { put('sock', a); if (rnd() < 0.5) put('sock', other(a, 0.5), 0.08); return 1.0; }
        if (r < 0.46) { put('rib', 0); crumbs(rp(0.2), 5, -0.18, arc(1.15)); return 1.1; }
        if (r < 0.66) { const s = pick([1, -1]); put('button', s * 0.5, 0, 0, { vx: -s * M.randFloat(0.28, 0.42) }); A.hint('button', 'Пуговица катится!'); return 1.0; }
        if (r < 0.82) { put('foam', a); put('foam', other(a, 0.42), 0.06); if (rnd() < 0.5) put('sock', a, 0.32); else crumbs(a, 5, 0.12); return 1.05; }
        put('bubble', a); crumbs(a, 9, 0.2, (u) => 2.6 + Math.sin(u * 9) * 0.3, rp(0.02), 0.16); A.hint('bubble', 'Лови пузырь!'); return 1.5; } },

    dung: { name: 'Теперь твоя очередь', time: 13.5, look: 'day', skin: 'tennis', geo: 'flat', set: 'floor', mod: { wind: false, drift: 0, edge: false, spin: -1 },
      enter() { this.path = path(-R, 70, -260); this.bx = 0.02; G.gap = G.om * 0.9; A.say('Кати мяч! Держись под серединой'); },
      update(dt) { const g = Math.min(1, W.t / 2), d = this.bx - G.phi; this.bx += (d * 0.85 + 0.05 * Math.sin(W.t * 1.3) + 0.03 * Math.sin(W.t * 2.9)) * dt * g; this.bx = M.clamp(this.bx, -0.5, 0.5); G.edgeV = d; const k = Math.sin(W.t * 11) * 0.02; A.ball.u.uPos.value.set(this.bx * R, R * 2 + k, -4.05); A.floor.u.uS.value += G.om * dt * R; G.goal = this.bx + M.clamp(this.bx * 0.5, -0.05, 0.05);
        if (Math.abs(d) > 0.36) { A.lose('rolled'); this.bx = G.phi; } },
      leave() { A.ball.u.uPos.value.set(0, 0, 0); G.goal = null; G.edgeV = null; },
      pattern(d) { const r = rnd(), a = rp(0.4); if (r < 0.4) { put('twig', this.bx + rp(0.1), 0, 0, { s: 1 }); return 1.3; } if (r < 0.65) { put('pebble', this.bx + 0.33); put('pebble', this.bx - 0.33, 0.1); return 1.15; } crumbs(this.bx, 6, 0, null, rp(0.03)); return 1.0; } },

    space: { num: 5, name: 'Слишком сильно', time: 27, look: 'space', skin: 'planet', bg: 'space', mod: { jt: 1.75, jh: 3.0, wind: false, drift: 0.45, zoom: 0.14, run: 0.62, blow: 0.12, speed: 0.84 },
      enter() { G.gap = G.om * 0.9; this.hot = false; A.hint('space', 'Невесомость: прыжок длинный'); A.audio.space(true); },
      update(dt) { const left = this.time - W.t; if (left < 2.6) { if (!this.hot) { this.hot = true; A.say('Падаем домой!'); A.audio.spinUp(); } const h = 1 - left / 2.6; A.skins.U.uHeat.value = h; G.shake = Math.max(G.shake, 0.25 * h); for (let i = 0; i < 3; i++) if (rnd() < h) A.fire(); } },
      leave() { A.audio.space(false); },
      blocked(ta) { return ta + W.t > this.time - 1.6; },
      pattern(d) { const r = rnd(), a = rp();
        if (r < 0.34) { put('crater', a); crumbs(a, 7, -0.42, arc(2.9), 0, 0.16); return 1.5; }
        if (r < 0.62) { put('meteor', a, 0, 0, { fall: true }); if (rnd() < 0.6) put('meteor', other(a), 0.18, 0, { fall: true }); A.hint('meteor', 'Метеориты!'); return 1.2; }
        if (r < 0.84) { put('sat', rp(0.12)); crumbs(rp(0.2), 5, -0.14); A.hint('sat', 'Спутник! Пригнись'); return 1.2; } crumbs(rp(0.3), 9, 0, arc(2.6), rp(0.03), 0.17); return 1.3; } },
  };

  // -------------------------------------------------------------- телевизор
  const CH = {
    silent: { no: 3, name: 'Немое кино', T: 7.4, mode: 1, skin: 'tennis', bg: 'court', look: 'day', mod: { speed: 1.04, run: 1.5 }, song: 'silent',
      sub: ['— Какая прыть!', '— Осторожно, сударь, банан!', '— Ах, торт!', '(драматичная музыка)'],
      pattern() { const r = rnd(), a = rp(); if (r < 0.3) { put('banana', a); put('bomb', other(a), 0.05); return 1.05; } if (r < 0.6) { put('cake', rp(0.25)); crumbs(rp(0.3), 4, 0.1); return 1.15; } if (r < 0.8) { put('bomb', a); put('bomb', other(a), 0.12); return 1.05; } put('twig', rp(0.2), 0, 0, { s: 1.05 }); return 1.1; } },
    pixel: { no: 8, name: '8 бит', T: 7.6, mode: 2, skin: 'toon', bg: 'pixel', look: 'studio', mod: { lanes: 1, wind: false, drift: 0, edge: false }, song: 'pixel', sub: ['Ход конём: только по дорожкам'],
      pattern() { const L = [-0.4, -0.2, 0, 0.2, 0.4], g = (rnd() * 5) | 0, two = rnd() < 0.6 ? (g + pick([1, 4])) % 5 : g; L.forEach((p, i) => { if (i !== g && i !== two) put('block', p); }); crumbs(L[g], 4, 0.08); return 1.15; } },
    weather: { no: 11, name: 'Прогноз погоды', T: 9, skin: 'globe', bg: 'weather', look: 'studio', mod: { edge: true, drift: 0.7, speed: 0.88 }, sub: ['Сегодня ветрено. Местами — очень', 'Грозы бьют туда, где кружок', 'Возможны осадки в виде тараканов'],
      enter(c) { c.w = pick([1, -1]); c.wt = 0.8; }, update(c, t) { G.windC = 9; if (t > c.wt) { c.wt = t + 2.1; c.w = -c.w; G.windT = c.w * 0.18; } if (rnd() < 0.35) A.rain(G.wind); },
      pattern() { const r = rnd(), a = rp(); if (r < 0.55) { put('bolt', a); if (rnd() < 0.4) put('bolt', other(a), 0.12); return 1.1; } if (r < 0.8) { put('cloud', rp(0.2)); crumbs(rp(0.3), 4); return 1.15; } put('water', a); crumbs(other(a), 5); return 0.95; } },
    nosig: { no: 0, name: 'Нет сигнала', T: 4.4, mode: 5, mir: 1, skin: 'tennis', bg: 'court', look: 'day', mod: { wind: false, drift: 0.2 }, sub: ['Приносим извинения. Лево — это право'], pattern() { crumbs(rp(0.36), 7, 0, null, rp(0.05)); return 0.9; } },
    cook: { no: 21, name: 'Кулинарное шоу', T: 11.4, skin: 'meatball', bg: 'kitchen', look: 'studio', mod: { wind: false, drift: 0.8 }, song: 'cook', sub: ['Берём одну большую фрикадельку', 'И шинкуем. Быстро-быстро!', 'Щепотку таракана по вкусу'],
      enter(c) { const s = pick([1, -1]); c.k = [2.8, 7.2].flatMap((t, j) => [0, 1, 2].map((i) => ({ t: t + i * 1.15, x: (j ? -s : s) * (0.36 - i * 0.36), s: 0 }))); }, update(c, t) { knife(c, t); }, leave() { A.knife.visible = false; A.mark(0, null); G.goal = null; },
      blocked: (c, ta, t) => c.k.some((k) => near(ta, k.t - t, 0.55, 0.45)),
      pattern() { const r = rnd(), a = rp(); if (r < 0.5) { put('tomato', a); put('tomato', other(a), 0.1); return 1.0; } if (r < 0.8) { put('pin', 0); crumbs(rp(0.2), 5, -0.18, arc(1.15)); return 1.1; } crumbs(a, 6); return 0.9; } },
    nature: { no: 34, name: 'Дикая природа', T: 8.6, skin: 'tennis', bg: 'nature', look: 'day', mod: {}, sub: ['Перед нами таракан. Прекрасный бегун', 'Глупый, но очень быстрый', 'Его главный враг — тапок', 'Не дышите. Он нас заметил'],
      pattern() { const r = rnd(), a = rp(); if (r < 0.35) { put('bug', a); put('bug', other(a), 0.2); return 1.1; } if (r < 0.6) { put('fly', rp(0.2)); crumbs(rp(0.3), 5); return 1.15; } if (r < 0.8) { put('mushroom', a); put('mushroom', other(a), 0.08); return 1.0; } put('twig', rp(0.2), 0, 0, { s: 1.05 }); return 1.1; } },
  };
  /** Нож шинкует поперёк: метка, потом удар. */
  function knife(c, t) {
    const k = c.k.find((q) => q.s < 2), K = A.knife; if (!k || t < k.t - 1.0) { K.visible = false; A.mark(0, null); G.goal = null; return; }
    const u = t - k.t; K.visible = true; const y = u < -0.12 ? 3.6 + Math.sin(t * 11) * 0.12 : u < 0 ? 3.6 * (-u / 0.12) : Math.min(3.6, u * 13); K.position.set(k.x * R, R * Math.cos(k.x) + y - 0.1, 0.3); K.rotation.set(0.05, 0.30, -k.x * 0.8); A.mark(0, u < 0.05 ? k.x : null, 1, true); G.goal = u < 0.1 ? (k.x > 0.1 ? k.x - 0.36 : k.x < -0.1 ? k.x + 0.36 : (G.phi > 0 ? 0.36 : -0.36)) : null;
    if (u >= 0 && k.s === 0) { k.s = 1; G.shake = Math.max(G.shake, 0.5); G.sqV = -3; A.audio.chop(); if (Math.abs(G.phi - k.x) < 0.15) A.lose('knife'); } if (u > 0.22) k.s = 2;
  }
  S.tv = { num: 6, name: 'Телевизор', look: 'day', skin: 'tennis',
    enter() { this.path = (p, v) => { const a = W.t * 0.8; p.set(Math.sin(a * 0.5) * 50, 105 + Math.sin(a) * 25, Math.sin(a) * 260); v.set(0, 0, Math.cos(a) * 208); }; this.list = W.lap === 0 ? ['silent', 'pixel', 'weather', 'nosig', 'cook'] : shuf(['silent', 'pixel', 'weather', 'cook', 'nature', 'nosig']).slice(0, 4); this.i = -1; this.c = null; this.ph = 0; this.fast = W.lap > 0 || W.solo; W.hold = false; G.gap = 9; if (!W.solo) A.ui.title(W.lap ? '' : '', 'Снова корт?'); this.T0 = W.solo ? 0.9 : this.fast ? 1.6 : 2.8; },
    update(dt) {
      const t = W.t, R0 = A.gfx.room, t0 = this.T0;
      if (this.ph === 0) {                                                         // камера отъезжает: игру, оказывается, смотрят
        R0.k = M.clamp((t - t0) / 1.9, 0, 1); if (t > t0) { W.hold = true; A.show('hud', false); } if (this.b === undefined) this.b = 0;
        if (t > t0 + 1.7 && this.b < 1) { this.b = 1; A.ui.say2('Опять этот теннис...'); if (!W.solo) W.title(this); } if (t > t0 + 3.5 && this.b < 2) { this.b = 2; A.ui.say2('Что там ещё показывают?'); }
        if (t > t0 + 4.9) { this.ph = 1; this.b = undefined; R0.press = 1; A.audio.click(); this.next(); this.back = 0; } return; }
      if (this.ph === 1) {
        this.back = Math.min(1, (this.back || 0) + dt / 1.1); R0.k = 1 - this.back; if (this.back > 0.55 && W.hold) { W.hold = false; A.show('hud', true); A.ui.osd(this.c.d.no, this.c.d.name); A.ui.say2(''); G.gap = G.om * 0.25; }
        const c = this.c; c.t += dt; c.d.update?.(c, c.t); const n = c.d.sub; if (n && c.t > 0.7) { const i = Math.min(n.length - 1, ((c.t - 0.7) / 2.4) | 0); if (i !== c.si) { c.si = i; A.ui.sub(n[i]); } }
        if (c.t > c.d.T + (this.i === 0 ? 0.8 : 0)) { if (this.i < this.list.length - 1) { A.audio.click(); this.next(); } else { this.off(); A.ui.osd(null); this.ph = 2; this.pt = 0; A.clear(); A.audio.static(0.3); G.stat = 1; } } return; }
      this.pt += dt; const u = this.pt; R0.k = M.clamp(u / 1.1, 0, 1); W.hold = true; if (u > 0.3) A.show('hud', false);                             // зритель заметил таракана
      const B = [[1.0, 'Погоди-ка...'], [2.2, 'Это что... ТАРАКАН?!'], [3.7, 'НУ ВСЁ! ГДЕ МОЙ ТАПОК?!']]; B.forEach(([a, s], i) => { if (u > a && (this.w || 0) <= i) { this.w = i + 1; A.ui.say2(s, i > 0); if (i === 1) A.audio.roar(); } });
      R0.alarm = M.clamp((u - 2.2) / 1.9, 0, 1); if (u > 5.2) { this.done = true; W.next(); }
    },
    next() { this.off(); this.i++; A.ui.titleOff(); const id = this.list[this.i], d = CH[id]; this.c = { id, d, t: 0, si: -1 }; A.clear(); G.stat = 1; A.audio.static(0.35); A.audio.loop(d.song); A.skins.set(d.skin); A.bounce(d.skin); A.setBg(d.bg); A.look(LOOKS[d.look], true); A.tvMode(d.mode || 0, 1, d.mir || 0); Object.assign(G.mod, MOD, d.mod); G.raw = G.phi; G.windT = 0; if (this.i) A.ui.osd(d.no, d.name); d.enter?.(this.c); G.gap = G.om * 0.35; W.seenCh = id; },
    off() { if (this.c) { this.c.d.leave?.(this.c); A.audio.loop(null); A.ui.sub(''); } },
    leave() { this.off(); this.c = null; this.b = undefined; this.w = 0; W.hold = false; A.gfx.room.k = 0; A.gfx.room.alarm = 0; A.tvMode(0, 0, 0); A.ui.osd(null); A.ui.say2(''); A.ui.sub(''); G.stat = 0; if (G.state === 'play') A.show('hud', true); },
    blocked(ta) { if (this.ph !== 1) return true; const c = this.c; return c.t + ta > c.d.T + (this.i === 0 ? 0.7 : 0) - 0.1 || !!c.d.blocked?.(c, ta, c.t); },
    pattern(d) { return this.c ? this.c.d.pattern(d) : 1; },
    left() { return this.ph === 0 ? 45 : Math.max(5, (this.list.length - this.i) * 8); } };

  // -------------------------------------------------------------- босс
  S.slipper = { num: 7, name: 'Тапок', look: 'home', skin: 'tennis', bg: 'home', mod: { wind: false, drift: 0.55, zoom: 0.26 },
    enter() { this.hp = 3; this.st = 'in'; this.u = 0; this.x = 0; this.n = 0; this.q = []; this.love = 0; const B = A.boss; B.root.visible = true; B.root.position.set(0, 26, -2); A.launch(0.95, 2.2, 'flip'); G.gap = G.om * 2.2; A.audio.loop('boss'); A.audio.roar(); A.ui.boss(3); },
    go(st) { this.st = st; this.u = 0; this.f = 0; },
    pick() { const h = this.hp; if (!this.q.length) this.q = h === 3 ? ['slap', 'slap'] : h === 2 ? shuf(['slap', 'low', 'slap']) : shuf(['triple', 'low', 'high', 'slap']); this.go(this.q.shift()); this.k = 0; },
    update(dt) {
      const B = A.boss, p = B.root.position, V = 1 + 0.16 * (3 - this.hp) + 0.10 * Math.min(3, W.lap), top = (x) => R * Math.cos(x), t = W.t; this.u += dt * (this.st === 'dead' || this.st === 'in' ? 1 : V); const u = this.u; let open = 0.08 + 0.05 * Math.sin(t * 5), mood = 1, rx = 0, rz = 0, ry = 0; G.goal = null; let mark = null;
      const hov = (x, y, k = 7) => { p.x += (x - p.x) * (1 - Math.exp(-dt * k)); p.y += (y - p.y) * (1 - Math.exp(-dt * k)); p.z += (-2.6 - p.z) * (1 - Math.exp(-dt * k)); };
      if (this.st === 'in') { hov(0, R + 4.3 + Math.sin(t * 3) * 0.3, 3); open = u > 1.0 && u < 1.9 ? 0.55 : 0.1; if (u > 1.0 && !this.f) { this.f = 1; A.audio.roar(); G.shake = 0.6; } if (u > 2.3) this.pick(); }
      else if (this.st === 'idle') { hov(Math.sin(t * 1.3) * 1.6, R + 4.3 + Math.sin(t * 3) * 0.35); if (u > 0.75) this.pick(); }
      else if (this.st === 'slap' || this.st === 'triple') {                              // целится тенью, замирает и шлёпает
        const aim = this.st === 'triple' && this.k ? 0.62 : 1.05, lock = 0.66 * V, hit = aim + lock, last = this.st === 'slap' || this.k === 2, stay = last ? 1.75 : 0.16;
        if (u < aim) this.x += (M.clamp(G.phi, -0.46, 0.46) - this.x) * (1 - Math.exp(-dt * 6.5));
        if (u < hit) { hov(this.x * R, R + 4.1 + (u > aim ? 0.7 : 0), 9); rx = u > aim ? -0.35 : 0.1; open = u > aim ? 0.35 : 0.12; mark = this.x; if (u > hit - 0.10) { const k = (u - hit + 0.10) / 0.10; p.y = M.lerp(R + 4.8, top(this.x), k * k); p.z = M.lerp(-2.6, -2.0, k); rx = 0; } if (u > aim) { G.goal = this.x > 0 ? this.x - 0.42 : this.x + 0.42; if (this.lk !== this.n * 10 + this.k) { this.lk = this.n * 10 + this.k; A.audio.click(); } } }
        else { if (!this.f) { this.f = 1; p.set(this.x * R, top(this.x) - 0.05, -2.0); B.bump(-9); G.shake = Math.max(G.shake, 0.85); G.sqV = -6; A.audio.slap(); A.dust(this.x); if (Math.abs(G.phi - this.x) < 0.25 && G.h < 2.2) A.lose('slipper'); }
          p.y = top(this.x) - 0.05; rz = -this.x; mood = last ? -0.7 : 1; open = last ? 0.05 + 0.06 * Math.abs(Math.sin(t * 17)) : 0.05;
          if (last) { p.x = this.x * R + Math.sin(t * 34) * 0.05; this.stuck = u < hit + stay - 0.25; if (this.stuck) { G.goal = this.x * 0.92; if (this.f === 1 && u > hit + 0.15) { this.f = 2; A.hint('stomp', 'Застрял! Прыгни на него'); } A.arrow(this.x, t); if (G.auto && Math.abs(G.phi - this.x) < 0.34 && u > hit + 0.35) A.jump(); } }
          if (u > hit + stay) { this.stuck = false; if (this.st === 'triple' && this.k < 2) { this.k++; this.u = 0; this.f = 0; } else { this.n++; this.go('idle'); } } } }
      else if (this.st === 'low' || this.st === 'high') {                                 // подсекает понизу или проносится над головой
        const low = this.st === 'low', s = this.s ||= pick([1, -1]), y = low ? R + 0.15 : R + 2.35, tel = 1.15, T = 0.85, X = (k) => s * M.lerp(7.2, -7.8, k);
        if (u < tel) { hov(s * 4.4, y + 0.6, 6); p.z += (0.2 - p.z) * dt * 8; p.x += Math.sin(t * 50) * 0.05; ry = -s * 1.35; open = 0.3; if (!this.f) { this.f = 1; A.say(low ? 'Подсечка! Прыгай' : 'Пригнись!'); A.audio.growl(); } }
        else { const k = (u - tel) / T; p.set(X(k), y + (low ? -0.9 * (1 - Math.cos(p.x / R)) : 0), 0.2); ry = -s * 1.35; rz = low ? 0 : s * 0.2; open = 0.45; if (this.f === 1) { this.f = 2; A.audio.whoosh(); }
          const dx = p.x / R - G.phi, eta = s * dx / (15 / T * V / R); if (G.auto) { if (low && eta < 0.22 && eta > 0) A.jump(); if (!low && eta < 0.3 && eta > 0 && G.duck < 0.2) A.duck(); }
          if (Math.abs(dx) < 0.20 && this.f === 2) { const safe = low ? G.h > 0.62 : G.duck > 0 && !G.air; if (!safe && G.safe <= 0) { this.f = 3; A.lose('slipper'); } }
          if (k > 1) { this.s = 0; this.n++; this.go('idle'); } } }
      if (this.st === 'hurt') { const u = this.u; mood = -1; if (u < 0.34) { p.y = top(this.x) - 0.05; rz = -this.x; open = 0; } else { open = 0.6; p.y += (R + 4.6 - p.y) * dt * 5; p.z += (-7 - p.z) * dt * 6; p.x += (Math.sign(this.x || 1) * 4 - p.x) * dt * 4; rz = Math.sin(t * 40) * 0.3; if (u > 1.35) this.go('idle'); } }
      if (this.st === 'dead') { const u = this.u; mood = -1; open = 0.7; this.vy = (this.vy ?? 9) - dt * 3; p.x += dt * 5.5 * Math.sign(this.x || 1); p.y += this.vy * dt; p.z -= dt * 16; this.sp = (this.sp || 0) + dt * 13; if (rnd() < dt * 26) A.fluff(p); if (u > 1.0 && !this.love) { this.love = 1; if (G.lives < A.MAXL) { G.lives++; A.ui.lives(true); A.say('Победа! +1 жизнь'); } else { A.gain(20); A.say('Победа! +20 крошек'); } A.audio.life(); A.roach.face = 'happy'; G.faceT = 3; for (let i = 0; i < 3; i++) crumbs(-0.3 + i * 0.3, 7, -0.6 + i * 0.1, arc(1.6)); } if (u > 4.6) W.next(); }
      if (this.st !== 'dead') this.sp = 0; A.mark(0, mark, 1, u > (this.st === 'triple' && this.k ? 0.62 : 1.05) ? true : 'aim', 1.45); const q = B.root.rotation, z = 1 - Math.exp(-dt * 14); q.x += (rx - q.x) * z; q.y += (ry - q.y) * z; q.z = this.sp ? this.sp : q.z + (rz - q.z) * z; B.look = M.clamp((G.phi * R - p.x) * 0.12, -0.5, 0.5) - q.y * 0.55; B.update(dt, t, open, mood);
      if (t > 75 && this.st === 'idle') { this.hp = 0; A.ui.boss(0); this.die(); }
    },
    /** Прыжок рядом с застрявшим тапком — топчем его. */
    jump() { if (!this.stuck || Math.abs(G.phi - this.x) > 0.52) return false; this.stuck = false; this.hp--; A.ui.boss(this.hp); A.boss.bump(-12); G.pull = 0.4; G.pullTo = this.x * 0.7; A.launch(1.15, 3.1, 'flip'); G.safe = 1.3; G.shake = 0.9; G.stop = 0.10; A.bam(['ХРЯСЬ!', 'НА!', 'ШМЯК!'][this.hp] || 'НА!'); A.audio.ouch(); A.audio.slap(); A.dust(this.x, 1); this.q = []; if (this.hp <= 0) this.die(); else this.go('hurt'); return true; },
    die() { this.go('dead'); this.vy = 9; A.audio.loop(null); A.audio.ouch(); G.flash = 0.6; A.mark(0, null); },
    leave() { A.boss.root.visible = false; A.audio.loop(null); A.mark(0, null); A.ui.boss(null); G.goal = null; this.stuck = false; },
    blocked() { return this.st === 'dead' || this.st === 'in'; }, pattern() { crumbs(rp(0.34), 5, 0, null, rp(0.04)); return 2.2; }, left() { return 12 + this.hp * 7; } };
  for (const k in S) Object.assign(S[k], { id: k, geo: S[k].geo || 'ball', bg: S[k].bg === undefined ? 'court' : S[k].bg });

  /** Слово из объёмных букв падает поперёк пути: перепрыгнуть или обежать с краю. */
  function word(s, al, free) { const w = 0.182, n = s.length, k = Math.min(1, 6 / n) * (n > 5 ? 0.92 : 1), c = n > 4 ? 0 : rp(0.15); [...s].forEach((ch, i) => put('letter', c + (i - (n - 1) / 2) * w * k, al - A.SPAWN + Math.abs(i - (n - 1) / 2) * 0.012, 0, { ch, fall: true, d: i * 0.07, s: 1.02 * k, face: 0, big: true, free })); }

  // -------------------------------------------------------------- подлянка: счётчик отваливается, муха тащит печеньку
  function hudBreak() { const ds = A.ui.breakHud(); A.audio.crack(); setTimeout(() => { if (G.state !== 'play') return; ds.forEach((ch, i) => put('letter', (i - (ds.length - 1) / 2) * 0.24, 1.55 - A.SPAWN + i * 0.05, 0, { ch, fall: true, s: 1.15, face: rp(0.4), hud: true })); A.say('Счётчик отвалился!'); }, 620); W.fix = 8.5; }

  // -------------------------------------------------------------- ход истории
  const ORDER = ['court', 'orange', 'hedgehog', 'disco', 'credits', 'dog', 'egg', 'wash', 'dung', 'space', 'tv', 'slipper'];
  function lapQueue() { const nb = shuf(['orange', 'hedgehog', 'disco']).slice(0, 2), bl = shuf([nb, ['dog'], ['wash'], ['space']]), pr = shuf(['credits', 'egg', 'dung']), q = ['court']; bl.forEach((b, i) => { q.push(...b); if (pr[i]) q.push(pr[i]); }); q.push('tv', 'slipper'); return q; }

  Object.assign(W, {
    S, ORDER, worlds: ['court', 'orange', 'dog', 'wash', 'space', 'tv', 'slipper'],
    title(s) { A.ui.title(s.num ? `мир ${s.num}` : W.lap && s.id === 'court' ? `круг ${W.lap + 1}` : '', s.id === 'court' && W.lap ? 'Снова корт?' : s.name); if (s.num) A.seen(s.id); },
    sub(a, b) { A.ui.title(b, a); },
    /** Сбросить всё к корту (меню, проигрыш). */
    reset() { if (W.cur?.leave) W.cur.leave(); W.tweens.forEach((t) => t.end?.()); W.tweens = []; W.cur = null; W.hold = false; W.solo = false; W.roll = W.rollT = W.drift = 0; W.fix = 0; W.lap = 0; W.leg = 0; view(S.court); A.dog.root.visible = false; A.ui.fin(0); A.ui.fixHud(); G.goal = null; G.edgeV = null; G.mod = { ...MOD }; },
    begin(id) { W.lap = 0; W.solo = id === 'tv'; W.queue = ORDER.slice(ORDER.indexOf(id)); W.enter(S[W.queue.shift()], true); },
    next() { if (!W.queue.length) { W.lap++; W.queue = lapQueue(); } W.enter(S[W.queue.shift()]); },
    enter(s, first) {
      if (W.cur?.leave) W.cur.leave(); const was = W.cur; A.clear(); W.cur = s; W.t = 0; W.leg = 0; W.drift = 0; G.mod = { ...MOD, ...s.mod }; if (W.fix) { W.fix = 0; A.ui.fixHud(); } view(s); G.gap = 0.9;
      if (s.rally) { if (!was?.rally) { rally.reset(); rally.yaw = rally.yaw0 = 0; rally.turnT = -1; rally.live = true; A.gfx.court.first = true; } } else { rally.live = false; rally.turnT = -1; rally.yaw = rally.yaw0 = 0; A.gfx.court.first = true; }
      if (was && !s.rally && s.id !== 'credits' && s.id !== 'dog' && s.id !== 'space' && s.id !== 'tv' && s.id !== 'slipper') { G.flash = Math.max(G.flash, 0.75); A.launch(0.95, 2.2, 'flip'); G.shake = 0.7; A.audio.whoosh(); }
      W.solo = W.solo && s.id === 'tv'; if (was?.id === 'space' && s.id === 'tv') { G.flash = 0.9; A.launch(0.95, 2.4, 'flip'); G.shake = 0.9; A.audio.court(); } if (s.id === 'slipper') { G.flash = Math.max(G.flash, 0.6); G.stat = 1; A.audio.static(0.3); }
      if (was?.id === 'slipper') A.ui.wake();
      if (was && s.id === 'space') A.strike(false); if (was && s.id === 'court' && !was.rally) { A.strike(false); G.omT = Math.min(1.95, G.omT + 0.08); }
      s.enter?.(); if (s.id !== 'dog' && s.id !== 'credits' && s.id !== 'tv' && !(first && s.id === 'court')) W.title(s);
    },
    onStrike() { W.leg++; const s = W.cur; if (s?.rally && W.leg >= (W.lap && s.id === 'court' ? 1 : s.legs)) W.next(); },
    update(dt) {
      const s = W.cur; for (const t of W.tweens) { t.t += dt; t.f(Math.min(1, t.t / t.T)); if (t.t >= t.T) { t.end?.(); t.dead = 1; } } W.tweens = W.tweens.filter((t) => !t.dead); W.roll += (W.rollT - W.roll) * (1 - Math.exp(-dt * 4.2)); if (!s || G.state !== 'play') return;
      W.t += dt; W.beat = (W.beat || 0) + dt; s.update?.(dt); if (G.state !== 'play') return; if (W.fix) { W.fix -= dt; if (W.fix <= 0) { W.fix = 0; A.ui.fixHud(); A.audio.record(); } } if (s.time && W.t > s.time) W.next();
    },
    blocked(ta) { const s = W.cur; if (!s) return false; return !!s.blocked?.(ta) || (s.time && W.t + ta > s.time - 0.3); },
    /** Сколько метров до следующего нумерованного мира и какой он. */
    toNext() { const s = W.cur; if (!s) return null; let sec = s.rally ? (rally.T - rally.t) + Math.max(0, s.legs - W.leg - 1) * rally.T : s.left ? s.left() : Math.max(0, s.time - W.t), i = 0; while (i < W.queue.length && !S[W.queue[i]].num) { const q = S[W.queue[i++]]; sec += q.time || rally.T; } const n = W.queue[i] ? S[W.queue[i]] : null; return n ? { m: Math.max(5, Math.round(sec * G.om * 3.9)), id: n.id, name: n.name } : null; },
  });

  function view(s) { G.geo = s.geo; A.skins.set(s.skin); A.setBg(s.bg); A.dog.root.visible = s.set === 'dog'; A.drum.root.visible = s.set === 'drum'; A.floor.root.visible = s.set === 'floor'; A.look(LOOKS[s.look]); A.bounce(s.geo === 'ball' ? s.skin : s.geo); if (s.geo === 'ball') A.ball.u.uPos.value.set(0, 0, 0); }
  return W;
}
