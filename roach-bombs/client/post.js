// «Объектив»: контактные тени, лучи в пыли, глубина резкости, блики, плёнка. Всё после основного кадра.
import * as THREE from 'three';
import { GOBO, SUN_C } from './light.js';
const HF = THREE.HalfFloatType, V2 = THREE.Vector2;
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMMON = `precision highp float; varying vec2 vUv; uniform sampler2D tD; uniform vec2 uNF; uniform vec2 uPx;
float lin(float d){ return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
export class Post {
  constructor(r, low = false) {
    this.low = low;
    this.r = r; this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.c = new THREE.Camera();
    const u = this.u = { tS: { value: null }, tD: { value: null }, tA: { value: null }, tH: { value: null }, tB: { value: null }, tF: { value: null }, tM: { value: null }, uNF: { value: new V2(0.1, 300) }, uPx: { value: new V2() }, uTan: { value: new V2() }, uCam: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color(SUN_C) }, uTime: { value: 0 }, uFocus: { value: 8 }, uAp: { value: 0 }, uMaxC: { value: 8 }, uShock: { value: new THREE.Vector4(0, 0, 0, 0) }, uAsp: { value: 1 }, uExp: { value: 1.3 }, uHit: { value: 0 }, uFade: { value: 0 }, uBar: { value: 0 }, uDay: { value: 1 }, uEnv: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) } };
    const m = (fs, own = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: COMMON + fs, uniforms: { ...u, ...own }, depthTest: false, depthWrite: false, toneMapped: false });
    this.mAO = m(`uniform vec2 uTan; uniform mat4 uCam; uniform vec3 uEye, uSunC; uniform float uTime, uDay, uEnv; ${GOBO}
      vec3 at(vec2 uv){ float z = lin(texture2D(tD, uv).x); return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
      void main(){ vec3 p = at(vUv), l = at(vUv - vec2(uPx.x, 0.0)), r = at(vUv + vec2(uPx.x, 0.0)), d = at(vUv - vec2(0.0, uPx.y)), t = at(vUv + vec2(0.0, uPx.y));
        vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(d.z - p.z) < abs(t.z - p.z) ? p - d : t - p, n = normalize(cross(dx, dy)); float j = ign(gl_FragCoord.xy), ao = 0.0, R = 1.5, rs = min(0.22, R / -p.z / uTan.y * 0.5);
        if (-p.z < 90.0) for (int i = 0; i < 12; i++) { float k = (float(i) + 0.5 + j * 0.5) / 12.0, a = float(i) * 2.4 + j * 6.2832; vec3 v = at(vUv + vec2(cos(a) * uTan.y / uTan.x, sin(a)) * rs * k) - p; float q = dot(v, v); ao += max(0.0, dot(v, n) - 0.02 + p.z * 0.0012) / (q + 0.06) * smoothstep(R * R, 0.0, q); }
        ao = clamp(1.0 - ao * 0.2, 0.0, 1.0);
        // лучи в пыли: идём вдоль взгляда и проверяем, светит ли сюда солнце через переплёт
        vec3 dir = (uCam * vec4(p, 0.0)).xyz; float L = length(dir), M = min(L, 75.0); dir /= L; float s = 0.0; for (int i = 0; i < 16; i++) { float q = (float(i) + j) / 16.0; vec3 w = uEye + dir * M * q; if (w.x > -34.5 && w.y > 0.0) s += goboAt(w) * (0.55 + 0.45 * sin(w.x * 0.21 + uTime * 0.13 + w.y * 0.5) * sin(w.z * 0.3 - uTime * 0.09)); }
        float c = dot(dir, SUN_D), ph = 0.35 + 2.6 * pow(max(0.0, c), 5.0) + 0.5 * max(0.0, c); gl_FragColor = vec4(uDay * uSunC * s / 16.0 * M * 0.0018 * ph + uEnv * vec3(0.62, 0.5, 0.36) * (1.0 - exp(-max(0.0, L - 8.0) * 0.006)), ao * exp(-max(0.0, L - 8.0) * 0.005)); }`);
    this.mBlur = m(`uniform sampler2D tA; void main(){ float z = lin(texture2D(tD, vUv).x), w = 0.0; vec4 c = vec4(0.0); for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { vec2 q = vUv + (vec2(float(i), float(j)) - 1.5) * uPx; float k = max(0.002, 1.0 - abs(lin(texture2D(tD, q).x) - z) / (0.03 * z + 0.05)); c += texture2D(tA, q) * k; w += k; } gl_FragColor = c / w; }`);
    const COC = 'uniform float uFocus, uAp, uMaxC; float coc(float z){ return clamp(uAp * (z - uFocus) / z, -uMaxC, uMaxC); }', MIX = 'vec3 lit(vec3 s, vec4 a){ float l = max(s.r, max(s.g, s.b)); return s * mix(a.a, 1.0, smoothstep(1.2, 4.0, l)) + a.rgb; }';
    this.mPrep = m(`uniform sampler2D tS, tA; ${COC} ${MIX} void main(){ vec3 s = vec3(0.0); float w = 0.0; for (int i = 0; i < 4; i++) { vec3 c = min(texture2D(tS, vUv + (vec2(i & 1, i >> 1) - 0.5) * uPx * 0.5).rgb, vec3(60.0)); float k = 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.15); s += c * k; w += k; } gl_FragColor = vec4(lit(s / w, texture2D(tA, vUv)), coc(lin(texture2D(tD, vUv).x))); }`);
    this.mDof = m(`uniform sampler2D tH; ${COC} void main(){ vec4 c = texture2D(tH, vUv); float z0 = c.a, j = ign(gl_FragCoord.xy) * 6.2832, near = 0.0; vec3 s = c.rgb; float w = 1.0; for (int i = 1; i <= 36; i++) { float r = sqrt(float(i) / 36.0) * uMaxC, a = float(i) * 2.39996 + j; vec4 q = texture2D(tH, vUv + vec2(cos(a), sin(a)) * r * uPx); float cc = q.a < 0.0 ? -q.a : min(q.a, max(0.0, z0) + 0.5), k = smoothstep(r - 1.0, r + 0.5, cc); s += q.rgb * k; w += k; near += q.a < -0.8 ? k : 0.0; } gl_FragColor = vec4(s / w, max(clamp(abs(z0) - 0.4, 0.0, 1.0), clamp(near / 9.0, 0.0, 1.0))); }`);
    this.mDown = m('uniform sampler2D tH; void main(){ vec3 s = texture2D(tH, vUv).rgb * 4.0; for (int i = 0; i < 4; i++) s += texture2D(tH, vUv + (vec2(i & 1, i >> 1) * 2.0 - 1.0) * uPx).rgb; gl_FragColor = vec4(s / 8.0, 1.0); }');
    this.mUp = m('uniform sampler2D tH, tB; void main(){ vec3 s = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 d = vec2(i & 1, i >> 1) * 2.0 - 1.0; s += texture2D(tH, vUv + d * uPx * 0.5).rgb * 2.0 + texture2D(tH, vUv + (i < 2 ? vec2(d.x, 0.0) : vec2(0.0, d.x)) * uPx).rgb; } gl_FragColor = vec4(mix(texture2D(tB, vUv).rgb, s / 12.0, 0.62), 1.0); }');
    this.mFin = m(`varying float vE; uniform sampler2D tS, tA, tB, tF; uniform vec4 uShock; uniform vec3 uTint; uniform float uBar, uAsp, uExp, uTime, uHit, uAp, uFade; ${MIX}
      vec3 agxC(vec3 x){ vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
      vec3 agx(vec3 c){ c = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956) * c; c = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859) * c; c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0); c = agxC(c);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = pow(max(c, 0.0), vec3(1.26)); c = l + (c - l) * 1.0; float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = l2 + 1.2 * (c - l2);
        c = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405) * c; c = pow(max(c, 0.0), vec3(2.2)); return clamp(mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187) * c, 0.0, 1.0); }
      vec3 scene(vec2 uv){ vec3 s = lit(texture2D(tS, uv).rgb, texture2D(tA, uv)); if (uAp > 0.0) { vec4 f = vec4(0.0); for (int i = 0; i < 4; i++) f += texture2D(tF, uv + (vec2(i & 1, i >> 1) - 0.5) * 2.6 * uPx) * 0.25; s = mix(s, f.rgb, f.a); } return s; }
      void main(){ vec2 q = vUv - 0.5; float r2 = dot(q * vec2(uAsp, 1.0), q * vec2(uAsp, 1.0)); float rc = 0.25 * (uAsp * uAsp + 1.0), bar = (1.0 + uBar * r2) / (1.0 + uBar * rc); vec2 uv = 0.5 + q * bar; vec2 e = (uv - uShock.xy) * vec2(uAsp, 1.0); float d = length(e), ring = exp(-pow((d - uShock.z) / (0.03 + uShock.z * 0.14), 2.0)) * uShock.w; uv -= e / (d + 1e-4) / vec2(uAsp, 1.0) * ring * 0.035;
        vec2 ca = q * (r2 * 0.0042 + ring * 0.012 + uHit * 0.005); vec3 c = vec3(scene(uv - ca).r, scene(uv).g, scene(uv + ca).b);
        c = mix(c, texture2D(tB, uv).rgb, 0.085); c *= uTint * vec3(0.95, 1.0, 1.1) * uExp * vE * (1.0 - 0.55 * smoothstep(0.12, 0.95, r2)); c *= mix(vec3(0.95, 0.99, 1.07), vec3(1.035, 1.0, 0.955), smoothstep(0.02, 0.5, dot(c, vec3(0.33))));
        c = agx(c); c = mix(c, c * vec3(1.0, 0.45, 0.35), uHit * smoothstep(0.1, 0.6, r2)); c = mix(c * 12.92, 1.055 * pow(c, vec3(0.41667)) - 0.055, step(0.0031308, c));
        float g = ign(gl_FragCoord.xy + fract(uTime * 7.3) * 431.0) + ign(gl_FragCoord.yx + fract(uTime * 3.7) * 217.0) - 1.0; c += g * 0.018 * (1.0 - 0.6 * dot(c, vec3(0.33))); gl_FragColor = vec4(c * (1.0 - uFade), 1.0); }`);
    // автоэкспозиция: в тени диафрагма приоткрывается, на солнце прикрывается
    this.mFin.vertexShader = 'uniform sampler2D tM; varying vec2 vUv; varying float vE; void main(){ vUv = uv; float l = 0.0; for (int i = 0; i < 16; i++) l += log(0.02 + dot(texture2DLod(tM, (vec2(float(i & 3), float(i >> 2)) + 0.5) / 4.0, 0.0).rgb, vec3(0.3, 0.5, 0.2))); vE = clamp(pow(0.42 / exp(l / 16.0), 0.45), 0.8, 1.65); gl_Position = vec4(position.xy, 0.0, 1.0); }'.replace('texture2DLod', 'textureLod');
  }
  size(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; for (const t of this.all || []) t.dispose(); const o = { type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, mk = (d) => new THREE.WebGLRenderTarget(Math.max(1, w / d | 0), Math.max(1, h / d | 0), o);
    this.main = new THREE.WebGLRenderTarget(w, h, { type: HF, samples: this.low ? 2 : 4 }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.a = mk(2); this.b = mk(2); this.h2 = mk(2); this.f = mk(2); this.dn = [4, 8, 16, 32, 64].map(mk); this.up = [4, 8, 16, 32].map(mk); this.all = [this.main, this.a, this.b, this.h2, this.f, ...this.dn, ...this.up]; this.u.uAsp.value = w / h;
  }
  pass(m, to, src) { this.q.material = m; if (src) this.u.uPx.value.set(1 / src.width, 1 / src.height); this.r.setRenderTarget(to); this.r.render(this.s, this.c); }
  /** Куда на экране попадает точка кадра после широкоугольного искажения; v – координаты −1…1. */
  bend(v) { const k = this.u.uBar.value, a = this.u.uAsp.value, rc = 0.25 * (a * a + 1), R = Math.hypot(v.x * a, v.y) / 2 * (1 + k * rc); let r = R; for (let i = 0; i < 6; i++) r -= (r * (1 + k * r * r) - R) / (1 + 3 * k * r * r); const m = R > 1e-6 ? r / R * (1 + k * rc) : 1 + k * rc; v.x *= m; v.y *= m; return v; }
  /** lens: { focus, blur (доля высоты кадра на бесконечности), max } */
  render(scene, cam, t, lens) {
    const { r, u } = this; r.setRenderTarget(this.main); r.render(scene, cam); u.tS.value = this.main.texture; u.tD.value = this.main.depthTexture; u.uNF.value.set(cam.near, cam.far); const pi = cam.projectionMatrixInverse.elements; u.uTan.value.set(pi[0], pi[5]); u.uCam.value.copy(cam.matrixWorld); u.uEye.value.setFromMatrixPosition(cam.matrixWorld); u.uTime.value = t;
    u.uFocus.value = lens.focus; u.uAp.value = lens.blur * this.h / 2; u.uMaxC.value = lens.max * this.h / 2;
    this.pass(this.mAO, this.a, this.a); u.tA.value = this.a.texture; this.pass(this.mBlur, this.b, this.a); u.tA.value = this.b.texture; this.pass(this.mPrep, this.h2, this.h2);
    let s = this.h2; for (const d of this.dn) { u.tH.value = s.texture; this.pass(this.mDown, d, s); s = d; } for (let i = 3; i >= 0; i--) { u.tH.value = s.texture; u.tB.value = this.dn[i].texture; this.pass(this.mUp, this.up[i], s); s = this.up[i]; }
    if (lens.blur > 0) { u.tH.value = this.h2.texture; this.pass(this.mDof, this.f, this.h2); u.tF.value = this.f.texture; } u.tB.value = s.texture; u.tM.value = this.dn[4].texture; this.pass(this.mFin, null, this.h2);
  }
}
