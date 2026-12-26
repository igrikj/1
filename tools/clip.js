// The story of the clip: real rules of the game, only the places are arranged. Runs inside the page (tools/film.mjs), frame by frame, always the same way.
/* global G */
(() => {
  const FIRE = [33.1, 25.3],
    POST = [46, 22, 0.6];
  let g, q, X, eye;
  const near = (p) => [g.me.pos[0] + G.W.wrap(p[0], g.me.pos[0]), g.me.pos[2] + G.W.wrap(p.at(-1), g.me.pos[2])];
  const start = (seed) => {
    G.seed = seed;
    G.fresh('tema');
    g = G.g;
    g.r = (
      (s) => () =>
        ((s = (s * 16807) % 2147483647) - 1) / 2147483646
    )(seed * 7919 + 1);
    eye = { yaw: 0, pitch: -0.12, k: 4 };
    G.inp.y = 0;
    G.snap = 3;
    for (const p of g.list) p.bulb.next = 999;
  };
  // where the chest is turned to: a point and a pitch, followed softly
  const see = (p, pitch = -0.12, k = 4) => {
    const [x, z] = near(p);
    eye = { yaw: Math.atan2(x - g.me.pos[0], z - g.me.pos[2]), pitch, k };
  };
  const stand = (x, z, p, pitch) => {
    g.me.place(x, z, 0);
    see(p, pitch);
    g.sy = G.inp.yaw = eye.yaw;
    g.sp = G.inp.pitch = eye.pitch;
    g.me.place(x, z, eye.yaw);
  };
  const put = (id, x, z, to, mood = 'wait') => {
    const p = g.P[id];
    p.place(x, z, Math.atan2(to[0] - x, to.at(-1) - z));
    p.mood = mood;
    p.lost = false;
    p.until = 99;
    return p;
  };
  const skip = (phase) => {
    g.begun = 1;
    g.timers = [];
    g.busy = 0;
    g.ph = phase;
    g.nx = 1e9;
  };
  const hear = (id, k, p) => (g.P[id].lookAt(() => p.pos, k), 0);
  // [seconds, set up, what happens when]
  window.CLIP = [
    [
      10.9,
      () => {
        start(5);
        stand(32, 27.8, [32.4, 33], -0.1);
      },
      [
        [1.5, () => see(g.P.lera.pos, -0.08, 2)],
        [4.2, () => see(g.P.gosha.pos, -0.1, 2)],
        [9.0, () => ((g.timers = []), g.black(3.2))], // the friends are gone when the light is back
      ],
    ],
    [
      7.2,
      () => {
        start(6);
        skip(1);
        stand(24, 34, [21, 44], -0.12);
        put('gosha', 6, 50, [24, 34], 'hide').lost = true;
        put('lera', 50, 50, [24, 34], 'wait').lost = true;
        put('max', 40, 8, [24, 34], 'wait').lost = true;
        for (const p of g.list) if (p !== g.me) p.cry = 99;
        G.inp.y = 0.75;
      },
      [
        [0.5, () => g.voice()],
        [2.6, () => see([14, 40], -0.16, 2)],
        [3.0, () => ((g.me.bulb.bad = 2.4), (g.me.bulb.dead = false))],
        [4.6, () => ((G.inp.y = 0), (g.me.bulb.bad = 3), (g.me.bulb.dead = true))],
        [5.4, () => g.torch()],
        [5.9, () => g.torch()],
        [6.4, () => (g.torch(), g.me.bulb.fix?.(), (g.me.bulb.bad = 0), (g.me.bulb.dead = false))],
      ],
    ],
    [
      5.6,
      () => {
        start(7);
        skip(1);
        put('lera', 50, 50, [24, 34], 'wait').lost = true;
        put('max', 40, 8, [24, 34], 'wait').lost = true;
        q = put('gosha', 32.2, 35.6, [33, 30], 'hide');
        q.lost = true;
        q.crouchTo = 1;
        q.bulb.on = false;
        for (const p of g.list) p.cry = 99;
        stand(32, 30.4, q.pos, -0.2);
        G.inp.y = 0.6;
      },
      [
        [1.7, () => ((G.inp.y = 0), see(q.pos, -0.16))],
        [2.0, () => g.use({ k: 'help', a: 'gosha' })],
        [2.6, () => see(q.pos, -0.02, 3)],
      ],
    ],
    [
      8.6,
      () => {
        start(8);
        skip(2);
        const [x, z, a] = POST,
          s = Math.sin(a),
          c = Math.cos(a);
        put('gosha', x + s * 1.2 - c * 1.5, z + c * 1.2 + s * 1.5, [x, z]);
        put('lera', x - s * 0.6 + c * 1.9, z - c * 0.6 - s * 1.9, [x, z]);
        put('max', x + s * 2.4 + c * 1.7, z + c * 2.4 - s * 1.7, [x, z]);
        for (const i of ['gosha', 'lera', 'max']) g.P[i].lookAt(() => [x, 0, z], 40);
        g.posts[0] = 0.72;
        stand(x + s * 1.65, z + c * 1.65, [x, z], -0.42);
        g.crank = g.me.cranking = 1;
      },
      [
        [1.9, () => ((g.crank = g.me.cranking = 0), see(g.P.lera.pos, -0.12, 1.6))],
        [5.2, () => see([POST[0], POST[1]], -0.4, 1.6)],
      ],
    ],
    [
      11.6,
      () => {
        start(9);
        skip(2);
        g.done = 1;
        g.shows = 1;
        g.hinted = 1;
        g.last = 'found.gosha.0';
        const m = [32, 25.6];
        put('gosha', 31.0, 29.0, m);
        put('lera', 34.4, 30.0, m);
        put('max', 29.0, 30.4, m);
        stand(...m, [31.6, 30], -0.08);
        X = g.X = g.make('gosha', { still: 1, seed: 31 });
        Object.assign(X, { mode: 'dup', as: 'gosha', ctl: 'bot', age: 6, watch: 99, mood: 'wait', until: 99 });
        X.bulb.steady = true;
        X.place(32.5, 28.9, Math.PI);
        for (const p of [X, g.P.gosha, g.P.lera, g.P.max]) hear(p.id, 30, g.me);
        X.stare = { p: () => g.me.pos, t: 30, up: 0.02 };
        for (const p of [X, ...g.list]) p.polite = 1;
      },
      [
        [1.6, () => see(g.P.gosha.pos, -0.05, 2)],
        [3.4, () => see(X.pos, -0.05, 2)],
        [5.4, () => see(g.P.gosha.pos, -0.05, 2)],
        [6.6, () => see(X.pos, -0.02, 3)],
        [7.0, () => g.X && g.use({ k: 'accuse', a: 'X' })],
      ],
    ],
    [
      7.6,
      () => {
        start(10);
        skip(2);
        g.done = 3;
        g.snowT = 95;
        const m = [32, 24.6];
        q = put('max', 31.3, 29.4, [31, 40]);
        put('lera', 34.6, 29.6, m);
        put('gosha', 28.6, 31.4, m);
        stand(...m, q.pos, 0);
      },
      [
        [0.6, () => g.say('snow', 'gosha')],
        [1.7, () => see(g.P.max.pos, 0.02, 6)],
        [2.2, () => g.throwIt()],
        [3.4, () => (g.P.max.lookAt(() => g.me.pos, 9), 0)],
        [3.6, () => g.throwIt()],
        [5.2, () => see(g.P.lera.pos, -0.05, 2)],
      ],
    ],
    [
      9.4,
      () => {
        start(12);
        skip(5);
        g.snowT = 160;
        g.fire = 1;
        g.done = 4;
        g.therm = 2;
        const [x, z] = FIRE;
        put('gosha', x - 1.75, z + 0.7, FIRE);
        put('lera', x + 1.8, z + 0.9, FIRE);
        put('max', x + 0.5, z + 2.1, FIRE);
        for (const p of g.list) p.inside = true;
        for (const i of ['gosha', 'lera', 'max']) g.P[i].lookAt(() => [x, 0, z], 60);
        stand(x - 0.3, z - 2.7, [x, z], -0.14);
        X = g.X = g.make('max', { still: 1, seed: 31 });
        Object.assign(X, { mode: 'dup', as: 'max', ctl: 'bot', age: 6, told: 1, watch: 99, mood: 'wait', until: 99 });
        X.bulb.on = false;
        X.bulb.steady = true;
        X.place(x - 1.9, z + 4.3, Math.PI);
        X.stare = { p: () => g.me.pos, t: 60, up: 0.02 };
      },
      [
        [0.5, () => g.leave(g.me)],
        [1.4, () => see(g.P.lera.pos, -0.1, 2)],
        [2.6, () => see(g.P.gosha.pos, -0.1, 2)],
        [4.0, () => see(g.P.max.pos, -0.1, 2)],
        [5.6, () => see(X.pos, -0.04, 1.4)],
      ],
    ],
  ];
  const at = [];
  window.CLIP.reduce((a, c) => (at.push(a), a + c[0]), 0);
  window.CLIP_LEN = at.at(-1) + window.CLIP.at(-1)[0];
  let k = -1,
    n = 0,
    t0 = 0;
  // one frame of the story
  window.tell = (t, dt) => {
    let i = 0;
    while (i < at.length - 1 && t >= at[i + 1] - 1e-6) i++;
    if (i !== k) {
      k = i;
      n = 0;
      t0 = at[i];
      window.CLIP[i][1]();
      for (let j = 0; j < 20; j++) g.list.forEach((p) => p.update(1 / 60, G.W));
    }
    const E = window.CLIP[i][2];
    while (n < E.length && t - t0 >= E[n][0]) E[n++][1]();
    const u = 1 - Math.exp(-eye.k * dt),
      dy = Math.atan2(Math.sin(eye.yaw - G.inp.yaw), Math.cos(eye.yaw - G.inp.yaw));
    G.inp.yaw += dy * u;
    G.inp.pitch += (eye.pitch - G.inp.pitch) * u;
    G.step(dt);
    return i;
  };
})();
