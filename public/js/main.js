import { createGL, loadTexture } from './gl.js';
import { buildWorld } from './world.js';
import { Person, Friend } from './people.js';
import { Renderer } from './renderer.js';
import { Sound } from './audio.js';
import { add, sub, mul, mad, clamp, lerp, damp, smooth, lookBasis, norm } from './math.js';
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
const C = (h) => h.map((x) => x);
const cloth = (c, r = 0.82, n = 1, mode = 0, f = 260) => ({ col: [...c, 1], par: [r, n, mode, f] });
const wear = (o) => ({
  jacket: { ...cloth(o.jacket, 0.74, 1, 0, 340), col: [...o.jacket, 0.9] },
  sleeveL: cloth(o.jacket, 0.74, 1, o.pipe ? -1 - 0.31 : 0, 340),
  sleeveR: cloth(o.jacket, 0.74, 1, o.pipe ? -1 - 0.31 : 0, 340),
  hood: cloth(
    o.jacket.map((x) => x * 0.9),
    0.78,
    1,
    0,
    340,
  ),
  legL: cloth(o.pants, 0.85, 1, 0, 420),
  legR: cloth(o.pants, 0.85, 1, 0, 420),
  handL: cloth(o.glove || [0.016, 0.016, 0.018], 0.6, 1, 0, 300),
  handR: cloth(o.glove || [0.016, 0.016, 0.018], 0.6, 1, 0, 300),
  beanie: cloth(o.hat, 0.95, 2, 0, 190),
  boots: cloth(o.boots || [0.028, 0.018, 0.012], 0.5, 0.5, 0, 30),
  eyes: { col: [1, 1, 1, 0], par: [0.12, 0, 1, 1] },
  head: { col: [1, 1, 1, 0], par: [0.5, 0, 0, 1] },
  ...(o.vest ? { vest: {} } : {}),
  ...(o.pack
    ? { pack: { ...cloth(o.pack, 0.7, 1.4, -1 - 0.86, 60), col: [...o.pack, 0.7] }, straps: cloth([0.014, 0.014, 0.015], 0.6, 1, 0, 200) }
    : {}),
});
const BEAM = (hot, spill) => ({ hot, cos: Math.cos(spill) });
async function boot() {
  const gl = createGL(cv),
    base = 'assets/',
    names = [
      'leaf_col',
      'leaf_nrm',
      'litter_col',
      'litter_nrm',
      'oak_col',
      'oak_nrm',
      'pine_col',
      'pine_nrm',
      'birch_col',
      'birch_nrm',
      'rock_col',
      'rock_nrm',
      'spruce_col',
      'spruce_nrm',
      'vest_col',
      'vest_nrm',
      'skin_m',
      'skin_f',
      'soil_col',
      'soil_nrm',
      ...['stump', 'trunk', 'wreck', 'branch', 'bark', 'rock', 'fern'].flatMap((k) => ['s_' + k + '_col', 's_' + k + '_nrm']),
    ];
  let got = 0;
  const total = 34.2e6,
    tick = (n) => {
      got += n;
      $('bar').style.width = Math.min(100, (got / total) * 100) + '%';
      $('load').textContent = `Загрузка леса: ${(got / 1e6).toFixed(1)} из ${(total / 1e6).toFixed(0)} МБ`;
    };
  const bin = async (n) => {
      // geometry travels as base64 text, see tools/pack_geometry.py
      const r = await fetch(base + n + '.txt');
      if (!r.ok) throw new Error(n + ' ' + r.status);
      const t = await r.text();
      tick(t.length);
      const s = atob(t),
        b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return b.buffer;
    },
    js = (n) => fetch(base + n + '.json').then((r) => r.json());
  const [mb, mj, pb, pj, ...tx] = await Promise.all([
    bin('models'),
    js('models'),
    bin('people'),
    js('people'),
    ...names.map((n) => loadTexture(gl, base + n + '.webp', tick, touch ? (n.startsWith('s_') ? 512 : 1024) : 4096)),
  ]);
  const assets = { models: { bin: mb, json: mj }, people: { bin: pb, json: pj }, tex: Object.fromEntries(names.map((n, i) => [n, tx[i]])) };
  $('load').textContent = 'Выращиваю деревья…';
  await new Promise((r) => setTimeout(r));
  const W = buildWorld(7),
    S = W.start;
  const rec = store.get('quality', touch ? 'mid' : 'high'),
    R = new Renderer(gl, assets, W, Q.get('q') || rec);
  for (let left = 1; left;) {
    left = R.compile();
    if (!TEST) await new Promise((r) => setTimeout(r));
  }
  const G = (window.G = { W, R, t: 0, paused: true });
  // --- cast --------------------------------------------------------------------------------------------------------
  const me = (G.me = new Person(pj.m, {
    pos: [S[0], 0, S[1] - 4.2],
    yaw: 0,
    rig: 'm',
    seed: 3,
    torch: 'hand',
    cam: [0.015, 0.085, 0.215],
    aimK: 6,
    lean: 0.05,
    mats: wear({ jacket: [0.04, 0.046, 0.04], pants: [0.03, 0.03, 0.036], hat: [0.03, 0.03, 0.03] }),
  }));
  me.isPlayer = true;
  me.lightIndex = 0;
  me.beamO = { ...BEAM(0.15, 0.82), col: [1, 0.975, 0.93], I: 0.72 };
  const F = (G.friends = [
    new Friend(pj.m, {
      rig: 'm',
      pos: [S[0] + 0.15, 0, S[1] - 0.55],
      yaw: 0.35,
      seed: 11,
      phase: 0.2,
      torch: 'hand',
      slot: [0.08, 4.6],
      hold: 5,
      focus: [-0.75, -0.62],
      pace: 0.9,
      mats: wear({ jacket: [0.022, 0.026, 0.024], pants: [0.024, 0.025, 0.03], hat: [0.035, 0.035, 0.038], vest: 1 }),
    }),
    new Friend(pj.f, {
      rig: 'f',
      pos: [S[0] + 3.4, 0, S[1] + 3.0],
      yaw: -0.9,
      seed: 23,
      phase: 0.6,
      torch: 'head',
      tilt: -0.62,
      slot: [0.62, 6.2],
      hold: 3,
      focus: [0.1, -0.35],
      pace: 0.85,
      mats: wear({
        jacket: [0.115, 0.02, 0.014],
        pants: [0.022, 0.024, 0.034],
        hat: [0.2, 0.19, 0.17],
        pack: [0.03, 0.036, 0.026],
        pipe: 1,
      }),
    }),
    new Friend(pj.m, {
      rig: 'm',
      scale: 1.02,
      pos: [S[0] - 3.0, 0, S[1] + 2.6],
      yaw: 1.9,
      seed: 37,
      phase: 0.9,
      torch: 'hand',
      slot: [-0.55, 7.4],
      hold: 4,
      focus: [0.2, -0.58],
      pace: 1,
      leftUp: 1,
      mats: wear({ jacket: [0.02, 0.03, 0.052], pants: [0.032, 0.03, 0.026], hat: [0.09, 0.035, 0.012], vest: 1 }),
    }),
  ]);
  F.forEach((f, i) => {
    f.lightIndex = i + 1;
    f.pos[1] = W.height(f.pos[0], f.pos[2]);
  });
  F[0].beamO = { ...BEAM(0.13, 0.78), col: [0.84, 0.94, 1.08], I: 2.3 };
  F[1].beamO = { ...BEAM(0.17, 0.86), col: [0.8, 0.92, 1.12], I: 2.0 };
  F[2].beamO = { ...BEAM(0.1, 0.72), col: [0.93, 0.97, 1.02], I: 2.6 };
  // --- player ------------------------------------------------------------------------------------------------------
  const inp = (G.inp = { yaw: 0, pitch: -0.13, x: 0, y: 0, run: 0, keys: {} });
  let syaw = 0,
    spitch = -0.13,
    vel = [0, 0],
    shake = 0,
    fovK = store.get('fov', 1);
  const look = R.look;
  look.sig = store.get('fog', 0.15);
  look.noise = store.get('noise', 1);
  const people = [me, ...F];
  G.opts = {};
  G.step = (dt) => {
    G.t += dt;
    const k = inp.keys,
      mx = clamp((k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + inp.x, -1, 1),
      my = clamp((k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + inp.y, -1, 1),
      run = k.ShiftLeft || inp.run,
      sp = run ? 2.7 : 1.35;
    syaw = lerp(syaw, inp.yaw, damp(11, dt));
    spitch = lerp(spitch, inp.pitch, damp(11, dt));
    me.yaw = syaw;
    const f = [Math.sin(syaw), Math.cos(syaw)],
      r = [-f[1], f[0]],
      l = Math.max(1, Math.hypot(mx, my));
    const tv = [((f[0] * my + r[0] * mx * 0.8) * sp) / l, ((f[1] * my + r[1] * mx * 0.8) * sp) / l];
    vel = vel.map((v, i) => lerp(v, tv[i], damp(5, dt)));
    me.pos[0] += vel[0] * dt;
    me.pos[2] += vel[1] * dt;
    if (W.collide(me.pos, 0.28)) shake = Math.min(1, shake + dt * 3);
    me.v = Math.hypot(...vel);
    me.look = [0, spitch * 0.6];
    me.aim = [0.03, spitch - 0.1];
    me.update(dt, W);
    shake *= Math.exp(-dt * 4);
    F.forEach((q) => q.think(dt, W, me, people));
    for (const q of F)
      for (const o of people)
        if (o !== q) {
          const x = q.pos[0] - o.pos[0],
            z = q.pos[2] - o.pos[2],
            d = Math.hypot(x, z);
          if (d < 0.62 && d > 1e-4) {
            q.pos[0] += (x / d) * (0.62 - d);
            q.pos[2] += (z / d) * (0.62 - d);
          }
        } // nobody walks through anybody if (G.sound) { G.sound.update(dt, me.v); const c = Math.cos(-syaw), s = Math.sin(-syaw); people.forEach((p, i) => p.steps.forEach(([a, e]) => { const x = a[0] - me.pos[0], z = a[2] - me.pos[2]; G.sound.step([-(x * c + z * s), z * c - x * s], e * (i ? .9 : .42)); })); } people.forEach(p => p.steps.length = 0);
  };
  G.camera = () => {
    const s = me.sway,
      t = G.t,
      g = 1 + me.v * 0.35;
    const yaw = syaw + s[0] * 0.62 * g,
      pit = spitch - s[1] * 1.0 * g,
      d = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)],
      B = lookBasis(d),
      ro = s[2] * 0.9 * g + 0.012 * Math.sin(t * 0.7),
      c = Math.cos(ro),
      n = Math.sin(ro);
    return { cam: me.camPos.slice(), R: [mad(mul(B[0], c), B[1], n), mad(mul(B[1], c), B[0], -n), B[2]] };
  };
  G.draw = (dt) => {
    const c = G.camOverride || G.camera(),
      a = R.asp,
      base = 0.8 * fovK,
      tx = a > 1 ? base * Math.min(a, 2.1) * 0.92 : base * 0.78,
      tan = [tx, tx / a];
    R.render(
      {
        ...c,
        tan,
        people,
        time: G.t,
        snapExposure: G.snap,
        lights: people.map((p) => ({ pos: p.lightPos, dir: p.lightDir, ...p.beamO, I: p.on ? p.beamO.I : 0 })),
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
  me.update(0, W);
  F.forEach((f) => f.update(0, W));
  size();
  if (TEST) {
    document.body.classList.add('test');
    G.ready = true;
    return;
  }
  // --- input -------------------------------------------------------------------------------------------------------
  const start = async () => {
    document.body.classList.add('play');
    G.paused = false;
    if (!G.sound && store.get('sound', true))
      try {
        G.sound = new Sound();
      } catch {}
    G.sound?.c.resume();
    if (!touch)
      try {
        await cv.requestPointerLock();
      } catch {}
  };
  $('start').disabled = false;
  $('start').textContent = 'Войти в лес';
  $('load').textContent = touch ? 'Левый палец — идти, правый — смотреть' : 'WASD — идти, мышь — смотреть, F — фонарь, Shift — бегом';
  $('start').onclick = start;
  const torch = () => {
    me.on = !me.on;
    $('torch').setAttribute('aria-pressed', me.on);
  };
  $('torch').onclick = torch;
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    inp.keys[e.code] = 1;
    if (e.code === 'KeyF' && !e.repeat) torch();
    if (/Arrow|Space/.test(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    inp.keys[e.code] = 0;
  });
  addEventListener('blur', () => {
    inp.keys = {};
  });
  const turn = (dx, dy, s) => {
    inp.yaw -= dx * s;
    inp.pitch = clamp(inp.pitch - dy * s, -1.15, 0.75);
  };
  cv.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === cv) turn(e.movementX, e.movementY, 0.0021);
    else if (e.buttons & 1) turn(e.movementX, e.movementY, 0.004);
  });
  cv.addEventListener('click', () => {
    if (!touch && !G.paused && document.pointerLockElement !== cv) cv.requestPointerLock()?.catch?.(() => {});
  });
  const T = {};
  const st = $('stick');
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    cv.setPointerCapture(e.pointerId);
    const L = e.clientX < innerWidth * 0.45;
    T[e.pointerId] = { L, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY };
    if (L) {
      st.style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`;
    }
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
  // --- settings ----------------------------------------------------------------------------------------------------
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
    if (e.target.checked && !G.sound) G.sound = new Sound();
    if (G.sound) G.sound.out.gain.value = e.target.checked ? 0.9 : 0;
  };
  // --- a republish reloads open pages: carry on from the same spot ----------------------------------------------------
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ pos: [...me.pos], yaw: inp.yaw, pitch: inp.pitch, on: me.on, play: !G.paused }));
  hot?.ready?.((d) => {
    if (!d?.play) return;
    me.pos = d.pos;
    inp.yaw = d.yaw;
    inp.pitch = d.pitch;
    if (!d.on) torch();
    F.forEach((q, i) => (q.pos = [me.pos[0] + Math.sin(d.yaw + i - 1) * 4, 0, me.pos[2] + Math.cos(d.yaw + i - 1) * 4]));
    document.body.classList.add('play');
    G.paused = false;
  });
  // --- loop: resolution follows the frame time -----------------------------------------------------------------------
  let last = performance.now(),
    avg = 16,
    hold = 0;
  G.dyn = 1;
  const loop = (now) => {
    requestAnimationFrame(loop);
    const ms = Math.min(120, now - last);
    last = now;
    if (document.hidden) return;
    avg = lerp(avg, ms, 0.05);
    hold += ms;
    if (hold > 1500) {
      const g = touch ? 30 : 21;
      if (avg > g && G.dyn > 0.55) {
        G.dyn = Math.max(0.55, G.dyn - 0.1);
        hold = 0;
      } else if (avg > g * 1.5 && !G.paused && !store.get('chosen', 0) && R.qn !== 'low') {
        quality(R.qn === 'mid' ? 'low' : 'mid', 1);
        hold = -2500;
      } else if (avg < g * 0.62 && G.dyn < 1) {
        G.dyn = Math.min(1, G.dyn + 0.05);
        hold = -2500;
      }
      $('fps').textContent = `${Math.round(1000 / avg)} к/с, ${R.w}×${R.h}`;
      if (hold > 1500) hold = 0;
    }
    size();
    const dt = Math.min(0.05, ms / 1000);
    if (G.paused) {
      inp.yaw = 0.1 * Math.sin(now * 0.00023);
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
