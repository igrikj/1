// Декорации миров: пасть собаки, барабан стиральной машины, пол корта, космос, экран с титрами.
import * as THREE from 'three';
import { patch } from './roach_mat.js';
import { R } from './ball.js';
import { GLSL_NOISE } from './glsl.js';

export const RHO = 44;                              // радиус барабана

/** Общая часть фоновых сцен: своя камера и матрицы для смаза. */
export class BgView {
  constructor() { this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(40, 1, 3, 12000); this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.first = true; }
  sync(main, pos, yaw) {
    const c = this.cam; c.fov = main.fov; c.aspect = main.aspect; c.updateProjectionMatrix(); _m.makeRotationY(yaw).setPosition(pos.x, pos.y, pos.z).multiply(main.matrixWorld); _m.decompose(c.position, c.quaternion, _s); c.updateMatrixWorld();
    this.prev.copy(this.vp); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.inv.copy(this.vp).invert(); if (this.first) { this.prev.copy(this.vp); this.first = false; }
  }
}
const _m = new THREE.Matrix4(), _s = new THREE.Vector3();

export class SpaceBg extends BgView {
  constructor(noise) {
    super(); this.u = { uTime: { value: 0 }, uNoise: { value: noise }, uSunW: { value: new THREE.Vector3(-0.64, 0.5, 0.45).normalize() } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform float uTime; ${GLSL_NOISE} void main(){ vec3 d = normalize(vD); float n = vnoise(d * 2.2 + 3.0) * 0.55 + vnoise(d * 5.0) * 0.3 + vnoise(d * 12.0) * 0.15, m = vnoise(d * 3.0 + 11.0) * 0.6 + vnoise(d * 8.0 + 4.0) * 0.4;
        vec3 c = vec3(0.004, 0.006, 0.022) + vec3(0.30, 0.05, 0.42) * smoothstep(0.42, 0.85, n) * 0.55 + vec3(0.02, 0.22, 0.50) * smoothstep(0.45, 0.85, m) * 0.6 + vec3(0.7, 0.25, 0.12) * smoothstep(0.62, 0.9, n * m * 2.0) * 0.3;
        for (int i = 0; i < 3; i++) { float f = 60.0 + 55.0 * float(i); vec3 p = d * f, g = floor(p); float h = hash13(g + float(i) * 7.0); vec3 o = vec3(hash13(g + 1.0), hash13(g + 2.0), hash13(g + 3.0)) * 0.6 + 0.2; float s = smoothstep(0.20, 0.0, length(p - g - o)) * step(0.955, h); c += s * mix(vec3(0.6, 0.8, 1.6), vec3(1.6, 1.1, 0.7), fract(h * 91.0)) * (1.6 + sin(uTime * 3.0 + h * 900.0)); }
        gl_FragColor = vec4(c, 9.0); }` })); sky.frustumCulled = false; sky.renderOrder = -5; this.scene.add(sky);
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(520, 64, 40), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: 'varying vec3 vN, vO, vP; void main(){ vO = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 vN, vO, vP; uniform vec3 uSunW; uniform float uTime; ${GLSL_NOISE} void main(){ vec3 d = vO; float l = vnoise(d * 2.1 + 1.0) * 0.5 + vnoise(d * 4.6) * 0.28 + vnoise(d * 10.0) * 0.14 + vnoise(d * 24.0) * 0.08; float land = smoothstep(0.50, 0.54, l);
        vec3 c = mix(vec3(0.01, 0.09, 0.36), vec3(0.02, 0.24, 0.48), smoothstep(0.40, 0.5, l)); c = mix(c, mix(vec3(0.08, 0.26, 0.04), vec3(0.42, 0.32, 0.12), smoothstep(0.56, 0.68, l)), land); c = mix(c, vec3(0.9), smoothstep(0.78, 0.88, abs(d.y) + l * 0.12));
        vec3 q = d + vec3(uTime * 0.01, 0.0, 0.0); float cl = vnoise(q * vec3(3.0, 6.0, 3.0) + 5.0) * 0.5 + vnoise(q * vec3(8.0, 14.0, 8.0)) * 0.3 + vnoise(q * 26.0) * 0.2; c = mix(c, vec3(0.95), smoothstep(0.50, 0.70, cl) * 0.9);
        float nl = dot(vN, uSunW), fr = pow(1.0 - max(dot(vN, normalize(cameraPosition - vP)), 0.0), 2.5); c *= smoothstep(-0.12, 0.6, nl) * 1.5 + 0.015; c += vec3(0.15, 0.5, 1.4) * fr * smoothstep(-0.3, 0.5, nl); gl_FragColor = vec4(c, 2.6); }` }));
    this.scene.add(this.earth);
  }
  update(dt, main, t) { this.u.uTime.value = t; this.earth.rotation.y = t * 0.05; const a = Math.sin(t * 0.09) * 0.10, z = -2300; this.earth.position.set(330 + Math.sin(t * 0.13) * 190, -40 + Math.cos(t * 0.11) * 60, z); this.sync(main, ORIGIN, a); }
}
const ORIGIN = new THREE.Vector3();

export class CreditsBg extends BgView {
  constructor(lines) {
    super(); const c = this.cv = document.createElement('canvas'); c.width = 768; c.height = 2048; const x = c.getContext('2d'); x.fillStyle = '#05060c'; x.fillRect(0, 0, 768, 2048); x.textAlign = 'center'; let y = 60;
    for (const [s, b] of lines) { x.font = b ? 'italic 900 58px Rubik, sans-serif' : '700 32px Rubik, sans-serif'; x.fillStyle = b ? '#ffffff' : '#9fb0d8'; x.fillText(s, 384, y); y += b ? 104 : 50; } this.len = y / 2048;
    const t = this.tex = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping; this.u = { t: { value: t }, o: { value: 0 } };
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(37, 98.7), new THREE.ShaderMaterial({ uniforms: this.u, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform float o; void main(){ float y = v.y - o; vec3 c = y > 1.0 || y < 0.0 ? vec3(0.0016, 0.002, 0.0045) : texture2D(t, vec2(v.x, y)).rgb; gl_FragColor = vec4(c * 1.15, 0.1); }' })));
    this.scene.children[0].position.set(0, -10, -92); this.scene.background = new THREE.Color(0.0016, 0.002, 0.0045);
  }
  update(dt, main, k) { this.u.o.value = -0.66 + k * 1.16; this.sync(main, ORIGIN, 0); }
}

export class DogSet {
  constructor(geo) {
    const m = this.m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.55 }), { color: `float wet = step(vColor.g * 1.7, vColor.r) * step(vColor.g, vColor.b * 1.25); float hair = vnoise(vBind * vec3(3.2, 1.0, 1.0)) * 0.6 + vnoise(vBind * vec3(7.0, 1.8, 1.8)) * 0.4; diffuseColor.rgb *= mix(0.70 + 0.55 * hair, 1.0, wet);`, normal: `{ float H = mix(hair * 0.22, vnoise(vBind * 2.5) * 0.10, wet); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(H) * r1 + dFdy(H) * r2)); }`,
      rough: 'roughnessFactor = mix(0.8, 0.24, wet);', light: 'float wrap = clamp((ndl + 0.5) / 1.5, 0.0, 1.0) - clamp(ndl, 0.0, 1.0); reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * wrap * vec3(1.0, 0.45, 0.35) * 0.6 * bakedAO; float fr = pow(1.0 - ndv, 3.0); reflectedLight.directSpecular += uRimC * fr * smoothstep(-0.3, 0.8, up) * 0.4 * bakedAO;' });
    const tm = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, envMapIntensity: 1.1 }), { light: 'float fr = 0.0; reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.18;' });
    this.root = new THREE.Group(); this.root.visible = false; const J = (n) => { const p = new THREE.Group(); p.position.z = -17; const x = new THREE.Mesh(geo[n], m); x.position.z = 17; x.receiveShadow = true; p.add(x); this.root.add(p); return p; };
    this.up = J('dogUp'); this.low = J('dogLow'); this.tng = J('tongue'); this.teeth = [];
    for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.86, f = new THREE.Mesh(geo.fang, tm); f.scale.set(1.12, 1.12, 1.12); f.position.set(x, Math.sqrt(R * R - x * x) + 3.05, 17.35 - Math.abs(i - 3) * 0.10); f.castShadow = f.receiveShadow = true; this.up.add(f); this.teeth.push(f); }
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.26, f = new THREE.Mesh(geo.fang, tm); f.scale.set(0.9, -0.75, 0.9); f.position.set(5.0 * Math.sin(a * 1.25), -4.2, 17 - 7.5 + 12.4 * Math.cos(a * 1.05)); this.low.add(f); }
    const th = new THREE.Mesh(new THREE.CircleGeometry(12, 40), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec2 v; ${GLSL_NOISE} void main(){ float r = length(v * vec2(1.0, 1.25)); vec3 c = mix(vec3(0.02, 0.002, 0.004), vec3(0.34, 0.03, 0.05), smoothstep(1.5, 8.5, r + vnoise(vec3(v, 1.0)) * 1.4)); gl_FragColor = vec4(c, 1.0); }` })); th.position.set(0, 1.5, -15.5); this.root.add(th);
    this.uv = new THREE.Mesh(new THREE.CapsuleGeometry(0.75, 1.8, 6, 14).translate(0, -1.4, 0), new THREE.MeshStandardMaterial({ color: '#d8505c', roughness: 0.25 })); this.uv.position.set(0, 9.2, -13); this.root.add(this.uv);
    this.open = 0.34;
  }
  /** open — раскрытие пасти (рад), gap — номер щербины или -1 */
  update(dt, t, open, gap) { this.up.rotation.x = -open; this.low.rotation.x = 0.16 + open * 0.25; this.tng.rotation.x = 0.10 + open * 0.15 + Math.sin(t * 5) * 0.012; this.uv.rotation.set(Math.sin(t * 7) * 0.2, 0, Math.sin(t * 5.3) * 0.25); this.teeth.forEach((f, i) => { const hide = gap >= 0 && (i === gap || i === gap + 1), k = hide ? 0.12 : 1.12; f.scale.y += (k - f.scale.y) * Math.min(1, dt * 12); }); }
}

export class DrumSet {
  constructor(geo, pm) {
    const u = this.u = { uRot: { value: 0 } }; this.root = new THREE.Group(); this.root.visible = false;
    const m = patch(new THREE.MeshStandardMaterial({ color: '#aebccb', metalness: 0.75, roughness: 0.32, side: THREE.BackSide, envMapIntensity: 1.25 }), { fs: 'uniform float uRot;',
      color: `vec2 q = vec2(atan(vBind.z, -vBind.y) * ${RHO.toFixed(1)} + uRot, vBind.x); vec2 g = vec2(q.x / 1.15, q.y / 1.0); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 f = (fract(g) - 0.5) * vec2(1.15, 1.0); float w = max(fwidth(g.x), fwidth(g.y)); float hole = smoothstep(0.24 + w * 0.4, 0.20 - w * 0.4, length(f)) * smoothstep(1.4, 0.4, w); float rim = smoothstep(0.34, 0.25, length(f)) * smoothstep(0.9, 0.3, w); float seam = smoothstep(0.12, 0.05, abs(mod(q.x, 15.7) - 7.85)); float wave = sin(q.y * 1.1) * 0.5 + 0.5;
        diffuseColor.rgb *= 0.75 + 0.25 * wave; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008, 0.012, 0.02), hole); diffuseColor.rgb *= 1.0 - 0.6 * seam;`,
      normal: '{ float H = -rim * 0.10 - seam * 0.1 + wave * 0.10; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(H) * r1 + dFdy(H) * r2)); }', light: 'float fr = 0.0; reflectedLight.indirectDiffuse += vec3(0.02, 0.05, 0.09);' });
    const f = m.onBeforeCompile; m.onBeforeCompile = (s) => { f(s); Object.assign(s.uniforms, u); };
    const cy = new THREE.Mesh(new THREE.CylinderGeometry(RHO, RHO, 15, 180, 1, true).rotateZ(-Math.PI / 2), m); cy.receiveShadow = true; cy.frustumCulled = false; cy.position.y = R + RHO; this.root.add(cy);
    const side = (x, c, gl) => { const d = new THREE.Mesh(new THREE.CircleGeometry(RHO, 64), new THREE.MeshStandardMaterial({ color: c, metalness: gl ? 0.1 : 0.7, roughness: gl ? 0.05 : 0.4, side: THREE.DoubleSide })); d.rotation.y = Math.PI / 2; d.position.set(x, R + RHO, 0); this.root.add(d); }; side(7.5, '#9fd0ea', true); side(-7.5, '#8b98a6', false);
    // пена по краям и бельё, которое кувыркается позади
    const N = 34, fm = this.fm = new THREE.InstancedMesh(geo.foam, pm, N); fm.frustumCulled = false; fm.receiveShadow = true; this.root.add(fm); this.f = Array.from({ length: N }, (_, i) => ({ s: (i / N) * 60 - 34, x: (i % 2 ? 1 : -1) * (3.5 + (i * 7 % 5) * 0.75), k: 1.1 + (i * 13 % 7) * 0.22, r: i * 1.7 }));
    this.cl = Array.from({ length: 7 }, (_, i) => { const o = new THREE.Mesh(geo.sock, pm); o.scale.setScalar(3.4 + (i % 3)); this.root.add(o); return { o, p: i / 7, x: ((i * 37) % 11) - 5, v: 0.24 + (i % 4) * 0.03 }; });
  }
  update(dt, ds, t) {
    this.u.uRot.value += ds; const d = _o;
    this.f.forEach((o, i) => { o.s -= ds; if (o.s < -36) o.s += 60; const a = o.s / RHO; d.position.set(o.x, R + RHO - (RHO - 0.1) * Math.cos(a), RHO * Math.sin(a)); d.rotation.set(-a, o.r, 0); d.scale.setScalar(o.k); d.updateMatrix(); this.fm.setMatrixAt(i, d.matrix); }); this.fm.instanceMatrix.needsUpdate = true;
    for (const c of this.cl) { c.p = (c.p + dt * c.v) % 1; const k = c.p, a = 2.4 - k * 1.1; if (k < 0.55) { const an = -0.45 - k * 1.7; c.o.position.set(c.x, R + RHO - (RHO - 2.5) * Math.cos(an), (RHO - 2.5) * Math.sin(an)); } else { const f = (k - 0.55) / 0.45, an = -0.45 - 0.55 * 1.7; c.o.position.set(c.x, (R + RHO - (RHO - 2.5) * Math.cos(an)) * (1 - f * f) + 8 * f * f, (RHO - 2.5) * Math.sin(an) + f * 14); } c.o.rotation.set(t * 2 + c.x, t * 1.3, c.x + a); }
  }
}
const _o = new THREE.Object3D();

/** Пол корта под ногами (таракан сам катит мяч). */
export class FloorSet {
  constructor() {
    const u = this.u = { uS: { value: 0 } }; const m = patch(new THREE.MeshStandardMaterial({ color: '#2a5fc0', roughness: 0.8, transparent: true, envMapIntensity: 0.4 }), { fs: 'uniform float uS;', color: `vec2 q = vec2(vBind.x, vBind.z - uS); float n = vnoise(vec3(q * 0.5, 1.0)) * 0.5 + vnoise(vec3(q * vec2(3.0, 1.1), 4.0)) * 0.3 + vnoise(vec3(q * vec2(9.0, 3.0), 7.0)) * 0.2; diffuseColor.rgb *= 0.62 + 0.75 * n; float ln = smoothstep(0.75, 0.65, abs(mod(q.y, 46.0) - 23.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82), ln); diffuseColor.a = smoothstep(17.0, 9.0, length(vBind.xz * vec2(1.0, 0.75)));`, light: 'float fr = 0.0;' });
    const f = m.onBeforeCompile; m.onBeforeCompile = (s) => { f(s); Object.assign(s.uniforms, u); }; this.root = new THREE.Mesh(new THREE.PlaneGeometry(44, 60).rotateX(-Math.PI / 2), m); this.root.position.y = R; this.root.receiveShadow = true; this.root.visible = false; this.root.renderOrder = 1;
  }
}
