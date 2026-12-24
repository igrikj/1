// Собака: одна кожа на скелете, шерсть слоями, мокрая пасть, живые глаза. Модель — models/dog_build.py.
import * as THREE from 'three';
import { patch, roachU } from './roach_mat.js';
import { R } from './ball.js';
import { GLSL_NOISE } from './glsl.js';

const M = THREE.MathUtils, ss = M.smoothstep, lerp = M.lerp;
const HZ = -17, FURMAX = 2.6;                          // шарнир челюстей; длина шерсти, записанная в модели как 1
const furU = { uHair: { value: null }, uWind: { value: new THREE.Vector3() }, uWet: { value: 0 } };

/** Объёмная карта волосков: r — высота волоска в этой точке, g — его номер. Кожа режет её как срез, поэтому швов нет. */
function hairTex(N = 96, C = 24) {
  const d = new Uint8Array(N * N * N * 2), k = N / C, rad = 0.78 * k, r2 = rad * rad; let s = 11; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let z = 0; z < C; z++) for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const px = (x + rnd()) * k, py = (y + rnd()) * k, pz = (z + rnd()) * k, h = 0.5 + 0.5 * rnd(), id = (rnd() * 255) | 0;
    for (let c = Math.ceil(pz - rad); c <= pz + rad; c++) for (let b = Math.ceil(py - rad); b <= py + rad; b++) for (let a = Math.ceil(px - rad); a <= px + rad; a++) {
      const q = (a - px) ** 2 + (b - py) ** 2 + (c - pz) ** 2; if (q > r2) continue; const v = (h * (1 - q / r2) * 255) | 0, i = 2 * (((c + N) % N) * N * N + ((b + N) % N) * N + ((a + N) % N)); if (v > d[i]) { d[i] = v; d[i + 1] = id; }
    }
  }
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const HAIR = `
  uniform sampler3D uHair; varying vec4 vFur; varying vec3 vComb; varying float vL;
  vec2 hairAt(vec3 p, float len){ float k = smoothstep(0.95, 0.55, len); vec2 a = texture(uHair, p * 0.140).rg; return k < 0.01 ? a : mix(a, texture(uHair, p.yzx * 0.37).rg, k); }       // на морде волоски короче и тоньше
  float tuft(vec3 p){ return 0.62 + 0.38 * smoothstep(0.25, 0.7, vnoise(p * 0.95) * 0.65 + vnoise(p * 2.3) * 0.35); }`;
const FUR_LIGHT = `
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.25, 0.25, 0.27) * furK * (0.35 + 0.65 * bakedAO);
  { vec3 T = normalize(vComb + normal * 0.35), Vv = normalize(vViewPosition), Hh = normalize(uSunV + Vv); float th = dot(T, Hh), sn = sqrt(max(0.0, 1.0 - th * th));
    float wr = clamp((ndl + 0.42) / 1.42, 0.0, 1.0) - clamp(ndl, 0.0, 1.0); reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * wr * vec3(1.0, 0.80, 0.62) * 0.75 * bakedAO;
    reflectedLight.directSpecular += uSunC * mix(vec3(1.0), diffuseColor.rgb * 1.6, 0.6) * pow(sn, 26.0) * smoothstep(-0.25, 0.5, ndl) * 0.13 * furK * bakedAO;
    float fr = pow(1.0 - ndv, 2.4); reflectedLight.directSpecular += (uRimC * 0.42 * smoothstep(-0.4, 0.7, up) + uSunC * 0.14 * smoothstep(-0.5, 0.5, ndl)) * fr * furK * mix(vec3(1.0), diffuseColor.rgb, 0.4) * bakedAO; }`;

/** Кожа: где есть шерсть — тёмные корни, где нет — мокрая плоть, нос или язык. */
function skinMat() {
  const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, envMapIntensity: 0.7 }), {
    vs: 'attribute vec4 _fur; varying vec4 vFur; varying vec3 vComb; varying float vL;',
    vsMain: `vFur = vec4(_fur.xyz, _fur.w * ${FURMAX.toFixed(1)}); vL = 0.0; vComb = normalize((modelViewMatrix * vec4(mat3(skinMatrix) * (_fur.xyz + vec3(1e-4)), 0.0)).xyz);`,
    fs: HAIR,
    color: `float furK = smoothstep(0.02, 0.10, vFur.w), bald = 1.0 - furK; vec2 hr = hairAt(vBind, vFur.w); float kind = vFur.x;
      float isNose = bald * smoothstep(0.3, 0.45, kind) * smoothstep(0.8, 0.6, kind), isTng = bald * smoothstep(0.8, 0.95, kind);
      diffuseColor.rgb *= mix(1.0, (0.60 + 0.30 * hr.r) * mix(0.8, 1.05, tuft(vBind)), furK);
      float vein = smoothstep(0.10, 0.0, abs(vnoise(vBind * vec3(1.1, 1.4, 0.8)) - 0.5)) * smoothstep(0.35, 0.65, vnoise(vBind * 0.6 + 7.0)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.80, 0.42, 0.52), vein * 0.5 * bald * (1.0 - isNose));`,
    normal: `{ float lod = smoothstep(0.10, 0.035, length(fwidth(vBind))), peb = 0.0; { vec3 q = vBind * 2.9; vec3 c = fract(q + vnoise(q * 0.7) * 0.9) - 0.5; peb = smoothstep(0.62, 0.15, length(c)); }
      vec3 pq = fract(vBind * vec3(3.4, 2.0, 3.4)) - 0.5; float pap = smoothstep(0.42, 0.0, length(pq)) * 0.6 + vnoise(vBind * 9.0) * 0.4;
      float H = mix(mix(vnoise(vBind * 1.7) * 0.16 + vnoise(vBind * 4.6) * 0.045 * lod, peb * 0.075 * lod, isNose), pap * 0.040 * lod, isTng); H = mix(H, hr.r * 0.12, furK);
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(H) * r1 + dFdy(H) * r2)); }`,
    rough: 'roughnessFactor = mix(mix(mix(0.22, 0.34, isNose), 0.38, isTng), 0.95, furK);',
    light: `${FUR_LIGHT}
      float wrap = clamp((ndl + 0.6) / 1.6, 0.0, 1.0) - clamp(ndl, 0.0, 1.0), fl = bald * (1.0 - isNose); float open_ = mix(1.0, smoothstep(0.10, 0.62, bakedAO), fl); reflectedLight.directDiffuse *= open_; reflectedLight.directSpecular *= open_ * open_; reflectedLight.indirectSpecular *= open_;
      reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * wrap * vec3(1.0, 0.36, 0.30) * 0.75 * bakedAO * fl;
      reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.30, 0.10, 0.09) * fl * (0.25 + 0.75 * bakedAO);
      reflectedLight.directSpecular += vec3(1.0, 0.92, 0.88) * smoothstep(0.90, 0.985, dot(normal, normalize(vec3(-0.30, 0.55, 0.78)))) * 0.42 * bald * bakedAO * open_;`,
  });
  return withFur(m);
}
function withFur(m) { const f = m.onBeforeCompile; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, furU); f(s); }; return m; }

/** Слои шерсти: каждый следующий дальше от кожи и отпускает короткие волоски. */
function coatMat() {
  const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 }), {
    vs: 'attribute vec4 _fur; attribute float layer; uniform vec3 uWind; uniform float uTime; varying vec4 vFur; varying vec3 vComb; varying float vL;', fs: HAIR,
    color: `vec2 hr = hairAt(vBind, vFur.w); float furK = 1.0, tf = tuft(vBind); if (vFur.w < 0.03 || hr.r * tf * smoothstep(0.0, 0.14, vFur.w) < vL * 0.80) discard;
      diffuseColor.rgb *= mix(mix(0.62, 0.80, diffuseColor.b), 1.14, smoothstep(0.0, 0.75, vL)) * (0.84 + 0.32 * hr.g) * mix(0.84, 1.06, tf); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), (hr.g - 0.5) * 0.18);`,
    normal: 'normal = normalize(normal + vComb * (hr.g - 0.5) * 0.5 + cross(normal, vComb) * (fract(hr.g * 7.3) - 0.5) * 0.7);',
    light: `${FUR_LIGHT} reflectedLight.indirectDiffuse *= mix(0.62, 1.12, vL);`,
  });
  const f = m.onBeforeCompile; m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, furU); f(s);
    s.vertexShader = s.vertexShader.replace('uniform float uTime;', 'uniform float uTime;').replace('#include <skinning_vertex>', `#include <skinning_vertex>
      { mat3 SM = mat3(skinMatrix); vec3 cb = normalize(SM * _fur.xyz + vec3(1e-4)), nn = normalize(objectNormal); float L = _fur.w * ${FURMAX.toFixed(1)}, h = layer; vL = h; vFur = vec4(_fur.xyz, L);
        vec3 wd = uWind * (0.65 + 0.35 * sin(uTime * 13.0 + position.x * 0.45 + position.z * 0.3)); wd -= nn * min(0.0, dot(wd, nn));
        transformed += (nn * (0.95 - 0.38 * h) + cb * (0.20 + 0.85 * h) * (1.0 + 0.9 * smoothstep(0.9, 0.4, L)) + wd * h) * L * h; vComb = normalize((modelViewMatrix * vec4(cb, 0.0)).xyz); }`);
  }; return m;
}
function eyeMat() {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.05, envMapIntensity: 1.0 }), {
    color: `vec3 d = normalize(vBind); float th = acos(clamp(d.z, -1.0, 1.0)), a = atan(d.y, d.x), pu = 0.44 * uPupilD, ir = 0.98;
      float fib = vnoise(vec3(cos(a) * 11.0, sin(a) * 11.0, th * 3.0)) * 0.6 + vnoise(vec3(cos(a) * 26.0, sin(a) * 26.0, th * 5.0)) * 0.4, u = clamp((th - pu) / (ir - pu), 0.0, 1.0);
      vec3 iris = mix(vec3(0.36, 0.115, 0.018), vec3(0.95, 0.42, 0.07), fib) * mix(0.55, 1.45, smoothstep(0.75, -0.75, d.y / 0.75)); iris = mix(iris * vec3(1.15, 0.9, 0.6), iris, smoothstep(0.0, 0.35, u)) * mix(1.0, 0.12, smoothstep(0.66, 1.0, u));
      vec3 wh = mix(vec3(0.90, 0.88, 0.86), vec3(0.62, 0.40, 0.38), smoothstep(1.15, 1.55, th)); wh = mix(wh, vec3(0.75, 0.25, 0.22), smoothstep(0.06, 0.0, abs(vnoise(vec3(a * 5.0, th * 2.0, 1.0)) - 0.5)) * smoothstep(0.95, 1.4, th) * 0.6);
      diffuseColor.rgb = mix(mix(vec3(0.004), iris, smoothstep(pu - 0.02, pu + 0.03, th)), wh, smoothstep(ir - 0.015, ir + 0.03, th));`,
    fs: 'uniform float uPupilD;',
    light: `vec3 rn = normal; reflectedLight.directSpecular += vec3(3.2) * smoothstep(0.935, 0.952, dot(rn, normalize(vec3(-0.30, 0.42, 0.86))));
      reflectedLight.directSpecular += vec3(1.1, 1.3, 1.6) * smoothstep(0.980, 0.988, dot(rn, normalize(vec3(0.30, -0.24, 0.92))));
      reflectedLight.directDiffuse *= 0.72 + 0.28 * smoothstep(0.5, -0.1, up); reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.30;`,
  });
}

export class Dog {
  constructor(gltf, envPlain) {
    furU.uHair.value ||= hairTex(); const root = this.root = new THREE.Group(); root.visible = false; root.add(gltf.scene); this.b = {}; const mesh = {}, geo = {};
    gltf.scene.traverse((o) => { if (o.isBone) this.b[o.name] = o; if (o.isMesh) { mesh[o.name] = o; geo[o.name.slice(4)] = o.geometry; } }); const b = this.b; for (const n of ['inc', 'can', 'mol', 'uvula']) mesh['dog_' + n].removeFromParent();
    this.rest = {}; for (const k in b) this.rest[k] = b[k].position.clone();
    const skin = skinMat(), coat = coatMat(); skin.envMap = coat.envMap = envPlain; skin.envMapIntensity = 0.55; coat.envMapIntensity = 0.5; const ivory = this.ivory = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, envMap: envPlain, envMapIntensity: 0.55 }), { light: 'float wrap = clamp((ndl + 0.5) / 1.5, 0.0, 1.0) - clamp(ndl, 0.0, 1.0); reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * wrap * vec3(1.0, 0.85, 0.68) * 0.8; reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.16; reflectedLight.directSpecular += vec3(0.9) * smoothstep(0.95, 0.985, dot(normal, normalize(vec3(-0.35, 0.35, 0.87))));' });
    const leather = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, envMapIntensity: 0.8 }), gold = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.20, metalness: 1, envMap: envPlain, envMapIntensity: 2.2 });
    this.coats = [];
    for (const [n, m] of [['dog_head', skin], ['dog_body', skin], ['dog_collar', leather], ['dog_metal', gold], ['dog_whisk', leather]]) { const o = mesh[n]; o.material = m; o.frustumCulled = false; o.receiveShadow = n === 'dog_head'; o.renderOrder = 2; }
    for (const n of ['dog_head', 'dog_body']) {                                    // слои шерсти — только там, где она растёт
      const o = mesh[n], g0 = o.geometry, f = g0.attributes._fur, ix = g0.index.array, keep = []; const ps = g0.attributes.position, front = [], back = [], bf = [], bb = [];
      for (let i = 0; i < ix.length; i += 3) { const a = ix[i], q = [a, ix[i + 1], ix[i + 2]], skin = f.getW(q[0]) + f.getW(q[1]) + f.getW(q[2]) < 0.02, near = skin || (ps.getZ(a) > -19 && ps.getY(a) < 15.5); (near ? bf : bb).push(...q); if (!skin) (near ? front : back).push(...q); }
      keep.push(...front, ...back); const nf = front.length, nb = bf.length; g0.setIndex(bf.concat(bb));      // сначала то, что видно, когда мяч уже в пасти
      const g = new THREE.InstancedBufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); g.setIndex(keep); const c = new THREE.SkinnedMesh(g, coat); c.bind(o.skeleton, o.bindMatrix); c.frustumCulled = false; c.renderOrder = 3; c.receiveShadow = false; c.nf = nf; o.nf = nb; gltf.scene.add(c); this.coats.push(c);
    }
    this.mesh = mesh; this.setShells(12);
    // зубы: передние семь — те самые, между которыми прячется таракан
    const T = (g, bone, x, y, z, sx, sy, sz) => { const f = new THREE.Mesh(geo[g], ivory); f.position.set(x, y, z - HZ); f.scale.set(sx, sy, sz); f.receiveShadow = true; b[bone].add(f); return f; };
    this.teeth = []; this.fangs = []; for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.86, k = Math.abs(i - 3), f = T('inc', 'up', x, Math.sqrt(R * R - x * x) + 3.05, 0.35 - 0.1 * k, 1.1 + 0.02 * k, 1.12, 1.12); f.castShadow = true; f.y0 = f.position.y; this.teeth.push(f); }
    for (const s of [1, -1]) {
      { const f = T('can', 'up', s * 3.72, 6.45, -0.75, 1.0, 1.02, 1.0); f.rotation.z = s * 0.05; f.k0 = 1.02; this.fangs.push(f); } [[4.62, 6.1, -2.75, 0.95], [5.2, 5.55, -4.75, 1.05], [5.55, 4.85, -6.95, 1.1]].forEach(([x, y, z, k]) => { const f = T('mol', 'up', s * x, y, z, k, k, k); f.rotation.y = s * -0.12; f.k0 = k; this.fangs.push(f); });
      T('can', 'low', s * 2.95, -4.35, 0.75, 0.78, -0.72, 0.78); [[4.0, -3.9, -0.9, 0.8], [4.75, -3.3, -3.1, 0.92], [5.25, -2.6, -5.3, 1.0]].forEach(([x, y, z, k]) => { T('mol', 'low', s * x, y, z, k, -k * 0.85, k); });
    }
    for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.74; T('inc', 'low', x, -4.45, 1.95 - 0.13 * x * x, 0.86, -0.46, 0.8); }
    // глаза
    const em = eyeMat(); this.pupil = { value: 1 }; const ef = em.onBeforeCompile; em.onBeforeCompile = (s) => { s.uniforms.uPupilD = this.pupil; ef(s); };
    for (const s of ['L', 'R']) { const e = new THREE.Mesh(new THREE.SphereGeometry(3.15, 40, 28).rotateX(Math.PI / 2), em); b['eye' + s].add(e); }
    // язычок в горле, слюна
    const flesh = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, envMapIntensity: 0.6 }), { light: 'reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.30, 0.10, 0.09); reflectedLight.directSpecular += vec3(0.6) * smoothstep(0.93, 0.985, dot(normal, normalize(vec3(-0.30, 0.55, 0.78))));' });
    this.uv = new THREE.Mesh(geo.uvula, flesh); this.uv.position.set(0, 7.0, -13.9 - HZ); this.uv.scale.setScalar(1.0); b.up.add(this.uv);
    const dm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.04, envMapIntensity: 1.6, transparent: true, opacity: 0.38, depthWrite: false }), dg = new THREE.CylinderGeometry(1, 1, 1, 7, 6, true); { const p = dg.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.35 + 0.65 * Math.pow(Math.abs(p.getY(i)) * 2, 2.0); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
    this.drool = [[4.35, 6.0, -2.2, 3.7, -4.0, -0.9], [-3.95, 6.3, -1.2, -3.3, -4.3, 0.4], [5.3, 5.0, -5.6, 4.9, -3.0, -4.2], [-5.0, 5.4, -4.4, -4.6, -3.2, -3.0]].map((d) => { const m = new THREE.Mesh(dg, dm); m.renderOrder = 6; root.add(m); return { m, a: new THREE.Vector3(d[0], d[1], d[2] - HZ), b: new THREE.Vector3(d[3], d[4], d[5] - HZ), k: 1 }; });
    gltf.scene.traverse((o) => { if (o.isBone) o.matrixAutoUpdate = true; });
    this.s = {}; this.up = 0.34; this.low = 0.2; this.blink = 0; this.blinkT = 1; this.lid = 1; this.browK = 0; this.px = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.first = true; this.full(true);
  }

  setShells(n) { n = Math.max(5, n); if (this.n === n) return; this.n = n; const a = new Float32Array(Array.from({ length: n }, (_, i) => 1 - i / n)); for (const c of this.coats) { c.geometry.setAttribute('layer', new THREE.InstancedBufferAttribute(a, 1)); c.geometry.instanceCount = c === this.coats[1] ? Math.ceil(n * 0.65) : n; } }
  /** Вся собака или только голова (когда мяч уже в пасти, тела не видно). */
  full(v) { this.whole = v; this.mesh.dog_body.visible = this.coats[1].visible = this.mesh.dog_collar.visible = this.mesh.dog_metal.visible = v; for (const m of [this.mesh.dog_head, this.coats[0]]) m.geometry.setDrawRange(0, v || innerWidth > innerHeight * 0.8 ? Infinity : m.nf); }
  spring(k, to, dt, w = 160, z = 11) { const s = this.s[k] ||= { x: to, v: 0 }; s.v += ((to - s.x) * w - s.v * z) * dt; s.x += s.v * dt; return s.x; }

  /** o: { up, low — раскрытие челюстей; gap — щербина; lid — глаза 0..1.3; brow; pupil; gaze: точка в мире; tng — язык наружу 0..1; leap — полёт 0..1 } */
  pose(dt, t, o) {
    dt = Math.min(dt, 0.033); const b = this.b, q = this.rest, r = this.root, v = this.vel; if (this.first) { this.px.copy(r.position); this.first = false; } v.lerp(_v.copy(r.position).sub(this.px).divideScalar(Math.max(dt, 1e-3)), 0.35); this.px.copy(r.position);
    const vy = M.clamp(v.y * 0.012, -1, 1), rush = M.clamp(v.z * 0.007, -1, 1.4), leap = o.leap ?? 0, dUp = (o.up - this.up) / Math.max(dt, 1e-3); this.up = o.up; this.low = o.low;
    furU.uWind.value.set(0, -vy * 0.5, -0.55 * Math.max(0, rush) - 0.18 * leap);
    b.up.rotation.x = -o.up; b.low.rotation.x = o.low;
    // уши болтаются от движения головы
    for (const [s, m] of [['L', 1], ['R', -1]]) {
      const f = Math.sin(t * 13 + m) * 0.10 * leap, l = this.spring('e' + s, -vy * 0.9 + rush * 0.45 + 0.35 * leap + f + M.clamp(dUp * 0.05, -0.5, 0.5), dt, 130, 9), l2 = this.spring('f' + s, l * 1.15 + f, dt, 90, 7);
      b['ear0' + s].rotation.set(0, m * 0.22 * Math.max(0, rush), m * (l * 0.75 - 0.30)); b['ear1' + s].rotation.set(0, m * 0.30 * Math.max(0, rush), m * (l2 * 0.8 - 0.22));
      const fl = this.spring('b' + s, M.clamp(-dUp * 0.05 - vy * 0.3, -0.5, 0.5), dt, 300, 12); b['flew' + s].position.copy(q['flew' + s]); b['flew' + s].position.y += fl * 1.3 - (o.cute ?? 0) * 0.9 + Math.sin(t * 23 + m) * 0.10 * leap; b['flew' + s].position.x += m * (0.25 * rush + Math.abs(fl) * 0.5);
      b['brow' + s].position.copy(q['brow' + s]); b['brow' + s].position.y += (o.brow ?? 0) * 0.95 + (m > 0 ? 0.35 : 0) * (o.quirk ?? 0); b['brow' + s].position.z += 0.2 * Math.max(0, o.brow ?? 0);
    }
    if (this.whole) {
      this.blinkT -= dt; if (this.blinkT < 0) { this.blink = 1; this.blinkT = 1.6 + Math.random() * 2; } this.blink = Math.max(0, this.blink - dt * 8); const bl = Math.sin(Math.min(1, this.blink) * Math.PI), L = (o.lid ?? 1) * (1 - bl); this.pupil.value += ((o.pupil ?? 1) - this.pupil.value) * Math.min(1, dt * 9);
      for (const s of ['L', 'R']) { const m = s === 'L' ? 1 : -1; b['lidU' + s].rotation.set(-0.98 * L, 0, m * -0.10); b['lidD' + s].rotation.set(0.70 * Math.min(1, L) - 0.25 * (o.smile ?? 0), 0, m * 0.06); const e = b['eye' + s]; if (o.gaze) { e.parent.updateWorldMatrix(true, false); _v.copy(o.gaze); e.parent.worldToLocal(_v).sub(e.position); e.rotation.set(M.clamp(-Math.atan2(_v.y, _v.z), -0.42, 0.50), M.clamp(Math.atan2(_v.x, _v.z), -0.42, 0.42), 0); } }
      const g = t * 9; b.chest.rotation.set(0.05 * Math.sin(g) * leap - vy * 0.10, 0, 0); b.hips.rotation.set(0.12 * leap + 0.10 * Math.sin(g + 1) * leap, 0.06 * Math.sin(t * 15) * leap, 0);
      for (const [s, m] of [['L', 1], ['R', -1]]) { const a = Math.sin(g + (m > 0 ? 0 : 0.9)); b['arm' + s].rotation.set(-0.16 * a - 0.12, m * -0.05, 0); b['fore' + s].rotation.set(0.20 * a + 0.05, 0, 0); b['paw' + s].rotation.set(0.25 * a, 0, m * 0.08); b['leg' + s].rotation.set(0.28 * Math.sin(g + 2 + m * 0.4), 0, 0); b['shin' + s].rotation.set(0.2 * Math.sin(g + 3 + m * 0.4), 0, 0); b['foot' + s].rotation.set(0.3 * Math.sin(g + 2.4), 0, 0); }
      b.tail0.rotation.set(-0.1, 0, Math.sin(t * 17) * 0.45); b.tail1.rotation.set(-0.15, 0, Math.sin(t * 17 - 0.9) * 0.55); b.tag.rotation.set(this.spring('tag', -vy * 0.8 + rush * 0.7, dt, 70, 4), 0, Math.sin(t * 10) * 0.18 * (0.3 + leap));
    }
    // язык: в полёте вывален набок и хлопает на ветру, с мячом во рту лежит под ним
    const tg = o.tng ?? 0, fp = Math.sin(t * 16) * 0.16 * tg; b.tng0.rotation.set(0.02 - 0.10 * tg, 0, 0); b.tng1.rotation.set(-0.06 * tg + Math.sin(t * 5) * 0.012, 0.10 * tg, 0); b.tng2.rotation.set(0.30 * tg + fp * 0.6, 0.20 * tg, -0.18 * tg); b.tng3.rotation.set(0.62 * tg + fp, 0.12 * tg, -0.15 * tg); b.tng2.scale.z = 1 + 0.55 * tg; b.tng3.scale.set(1 + 0.08 * tg, 1, 1 + 0.5 * tg);
    this.uv.rotation.set(this.spring('u', M.clamp(dUp * 0.08, -0.7, 0.7) + Math.sin(t * 7) * 0.12, dt, 120, 5), 0, Math.sin(t * 5.3) * 0.2);
    const tk = 1 - 0.58 * (o.cute ?? 0); this.teeth.forEach((f, i) => { const hide = o.gap >= 0 && (i === o.gap || i === o.gap + 1), k = hide ? 0.10 : 1.12; f.scale.y += (k * tk - f.scale.y) * Math.min(1, dt * 12); f.position.y = f.y0 + 1.3 * M.clamp(1 - f.scale.y / (1.12 * tk), 0, 1); }); for (const f of this.fangs) f.scale.y = f.k0 * tk; b.lip.position.copy(q.lip); b.lip.position.y -= (o.cute ?? 0) * 1.75; b.lip.position.z += (o.cute ?? 0) * 0.15;
    // ниточки слюны тянутся между зубами и рвутся, когда пасть раскрыта широко
    const cu = Math.cos(-o.up), su = Math.sin(-o.up), cl = Math.cos(o.low), sl = Math.sin(o.low); for (const d of this.drool) { const A = _a.set(d.a.x, d.a.y * cu - d.a.z * su, d.a.y * su + d.a.z * cu), B = _b.set(d.b.x, d.b.y * cl - d.b.z * sl, d.b.y * sl + d.b.z * cl), l = A.distanceTo(B); if (l > 17.5) d.k = 0; else if (l < 11) d.k = 1; d.m.visible = d.k > 0 && !o.dry; if (d.m.visible) { const w = 0.75 / l; d.m.position.copy(A).add(B).multiplyScalar(0.5); d.m.position.z += HZ; d.m.scale.set(w, l, w); d.m.quaternion.setFromUnitVectors(_y, _v.copy(A).sub(B).normalize()); } }
  }

  /** Держит мяч в зубах: open — раскрытие пасти (рад), gap — номер щербины или -1. */
  update(dt, t, open, gap) { if (this.whole) this.full(false); this.pose(dt, t, { up: open, low: open * 0.55, gap }); }

  /** Прыжок к мячу: k = 0..1. Летит целиком, видит мяч, бросается. */
  approach(dt, t, k) {
    if (!this.whole) this.full(true); const r = this.root, a = ss(k, 0, 0.42), rush = Math.max(0, (k - 0.70) / 0.30), e = rush * rush * (1.6 - 0.6 * rush), aim = ss(k, 0.40, 0.66);
    r.position.set(lerp(26 * (1 - a), 0, e), lerp(lerp(-62, -5, 1 - (1 - a) ** 2) + 3 * Math.sin(k * 6), 0, e), lerp(lerp(lerp(-176, -112, a), -92, aim), 0, e)); r.rotation.set(lerp(lerp(-0.10, 0.10, aim), 0, e), lerp(-0.62 * (1 - a), 0, e), lerp(0.10 * (1 - a), 0, e));
    const wide = ss(k, 0.58, 0.74); this.pose(dt, t, { up: lerp(0.02 + 0.03 * Math.sin(t * 14), 0.60, wide), low: lerp(-0.12 + 0.05 * Math.sin(t * 14), 0.40, wide), gap: -1, cute: 1 - wide, lid: 0.92 + 0.24 * aim, brow: lerp(0.15, 1, aim), quirk: 1 - aim, pupil: lerp(0.95, 1.55, aim), gaze: _g.set(0, 5, 2), tng: 1 - 0.75 * wide, leap: 1 - e, dry: true });
  }
  /** Выплюнула мяч и довольная падает обратно: k = 0..1. */
  retreat(dt, t, k) {
    if (!this.whole) this.full(true); const e = 1 - (1 - Math.min(1, k * 1.6)) ** 2, f = ss(k, 0.45, 1); this.root.position.set(5 * e, 1 * e - 78 * f * f, -104 * e); this.root.rotation.set(0.10 * e, -0.10 * e, -0.12 * e * Math.sin(k * 5));
    this.pose(dt, t, { up: lerp(0.55, 0.03 + 0.03 * Math.sin(t * 14), ss(k, 0.05, 0.35)), low: lerp(0.4, -0.12, ss(k, 0.05, 0.35)), gap: -1, cute: ss(k, 0.05, 0.3), lid: lerp(1.1, 0.78, k), smile: ss(k, 0.2, 0.4), brow: 0.35, pupil: 1.2, gaze: _g.set(0, 6, 4), tng: ss(k, 0.15, 0.4), leap: e, dry: true });
  }
}
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _g = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);
