// Препятствия, крошки, ракетка.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch, SKIN_LIGHT } from './roach_mat.js';
import { SUN } from './gfx.js';
import { letterGeo } from './letters.js';

const std = (o, light = '') => patch(new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.8, ...o }), { light: `float fr = pow(1.0 - ndv, 3.0); reflectedLight.directSpecular += uRimC * fr * smoothstep(-0.3, 0.8, up) * 0.4 * bakedAO;` + light });

export class Props {
  constructor(gltf, membrane, worlds, quill) {
    this.geo = { ...worlds }; gltf.scene.traverse((o) => { if (o.isMesh) this.geo[o.name] = o.geometry; });
    this.m = {
      stone: std({ roughness: 0.85 }), wood: std({ roughness: 0.8 }), shell: std({ roughness: 0.16, envMapIntensity: 1.3 }), fly: std({ roughness: 0.28, metalness: 0.35, envMapIntensity: 1.5 }),
      gum: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, envMapIntensity: 1.2 }), { light: SKIN_LIGHT }),
      cookie: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { light: SKIN_LIGHT + '' }),
      wing: membrane,
      cloth: std({ roughness: 0.92, envMapIntensity: 0.5 }), foam: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }), { light: SKIN_LIGHT + 'reflectedLight.indirectDiffuse += vec3(0.16, 0.2, 0.24);' }), metal: std({ roughness: 0.3, metalness: 0.55, envMapIntensity: 1.6 }), plastic: std({ roughness: 0.22, envMapIntensity: 1.2 }),
      rock: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { light: 'float fr = pow(1.0 - ndv, 2.0); reflectedLight.indirectDiffuse += vec3(1.5, 0.35, 0.04) * (fr * 0.9 + smoothstep(0.5, 0.75, vnoise(vBind * 9.0)) * 0.8);' }),
      bubble: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { S: { value: SUN } }, vertexShader: 'varying vec3 n, w; void main(){ n = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: 'varying vec3 n, w; uniform vec3 S; void main(){ vec3 N = normalize(n), V = normalize(cameraPosition - w); float f = pow(1.0 - max(dot(N, V), 0.0), 2.2); vec3 r = reflect(-V, N); vec3 i = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + f * 9.0 + N.y * 5.0); float sp = smoothstep(0.95, 0.99, dot(r, S)) + smoothstep(0.985, 0.998, dot(r, normalize(vec3(0.6, 0.3, 0.7)))) * 0.6; gl_FragColor = vec4(mix(vec3(0.75, 0.95, 1.1), i * 1.3, 0.55) * f * 1.5 + vec3(3.0) * sp, clamp(0.10 + f * 0.85 + sp, 0.0, 1.0)); }' }),
      jet: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.jetU = { t: { value: 0 } }, vertexShader: 'varying vec2 v; varying vec3 n; void main(){ v = uv; n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 v; varying vec3 n; uniform float t; void main(){ float s = 0.5 + 0.5 * sin(v.x * 44.0 + sin(v.y * 9.0 - t * 14.0) * 2.0); float a = smoothstep(1.0, 0.55, v.y) * (0.45 + 0.5 * s); gl_FragColor = vec4(mix(vec3(1.0, 0.36, 0.01), vec3(1.6, 1.0, 0.25), s * 0.7 + v.y * 0.4), a); }' }),
      water: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { S: { value: SUN } },
        vertexShader: 'varying vec3 n, w; void main(){ n = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: `varying vec3 n, w; uniform vec3 S; void main(){ vec3 N = normalize(n), V = normalize(cameraPosition - w); float f = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          vec3 r = reflect(-V, N); float sp = smoothstep(0.93, 0.985, dot(r, S)), ca = pow(max(dot(N, normalize(-S + vec3(0.0, 1.1, 0.0))), 0.0), 3.0);
          vec3 c = mix(vec3(0.10, 0.42, 0.62), vec3(0.75, 0.93, 1.05), f) + vec3(4.0) * sp + vec3(0.65, 0.95, 0.75) * ca * 0.8; gl_FragColor = vec4(c, clamp(0.38 + f * 0.6 + sp + ca * 0.45, 0.0, 1.0)); }` }),
    };
    const dome = (r, h) => { const p = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; p.push(new THREE.Vector2(Math.sin(Math.PI / 2 - a) * r * (1 + 0.05 * Math.sin(a * 2)), Math.sin(a) * h - 0.02)); } p[14].x = 0; return new THREE.LatheGeometry(p, 28); };
    const drop = (x, z, r, h) => { const g = dome(r, h); const y = Math.sqrt(20.25 - x * x - z * z) - 4.5; g.rotateZ(-x / 4.5); g.rotateX(z / 4.5); g.translate(x, y, z); return g; };
    this.geo.water = mergeGeometries([drop(0, 0, 0.46, 0.27), drop(0.55, 0.16, 0.2, 0.15), drop(-0.5, -0.2, 0.25, 0.17), drop(-0.3, 0.42, 0.13, 0.1), drop(0.32, -0.42, 0.12, 0.09)]);
    this.quill = quill; const box = (w, h, d, c) => { const g = new THREE.BoxGeometry(w, h, d); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4).fill(0).map((_, i) => [...c, 1][i % 4]), 4)); return g; };
    { const y = (x) => Math.sqrt(20.25 - x * x) - 4.5; const g = new THREE.BoxGeometry(6.6, 0.42, 0.34, 1, 1, 1); g.translate(0, 0.19, 0); const c = new Float32Array(g.attributes.position.count * 4); for (let i = 0; i < c.length / 4; i++) { const k = g.attributes.position.getY(i) > 0.3 ? 1 : 0.6; c.set([0.95 * k, 0.32 * k, 0.05 * k, 1], i * 4); } g.setAttribute('color', new THREE.BufferAttribute(c, 4)); this.geo.rib = g; void y; }
    { const sh = new THREE.Shape(); sh.absarc(0, 0, 0.62, 0, 6.2832); for (const [x, y] of [[0.17, 0.17], [-0.17, 0.17], [0.17, -0.17], [-0.17, -0.17]]) { const h = new THREE.Path(); h.absarc(x, y, 0.085, 0, 6.2832); sh.holes.push(h); } const g = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 20 }); g.translate(0, 0, -0.06); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4).map((_, i) => [0.9, 0.05, 0.28, 1][i % 4]), 4)); this.geo.button = g; }
    { const g = new THREE.BoxGeometry(1.08, 0.10, 0.74, 6, 1, 1); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4).fill(1), 4)); const q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i); q.setY(i, q.getY(i) + Math.sqrt(20.25 - x * x - z * z) - 4.5 + 0.03); } this.geo.tile = g; } void box;
    this.pool = {};
    this.crumbs = new THREE.InstancedMesh(this.geo.crumb, this.m.cookie, 40); this.crumbs.castShadow = true; this.crumbs.frustumCulled = false; this.crumbs.count = 0;
  }

  mesh(geo, mat, sh = true) { const m = new THREE.Mesh(this.geo[geo], this.m[mat]); m.castShadow = sh; m.receiveShadow = sh; return m; }

  make(kind) {
    const p = this.pool[kind] ||= []; if (p.length) { const o = p.pop(); o.visible = true; return o; }
    const g = new THREE.Group(); g.userData.kind = kind;
    if (kind === 'pebble') { const m = this.mesh('pebble', 'stone'); g.add(m); }
    if (kind === 'twig') g.add(this.mesh('twig', 'wood'));
    if (kind === 'gum') g.add(this.mesh('gum', 'gum'));
    if (kind === 'water') { const m = this.mesh('water', 'water', false); m.renderOrder = 12; g.add(m); }
    if (kind === 'bug') { const a = this.mesh('bugLegsA', 'shell'), b = this.mesh('bugLegsB', 'shell'), c = this.mesh('bug', 'shell'); const r = new THREE.Group(); r.add(a, b, c); r.rotation.y = Math.PI; r.scale.setScalar(1.15); g.add(r); g.userData.anim = (t) => { a.rotation.y = Math.sin(t * 26) * 0.24; b.rotation.y = -Math.sin(t * 26) * 0.24; c.position.y = Math.abs(Math.sin(t * 26)) * 0.025; c.rotation.z = Math.sin(t * 13) * 0.05; }; }
    if (kind === 'fly') {
      const r = new THREE.Group(), c = this.mesh('fly', 'fly'), w = [1, -1].map((s) => { const h = new THREE.Group(), m = this.mesh('flyWing', 'wing', false); m.renderOrder = 21; h.position.set(s * 0.1, 0.19, -0.05); h.scale.x = s; h.add(m); return h; });
      r.add(c, ...w); r.scale.setScalar(1.5); g.add(r);
      g.userData.anim = (t, o) => { const f = Math.sin(t * 95); w[0].rotation.set(0, 0.25, 0.35 + f * 0.75); w[1].rotation.set(0, -0.25, -0.35 - f * 0.75); r.position.y = o.h + Math.sin(t * 5 + o.seed) * 0.09; r.rotation.set(0.15 + Math.sin(t * 3) * 0.1, Math.sin(t * 1.7 + o.seed) * 0.35, Math.sin(t * 4.3 + o.seed) * 0.16); };
    }
    const one = (geo, mat, sc = 1) => { const m = this.mesh(geo, mat); m.scale.setScalar(sc); g.add(m); return m; };
    if (kind === 'seed') one('seed', 'cookie', 1.05).material = this.m.plastic; if (kind === 'apple') one('apple', 'plastic', 1.05); if (kind === 'mushroom') one('mushroom', 'plastic', 1.05); if (kind === 'bone') one('bone', 'cloth'); if (kind === 'sock') one('sock', 'cloth', 1.05); if (kind === 'crater') one('crater', 'stone', 1.0); if (kind === 'rib') one('rib', 'plastic');
    if (kind === 'flea') { const m = one('flea', 'shell', 1.1); m.rotation.y = Math.PI; } if (kind === 'foam') one('foam', 'foam', 1.25);
    if (kind === 'button') { const m = one('button', 'plastic', 0.8); m.position.y = 0.53; g.userData.anim = (t, o) => { m.rotation.z = -o.phi * 4.5 / 0.53; }; }
    if (kind === 'sat') { const m = one('satellite', 'metal', 1.0); g.userData.anim = (t, o) => { m.position.y = o.h + Math.sin(t * 2 + o.seed) * 0.08; m.rotation.set(Math.sin(t * 0.9) * 0.12, Math.sin(t * 0.7) * 0.18, Math.sin(t * 1.1 + o.seed) * 0.07); }; }
    if (kind === 'meteor') { const m = one('pebble', 'rock', 1.35); g.userData.anim = (t, o) => { if (o.vh > 0.1) m.rotation.set(t * 5, t * 3, 0); }; }
    if (kind === 'bubble') { const m = new THREE.Mesh(new THREE.SphereGeometry(0.72, 32, 20), this.m.bubble); m.renderOrder = 23; g.add(m); g.userData.anim = (t, o) => { m.position.y = 0.95 + Math.sin(t * 3 + o.seed) * 0.12; m.scale.set(1 + Math.sin(t * 7) * 0.05, 1 - Math.sin(t * 7) * 0.05, 1); }; }
    if (kind === 'jet') { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.17, 2.7, 18, 6, true).translate(0, 1.3, 0), this.m.jet), b = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.13, 8, 22).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ff8a00', roughness: 0.2 })); m.renderOrder = 24; g.add(m, b); g.userData.anim = (t, o) => { this.jetU.t.value = t; const k = 0.75 + 0.25 * Math.sin(t * 9 + o.seed); m.scale.set(1, k, 1); b.scale.setScalar(1 + Math.sin(t * 9) * 0.08); }; }
    if (kind === 'letter') { const m = new THREE.Mesh(letterGeo('А'), this.m.letter ||= std({ roughness: 0.28, color: '#ffffff', envMapIntensity: 1.1 })), m2 = this.m.letterB ||= std({ roughness: 0.28, color: '#ff8a12', envMapIntensity: 1.1 }); m.castShadow = m.receiveShadow = true; g.add(m); g.userData.init = (o) => { m.geometry = letterGeo(o.ch); m.material = o.hud || Math.random() < 0.6 ? this.m.letter : m2; m.rotation.set(0, o.face || 0, 0); m.scale.setScalar(0.88); }; g.userData.anim = (t, o) => { const q = Math.min(1, Math.max(0, (o.al - 0.42) / 0.55)); m.rotation.x = -1.4 * q * q * (3 - 2 * q); m.rotation.z = o.vh > 0.05 ? Math.sin(o.seed + o.vh * 0.5) * 0.7 : m.rotation.z * 0.8; }; }
    if (kind === 'spikes') { const n = 26, m = new THREE.InstancedMesh(this.quill, this.m.plastic, n), d = new THREE.Object3D(); m.castShadow = true; m.frustumCulled = false; for (let i = 0; i < n; i++) { const a = i * 2.4, r = 0.52 * Math.sqrt((i + 0.5) / n); d.position.set(Math.cos(a) * r * 1.05, -0.05, Math.sin(a) * r * 0.62); d.rotation.set(Math.sin(a) * r * 0.5, 0, -Math.cos(a) * r * 0.5); d.scale.set(1.5, 1.0 + (i % 5) * 0.07, 1.5); d.updateMatrix(); m.setMatrixAt(i, d.matrix); } g.add(m); g.userData.anim = (t, o) => { o.k = (o.k || 0) + ((o.on ? 1 : 0.06) - (o.k || 0)) * 0.35; m.scale.y = Math.max(0.05, o.k); m.position.x = o.on ? 0 : Math.sin(t * 60) * 0.015; }; }
    if (kind === 'tile') { const m = new THREE.Mesh(this.geo.tile, new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.25, emissive: '#fff' })); m.receiveShadow = true; g.add(m); g.userData.anim = (t, o) => { const e = m.material.emissive, lock = o.al < 0.62; if (o.on) e.setRGB(2.2, 0.05, 0.10); else e.setRGB(0.02, 0.75, 0.55); m.material.emissiveIntensity = lock ? 1.15 : 0.75; }; }
    return g;
  }

  free(o) { o.visible = false; o.removeFromParent(); this.pool[o.userData.kind].push(o); }
}

/** Ракетка в «настоящем» масштабе: рядом с ней таракан — букашка. */
export function makeRacket() {
  const g = new THREE.Group(), A = 8.2, B = 10.2;
  const frame = (r, mat, z = 0, sx = 1) => {
    class E extends THREE.Curve { getPoint(t, v = new THREE.Vector3()) { const a = t * Math.PI * 2; return v.set(Math.cos(a) * A * sx, Math.sin(a) * B * sx, z); } }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new E(), 96, r, 12, true), mat); m.castShadow = false; return m;
  };
  const blue = new THREE.MeshStandardMaterial({ color: '#1257d6', roughness: 0.22, envMapIntensity: 1.4 }), white = new THREE.MeshStandardMaterial({ color: '#f4f6ff', roughness: 0.3 }), grip = new THREE.MeshStandardMaterial({ color: '#ff7a10', roughness: 0.7 });
  const f = frame(0.42, blue); f.scale.z = 1.5; g.add(f, frame(0.2, white, 0, 0.955));
  const st = new THREE.MeshStandardMaterial({ color: '#f2ffd0', roughness: 0.5 }), cyl = new THREE.CylinderGeometry(0.045, 0.045, 1, 6), n = [], M = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let x = -7.2; x <= 7.21; x += 0.9) { const l = 2 * B * Math.sqrt(1 - (x / A) ** 2); n.push(M.compose(new THREE.Vector3(x, 0, 0.03), q.identity(), new THREE.Vector3(1, l, 1)).clone()); }
  for (let y = -9; y <= 9.01; y += 0.9) { const l = 2 * A * Math.sqrt(Math.max(0, 1 - (y / B) ** 2)); n.push(M.compose(new THREE.Vector3(0, y, -0.03), q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2), new THREE.Vector3(1, l, 1)).clone()); }
  const im = new THREE.InstancedMesh(cyl, st, n.length); n.forEach((m, i) => im.setMatrixAt(i, m)); im.frustumCulled = false; g.add(im);
  for (const s of [1, -1]) { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 4.6, -8.4, 0), new THREE.Vector3(s * 2.0, -12.2, 0), new THREE.Vector3(s * 0.5, -15.6, 0)]); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 20, 0.42, 10), blue)); }
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 9, 8), grip); h.position.y = -20; g.add(h);
  g.traverse((o) => { o.frustumCulled = false; });
  const pivot = new THREE.Group(); g.position.y = 20; pivot.add(g); pivot.visible = false;
  return pivot;
}
