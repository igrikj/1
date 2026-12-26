// Everything on top of the picture: goal, subtitles, where a sound came from, buttons, the end screen. Text from other players goes in as text only.
import { CAST } from './cast.js';
import { SPEAKER, LINES } from './lines.js';
import { TOAST } from './game.js';
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
export const ENDS = {
  four: [
    'Вышли четверо',
    'Рассвело на опушке. Посчитались на остановке, потом в автобусе, потом ещё раз у подъезда. Четверо. Гоша всю дорогу держал термос двумя руками.',
  ],
  five: [
    'Вышли пятеро',
    'В автобусе водитель взял деньги за пятерых. Никто не спорил. Дома у каждого оказалась лишняя пара мокрых ботинок у двери.',
  ],
  three: [
    'Вышли трое',
    'Утром $ снял куртку, и под ней ничего не было. А в лесу до сих пор кто-то кричит знакомым голосом, что с вами кто-то другой.',
  ],
  tea: [
    'Пятая кружка',
    'Лёша пил чай маленькими глотками и рассказывал, где в этом лесу сухо и какие корни не держат. Когда рассвело, у костра стояло пять кружек, все пустые. Его наконец посчитали.',
  ],
};
// [voice, hit, wrong, right, slap, bat, crank, dist, trip, help]
const AWARDS = [
  [1, 3, 'Снайпер: попаданий шишкой', 'Меткость по друзьям'],
  [2, 1, 'Параноик: обвинений своих', 'Доверяй, но проверяй'],
  [3, 1, 'Счетовод: вычислено Лишних', ''],
  [4, 3, 'Электрик: ударов по фонарю', ''],
  [8, 1, 'Собиратель корней: падений', ''],
  [9, 3, 'Спасатель: спасённых друзей', ''],
  [0, 8, 'Громкоговоритель: криков', ''],
  [6, 14, 'Человек-генератор: секунд у ручки', ''],
  [7, 700, 'Турист: метров по лесу', ''],
];
export class Hud {
  constructor() {
    this.subs = [];
    this.keys = !matchMedia('(pointer:coarse)').matches;
    this.held = null;
    this.goalText = '';
    this.sig = '';
  }
  name(who, key) {
    if (/^boy/.test(key)) return SPEAKER.boy;
    if (/^tape/.test(key)) return SPEAKER[key.split('.')[1]];
    return CAST.find((c) => c.id === who)?.name || SPEAKER.boy;
  }
  say(key, who, d, far) {
    const [cat, by, n] = key.split('.'),
      text = LINES[cat]?.[by]?.[+n];
    if (!text) return;
    const e = el('p');
    e.append(el('b', '', this.name(who, key) + (far ? ', издалека' : '')), document.createTextNode(' ' + text));
    $('subs').append(e);
    this.subs.push(e);
    while (this.subs.length > 3) this.subs.shift().remove();
    setTimeout(
      () => {
        e.classList.add('out');
        setTimeout(() => {
          e.remove();
          this.subs = this.subs.filter((x) => x !== e);
        }, 400);
      },
      d * 1000 + 900,
    );
  }
  toast(id) {
    const t = TOAST[id];
    if (!t) return;
    $('toast').textContent = t;
    $('toast').classList.add('on');
    clearTimeout(this.tt);
    this.tt = setTimeout(() => $('toast').classList.remove('on'), 6500);
  }
  // an arc at the edge of the picture on the side the sound came from; rel = [right, forward]
  ripple(rel, kind) {
    const e = el('i', kind ? 'radio' : ''),
      a = Math.atan2(rel[0], rel[1]);
    e.style.setProperty('--a', a + 'rad');
    e.append(el('s'), el('s'), el('s'));
    $('rip').append(e);
    setTimeout(() => e.remove(), 2600);
  }
  goal(t) {
    if (t === this.goalText) return;
    this.goalText = t;
    $('goal').textContent = t;
    $('goal').classList.remove('new');
    void $('goal').offsetWidth;
    if (t) $('goal').classList.add('new');
  }
  // context actions; hold.k = 0..1
  actions(list, hold, crank) {
    const sig = list.map((c) => c.k + c.a + c.label).join('|'),
      box = $('acts');
    if (sig !== this.sig) {
      this.sig = sig;
      const old = [...box.children];
      list.forEach((c, i) => {
        const b = old[i] || box.appendChild(el('button'));
        b.replaceChildren(el('u'), ...(this.keys ? [el('kbd', '', i ? 'Q' : 'E')] : []), el('span', '', c.label));
        b.dataset.i = i;
      });
      old.slice(list.length).forEach((b) => b.remove());
    }
    [...box.children].forEach((b, i) => {
      const v = list[i]?.k === 'crank' ? crank : hold && hold.i === i ? hold.k : 0;
      b.firstChild.style.transform = `scaleX(${v})`;
    });
  }
  status(g) {
    const b = g.me.bulb,
      ring = $('ring'),
      low = b.ch < 0.25;
    ring.style.strokeDashoffset = 100 * (1 - b.ch);
    $('torch').classList.toggle('low', low);
    $('torch').classList.toggle('bad', b.on && b.faulty);
    $('torch').setAttribute('aria-pressed', b.on);
    $('torch').setAttribute('aria-label', `Фонарь, заряд ${Math.round(b.ch * 100)}%, запасных батареек: ${g.bat}`);
    $('nbat').textContent = g.bat;
    const snow = g.balls > 0.5;
    $('ncone').textContent = snow ? '∞' : g.cones;
    $('throw').classList.toggle('snow', snow);
    $('throw').disabled = !snow && !g.cones;
    $('voice').classList.toggle('wait', g.t < g.voiceAt);
  }
  end(kind, as, t, st, again) {
    const c = CAST.find((x) => x.id === as),
      [title, text] = ENDS[kind] || ENDS.four;
    $('etitle').textContent = title;
    $('etext').textContent = text.replace('$ снял', (c?.name || 'Гоша') + (c?.girl ? ' сняла' : ' снял'));
    const m = Math.floor(t / 60);
    $('etime').textContent = `В лесу: ${m} мин ${t % 60} с`;
    const L = $('eaw');
    L.replaceChildren();
    const given = new Set();
    for (const [i, min, label] of AWARDS) {
      let best = null;
      for (const p of CAST) {
        const a = st?.[p.id];
        if (!Array.isArray(a) || !(a[i + 1] >= min)) continue;
        if (!best || a[i + 1] > best[1]) best = [p, a[i + 1]];
      }
      if (!best || given.size >= 6) continue;
      given.add(i);
      const li = el('li');
      li.append(el('b', '', best[0].name), document.createTextNode(` ${label} ${best[1]}`));
      L.append(li);
    }
    $('end').hidden = false;
    requestAnimationFrame(() => $('end').classList.add('on'));
    $('again').onclick = again;
  }
  note(n) {
    const t = LINES['tape' + n];
    if (!t || document.querySelector(`#notes [data-n="${n}"]`)) return;
    const d = el('p');
    d.dataset.n = n;
    d.textContent = `${t.nik[0]} ${t.vera[0]}`;
    $('notes').append(d);
    $('notesbox').hidden = false;
  }
}
