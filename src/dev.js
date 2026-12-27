// Headless harness: deterministic stepping and still frames for tests and screenshots.
import * as THREE from 'three';
import { G, Wind } from './core.js'; import { Tree } from './tree.js'; import { buildTree } from './treemesh.js'; import { Env, PLACES } from './env.js'; import { Post } from './post.js'; import * as A from './assets.js';
export const QUAL = { shadow: 2048, msaa: 4, volSteps: 14, volScale: .33, vol: true, ao: true, dof: true, dofTaps: 28, mb: 5, trunkSeg: 48, limbSeg: 20, leaves: 1, twigs: 1, moss: 1, litter: 1, far: 1, still: true };
window.D = { THREE, G, A, ready: false, err: [] }; addEventListener('error', e => D.err.push(e.message)); addEventListener('unhandledrejection', e => D.err.push(String(e.reason?.stack || e.reason)));
D.scene = async (key, seed, W, H, o = {}) => {
  const q = { ...QUAL, ...(o.q || {}) }, t0 = performance.now(); if (!D.r) { D.r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); document.body.append(D.r.domElement); D.r.shadowMap.enabled = true; D.r.shadowMap.type = THREE.PCFShadowMap; D.r.debug.onShaderError = (gl, p, vs, fs) => { const l = gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(p); D.err.push('SHADER ' + l.slice(0, 900)); }; }
  D.r.setPixelRatio(1); D.r.setSize(W, H); D.W = W; D.H = H; await A.common(); await A.place(key, o.species); D.s = new THREE.Scene(); D.s.fog = new THREE.Fog(0, 1, 100); D.post = new Post(D.r, q);
  D.env = new Env(key, seed, A.T, D.s, D.r, q); D.tree = new Tree(seed, o.species || PLACES[key].species, o.level || 1); D.s.add(buildTree(D.tree, A.T, q)); D.env.skirt(D.tree.radiusAt(D.tree.trunk, .42) * D.tree.flareAt(.02), o.species); D.wind = new Wind(); [D.wind.base, D.wind.gustiness] = PLACES[key].wind; D.t = 0; D.key = key; D.cam = new THREE.PerspectiveCamera(50, W / H, .03, 200); return { ms: performance.now() - t0, ...D.tree.counts };
};
D.step = (sec, dt = 1 / 60, f) => { for (let i = 0; i < Math.round(sec / dt); i++) { D.t += dt; G.uWind.value.copy(D.wind.sample(D.t)); f?.(dt); D.tree.step(dt, G.uWind.value, D.t); } G.uTime.value = D.t; };
D.shot = (p, t, fov = 50, look = {}) => { const pl = PLACES[D.key]; D.cam.fov = fov; D.cam.position.set(...p); D.cam.lookAt(...t); D.cam.updateProjectionMatrix(); const L = D.env.light; D.r.shadowMap.needsUpdate = true;
  if (!L.shadow.map) { D.r.setRenderTarget(null); D.r.render(D.s, D.cam); } G.uShadow.value = L.shadow.map.depthTexture; G.uShadowM.value = L.shadow.matrix; G.uShadowOn.value = 1; const foc = look.focus || D.cam.position.distanceTo(new THREE.Vector3(...t)); D.post.render('m', D.s, D.cam, { x: 0, y: 0, w: D.W, h: D.H }, { ...pl, focus: foc, aperture: .5, motionBlur: 0, ...look }); D.r.getContext().finish(); return D.err; };
D.ready = true;
import { makeCat } from './cat.js'; import './fur.js';
const CQ = { shells: 8, hair: 1 };
D.bind = async (key, x, y, z, yaw = 0) => { await A.cat(key); const c = makeCat(key, D.s, CQ), S = Math.sin(yaw), C = Math.cos(yaw), M = [C, 0, S, x, 0, 1, 0, y, -S, 0, C, z]; for (let i = 0; i < c.d.bones.length; i++) c.bt.set(M, i * 12); c.upload(0); c.setDetail(1, 2 * Math.tan(20 * Math.PI / 180) / D.H); (D.cats ||= []).push(c); return c.g.nHair; };
import { Rig, Surface } from './catanim.js';
/** scripted cat for looking at gaits: kind = ground | limb | trunk | hang | leap | fall */
D.puppet = async (key, kind, o = {}) => {
  await A.cat(key); const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), c = makeCat(key, D.s, CQ), r = new Rig(c), sf = new Surface(D.tree, (x, z) => D.env.gy(x, z)); const st = { mode: 'surf', F: { p: V(), n: V(0, 1, 0), t: V(1, 0, 0) }, H: { p: V(), n: V(0, 1, 0), t: V(1, 0, 0) }, v: o.v || 0, crouch: o.crouch || 0, steep: 0, r: 9, wind: G.uWind.value, ...(o.st || {}) }; const L = r.L, T = D.tree; let x = o.x0 ?? 0, tt = 0;
  const limb = o.limb ?? T.branches.filter(b => b.level === 1 && b.len > 1.9 && Math.abs(b.pts.at(-1).y - b.pts[0].y) / b.len < .38 && b.pts[0].y < 4.5).sort((a, b) => b.len - a.len)[o.nth || 0]; const d = V(), op = V(), on = V(), ot = V(); const th = o.th ?? .6; const pup = { c, r, st, sf, limb, kind, load: { b: limb, s: 0, w: c.def.mass * 9.8 } };
  if (kind === 'limb' || kind === 'hang') T.loads.push(pup.load);
  pup.tick = dt => { tt += dt; x += st.v * dt; if (kind === 'ground') { const z = o.z ?? 3.2, X = (o.x ?? -1) + x; st.F.p.set(X, D.env.gy(X, z), z); st.H.p.set(X - L, D.env.gy(X - L, z), z); }
    if (kind === 'limb') { const s = (o.s ?? limb.len * .3) + x; T.surf(limb, s, V(0, 1, 0), st.F.p, st.F.n, st.F.t); T.surf(limb, s - L, V(0, 1, 0), st.H.p, st.H.n, st.H.t); st.r = T.radiusAt(limb, s); pup.load.s = s - L / 2; }
    if (kind === 'trunk') { const s = (o.s ?? 1.0) + x, n = V(Math.cos(th), 0, Math.sin(th)); T.surf(T.trunk, s, n, st.F.p, st.F.n, st.F.t); T.surf(T.trunk, s - L, n, st.H.p, st.H.n, st.H.t); st.r = T.radiusAt(T.trunk, s); st.steep = 1; st.claw = 1; }
    if (kind === 'hang') { const s = o.s ?? limb.len * .6; st.mode = 'hang'; T.surf(limb, s, V(0, 1, 0), st.F.p, st.F.n, st.F.t); st.H = st.F; const side = V(-st.F.t.z, 0, st.F.t.x).normalize(); st.hang = { t: st.F.t, sg: 1, side, up: o.up || 0 }; st.r = T.radiusAt(limb, s); pup.load.s = s; st.claw = 1; }
    if (kind === 'leap') { const D0 = .55, u = (tt % (D0 + .5)) / D0; st.mode = u < 1 ? 'air' : 'surf'; const uu = Math.min(u, 1), X = -1 + uu * 1.4, y = D.env.gy(X, 3.2) + 4 * .45 * uu * (1 - uu); st.F.p.set(X, y, 3.2); st.H.p.set(X - L, y, 3.2); st.air = { u: uu, vel: V(2, 1, 0) }; if (u >= 1 && pup.lu < 1) r.land(3); pup.lu = u; }
    if (kind === 'fall') { st.mode = 'air'; st.air ||= { fall: true, u: 0, vel: V(0, -3, 0), roll: 2.6, fresh: true, near: 0 }; st.F.p.set(0, 1.2, 3.2); st.H.p.set(-L, 1.2, 3.2); st.fear = 1; }
    sf.begin(st.F.p); r.dt = dt; r.update(dt, st, sf); pup.at = r.P[r.id.spine2]; };
  (D.pups ||= []).push(pup); c.setDetail(o.detail ?? 1, 2 * Math.tan(20 * Math.PI / 180) / D.H); return true;
};
D.run = (sec, dt = 1 / 60) => D.step(sec, dt, d => D.pups?.forEach(p => p.tick(d)));
D.clear = () => { D.pups?.forEach(p => p.c.dispose()); D.pups = []; D.tree.loads.length = 0; };
import { Pigeon } from './pigeon.js';
D.bird = async (st) => { await A.cat('pigeon'); const V = THREE.Vector3, b = D.bird1 ||= new Pigeon(D.s); const s = { fold: 1, flap: 0, freq: 0, flare: 0, alert: 0, tuck: 0, up: new V(0, 1, 0), ...st, pos: new V(...st.pos), fwd: new V(...st.fwd) }; for (let i = 0; i < (st.n || 40); i++) b.update(1 / 60, s); };
import { Game, TIERS } from './game.js';
/** whole game without a screen: D.match(level, seed, [{key,kind,skill}]) then D.sim(seconds) */
D.match = async (level, seed, cast, tier = 'high', W = 1280, H = 720) => { if (!D.r) { D.r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); document.body.append(D.r.domElement); D.r.debug.onShaderError = (gl, p, vs, fs) => D.err.push('SHADER ' + (gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(p)).slice(0, 900)); } D.r.setPixelRatio(1); D.r.setSize(W, H); D.W = W; D.H = H; const g = D.g = new Game(D.r, { ...TIERS[tier], still: true }); D.log = []; g.events = (k, d) => D.log.push([+g.levelT.toFixed(1), k, d?.name || d?.p?.name || '', d?.h ? +d.h.toFixed(1) : '']); await g.init(); for (const c of cast) { const p = await g.addPlayer({ name: c.key, id: c.key, ...c }); if (c.view) g.addView(p, 'none'); } await g.build(level, seed); g.goal = 99; return g.tree.branches.length; };
D.sim = (sec, each) => { for (let i = 0; i < sec * 60; i++) { D.g.tick(1 / 60); each?.(D.g, i); } return D.log; };
D.frame = () => { const g = D.g, n = g.views.length; g.views.forEach((v, i) => v.rect = { x: Math.floor(i % 2 * D.W / (n > 1 ? 2 : 1)), y: n > 2 ? Math.floor((1 - (i >> 1)) * D.H / 2) : 0, w: n > 1 ? D.W / 2 : D.W, h: n > 2 ? D.H / 2 : D.H }); g.views.forEach(v => v.update(1 / 60)); D.r.shadowMap.needsUpdate = true; g.still = true; g.render(D.W, D.H); D.r.getContext().finish(); return D.err; };
