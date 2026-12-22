// Частицы: ворсинки из-под ног, искры, пыль, брызги.
import * as THREE from 'three';
const N = 180;
export class Fx {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.P = at(4); this.C = at(4); this.T = at(2); g.setAttribute('iP', this.P); g.setAttribute('iC', this.C); g.setAttribute('iT', this.T); g.instanceCount = N;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 iP, iC; attribute vec2 iT; varying vec2 vU; varying vec4 vC; varying float vT;
        void main(){ vU = uv * 2.0 - 1.0; vC = iC; vT = iT.x; vec4 p = viewMatrix * vec4(iP.xyz, 1.0); float c = cos(iT.y), s = sin(iT.y); p.xy += mat2(c, s, -s, c) * position.xy * iP.w; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; varying float vT;
        void main(){ float a = 0.0, r = length(vU); vec3 c = vC.rgb;
          if (vT < 0.5) { float y = vU.y + (vU.x * vU.x - 0.4) * 0.7; a = smoothstep(0.16, 0.06, abs(y)) * smoothstep(1.0, 0.7, abs(vU.x)); }        // ворсинка
          else if (vT < 1.5) { float st = max(0.0, 1.0 - abs(vU.x) * 9.0) * (1.0 - abs(vU.y)) + max(0.0, 1.0 - abs(vU.y) * 9.0) * (1.0 - abs(vU.x)); a = clamp(st + smoothstep(0.5, 0.0, r) * 0.9, 0.0, 1.0); c *= 1.0 + 2.0 * smoothstep(0.35, 0.0, r); }   // искра
          else if (vT < 2.5) { a = smoothstep(1.0, 0.1, r) * 0.5; }                                                       // пыль
          else if (vT > 3.5) { float e = max(abs(vU.x) * 0.9 + vU.y * 0.5, -vU.y); a = smoothstep(0.62, 0.56, e); c *= 0.75 + 0.4 * vU.y + 0.25; }                       // скорлупа
          else { a = smoothstep(1.0, 0.86, r); c = mix(c, vec3(2.4), smoothstep(0.4, 0.2, length(vU - vec2(-0.3, 0.35)))); }                    // брызги
          a *= vC.a; if (a < 0.01) discard; gl_FragColor = vec4(c, a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 40; scene.add(this.mesh);
    this.a = Array.from({ length: N }, () => ({ l: 0 })); this.i = 0;
  }
  emit(type, pos, vel, { size = 0.2, life = 0.6, color = [1, 1, 1], g = 6, spin = 6, drag = 1.5 } = {}) {
    const p = this.a[this.i = (this.i + 1) % N]; Object.assign(p, { type, x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z, s: size, l: life, L: life, c: color, g, r: Math.random() * 6.28, w: (Math.random() - 0.5) * 2 * spin, d: drag });
  }
  burst(n, type, pos, v, o = {}) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, u = Math.random() * 2 - 1, k = Math.sqrt(1 - u * u), s = v * (0.4 + Math.random() * 0.8); this.emit(type, pos, { x: Math.cos(a) * k * s, y: Math.abs(u) * s + (o.up || 0), z: Math.sin(a) * k * s }, { ...o, size: (o.size || 0.2) * (0.6 + Math.random() * 0.8), life: (o.life || 0.6) * (0.6 + Math.random() * 0.7), color: Array.isArray(o.color?.[0]) ? o.color[Math.random() * o.color.length | 0] : o.color }); }
  }
  update(dt) {
    for (let i = 0; i < N; i++) {
      const p = this.a[i]; if (p.l <= 0) { this.P.setW(i, 0); this.C.setW(i, 0); continue; }
      p.l -= dt; const k = Math.exp(-p.d * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.w * dt;
      const f = Math.max(0, p.l / p.L), grow = p.type === 2 ? 1.6 - f * 0.9 : Math.min(1, f * 3);
      this.P.setXYZW(i, p.x, p.y, p.z, p.s * grow); this.C.setXYZW(i, p.c[0], p.c[1], p.c[2], Math.min(1, f * 2.2)); this.T.setXY(i, p.type, p.r);
    }
    this.P.needsUpdate = this.C.needsUpdate = this.T.needsUpdate = true;
  }
}
