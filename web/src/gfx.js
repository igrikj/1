// Рендер: HDR-сцена -> объёмные лучи -> bloom -> тонмаппинг.
import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';
import { Court } from './court.js';

const BR = 4.5;                                                 // радиус мяча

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
    this.cam = new THREE.PerspectiveCamera(40, 1, 1, 240);
    this.noise = noiseTex();
    // --- солнце, небо, отражения
    const sun = this.sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.91, 0.76), 3.9);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 2.2;
    Object.assign(sun.shadow.camera, { left: -4.8, right: 4.8, top: 4.4, bottom: -5.2, near: 2, far: 28 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025;
    sun.target.position.set(0, 4.3, 1.6); sun.position.copy(sun.target.position).addScaledVector(SUN, 13);
    this.scene.add(sun, sun.target);
    this.skyU = { uNoise: { value: this.noise }, uTime: { value: 0 }, uScroll: { value: new THREE.Vector2() }, uGlow: { value: new THREE.Vector3(-0.52, 0.62, -0.58).normalize() } };
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { tBg: { value: null } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: 'varying vec2 vU; uniform sampler2D tBg; void main(){ gl_FragColor = vec4(texture2D(tBg, vU).rgb, 0.0); }' }));      // альфа 0 = фон
    this.court = new Court(this.noise, SKY); this.bg = this.court;
    sky.frustumCulled = false; sky.renderOrder = -1000; this.sky = sky; this.scene.add(sky);
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { S: { value: SUN }, G: { value: new THREE.Vector3(0.30, 0.52, 0.05) } },
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 p; uniform vec3 S, G; void main(){ vec3 d = normalize(p);
        vec3 c = mix(G, vec3(0.55, 0.78, 1.05), smoothstep(-0.35, 0.1, d.y));
        c += vec3(7.0, 5.6, 3.6) * smoothstep(0.90, 0.97, dot(d, S));
        c += vec3(1.1, 1.6, 2.4) * smoothstep(0.7, 0.95, dot(d, normalize(vec3(0.85, 0.35, -0.5)))); gl_FragColor = vec4(c, 1.0); }` })));
    // отражения: снизу либо зелёный мяч, либо нейтральный пол
    const pm = new THREE.PMREMGenerator(r), eg = es.children[0].material.uniforms.G.value; this.envs = { green: pm.fromScene(es, 0.02).texture }; eg.set(0.34, 0.33, 0.36); this.envs.plain = pm.fromScene(es, 0.02).texture; pm.dispose(); this.scene.environment = this.envs.green;
    this.scene.environmentIntensity = 0.5;
    const rim = new THREE.DirectionalLight(new THREE.Color(0.55, 0.78, 1.0), 1.5); rim.position.set(6, 5, -7); this.scene.add(rim);

    // --- постобработка
    const T = { value: null };
    this.volU = { uNoise: { value: this.noise }, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSun: { value: SUN }, uTime: { value: 0 }, uJit: { value: 0 },
      uSph: { value: [new THREE.Vector4(0, 0, 0, BR + 0.05), new THREE.Vector4(0, 6.5, 0, 0.5), new THREE.Vector4(0, 5.6, 0, 0.5)] }, uDrift: { value: new THREE.Vector2() } };
    this.volM = pass(this.volU, `
      precision highp float; varying vec2 vUv; uniform sampler2D uNoise; uniform mat4 uInv; uniform vec3 uCam, uSun; uniform float uTime, uJit; uniform vec4 uSph[3]; uniform vec2 uDrift;
      float hit(vec3 ro, vec3 rd, vec4 s){ vec3 o = ro - s.xyz; float b = dot(o, rd), c = dot(o, o) - s.w * s.w, h = b * b - c; return h < 0.0 ? 1e5 : -b - sqrt(h); }
      float shade(vec3 p, vec4 s){ vec3 o = s.xyz - p; float b = dot(o, uSun); float d = length(o - uSun * b); return mix(1.0, smoothstep(s.w * 0.82, s.w * 1.12, d), smoothstep(0.0, s.w * 0.6, b)); }
      void main(){
        vec4 h = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(h.xyz / h.w - uCam);
        float D = length(uCam - vec3(0.0, 4.5, 0.0)), t0 = D - 6.0, t1 = D + 12.0;
        vec3 U = normalize(cross(uSun, uCam - vec3(0.0, 4.5, 0.0))), W = cross(uSun, U);
        float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uJit);
        float st = (t1 - t0) / float(STEPS), sum = 0.0;
        for (int i = 0; i < STEPS; i++) {
          vec3 p = uCam + rd * (t0 + st * (float(i) + jit));
          vec2 lp = vec2(dot(p, U), dot(p, W));
          float beam = texture2D(uNoise, lp * vec2(0.075, 0.012) + uDrift * vec2(0.035, 0.05)).r * 0.6 + texture2D(uNoise, lp * vec2(0.21, 0.03) - uDrift * vec2(0.05, 0.03)).g * 0.4;
          beam = 0.04 + 0.96 * smoothstep(0.48, 0.63, beam);
          float s = beam; for (int k = 0; k < 3; k++) s *= shade(p, uSph[k]);
          float dens = 0.45 + 0.9 * texture2D(uNoise, p.xy * 0.07 + vec2(p.z * 0.05, 0.0) - uDrift * 0.12).b;
          dens *= smoothstep(13.0, 4.0, length(p.xz * vec2(0.8, 0.7))) * mix(0.10, 1.0, smoothstep(0.8, -4.0, p.z));
          sum += s * dens * st;
        }
        gl_FragColor = vec4(vec3(sum * 0.088), 1.0);
      }`, { defines: { STEPS: 18 } });
    this.downM = pass({ t: T, px: { value: new THREE.Vector2() }, thr: { value: 0 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float thr;
      vec3 g(vec2 o){ return min(texture2D(t, vUv + o * px).rgb, vec3(12.0)); }
      void main(){ vec3 c = g(vec2(0.0)) * 0.5 + (g(vec2(1.0)) + g(vec2(-1.0)) + g(vec2(1.0, -1.0)) + g(vec2(-1.0, 1.0))) * 0.125;
        if (thr > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(thr * 0.75, thr * 1.6, l); } gl_FragColor = vec4(c, 1.0); }`);
    this.upM = pass({ t: T, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 c = vec3(0.0); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) c += texture2D(t, vUv + vec2(i, j) * px).rgb * (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0); gl_FragColor = vec4(c / 16.0 * k, 1.0); }`,
      { blending: THREE.AdditiveBlending, transparent: true });
    this.compU = { tS: T, tV: { value: null }, tB: { value: null }, vp: { value: new THREE.Vector2() }, uTime: { value: 0 }, uFlash: { value: 0 }, uEdge: { value: new THREE.Vector2() }, uSat: { value: 1 }, uSpeed: { value: 0 }, uVC: { value: new THREE.Vector3(1.0, 0.9, 0.68) }, uMode: { value: 0 }, uTV: { value: 0 }, uStatic: { value: 0 }, uMir: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } };
    this.compM = pass({ ...this.compU, tS: { value: null } }, `
      precision highp float; varying vec2 vUv; uniform sampler2D tS, tV, tB; uniform vec2 vp, uEdge; uniform float uTime, uFlash, uSat, uSpeed; uniform vec3 uVC; uniform int uMode; uniform float uTV, uStatic, uMir; uniform vec2 uRes;
      vec3 neutral(vec3 c){ const float S = 0.72, d = 0.07; float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o;
        float p = max(c.r, max(c.g, c.b)); if (p < S) return c; float e = 1.0 - S; float np = 1.0 - e * e / (p + e - S); c *= np / p; float g = 1.0 - 1.0 / (d * (p - np) + 1.0); return mix(c, vec3(np), g); }
      float h1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 U = vUv; if (uMir > 0.5) U.x = 1.0 - U.x;
        vec2 G = vec2(92.0, floor(92.0 * uRes.y / uRes.x)); if (uMode == 2) U = (floor(U * G) + 0.5) / G;                        // крупные пиксели
        if (uMode == 1) U += vec2(h1(vec2(floor(uTime * 12.0), 1.0)) - 0.5, h1(vec2(floor(uTime * 12.0), 2.0)) - 0.5) * vec2(0.004, 0.007);
        if (uStatic > 0.0) { float r = h1(vec2(floor(vUv.y * 60.0), floor(uTime * 40.0))); U.x += (r - 0.5) * 0.25 * uStatic * step(0.6, r); U.y = fract(U.y + uStatic * uStatic * 0.4 * sin(uTime * 9.0)); }
        vec2 q = U - 0.5; float e2 = dot(q, q);
        vec4 S0 = texture2D(tS, U); vec3 c = S0.rgb;
        if (uSpeed > 0.01) { vec2 o = q * e2 * 0.05 * uSpeed; c = (c + texture2D(tS, U - o).rgb + texture2D(tS, U - o * 2.0).rgb) / 3.0; }   // смаз по краям кадра
        float v = 0.0; for (int i = 0; i < 4; i++) v += texture2D(tV, U + (vec2(i & 1, i >> 1) - 0.5) * vp * 1.6).r; v *= 0.25 * mix(1.0, 0.12, clamp(S0.a, 0.0, 1.0));       // луч проходит за предметами, а не поверх них
        c = c * (1.0 - v * 0.25) + uVC * v;
        c += texture2D(tB, U).rgb * 0.16;
        c *= 1.0 - 0.38 * smoothstep(0.18, 0.62, e2);
        c = neutral(c * 1.04);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, uSat * 1.08);
        float ed = uEdge.x * smoothstep(0.34, 0.0, U.x) + uEdge.y * smoothstep(0.66, 1.0, U.x);
        c = mix(c, vec3(1.0, 0.12, 0.02), clamp(ed, 0.0, 1.0) * 0.85 * (0.8 + 0.2 * sin(uTime * 14.0)));
        c = mix(c, vec3(1.0), uFlash);
        c = max(c, 0.0); c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        float g0 = h1(gl_FragCoord.xy + fract(uTime) * 91.0);
        if (uMode == 1) { float l = dot(c, vec3(0.35, 0.5, 0.15)); l = pow(smoothstep(0.02, 1.08, l), 1.12) * 1.02; l *= 0.90 + 0.10 * h1(vec2(floor(uTime * 14.0), 5.0)); l += (g0 - 0.5) * 0.16; float sx = h1(vec2(floor(uTime * 7.0), 3.0)); l += 0.25 * smoothstep(0.0022, 0.0, abs(vUv.x - sx)) * step(0.5, h1(vec2(floor(uTime * 7.0), 4.0))); float d = length((vUv - 0.5) * vec2(1.05, 1.15)); l *= smoothstep(0.80, 0.36, d); c = l * vec3(1.02, 0.95, 0.80); }
        if (uMode == 2) { vec2 b = mod(floor(vUv * G), 4.0); float th = mod(b.x * 4.0 + b.y * 6.0 + b.x * b.y * 3.0, 16.0) / 16.0 - 0.47; float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(l), c, 1.35); c = floor(clamp(c, 0.0, 1.0) * 4.0 + 0.5 + th * 0.5) / 4.0; }
        if (uMode == 5) { float bar = floor((1.0 - vUv.x) * 7.0) + 1.0; vec3 k = vec3(mod(bar, 2.0), mod(floor(bar / 2.0), 2.0), mod(floor(bar / 4.0), 2.0)); float up = smoothstep(0.86, 0.88, vUv.y) + smoothstep(0.12, 0.10, vUv.y); c = mix(c, k * 0.85, clamp(up, 0.0, 1.0)); c = mix(c, vec3(dot(c, vec3(0.33))), 0.35); c += (g0 - 0.5) * 0.22; }
        if (uTV > 0.0) { c *= 1.0 - uTV * 0.16 * (0.5 + 0.5 * sin(gl_FragCoord.y * 3.14159 * 0.66)); vec2 q2 = abs(vUv - 0.5) * 2.0; c *= 1.0 - uTV * (0.45 * pow(q2.x, 9.0) + 0.45 * pow(q2.y, 14.0)); c += uTV * 0.05 * smoothstep(0.10, 0.0, abs(fract(vUv.y - uTime * 0.13) - 0.5)); }
        if (uStatic > 0.0) c = mix(c, vec3(g0 * (0.6 + 0.6 * h1(vec2(floor(vUv.y * 90.0), floor(uTime * 30.0))))), clamp(uStatic * 1.15, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.plainM = pass({ t: { value: null } }, `varying vec2 vUv; uniform sampler2D t; void main(){ vec3 c = max(texture2D(t, vUv).rgb, 0.0); c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.8, 0.0)); c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; gl_FragColor = vec4(c, 1.0); }`);
    // смаз движения фона: по карте расстояний восстанавливаем точку мира и смотрим, где она была кадр назад
    this.mbM = pass({ tS: { value: null }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Vector3() }, uK: { value: 1 } }, `
      varying vec2 vUv; uniform sampler2D tS; uniform mat4 uInv, uPrev; uniform vec3 uCamW; uniform float uK;
      void main(){ float dist = texture2D(tS, vUv).a * 1000.0; vec4 h = uInv * vec4(vUv * 2.0 - 1.0, 0.9, 1.0); vec3 P = uCamW + normalize(h.xyz / h.w - uCamW) * dist;
        vec4 q = uPrev * vec4(P, 1.0); vec2 v = q.w > 0.1 ? (vUv - (q.xy / q.w * 0.5 + 0.5)) * uK : vec2(0.0, 0.12); float l = length(v); v *= min(1.0, 0.20 / max(l, 1e-5));
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 c = vec3(0.0);
        for (int i = 0; i < 12; i++) c += min(texture2D(tS, vUv + v * ((float(i) + j) / 12.0 - 0.5)).rgb, vec3(6.0)); gl_FragColor = vec4(c / 12.0, 1.0); }`);
    this.gaM = pass({ tS: { value: null }, d: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D tS; uniform vec2 d; void main(){ vec3 c = texture2D(tS, vUv).rgb * 0.227; float w[4]; w[0] = 0.194; w[1] = 0.121; w[2] = 0.054; w[3] = 0.0175;
      for (int i = 0; i < 4; i++) c += (texture2D(tS, vUv + d * float(i + 1)).rgb + texture2D(tS, vUv - d * float(i + 1)).rgb) * w[i]; gl_FragColor = vec4(c, 1.0); }`);
    this.q = { dpr: 1.5, msaa: 4, steps: 18, volDiv: 3 };
  }

  /** Плавно перейти к свету мира. now — сразу. */
  look(l, now) { this.L = l; if (now || !this.C) this.C = { sun: [...l.sun], si: l.si, env: l.env, vc: l.vc.map((x) => x * l.vk), blur: l.blur }; }
  tickLook(dt) {
    const c = this.C, l = this.L; if (!l) return; const k = 1 - Math.exp(-dt * 6), m = (a, b) => a + (b - a) * k; for (let i = 0; i < 3; i++) { c.sun[i] = m(c.sun[i], l.sun[i]); c.vc[i] = m(c.vc[i], l.vc[i] * l.vk); } c.si = m(c.si, l.si); c.env = m(c.env, l.env); c.blur = m(c.blur, l.blur);
    this.sun.color.setRGB(...c.sun); this.sun.intensity = c.si; this.scene.environmentIntensity = c.env; this.compM.uniforms.uVC.value.fromArray(c.vc); this.defocus = c.blur;
  }

  setQuality(q) { Object.assign(this.q, q); this.volM.defines.STEPS = this.q.steps; this.volM.needsUpdate = true; this.w = 0; }

  /** Фон рисуем мельче основного кадра; для космоса и титров — почти в полный размер. */
  bgTargets() { for (const t of [this.bgA, this.bgB, this.bgC]) t?.dispose(); const k = (this.bgFine ? 1.25 : 2.4) * (this.q.bg || 1), bw = Math.ceil(this.w / k), bh = Math.ceil(this.h / k), type = this.half ? THREE.HalfFloatType : THREE.UnsignedByteType, o = { type, depthBuffer: false }; this.bgA = new THREE.WebGLRenderTarget(bw, bh, { type }); this.bgB = new THREE.WebGLRenderTarget(bw, bh, o); this.bgC = new THREE.WebGLRenderTarget(bw, bh, o); }
  fine(v) { if (!!v !== !!this.bgFine) { this.bgFine = !!v; if (this.w) this.bgTargets(); } }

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
    this.bgTargets(); this.rts = [this.rtS, this.rtV, ...this.mips];
    this.cam.aspect = w / h;
  }

  fs(mat, rt) { quad.material = mat; this.r.setRenderTarget(rt); this.r.render(qs, qc); }

  render(time) {
    const { r, cam } = this;
    cam.updateMatrixWorld(); const inv = _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
    this.volU.uInv.value.copy(inv); this.volU.uCam.value.copy(cam.position); this.volU.uTime.value = time;
    // --- фон: корт отдельным проходом, потом смаз и расфокус
    const ct = this.bg; this.sky.visible = !!ct; if (ct) {
    r.shadowMap.autoUpdate = false; r.setRenderTarget(this.bgA); r.clear(); r.render(ct.scene, ct.cam); r.shadowMap.autoUpdate = true;
    const mu = this.mbM.uniforms; mu.tS.value = this.bgA.texture; mu.uInv.value.copy(ct.inv); mu.uPrev.value.copy(ct.prev); mu.uCamW.value.copy(ct.cam.position); mu.uK.value = this.shutter ?? 1; this.fs(this.mbM, this.bgB);
    const bl = this.bgA.width * (this.defocus ?? 0.0125); this.gaM.uniforms.tS.value = this.bgB.texture; this.gaM.uniforms.d.value.set(bl / 2.2 / this.bgA.width, 0); this.fs(this.gaM, this.bgC);
    this.gaM.uniforms.tS.value = this.bgC.texture; this.gaM.uniforms.d.value.set(0, bl / 2.2 / this.bgA.height); this.fs(this.gaM, this.bgB); this.sky.material.uniforms.tBg.value = this.bgB.texture; }
    r.setRenderTarget(this.rtS); r.clear(); r.render(this.scene, cam);
    this.fs(this.volM, this.rtV);
    let src = this.rtS;
    this.mips.forEach((m, i) => { this.downM.uniforms.t.value = src.texture; this.downM.uniforms.px.value.set(1 / src.width, 1 / src.height); this.downM.uniforms.thr.value = i ? 0 : 0.95; this.fs(this.downM, m); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { const s = this.mips[i]; this.upM.uniforms.t.value = s.texture; this.upM.uniforms.px.value.set(1 / s.width, 1 / s.height); this.upM.uniforms.k.value = 0.9; this.fs(this.upM, this.mips[i - 1]); }
    const c = this.compM.uniforms; c.tS.value = this.rtS.texture; c.tV.value = this.rtV.texture; c.tB.value = this.mips[0].texture; c.vp.value.set(1 / this.rtV.width, 1 / this.rtV.height); c.uTime.value = time;
    c.uRes.value.set(this.w, this.h);
    if (!(this.room?.k > 0.002)) { this.fs(this.compM, null); return; }
    // камера отъехала: кадр игры идёт на экран телевизора в комнате
    if (!this.rtF || this.rtF.width !== this.w || this.rtF.height !== this.h) { this.rtF?.dispose(); this.rtF = new THREE.WebGLRenderTarget(this.w, this.h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
    this.fs(this.compM, this.rtF); this.room.u.t.value = this.rtF.texture; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rtS); r.clear(); r.render(this.room.scene, this.room.cam); r.shadowMap.autoUpdate = true; this.plainM.uniforms.t.value = this.rtS.texture; this.fs(this.plainM, null);
  }
}
const _m = new THREE.Matrix4();
