// Ветер: поток воздуха из полупрозрачных частиц. Тысячи пылинок и мягких клубов летят по общим руслам, огибают таракана и мяч, закручиваются в вихри.
import * as THREE from 'three';
import { R } from './ball.js';

const N = 14, P = 128, MAX = 5200, rnd = (a, b) => a + Math.random() * (b - a), ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
//          тень воздуха         свет
const TINT = { court: [[0.42, 0.72, 1.06], [1.00, 1.10, 1.20]], dog: [[1.02, 0.62, 0.58], [1.20, 1.08, 1.02]], disco: [[0.76, 0.46, 1.10], [1.14, 1.02, 1.28]], orange: [[1.08, 0.78, 0.42], [1.22, 1.14, 0.98]],
  hedgehog: [[0.60, 0.94, 0.62], [1.10, 1.20, 1.02]], credits: [[0.58, 0.68, 0.96], [1.06, 1.12, 1.24]], slipper: [[1.02, 0.76, 0.48], [1.18, 1.10, 0.98]] };

export class Streams {
  constructor(scene, noise) {
    const g = new THREE.InstancedBufferGeometry(); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, -1, 1, 0, 1, -1, 0, 1, 1, 0]), 3));
    const a = new Float32Array(MAX * 4), b = new Float32Array(MAX * 4);
    for (let i = 0; i < MAX; i++) {                               // каждая 9-я — мягкий клуб, остальные — пылинки
      const puff = i % 9 === 0, q = Math.random() ** 0.85 * (puff ? 0.5 : 1); a.set([i % N, Math.random(), q, Math.random() * 6.283], i * 4);
      b.set([puff ? rnd(0.26, 0.58) : 0.018 + 0.050 * Math.random() ** 3, Math.random(), rnd(0.75, 1.3), puff ? 1 : 0], i * 4);
    }
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = MAX; this.geo = g;
    this.path = new THREE.DataTexture(new Float32Array(P * N * 4), P, N, THREE.RGBAFormat, THREE.FloatType);      // строка = русло одной струи: x, y, z, толщина
    const c = TINT.court; this.u = { uPath: { value: this.path }, uRow: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, uRoach: { value: new THREE.Vector3(0, R + 1.5, 0) }, uMir: { value: 1 }, uPow: { value: 1 }, uGust: { value: 0 }, uTime: { value: 0 }, uAsp: { value: 1 }, uNoise: { value: noise }, uC1: { value: new THREE.Vector3(...c[0]) }, uC2: { value: new THREE.Vector3(...c[1]) } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 iA, iB; varying vec2 vP; varying vec4 vK; varying float vL; varying float vS; uniform float uMir, uPow, uGust, uTime, uAsp; uniform vec3 uRoach; uniform vec4 uRow[${N}]; uniform highp sampler2D uPath;
        // iA: струя, место в ней, удаление от оси, угол;  iB: размер, зерно, резвость, 1 = клуб;  uRow: ход, прозрачность, толщина, зерно
        vec4 path(int r, float u){ float x = clamp(u, 0.0, 1.0) * ${P - 1}.0, i = min(floor(x), ${P - 2}.0); return mix(texelFetch(uPath, ivec2(int(i), r), 0), texelFetch(uPath, ivec2(int(i) + 1, r), 0), x - i); }
        vec3 bend(vec3 p, vec3 c, float r){ vec3 d = p - c; float l = length(d) + 1e-4, q = l / r; return c + d * (pow(q * q * q + 1.0, 1.0 / 3.0) / q); }                 // струя раздвигается вокруг препятствия
        vec3 at(int r, vec4 row, float u){ vec4 p = path(r, u); vec2 t = path(r, min(u + 0.012, 1.0)).xy - path(r, max(u - 0.012, 0.0)).xy, n = normalize(vec2(-t.y, t.x) + 1e-6);
          float tw = iA.w + u * 3.6 + uTime * 0.5 * (iB.y - 0.3), w = row.z * p.w * iA.z * (0.65 + 0.35 * sin(u * 9.0 + row.w * 3.0));                                     // частицы вьются вокруг оси струи
          vec3 q = p.xyz + vec3(n * cos(tw), sin(tw)) * w + 0.10 * p.w * vec3(sin(u * 21.0 + iB.y * 40.0 + uTime), cos(u * 18.0 + iB.y * 70.0 + uTime * 1.3), 0.0);
          q.x *= uMir; q = bend(q, uRoach, 1.25); return bend(q, vec3(0.0), ${(R + 0.35).toFixed(2)}); }
        void main(){ int r = int(iA.x + 0.5); vec4 row = uRow[r]; float u = fract(iA.y + row.x * iB.z); vP = position.xy; vK = vec4(iB.y, iB.w, 0.0, 0.0);
          float clump = 0.5 + 0.5 * sin((u - row.x) * 16.0 + row.w * 5.0 + sin((u - row.x) * 7.0 + row.w)), al = row.y * smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.86, u) * uPow;     // воздух идёт сгустками
          vec3 p = at(r, row, u), p2 = at(r, row, min(u + 0.008, 1.0)); vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0), b = projectionMatrix * viewMatrix * vec4(p2, 1.0);
          vec2 d = b.xy / b.w - a.xy / a.w; d.x *= uAsp; float dl = length(d) + 1e-6; d /= dl; float px = projectionMatrix[1][1] / a.w;                                      // px — высота одной единицы мира на экране
          float g = min(uGust, 1.0), puff = iB.w, sz = iB.x * mix(mix(1.7, 1.0, g), 1.0, puff) * mix(1.0, 0.7 + 0.6 * p.z * 0.1, 0.5) * mix(1.0, 0.55 + 0.45 * path(r, u).w, puff), len = mix(sz * 1.15 + 0.050 * iB.z * path(r, u).w * (1.0 + 3.0 * uGust), sz * (3.0 + 1.4 * uGust), puff);
          vL = len / sz; vec2 o = d * position.x * len + vec2(-d.y, d.x) * position.y * sz; o.x /= uAsp;
          vK.z = al * mix(mix(0.22, 1.0, clump) * mix(0.22, 0.95, pow(fract(iB.y * 7.3), 2.0)), mix(0.25, 1.0, clump) * mix(0.42, 0.30, g), puff) * (0.16 + 0.85 * uGust + 0.75 * uGust * uGust) * mix(smoothstep(0.0, 0.12, mix(0.40, 1.15, g) - fract(iB.y * 13.7)), 1.0, puff); vS = 1.0 - g;      // в штиль воздух едва угадывается, с порывом густеет vK.w = clamp(0.42 + 0.45 * uGust * uGust + 0.5 * cos(iA.w + u * 3.6 - 0.8), 0.0, 1.0);
          if (vK.z < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } gl_Position = a + vec4(o * px * a.w, 0.0, 0.0); }`,
      fragmentShader: `varying vec2 vP; varying vec4 vK; varying float vL; varying float vS; uniform sampler2D uNoise; uniform vec3 uC1, uC2;
        void main(){ float a; if (vK.y > 0.5) { float d = 1.0 - dot(vP, vP); if (d <= 0.0) discard; float n = texture2D(uNoise, vP * vec2(0.07, 0.30) + vK.x * 9.0).r; a = d * d * (0.25 + 0.75 * smoothstep(0.30, 0.70, n)); }       // клуб: дымок, вытянутый по ветру
          else { float x = abs(vP.x) * vL, k = max(x - (vL - 1.0), 0.0), d = 1.0 - (k * k + vP.y * vP.y); if (d <= 0.0) discard; a = pow(d, 2.0 + 1.5 * vS) * mix(0.12, 1.0, smoothstep(-1.0, 0.6, vP.x)); }                                          // пылинка: мягкая светлая точка с коротким тающим следом
          a *= vK.z; if (a < 0.003) discard; gl_FragColor = vec4(mix(uC1, uC2, vK.w), min(a, 0.92)); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30; scene.add(this.mesh); this.mesh.onBeforeRender = (r, s, cam) => { this.u.uAsp.value = cam.projectionMatrix.elements[5] / cam.projectionMatrix.elements[0]; };
    this.s = Array.from({ length: N }, (_, i) => { const o = { i }; this.spawn(o); o.t = Math.random() * o.life; return o; }); this.mir = 1; this.id = 'court';
  }

  /** Доля частиц: на слабых телефонах меньше. */
  setAmount(k) { this.geo.instanceCount = Math.round(MAX * k); }

  /** Русло задаётся кривизной вдоль пути — поэтому дуга переходит в вихрь без изломов. bend(u) — кривизна, L — длина, на доле ua струя идёт под углом ta через точку (x, y). */
  draw(o, L, bend, ua, ta, x, y, z, dz) {
    const d = this.path.image.data, q = o.i * P * 4, ds = L / (P - 1), A = Math.round(ua * (P - 1)), th = new Float32Array(P); let a = 0; o.L = L;
    for (let i = 0; i < P; i++) { th[i] = a; a += bend((i + 0.5) / (P - 1)) * ds; }
    const off = ta - th[A]; let px = 0, py = 0, ax = 0, ay = 0;
    for (let i = 0; i < P; i++) { if (i === A) { ax = px; ay = py; } const u = i / (P - 1), k = Math.abs(bend(u)); d[q + i * 4] = px; d[q + i * 4 + 1] = py; d[q + i * 4 + 2] = z + dz * Math.sin(u * 4 + o.seed); d[q + i * 4 + 3] = Math.min(1, 0.36 / (k * o.w + 1e-3)); px += Math.cos(th[i] + off) * ds; py += Math.sin(th[i] + off) * ds; }
    for (let i = 0; i < P; i++) { d[q + i * 4] += x - ax; d[q + i * 4 + 1] += y - ay; } this.path.needsUpdate = true;
  }

  spawn(o) {
    const k = o.i, PI = Math.PI; o.seed = Math.random() * 6; o.t = 0; o.p = Math.random(); o.life = rnd(4.5, 8);
    if (k < 4) {                                                  // широкие реки воздуха позади
      const r = rnd(5, 8), f = rnd(4, 6), h = rnd(0, 6); o.w = rnd(0.7, 1.15); o.v = rnd(5, 6.5); o.al = 0.9;
      this.draw(o, rnd(15, 18), (u) => 1 / r + 0.18 * Math.sin(u * f + h), 0.5, PI + rnd(-0.15, 0.15), rnd(-0.6, 0.6), R + rnd(1.6, 5.2), -rnd(2, 4), 0.7);
    } else if (k < 8) {                                           // вихри: струя скручивается в спираль
      const r = rnd(4.2, 5.6), r1 = rnd(1.25, 1.7), r2 = 0.24, La = rnd(8, 10), Lc = rnd(1.4, 1.9) * 2 * PI * (r1 - r2) / Math.log(r1 / r2), L = La + Lc, at = La / L, up = k === 7 ? -1 : 1; o.w = rnd(0.42, 0.62); o.v = rnd(5, 6.5); o.al = 1;
      const bend = (u) => { const v = (u - at) / (1 - at), c = up / (r1 + (r2 - r1) * Math.min(1, Math.max(0, v))), w = ss(-0.22, 0.10, v); return (up > 0 ? 1 / r : 0.06) * (1 - w) + c * w; };
      if (up > 0) this.draw(o, L, bend, at, PI + rnd(0.35, 0.75), -rnd(1.8, 2.9), rnd(8.0, 10.4), -rnd(1.0, 2.6), 0.4); else this.draw(o, L, bend, at, PI + rnd(-0.1, 0.2), -rnd(1.6, 2.6), rnd(6.0, 7.2), -rnd(1.8, 2.8), 0.4);
    } else if (k < 12) {                                          // струи прямо в таракана и вдоль макушки мяча: расходятся вокруг них
      const r = rnd(4.8, 6.6); o.w = rnd(0.5, 0.85); o.v = rnd(6, 8); o.al = 0.95;
      this.draw(o, rnd(14, 17), () => 1 / r, 0.5, PI, rnd(-0.4, 0.4), R + rnd(0.3, 2.8), rnd(-1.0, 0.5), 0.5);
    } else {                                                      // ближе к камере, у самых краёв
      const l = k === 12, r = rnd(3.8, 4.8) * (l ? -1 : 1); o.w = rnd(0.45, 0.7); o.v = rnd(5, 7); o.al = 0.65;
      this.draw(o, rnd(9, 11), () => 1 / r, 0.5, PI / 2 + rnd(-0.1, 0.1), l ? -rnd(4.0, 4.4) : rnd(4.0, 4.4), rnd(2.4, 4.6), rnd(3.6, 4.6), 0.2);
    }
  }

  /** Цвет воздуха зависит от мира. */
  tint(id) { this.id = TINT[id] ? id : 'court'; }

  /** speed — темп, wind — порыв -1..1 (экранное направление, влево < 0), at — где сейчас таракан */
  update(dt, speed, wind, at) {
    const want = wind > 0.12 ? -1 : 1, k = Math.min(1, dt * 4), T = TINT[this.id], u = this.u; ['uC1', 'uC2'].forEach((n, i) => { const v = u[n].value; v.x += (T[i][0] - v.x) * k; v.y += (T[i][1] - v.y) * k; v.z += (T[i][2] - v.z) * k; });
    this.mir += (want - this.mir) * Math.min(1, dt * 6); u.uMir.value = Math.abs(this.mir) < 0.08 ? 0.08 : this.mir; u.uPow.value = Math.min(1, Math.abs(this.mir)) * (0.55 + 0.45 * Math.min(1, speed)); u.uTime.value += dt;
    const g = Math.min(1.15, Math.abs(wind) * 0.72); u.uGust.value += (g - u.uGust.value) * k; if (at) u.uRoach.value.set(at.x, at.y + 1.4, at.z);
    for (const o of this.s) { o.t += dt; if (o.t > o.life) this.spawn(o); o.p += dt * o.v / o.L * (0.35 + speed * 0.45) * (0.7 + g * 1.7); u.uRow.value[o.i].set(o.p, ss(0, 1, o.t) * ss(0, 1, o.life - o.t) * o.al, o.w, o.seed); }
  }
}
