// Теннисный мяч: войлок из слоёв-оболочек. Карты ворса и шва запекаются на GPU в кубические текстуры.
import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';

export const R = 4.5;
const FUR = 0.30;            // длина ворса
export const PRESS = 10;     // сколько предметов приминают ворс

const bakeVS = 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const bakeFelt = `
precision highp float; varying vec3 vD; ${GLSL_NOISE}
float seamDist(vec3 d){                       // точная кривая шва: лежит на сфере
  float best = 9.0; const float a = 0.74, b = 0.26;
  float c = 2.0 * sqrt(a * b);
  vec3 prev = vec3(a + b, 0.0, 0.0);
  for (int i = 1; i <= 160; i++){
    float t = float(i) / 160.0 * 6.2831853;
    vec3 p = vec3(a * cos(t) + b * cos(3.0 * t), a * sin(t) - b * sin(3.0 * t), c * sin(2.0 * t));
    vec3 ab = p - prev; float h = clamp(dot(d - prev, ab) / dot(ab, ab), 0.0, 1.0);
    best = min(best, length(d - prev - ab * h)); prev = p;
  }
  return best;
}
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// отдельные волоски: в каждой ячейке — изогнутый отрезок, приподнятый к кончику
void hairs(vec3 d, float f, float seed, float wd, inout vec2 best){
  vec3 q = d * f, c0 = floor(q);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 c = c0 + vec3(x, y, z); vec3 r = h33(c + seed), r2 = h33(c * 1.7 + seed + 19.0);
    vec3 o = normalize(c + r); vec3 dv = (d - o) * f;
    vec3 t = normalize(cross(o, r2 - 0.5 + vec3(0.001))); vec3 b = cross(o, t);
    float L = 0.85 + 0.75 * r.x, h = clamp(dot(dv, t) / L, -1.0, 1.0);
    float bend = (r2.y - 0.5) * 1.1;
    float e = length(vec3(dot(dv, t) - h * L, dot(dv, b) - bend * h * h, dot(dv, o) * 0.5)) / (wd * (1.15 - 0.5 * (h * 0.5 + 0.5)));
    float v = (1.0 - e * e) * mix(0.42, 1.0, h * 0.5 + 0.5) * (0.42 + 0.30 * r2.z + 0.30 * smoothstep(0.86, 0.97, r2.z));
    if (v > best.x) best = vec2(v, r2.x);
  }
}
void main(){
  vec3 d = normalize(vD); vec2 b = vec2(0.0, 0.5);
  hairs(d, 27.0, 3.0, 0.12, b); hairs(d.yzx, 35.0, 11.0, 0.125, b); hairs(d.zxy, 44.0, 29.0, 0.135, b); hairs(d.xzy, 31.0, 47.0, 0.105, b);
  float base = vnoise(d * 70.0) * 0.16 + vnoise(d * 160.0) * 0.12;
  float clump = vnoise(d * 6.0) * 0.45 + vnoise(d * 15.0) * 0.33 + vnoise(d * 37.0) * 0.22;
  gl_FragColor = vec4(max(b.x, base), clump, clamp(seamDist(d) / 0.3, 0.0, 1.0), b.y);
}`;
const bakeStreak = `
precision highp float; varying vec3 vD; ${GLSL_NOISE}
void main(){                                  // тот же ворс, смазанный вдоль вращения (ось X)
  vec3 d = normalize(vD); float a = atan(d.z, d.y), r = length(d.yz);
  vec3 q = vec3(d.x * 105.0, cos(a) * 3.2 * r, sin(a) * 3.2 * r);
  vec3 q2 = vec3(d.x * 38.0, cos(a) * 2.4 * r, sin(a) * 2.4 * r);
  float s = vnoise(q) * 0.6 + vnoise(q * vec3(2.1, 1.7, 1.7) + 9.0) * 0.4;
  float b = vnoise(q2 + 31.0) * 0.6 + vnoise(q2 * 2.0 + 3.0) * 0.4;
  gl_FragColor = vec4(s, b, 0.0, 1.0);
}`;

export function bake(renderer, size, fs) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const s = new THREE.Scene();
  const m = new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), new THREE.ShaderMaterial({ vertexShader: bakeVS, fragmentShader: fs, side: THREE.BackSide, depthTest: false }));
  s.add(m);
  new THREE.CubeCamera(0.1, 10, rt).update(renderer, s);
  m.geometry.dispose(); m.material.dispose();
  return rt.texture;
}

export class Ball {
  constructor(renderer, sun, res) {
    this.sun = sun;
    this.q = new THREE.Quaternion();          // ориентация шва
    this.qSpin = new THREE.Quaternion();      // ориентация в системе вращения
    const u = this.u = {
      uFelt: { value: bake(renderer, res, bakeFelt) }, uStreak: { value: bake(renderer, res / 2, bakeStreak) },
      uObj: { value: new THREE.Matrix3() }, uSpinM: { value: new THREE.Matrix3() },
      uVel: { value: new THREE.Vector3(0, 1, 0) }, uAxis: { value: new THREE.Vector3(1, 0, 0) },
      uBlur: { value: 0 }, uFur: { value: FUR }, uTime: { value: 0 },
      uSun: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color() }, uSkyC: { value: new THREE.Color('#bfe0ff') }, uGndC: { value: new THREE.Color('#5f8fd0') },
      uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uShadowTexel: { value: 1 / 1024 },
      uFoot: { value: [new THREE.Vector4(0, 1, 0, 0), new THREE.Vector4(0, 1, 0, 0)] },
      uPress: { value: Array.from({ length: PRESS }, () => new THREE.Vector4(0, 1, 0, 0)) },
      uShells: { value: 1 }, uSq: { value: 1 }, uPos: { value: new THREE.Vector3() }, uSeamOn: { value: 1 },
      uRA: { value: new THREE.Vector3() }, uRB: { value: new THREE.Vector3() }, uTA: { value: new THREE.Vector3() }, uTB: { value: new THREE.Vector3() }, uHi: { value: new THREE.Vector3() }, uTr: { value: new THREE.Vector3() },
    };
    this.mat = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: `
        attribute float layer; varying float vL; varying vec3 vN, vW; varying float vPress; varying vec4 vS;
        uniform float uFur, uSq; uniform vec3 uPos; uniform mat4 uShadowM; uniform vec4 uPress[${PRESS}];
        void main(){
          vL = layer; vN = normalize(position);
          float ao = 0.0;
          for (int i = 0; i < ${PRESS}; i++) { vec4 p = uPress[i]; if (p.w > 0.0) ao = max(ao, smoothstep(p.w * 1.55, p.w * 0.55, distance(vN, p.xyz))); }
          vPress = ao;
          vW = vN * (${R.toFixed(1)} + uFur * (layer - 0.36));
          float sx = 1.0 / sqrt(uSq); vW *= vec3(sx, uSq, sx);                       // сплющивание при ударе
          vW += uPos; vS = uShadowM * vec4(vW + vN * 0.03, 1.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }`,
      fragmentShader: `
        varying float vL; varying vec3 vN, vW; varying float vPress; varying vec4 vS;
        uniform samplerCube uFelt, uStreak; uniform mat3 uObj, uSpinM; uniform vec3 uVel, uAxis, uSun, uSunC, uSkyC, uGndC;
        uniform float uBlur, uTime, uShadowTexel, uSeamOn; uniform vec3 uRA, uRB, uTA, uTB, uHi, uTr; uniform sampler2D uShadow; uniform vec4 uFoot[2];
        #include <packing>
        float sh(vec2 uv, float z){ return step(z, unpackRGBAToDepth(texture2D(uShadow, uv))); }
        void main(){
          vec3 n = normalize(vN);
          vec3 vel = cross(uAxis, n);                                   // скорость поверхности (±)
          // волокна отстают от движения: кончики сносит назад
          vec3 look = normalize(n + vel * (0.012 + 0.035 * uBlur) * vL * vL);
          vec3 dO = uObj * look;
          vec4 f = textureCube(uFelt, dO);
          vec4 st = textureCube(uStreak, uSpinM * look);
          // смаз шва: несколько выборок вдоль движения
          vec3 off = uObj * (vel * (0.012 + 0.05 * uBlur));
          float s1 = f.b;
          float groove = smoothstep(0.03, 0.0, abs(s1 * 0.3 - 0.066)) * uSeamOn;
          float blurK = clamp(uBlur * (0.62 + 0.5 * smoothstep(0.35, 0.8, abs(dot(n, uAxis)))), 0.0, 0.72);
          float fib = mix(f.r, st.r * 0.8, blurK);
          float hgt = fib * (0.74 + 0.42 * f.g) * (1.0 - 0.5 * groove);
          float press = vPress * 0.85;
          for (int i = 0; i < 2; i++) press = max(press, uFoot[i].w * smoothstep(0.075, 0.02, distance(n, uFoot[i].xyz)));
          hgt *= 1.0 - 0.72 * press;
          if (vL > 0.001 && hgt < vL * 0.93) discard;                      // дальше считаем только видимые волокна
          vec3 sd = vec3(s1, textureCube(uFelt, dO + off).b, textureCube(uFelt, dO - off).b) * 0.3;
          vec3 inS = smoothstep(vec3(0.062), vec3(0.047), sd + (f.r - 0.5) * 0.012);
          float seam = dot(inS, vec3(0.4, 0.3, 0.3)) * uSeamOn;
          // тень: выборка дрожит от волокна к волокну — получается мягкой бесплатно
          vec3 sc = vS.xyz / vS.w; float shd = 1.0;
          if (abs(sc.x - 0.5) < 0.495 && abs(sc.y - 0.5) < 0.495 && sc.z < 1.0) {
            vec2 j = (vec2(f.a, fract(f.a * 7.31 + f.r * 3.7)) - 0.5) * 5.0 * uShadowTexel;
            float z = sc.z - 0.0022;
            shd = 0.25 * (sh(sc.xy + j, z) + sh(sc.xy - j, z) + sh(sc.xy + vec2(-j.y, j.x), z) + sh(sc.xy + vec2(j.y, -j.x), z));
          }
          vec3 V = normalize(cameraPosition - vW);
          float ndl = dot(n, uSun), ndv = clamp(dot(n, V), 0.0, 1.0);
          float tip = vL;
          vec3 root = mix(uRA, uRB, f.g);
          vec3 top = mix(uTA, uTB, clamp(f.g * 0.7 + (f.a - 0.5) * 0.9 + 0.12, 0.0, 1.0));
          top = mix(top, uHi, smoothstep(0.55, 0.80, st.g) * blurK);          // световые росчерки скорости
          vec3 wroot = vec3(0.34, 0.31, 0.34), wtop = vec3(0.80, 0.76, 0.79) * (0.85 + 0.3 * f.a);
          vec3 alb = mix(mix(root, top, smoothstep(0.02, 0.62, tip)), mix(wroot, wtop, smoothstep(0.0, 0.6, tip)), seam);
          alb *= mix(1.0, 0.45, groove * (1.0 - tip * 0.6)) * (1.0 - 0.55 * press);
          float occ = mix(0.30, 1.0, smoothstep(0.0, 0.6, tip));                                   // глубина ворса
          float dif = clamp((ndl + 0.28) / 1.28, 0.0, 1.0);
          dif = dif * mix(0.75, 1.0, dif);
          vec3 sun = uSunC * dif * mix(0.0, 1.0, shd);
          vec3 amb = mix(uGndC, uSkyC, n.y * 0.5 + 0.5) * 0.55;
          vec3 col = alb * (sun * mix(0.55, 1.0, occ) + amb * occ);
          // свет сквозь кончики волокон на силуэте
          float rim = pow(1.0 - ndv, 2.6);
          vec3 trans = mix(uTr, vec3(0.85), seam);
          col += trans * rim * tip * (uSunC * (0.10 + 0.55 * clamp(ndl * 0.6 + 0.55, 0.0, 1.0)) * mix(0.4, 1.0, shd) + uSkyC * 0.35);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.group = new THREE.Group(); this.palette('tennis');
    this.setShells(18);
  }

  /** Окрас ворса: теннисный мяч или пушистый цыплёнок. */
  palette(n) {
    const u = this.u, P = { tennis: [[0.045, 0.12, 0], [0.09, 0.20, 0], [0.22, 0.45, 0.002], [0.52, 0.72, 0.035], [0.66, 0.88, 0.22], [0.62, 0.86, 0.16], FUR, 1], chick: [[0.42, 0.19, 0.0], [0.60, 0.30, 0.0], [0.86, 0.52, 0.005], [1.0, 0.76, 0.06], [1.0, 0.86, 0.3], [1.0, 0.78, 0.2], 0.46, 0] }[n];
    ['uRA', 'uRB', 'uTA', 'uTB', 'uHi', 'uTr'].forEach((k, i) => u[k].value.fromArray(P[i])); u.uFur.value = P[6]; u.uSeamOn.value = P[7];
  }

  setShells(n) {
    if (this.n === n) return;
    this.n = n;
    if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); }
    const g = new THREE.InstancedBufferGeometry(), s = new THREE.SphereGeometry(1, 112, 72);
    g.index = s.index; g.setAttribute('position', s.attributes.position);
    // снаружи внутрь: ближние волокна закрывают дальние ранним тестом глубины
    g.setAttribute('layer', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => 1 - i / (n - 1))), 1));
    g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;                // после персонажа — меньше перерисовки
    this.group.add(this.mesh);
  }

  /** Поворот вокруг оси axis (мировая) на угол a. */
  rotate(axis, a, spinToo = true) {
    const q = _q.setFromAxisAngle(axis, a);
    this.q.premultiply(q);
    if (spinToo) this.spin = (this.spin || 0) + a;
  }

  update(axis, blur, time) {
    const u = this.u;
    u.uObj.value.setFromMatrix4(_m.makeRotationFromQuaternion(_q.copy(this.q).invert()));
    // система вращения: X совпадает с осью
    _q.setFromUnitVectors(_x, axis).multiply(_q2.setFromAxisAngle(_x, this.spin || 0)).invert();
    u.uSpinM.value.setFromMatrix4(_m.makeRotationFromQuaternion(_q));
    u.uAxis.value.copy(axis); u.uBlur.value = blur; u.uTime.value = time;
    const s = this.sun;
    u.uSun.value.copy(s.position).sub(s.target.position).normalize();
    u.uSunC.value.copy(s.color).multiplyScalar(s.intensity / Math.PI);
    if (s.shadow.map) { u.uShadow.value = s.shadow.map.texture; u.uShadowTexel.value = 1 / s.shadow.mapSize.x; }
    u.uShadowM.value.copy(s.shadow.matrix);
  }
}
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _x = new THREE.Vector3(1, 0, 0);
