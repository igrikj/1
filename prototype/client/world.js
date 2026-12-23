// Картинка: сцена, гости, игроки, предметы, брызги, фотографии.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildHall, sign } from './hall.js';
import { Person, Dog, crewKey, skinMat } from './people.js';
import { thing } from './things.js';
import { Baker, sph, blob } from './geo.js';
import { KIND_IDS } from '../shared/props.js';
import { WALLS, DOORS } from '../shared/map.js';

const DELAY = 0.13;
const lerpA = (a, b, t) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
const q0 = new THREE.Quaternion();

export class World {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
    this.scene = new THREE.Scene();
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.32;
    this.cam = new THREE.PerspectiveCamera(72, 1, 0.06, 150); this.scene.add(this.cam);
    this.hall = buildHall(this.scene);
    this.npc = []; this.pl = new Map(); this.props = new Map(); this.snaps = []; this.off = null;
    this.talk = new Map(); this.parts = []; this.decals = []; this.photos = []; this.flash = 0;
    this.view = new THREE.Group(); this.cam.add(this.view); this.viewKind = null;
    this.level = 0; this.auto = true; this.fps = { t: 0, n: 0 }; this.fp = true;
    this.resize(); addEventListener('resize', () => this.resize());
    this.initSplats();
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, [1.75, 1, 0.85, 0.65][this.level]));
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 84 : 72; this.cam.updateProjectionMatrix();
  }
  quality(l) {
    this.level = Math.max(0, Math.min(3, l)); const sun = this.hall.sun;
    const size = [2048, 1024, 1024, 0][this.level]; this.r.shadowMap.enabled = size > 0; sun.castShadow = size > 0;
    if (size && sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    this.resize();
  }
  measure(dt) {
    if (!this.auto || document.hidden) return;
    this.fps.t += dt; this.fps.n++;
    if (this.fps.t < 2.5) return;
    const f = this.fps.n / this.fps.t; this.fps = { t: 0, n: 0 };
    if (f < 38 && this.level < 3) this.quality(this.level + 1);
  }

  // ---------- состав ----------
  begin(m) {
    this.me = m.you;
    this.clear();
    this.npcInfo = m.npcs;
    this.npc = m.npcs.map((n) => (n.key === 'dog' ? new Dog(this.scene) : new Person(n.key, this.scene)));
    m.props.forEach((p) => this.prop(p, 0));
    this.snaps = []; this.off = null; this.photos = [];
  }
  clear() {
    this.npc.forEach((n) => (n.dispose ? n.dispose() : n.g.removeFromParent())); this.npc = [];
    this.pl.forEach((p) => { p.m.dispose(); }); this.pl.clear();
    this.props.forEach((p) => p.m.removeFromParent()); this.props.clear();
    this.decals.forEach((d) => d.removeFromParent()); this.decals = [];
    this.parts.forEach((d) => d.m.removeFromParent()); this.parts = [];
  }
  roster(list) {
    for (const p of list) if (!this.pl.has(p.id)) {
      const m = new Person(crewKey(p.look), this.scene, p.id === this.me);
      const st = sign('ЭТО\nОН!', 0.17, 0.17, { bg: '#fff27a', edge: '#d9b93a', color: '#b01c2e', font: 'Rubik, Arial', w: 900, k: 0.8 }); st.position.set(0.02, 0.1, m.behind(0.02, 0.1) + 0.014); st.rotation.set(0, 0, 0.12); st.visible = false; m.parts[0].add(st);
      this.pl.set(p.id, { m, name: p.name, st, look: p.look });
    }
    for (const [id, p] of this.pl) if (!list.some((q) => q.id === id)) { p.m.dispose(); this.pl.delete(id); }
  }

  // ---------- снимки ----------
  prop(a, t) {
    const [id, k] = a; let p = this.props.get(id);
    if (k < 0) { if (p) { p.m.removeFromParent(); this.props.delete(id); } return; }
    if (!p) { p = { m: thing(KIND_IDS[k]), s: [] }; this.scene.add(p.m); this.props.set(id, p); }
    if (a.length === 3) { p.m.visible = false; p.s = []; return; }
    const s = { t, p: new THREE.Vector3(a[2] / 100, a[3] / 100, a[4] / 100), q: new THREE.Quaternion(a[5] / 1000, a[6] / 1000, a[7] / 1000, a[8] / 1000).normalize() };
    if (!p.m.visible || !p.s.length) { p.m.visible = true; p.m.position.copy(s.p); p.m.quaternion.copy(s.q); p.s = []; }
    // предмет стоял: отметим, где он был перед началом движения
    if (p.s.length && t - p.s[p.s.length - 1].t > 0.2) p.s.push({ ...p.s[p.s.length - 1], t: t - 0.0667 });
    p.s.push(s); if (p.s.length > 6) p.s.shift();
  }
  snap(m) {
    const now = performance.now() / 1000, o = now - m.T;
    if (this.off === null || o < this.off) this.off = o; else this.off += (o - this.off) * 0.02;
    const rag = new Map(m.b.map(([id, a]) => [id, unpack(a)]));
    this.snaps.push({ T: m.T, n: m.n, p: new Map(m.p.map((q) => [q[0], q])), rag });
    if (this.snaps.length > 12) this.snaps.shift();
    m.pr.forEach((p) => this.prop(p, m.T));
    this.last = m;
  }
  say(id, d) { this.talk.set(id, performance.now() / 1000 + Math.min(d, 2.2)); }

  /** o: {x,z,yaw,pitch,third,sleep,held,charge,shake,drunk,party} */
  frame(dt, o) {
    const now = performance.now() / 1000;
    this.t = now;
    const L = this.snaps;
    if (L.length) {
      const T = now - this.off - DELAY;
      let i = L.length - 1; while (i > 0 && L[i - 1].T > T) i--;
      const B = L[i], A = i > 0 ? L[i - 1] : B, k = B === A ? 1 : Math.max(0, Math.min(1.25, (T - A.T) / (B.T - A.T || 1)));
      const talk = (id) => (this.talk.get(id) || 0) > now;
      this.npc.forEach((m, j) => {
        const b = B.n[j], a = A.n[j] || b; if (!b) return;
        const id = 'n' + j, x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k;
        m.g.visible = b[3] !== 'x'; if (!m.g.visible) return;
        const v = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(0.03, B.T - A.T);
        m.at = m.at || {}; m.at.x = x; m.at.z = z; m.at.a = b[3];
        m.update({ x, z, yaw: lerpA(a[2], b[2], k), a: b[3] === 'z' ? 'i' : b[3], v: B === A ? 0 : v, talk: talk(id), dirt: b[4], rag: mix(A.rag.get(id), B.rag.get(id), k), y: 0 }, dt, now);
      });
      for (const [id, e] of this.pl) {
        const b = B.p.get(id), a = A.p.get(id) || b; if (!b) { e.m.g.visible = false; continue; }
        const rag = mix(A.rag.get('p' + id), B.rag.get('p' + id), k), f = b[6], mine = id === this.me;
        let x = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k, yaw = lerpA(a[3], b[3], k), an = b[4] === 'z' ? 'i' : b[4];
        let v = Math.hypot(b[1] - a[1], b[2] - a[2]) / Math.max(0.03, B.T - A.T);
        if (mine && !rag) { x = o.x; z = o.z; yaw = o.yaw; an = o.v > 0.3 ? (o.v > 3.7 ? 'r' : 'w') : 'i'; v = o.v; const back = this.fp && !o.third ? 0.13 : 0; x += Math.sin(yaw) * back; z += Math.cos(yaw) * back; }
        const it = b[5];
        const over = f & 1 ? 'grab' : f & 2 ? 'hug' : f & 4 ? 'thr' : f & 256 ? (it === 'chair' || it === 'melon' ? 'chair' : 'th') : f & 64 ? 'grab' : f & 128 ? 'bl' : it === 'chair' || it === 'melon' ? 'chair' : it ? 'hold' : null;
        e.m.g.visible = true; e.at = { x, z, a: b[4], f };
        e.m.setFirst(mine && !o.third && !rag, !!(f & 3));
        e.m.update({ x, z, yaw, a: an, v, over, talk: !!(f & 32), dirt: f & 128 ? 1 : 0, rag }, dt, now);
        e.m.setSwan(!!(f & 16));
        this.holdItem(e, it, mine && this.fp && !o.third && !rag);
        e.st.visible = b[7] > 0; e.st.scale.setScalar(1 + (b[7] - 1) * 0.25);
        
        if (mine) this.myRag = rag;
      }
      this.moveProps(T);
      // дверь перед собой открываем сразу, остальные – по слову сервера
      const doors = DOORS.map((d, i) => (this.last.d[i] === '1' || (!o.sleep && Math.hypot(o.x - d.x, o.z - d.z) < 1.9) ? '1' : '0')).join('');
      this.hall.update(dt, now, doors, { party: this.last.mu || (this.last.goal?.s.startsWith('ТАНЕЦ')) });
      if (this.ck !== this.last.ck) { this.ck = this.last.ck; this.hall.cake.set(this.ck); }
    } else this.hall.update(dt, now, '00000', { party: false });
    this.stepSplats(dt);
    this.camera(dt, o);
    this.viewItem(o, dt);
    this.shoot();
    this.r.render(this.scene, this.cam);
    this.measure(dt);
  }

  holdItem(e, it, hidden) {
    if (e.it !== it) {
      e.it = it; e.hm?.removeFromParent(); e.hm = null;
      if (it) {
        e.hm = thing(it);
        if (it === 'chair' || it === 'melon') { e.m.parts[0].add(e.hm); e.hm.position.set(0, e.m.crown + (it === 'chair' ? 0.3 : 0.2), -0.14); e.hm.rotation.set(it === 'chair' ? -0.5 : 0, Math.PI, 0); }
        else { e.m.hold.add(e.hm); if (it === 'tray') { e.hm.position.set(0, 0.02, -0.12); e.hm.rotation.set(Math.PI / 2 - 0.15, 0, 0); } else if (it === 'bread') { e.hm.rotation.set(Math.PI / 2, 0, 0); e.hm.position.set(0, 0, -0.1); } else e.hm.position.set(-0.01, 0.02, -0.07); }
      }
    }
    if (e.hm) e.hm.visible = !hidden;
  }
  /** Предмет в руках от первого лица. */
  viewItem(o, dt) {
    const kind = o.third || o.sleep ? null : o.held || null;
    if (kind !== this.viewKind) { this.viewKind = kind; this.view.clear(); if (kind) { const m = thing(kind); m.traverse((q) => { q.castShadow = false; }); this.view.add(m); this.vk = 0; } }
    if (!kind) return;
    const m = this.view.children[0], big = kind === 'chair', B = o.v > 0.3 ? Math.sin(this.t * 9) * 0.012 : Math.sin(this.t * 1.6) * 0.004, c = o.charge || 0;
    this.vk = Math.min(1, (this.vk || 0) + dt * 6); const up = (1 - this.vk) * 0.3;
    if (big) { m.position.set(0, -0.62 + B - up + c * 0.2, -0.95 + c * 0.35); m.rotation.set(-0.5 + c * 0.6, Math.PI, 0); }
    else if (kind === 'melon') { m.position.set(0.02, -0.36 + B - up + c * 0.12, -0.62 + c * 0.2); m.rotation.set(0.2, 0.4, 0); }
    else if (kind === 'tray') { const s = o.swing || 0; m.position.set(0.3 - s * 0.35, -0.3 + B - up + s * 0.12, -0.6 - s * 0.2); m.rotation.set(0.35 + s * 1.1, 0, 0.12 - s * 0.6); }
    else { m.position.set(0.27 + c * 0.05, -0.27 + B - up + c * 0.12, -0.58 + c * 0.24); m.rotation.set(0.25 + c * 0.7, kind === 'cake' ? 0.5 : 0.3, kind === 'bread' ? 0.4 : 0); m.scale.setScalar(0.85); }
  }

  moveProps(T) {
    for (const p of this.props.values()) {
      const s = p.s; if (!s.length || !p.m.visible) continue;
      while (s.length > 2 && s[1].t <= T) s.shift();
      if (s.length === 1 || T <= s[0].t) { p.m.position.copy(s[0].p); p.m.quaternion.copy(s[0].q); if (s.length === 1) continue; if (T <= s[0].t) continue; }
      const a = s[0], b = s[1], k = Math.min(1, (T - a.t) / (b.t - a.t || 1));
      p.m.position.lerpVectors(a.p, b.p, k); p.m.quaternion.slerpQuaternions(a.q, b.q, k);
    }
  }

  camera(dt, o) {
    const c = this.cam; c.rotation.order = 'YXZ';
    const rag = this.myRag;
    if (rag) { // тело валяется или его несут: смотрим со стороны
      const h = rag.p[0]; this.orb = (this.orb || new THREE.Vector3().copy(h)).lerp(h, Math.min(1, dt * 7));
      const d = 2.2, cp = Math.max(0.15, Math.min(1.2, 0.5 - o.pitch));
      let x = this.orb.x + Math.sin(o.yaw) * d * Math.cos(cp), z = this.orb.z + Math.cos(o.yaw) * d * Math.cos(cp); [x, z] = clip(this.orb.x, this.orb.z, x, z);
      c.position.set(x, Math.min(2.9, this.orb.y + 0.35 + d * Math.sin(cp)), z); c.lookAt(this.orb.x, this.orb.y + 0.2, this.orb.z); return;
    }
    this.orb = null;
    const sway = o.drunk ? Math.min(1, o.drunk / 15) : 0, sx = Math.sin(this.t * 0.9) * 0.09 * sway, sr = Math.sin(this.t * 0.7) * 0.13 * sway;
    this.bob = (this.bob || 0) + (o.v || 0) * dt * 4.6; const b = Math.min(1, (o.v || 0) / 3) * 0.022;
    this.shake = Math.max(0, (this.shake || 0) - dt * 2.5); const sh = this.shake * 0.05;
    const ey = 1.6 + Math.abs(Math.sin(this.bob * 0.5)) * b * 1.4 - b;
    if (o.third) {
      const cp = Math.max(-0.75, Math.min(1.1, -o.pitch * 0.8 + 0.2)), d = 2.7, rx = Math.cos(o.yaw) * 0.42, rz = -Math.sin(o.yaw) * 0.42;
      const px = o.x + rx, pz = o.z + rz; let x = px + Math.sin(o.yaw) * d * Math.cos(cp), z = pz + Math.cos(o.yaw) * d * Math.cos(cp); [x, z] = clip(px, pz, x, z);
      c.position.set(x, Math.max(0.3, Math.min(2.95, 1.55 + d * Math.sin(cp))), z); c.rotation.set(o.pitch * 0.8 - 0.12, o.yaw + sx, sr); return;
    }
    c.position.set(o.x, ey, o.z);
    c.rotation.set(o.pitch + Math.sin(this.t * 37) * sh + sx * 0.4, o.yaw + sx + Math.cos(this.t * 41) * sh, sr + Math.sin(this.bob * 0.5) * b * 0.15);
  }

  // ---------- брызги ----------
  initSplats() {
    const mk = (cols, r, n, flat) => { const b = new Baker(); for (let i = 0; i < n; i++) { const a = i * 2.4, q = r * Math.sqrt(i / n) * (0.8 + (i * 7 % 5) * 0.12), s = (r * 0.42) * (1 - i / n * 0.65); b.add(blob(1, () => 1, 9, 6), cols[i % cols.length], [Math.cos(a) * q, 0, Math.sin(a) * q], [0, a, 0], [s, s * flat, s * (0.8 + (i % 3) * 0.25)]); } return b.merge(); };
    this.dg = { cake: mk(['#fffaf0', '#fffaf0', '#f6dfc0', '#fffaf0', '#e2566b'], 0.16, 16, 0.28), tomato: mk(['#cf2a1e', '#e8563f', '#b81f16'], 0.13, 13, 0.14) };
    this.bg = { cake: ['#fffaf0', '#c98a4b', '#d3222f'], tomato: ['#cf2a1e', '#e8563f', '#ffb09a'] };
    this.dot = sph(1, 7, 5); this.dm = {};
  }
  splat(e) {
    const kind = this.dg[e.k] ? e.k : 'tomato';
    for (let i = 0; i < 14; i++) { const c = this.bg[kind][i % 3]; this.dm[c] ??= new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }); const m = new THREE.Mesh(this.dot, this.dm[c]); m.scale.setScalar(0.012 + Math.random() * 0.026); m.position.set(e.x, e.y, e.z); this.scene.add(m); this.parts.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 4.5, Math.random() * 3.4, (Math.random() - 0.5) * 4.5), l: 0.9 + Math.random() * 0.4 }); }
    let n = null, pos = new THREE.Vector3(e.x, 0.006, e.z);
    if (e.y > 0.3) {
      for (const w of WALLS) { if (w.h < 2) continue; const [x0, z0, x1, z1] = w.r, cx = Math.max(x0, Math.min(x1, e.x)), cz = Math.max(z0, Math.min(z1, e.z)), dx = e.x - cx, dz = e.z - cz, d = Math.hypot(dx, dz); if (d < 0.35 && d > 1e-4) { n = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)]; pos = new THREE.Vector3(cx + n[0] * 0.012, e.y, cz + n[1] * 0.012); break; } }
      if (!n && e.y > 1.0) return;
      if (!n && e.y > 0.6) pos.y = e.y - 0.03;
    }
    const m = new THREE.Mesh(this.dg[kind], skinMat); m.receiveShadow = true; m.position.copy(pos); if (n) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])); m.rotateY(Math.random() * 6); m.scale.setScalar(0.85 + Math.random() * 0.5); this.scene.add(m); this.decals.push(m);
    if (this.decals.length > 45) this.decals.shift().removeFromParent();
  }
  stepSplats(dt) {
    this.parts = this.parts.filter((p) => { p.l -= dt; p.v.y -= 9.8 * dt; p.m.position.addScaledVector(p.v, dt); if (p.m.position.y < 0.015) { p.m.position.y = 0.015; p.v.set(0, 0, 0); } if (p.l <= 0) { p.m.removeFromParent(); return false; } return true; });
  }

  // ---------- фотограф ----------
  photo(e) { this.wantPhoto = e; }
  shoot() {
    const e = this.wantPhoto; if (!e) return; this.wantPhoto = null;
    if (this.photos.length >= 24) { const i = this.photos.findIndex((p) => !p.g); if (i >= 0) this.photos.splice(i, 1); }
    const W = 560, H = 350, pr = this.r.getPixelRatio(), c = this.photoCam ??= new THREE.PerspectiveCamera(52, W / H, 0.3, 80);
    c.fov = e.g ? 62 : 52; c.updateProjectionMatrix(); c.position.set(e.x - Math.sin(e.yaw) * 0.35, 1.5, e.z - Math.cos(e.yaw) * 0.35); c.rotation.set(-0.12, e.yaw, 0, 'YXZ');
    const me = this.pl.get(this.me)?.m, was = me?.first; if (was) { me.setFirst(false); me.chains.forEach((q) => q.step(1 / 60)); }
    const ph = this.npc[13], pv = ph?.g.visible; if (ph) ph.g.visible = false; const vw = this.view.visible; this.view.visible = false;
    const w = Math.min(W, innerWidth), h = w * H / W;
    this.r.setViewport(0, 0, w, h); this.r.setScissor(0, 0, w, h); this.r.setScissorTest(true); this.r.render(this.scene, c); this.r.setScissorTest(false);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'), src = this.r.domElement;
    x.drawImage(src, 0, src.height - h * pr, w * pr, h * pr, 0, 0, W, H);
    this.photos.push({ url: cv.toDataURL('image/jpeg', 0.82), cap: e.cap, g: e.g, t: e.t });
    this.r.setViewport(0, 0, innerWidth, innerHeight); if (was) me.setFirst(true); if (ph) ph.g.visible = pv; this.view.visible = vw;
  }

  /** Портрет персонажа для лобби: картинка на прозрачном месте карточки. */
  portrait(key) {
    const S = this.studio ??= (() => { const s = new THREE.Scene(); s.background = new THREE.Color('#e7d6cf'); s.environment = this.scene.environment; s.environmentIntensity = 0.55; const l = new THREE.DirectionalLight('#fff1e0', 2.1); l.position.set(-2, 3, -4); s.add(l); return s; })();
    const m = new Person(key, S), W = 150, H = 190, pr = this.r.getPixelRatio(), c = new THREE.PerspectiveCamera(24, W / H, 0.1, 20);
    for (let i = 0; i < 36; i++) m.update({ x: 0, z: 0, yaw: -0.3, a: 'i', v: 0 }, 1 / 30, 2 + i / 30);
    const b = new THREE.Box3().setFromObject(m.g), hh = (b.max.y - b.min.y) / 2 * 1.08, hw = Math.max(b.max.x, -b.min.x) * 1.06, mid = (b.max.y + b.min.y) / 2, d = Math.max(hh, hw * H / W) / Math.tan(0.209) + Math.max(b.max.z, -b.min.z) * 0.9; c.position.set(0, mid + 0.25, -d); c.lookAt(0, mid, 0);
    const sh = this.r.shadowMap.enabled; this.r.shadowMap.enabled = false; m.eOpen.visible = true; m.eShut.visible = false;
    const k = Math.min(2 / pr, innerWidth / W, innerHeight / H), w = W * k, u = H * k; this.r.setViewport(0, 0, w, u); this.r.setScissor(0, 0, w, u); this.r.setScissorTest(true); this.r.render(S, c); this.r.setScissorTest(false);
    const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2; const src = this.r.domElement; cv.getContext('2d').drawImage(src, 1, src.height - u * pr + 2, w * pr - 3, u * pr - 3, 0, 0, W * 2, H * 2);
    this.r.setViewport(0, 0, innerWidth, innerHeight); this.r.shadowMap.enabled = sh; m.dispose(); return cv.toDataURL('image/jpeg', 0.85);
  }

  /** Точка над головой в пикселях экрана или null. */
  project(x, y, z) {
    const v = this.pv ??= new THREE.Vector3(); v.set(x, y, z).project(this.cam);
    if (v.z > 1 || Math.abs(v.x) > 1.15 || Math.abs(v.y) > 1.2) return null;
    return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2];
  }
  headOf(id) {
    const m = id[0] === 'n' ? this.npc[+id.slice(1)] : this.pl.get(+id.slice(1))?.m;
    if (!m || !m.g.visible) return null;
    if (m instanceof Dog) return { x: m.g.position.x, y: 0.85, z: m.g.position.z };
    const p = m.pos[1]; return { x: p.x, y: p.y + (m.wasRag ? 0.3 : m.top + 0.1), z: p.z };
  }
}

function unpack(a) {
  const p = [], q = [];
  for (let i = 0; i < 70; i += 7) { p.push(new THREE.Vector3(a[i] / 100, a[i + 1] / 100, a[i + 2] / 100)); q.push(new THREE.Quaternion(a[i + 3] / 1000, a[i + 4] / 1000, a[i + 5] / 1000, a[i + 6] / 1000).normalize()); }
  return { p, q };
}
function mix(a, b, k) {
  if (!b) return null; if (!a) return b;
  k = Math.min(1, k);
  return { p: b.p.map((v, i) => a.p[i].clone().lerp(v, k)), q: b.q.map((v, i) => q0.slerpQuaternions(a.q[i], v, k).clone()) };
}
/** Камера не проходит сквозь стены. */
function clip(x0, z0, x1, z1) {
  let k = 1;
  for (const w of WALLS) { if (w.h < 2) continue; const [a, b, c, d] = w.r, dx = x1 - x0, dz = z1 - z0; let t0 = 0, t1 = 1; for (const [o, v, l, h] of [[x0, dx, a - 0.12, c + 0.12], [z0, dz, b - 0.12, d + 0.12]]) { if (Math.abs(v) < 1e-9) { if (o < l || o > h) t1 = -1; } else { let p = (l - o) / v, q = (h - o) / v; if (p > q) [p, q] = [q, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, q); } } if (t0 <= t1 && t0 > 0) k = Math.min(k, t0); }
  return [x0 + (x1 - x0) * k, z0 + (z1 - z0) * k];
}
