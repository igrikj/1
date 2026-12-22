// Теннисный корт на заднем плане и траектория розыгрыша.
// Корт — в настоящем масштабе относительно мяча: 1 единица = 0.733 см, поэтому таракан — букашка, а сетка — стена.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLSL_NOISE } from './glsl.js';

const K = 1.364;                                 // единиц в сантиметре
const HL = 1188.5 * K, NETH = 92 * K, WX = 930 * K, WZ = 1830 * K;
export const HIT_Z = HL * 1.02;

const COMMON_VS = `varying vec3 vP, vN; varying vec3 vC; varying vec2 vUv;
#ifdef USE_COLOR
#define COL color
#else
#define COL vec3(1.0)
#endif
void main(){ vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; vN = mat3(modelMatrix) * normal; vC = COL; vUv = uv; gl_Position = projectionMatrix * viewMatrix * p; }`;
const COMMON_FS = `varying vec3 vP, vN, vC; varying vec2 vUv; uniform vec3 uSunW; uniform float uTime, uDisco; uniform sampler2D uNoise; ${GLSL_NOISE}
  vec4 emit(vec3 c){ float d = distance(vP, cameraPosition);
    if (uDisco > 0.0) { vec3 k = vec3(0.0); for (int i = 0; i < 6; i++) { float a = float(i) * 1.7 + uTime * (0.8 + 0.2 * float(i)); vec3 q = vec3(sin(a) * 900.0, 500.0 * (0.5 + 0.5 * sin(a * 0.7)), cos(a * 0.8 + float(i)) * 1700.0); vec3 h = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + float(i) * 1.3 + uTime); k += h * h * smoothstep(620.0, 80.0, length((vP - q) * vec3(1.0, 0.6, 1.0))); } c = c * (vec3(0.10, 0.07, 0.20) + k * 1.5) + k * 0.05; d *= 1.0; vec3 fogc = vec3(0.06, 0.02, 0.14); return vec4(mix(c, fogc, 1.0 - exp(-d * 0.00012)), d * 0.001); } c = mix(c, vec3(0.50, 0.70, 0.95), 1.0 - exp(-d * 0.000085)); return vec4(c, d * 0.001); }
`;                                               // альфа = расстояние / 1000

export class Court {
  constructor(noise, skyGLSL) {
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(40, 1, 3, 12000);
    const u = this.u = { uSunW: { value: new THREE.Vector3(-0.5, 0.75, 0.35).normalize() }, uTime: { value: 0 }, uNoise: { value: noise }, uBall: { value: new THREE.Vector4(0, 0, 10, 0) }, uDisco: { value: 0 } };
    const mat = (fs, o = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: COMMON_VS, fragmentShader: COMMON_FS + fs, ...o });
    const add = (g, m) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; this.scene.add(x); return x; };

    // --- покрытие и разметка
    const fl = new THREE.PlaneGeometry(9000, 9000); fl.rotateX(-Math.PI / 2);
    add(fl, mat(`uniform vec4 uBall;
      float ln(float d, float w, float a){ return 1.0 - smoothstep(w * 0.5 - a * 0.5, w * 0.5 + a, abs(d)); }
      void main(){ vec2 p = vP.xz / ${K.toFixed(3)}; vec2 q = abs(p); vec2 a2 = fwidth(p); float a = max(a2.x, a2.y);
        float inX = step(q.x, 548.5), inZ = step(q.y, 1188.5);
        float nz = texture2D(uNoise, p * 0.0016).r * 0.6 + texture2D(uNoise, p * 0.011).g * 0.4;
        vec3 c = mix(vec3(0.020, 0.20, 0.20), vec3(0.018, 0.105, 0.42), inX * inZ);
        c *= 0.72 + 0.55 * nz;
        float fine = exp(-a * 0.8); c *= 1.0 + fine * (vnoise(vec3(p * 1.6, 0.0)) * 0.5 + vnoise(vec3(p * 5.0, 3.0)) * 0.35 - 0.42);
        float L = 0.0;
        L = max(L, ln(q.y - 1184.0, 11.0, a2.y) * inX);                                                    // задние линии
        L = max(L, ln(q.x - 546.0, 7.0, a2.x) * inZ); L = max(L, ln(q.x - 409.0, 7.0, a2.x) * inZ);         // боковые
        L = max(L, ln(q.y - 640.0, 7.0, a2.y) * step(q.x, 411.5)); L = max(L, ln(p.x, 7.0, a2.x) * step(q.y, 640.0));  // подача
        L = max(L, ln(p.x, 7.0, a2.x) * step(1168.0, q.y) * inZ);
        c = mix(c, vec3(0.80, 0.84, 0.88) * (0.82 + 0.2 * nz), L);
        // тень трибун наискось и тёплое солнце
        float sh = smoothstep(-40.0, 60.0, p.x * 0.8 + p.y * 0.24 + 210.0);
        c *= mix(vec3(0.42, 0.50, 0.66), vec3(1.35, 1.24, 1.05), sh);
        c *= 1.0 - uBall.w * smoothstep(1.0, 0.25, length((vP.xz - uBall.xy) / uBall.z));                   // тень мяча
        gl_FragColor = emit(c); }`));

    // --- сетка (прозрачность — точками, чтобы не ломать карту расстояний)
    const ng = new THREE.PlaneGeometry(1300 * K, 1, 60, 1), np = ng.attributes.position;
    for (let i = 0; i < np.count; i++) { const x = np.getX(i), h = NETH + 15 * K * (x / (650 * K)) ** 2; np.setY(i, np.getY(i) > 0 ? h : 0); }
    this.net = add(ng, mat(`void main(){ vec2 p = vP.xy / ${K.toFixed(3)}; float h = 92.0 + 15.0 * (p.x / 650.0) * (p.x / 650.0); float top = h - p.y;
        vec2 g = p / 4.6, w = fwidth(g); vec2 l = abs(fract(g) - 0.5); vec2 e = smoothstep(vec2(0.40) - w, vec2(0.46), l); float m = max(e.x, e.y); m = mix(m, 0.36, clamp(max(w.x, w.y) * 1.3, 0.0, 1.0));
        vec3 c = vec3(0.012, 0.014, 0.018); if (top < 7.0) { c = vec3(0.86, 0.88, 0.9) * (0.75 + 0.25 * smoothstep(7.0, 2.0, top)); m = 1.0; } if (abs(p.x) < 3.2) { c = vec3(0.8); m = 1.0; }
        if (m < hash13(vec3(gl_FragCoord.xy, fract(uTime) * 61.0))) discard; gl_FragColor = emit(c); }`, { side: THREE.DoubleSide }));

    // --- трибуны
    const st = []; const stand = (w, d, h, y, x, z, ry) => { const g = new THREE.PlaneGeometry(w, Math.hypot(d, h)); g.rotateX(-Math.PI / 2 + Math.atan2(h, d)); g.translate(0, h / 2, -d / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / K / 56, uv.getY(i) * Math.hypot(d, h) / K / 78); g.rotateY(ry); g.translate(x, y, z); st.push(g); };
    for (const s of [1, -1]) {
      stand(WX * 2 + 900, 1500, 900, 210, 0, s * WZ, s > 0 ? Math.PI : 0); stand(WX * 2 + 2600, 1300, 1050, 1290, 0, s * (WZ + 1500), s > 0 ? Math.PI : 0);
      stand(WZ * 2 + 900, 1500, 900, 210, s * WX, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2); stand(WZ * 2 + 2600, 1300, 1050, 1290, s * (WX + 1500), 0, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
    add(mergeGeometries(st), mat(`void main(){ vec2 c = floor(vUv), f = fract(vUv); float h = hash13(vec3(c, 1.0)), h2 = hash13(vec3(c, 5.0)), h3 = hash13(vec3(c, 9.0));
        float aisle = step(mod(c.x, 22.0), 1.0);
        vec3 shirt = h < 0.2 ? vec3(0.75, 0.10, 0.06) : h < 0.38 ? vec3(0.85, 0.80, 0.72) : h < 0.52 ? vec3(0.95, 0.55, 0.05) : h < 0.66 ? vec3(0.06, 0.24, 0.60) : h < 0.78 ? vec3(0.85, 0.72, 0.10) : h < 0.9 ? vec3(0.10, 0.12, 0.16) : vec3(0.15, 0.50, 0.30);
        float bounce = sin(uTime * (5.0 + h2 * 5.0) + h3 * 6.28) * 0.06; f.y -= bounce;
        vec3 col = vec3(0.045, 0.075, 0.14);
        float body = smoothstep(1.0, 0.82, length((f - vec2(0.5, 0.22)) / vec2(0.40, 0.40))) * smoothstep(0.0, 0.05, f.y); float head = smoothstep(0.17, 0.12, length((f - vec2(0.5, 0.75)) * vec2(1.0, 1.25)));
        float on = step(0.12, h2) * (1.0 - aisle);
        col = mix(col, shirt, body * on); col = mix(col, vec3(0.62, 0.38, 0.24) * (0.5 + h3 * 0.7), head * on); col = mix(col, vec3(0.12, 0.15, 0.22), aisle);
        col = mix(col, mix(vec3(0.10, 0.12, 0.18), shirt * 0.55 + 0.03, 0.55), clamp(fwidth(vUv.x) * 1.2, 0.0, 1.0));
        col *= vP.y > 1280.0 ? 0.62 : 1.05; gl_FragColor = emit(col); }`, { side: THREE.DoubleSide }));

    // --- борта, вышка судьи, скамейки, мачты, судьи и мячики — одним куском с цветами вершин
    const parts = [], C = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
    const box = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w * K, h * K, d * K); g.translate(x * K, y * K, z * K); parts.push(C(g, c)); };
    const cap = (r, l, x, y, z, c, rx = 0, rz = 0, into = parts) => { const g = new THREE.CapsuleGeometry(r * K, l * K, 3, 10); g.rotateX(rx); g.rotateZ(rz); g.translate(x * K, y * K, z * K); into.push(C(g, c)); };
    const wz = WZ / K, wx = WX / K, ads = ['#0d3b8c', '#f4f6fa', '#0f8f6a', '#ffb200', '#0d3b8c', '#e8452c', '#f4f6fa', '#101a33'];
    for (const s of [1, -1]) {
      box(wx * 2, 155, 12, 0, 77, s * wz, '#0a2c5e'); box(12, 155, wz * 2, s * wx, 77, 0, '#0a2c5e');
      for (let i = -4; i < 4; i++) box(190, 62, 6, (i + 0.5) * 230, 96, s * (wz - 9), ads[(i + 8) % 8]);
      for (let i = -7; i < 7; i++) box(6, 62, 215, s * (wx - 9), 96, (i + 0.5) * 258, ads[(i * 3 + 29) % 8]);
      cap(5, 107, s * 652, 53, 0, '#1a2430');
      for (const z of [1, -1]) { cap(14, 2300, s * (wx + 1500), 1150, z * (wz + 500), '#8d99a8'); box(300, 150, 30, s * (wx + 1480), 2360, z * (wz + 480), '#fdfbe8'); }
      for (const z of [-900, -300, 300, 900]) { cap(17, 55, s * 780, 95, z, z % 600 ? '#103a7a' : '#d9dee6'); cap(11, 12, s * 780, 150, z, '#c98d66'); cap(8, 45, s * 780 - 10, 32, z, '#e8ecf2'); cap(8, 45, s * 780 + 10, 32, z, '#e8ecf2'); }
      box(260, 8, 50, s * 760, 45, 520, '#f1f3f6'); box(260, 45, 6, s * 785, 70, 520, '#f1f3f6'); box(90, 80, 60, s * 760, 40, 350, '#1d6fd0');
    }
    for (const [x, z] of [[-30, -25], [30, -25], [-30, 25], [30, 25]]) box(7, 190, 7, -760 + x, 95, z, '#1b4f36'); box(80, 8, 70, -760, 190, 0, '#1b4f36'); box(60, 70, 8, -790, 230, 0, '#1b4f36'); cap(18, 45, -760, 235, 0, '#1c2438'); cap(12, 10, -760, 285, 0, '#d09a72'); box(120, 6, 110, -760, 330, 0, '#f7f7f2');
    for (const s of [1, -1]) { cap(14, 30, s * 690, 60, 22, '#f08a1d'); cap(10, 8, s * 690, 105, 22, '#c98d66'); }
    const lit = 'void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; float l = clamp(dot(n, uSunW), 0.0, 1.0); gl_FragColor = emit(vC * (vec3(0.42, 0.52, 0.70) * (0.7 + 0.3 * n.y) + vec3(1.15, 1.02, 0.82) * l)); }';
    this.lit = mat(lit, { vertexColors: true });
    add(mergeGeometries(parts), this.lit);

    // --- два игрока
    this.players = [1, -1].map((s) => {
      const g = [], sh = s > 0 ? '#ff5a1f' : '#f5f7fb', pn = s > 0 ? '#11254d' : '#1257d6';
      cap(24, 45, 0, 122, 0, sh, 0.12, 0, g); cap(21, 14, 0, 88, 0, pn, 0, Math.PI / 2, g); cap(12, 9, 0, 172, 6, '#d39a70', 0, 0, g); cap(13, 5, 0, 180, 4, '#ffffff', 0, 0, g);
      for (const k of [1, -1]) { cap(11, 38, k * 20, 62, k * 12, '#d39a70', k * -0.35, k * 0.15, g); cap(8, 38, k * 26, 24, k * 20 - 6, '#c98d66', 0.15, 0, g); cap(9, 14, k * 27, 6, k * 20 + 4, '#ffffff', Math.PI / 2, 0, g); }
      cap(8, 40, -36, 118, 20, '#d39a70', -0.9, 0.5, g);
      const arm = []; cap(8, 62, 34, 0, 0, '#d39a70', 0, Math.PI / 2, arm); cap(4, 40, 90, 0, 0, '#ff7a10', 0, Math.PI / 2, arm); { const t = new THREE.TorusGeometry(19 * K, 2.2 * K, 6, 24); t.scale(1.25, 1, 1); t.translate(136 * K, 0, 0); arm.push(C(t, '#1257d6')); }
      const root = new THREE.Group(), am = new THREE.Mesh(mergeGeometries(arm), this.lit), bm = new THREE.Mesh(mergeGeometries(g), this.lit); am.position.set(24 * K, 145 * K, 0); am.frustumCulled = bm.frustumCulled = false; root.add(bm, am);
      root.position.set(-s * 105 * K, 0, s * (HIT_Z + 40 * K)); root.rotation.y = s > 0 ? Math.PI : 0; root.userData = { arm: am, s, swing: 9 }; this.scene.add(root); return root;
    });

    // --- небо
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 24, 16), new THREE.ShaderMaterial({ uniforms: { uNoise: u.uNoise, uTime: u.uTime, uScroll: { value: new THREE.Vector2() }, uGlow: { value: new THREE.Vector3(-0.52, 0.5, -0.6).normalize() } }, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p; }',
      fragmentShader: `varying vec3 vD; ${skyGLSL} void main(){ gl_FragColor = vec4(sky(normalize(vD)), 9.0); }` }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.scene.add(this.sky);
    this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.first = true;
  }

  swing(z) { for (const p of this.players) if (Math.sign(p.position.z) === Math.sign(z)) p.userData.swing = -0.25; }

  /** Ставит камеру корта: мяч в точке pos, вид повёрнут на yaw. */
  update(dt, main, pos, yaw, time) {
    const c = this.cam; c.fov = main.fov; c.aspect = main.aspect; c.updateProjectionMatrix();
    _m.makeRotationY(yaw).setPosition(pos.x, pos.y, pos.z).multiply(main.matrixWorld); _m.decompose(c.position, c.quaternion, _s); c.position.y = Math.max(c.position.y, 1.5); c.updateMatrixWorld();
    this.u.uTime.value = time; const h = Math.max(0, pos.y - 4.5);
    this.u.uBall.value.set(pos.x + h * 0.55, pos.z - h * 0.2, 7 + h * 0.10, 0.85 / (1 + h * 0.012));
    for (const p of this.players) { const d = p.userData; d.swing += dt; const k = d.swing < 0 ? (d.swing + 0.25) / 0.25 : Math.max(0, 1 - d.swing * 1.6); d.arm.rotation.y = d.swing < 0 ? 1.0 - 2.4 * k * k : 1.0 - 2.4 * k; p.position.y = Math.abs(Math.sin(time * 5 + d.s)) * 9; }
    this.prev.copy(this.vp); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.inv.copy(this.vp).invert(); if (this.first) { this.prev.copy(this.vp); this.first = false; }
  }
}
const _m = new THREE.Matrix4(), _s = new THREE.Vector3();

/** Розыгрыш: удар → над сеткой → отскок → удар второй ракеткой → обратно. */
export class Rally {
  constructor() { this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.reset(); }

  /** В меню камера смотрит на весь корт (yaw = PI), перед подачей облетает мяч. */
  reset() { Object.assign(this, { dir: 1, n: 0, t: 0, yaw: Math.PI, yaw0: Math.PI, turnT: -1, live: false, h0: 118 * K, x0: 0 }); this.plan(12.5); this.at(0); }

  plan(T) {
    this.T = T; this.tb = T * 0.62; this.t = 0; this.done = { net: false, bounce: false, turn: false };
    this.x1 = THREE.MathUtils.randFloatSpread(420); this.h1 = THREE.MathUtils.randFloat(95, 130) * K; this.zb = THREE.MathUtils.randFloat(640, 800) * K;
    const H = Math.max(this.h0 + 12, THREE.MathUtils.randFloat(150, 185) * K), a = Math.sqrt(2 * (H - this.h0)), b = Math.sqrt(2 * (H - 4.5)); this.g = ((a + b) / this.tb) ** 2; this.v0 = a * Math.sqrt(this.g);
    const tn = this.tb * HIT_Z / (HIT_Z + this.zb); this.tn = tn;
    // если низковато над сеткой — приподнимаем дугу
    const yn = this.h0 + this.v0 * tn - this.g * tn * tn / 2; if (yn < NETH + 26) { const k = (NETH + 26 - yn) / (tn * (this.tb - tn)); this.g += 2 * k; this.v0 += k * this.tb; }
    const d = T - this.tb; this.v1 = (this.h1 - 4.5) / d + 0.5 * this.g * 0.55 * d; this.g1 = this.g * 0.55;
  }

  at(t) {
    const s = this.dir, p = this.pos; let z, y, vy, vz;
    if (t < this.tb) { const k = t / this.tb; vz = (HIT_Z + this.zb) / this.tb; z = -HIT_Z + vz * t; y = this.h0 + this.v0 * t - this.g * t * t / 2; vy = this.v0 - this.g * t; }
    else { const d = t - this.tb; vz = (HIT_Z - this.zb) / (this.T - this.tb); z = this.zb + vz * d; y = 4.5 + this.v1 * d - this.g1 * d * d / 2; vy = this.v1 - this.g1 * d; }
    p.set(THREE.MathUtils.lerp(this.x0, this.x1, t / this.T), Math.max(4.5, y), z * s); this.vel.set((this.x1 - this.x0) / this.T, vy, vz * s);
  }

  /** Через сколько секунд событие; Infinity, если уже прошло. */
  get toBounce() { return this.live && !this.done.bounce ? this.tb - this.t : Infinity; }
  get toHit() { return this.live ? this.T - this.t : Infinity; }

  update(dt, on) {
    if (this.live) {
      this.t += dt;
      if (!this.done.net && this.t > this.tn - 0.05) { this.done.net = true; on.net?.(); }
      if (!this.done.bounce && this.t >= this.tb) { this.done.bounce = true; on.bounce?.(); }
      if (!this.done.turn && this.t > this.T - 1.55) { this.done.turn = true; this.turnT = 0; on.turn?.(); }
      if (this.t >= this.T) { on.hit?.(); this.dir = -this.dir; this.n++; this.h0 = this.h1; this.x0 = this.x1; this.plan(on.duration?.() ?? 12); }
    }
    if (this.turnT >= 0) { this.turnT += dt / 0.62; const k = Math.min(1, this.turnT); this.yaw = this.yaw0 + Math.PI * (k * k * (3 - 2 * k)); if (k >= 1) { this.turnT = -1; this.yaw0 += Math.PI; this.yaw = this.yaw0; } }
    this.at(this.t);
  }
}
