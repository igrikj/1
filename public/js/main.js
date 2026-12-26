import { createGL, loadTexture } from './gl.js';
import { buildWorld, FIRE, POSTS } from './world.js';
import { Renderer } from './renderer.js';
import { Sound } from './audio.js';
import { Game, IDS } from './game.js';
import { Hud } from './hud.js';
import { Net, canPlayTogether } from './net.js';
import { CAST } from './cast.js';
import { mul, mad, clamp, lerp, smooth, lookBasis } from './math.js';
const $ = (id) => document.getElementById(id),
  Q = new URLSearchParams(location.search),
  TEST = Q.has('test');
const cv = $('view'),
  touch = matchMedia('(pointer:coarse)').matches;
const store = {
  get: (k, d) => {
    try {
      return JSON.parse(localStorage.getItem('fog4.' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem('fog4.' + k, JSON.stringify(v));
    } catch {}
  },
};
async function boot() {
  const gl = createGL(cv),
    base = 'assets/',
    two = (p, l) => l.flatMap((k) => [p + k + '_col', p + k + '_nrm']),
    names = [
      ...two('', ['leaf', 'litter', 'oak', 'pine', 'birch', 'rock', 'spruce', 'vest', 'soil']),
      'skin_m',
      'skin_f',
      'hair_col',
      ...two('s_', ['stump', 'trunk', 'wreck', 'branch', 'bark', 'rock', 'fern', 'crate', 'radio', 'radiob', 'therm', 'pit']),
    ];
  let got = 0;
  const total = 44.7e6,
    tick = (n) => {
      got += n;
      $('bar').style.width = Math.min(100, (got / total) * 100) + '%';
      $('load').textContent = `Загрузка леса: ${(got / 1e6).toFixed(1)} из ${(total / 1e6).toFixed(0)} МБ`;
    };
  const text = async (n) => {
      const r = await fetch(base + n + '.txt');
      if (!r.ok) throw new Error(n + ' ' + r.status);
      const t = await r.text();
      tick(t.length);
      return t;
    },
    bin = async (n) => {
      // geometry travels as base64 text, see tools/pack_geometry.py
      const s = atob(await text(n)),
        b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return b.buffer;
    },
    js = (n) => fetch(base + n + '.json').then((r) => r.json());
  const [mb, mj, pb, pj, vt, vj, ...tx] = await Promise.all([
    bin('models'),
    js('models'),
    bin('people'),
    js('people'),
    TEST ? '' : text('voices').catch(() => ''),
    js('voices').catch(() => ({})),
    ...names.map((n) => loadTexture(gl, base + n + '.webp', tick, touch ? (n.startsWith('s_') ? 512 : 1024) : 4096)),
  ]);
  const assets = {
    models: { bin: mb, json: mj },
    people: { bin: pb, json: pj },
    tex: Object.fromEntries(names.map((n, i) => [n, tx[i]])),
    small: touch,
  };
  $('load').textContent = 'Выращиваю деревья…';
  await new Promise((r) => setTimeout(r));
  const W = buildWorld(7),
    R = new Renderer(gl, assets, W, Q.get('q') || store.get('quality', touch ? 'mid' : 'high')),
    hud = new Hud();
  for (let left = 1; left;) {
    left = R.compile();
    if (!TEST) await new Promise((r) => setTimeout(r));
  }
  const G = (window.G = { W, R, hud, t: 0, paused: true });
  let char = IDS.includes(Q.get('as')) ? Q.get('as') : store.get('who', 'tema');
  if (!IDS.includes(char)) char = 'tema';
  let net = null,
    again = () => location.reload();
  // --- the game talks through these ----------------------------------------------------------------------------------
  const rel = (x, z) => {
    const m = g.me.pos,
      a = W.wrap(x, m[0]),
      b = W.wrap(z, m[2]),
      c = Math.cos(g.sy),
      s = Math.sin(g.sy);
    return [b * s - a * c, b * c + a * s];
  };
  const dur = (k) => vj[k]?.[1] ?? 2;
  const FX = {
    say(key, who, x, z, loud) {
      const r = rel(x, z),
        d = Math.hypot(...r),
        own = who === g.id;
      G.sound?.talk(key, r, { own, loud, odd: who === 'X' && !/^boy/.test(key) });
      if (d < (loud ? 60 : 22)) hud.say(key, who === 'X' ? g.X?.as : who, dur(key), d > 12);
      if (d > 9 && !own) hud.ripple(r, /^tape/.test(key) ? 1 : 0);
    },
    sfx: (n, x, z, v) => G.sound?.sfx(n, rel(x, z), v),
    black(t) {
      for (const p of g.everyone) p.bulb.out = clamp(+t || 0, 0, 4);
      G.sound?.sfx('t_pop', [0, 0.5], 0.9);
    },
    toast: (id) => hud.toast(id),
    rip: (x, z, k) => hud.ripple(rel(x, z), k),
    gest: (id, k) => g.ent(id)?.gesture(k),
    trip: (id) => {
      const p = g.P[id];
      if (p && p !== g.me && !g.host) g.trip(p);
    },
    got: () => {},
    gift(id, n) {
      if (id === '*' || id === g.id) g.bat += clamp(n | 0, 0, 3);
      G.sound?.sfx('take', [0, 0.6], 0.8);
    },
    tp(id, x, z) {
      if (id !== g.id || g.host) return;
      const m = g.me.pos;
      g.me.place(m[0] + W.wrap(x, m[0]), m[2] + W.wrap(z, m[2]));
      hud.toast('taken');
    },
    note: (n) => hud.note(n),
    face: () => {},
    end(kind, as, t, st) {
      if (g.over) return;
      g.over = kind;
      document.exitPointerLock?.();
      setTimeout(() => hud.end(kind, as, t, st, () => again()), 1600);
    },
  };
  const fx = (k, ...a) => {
    G.log?.push([+g?.t.toFixed(1), k, ...a]);
    if (Object.hasOwn(FX, k)) FX[k](...a);
  };
  let g = null;
  const fresh = (me) => {
    g = G.g = new Game(W, Object.fromEntries(IDS.map((i) => [i, { info: pj[i].info, bones: pj[i].bones }])), {
      me,
      fx,
      dur,
      seed: +Q.get('seed') || 0,
    });
    g.me.update(0, W);
    g.list.forEach((p) => p.update(0, W));
    slots.length = 0;
    puffs.length = 0;
  };
  // --- picture -------------------------------------------------------------------------------------------------------
  const inp = (G.inp = { yaw: 0, pitch: -0.13, x: 0, y: 0, run: 0, keys: {} }),
    look = R.look,
    slots = [],
    puffs = [];
  let fovK = store.get('fov', 1),
    cry = 3;
  look.sig = store.get('fog', 0.15);
  look.noise = store.get('noise', 1);
  G.step = (dt) => {
    G.t += dt;
    const k = inp.keys;
    g.step(dt, {
      yaw: inp.yaw,
      pitch: inp.pitch,
      x: (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + inp.x,
      y: (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + inp.y,
      run: k.ShiftLeft || inp.run,
    });
    // snow: cover, falling, on clothes, thaw round the fire
    const s = g.snowT;
    R.snow = s < 0 ? [0, 0, 0, 0] : [smooth(4, 110, s), smooth(0, 14, s) * (1 - 0.6 * g.fire), smooth(8, 90, s) * 0.8, 0];
    // footsteps, tracks and breath; the Extra leaves neither
    const m = g.me,
      cold = R.snow[0] > 0.02;
    for (const p of g.everyone) {
      const ghost = p === g.X;
      for (const [a, e, yaw, i] of p.steps) {
        if (!ghost || R.snow[0] < 0.1) G.sound?.step(rel(a[0], a[2]), e * (p === m ? 0.42 : 0.9));
        if (!ghost && R.snow[0] > 0.1) R.prints.push([a[0], a[2], yaw, 0.06, 0.165, 0.6 + 0.4 * R.snow[0], i ? 1 : -1]);
      }
      p.steps.length = 0;
      p.breath += dt * (p.v > 1.6 ? 0.55 : 0.3);
      if (p.breath > 1) {
        p.breath -= 1;
        if (cold && !ghost && p.mouth) p.puff = 6;
      }
      if (p.puff > 0 && Math.floor(p.puff) !== Math.floor((p.puff -= dt * 11)) && puffs.length < 24) {
        const y = p.yaw + p.look[0];
        puffs.push({
          p: p.mouth.slice(),
          v: [
            Math.sin(y) * 0.8 + (Math.random() - 0.5) * 0.16,
            -0.12 + Math.random() * 0.12,
            Math.cos(y) * 0.8 + (Math.random() - 0.5) * 0.16,
          ],
          r: 0.03,
          a: 0,
          t: 0,
        });
      }
    }
    for (const u of puffs) {
      u.t += dt;
      const f = Math.exp(-u.t * 2.4);
      for (let i = 0; i < 3; i++) u.p[i] += (u.v[i] * f + (i === 1 ? 0.07 : 0)) * dt;
      u.r = 0.03 + 0.17 * (1 - Math.exp(-u.t * 1.4));
      u.a = smooth(0, 0.12, u.t) * (1 - smooth(0.3, 1.9, u.t)) * 0.42;
    }
    for (let i = puffs.length; i--;) if (puffs[i].t > 1.9) puffs.splice(i, 1);
    // the nearest silent post crackles now and then
    if (g.ph === 2 && !g.tape && (cry -= dt) < 0) {
      cry = 5 + Math.random() * 4;
      let b = null,
        n = 1e9;
      W.posts.forEach((p, i) => {
        const d = Math.hypot(...rel(p.x, p.z));
        if (g.posts[i] < 1 && d < n) {
          n = d;
          b = p;
        }
      });
      if (b) {
        const r = rel(b.x, b.z);
        G.sound?.sfx('radio', r, 1.3);
        G.sound?.sfx('horn', r, 1);
        if (n > 5) hud.ripple(r, 1);
      }
    }
    if (G.sound) {
      G.sound.snowK = smooth(0.15, 0.6, R.snow[0]);
      G.sound.update(dt, m.v);
      const near = W.posts.reduce((b, p) => Math.min(b, Math.hypot(...rel(p.x, p.z))), 99),
        x = g.X && !g.X.gone ? Math.hypot(...rel(g.X.pos[0], g.X.pos[2])) : 99;
      G.sound.near(
        [Math.hypot(...rel(...FIRE)), g.fire],
        [near, g.ph >= 2 && g.ph < 3 ? 1 : 0.15],
        g.crank ? 0.6 : 0,
        g.X?.extra ? 1 : smooth(8, 2.5, x) * 0.7,
      );
    }
  };
  G.camera = () => {
    const me = g.me,
      s = me.sway,
      t = G.t,
      v = 1 + me.v * 0.35,
      dn = me.down;
    const yaw = g.sy + s[0] * 0.62 * v,
      pit = g.sp - s[1] * 1.0 * v - dn * 0.45,
      d = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)],
      B = lookBasis(d),
      ro = s[2] * 0.9 * v + 0.012 * Math.sin(t * 0.7) + dn * 0.55,
      c = Math.cos(ro),
      n = Math.sin(ro);
    return { cam: me.camPos.slice(), R: [mad(mul(B[0], c), B[1], n), mad(mul(B[1], c), B[0], -n), B[2]] };
  };
  // four shadowed lights: mine and the three nearest burning ones, everybody keeps their slot while they can
  const dark = { pos: [0, 50, 0], dir: [0, 1, 0], hot: 0.2, cos: 0.7, col: [1, 1, 1], I: 0 };
  const lights = (cam) => {
    const L = g.everyone.filter((p) => p !== g.me);
    for (const p of g.everyone) {
      if (p.bulb.level > 0.05) p.lit = G.t;
      p.lightIndex = -1;
    }
    const near = L.filter((p) => G.t - (p.lit ?? -9) < 1.5)
      .sort((a, b) => Math.hypot(a.pos[0] - cam[0], a.pos[2] - cam[2]) - Math.hypot(b.pos[0] - cam[0], b.pos[2] - cam[2]))
      .slice(0, 3);
    const now = [g.me, 0, 0, 0];
    for (let i = 1; i < 4; i++) if (near.includes(slots[i])) now[i] = slots[i];
    for (const p of near) if (!now.includes(p)) now[now.indexOf(0)] = p;
    return now.map((p, i) => {
      const fresh_ = slots[i] !== p;
      slots[i] = p;
      if (!p) return dark;
      p.lightIndex = i;
      const b = p.c.beam;
      return {
        ...b,
        ...(i ? {} : { hot: 0.15, cos: Math.cos(0.82) }),
        pos: p.lightPos,
        dir: p.lightDir,
        col: p.bulb.tint(b.col),
        I: (i ? b.I : 0.72) * p.bulb.level,
        fresh: fresh_,
      };
    });
  };
  const lamps = (cam) => {
    const L = W.posts.map((p, i) => {
      const done = g.posts[i] >= 1,
        blink = done ? 1 : (G.t * 0.55 + i * 0.3) % 1 < 0.42 ? 1 : 0.06,
        live = g.ph >= 2 || done;
      return { pos: near(p.lamp, cam), col: done ? [0.25, 1, 0.4] : [1, 0.1, 0.05], I: live ? 0.05 * blink : 0, r: 0.05 };
    });
    L.sort((a, b) => Math.hypot(a.pos[0] - cam[0], a.pos[2] - cam[2]) - Math.hypot(b.pos[0] - cam[0], b.pos[2] - cam[2]));
    if (g.fire > 0)
      L.unshift({
        pos: near([FIRE[0], W.height(...FIRE) + 0.5, FIRE[1]], cam),
        col: [1, 0.46, 0.13],
        I: g.fire * (0.36 + 0.05 * Math.sin(G.t * 11) + 0.04 * Math.sin(G.t * 17.3 + 1)),
        r: 0.3,
      });
    return L.slice(0, 4).filter((l) => l.I > 0);
  };
  const near = (p, c) => [c[0] + W.wrap(p[0], c[0]), p[1], c[2] + W.wrap(p[2], c[2])];
  G.draw = (dt) => {
    const c = G.camOverride || G.camera(),
      a = R.asp,
      base = 0.8 * fovK,
      tx_ = a > 1 ? base * Math.min(a, 2.1) * 0.92 : base * 0.78,
      tan = G.tan || [tx_, tx_ / a];
    R.render(
      {
        ...c,
        tan,
        people: g.everyone,
        time: G.t,
        snapExposure: G.snap,
        lights: lights(c.cam),
        lamps: lamps(c.cam),
        puffs,
        fire: g.fire > 0 ? { pos: near([FIRE[0], W.height(...FIRE) + 0.02, FIRE[1]], c.cam), I: g.fire } : null,
      },
      dt,
    );
  };
  const size = () => {
    const b = cv.getBoundingClientRect(),
      d = Math.min(devicePixelRatio || 1, touch ? 2 : 1.5),
      w = Math.max(2, Math.round(b.width * d)),
      h = Math.max(2, Math.round(b.height * d));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    R.resize(w, h, G.dyn || 1);
  };
  G.size = size;
  G.fresh = fresh;
  fresh(char);
  size();
  if (TEST) {
    document.body.classList.add('test');
    G.ready = true;
    return;
  }
  // --- who are you ---------------------------------------------------------------------------------------------------
  const chips = {},
    hint = { tema: 'спокойный', lera: 'скептик', gosha: 'голодный', max: 'штурман' },
    dot = { tema: '#b98a2e', lera: '#c1382d', gosha: '#e08a1e', max: '#b9b9b2' };
  const choose = (id) => {
    char = id;
    store.set('who', id);
    for (const c of IDS) chips[c].setAttribute('aria-pressed', c === id);
    if (net) net.pick(id);
    if (g.id !== id && !document.body.classList.contains('play')) fresh(id);
  };
  for (const c of CAST) {
    const b = document.createElement('button'),
      s = document.createElement('small');
    b.type = 'button';
    b.style.setProperty('--c', dot[c.id]);
    s.textContent = hint[c.id];
    b.append(c.name, s);
    b.onclick = () => choose(c.id);
    $('who').append((chips[c.id] = b));
  }
  choose(char);
  const start = async () => {
    if (document.body.classList.contains('play')) return;
    inp.yaw = g.sy = 0;
    fresh(net ? g.id : char);
    if (net) {
      // everybody begins at a place of their own
      const n = net.people().findIndex((p) => p.me);
      if (n > 0) g.me.place(W.start[0] + [0, 1.5, -1.5, 2.6][n], W.start[1] - 4.2 - (n > 2 ? 1 : 0), 0);
      net.start();
    }
    document.body.classList.add('play');
    G.paused = false;
    wake();
    if (!touch)
      try {
        await cv.requestPointerLock();
      } catch {}
  };
  const wake = () => {
    if (!G.sound && store.get('sound', true))
      try {
        G.sound = new Sound();
        if (vt) G.sound.voices(vt, vj).catch((e) => console.warn('voices', e));
      } catch {}
    G.sound?.c.resume();
  };
  $('start').disabled = false;
  $('start').textContent = 'Войти в лес';
  $('load').textContent = touch
    ? 'Левый палец: идти, правый: смотреть. Лучше в наушниках'
    : 'WASD: идти, мышь: смотреть, Shift: бежать, F: фонарь, V: голос, ЛКМ: бросить, E: действие';
  $('start').onclick = start;
  // another night: back to the title, nothing is loaded twice
  again = () => {
    net?.leave();
    net = G.net = null;
    G.paused = true;
    $('end').classList.remove('on');
    $('end').hidden = true;
    document.body.classList.remove('play');
    for (const id of ['subs', 'rip', 'notes', 'net']) $(id).replaceChildren();
    $('notesbox').hidden = true;
    $('toast').classList.remove('on');
    hud.goal('');
    $('start').textContent = 'Войти в лес';
    $('join').disabled = $('code').disabled = false;
    for (const c of IDS) chips[c].disabled = false;
    R.clearTracks();
    fresh(char);
    choose(char);
    inp.x = inp.y = inp.run = 0;
  };
  // --- together ------------------------------------------------------------------------------------------------------
  canPlayTogether().then((ok) => {
    $('friends').disabled = !ok;
    if (!ok) $('friends').hidden = true;
  });
  $('friends').onclick = () => {
    $('lobby').hidden = false;
    $('code').value ||= ['туман', 'термос', 'шишка', 'ёжик', 'фонарь'][(Math.random() * 5) | 0];
    $('code').focus({ preventScroll: true });
  };
  const slug = (s) =>
    [...new TextEncoder().encode(s.trim().toLowerCase())]
      .map((b) => b.toString(36))
      .join('')
      .slice(0, 40) || 'les';
  $('join').onclick = async () => {
    $('join').disabled = true;
    $('net').textContent = 'Ищу своих…';
    wake();
    const n = await Net.join(slug($('code').value), char).catch(() => null);
    if (!n) {
      $('join').disabled = false;
      $('net').textContent = 'Не получилось подключиться. Можно играть одному';
      return;
    }
    net = G.net = n;
    $('code').disabled = true;
    const list = () => {
      if (document.body.classList.contains('play')) return;
      setTimeout(list, 300);
      const L = net.people(),
        me = L.find((p) => p.me),
        on = L.some((p) => p.d.on);
      if (!me) {
        $('net').textContent = 'Здесь уже четверо. Возьмите другое слово';
        return;
      }
      for (const c of IDS) {
        const o = L.find((p) => p.c === c && !p.me);
        chips[c].disabled = !!o;
        chips[c].setAttribute('aria-pressed', c === me.c);
      }
      if (me.c !== g.id) fresh(me.c);
      $('net').textContent =
        `Собрались: ${L.map((p) => CAST.find((c) => c.id === p.c).name + (p.me ? ' (ты)' : '')).join(', ')}. ${on ? 'Игра идёт, заходи' : L[0].me ? 'Начинай, когда все здесь' : 'Начнёт тот, кто пришёл первым'}. За остальных ходит компьютер`;
      $('start').textContent = L[0].me && !on ? 'Начать всем' : 'Войти в лес';
      if (on && !L[0].me && !net.auto) {
        net.auto = 1;
        start();
      }
    };
    list();
  };
  // --- input ---------------------------------------------------------------------------------------------------------
  let hold = null; // { i, k, c }
  const press = (i) => {
      const c = acts[i];
      if (!c || hold) return;
      hold = { i, k: 0, key: c.k + c.a };
    },
    unpress = () => {
      hold = null;
      g.crank = 0;
    };
  let acts = [];
  const doing = (dt) => {
    acts = g.context();
    if (hold) {
      const c = acts[hold.i];
      if (!c || c.k + c.a !== hold.key) unpress();
      else if (c.k === 'crank') {
        g.crank = c.a + 1;
        g.me.cranking = g.crank;
      } else if ((hold.k += dt / c.hold) >= 1) {
        unpress();
        g.use(c);
      }
    }
    if (!g.crank) g.me.cranking = 0;
    const c = acts.findIndex((x) => x.k === 'crank');
    hud.actions(acts, hold, c >= 0 ? g.posts[acts[c].a] : 0);
  };
  $('acts').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    try {
      $('acts').setPointerCapture(e.pointerId);
    } catch {}
    press(+b.dataset.i);
  });
  for (const t of ['pointerup', 'pointercancel']) $('acts').addEventListener(t, unpress);
  $('torch').onclick = () => g.torch();
  $('voice').onclick = () => g.voice();
  $('throw').onclick = () => g.throwIt();
  addEventListener('contextmenu', (e) => e.target.tagName !== 'INPUT' && e.preventDefault());
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || !document.body.classList.contains('play')) return;
    inp.keys[e.code] = 1;
    if (!e.repeat) {
      if (e.code === 'KeyF') g.torch();
      if (e.code === 'KeyV') g.voice();
      if (e.code === 'KeyR') g.throwIt();
      if (e.code === 'KeyE') press(0);
      if (e.code === 'KeyQ') press(1);
    }
    if (/Arrow|Space/.test(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    inp.keys[e.code] = 0;
    if (/Key[EQ]/.test(e.code)) unpress();
  });
  addEventListener('blur', () => {
    inp.keys = {};
    unpress();
  });
  const turn = (dx, dy, s) => {
    inp.yaw -= dx * s;
    inp.pitch = clamp(inp.pitch - dy * s, -1.15, 0.75);
  };
  cv.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === cv) turn(e.movementX, e.movementY, 0.0021);
    else if (e.buttons & 1) turn(e.movementX, e.movementY, 0.004);
  });
  cv.addEventListener('mousedown', (e) => {
    if (touch || G.paused) return;
    if (document.pointerLockElement === cv) {
      if (e.button === 0) g.throwIt();
    } else cv.requestPointerLock()?.catch?.(() => {});
  });
  const T = {},
    st = $('stick');
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    cv.setPointerCapture(e.pointerId);
    const L = e.clientX < innerWidth * 0.45;
    T[e.pointerId] = { L, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY };
    if (L) st.style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`;
  });
  cv.addEventListener('pointermove', (e) => {
    const p = T[e.pointerId];
    if (!p) return;
    if (p.L) {
      const dx = (e.clientX - p.ox) / 56,
        dy = (e.clientY - p.oy) / 56,
        l = Math.max(1, Math.hypot(dx, dy));
      inp.x = dx / l;
      inp.y = -dy / l;
      inp.run = Math.hypot(dx, dy) > 1.7;
      st.firstElementChild.style.transform = `translate(${(dx / l) * 38}px,${(dy / l) * 38}px)`;
    } else {
      turn(e.clientX - p.x, e.clientY - p.y, 0.0052);
      p.x = e.clientX;
      p.y = e.clientY;
    }
  });
  const end = (e) => {
    const p = T[e.pointerId];
    if (p?.L) {
      inp.x = inp.y = inp.run = 0;
      st.style.display = 'none';
      st.firstElementChild.style.transform = '';
    }
    delete T[e.pointerId];
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  // --- settings ------------------------------------------------------------------------------------------------------
  $('gear').onclick = () => {
    const o = $('panel').toggleAttribute('hidden');
    $('gear').setAttribute('aria-expanded', !o);
    if (!o) document.exitPointerLock?.();
  };
  const quality = (n, auto) => {
    if (!auto) store.set('chosen', 1);
    if (n !== R.qn) {
      R.setQuality(n);
      G.dyn = 1;
      size();
    }
    store.set('quality', n);
    document.querySelectorAll('[data-q]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.q === n));
  };
  document.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => quality(b.dataset.q)));
  quality(R.qn, 1);
  const slide = (id, v, f) => {
    const e = $(id);
    e.value = v;
    e.oninput = () => {
      f(+e.value);
      store.set(id, +e.value);
    };
  };
  slide('fog', look.sig, (v) => (look.sig = v));
  slide('noise', look.noise, (v) => {
    look.noise = v;
    look.codec = clamp(v, 0.25, 1.6);
  });
  slide('fov', fovK, (v) => (fovK = v));
  $('sound').checked = store.get('sound', true);
  $('sound').onchange = (e) => {
    store.set('sound', e.target.checked);
    if (e.target.checked) wake();
    if (G.sound) G.sound.out.gain.value = e.target.checked ? 0.9 : 0;
  };
  // --- loop: resolution follows the frame time -------------------------------------------------------------------------
  let last = performance.now(),
    avg = 16,
    held = 0;
  G.dyn = 1;
  const loop = (now) => {
    requestAnimationFrame(loop);
    const ms = Math.min(120, now - last);
    last = now;
    if (document.hidden && !net?.live) return;
    avg = lerp(avg, ms, 0.05);
    held += ms;
    if (held > 1500) {
      const k = touch ? 30 : 21;
      if (avg > k && G.dyn > 0.55) {
        G.dyn = Math.max(0.55, G.dyn - 0.1);
        held = 0;
      } else if (avg > k * 1.5 && !G.paused && !store.get('chosen', 0) && R.qn !== 'low') {
        quality(R.qn === 'mid' ? 'low' : 'mid', 1);
        held = -2500;
      } else if (avg < k * 0.62 && G.dyn < 1) {
        G.dyn = Math.min(1, G.dyn + 0.05);
        held = -2500;
      }
      $('fps').textContent = `${Math.round(1000 / avg)} к/с, ${R.w}×${R.h}`;
      if (held > 1500) held = 0;
    }
    size();
    const dt = Math.min(0.05, ms / 1000);
    if (G.paused) {
      // behind the title: the four of them stand in the glade, nothing begins yet
      inp.yaw = 0.1 * Math.sin(now * 0.00023);
      g.begun = 1;
    } else {
      if (net?.live) net.sync(g, now);
      doing(dt);
      hud.goal(g.over ? '' : g.goal());
      hud.status(g);
    }
    G.step(dt);
    G.draw(dt);
  };
  requestAnimationFrame(loop);
}
boot().catch((e) => {
  console.error(e);
  $('load').textContent = 'Не запустилось: ' + String(e.message).split('\n')[0];
  window.G = { error: String(e.message) };
});
