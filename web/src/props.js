import { GLSL_NOISE } from './glsl.js';
// Препятствия, крошки, ракетка.
import { tornHole } from './peel.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch, SKIN_LIGHT } from './roach_mat.js';
import { SUN } from './gfx.js';
import { letterGeo } from './letters.js';

const std = (o, light = '') => patch(new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.8, ...o }), { light: `float fr = pow(1.0 - ndv, 3.0); reflectedLight.directSpecular += uRimC * fr * smoothstep(-0.3, 0.8, up) * 0.4 * bakedAO;` + light });

const _dm = new THREE.Matrix4(), _dv = new THREE.Vector3(), _dq = new THREE.Quaternion(), _ds = new THREE.Vector3();
export class Props {
  constructor(gltf, membrane, worlds, quill) {
    this.geo = { ...worlds }; gltf.scene.traverse((o) => { if (o.isMesh) this.geo[o.name] = o.geometry; });
    this.m = {
      stone: std({ roughness: 0.85 }), wood: std({ roughness: 0.8 }), shell: std({ roughness: 0.16, envMapIntensity: 1.3 }), fly: std({ roughness: 0.28, metalness: 0.35, envMapIntensity: 1.5 }),
      gum: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, envMapIntensity: 1.2 }), { light: SKIN_LIGHT }),
      cookie: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { light: SKIN_LIGHT + '' }),
      wing: membrane,
      cloth: std({ roughness: 0.92, envMapIntensity: 0.5 }), foam: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }), { light: SKIN_LIGHT + 'reflectedLight.indirectDiffuse += vec3(0.16, 0.2, 0.24);' }), metal: std({ roughness: 0.3, metalness: 0.55, envMapIntensity: 1.6 }), plastic: std({ roughness: 0.22, envMapIntensity: 1.2 }),
      dark: patch(new THREE.MeshStandardMaterial({ vertexColors: true, color: '#5d6b86', roughness: 0.9 }), { light: SKIN_LIGHT }), vox: std({ roughness: 0.6 }), bolt: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.6, 6.0) }), boltR: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 2.4, 0.5), transparent: true, opacity: 0.85, depthWrite: false }),
      rock: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { light: 'float fr = pow(1.0 - ndv, 2.0); reflectedLight.indirectDiffuse += vec3(1.5, 0.35, 0.04) * (fr * 0.9 + smoothstep(0.5, 0.75, vnoise(vBind * 9.0)) * 0.8);' }),
      bubble: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { S: { value: SUN } }, vertexShader: 'varying vec3 n, w; void main(){ n = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: 'varying vec3 n, w; uniform vec3 S; void main(){ vec3 N = normalize(n), V = normalize(cameraPosition - w); float f = pow(1.0 - max(dot(N, V), 0.0), 2.2); vec3 r = reflect(-V, N); vec3 i = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + f * 9.0 + N.y * 5.0); float sp = smoothstep(0.95, 0.99, dot(r, S)) + smoothstep(0.985, 0.998, dot(r, normalize(vec3(0.6, 0.3, 0.7)))) * 0.6; gl_FragColor = vec4(mix(vec3(0.75, 0.95, 1.1), i * 1.3, 0.55) * f * 1.5 + vec3(3.0) * sp, clamp(0.10 + f * 0.85 + sp, 0.0, 1.0)); }' }),
      // струя сока: колышется, рвётся на капли, блестит
      jet: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.jetU = { t: { value: 0 } },
        vertexShader: 'varying vec3 p, n, w; uniform float t; void main(){ vec3 q = position; float h = q.y; float a = atan(q.z, q.x); float k = 1.0 + 0.16 * sin(a * 3.0 + h * 3.0 - t * 15.0) + 0.10 * sin(a * 5.0 - h * 5.0 - t * 21.0); q.xz *= k; q.x += 0.07 * h * sin(h * 2.4 - t * 9.0); p = position; n = normalize(normalMatrix * vec3(cos(a) * k, 0.12 * sin(h * 9.0 - t * 18.0 + a * 2.0) - 0.18, sin(a) * k)); vec4 v = modelViewMatrix * vec4(q, 1.0); w = v.xyz; gl_Position = projectionMatrix * v; }',
        fragmentShader: `varying vec3 p, n, w; uniform float t; ${GLSL_NOISE}
          void main(){ vec3 N = normalize(n), V = normalize(-w); if (dot(N, V) < 0.0) N = -N; float a = atan(p.z, p.x), f = 1.0 - abs(dot(N, V)), h = p.y / 2.6; vec3 q = vec3(cos(a) * 1.5, p.y * 2.0 - t * 15.0, sin(a) * 1.5); float nz = vnoise(q) * 0.65 + vnoise(q * 2.7) * 0.35;
          float al = smoothstep(h - 0.10, h + 0.06, 0.12 + nz * 1.02); if (al < 0.02) discard; vec3 L = normalize(vec3(-0.35, 0.6, 0.7)); float s = pow(max(dot(reflect(-V, normalize(N + (nz - 0.5) * 0.7)), L), 0.0), 38.0);
          vec3 c = mix(vec3(1.05, 0.40, 0.010), vec3(1.30, 0.74, 0.08), nz); c = mix(c, vec3(0.80, 0.22, 0.004), f * f * 0.6); c += s * vec3(3.2, 2.7, 2.0) + smoothstep(0.25, 0.0, abs(al - 0.5)) * 0.30 * vec3(1.0, 0.8, 0.4); gl_FragColor = vec4(c, al * (0.80 + 0.2 * f)); }` }),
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
    { const g = new THREE.BoxGeometry(0.92, 0.92, 0.92), c = new Float32Array(g.attributes.position.count * 4); for (let i = 0; i < c.length / 4; i++) c.set(i < 8 ? [0.75, 0.12, 0.03, 1] : i < 12 ? [1.0, 0.62, 0.05, 1] : [0.90, 0.25, 0.04, 1], i * 4); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); this.geo.voxel = g; this.geo.stick = new THREE.BoxGeometry(0.09, 1, 0.09); }
    { const pts = []; for (let i = 0; i <= 16; i++) { const h = i / 16; pts.push(new THREE.Vector2(0.15 + 0.10 * h + 0.30 * h * h, h * 2.6)); } this.geo.jet = new THREE.LatheGeometry(pts, 26); this.geo.hole = tornHole(); this.geo.drop = new THREE.SphereGeometry(1, 10, 8); this.m.drop = new THREE.MeshStandardMaterial({ color: '#ff9a10', roughness: 0.08, emissive: '#7a2a00', emissiveIntensity: 0.6 }); this.m.hole = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.6 }), { color: 'float hn = vnoise(vBind * 26.0); diffuseColor.rgb *= 0.78 + 0.34 * hn;', light: 'float fr = pow(1.0 - ndv, 3.0); reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * (clamp((ndl + 0.5) / 1.5, 0.0, 1.0) - clamp(ndl, 0.0, 1.0)) * vec3(1.0, 0.45, 0.1) * 0.5;' }); }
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
    if (kind === 'banana') one('banana', 'plastic', 1.0); if (kind === 'tomato') one('tomato', 'plastic', 1.0); if (kind === 'pin') one('pin', 'plastic', 1.0);
    if (kind === 'bomb') { one('bomb', 'plastic', 1.0); const f = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.4, 0.5) })); f.position.set(0.45, 1.3, -0.06); g.add(f); g.userData.anim = (t) => { f.scale.setScalar(0.8 + 0.6 * Math.abs(Math.sin(t * 37))); }; }
    if (kind === 'cake') { const m = one('cake', 'foam', 0.8); g.userData.anim = (t, o) => { m.position.y = o.h; m.rotation.set(0.9 + Math.sin(t * 4) * 0.15, 0, Math.sin(t * 3 + o.seed) * 0.25); }; }
    if (kind === 'cloud') { const m = one('foam', 'dark', 1.35); g.userData.anim = (t, o) => { m.position.y = o.h - 0.3 + Math.sin(t * 2 + o.seed) * 0.08; m.rotation.y = o.seed; }; }
    if (kind === 'block') { const m = new THREE.Mesh(this.geo.voxel, this.m.vox); m.castShadow = m.receiveShadow = true; g.add(m); g.userData.anim = (t, o) => { m.position.y = 0.46 + Math.round(Math.abs(Math.sin(t * 4 + o.seed)) * 3) / 3 * 0.12; }; }
    if (kind === 'bolt') { const z = new THREE.Group(); for (let k = 0; k < 2; k++) { let x = 0, y = 0; for (let i = 0; i < 9; i++) { const nx = ((i * 37 + k * 17) % 11 - 5) * 0.09, ny = y + 1.35, L = Math.hypot(nx - x, 1.35), b = new THREE.Mesh(this.geo.stick, this.m.bolt); b.scale.set(k ? 0.45 : 1, L, k ? 0.45 : 1); b.position.set((x + nx) / 2, (y + ny) / 2, k * 0.1); b.rotation.z = -Math.atan2(nx - x, 1.35); z.add(b); x = nx; y = ny; } } const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 28).rotateX(-Math.PI / 2), this.m.boltR); ring.position.y = 0.16; g.add(z, ring); g.userData.anim = (t, o) => { const on = o.al < 0.95; z.visible = on && Math.sin(t * 61 + o.seed) > -0.55; z.scale.x = Math.sin(t * 47) > 0 ? 1 : -1; ring.scale.setScalar(on ? 1 : 0.85 + 0.2 * Math.sin(t * 12)); }; }
    if (kind === 'flea') { const m = one('flea', 'shell', 1.1); m.rotation.y = Math.PI; } if (kind === 'foam') one('foam', 'foam', 1.25);
    if (kind === 'button') { const m = one('button', 'plastic', 0.8); m.position.y = 0.53; g.userData.anim = (t, o) => { m.rotation.z = -o.phi * 4.5 / 0.53; }; }
    if (kind === 'sat') { const m = one('satellite', 'metal', 1.0); g.userData.anim = (t, o) => { m.position.y = o.h + Math.sin(t * 2 + o.seed) * 0.08; m.rotation.set(Math.sin(t * 0.9) * 0.12, Math.sin(t * 0.7) * 0.18, Math.sin(t * 1.1 + o.seed) * 0.07); }; }
    if (kind === 'meteor') { const m = one('pebble', 'rock', 1.35); g.userData.anim = (t, o) => { if (o.vh > 0.1) m.rotation.set(t * 5, t * 3, 0); }; }
    if (kind === 'bubble') { const m = new THREE.Mesh(new THREE.SphereGeometry(0.72, 32, 20), this.m.bubble); m.renderOrder = 23; g.add(m); g.userData.anim = (t, o) => { m.position.y = 0.95 + Math.sin(t * 3 + o.seed) * 0.12; m.scale.set(1 + Math.sin(t * 7) * 0.05, 1 - Math.sin(t * 7) * 0.05, 1); }; }
    if (kind === 'jet') { const m = new THREE.Mesh(this.geo.jet, this.m.jet), b = new THREE.Mesh(this.geo.hole, this.m.hole), N = 14, dr = new THREE.InstancedMesh(this.geo.drop, this.m.drop, N); m.renderOrder = 24; b.receiveShadow = true; b.scale.setScalar(1.12); b.position.y = -0.03; dr.frustumCulled = false; g.add(m, b, dr);
      g.userData.anim = (t, o) => { this.jetU.t.value = t; m.scale.set(1, 0.86 + 0.14 * Math.sin(t * 9 + o.seed), 1); for (let i = 0; i < N; i++) { const u = (t * 1.25 + i * 0.381) % 1, a = i * 2.4 + Math.floor(t * 1.25 + i * 0.381) * 1.7, r = 0.12 + u * (0.55 + 0.5 * ((i * 0.37) % 1)), y = 0.3 + 6.6 * u - 6.2 * u * u + (i % 3) * 0.25 * u, k = (0.05 + 0.05 * ((i * 0.61) % 1)) * Math.min(1, (1 - u) * 5); dr.setMatrixAt(i, _dm.compose(_dv.set(Math.cos(a) * r, y, Math.sin(a) * r), _dq, _ds.set(k, k * (1.1 + Math.abs(1 - 2 * u) * 0.7), k))); } dr.instanceMatrix.needsUpdate = true; }; }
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
