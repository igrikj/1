// Босс: Тапок. Живой, клетчатый и очень недовольный.
import * as THREE from 'three';
import { patch } from './roach_mat.js';

export class Slipper {
  constructor(geo) {
    const m = this.mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.5 }), {
      color: `if (vColor.r > 0.9 && vColor.g < 0.1 && vColor.b > 0.9) {                       // клетка рисуется здесь — ровно при любом приближении
          vec2 q = vec2(vBind.x * 1.7, vBind.z * 1.5 + vBind.y * 0.8); vec2 a = abs(fract(q) - 0.5), b = abs(fract(q + 0.5) - 0.5); vec2 w = fwidth(q) + 0.01; vec3 c = vec3(0.42, 0.012, 0.020);
          vec2 B = 1.0 - smoothstep(vec2(0.22), vec2(0.22) + w, a), G = 1.0 - smoothstep(vec2(0.10), vec2(0.10) + w, b), L = 1.0 - smoothstep(vec2(0.022), vec2(0.022) + w, a); c = mix(c, vec3(0.14, 0.004, 0.010), B.x * 0.6); c = mix(c, vec3(0.14, 0.004, 0.010), B.y * 0.6); c = mix(c, vec3(0.012, 0.085, 0.055), G.x * 0.8); c = mix(c, vec3(0.012, 0.085, 0.055), G.y * 0.8); c = mix(c, vec3(0.80, 0.66, 0.42), max(L.x, L.y) * 0.9);
          c *= 0.82 + 0.36 * (0.5 + 0.5 * sin(vBind.x * 150.0) * sin(vBind.z * 150.0)); diffuseColor.rgb = c; }`,
      normal: '{ float H = vnoise(vBind * 34.0) * 0.022; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(H) * r1 + dFdy(H) * r2)); }',
      light: 'float wrap = clamp((ndl + 0.5) / 1.5, 0.0, 1.0) - clamp(ndl, 0.0, 1.0); reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * wrap * 0.6 * bakedAO; float fr = pow(1.0 - ndv, 2.5); reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * fr * 0.5; reflectedLight.directSpecular += uRimC * fr * smoothstep(-0.3, 0.8, up) * 0.25 * bakedAO;' });
    const eye = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12 }), { light: 'float fr = 0.0; reflectedLight.directSpecular += vec3(2.4) * smoothstep(0.965, 0.975, dot(normal, normalize(vec3(-0.35, 0.42, 0.84))));' });
    const M = (n, mt = m) => { const o = new THREE.Mesh(geo[n], mt); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o; };
    this.root = new THREE.Group(); this.root.visible = false; this.in = new THREE.Group(); this.root.add(this.in); this.sole = M('slipSole'); this.in.add(this.sole); this.jaw = new THREE.Group(); this.jaw.position.set(0, 0.4, -1.9); this.in.add(this.jaw); const u = M('slipTop'); u.position.set(0, -0.4, 1.9); this.jaw.add(u);
    this.eyes = [1, -1].map((s) => { const e = M('slipEye', eye); e.position.set(s * 0.5 + 0.03, 1.06, 4.12); e.rotation.x = -0.35; this.jaw.add(e); const b = M('slipBrow'); b.position.set(s * 0.52 + 0.03, 1.52, 4.05); b.scale.x = -s; this.jaw.add(b); return { e, b, s }; });
    this.open = 0; this.mood = 1; this.sq = 1; this.sqV = 0; this.look = 0;
  }
  bump(v) { this.sqV += v; }
  /** open — рот, mood: 1 злой … -1 жалобный */
  update(dt, t, open, mood) {
    this.open += (open - this.open) * (1 - Math.exp(-dt * 18)); this.mood += (mood - this.mood) * (1 - Math.exp(-dt * 10)); this.jaw.rotation.x = -this.open - 0.02 * Math.abs(Math.sin(t * 9));
    for (const { e, b, s } of this.eyes) { b.rotation.z = s * (0.46 * this.mood) + Math.sin(t * 7 + s) * 0.03; b.position.y = 1.52 + (1 - this.mood) * 0.10; e.rotation.set(-0.35 + 0.35 * (1 - this.mood) * 0.5, this.look, 0); const k = 1 + (1 - this.mood) * 0.12; e.scale.setScalar(k); }
    this.sqV += ((1 - this.sq) * 240 - this.sqV * 13) * dt; this.sq = THREE.MathUtils.clamp(this.sq + this.sqV * dt, 0.4, 1.5); this.in.scale.set(1.12 / Math.sqrt(this.sq), 1.12 * this.sq, 1.12 / Math.sqrt(this.sq));
  }
}
