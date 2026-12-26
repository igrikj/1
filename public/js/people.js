// Procedural people: planted feet + two-bone IK on uneven ground, torch hand aiming, head look. One pose() drives friends and the player.
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  lerp,
  mix3,
  clamp,
  smooth,
  damp,
  m3v,
  m3m,
  rx,
  ry,
  rz,
  basis,
  align,
  rngFrom,
} from './math.js';
const TAU = Math.PI * 2;
export class Person {
  constructor(rig, opt) {
    this.rig = rig.info;
    this.J = rig.info.joints;
    this.names = rig.bones;
    this.o = { torch: 'hand', scale: 1, ...opt };
    this.pos = opt.pos.slice();
    this.yaw = opt.yaw || 0;
    this.v = 0;
    this.phase = opt.phase || 0;
    this.t = opt.phase ? opt.phase * 31 : 0;
    this.bones = new Float32Array(21 * 16);
    this.look = [0, -0.15];
    this.aim = [0, -0.25];
    this.aimDir = [0, 0, 1];
    this.lightPos = [0, 0, 0];
    this.lightDir = [0, 0, 1];
    this.feet = [null, null];
    this.steps = [];
    this.on = true;
    this.lag = null;
    const J = this.J,
      d = (a, b) => len(sub(J[a], J[b]));
    this.L = { ua: d('uarmR', 'larmR'), la: d('larmR', 'handR'), th: d('thighR', 'shinR'), sh: d('shinR', 'footR'), sole: J.footR[1] };
    this.seed = opt.seed || 1;
  }
  wob(f, k) {
    const t = this.t * f + this.seed * 7.3 + k * 3.1;
    return Math.sin(t) * 0.55 + Math.sin(t * 1.73 + 1.3) * 0.3 + Math.sin(t * 3.11 + 2.1) * 0.15;
  }
  update(dt, W, amp = 1) {
    const o = this.o,
      J = this.J,
      s = o.scale,
      v = this.v,
      mv = smooth(0.05, 0.5, v),
      stride = lerp(0.95, 1.45, smooth(0.4, 2, v));
    this.t += dt;
    const ph0 = this.phase;
    this.phase = (this.phase + (mv > 0 ? (v / stride) * dt : 0)) % 1;
    const p = this.phase,
      R0 = ry(this.yaw),
      fwd = [Math.sin(this.yaw), 0, Math.cos(this.yaw)],
      right = [-fwd[2], 0, fwd[0]];
    const P = {},
      R = {};
    this.P = P;
    this.R = R;
    // --- feet: stance foot is locked to the ground, swing foot flies to a predicted plant ------------------------
    const ank = J.footL[1] * s,
      hw = 0.105 * s;
    const foot = [0, 1].map((i) => {
      const q = (p + i * 0.5) % 1,
        sd = i ? -1 : 1,
        F = (this.feet[i] ||= { a: null, b: null, st: true, yaw: this.yaw }),
        side = mul(right, -sd * hw * (o.wide || 1)),
        home = add(this.pos, side);
      if (!F.a) {
        F.a = home;
        F.b = home;
      }
      const stance = mv < 0.5 ? true : q < 0.6;
      if (mv < 0.5) {
        const d = Math.hypot(F.a[0] - home[0], F.a[2] - home[2]);
        if (d > 0.16 && !F.sh) {
          F.sh = 1e-4;
          F.b = F.a;
          F.c = home;
        }
        if (F.sh) {
          F.sh += dt * 2.6;
          if (F.sh >= 1) {
            F.a = F.c;
            F.sh = 0;
            F.yaw = this.yaw;
            this.steps.push([F.a, 0.4]);
          }
        }
      } else {
        F.sh = 0;
        if (!stance && F.st) {
          F.b = F.a;
        }
        if (stance && !F.st) {
          F.a = F.c || home;
          F.yaw = this.yaw;
          this.steps.push([F.a, 0.6 + 0.4 * v]);
        }
        if (!stance) F.c = add(home, mul(fwd, (v / stride) * 0 + stride * 0.3 * 1.02));
      }
      F.st = stance;
      let pt = F.a,
        lift = 0,
        pitch = 0,
        toe = 0,
        yw = F.yaw;
      const u = F.sh || (stance ? 0 : (q - 0.6) / 0.4);
      if (u) {
        const e = smooth(0, 1, u);
        pt = mix3(F.b, F.c || home, e);
        lift = Math.sin(Math.PI * Math.pow(u, 0.8)) * (0.075 + 0.05 * v) * (F.sh ? 0.6 : 1);
        pitch = lerp(0.75 * mv, -0.3 * mv, smooth(0, 0.75, u)) * (F.sh ? 0.3 : 1);
        yw = this.yaw;
      } else if (mv > 0.5) {
        pitch = q > 0.38 ? 0.75 * smooth(0.38, 0.6, q) : -0.3 * (1 - smooth(0, 0.09, q));
        toe = q > 0.38 ? pitch : 0;
      }
      const g = W.height(pt[0], pt[2]),
        f = [Math.sin(yw), 0, Math.cos(yw)],
        sl = (W.height(pt[0] + f[0] * 0.12, pt[2] + f[2] * 0.12) - W.height(pt[0] - f[0] * 0.12, pt[2] - f[2] * 0.12)) / 0.24;
      const ball = 0.13 * s,
        up = pitch > 0 ? Math.sin(pitch) * ball : Math.sin(-pitch) * 0.05,
        fw = pitch > 0 ? (1 - Math.cos(pitch)) * ball + Math.sin(pitch) * ank * 0.5 : 0;
      return {
        a: [pt[0] + f[0] * fw, g + ank + lift + up + 0.012, pt[2] + f[2] * fw],
        dir: norm([f[0], sl * (lift ? 0.3 : 1) - Math.tan(pitch), f[2]]),
        toe: norm([f[0], sl - Math.tan(pitch - toe), f[2]]),
        g,
        st: !u,
        late: mv > 0.5 ? -0.05 * smooth(0.42, 0.6, q) : 0,
      };
    });
    // --- trunk ----------------------------------------------------------------------------------------------------
    const a2 = Math.cos(2 * TAU * (p - 0.05)),
      a1 = Math.sin(TAU * (p + 0.02)),
      br = Math.sin(this.t * 1.5 + this.seed),
      gy = lerp(Math.min(foot[0].g, foot[1].g), W.height(this.pos[0], this.pos[2]), 0.45);
    this.gy = this.gy === undefined ? gy : lerp(this.gy, gy, damp(9, dt));
    const slope =
        (W.height(this.pos[0] + fwd[0] * 0.4, this.pos[2] + fwd[2] * 0.4) -
          W.height(this.pos[0] - fwd[0] * 0.4, this.pos[2] - fwd[2] * 0.4)) /
        0.8,
      lean = (o.lean ?? 0.07) + mv * 0.05 + clamp(slope, -0.4, 0.5) * 0.22,
      idle = 1 - mv;
    // hips ride as an inverted pendulum: as high as the planted leg allows with a nearly straight knee
    const LL = (this.L.th + this.L.sh) * s * lerp(0.994, 0.992, mv),
      hx = Math.abs(J.thighL[0]) * s;
    let hip = 9;
    foot.forEach((f, i) => {
      if (!f.st) return;
      const h = mad(this.pos, right, i ? hx : -hx),
        d2 = (f.a[0] - h[0]) ** 2 + (f.a[2] - h[2]) ** 2;
      hip = Math.min(hip, f.a[1] + Math.sqrt(Math.max(0.45 * LL * LL, LL * LL - d2)) - (f.late || 0));
    });
    if (hip === 9) hip = this.gy + LL + ank;
    hip -= (J.thighL[1] - J.hips[1]) * s;
    this.hy = this.hy === undefined || !dt ? hip : lerp(this.hy, hip, damp(hip < this.hy ? 16 : 11, dt));
    const pel = [this.pos[0], this.hy - idle * 0.006 * (1 + this.wob(0.5, 1)), this.pos[2]],
      sway = mad(mul(right, -a1 * 0.024 * mv + idle * 0.028 * this.wob(0.33, 2)), fwd, 0.012 * a2 * mv - 0.02);
    R.hips = m3m(R0, m3m(ry(a1 * 0.1 * mv), m3m(rz(-a1 * 0.055 * mv + idle * 0.02 * this.wob(0.33, 2)), rx(lean * 0.35))));
    P.hips = add(pel, sway);
    const chain = (b, a, r) => {
      P[b] = add(P[a], m3v(R[a], mul(sub(J[b], J[a]), s)));
      R[b] = r;
    };
    const lk = this.look,
      tw = clamp(lk[0], -1.1, 1.1),
      tr = o.trunkTwist ?? 0.35;
    chain('spine', 'hips', m3m(R0, m3m(ry(a1 * 0.02 * mv + tw * tr * 0.4), rx(lean * 0.8 - lk[1] * 0.06))));
    const cs = (this.sway = [
      -a1 * 0.085 * mv + idle * 0.02 * this.wob(0.7, 3),
      0.018 * a2 * mv + 0.008 * br + idle * 0.01 * this.wob(0.6, 4),
      a1 * 0.035 * mv + 0.012 * this.wob(0.45, 5),
    ]);
    chain('chest', 'spine', m3m(R0, m3m(ry(cs[0] + tw * tr), m3m(rz(cs[2]), rx(lean * 1.15 - 0.012 * br - lk[1] * 0.12)))));
    const hy = tw,
      hp = -lk[1];
    chain('neck', 'chest', m3m(R0, m3m(ry(lerp(cs[0] + tw * tr, hy, 0.5)), rx(lerp(lean, hp, 0.45)))));
    chain(
      'head',
      'neck',
      m3m(R0, m3m(ry(hy + 0.03 * this.wob(0.9, 6)), m3m(rz(0.03 * this.wob(0.5, 7)), rx(hp + 0.02 * a2 * mv + 0.03 * this.wob(0.8, 8))))),
    );
    for (const S of ['L', 'R']) {
      chain('clav' + S, 'chest', R.chest);
      chain('uarm' + S, 'chest', R.chest);
    }
    const ik = (A, B, C, a, t, pole, l1, l2, r0, pr) => {
      let d = sub(t, a),
        D = clamp(len(d), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9985);
      d = norm(d);
      const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D),
        h = Math.sqrt(Math.max(0, l1 * l1 - x * x)),
        pp = norm(mad(pole, d, -dot(pole, d))),
        k = add(add(a, mul(d, x)), mul(pp, h)),
        e = add(a, mul(d, D));
      P[A] = a;
      P[B] = k;
      P[C] = e;
      R[A] = align(sub(J[B], J[A]), pr, sub(k, a), pp);
      R[B] = align(sub(J[C], J[B]), pr, sub(e, k), pp);
      return norm(sub(e, k));
    };
    // --- legs -----------------------------------------------------------------------------------------------------
    ['L', 'R'].forEach((S, i) => {
      const a = add(P.hips, m3v(R.hips, mul(sub(J['thigh' + S], J.hips), s))),
        f = foot[i];
      ik('thigh' + S, 'shin' + S, 'foot' + S, a, f.a, add(f.dir, mul(right, i ? 0.12 : -0.12)), this.L.th * s, this.L.sh * s, 0, [0, 0, 1]);
      const td = sub(J['toe' + S], J['foot' + S]),
        tf = [td[0] * 0, 0, 1];
      R['foot' + S] = align(tf, [0, 1, 0], f.dir, [0, 1, 0]);
      P['toe' + S] = add(P['foot' + S], m3v(R['foot' + S], mul(td, s)));
      R['toe' + S] = align(tf, [0, 1, 0], f.toe, [0, 1, 0]);
    });
    // --- arms -----------------------------------------------------------------------------------------------------
    const RC = R.chest,
      cf = [Math.sin(this.yaw + tw * tr), 0, Math.cos(this.yaw + tw * tr)],
      cr = [-cf[2], 0, cf[0]],
      hand = (S, off) => add(add(P.chest, mul(cr, off[0] * s)), [cf[0] * off[2] * s, off[1] * s, cf[2] * off[2] * s]);
    const swing = Math.sin(TAU * p),
      HR = this.rig.gripR,
      torch = o.torch === 'hand';
    const ay = this.yaw + this.aim[0],
      ap = this.aim[1],
      want = [Math.sin(ay) * Math.cos(ap), Math.sin(ap), Math.cos(ay) * Math.cos(ap)];
    this.lag = this.lag ? norm(mix3(this.lag, want, damp(o.aimK || 7, dt))) : want;
    const jy = 0.022 * this.wob(2.1, 11) + cs[0] * 0.55 * amp,
      jp = 0.018 * this.wob(1.7, 12) + 0.014 * a2 * mv;
    const beam = norm(add(this.lag, add(mul(right, -jy), [0, jp, 0])));
    {
      const off = torch
        ? [0.215 + 0.02 * cs[0], -0.285 + 0.014 * a2 * mv - 0.05 * clamp(-ap - 0.2, 0, 1) + (o.high || 0), 0.345]
        : [0.255, -0.5 + 0.06 * Math.abs(swing) * mv, -0.02 - swing * 0.24 * mv + 0.05];
      const h = hand('R', off),
        fd = ik(
          'uarmR',
          'larmR',
          'handR',
          P.uarmR,
          h,
          add(mul(cf, -0.85), add(mul(cr, 0.45), [0, -0.35, 0])),
          this.L.ua * s,
          this.L.la * s,
          0,
          [0, 0, -1],
        );
      R.handR = torch ? align(HR.a, HR.f, beam, add(mul(fd, 1), [0, -0.35, 0])) : align(HR.f, HR.palm, fd, mul(cr, -1));
    }
    {
      const off = [-0.26, -0.5 + 0.05 * Math.abs(swing) * mv, 0.03 + swing * 0.26 * mv],
        g = o.leftUp ? smooth(0.2, 0.7, this.wob(0.21, 20)) : 0,
        h = hand('L', [lerp(off[0], -0.2, g), lerp(off[1], -0.12, g), lerp(off[2], 0.4, g)]),
        fd = ik(
          'uarmL',
          'larmL',
          'handL',
          P.uarmL,
          h,
          add(mul(cf, -0.85), add(mul(cr, -0.4), [0, -0.3, 0])),
          this.L.ua * s,
          this.L.la * s,
          0,
          [0, 0, -1],
        );
      R.handL = align(this.rig.gripL.f, this.rig.gripL.palm, fd, add(mul(cr, 1), [0, -0.2 * g, 0]));
    }
    const grip = add(P.handR, m3v(R.handR, mul(sub(HR.c, J.handR), s)));
    this.grip = grip;
    this.beam = beam;
    if (torch) {
      this.lightDir = beam;
      this.lightPos = mad(grip, beam, 0.125);
    } else {
      const b = this.rig.brow;
      this.lightDir = norm(m3v(R.head, norm([0, Math.sin(o.tilt ?? -0.42), Math.cos(o.tilt ?? -0.42)])));
      this.lamp = add(P.head, m3v(R.head, mul(sub([0, b[1] + 0.035, b[2] + 0.018], J.head), s)));
      this.lightPos = mad(this.lamp, this.lightDir, 0.03);
    }
    const cam = o.cam;
    if (cam) this.camPos = add(P.chest, m3v(RC, mul(cam, s)));
    this.names.forEach((n, i) => {
      const r = R[n],
        h = J[n],
        q = P[n],
        k = i * 16,
        B = this.bones;
      for (let c = 0; c < 3; c++) for (let e = 0; e < 3; e++) B[k + c * 4 + e] = r[c][e] * s;
      const t = m3v(r, mul(h, s));
      B[k + 12] = q[0] - t[0];
      B[k + 13] = q[1] - t[1];
      B[k + 14] = q[2] - t[2];
      B[k + 15] = 1;
    });
  }
}
// Search behaviour: a loose line around the player. Walk to a slot, stop, sweep the beam, sometimes look back at the others.
export class Friend extends Person {
  constructor(rig, opt) {
    super(rig, opt);
    this.R = null;
    this.rand = rngFrom(opt.seed * 131 + 9);
    this.state = opt.hold ? 'hold' : 'search';
    this.until = opt.hold || 2;
    this.goal = null;
    this.sweep = this.rand() * 6;
    this.focus = opt.focus || [0, -0.3];
    this.probe = this.detour = 0;
    this.side = 1;
  }
  think(dt, W, lead, others) {
    this.until -= dt;
    const r = this.rand,
      to = this.goal ? sub(this.goal, this.pos) : [0, 0, 0],
      D = Math.hypot(to[0], to[2]),
      far = Math.hypot(lead.pos[0] - this.pos[0], lead.pos[2] - this.pos[2]);
    if (
      (this.state !== 'walk' && this.until < 0) ||
      (far > 13 && this.state !== 'walk') ||
      (this.state === 'walk' && (D < 0.5 || this.until < 0))
    ) {
      if (this.state === 'walk' && far < 11 && r() < 0.75) {
        this.state = 'search';
        this.until = 2.5 + r() * 5;
        this.focus = [(r() - 0.5) * 1.9, -0.16 - r() * 0.4];
        if (r() < 0.22) {
          const a = Math.atan2(lead.pos[0] - this.pos[0], lead.pos[2] - this.pos[2]) - this.yaw;
          this.focus = [Math.atan2(Math.sin(a), Math.cos(a)), -0.05];
          this.until = 1.6;
        }
      } else {
        const sl = this.o.slot,
          a = lead.yaw + sl[0] + (r() - 0.5) * 0.7,
          d = sl[1] * (0.75 + r() * 0.5);
        this.goal = [lead.pos[0] + Math.sin(a) * d, 0, lead.pos[2] + Math.cos(a) * d];
        this.state = 'walk';
        this.mark = null;
        this.until = 9;
        this.focus = [0, -0.24 - r() * 0.2];
      }
    }
    // lost beyond the fog: rejoin the line behind the player, where nobody can see it happen
    if (far > 27) {
      const a = lead.yaw + Math.PI + (r() - 0.5) * 1.6;
      this.pos[0] = lead.pos[0] + Math.sin(a) * 17;
      this.pos[2] = lead.pos[2] + Math.cos(a) * 17;
      this.feet = [null, null];
      this.gy = undefined;
      this.goal = this.mark = null;
      this.until = 0;
    }
    let vt = 0;
    if (this.state === 'walk') {
      let d = norm([to[0], 0, to[2]]);
      // wedged between a log and a tree: turn away and walk around, the other side next time
      this.probe += dt;
      if (this.probe > 1.3) {
        if (this.mark && Math.hypot(this.pos[0] - this.mark[0], this.pos[2] - this.mark[2]) < 0.4) {
          this.side = -this.side;
          this.detour = 2 + r() * 2;
        }
        this.mark = [...this.pos];
        this.probe = 0;
      }
      if ((this.detour -= dt) > 0) {
        const c = -0.3,
          n = 0.95 * this.side;
        d = [d[0] * c + d[2] * n, 0, d[2] * c - d[0] * n];
      }
      const st = W.steer(this.pos, [Math.sin(this.yaw), 0, Math.cos(this.yaw)], 2.4);
      d = norm(add(d, mul(st, 2.2)));
      for (const q of others)
        if (q !== this) {
          const x = sub(this.pos, q.pos),
            l = Math.hypot(x[0], x[2]);
          if (l < 1.5 && l > 0.01) d = norm(add(d, mul([x[0] / l, 0, x[2] / l], (1.5 - l) * 1.6)));
        }
      const a = Math.atan2(d[0], d[2]) - this.yaw,
        e = Math.atan2(Math.sin(a), Math.cos(a));
      this.yaw += clamp(e, -1.5, 1.5) * damp(2.2, dt);
      vt = (far > 14 ? 1.5 : this.o.pace || 0.95) * clamp(1.2 - Math.abs(e), 0.15, 1);
    }
    this.v = lerp(this.v, vt, damp(3, dt));
    this.pos[0] += Math.sin(this.yaw) * this.v * dt;
    this.pos[2] += Math.cos(this.yaw) * this.v * dt;
    W.collide(this.pos, 0.26);
    this.sweep += dt;
    const k = damp(2.6, dt),
      sw = Math.sin(this.sweep * 0.75) * 0.38 + Math.sin(this.sweep * 1.9) * 0.08,
      f = this.focus,
      still = this.state === 'hold' ? 0.25 : 1;
    if (this.state === 'search' && Math.abs(f[0]) > 0.9)
      this.yaw += clamp(f[0], -1, 1) * 0.5 * dt * ((this.focus[0] -= Math.sign(f[0]) * dt * 0.5), 1);
    this.look[0] = lerp(this.look[0], f[0] * 0.8 + sw * 0.7 * still, k);
    this.look[1] = lerp(this.look[1], f[1] * 0.8 + 0.05 * Math.sin(this.sweep * 0.6), k);
    this.aim[0] = lerp(this.aim[0], f[0] + sw * still, k);
    this.aim[1] = lerp(this.aim[1], f[1] + 0.07 * Math.sin(this.sweep * 1.1), k);
    this.update(dt, W);
  }
}
