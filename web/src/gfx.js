// Рендер: HDR-сцена -> объёмные лучи -> bloom -> тонмаппинг.
import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';

const FSQ_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (u, fs, o = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: FSQ_VS, fragmentShader: fs, depthTest: false, depthWrite: false, ...o });

export const SUN = new THREE.Vector3(-0.64, 0.72, 0.20).normalize();

function noiseTex(size = 128) {                                // бесшовный шум для облаков и лучей
  const d = new Uint8Array(size * size * 4);
  const lat = (n, s) => { const r = new Float32Array(n * n); let x = s; for (let i = 0; i < n * n; i++) { x = (x * 1664525 + 1013904223) >>> 0; r[i] = x / 4294967296; } return r; };
  for (let c = 0; c < 4; c++) {
    const oct = [4, 8, 16, 32].map((n, i) => [n, lat(n, 77 + c * 13 + i), [0.5, 0.27, 0.15, 0.08][i]]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let v = 0;
      for (const [n, l, a] of oct) {
        const fx = (x / size) * n, fy = (y / size) * n, ix = fx | 0, iy = fy | 0; let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const g = (i, j) => l[((j + n) % n) * n + ((i + n) % n)];
        v += a * ((g(ix, iy) * (1 - tx) + g(ix + 1, iy) * tx) * (1 - ty) + (g(ix, iy + 1) * (1 - tx) + g(ix + 1, iy + 1) * tx) * ty);
      }
      d[(y * size + x) * 4 + c] = v * 255;
    }
  }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const SKY = `
  uniform sampler2D uNoise; uniform float uTime; uniform vec2 uScroll; uniform vec3 uGlow;
  vec3 sky(vec3 d){
    float y = d.y;
    vec3 c = mix(vec3(0.28, 0.56, 0.93), vec3(0.10, 0.33, 0.82), smoothstep(-0.2, 0.5, y));
    c = mix(c, vec3(0.52, 0.77, 1.0), smoothstep(0.0, -0.55, y));
    vec2 p = d.xy * vec2(1.0, 1.0) / (0.55 + abs(d.z));
    vec2 q = mat2(0.92, 0.39, -0.39, 0.92) * p;                        // облака вытянуты вдоль полёта
    float a = texture2D(uNoise, q * vec2(0.16, 0.42) + uScroll * 0.25).r * 0.62 + texture2D(uNoise, q * vec2(0.36, 0.95) + uScroll * 0.6).g * 0.38;
    float cl = smoothstep(0.46, 0.74, a);
    float g = max(dot(d, uGlow), 0.0);
    c = mix(c, vec3(0.88, 0.94, 1.0), cl * 0.55);
    c += vec3(1.0, 0.86, 0.60) * (pow(g, 3.0) * 0.30 + pow(g, 14.0) * 0.5);
    return c;
  }`;

export class Gfx {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.autoClear = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.half = r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float');
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(40, 1, 1, 120);
    this.noise = noiseTex();
    // --- солнце, небо, отражения
    const sun = this.sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.91, 0.76), 3.9);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 2.2;
    Object.assign(sun.shadow.camera, { left: -4.4, right: 4.4, top: 4.6, bottom: -4.2, near: 2, far: 26 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025;
    sun.target.position.set(0, 2.2, 0.9); sun.position.copy(sun.target.position).addScaledVector(SUN, 13);
    this.scene.add(sun, sun.target);
    this.skyU = { uNoise: { value: this.noise }, uTime: { value: 0 }, uScroll: { value: new THREE.Vector2() }, uGlow: { value: new THREE.Vector3(-0.52, 0.62, -0.58).normalize() } };
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { ...this.skyU, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() } }, depthTest: false, depthWrite: false,
      vertexShader: 'uniform mat4 uInv; uniform vec3 uCam; varying vec3 vD; void main(){ vec4 p = uInv * vec4(position.xy, 1.0, 1.0); vD = p.xyz / p.w - uCam; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: `varying vec3 vD; ${SKY} void main(){ gl_FragColor = vec4(sky(normalize(vD)), 0.0); }` }));
    sky.frustumCulled = false; sky.renderOrder = -1000; this.sky = sky; this.scene.add(sky);
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { S: { value: SUN } },
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 p; uniform vec3 S; void main(){ vec3 d = normalize(p);
        vec3 c = mix(vec3(0.30, 0.52, 0.05), vec3(0.55, 0.78, 1.05), smoothstep(-0.35, 0.1, d.y));
        c += vec3(7.0, 5.6, 3.6) * smoothstep(0.90, 0.97, dot(d, S));
        c += vec3(1.1, 1.6, 2.4) * smoothstep(0.7, 0.95, dot(d, normalize(vec3(0.85, 0.35, -0.5)))); gl_FragColor = vec4(c, 1.0); }` })));
    const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(es, 0.02).texture; pm.dispose();
    this.scene.environmentIntensity = 0.5;
    const rim = new THREE.DirectionalLight(new THREE.Color(0.55, 0.78, 1.0), 1.5); rim.position.set(6, 5, -7); this.scene.add(rim);

    // --- постобработка
    const T = { value: null };
    this.volU = { uNoise: { value: this.noise }, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSun: { value: SUN }, uTime: { value: 0 }, uJit: { value: 0 },
      uSph: { value: [new THREE.Vector4(0, 0, 0, 3.05), new THREE.Vector4(0, 5, 0, 0.8), new THREE.Vector4(0, 4, 0, 0.35)] }, uDrift: { value: new THREE.Vector2() } };
    this.volM = pass(this.volU, `
      precision highp float; varying vec2 vUv; uniform sampler2D uNoise; uniform mat4 uInv; uniform vec3 uCam, uSun; uniform float uTime, uJit; uniform vec4 uSph[3]; uniform vec2 uDrift;
      float hit(vec3 ro, vec3 rd, vec4 s){ vec3 o = ro - s.xyz; float b = dot(o, rd), c = dot(o, o) - s.w * s.w, h = b * b - c; return h < 0.0 ? 1e5 : -b - sqrt(h); }
      float shade(vec3 p, vec4 s){ vec3 o = s.xyz - p; float b = dot(o, uSun); float d = length(o - uSun * b); return mix(1.0, smoothstep(s.w * 0.82, s.w * 1.12, d), smoothstep(0.0, s.w * 0.6, b)); }
      void main(){
        vec4 h = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(h.xyz / h.w - uCam);
        float D = length(uCam), t0 = D - 7.0, t1 = D + 8.5;
        for (int i = 0; i < 3; i++) t1 = min(t1, hit(uCam, rd, uSph[i]));
        vec3 U = normalize(cross(uSun, uCam)), W = cross(uSun, U);
        float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uJit);
        float st = (t1 - t0) / float(STEPS), sum = 0.0;
        for (int i = 0; i < STEPS; i++) {
          vec3 p = uCam + rd * (t0 + st * (float(i) + jit));
          vec2 lp = vec2(dot(p, U), dot(p, W));
          float beam = texture2D(uNoise, lp * vec2(0.075, 0.012) + uDrift * vec2(0.035, 0.05)).r * 0.6 + texture2D(uNoise, lp * vec2(0.21, 0.03) - uDrift * vec2(0.05, 0.03)).g * 0.4;
          beam = 0.04 + 0.96 * smoothstep(0.48, 0.63, beam);
          float s = beam; for (int k = 0; k < 3; k++) s *= shade(p, uSph[k]);
          float dens = 0.45 + 0.9 * texture2D(uNoise, p.xy * 0.07 + vec2(p.z * 0.05, 0.0) - uDrift * 0.12).b;
          dens *= smoothstep(9.5, 3.0, length(p.xz * vec2(0.8, 0.7))) * mix(0.10, 1.0, smoothstep(0.8, -4.0, p.z));
          sum += s * dens * st;
        }
        gl_FragColor = vec4(vec3(sum * 0.185), 1.0);
      }`, { defines: { STEPS: 18 } });
    this.downM = pass({ t: T, px: { value: new THREE.Vector2() }, thr: { value: 0 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float thr;
      vec3 g(vec2 o){ return min(texture2D(t, vUv + o * px).rgb, vec3(12.0)); }
      void main(){ vec3 c = g(vec2(0.0)) * 0.5 + (g(vec2(1.0)) + g(vec2(-1.0)) + g(vec2(1.0, -1.0)) + g(vec2(-1.0, 1.0))) * 0.125;
        if (thr > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(thr * 0.75, thr * 1.6, l); } gl_FragColor = vec4(c, 1.0); }`);
    this.upM = pass({ t: T, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 c = vec3(0.0); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture2D(t, vUv + vec2(i, j) * px).rgb * (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0); gl_FragColor = vec4(c / 16.0 * k, 1.0); }`,
      { blending: THREE.AdditiveBlending, transparent: true });
    this.compU = { tS: T, tV: { value: null }, tB: { value: null }, vp: { value: new THREE.Vector2() }, uTime: { value: 0 }, uFlash: { value: 0 }, uEdge: { value: new THREE.Vector2() }, uSat: { value: 1 }, uSpeed: { value: 0 } };
    this.compM = pass({ ...this.compU, tS: { value: null } }, `
      precision highp float; varying vec2 vUv; uniform sampler2D tS, tV, tB; uniform vec2 vp, uEdge; uniform float uTime, uFlash, uSat, uSpeed;
      vec3 neutral(vec3 c){ const float S = 0.72, d = 0.07; float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o;
        float p = max(c.r, max(c.g, c.b)); if (p < S) return c; float e = 1.0 - S; float np = 1.0 - e * e / (p + e - S); c *= np / p; float g = 1.0 - 1.0 / (d * (p - np) + 1.0); return mix(c, vec3(np), g); }
      void main(){
        vec2 q = vUv - 0.5; float e2 = dot(q, q);
        vec4 S0 = texture2D(tS, vUv); vec3 c = S0.rgb;
        if (uSpeed > 0.01) { vec2 o = q * e2 * 0.05 * uSpeed; c = (c + texture2D(tS, vUv - o).rgb + texture2D(tS, vUv - o * 2.0).rgb) / 3.0; }   // смаз по краям кадра
        float v = 0.0; for (int i = 0; i < 4; i++) v += texture2D(tV, vUv + (vec2(i & 1, i >> 1) - 0.5) * vp * 1.6).r; v *= 0.25 * mix(1.0, 0.22, clamp(S0.a, 0.0, 1.0));       // луч проходит за предметами, а не поверх них
        c = c * (1.0 - v * 0.25) + vec3(1.0, 0.90, 0.68) * v;
        c += texture2D(tB, vUv).rgb * 0.16;
        c *= 1.0 - 0.38 * smoothstep(0.18, 0.62, e2);
        c = neutral(c * 1.04);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, uSat * 1.08);
        float ed = uEdge.x * smoothstep(0.34, 0.0, vUv.x) + uEdge.y * smoothstep(0.66, 1.0, vUv.x);
        c = mix(c, vec3(1.0, 0.12, 0.02), clamp(ed, 0.0, 1.0) * 0.85 * (0.8 + 0.2 * sin(uTime * 14.0)));
        c = mix(c, vec3(1.0), uFlash);
        c = max(c, 0.0); c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.q = { dpr: 1.5, msaa: 4, steps: 18, volDiv: 3 };
  }

  setQuality(q) { Object.assign(this.q, q); this.volM.defines.STEPS = this.q.steps; this.volM.needsUpdate = true; this.w = 0; }

  resize(w, h) {
    const W = Math.max(2, Math.round(w * this.q.dpr)), H = Math.max(2, Math.round(h * this.q.dpr));
    if (W === this.w && H === this.h) return;
    this.w = W; this.h = H; this.r.setPixelRatio(1); this.r.setSize(W, H, false);
    for (const t of this.rts || []) t.dispose();
    const type = this.half ? THREE.HalfFloatType : THREE.UnsignedByteType, o = { type, depthBuffer: false };
    this.rtS = new THREE.WebGLRenderTarget(W, H, { type, samples: this.q.msaa });
    this.rtV = new THREE.WebGLRenderTarget(Math.ceil(W / this.q.volDiv), Math.ceil(H / this.q.volDiv), { depthBuffer: false });
    this.mips = []; let a = W, b = H;
    for (let i = 0; i < 5; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); }
    this.rts = [this.rtS, this.rtV, ...this.mips];
    this.cam.aspect = w / h;
  }

  fs(mat, rt) { quad.material = mat; this.r.setRenderTarget(rt); this.r.render(qs, qc); }

  render(time) {
    const { r, cam } = this;
    cam.updateMatrixWorld(); const inv = _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
    const su = this.sky.material.uniforms; su.uInv.value.copy(inv); su.uCam.value.copy(cam.position); su.uTime.value = time;
    this.volU.uInv.value.copy(inv); this.volU.uCam.value.copy(cam.position); this.volU.uTime.value = time;
    r.setRenderTarget(this.rtS); r.clear(); r.render(this.scene, cam);
    this.fs(this.volM, this.rtV);
    let src = this.rtS;
    this.mips.forEach((m, i) => { this.downM.uniforms.t.value = src.texture; this.downM.uniforms.px.value.set(1 / src.width, 1 / src.height); this.downM.uniforms.thr.value = i ? 0 : 0.95; this.fs(this.downM, m); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { const s = this.mips[i]; this.upM.uniforms.t.value = s.texture; this.upM.uniforms.px.value.set(1 / s.width, 1 / s.height); this.upM.uniforms.k.value = 0.9; this.fs(this.upM, this.mips[i - 1]); }
    const c = this.compM.uniforms; c.tS.value = this.rtS.texture; c.tV.value = this.rtV.texture; c.tB.value = this.mips[0].texture; c.vp.value.set(1 / this.rtV.width, 1 / this.rtV.height); c.uTime.value = time;
    this.fs(this.compM, null);
  }
}
const _m = new THREE.Matrix4();
