import { BOWS, TRAITS, TRAIT_OPEN, CFG } from '../shared/config.js';
import { TINT, BOW_COLORS } from './people.js';
import { CREW } from '../shared/body.js';

export const $ = (s) => document.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const set = (el, k, v) => { if (el['_' + k] !== v) { el['_' + k] = v; if (k === 'html') el.innerHTML = v; else if (k === 'text') el.textContent = v; else if (k === 'hidden') el.hidden = v; else if (k === 'w') el.style.width = v; else if (k === 'cls') el.className = v; else el.style[k] = v; } };
export const bow = (c) => `<svg viewBox="0 0 54 28" aria-hidden="true"><path d="M27 14 5 3q-4-2-4 3v16q0 5 4 3zM27 14 49 3q4-2 4 3v16q0 5-4 3z" fill="${c}"/><path d="M27 14 9 9M27 14 9 19M27 14 45 9M27 14 45 19" stroke="rgba(0,0,0,.25)" stroke-width="1.4"/><rect x="22" y="8" width="10" height="12" rx="3" fill="${c}" stroke="rgba(0,0,0,.35)"/></svg>`;
export const KEYCAP = { M: 'ЛКМ', P: 'ПКМ' };
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c);

export class Hud {
  constructor(app) { this.app = app; this.labels = new Map(); this.bubbles = new Map(); this.info = null; this.makeSplat(); }
  begin(m) {
    this.info = m; this.note = false; $('#note').hidden = true; $('#feed').innerHTML = ''; $('#float').innerHTML = ''; $('#count').textContent = '';
    $('#labels').innerHTML = ''; this.labels.clear(); this.bubbles.clear();
    const r = $('#role'); r.hidden = !m.sab;
    if (m.sab) r.innerHTML = `<b>Вы – вредитель.</b> Сорвите свадьбу и не попадитесь. Настоящий жених: <b>${BOWS[m.real]} бабочка</b>, подсовывайте другого. <kbd>X</kbd> – пакость, раз в 30 секунд.`;
  }
  feed(s, c = '') {
    const d = document.createElement('div'); d.className = c; d.textContent = s; const f = $('#feed'); f.append(d);
    while (f.children.length > 5) f.firstChild.remove();
    setTimeout(() => d.classList.add('out'), c === 'big' ? 7500 : 5000); setTimeout(() => d.remove(), c === 'big' ? 8100 : 5600);
  }
  float(v, why) { const d = document.createElement('div'); d.className = v > 0 ? 'plus' : 'minus'; d.textContent = `${v > 0 ? '+' : '−'}${Math.abs(v)} · ${why}`; $('#float').append(d); setTimeout(() => d.remove(), 2200); }
  count(s) { const c = $('#count'); c.textContent = s; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }

  update(s) {
    const me = s.me, q = (a) => $(a);
    set(q('.love s'), 'w', `${s.love}%`); set(q('.love u'), 'text', `${Math.round(s.love)}%`);
    set(q('.sus s'), 'w', `${s.sus}%`); set(q('.sus u'), 'text', `${Math.round(s.sus)}%`); set(q('.sus'), 'cls', s.sus > 65 ? 'bar sus hot' : 'bar sus');
    const mm = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
    set(q('#clock strong'), 'text', mm(s.left)); set(q('#clock span'), 'text', s.next && s.next[0] !== 'Конец' ? `${s.next[0]} через ${mm(s.next[1])}` : 'до конца банкета');
    set(q('#goal'), 'hidden', !s.goal); if (s.goal) { set(q('#goal b'), 'text', `${s.goal.s} · ${Math.ceil(s.goal.t)} с`); set(q('#goal s'), 'w', `${Math.min(100, s.goal.p * 100)}%`); }
    set(q('#tips'), 'html', `${String(me.tips).replace('-', '−')} <small>${plural(Math.abs(me.tips), 'монета', 'монеты', 'монет')} чаевых</small>`);
    set(q('#acts'), 'html', me.acts.map(([k, l]) => `<button type="button" data-k="${k}"><kbd>${KEYCAP[k] || k}</kbd> ${esc(l)}</button>`).join(''));
    set(q('#talk'), 'hidden', !me.talk); if (me.talk) { set(q('#talk b'), 'text', me.talk[2] ? `${me.talk[0]} скучает – говорите!` : `Заговариваете зубы: ${me.talk[0]}`); set(q('#talk'), 'cls', me.talk[2] ? 'gap' : ''); set(q('#talk s'), 'w', `${me.talk[1] * 100}%`); }
    set(q('#hold'), 'hidden', !me.hold); if (me.hold) { set(q('#hold b'), 'text', me.hold[0].replace(' (держать)', '')); set(q('#hold s'), 'w', `${me.hold[1] * 100}%`); }
    let c = '';
    if (me.sleep) c = me.lying ? 'Вы притворяетесь спящим. <kbd>Z</kbd> – встать' : `Вас вырубили. Очнётесь через ${me.sleep} с`;
    else if (me.carry) c = `Несёте: <b>${esc(me.carry[0])}</b>${me.carry[1] < me.carry[2] ? `. Тяжело! Зовите друзей (${me.carry[1]} из ${me.carry[2]})` : ''}`;
    else if (me.item === 'drops') c = `Сонные капли: ${me.drops}`;
    else if (me.item === 'tray') c = 'В руке поднос';
    if (me.drunk > 2 && !me.sleep) c += `${c ? '<br>' : ''}Вы слегка навеселе`;
    set(q('#carry'), 'html', c);
    const g = q('#gorko'); set(g, 'cls', s.gc > 0 ? 'cd' : ''); set(q('#gorko span'), 'text', s.g > 0 ? 'кричат!' : s.gc > 0 ? `${s.gc} с` : '');
    const O = this.info.orders; set(q('#orders'), 'html', `<b>Тайные заказы</b>${me.orders.map(([id, v, d], i) => { const o = O.find((e) => e.id === id) || O[i]; return `<p class="${d ? 'done' : ''}"><span>${esc(o.txt)}</span><span>${d ? 'готово' : `${v}/${o.need} · ${o.pay}`}</span></p>`; }).join('')}`);
    set(q('#lids'), 'opacity', me.sleep ? 1 : 0);
    const cr = q('#cross circle'); set(cr, 'strokeDashoffset', String(138.2 * (1 - me.charge)));
    const sp = q('#splat'), want = me.blind > 0 ? 1 : me.splat; if (want) { if (this.sp !== want) { this.sp = want; this.paintSplat(want === 1 && me.blind > 0 ? 1 : 2); } sp.style.opacity = me.blind > 0 ? Math.min(1, 0.35 + me.blind / 5) : 0.8; sp.style.transform = `translateY(${me.blind ? (9 - me.blind) * 1.6 : 0}%)`; } else if (this.sp) { this.sp = 0; sp.style.opacity = 0; }
    if (this.note) this.drawNote(s);
  }
  makeSplat() { const c = $('#splat'); c.width = 960; c.height = 540; }
  paintSplat(k) {
    const c = $('#splat'), x = c.getContext('2d'); x.clearRect(0, 0, 960, 540); const n = k === 1 ? 46 : 12;
    for (let i = 0; i < n; i++) { const a = i * 2.4, q = Math.sqrt(i / n) * (k === 1 ? 470 : 330), px = 480 + Math.cos(a) * q * 1.05, py = 250 + Math.sin(a) * q * 0.62, r = (k === 1 ? 92 : 46) * (0.55 + Math.random() * 0.6); const col = k === 1 ? ['#fffaf0', '#fdf1dc', '#fffdf8', '#f3d9b4', '#e2566b'][i % 9 === 4 ? 4 : i % 4] : ['#cf2a1e', '#e2452f', '#b81f16'][i % 3]; const g = x.createRadialGradient(px - r * 0.3, py - r * 0.35, r * 0.1, px, py, r); g.addColorStop(0, '#fff'); g.addColorStop(0.35, col); g.addColorStop(1, col); x.globalAlpha = k === 1 ? 0.97 : 0.86; x.fillStyle = g; x.beginPath(); for (let j = 0; j <= 44; j++) { const w = (j / 44) * 6.283, rr = r * (0.82 + 0.2 * Math.sin(w * 3 + i) + 0.08 * Math.sin(w * 7 + i * 2)) * (i % 9 === 4 && k === 1 ? 0.4 : 1); x.lineTo(px + Math.cos(w) * rr, py + Math.sin(w) * rr * 0.95); } x.fill(); }
    x.globalAlpha = 1;
  }

  // ---------- анкета ----------
  toggleNote(on = !this.note) { this.note = on; $('#note').hidden = !on; if (on && this.app.last) this.drawNote(this.app.last); }
  drawNote(s) {
    const me = s.me, li = TRAITS.map((t, i) => (i < me.open ? `<li>${me.quiz[i] ? t.yes : t.no}</li>` : `<li class="dim">Чернила проступят через ${Math.max(1, Math.ceil(TRAIT_OPEN[i] - s.T))} с</li>`)).join('');
    const tier = s.T < CFG.TOAST[0] ? 0 : s.T < CFG.DANCE[0] ? 1 : 2;
    const h = `<h2>Анкета жениха</h2><p>Саша, любит Машу. Проверяйте троих Саш и сверяйте приметы.</p><ul>${li}</ul><h3>Тайная ставка: кто настоящий?</h3><p style="margin:4px 0 10px">Сейчас верная ставка даст ${CFG.TIPS.bet[tier]} монет. Чем позже, тем меньше.</p><div class="bets">${BOWS.map((b, i) => `<button type="button" data-bet="${i}" aria-pressed="${me.bet === i}">${bow(BOW_COLORS[i])}<kbd>${i + 1}</kbd> ${b}</button>`).join('')}</div><p style="margin-top:14px"><kbd>Tab</kbd> – закрыть</p>`;
    set($('#note'), 'html', h);
  }

  // ---------- подписи и реплики ----------
  say(id, txt, d) { let b = this.bubbles.get(id); if (!b) { b = { el: document.createElement('div') }; b.el.className = 'say'; $('#labels').append(b.el); this.bubbles.set(id, b); } b.el.textContent = txt; b.w = 0; b.till = performance.now() + d * 1000; b.t0 = performance.now(); }
  drawLabels(w, me) {
    const now = performance.now(), cx = w.cam.position;
    const put = (el, h, dy) => { const d = Math.hypot(h.x - cx.x, h.y - cx.y, h.z - cx.z), p = w.project(h.x, h.y, h.z); if (!p) { el.style.display = 'none'; return 99; } el.style.display = ''; const k = Math.max(0.62, Math.min(1.1, 3.6 / d)); el.style.transform = `translate(${p[0].toFixed(1)}px, ${(p[1] + dy).toFixed(1)}px) translate(-50%, -100%) scale(${k.toFixed(2)})`; el.style.opacity = d > 11 ? 0.45 : 1; return d; };
    const seen = new Set(), tag = (id, txt, cls, dist) => {
      const h = w.headOf(id); if (!h) return; const d = Math.hypot(h.x - cx.x, h.z - cx.z); if (d > dist) return;
      seen.add(id); let el = this.labels.get(id); if (!el) { el = document.createElement('div'); $('#labels').append(el); this.labels.set(id, el); }
      set(el, 'cls', 'tag ' + cls); set(el, 'text', txt); put(el, h, 0);
    };
    for (const [id, p] of w.pl) if (id !== me && p.at) tag('p' + id, p.name + (p.at.a === 'z' ? ' 💤' : ''), p.at.f & 32 ? 'on' : '', 40);
    if (this.info) this.info.npcs.forEach((n, i) => { const m = w.npc[i]; if (!m?.at) return; const z = m.at.a === 'z' || m.at.a === 'S' || m.at.a === 'SW'; tag('n' + i, n.name + (n.key.startsWith('groom') ? ` (${BOWS[+n.key[5]]})` : '') + (z ? ' 💤' : ''), 'npc', z ? 7 : 4.2); });
    for (const [id, el] of this.labels) if (!seen.has(id)) { el.remove(); this.labels.delete(id); }
    // реплики: ближние на своих местах, дальние сдвигаются вверх, чтобы не налезать
    const show = [], placed = [];
    for (const [id, b] of this.bubbles) {
      const h = b.till > now && w.headOf(id);
      if (!h || id === 'p' + me) { b.el.remove(); this.bubbles.delete(id); continue; }
      const d = Math.hypot(h.x - cx.x, h.y - cx.y, h.z - cx.z), p = d < 16 && w.project(h.x, h.y, h.z);
      if (p) show.push({ b, d, p }); else b.el.style.display = 'none';
    }
    for (const { b, d, p } of show.sort((q, r) => q.d - r.d)) {
      b.el.style.display = '';
      if (!b.w) { b.w = b.el.offsetWidth; b.h = b.el.offsetHeight + 9; }
      const k = Math.max(0.62, Math.min(1.1, 3.6 / d)), hw = (b.w * k) / 2, H = b.h * k;
      let y = p[1] - 20;
      for (let n = 0; n < 6; n++) { const o = placed.find((q) => Math.abs(q.x - p[0]) < q.hw + hw && y > q.y - q.H && y - H < q.y); if (!o) break; y = o.y - o.H - 1; }
      placed.push({ x: p[0], y, hw, H });
      b.el.style.transform = `translate(${p[0].toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${k.toFixed(2)})`; b.el.style.opacity = d > 11 ? 0.45 : 1;
    }
  }
}

// ---------- лобби и финал ----------
export function lobbyHtml(l, me, mic, link, lan, faces = {}) {
  const host = l.host === me, opt = [['auto', 'Как повезёт'], ['on', 'Есть'], ['off', 'Нет']];
  return `<h2>Команда агентства</h2>
  ${link ? `<div class="code">Код комнаты <b>${esc(l.room)}</b><button class="ghost" type="button" data-do="copy">Скопировать ссылку</button></div>${lan ? `<p>Друзьям в вашей сети Wi-Fi: <b>${esc(lan)}/#${esc(encodeURIComponent(l.room))}</b></p>` : ''}` : ''}
  <h3>Кем играете</h3><div class="crew">${CREW.map((c, k) => { const p = l.players.find((q) => q.look === k), mine = p?.id === me; return `<button type="button" data-look="${k}" aria-pressed="${mine}" ${p && !mine ? 'disabled' : ''}>${faces[c.key] ? `<img src="${faces[c.key]}" alt="">` : '<span></span>'}<b>${c.title}</b><small>${mine ? 'вы' : p ? esc(p.name) : 'свободно'}</small></button>`; }).join('')}</div>
  <div class="cols"><div><ul class="who">${l.players.map((p) => `<li><i style="background:${TINT[p.look]}"></i>${esc(p.name)}<small>${CREW[p.look].title}${p.id === l.host ? ', хозяин' : ''}${p.noMic ? '' : ', с микрофоном'}</small></li>`).join('')}</ul>
  <div class="row"><button class="ghost" type="button" data-do="mic">${mic.on ? 'Выключить микрофон' : 'Включить микрофон'}</button>${mic.on ? '<span class="meter"><i></i></span>' : ''}</div>
  <p style="margin-top:9px">${mic.err ? `<b>${esc(mic.err)}</b> Без него жмите Q, чтобы болтать.` : mic.on ? 'Скажите что-нибудь: полоска должна прыгать. Игра меряет только громкость, звук никуда не уходит.' : 'С микрофоном тосты и болтовню надо говорить вслух. Без него хватит клавиши Q.'}</p>
  ${link ? `<h3 style="margin-top:20px">Вредитель среди своих</h3><div class="seg">${opt.map(([v, t]) => `<button type="button" data-sab="${v}" aria-pressed="${l.sab === v}" ${host ? '' : 'disabled'}>${t}</button>`).join('')}</div>` : ''}</div>
  <div><h3>Как играть</h3><dl class="keys">
  <dt><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></dt><dd>ходить, <kbd>Shift</kbd> – бежать, <kbd>C</kbd> – камера со спины</dd>
  <dt><kbd>F</kbd></dt><dd>обнять со спины и усыпить: тихо, две секунды</dd>
  <dt><kbd>E</kbd> <kbd>R</kbd></dt><dd>схватить тело, усадить, отпустить, выпить, взять поднос</dd>
  <dt><kbd>ПКМ</kbd> <kbd>ЛКМ</kbd></dt><dd>взять еду или стул и кинуть: держите дольше – полетит сильнее</dd>
  <dt><kbd>Q</kbd></dt><dd>заболтать гостя или сказать тост у микрофона</dd>
  <dt><kbd>G</kbd></dt><dd>«Горько!»: все 10 секунд смотрят на пару, тащите тела</dd>
  <dt><kbd>Tab</kbd></dt><dd>анкета жениха и тайная ставка, <kbd>1</kbd>–<kbd>4</kbd> – проверить Сашу</dd>
  <dt><kbd>Z</kbd></dt><dd>притвориться спящим, <kbd>V</kbd> – наклеить «Это он»</dd></dl></div></div>
  <div class="row bar">${host ? '<button class="big" type="button" data-do="start">Начать банкет</button>' : '<p><b>Ждём, когда хозяин начнёт банкет.</b></p>'}</div>`;
}

export function finalHtml(f, stage, photos, host) {
  const c = BOW_COLORS[f.chosen], EV = { toast: 'Тост', dance: 'Первый танец', photo: 'Общее фото' };
  let r = `<h2>${esc(f.ending)}</h2><p>${f.win ? 'Свадьба состоялась.' : 'Свадьба сорвана.'} Любви: ${Math.max(0, f.love)}%.${f.champion ? ` Лучший организатор: <b>${esc(f.champion)}</b>.` : ''}${f.loser && f.loser !== f.champion ? ` Моет посуду: <b>${esc(f.loser)}</b>.` : ''}</p>
  <div class="reveal"><p>Вы женили Машу на Саше с такой бабочкой:</p>${bow(c)}${stage < 1 ? '<strong>Паспортистка листает паспорт…</strong>' : f.right ? '<strong class="yes">Это настоящий Саша!</strong><p>Всем по 75 монет.</p>' : `<strong class="no">Это ${esc(f.wrongWho)}!</strong><p>Настоящий жених: ${BOWS[f.real]} бабочка. Он до сих пор ждёт.</p>`}</div>`;
  if (stage < 2) return r;
  const log = (l) => Object.entries(l || {}).map(([k, v]) => `${esc(k)} ${v > 0 ? '+' : '−'}${Math.abs(v)}`).join(', ');
  r += `<div class="cols"><div><h3>Чаевые</h3><table>${f.table.map((p) => `<tr><td>${esc(p.name)}${p.sab ? ' <b class="no">вредитель</b>' : ''}${p.fired ? ', увольнение' : ''}<small>${log(p.log) || 'пока ничего'}</small></td><td>${String(p.tips).replace('-', '−')}</td></tr>`).join('')}</table></div>
  <div><h3>Как прошло</h3><p>${Object.entries(EV).map(([k, n]) => `${n}: ${f.events[k] === 'ok' ? '<b class="yes">получилось</b>' : '<b class="no">провал</b>'}`).join('<br>')}</p>
  <h3 style="margin-top:16px">Ставки на жениха</h3><p>${f.bets.map((b) => `${esc(b.name)}: ${b.n === null ? 'без ставки' : `${BOWS[b.n]} – ${b.ok ? `<b class="yes">верно${b.pay ? ' +' + b.pay : ''}</b>` : 'мимо'}`}`).join('<br>')}</p>
  ${f.sab ? `<h3 style="margin-top:16px">Вредитель</h3><p><b>${esc(f.sab.name)}</b> ${f.sab.win ? 'празднует: свадьба сорвана.' : f.sab.fired ? 'в костюме лебедя: поймали.' : 'в печали: свадьба выстояла.'}${f.sab.log?.length ? '<br>' + f.sab.log.map((x) => esc(typeof x === 'string' ? x : x.s || x.txt || '')).filter(Boolean).join('<br>') : ''}</p>` : ''}
  ${f.awards.length ? `<h3 style="margin-top:16px">Премии</h3><ul class="aw">${f.awards.map((a) => `<li>${esc(a.title)}: <b>${esc(a.name)}</b> (${a.v})</li>`).join('')}</ul>` : ''}</div></div>`;
  if (photos.length) r += `<h3 style="margin-top:24px">Свадебный альбом</h3><div class="album">${[...photos].sort((a, b) => (b.g || 0) - (a.g || 0)).map((p) => `<figure class="${p.g ? 'g' : ''}"><img src="${p.url}" alt="Фото со свадьбы: ${esc(p.cap)}"><figcaption>${esc(p.cap)}</figcaption></figure>`).join('')}</div>`;
  return r + `<div class="row">${host ? '<button class="big" type="button" data-do="start">Ещё одна свадьба</button><button class="ghost" type="button" data-do="lobby">В лобби</button>' : '<p><b>Хозяин решает, играем ли дальше.</b></p>'}</div>`;
}
