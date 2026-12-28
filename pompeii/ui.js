/* Интерфейс: показывает состояние движка и передаёт ему выбор игрока. */
(() => {
  const $ = id => document.getElementById(id);
  const esc = x => String(x).replace(/[&<>"']/g, m => '&#' + m.charCodeAt(0) + ';');
  const KEY = 'pompeii79';
  let s = null, checks = [], found = {}, busy = false, packOpen = false, acts = [], outs = [], shownStart = true;

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ s, checks, found })); } catch {} };
  const state = () => ({ s, checks, found, start: shownStart });
  const persist = () => { save(); window.claude?.hot?.snapshot?.(state); };

  /* --- люди на сцене --- */
  function partyOf(s) {
    const gear = { pillow: has(s, 'pillow'), cloth: has(s, 'cloth') && s.t > 40 }, L = [];
    for (const c of alive(s)) L.push({ tunic: c.tunic, h: { julia: .72, felix: .75, boy: .6, dion: .9 }[c.id] || .95, old: c.id === 'marcus', long: c.id === 'julia', carry: c.carry, ...gear, pillow: gear.pillow && s.t > 28 });
    const r = ROLES[s.role]; L.splice(1, 0, { tunic: r.tunic, h: 1, long: s.role === 'slave', ...gear, pillow: gear.pillow && s.t > 28, lamp: has(s, 'lamp') && s.t > 45 });
    if (s.donkey) L.push({ beast: 'donkey' }); if (s.dog) L.push({ beast: 'dog' });
    return L;
  }
  const sceneLoc = () => s.ev && s.trip ? (CITY.includes(s.trip.from) && !CITY.includes(s.trip.to) ? s.trip.to : s.trip.from) : s.loc;
  const paint = (o = {}) => Scene.set({ loc: sceneLoc(), t: s.t, party: partyOf(s), jam: s.flags.jam, walk: false, win: false, buried: false, ...o });

  /* --- ход времени --- */
  function play(change, walkTo) {
    if (busy) return; busy = true; packOpen = false;
    const t0 = s.t, loc0 = sceneLoc(), party0 = partyOf(s); change();
    const t1 = s.t, dur = Scene.calm() || t1 === t0 ? 0 : Math.min(2600, 500 + (t1 - t0) * 9);
    document.querySelectorAll('#choices button,#bag button').forEach(b => b.disabled = true);
    if (walkTo && t1 > t0) Scene.set({ loc: loc0, walk: true, party: party0 });
    const from = performance.now(); let swapped = false;
    const tick = now => {
      const k = dur ? Math.min(1, (now - from) / dur) : 1, t = t0 + (t1 - t0) * k;
      Scene.time(t); hud(t, walkTo && k > .5 ? walkTo : loc0);
      if (walkTo && k > .5 && !swapped) { swapped = true; Scene.set({ loc: walkTo, t, walk: true }); }
      if (k < 1) return requestAnimationFrame(tick);
      busy = false; settle();
    };
    requestAnimationFrame(tick);
  }
  function settle() {
    if (s.over) { found[s.over] = 1; persist(); return finale(); }
    paint(); if (/толч|балк|стена/i.test(s.text)) Scene.shake(); render(); persist();
    const y = $('story').getBoundingClientRect().top; if (y < 0 || y > innerHeight * .75) $('story').scrollIntoView({ block: 'start', behavior: Scene.calm() ? 'auto' : 'smooth' });
  }
  const mark = label => { checks.push({ label: clock(s.t) + ', ' + label, s: JSON.stringify(s) }); if (checks.length > 12) checks.splice(1, 1); };
  const go = to => { if (busy || s.ev || s.over || !exits(s).some(e => e.to === to)) return; mark(LOC[s.loc].name); play(() => travel(s, to), to); };
  const act = a => { if (busy) return; if (a.pack) { packOpen = !packOpen; return render(); } if (a.rest && a.min >= 60 && !s.ev) mark(LOC[s.loc].name); play(() => doAct(s, a), a.sail ? 'stabiae' : null); };

  /* --- отрисовка --- */
  const metres = d => d < .02 ? '' : d < 1 ? 'пемзы ' + Math.round(d * 100) + ' см' : 'пемзы ' + d.toFixed(1).replace('.', ',') + ' м';
  function hud(t, loc) { $('clock').textContent = clock(t); $('place').textContent = LOC[loc].name; $('deep').textContent = metres(depthAt(t, loc)); }
  const bar = (name, v, cls = '') => `<div class="bar ${cls} ${v < 30 ? 'low' : ''}">${esc(name)}<span><i style="width:${Math.round(v)}%"></i></span></div>`;
  const timeOf = m => m ? span(m) : 'сразу';
  function render() {
    shownStart = false; document.body.className = ''; $('start').hidden = $('end').hidden = true; $('play').hidden = $('hud').hidden = false;
    hud(s.t, sceneLoc());
    $('bars').innerHTML = bar('Силы', s.hp, 'me') + bar('Дыхание', s.air, 'me') + s.comp.map(c => c.ok ? bar(c.name + (c.carry ? ' (несёте)' : ', ' + c.who.split(',')[0]), c.hp) : `<div class="bar gone">${esc(c.name)}</div>`).join('');
    acts = actions(s); outs = s.ev ? [] : exits(s);
    const lines = (s.text || '').split('\n').filter(Boolean).map(x => `<p>${esc(x)}</p>`);
    lines.push(s.ev ? `<p class="shock">${esc(evText(s))}</p>` : `<p class="here">${esc(LOC[s.loc].desc(s))}</p>`);
    $('story').innerHTML = lines.join('');
    let n = 0; const opt = (l, m, k, i) => `<button type="button" class="opt" id="opt${++n}" data-${k}="${i}">${esc(l)}<span>${m}</span></button>`;
    let h = acts.map((a, i) => opt(a.label, a.pack ? (packOpen ? 'свернуть' : 'выбрать') : timeOf(a.min), 'act', i) + (a.pack && packOpen ? packing() : '')).join('');
    if (outs.length) { const far = outs.filter(e => !CITY.includes(e.to)), near = outs.filter(e => CITY.includes(e.to)); const row = e => opt('Идти ' + LOC[e.to].to, '≈ ' + span(e.min), 'go', e.to); h += (far.length ? `<h3>${CITY.includes(s.loc) ? 'Из города' : 'Дорога'}</h3>` + far.map(row).join('') : '') + (near.length ? `<h3>${CITY.includes(s.loc) ? 'По городу' : 'Назад в город'}</h3>` + near.map(row).join('') : ''); }
    else if (!s.ev && s.loc === 'home') h += `<h3>${s.role === 'doctor' ? 'Прежде чем уйти, решите, что будет с Гаем' : 'Дверь заперта, ключи у хозяйки'}</h3>`;
    $('choices').innerHTML = h; if (packOpen) packSum();
    $('bag').innerHTML = Object.keys(ITEMS).filter(i => has(s, i)).map(i => `<div>${ITEMS[i].name}${i === 'water' ? ' × ' + s.items.water : ''}${ITEMS[i].use ? `<button type="button" id="use-${i}" data-use="${i}">${ITEMS[i].use}</button>` : ''}</div>`).join('') || '<p>Ничего, кроме того, что на вас.</p>';
    $('log').innerHTML = s.log.slice().reverse().map(([t, x]) => `<li><time>${clock(t)}</time>${esc(x)}</li>`).join('') || '<li><time>13:00</time>Удар с севера</li>';
    drawMap($('map'), CITY.includes(s.loc) ? 'city' : 'bay');
  }
  function packing() {
    const room = cap(s) - itemCount(s), k = s.role === 'slave' ? .5 : 1;
    return `<div id="pack"><b>Унести можно ещё ${room}</b>${Object.entries(ITEMS).filter(([i]) => !has(s, i)).map(([i, x]) => `<label><input type="checkbox" id="pack-${i}" value="${i}"><span>${x.name}<small>${x.tip}</small></span><em>${Math.ceil(x.min * k)} мин</em></label>`).join('')}<button type="button" class="solid" id="packgo" disabled></button></div>`;
  }
  const picked = () => [...document.querySelectorAll('#pack input:checked')].map(e => e.value);
  function packSum() { const p = picked(), room = cap(s) - itemCount(s), m = p.reduce((a, i) => a + ITEMS[i].min, 0) * (s.role === 'slave' ? .5 : 1); document.querySelectorAll('#pack input').forEach(e => e.disabled = !e.checked && p.length >= room); $('packgo').disabled = !p.length; $('packgo').textContent = p.length ? 'Собрать за ' + Math.ceil(m) + ' мин' : 'Отметьте вещи'; }
  function packGo() {
    const p = picked(), m = Math.ceil(p.reduce((a, i) => a + ITEMS[i].min, 0) * (s.role === 'slave' ? .5 : 1)); if (!p.length) return;
    play(() => { s.shock = null; advance(s, m, { loc: 'home', out: !!s.flags.ruin }); p.forEach(i => s.items[i] = ITEMS[i].n); note(s, 'Собрано: ' + p.map(i => ITEMS[i].name.toLowerCase()).join(', ')); finishText(s, p.includes('silver') ? 'Серебро тянет плечо, как ведро с водой. Остальное почти ничего не весит.' : 'Вы завязываете узел и проверяете, свободны ли руки. Свободны.'); });
  }

  /* --- карты --- */
  const XY = { neapolis: [157, 28], hercul: [226, 74], oplontis: [303, 121], pompeii: [334, 135], fields: [382, 146], nuceria: [456, 138], stabiae: [336, 180], surrentum: [247, 250] };
  const CXY = { northgate: [64, 74], forum: [118, 158], harbor: [52, 188], baths: [214, 160], home: [206, 92], southgate: [262, 226] };
  const dot = (x, y, name, o) => { const T = o.go ? `<g data-go="${o.go}" tabindex="0" role="button" aria-label="Идти: ${esc(name)}"><circle cx="${x}" cy="${y}" r="24" style="fill:transparent"/>` : '<g>'; return T + `<circle cx="${x}" cy="${y}" r="${o.me ? 8 : 6}" fill="${o.me ? '#a8291c' : o.go ? '#8ed2dc' : '#5b4636'}" stroke="#1c100e" stroke-width="2"/><text x="${x + (o.dx ?? 10)}" y="${y + (o.dy ?? 4)}" text-anchor="${o.a || 'start'}">${esc(name)}</text></g>`; };
  function drawMap(el, kind, over) {
    const can = over ? [] : outs.map(e => e.to);
    if (kind === 'city') {
      el.setAttribute('viewBox', '0 0 400 270'); const L = (a, b) => `<path d="M${CXY[a]}L${CXY[b]}" stroke="#fff4dc" stroke-width="5" stroke-linecap="round"/>`;
      const lab = { northgate: ['Геркуланские ворота', { dx: 6, dy: -14, a: 'start' }], forum: ['Форум', { dx: 0, dy: 23, a: 'middle' }], harbor: ['Пристань', { dx: -4, dy: 24, a: 'middle' }], baths: ['Термы', {}], home: ['Дом', { dy: -9 }], southgate: ['Стабиевы ворота', { dx: 0, dy: 24, a: 'middle' }] };
      el.innerHTML = `<rect width="400" height="270" fill="#e9d3a4"/><path d="M0 150Q40 170 26 215Q20 250 40 270H0Z" fill="#4f9aa8"/><path d="M60 68L150 44 290 40 372 80 384 150 350 206 262 228 170 214 96 190 78 130Z" fill="#d3b27a" stroke="#6b4636" stroke-width="5" stroke-linejoin="round"/>${[['home', 'forum'], ['home', 'baths'], ['home', 'northgate'], ['home', 'southgate'], ['forum', 'baths'], ['forum', 'harbor'], ['forum', 'northgate'], ['baths', 'southgate']].map(x => L(...x)).join('')}<text x="392" y="20" text-anchor="end">Везувий на северо-западе</text><text x="392" y="262" text-anchor="end">Схема</text>` +
        Object.keys(CXY).map(i => dot(...CXY[i], lab[i][0], { ...lab[i][1], me: i === s.loc, go: can.includes(i) && i })).join('');
      return;
    }
    el.setAttribute('viewBox', '0 0 508 300'); const g = clamp((s.t - 20) / 300, 0, 1), known = s.flags.wind || s.flags.rumor || over;
    const at = l => XY[CITY.includes(l) ? 'pompeii' : l], me = CITY.includes(s.loc) ? 'pompeii' : s.loc, names = { neapolis: 'Неаполь', hercul: 'Геркуланум', oplontis: 'Оплонтис', pompeii: 'Помпеи', fields: 'Сарн', nuceria: 'Нуцерия', stabiae: 'Стабии', surrentum: 'Суррент' };
    const lab = { neapolis: { dy: -10, dx: -4, a: 'end' }, hercul: { dx: -14, a: 'end' }, oplontis: { dx: -10, dy: 10, a: 'end' }, pompeii: { dx: 8, dy: -10 }, fields: { dy: 18, dx: -4 }, nuceria: { dx: 2, dy: -13, a: 'middle' }, stabiae: { dx: 12 }, surrentum: { dx: 12 } };
    const rt = over ? s.route.map(([l, t, part], i) => { const p = at(l); if (!part || !i) return p; const q = at(s.route[i - 1][0]); return [q[0] + (p[0] - q[0]) * part, q[1] + (p[1] - q[1]) * part]; }) : [];
    el.innerHTML = `<rect width="508" height="300" fill="#2f6b7c"/><path d="M0 32L6 60 30 103 24 78 53 60 91 85 102 90 116 64 157 34 212 68 224 80 239 97 299 130 318 142 326 158 326 180 280 217 273 235 247 254 216 275 208 312 240 290 330 256 418 250 470 228 508 212V0H0Z" fill="#e9d3a4" stroke="#1c100e" stroke-width="1.5"/>` +
      (known ? `<ellipse cx="0" cy="0" rx="${40 + 100 * g}" ry="${22 + 38 * g}" transform="translate(${285 + 46 * g} ${62 + 62 * g}) rotate(52)" fill="#4a3734" opacity=".34"/>` : '') +
      (over ? `<circle cx="285" cy="59" r="100" fill="#c4371f" opacity=".42"/>` : '') +
      `<path d="M254 72L274 44 283 49 292 42 318 74Z" fill="#6b4636"/><text x="290" y="32" text-anchor="middle">Везувий</text>` +
      EDGES.filter(e => !(CITY.includes(e[0]) && CITY.includes(e[1]))).map(e => `<path d="M${at(e[0])}L${at(e[1])}" stroke="#8a6547" stroke-width="2" stroke-dasharray="4 4"/>`).join('') +
      (rt.length > 1 ? `<polyline points="${rt.join(' ')}" fill="none" stroke="#0f4f60" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${rt.at(-1)[0]}" cy="${rt.at(-1)[1]}" r="11" fill="none" stroke="#1c100e" stroke-width="3"/>` : '') +
      Object.keys(XY).map(i => { const to = i === 'pompeii' ? can.find(x => CITY.includes(x)) : can.includes(i) && i; return dot(...XY[i], names[i], { ...lab[i], me: !over && i === me, go: to }); }).join('');
  }

  /* --- финал --- */
  function finale() {
    const e = ENDINGS[s.over], dead = !!e.dead, L = { roof: 'home', spent: null, choke: null }, last = s.route.at(-1)[0];
    const place = L[s.over] || (WIN[last] ? last : last);
    const surge = ['city', 'north', 'hercul', 'road'].includes(s.over) && !Scene.calm();
    paint({ loc: place, party: partyOf({ ...s, comp: dead && !surge ? [] : s.comp }), win: !!WIN[place] }); hud(s.t, place);
    $('choices').innerHTML = $('story').innerHTML = '';
    if (surge) { paint({ loc: place, party: partyOf({ ...s, comp: s.comp.map(c => ({ ...c, ok: !s.lost.includes(c.id) })) }) }); Scene.surge(true); $('stage').scrollIntoView({ block: 'start' }); $('story').innerHTML = `<p class="shock">${esc(e.text)}</p>`; $('play').hidden = false; $('end').hidden = true; setTimeout(() => s?.over && show(), 3000); } else show();
    function show() {
      if (surge || s.over === 'roof') { Scene.surge(false); Scene.set({ loc: place, party: [], buried: true, walk: false }); $('clock').textContent = 'Через день'; $('deep').textContent = ''; }
      document.body.className = 'over'; shownStart = false; $('play').hidden = $('start').hidden = true; $('hud').hidden = $('end').hidden = false;
      const left = s.leftCity, ppl = [['Вы', !dead], ...s.comp.map(c => [c.name + ', ' + c.who, c.ok])], back = checks.slice(-3).reverse(), n = Object.keys(ENDINGS).filter(i => found[i]).length;
      $('end').innerHTML = `<div class="top"><div><h1>${esc(e.title)}</h1><p>${esc(e.text)}</p>
        <div class="go">${dead || s.lost.length ? back.map((c, i) => `<button type="button" id="back${i}" data-back="${checks.length - 1 - i}">Вернуться: ${esc(c.label)}</button>`).join('') : ''}<button type="button" class="solid" id="again">Начать заново</button></div>
        <h2>Как было на самом деле</h2><p>${esc(e.fact)}</p>
        <h2>Что решило исход</h2><p>${esc(reason(left))}</p></div>
        <div><svg id="endmap" role="img" aria-label="Карта: ваш путь, область пепла и смертельный поток"></svg><p class="small" style="margin-top:8px">${s.route.length > 1 ? 'Синяя линия: ваш путь. ' : ''}Серое: куда ветер нёс пемзу. Красное: докуда к утру дошли раскалённые потоки, примерно.</p>
        <ul class="people">${ppl.map(([a, ok]) => `<li class="${ok ? '' : 'no'}">${esc(a)}<b>${ok ? 'спасение' : 'гибель'}</b></li>`).join('')}${[...new Set(s.saved)].map(x => `<li>Ушли благодаря вам: ${esc(x)}</li>`).join('')}</ul></div></div>
        <h2>Открыто исходов: ${n} из ${Object.keys(ENDINGS).length}</h2><ul id="found">${Object.entries(ENDINGS).map(([i, x]) => `<li class="${found[i] ? 'yes' : ''}">${found[i] ? esc(x.name) : x.dead ? 'Неизвестная гибель' : 'Неизвестное спасение'}</li>`).join('')}</ul>
        <h2>Насколько это точно</h2><p>Часы в игре идут по классической реконструкции: первый поток около часа ночи, гибель Помпей около половины восьмого утра. Новые исследования неаполитанских вулканологов растягивают извержение с 19 до 32 часов и сдвигают часть событий. Рукописи Плиния называют 24 августа, но находки, среди них надпись углём от 17 октября, говорят скорее об осени.</p>`;
      drawMap($('endmap'), 'bay', true); $('endmap').id = 'map2'; const m = $('map2'); m.style.cssText = 'display:block;width:100%;border:3px solid #1c100e;border-radius:3px;font:500 13px "Alegreya Sans",sans-serif';
      scrollTo({ top: 0 }); $('end').focus({ preventScroll: true });
    }
  }
  function reason(left) {
    if (s.over === 'roof') return 'Вы остались под плоской крышей, когда на ней лежало уже больше полуметра камня. Скрип балок был предупреждением.';
    if (left == null) return 'Вы так и не вышли из города. До полуночи это ещё можно было сделать пешком через южные ворота, хотя с каждым часом дорога становилась тяжелее.';
    const d = depthAt(left, 'home'), a = `Вы вышли из города в ${clock(left)}, когда на улицах лежало ${d < .02 ? 'ещё почти ничего' : metres(d).replace('пемзы ', '') + ' пемзы'}. `;
    return a + ({ neapolis: 'Дорога под горой была опасна, но вы прошли её раньше первого потока.', nuceria: 'Восточная дорога вывела вас из-под облака, и потоки туда не дошли.', surrentum: 'Горы за Стабиями встали между вами и вулканом.', stabiae: 'Вас спасли расстояние и дыхание, которое вы сберегли.', hercul: 'Чистые крыши Геркуланума обманывали: опасность там шла не с неба, а по склону. Нужно было идти дальше, в Неаполь, до часа ночи.', road: 'Выйти раньше на два-три часа значило бы оказаться уже далеко.', north: 'Северные ворота стояли ближе всех к горе.', pliny: 'Без мокрой ткани и сил последний час в Стабиях не пережить.', spent: 'Без защиты для головы, отдыха и воды человек выдерживал под камнепадом всего несколько часов.', choke: 'Мокрая ткань на лице втрое уменьшает вред от пепла. Стоила она пяти минут.' }[s.over] || '');
  }

  /* --- звук: шум вулкана и стук пемзы, без файлов --- */
  let ac = null, low, hiss, timer; const sound = async () => {
    const b = $('sound'), on = b.getAttribute('aria-pressed') !== 'true';
    try {
      if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); const len = ac.sampleRate * 4, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0); let v = 0; for (let i = 0; i < len; i++) { v = v * .985 + (Math.random() * 2 - 1) * .015; d[i] = v * 5 + (Math.random() < .0012 ? Math.random() * .9 : 0); } const mk = (type, f) => { const n = ac.createBufferSource(), q = ac.createBiquadFilter(), a = ac.createGain(); n.buffer = buf; n.loop = true; q.type = type; q.frequency.value = f; a.gain.value = 0; n.connect(q).connect(a).connect(ac.destination); n.start(); return a; }; low = mk('lowpass', 90); hiss = mk('highpass', 1800); }
      await (on ? ac.resume() : ac.suspend());
      b.setAttribute('aria-pressed', on); b.textContent = on ? 'Выключить звук' : 'Включить звук'; clearInterval(timer);
      if (on) { const upd = () => { const t = s && !shownStart ? s.t : 0, l = s ? s.loc : 'forum', ins = s && LOC[l].inside; low.gain.setTargetAtTime(1.1 + (t > 600 ? .9 : 0) + Math.random() * .7, ac.currentTime, .8); hiss.gain.setTargetAtTime(t > 25 && t < 1060 && !(s && s.over) ? (ins ? .12 : .5) * Math.min(1, (FALL[l] || 0) + .05) : 0, ac.currentTime, .6); }; upd(); timer = setInterval(upd, 900); }
    } catch { b.textContent = 'Звук недоступен'; b.disabled = true; }
  };

  /* --- начало --- */
  function home() {
    shownStart = true; busy = false; Scene.surge(false); document.body.className = 'intro'; $('play').hidden = $('end').hidden = $('hud').hidden = true; $('start').hidden = false;
    Scene.set({ loc: 'forum', t: 0, win: false, walk: false, buried: false, party: [{ tunic: '#c9c2b2', h: 1, long: 1 }, { tunic: '#7fb7bf', h: .72 }, { tunic: '#d9a441', h: 1 }] });
    const n = Object.keys(found).length;
    $('resume').innerHTML = (s && !s.over ? `<button type="button" class="solid" id="cont">Продолжить: ${esc(ROLES[s.role].name)}, ${clock(s.t)}</button>` : '') + (n ? `<p>Открыто исходов: ${n} из ${Object.keys(ENDINGS).length}</p>` : '');
  }
  function begin(role) { s = newGame(role); checks = []; packOpen = false; Scene.surge(false); mark('начало'); paint(); render(); persist(); scrollTo({ top: 0 }); Scene.shake(); }
  $('roles').innerHTML = Object.entries(ROLES).map(([i, r]) => `<button type="button" id="role-${i}" data-role="${i}"><canvas width="600" height="300" data-p="${i}" aria-hidden="true"></canvas><b>${r.name}</b><span>${r.who}</span><i>${r.plus}</i><i>${r.minus}</i></button>`).join('');
  document.querySelectorAll('[data-p]').forEach(c => { const g = newGame(c.dataset.p, 1); if (g.role === 'doctor') g.comp.push({ id: 'gaius', tunic: '#a5583f', ok: true }); Scene.portrait(c, partyOf(g)); });

  document.addEventListener('click', e => {
    const b = e.target.closest('button,[data-go]'); if (!b || b.disabled) return; const d = b.dataset;
    if (b.id === 'sound') return sound(); if (busy) return;
    if (d.role) begin(d.role); else if (d.act) act(acts[d.act]); else if (d.go) go(d.go); else if (d.use) { useItem(s, d.use); paint(); render(); persist(); }
    else if (b.id === 'packgo') packGo(); else if (b.id === 'cont') { paint(); render(); persist(); } else if (b.id === 'again') { s = null; home(); persist(); scrollTo({ top: 0 }); }
    else if (b.id === 'restart') { home(); persist(); scrollTo({ top: 0 }); }
    else if (d.back) { const c = checks[+d.back]; checks.length = +d.back; s = JSON.parse(c.s); s.seed = Date.now() | 0; Scene.surge(false); paint(); render(); persist(); }
  });
  document.addEventListener('change', e => { if (e.target.closest('#pack')) packSum(); });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.go && e.target.tagName !== 'BUTTON') { e.preventDefault(); return go(e.target.dataset.go); }
    if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !$('play').hidden && !busy) $('opt' + e.key)?.click();
  });

  Scene.mount($('scene'));
  const boot = d => {
    let v = d && d.found ? d : null; if (!v) try { v = JSON.parse(localStorage.getItem(KEY)); } catch {}
    if (v) { s = v.s || null; checks = v.checks || []; found = v.found || {}; }
    if (d && d.s && d.start === false) { if (s.over) finale(); else { paint(); render(); } } else home();
    window.claude?.hot?.snapshot?.(state);
  };
  const hot = window.claude?.hot; hot?.ready ? hot.ready(boot) : boot(hot?.data ?? {});
})();
