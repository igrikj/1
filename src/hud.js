// Everything drawn over the picture during play: balance, wind, the pigeon's mood, grip, names, score.
// One canvas for all windows of a split screen, so each window scales on its own.
import * as THREE from 'three';
import { clamp, lerp, smooth, damp } from './core.js'; import { goalAt } from './aim.js';

const INK = '#fff6e6', DARK = 'rgba(24,14,8,.62)', HOT = '#ff5a2a', WARM = '#ffc46b', v = new THREE.Vector3(), w = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const TEXT = 'Onest, system-ui, sans-serif', HEAD = 'Unbounded, Onest, system-ui, sans-serif';
export const TINT = { ginger: '#f0913a', siamese: '#7fb4ee', coon: '#c2a06a', british: '#a9b2c4', exotic: '#f07f8e', bobtail: '#9cc46a', silver: '#8fe0d0' };
const mix = (a, b, t) => { const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), A = p(a), B = p(b); return `rgb(${A.map((x, i) => Math.round(lerp(x, B[i], clamp(t)))).join()})`; };

export class Hud {
  constructor(canvas) { this.c = canvas; this.x = canvas.getContext('2d'); this.mem = new WeakMap(); this.touch = false; this.keys = {}; }
  resize(w, h, dpr) { this.w = w; this.h = h; this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr); this.dpr = dpr; }
  clear() { this.x.setTransform(1, 0, 0, 1, 0, 0); this.x.clearRect(0, 0, this.c.width, this.c.height); }

  draw(game, dt) {
    this.clear(); const x = this.x; x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.t = (this.t || 0) + dt;
    for (const view of game.views) {
      const r = view.css; if (!r) continue; x.save(); x.beginPath(); x.rect(r.x, r.y, r.w, r.h); x.clip(); x.translate(r.x, r.y);
      const k = clamp(Math.min(r.w / 760, r.h / 520), this.touch ? .88 : .72, 1.15); this.tall = this.touch && r.h > r.w; this.names(game, view, r, k); this.heading(view, r, k); this.pigeon(game, view, r, k); this.wind(game, view, r, k); this.body(game, view, r, k, dt); this.score(game, view, r, k); x.restore();
    }
    if (game.views.length > 1 && game.views.every(q => q.css)) { x.fillStyle = '#120a06'; const [a, b] = game.views.map(q => q.css); if (b.x > a.x) x.fillRect(this.w / 2 - 1.5, 0, 3, this.h); if (game.views.length > 2 || b.y > a.y) x.fillRect(0, this.h / 2 - 1.5, this.w, 3); }
  }

  text(s, px, py, size, o = {}) {
    const x = this.x; x.font = `${o.w || 600} ${size}px ${o.head ? HEAD : TEXT}`; x.textAlign = o.a || 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.strokeStyle = o.edge || 'rgba(20,11,6,.55)'; x.lineWidth = Math.max(2.5, size * .22); x.globalAlpha = o.al ?? 1; x.strokeText(s, px, py); x.fillStyle = o.c || INK; x.fillText(s, px, py); x.globalAlpha = 1; return x.measureText(s).width;
  }
  feather(px, py, s, c, al = 1) { // a small flight feather
    const x = this.x; x.save(); x.translate(px, py); x.rotate(.62); x.scale(s, s); x.globalAlpha = al; x.beginPath(); x.moveTo(0, .62); x.bezierCurveTo(-.36, .2, -.32, -.38, .04, -.66); x.bezierCurveTo(.36, -.34, .30, .22, 0, .62); x.fillStyle = c; x.fill(); x.strokeStyle = 'rgba(20,11,6,.6)'; x.lineWidth = .07; x.beginPath(); x.moveTo(.03, -.5); x.lineTo(-.02, .92); x.stroke(); x.restore();
  }
  project(p, cam, r) { v.copy(p).project(cam); const behind = v.z > 1; return { x: (v.x * .5 + .5) * r.w, y: (-v.y * .5 + .5) * r.h, behind }; }

  names(g, view, r, k) {
    for (const p of g.players) { if (p === view.p || !p.rig) continue; w.copy(p.rig.P[p.rig.id.head]); w.y += .19; const d = w.distanceTo(view.cam.position), s = this.project(w, view.cam, r); if (s.behind || s.x < 0 || s.x > r.w || s.y < 0 || s.y > r.h) continue; const al = clamp(1.25 - d / 11, .25, .95); this.text(p.name, s.x, s.y, lerp(15, 11, clamp(d / 8)) * k, { al, c: mix(TINT[p.key], '#ffffff', .45) }); }
  }

  pigeon(g, view, r, k) {
    const P = g.pigeon, x = this.x; if (P.mode !== 'perch' && P.mode !== 'fly') return; const m = this.state(view), d = P.p.distanceTo(view.p.F.p); w.copy(P.p); w.y += .30; const s = this.project(w, view.cam, r), pad = 46 * k, top = 74 * k, bottom = r.h - (this.tall ? 330 : this.touch ? 150 : 110) * k; const inside = !s.behind && s.x > pad && s.x < r.w - pad && s.y > top && s.y < r.h - pad; const hot = clamp(P.alert), col = mix(INK, HOT, smooth(.35, .9, hot));
    if (inside) { // a drop above the bird that fills as it grows suspicious
      const a = smooth(.7, 2.2, d) * .95 + (hot > .2 ? .6 : 0), q = 11 * k; if (a < .03) return; x.save(); x.translate(s.x, s.y - 6 + Math.sin(this.t * 3) * 2); x.globalAlpha = clamp(a); x.beginPath(); x.arc(0, -q * 1.1, q, 0, 7); x.fillStyle = DARK; x.fill(); if (hot > .02) { x.beginPath(); x.moveTo(0, -q * 1.1); x.arc(0, -q * 1.1, q * .8, -Math.PI / 2, -Math.PI / 2 + hot * Math.PI * 2); x.fillStyle = col; x.fill(); } x.beginPath(); x.arc(0, -q * 1.1, q, 0, 7); x.strokeStyle = col; x.lineWidth = 2 * k; x.stroke(); x.beginPath(); x.moveTo(-4 * k, 3 * k); x.lineTo(4 * k, 3 * k); x.lineTo(0, 8 * k); x.fillStyle = col; x.fill(); x.restore(); m.edge = null; return;
    }
    // off screen: which way to turn, how far
    v.copy(w).sub(view.cam.position); const f = view.cam.getWorldDirection(new THREE.Vector3()), rt = new THREE.Vector3().crossVectors(f, UP).normalize(), up = new THREE.Vector3().crossVectors(rt, f); let ax = v.dot(rt), ay = -v.dot(up); const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l; const cx = r.w / 2, cy = r.h / 2, tx = (ax > 0 ? r.w - pad - cx : cx - pad) / Math.max(Math.abs(ax), 1e-3), ty = (ay > 0 ? bottom - cy : cy - top) / Math.max(Math.abs(ay), 1e-3), tt = Math.min(tx, ty); m.edge ||= { x: cx + ax * tt, y: cy + ay * tt }; m.edge.x = lerp(m.edge.x, cx + ax * tt, .2); m.edge.y = lerp(m.edge.y, cy + ay * tt, .2); const { x: ex, y: ey } = m.edge, q = 17 * k;
    x.save(); x.translate(ex, ey); x.beginPath(); x.arc(0, 0, q, 0, 7); x.fillStyle = DARK; x.fill(); if (hot > .02) { x.beginPath(); x.arc(0, 0, q, -Math.PI / 2, -Math.PI / 2 + hot * Math.PI * 2); x.strokeStyle = col; x.lineWidth = 3 * k; x.stroke(); } this.bird(0, 1 * k, 11 * k); x.rotate(Math.atan2(ay, ax)); x.beginPath(); x.moveTo(q + 11 * k, 0); x.lineTo(q + 3 * k, -6 * k); x.lineTo(q + 3 * k, 6 * k); x.fillStyle = INK; x.fill(); x.restore(); this.text(Math.max(1, Math.round(d)) + ' м', ex, ey + q + 11 * k, 12 * k, { w: 600 });
  }
  bird(px, py, s) { const x = this.x; x.save(); x.translate(px, py); x.scale(s / 10, s / 10); x.beginPath(); x.moveTo(-9, 3); x.quadraticCurveTo(-3, 1, -1, -2); x.quadraticCurveTo(1, -8, 5, -7); x.lineTo(9, -5); x.lineTo(6.6, -4); x.quadraticCurveTo(8, 3, 1, 5.4); x.quadraticCurveTo(-4, 6, -9, 3); x.fillStyle = INK; x.fill(); x.restore(); }

  wind(g, view, r, k) { // the needle shows where it blows as seen from the camera
    const x = this.x, W = g.windV, p = Math.hypot(W.x, W.z), f = view.cam.getWorldDirection(new THREE.Vector3()), yaw = Math.atan2(f.x, f.z), a = Math.atan2(W.x, W.z) - yaw, cx = this.tall ? r.w / 2 + 34 : r.w / 2, cy = 34 * k, gust = clamp(g.wind.gust ?? 0), s = 15 * k; x.save(); x.translate(cx - 30 * k, cy); x.beginPath(); x.arc(0, 0, s + 5 * k, 0, 7); x.fillStyle = DARK; x.fill(); x.rotate(-a); const c = mix(INK, HOT, smooth(.45, 1, gust)); x.beginPath(); x.moveTo(0, -s); x.lineTo(s * .58, s * .66); x.lineTo(0, s * .30); x.lineTo(-s * .58, s * .66); x.closePath(); x.fillStyle = c; x.fill(); x.restore(); this.text(`${(p * 4.5).toFixed(0)} м/с`, cx - 4 * k, cy + 1, 16 * k, { a: 'left', c, w: 700 });
  }

  state(view) { let m = this.mem.get(view.p); if (!m) this.mem.set(view.p, m = { bal: 0, x: 0, sg: 1, str: 0, hang: 0 }); return m; }
  /** where the cat is heading, once the picture has moved on from under the cursor */
  heading(view, r, k) { const p = view.p, C = p.cur; if (!C || !goalAt(p, w)) return; const s = this.project(w, view.cam, r); if (s.behind) return; const al = smooth(24, 60, Math.hypot(s.x + r.x - C.px, s.y + r.y - C.py)); if (al < .03) return; this.x.globalAlpha = al * .9; this.paw(s.x, s.y, 8.5 * k, WARM); this.x.globalAlpha = 1; }
  body(g, view, r, k, dt) { // balance arc, straining wood, grip
    const p = view.p, m = this.state(view), x = this.x, limb = p.mode === 'limb', cx = r.w / 2, cy = this.tall ? r.h - 272 : r.h - 74 * k; const need = limb && ((p.thin || 0) > .18 || Math.abs(p.x) > .22) ? 1 : 0; m.bal = damp(m.bal, need, need ? 9 : 3, dt); m.str = damp(m.str, limb ? p.strain : 0, 10, dt); m.hang = damp(m.hang, p.mode === 'hang' ? 1 : 0, 10, dt);
    if (limb) { v.crossVectors(p.F.t, UP).normalize(); w.setFromMatrixColumn(view.cam.matrixWorld, 0); const d = v.dot(w); if (Math.abs(d) > .25) m.sg = Math.sign(d); }
    m.x = damp(m.x, p.x * m.sg, 24, dt);
    if (m.bal > .02) {
      const R = 132 * k, A = .62, oy = cy + R, at = u => -Math.PI / 2 + u * A, tilt = Math.abs(m.x); x.save(); x.globalAlpha = m.bal; x.lineCap = 'round'; x.beginPath(); x.arc(cx, oy, R, at(-1), at(1)); x.strokeStyle = DARK; x.lineWidth = 13 * k; x.stroke(); x.beginPath(); x.arc(cx, oy, R, at(-1), at(1)); x.strokeStyle = 'rgba(255,246,230,.42)'; x.lineWidth = 4 * k; x.stroke(); for (const s of [-1, 1]) { x.beginPath(); x.arc(cx, oy, R, at(s > 0 ? .62 : -1), at(s > 0 ? 1 : -.62)); x.strokeStyle = HOT; x.globalAlpha = m.bal * (.55 + .45 * smooth(.4, .8, m.x * s)); x.stroke(); } x.globalAlpha = m.bal; x.fillStyle = INK; x.beginPath(); x.arc(cx, oy - R, 3 * k, 0, 7); x.fill(); const a = at(clamp(m.x, -1.05, 1.05)), jx = tilt > .7 ? Math.sin(this.t * 60) * 1.5 : 0, qx = cx + Math.cos(a) * R + jx, qy = oy + Math.sin(a) * R; this.paw(qx, qy, (11 + 3 * tilt) * k, tilt > .62 ? HOT : tilt > .35 ? WARM : INK); x.restore();
      if (tilt > .5) { const s = -Math.sign(m.x); this.text(this.touch ? (s < 0 ? '← стик' : 'стик →') : (s < 0 ? '← ' + (this.keys[view.dev]?.l || '') : (this.keys[view.dev]?.r || '') + ' →'), cx + s * 128 * k, cy + 6 * k, 15 * k, { al: m.bal * smooth(.5, .7, tilt), c: WARM, w: 700 }); }
    }
    if (m.str > .5 && limb) { const e = clamp((m.str - .5) / .5), sh = e > .7 ? Math.sin(this.t * 55) * 2 * e : 0; this.text(e > .85 ? 'Ломается!' : 'Ветка трещит', cx + sh, cy - 30 * k, (15 + 5 * e) * k, { c: mix(WARM, HOT, e), w: 700, al: smooth(0, .25, e) }); }
    if (m.hang > .05 && p.hang) { const R = 25 * k, y = cy - 6 * k, gr = clamp(p.grip); x.save(); x.globalAlpha = m.hang; x.beginPath(); x.arc(cx, y, R, 0, 7); x.strokeStyle = DARK; x.lineWidth = 11 * k; x.stroke(); x.beginPath(); x.arc(cx, y, R, -Math.PI / 2, -Math.PI / 2 + gr * Math.PI * 2); x.strokeStyle = mix(HOT, INK, gr * 1.4 - .3); x.lineWidth = 5 * k; x.stroke(); this.paw(cx, y, 12 * k, INK); x.restore(); const key = this.touch ? 'Прыжок' : this.keys[view.dev]?.jump || 'Прыжок'; this.text(`${key} — подтянуться`, cx, y + R + 19 * k, 15 * k, { al: m.hang, w: 700 }); }
  }
  paw(px, py, s, c) { const x = this.x; x.fillStyle = c; x.strokeStyle = 'rgba(24,14,8,.75)'; x.lineWidth = Math.max(1.5, s * .16); const e = (ox, oy, rx, ry, a) => { x.beginPath(); x.ellipse(px + ox * s, py + oy * s, rx * s, ry * s, a, 0, 7); x.stroke(); x.fill(); }; e(0, .28, .58, .46, 0); e(-.66, -.20, .21, .29, -.4); e(-.24, -.58, .22, .31, -.1); e(.24, -.58, .22, .31, .1); e(.66, -.20, .21, .29, .4); }

  score(g, view, r, k) {
    const one = g.views.length === 1, list = one ? g.players : [view.p]; let y = 32 * k; const x0 = 22 * k, X = this.x; X.fillStyle = 'rgba(24,14,8,.50)'; X.beginPath(); X.roundRect(10 * k, 14 * k, (one && list.length < 2 ? (g.goal <= 9 ? g.goal * 16 + 22 : 60) : this.wide || 150) * k, (23 * list.length + 13) * k, 14 * k); X.fill(); let far = 0;
    for (const p of [...list].sort((a, b) => b.feathers - a.feathers || (a === view.p ? -1 : 1))) { const me = p === view.p; let x = x0; if (g.goal <= 9) for (let i = 0; i < g.goal; i++) { this.feather(x + 6 * k, y, 14 * k, i < p.feathers ? mix(TINT[p.key], '#ffffff', .12) : 'rgba(255,246,230,.48)'); x += 16 * k; } else { this.feather(x + 6 * k, y, 12 * k, TINT[p.key]); x += 18 * k; this.text(String(p.feathers), x + 6 * k, y, 15 * k, { a: 'left' }); x += 22 * k; } if (list.length > 1 || !one) far = Math.max(far, x + 8 * k + this.text(p.name, x + 8 * k, y, (me ? 14 : 13) * k, { a: 'left', al: me ? 1 : .85, w: me ? 700 : 500 })); y += 23 * k; } if (far) this.wide = far / k + 4;
  }
}
