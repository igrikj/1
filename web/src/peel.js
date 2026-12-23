// Кожура апельсина: рельеф и цвет один раз запекаются на видеокарте в кубические текстуры — поэтому поры ровные и не «сыплются».
import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';
import { bake } from './ball.js';

const COMMON = `
precision highp float; varying vec3 vD; ${GLSL_NOISE}
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float sq(float x){ return x * x; }
float fbm(vec3 p){ return vnoise(p) * 0.55 + vnoise(p * 2.1 + 3.0) * 0.28 + vnoise(p * 4.3 + 7.0) * 0.17; }
// поры: в каждой ячейке у поверхности — ямка со своим размером. Наклон считается точно, без соседних пикселей
void pores(vec3 d, float f, float seed, float rad, float dep, inout vec3 G, inout float pit){
  vec3 q = d * f, c0 = floor(q);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 c = c0 + vec3(x, y, z), r = h33(c + seed), w = c + r; if (abs(length(w) - f) > 0.62) continue;
    vec3 dv = (d - normalize(w)) * f; float k = rad * (0.70 + 0.60 * r.x), e = exp(-dot(dv, dv) / (k * k)) * (0.55 + 0.75 * r.y);
    G += 2.0 * dep * e * dv / (k * k); pit += e;
  }
}
float sepal(vec3 d, out float r, out float a){ r = length(d.xy); a = atan(d.y, d.x); float w = 0.5 + 0.5 * cos(a * 5.0 + 0.9 * sin(a * 2.0 + 1.0)); return 0.072 + 0.075 * pow(w, 1.6) + 0.012 * (vnoise(d * 40.0) - 0.5); }
float relief(vec3 d){                                  // крупная форма: бугры, плодоножка, рубец
  float H = fbm(d * 5.0) * 0.050 + vnoise(d * 17.0) * 0.010 + vnoise(d * 60.0) * 0.0026, r, a, s = sepal(d, r, a);
  if (d.z > 0.0) { H -= 0.085 * exp(-sq(r / 0.20)); H += 0.013 * sin(a * 11.0 + 2.0 * vnoise(d * 9.0)) * exp(-sq((r - 0.19) / 0.075));
    float st = smoothstep(s + 0.006, s - 0.012, r); H += st * (0.018 + 0.010 * smoothstep(s * 0.4, s, r) + 0.0045 * sin(a * 34.0 + 5.0 * vnoise(d * 30.0)) * smoothstep(0.03, 0.07, r));
    float bt = smoothstep(0.036, 0.028, r); H += bt * 0.020 - 0.012 * exp(-sq(r / 0.013)) + 0.004 * bt * vnoise(d * 160.0); }
  else { H -= 0.030 * exp(-sq(r / 0.050)); H += 0.012 * exp(-sq((r - 0.062) / 0.020)) * (0.7 + 0.5 * cos(a * 7.0 + 3.0 * vnoise(d * 12.0))); }
  return H;
}
float scars(vec3 d){                                   // следы веток: тонкие подсохшие царапины
  float m = 0.0; vec3 w = d + (vec3(vnoise(d * 5.0), vnoise(d * 5.0 + 9.0), vnoise(d * 5.0 + 17.0)) - 0.5) * 0.14;
  for (int i = 0; i < 6; i++) { vec3 n = normalize(h33(vec3(float(i) * 3.7 + 2.0, 5.0, 9.0)) - 0.5), t = normalize(cross(n, h33(vec3(float(i) + 7.0, 1.0, 4.0)) - 0.5)); float al = dot(d, t); m = max(m, smoothstep(0.011, 0.003, abs(dot(w, n))) * smoothstep(0.86, 0.94, al) * smoothstep(0.30, 0.55, vnoise(d * 46.0))); }
  return m;
}`;
const RELIEF = COMMON + `
void main(){
  vec3 d = normalize(vD), G = vec3(0.0); float pit = 0.0, big = 0.0, r, a, s = sepal(d, r, a), st = d.z > 0.0 ? smoothstep(s + 0.006, s - 0.012, r) : 0.0;
  pores(d, 25.0, 3.0, 0.46, 0.098, G, big); pores(d, 33.0, 41.0, 0.20, 0.062, G, pit);
  vec3 g2 = vec3(0.0); float p2 = 0.0; pores(d.yzx, 55.0, 17.0, 0.27, 0.060, g2, p2); G += g2.zxy; pit += p2 * 0.45; G *= 1.0 - st;
  const float e = 0.0022; float h = relief(d); G += vec3(relief(d + vec3(e, 0.0, 0.0)) - h, relief(d + vec3(0.0, e, 0.0)) - h, relief(d + vec3(0.0, 0.0, e)) - h) / e;
  G -= d * dot(G, d); gl_FragColor = vec4(clamp(G * 0.5 + 0.5, 0.0, 1.0), clamp((pit * 0.85 + big * 0.12) * (1.0 - st) + st * smoothstep(s - 0.02, s + 0.004, r) * 0.6, 0.0, 1.0));
}`;
const COLOR = COMMON + `
void main(){
  vec3 d = normalize(vD); float r, a, s = sepal(d, r, a), n1 = fbm(d * 2.3), n2 = fbm(d * 11.0 + 4.0), n3 = vnoise(d * 85.0);
  vec3 c = mix(vec3(0.70, 0.130, 0.0015), vec3(0.90, 0.300, 0.004), smoothstep(0.25, 0.75, n1)); c = mix(c, vec3(0.94, 0.36, 0.010), smoothstep(0.50, 0.85, n2) * 0.30); c *= 0.93 + 0.14 * n3; float ro = 0.34 + 0.10 * n2;
  float front = step(0.0, d.z), gn = (1.0 - smoothstep(0.10, 0.52 + 0.25 * n1, r)) * front; c = mix(c, vec3(0.42, 0.36, 0.012), gn * 0.42);
  // подсохшие пятнышки и царапины
  float co = smoothstep(0.66, 0.74, fbm(d * 3.1 + 21.0)) * smoothstep(0.42, 0.60, vnoise(d * 34.0) * 0.6 + vnoise(d * 90.0) * 0.4); float sc = max(scars(d), co * 0.75); c = mix(c, mix(vec3(0.46, 0.22, 0.055), vec3(0.66, 0.40, 0.14), n3), sc * 0.72); ro = mix(ro, 0.75, sc);
  float sp = smoothstep(0.88, 0.93, vnoise(d * 47.0 + 5.0)); c = mix(c, vec3(0.16, 0.05, 0.008), sp * 0.75);
  if (d.z > 0.0) {
    float st = smoothstep(s + 0.004, s - 0.010, r), fib = 0.5 + 0.5 * sin(a * 34.0 + 5.0 * vnoise(d * 30.0)); c *= 1.0 - 0.45 * smoothstep(s + 0.045, s, r) * (1.0 - st);
    vec3 k = mix(vec3(0.085, 0.120, 0.016), vec3(0.235, 0.255, 0.050), fib * 0.6 + n3 * 0.4); k = mix(k, vec3(0.24, 0.135, 0.040), smoothstep(s * 0.62, s, r) * 0.85); c = mix(c, k, st);
    float bt = smoothstep(0.037, 0.030, r); vec3 w = mix(vec3(0.30, 0.20, 0.085), vec3(0.62, 0.48, 0.26), 0.5 + 0.5 * sin(r * 620.0 + 4.0 * n3)); w = mix(w, vec3(0.08, 0.045, 0.02), exp(-sq(r / 0.010)) + smoothstep(0.027, 0.034, r) * 0.7); c = mix(c, w, bt); ro = mix(ro, 0.82, st);
  } else { float nv = exp(-sq(r / 0.034)); c = mix(c, vec3(0.13, 0.055, 0.012), nv); c = mix(c, vec3(0.60, 0.30, 0.05), exp(-sq((r - 0.055) / 0.014)) * 0.55); ro = mix(ro, 0.8, nv); }
  gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), ro);
}`;

export function bakePeel(renderer, size) { return { n: bake(renderer, size, RELIEF), c: bake(renderer, Math.round(size * 0.625), COLOR) }; }

/** Наклейка с рынка. */
export function sticker(aniso) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 384; const x = c.getContext('2d'), E = (rx, ry, f) => { x.fillStyle = f; x.beginPath(); x.ellipse(256, 192, rx, ry, 0, 0, 7); x.fill(); };
  E(250, 186, '#f4f1e6'); E(238, 174, '#0d3b8c'); E(226, 162, '#ffc414'); E(214, 150, '#0d3b8c');
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffffff'; x.font = 'italic 900 76px Rubik, sans-serif'; x.fillText('ТАРАКАН', 256, 200, 380); x.font = '700 28px Rubik, sans-serif'; x.fillStyle = '#ffc414'; x.fillText('СЛАДКИЙ · №1', 256, 262);
  x.save(); x.translate(256, 106); x.fillStyle = '#e8502a'; x.beginPath(); x.ellipse(0, 6, 25, 33, 0, 0, 7); x.fill(); x.fillStyle = '#ffd9b0'; x.beginPath(); x.ellipse(0, 9, 18, 26, 0, 0, 7); x.fill(); x.fillStyle = '#111'; for (const m of [-1, 1]) { x.beginPath(); x.arc(m * 7, -2, 4, 0, 7); x.fill(); } x.strokeStyle = '#e8502a'; x.lineWidth = 5; x.lineCap = 'round'; for (const m of [-1, 1]) { x.beginPath(); x.moveTo(m * 7, -24); x.quadraticCurveTo(m * 14, -46, m * 36, -44); x.stroke(); } x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
}

/** Дырка в кожуре: загнутые клочья, белая мякоть, внутри — сок. */
export function tornHole() {
  const N = 40, ring = [], P = [[0.62, -0.10, 0], [0.56, 0.05, 0], [0.47, 0.20, 0], [0.40, 0.27, 1], [0.33, 0.21, 1], [0.27, 0.06, 1], [0.20, -0.04, 2], [0.0, -0.10, 2]], C = [[0.80, 0.20, 0.003], [0.92, 0.80, 0.58], [0.95, 0.30, 0.01]], pos = [], col = [], idx = [];
  P.forEach(([r, y, k], j) => { for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, t = Math.abs(Math.sin(a * 2.5)) ** 0.6, e = j > 0 && j < 5 ? 1 : 0, w = 1 + 0.06 * Math.sin(a * 7 + j) * e, R1 = r * w + e * (1 - t) * 0.10, Y = y * (e ? 0.45 + 0.75 * t : 1) + e * 0.025 * Math.sin(a * 13 + j * 2); pos.push(Math.cos(a) * R1, Y, Math.sin(a) * R1); const q = C[k], s = 0.86 + 0.14 * Math.sin(a * 17 + j * 3); col.push(q[0] * s, q[1] * s, q[2] * s, k === 2 ? 0.75 : j === 0 ? 0.6 : 1); } });
  for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export const STICKERS = [new THREE.Vector3(0.42, 0.62, -0.66).normalize(), new THREE.Vector3(-0.30, -0.80, 0.52).normalize()];
