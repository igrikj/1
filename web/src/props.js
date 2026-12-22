// Препятствия, крошки, ракетка.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch, SKIN_LIGHT, makeRoachMaterials } from './roach_mat.js';
import { SUN } from './gfx.js';

const std = (o, light = '') => patch(new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.8, ...o }), { light: `float fr = pow(1.0 - ndv, 3.0); reflectedLight.directSpecular += uRimC * fr * smoothstep(-0.3, 0.8, up) * 0.4 * bakedAO;` + light });

export class Props {
  constructor(gltf, membrane) {
    this.geo = {}; gltf.scene.traverse((o) => { if (o.isMesh) this.geo[o.name] = o.geometry; });
    this.m = {
      stone: std({ roughness: 0.85 }), wood: std({ roughness: 0.8 }), shell: std({ roughness: 0.16, envMapIntensity: 1.3 }), fly: std({ roughness: 0.28, metalness: 0.35, envMapIntensity: 1.5 }),
      gum: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, envMapIntensity: 1.2 }), { light: SKIN_LIGHT }),
      cookie: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), { light: SKIN_LIGHT + '' }),
      wing: membrane,
      water: new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { S: { value: SUN } },
        vertexShader: 'varying vec3 n, w; void main(){ n = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: `varying vec3 n, w; uniform vec3 S; void main(){ vec3 N = normalize(n), V = normalize(cameraPosition - w); float f = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          vec3 r = reflect(-V, N); float sp = smoothstep(0.93, 0.985, dot(r, S)), ca = pow(max(dot(N, normalize(-S + vec3(0.0, 1.1, 0.0))), 0.0), 3.0);
          vec3 c = mix(vec3(0.10, 0.42, 0.62), vec3(0.75, 0.93, 1.05), f) + vec3(4.0) * sp + vec3(0.65, 0.95, 0.75) * ca * 0.8; gl_FragColor = vec4(c, clamp(0.38 + f * 0.6 + sp + ca * 0.45, 0.0, 1.0)); }` }),
    };
    const dome = (r, h) => { const p = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; p.push(new THREE.Vector2(Math.sin(Math.PI / 2 - a) * r * (1 + 0.05 * Math.sin(a * 2)), Math.sin(a) * h - 0.02)); } p[14].x = 0; return new THREE.LatheGeometry(p, 28); };
    const drop = (x, z, r, h) => { const g = dome(r, h); const y = Math.sqrt(9 - x * x - z * z) - 3; g.rotateZ(-x / 3); g.rotateX(z / 3); g.translate(x, y, z); return g; };
    this.geo.water = mergeGeometries([drop(0, 0, 0.46, 0.27), drop(0.55, 0.16, 0.2, 0.15), drop(-0.5, -0.2, 0.25, 0.17), drop(-0.3, 0.42, 0.13, 0.1), drop(0.32, -0.42, 0.12, 0.09)]);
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
    return g;
  }

  free(o) { o.visible = false; o.removeFromParent(); this.pool[o.userData.kind].push(o); }
}

/** Ракетка в «настоящем» масштабе: рядом с ней таракан — букашка. */
export function makeRacket() {
  const g = new THREE.Group(), A = 6.4, B = 8.0;
  const frame = (r, mat, z = 0, sx = 1) => {
    class E extends THREE.Curve { getPoint(t, v = new THREE.Vector3()) { const a = t * Math.PI * 2; return v.set(Math.cos(a) * A * sx, Math.sin(a) * B * sx, z); } }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new E(), 96, r, 12, true), mat); m.castShadow = false; return m;
  };
  const blue = new THREE.MeshStandardMaterial({ color: '#1257d6', roughness: 0.22, envMapIntensity: 1.4 }), white = new THREE.MeshStandardMaterial({ color: '#f4f6ff', roughness: 0.3 }), grip = new THREE.MeshStandardMaterial({ color: '#ff7a10', roughness: 0.7 });
  const f = frame(0.42, blue); f.scale.z = 1.5; g.add(f, frame(0.2, white, 0, 0.955));
  const st = new THREE.MeshStandardMaterial({ color: '#f2ffd0', roughness: 0.5 }), cyl = new THREE.CylinderGeometry(0.045, 0.045, 1, 6), n = [], M = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let x = -5.6; x <= 5.61; x += 0.8) { const l = 2 * B * Math.sqrt(1 - (x / A) ** 2); n.push(M.compose(new THREE.Vector3(x, 0, 0.03), q.identity(), new THREE.Vector3(1, l, 1)).clone()); }
  for (let y = -7.2; y <= 7.21; y += 0.8) { const l = 2 * A * Math.sqrt(Math.max(0, 1 - (y / B) ** 2)); n.push(M.compose(new THREE.Vector3(0, y, -0.03), q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2), new THREE.Vector3(1, l, 1)).clone()); }
  const im = new THREE.InstancedMesh(cyl, st, n.length); n.forEach((m, i) => im.setMatrixAt(i, m)); im.frustumCulled = false; g.add(im);
  for (const s of [1, -1]) { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 3.6, -6.6, 0), new THREE.Vector3(s * 1.6, -9.6, 0), new THREE.Vector3(s * 0.45, -12.4, 0)]); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 20, 0.42, 10), blue)); }
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 9, 8), grip); h.position.y = -16.6; g.add(h);
  g.traverse((o) => { o.frustumCulled = false; });
  const pivot = new THREE.Group(); g.position.y = 16; pivot.add(g); pivot.visible = false;
  return pivot;
}
