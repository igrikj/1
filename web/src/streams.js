// Синие потоки воздуха: изогнутые мазки, как на концепт-арте.
import * as THREE from 'three';

const N = 12, SEG = 44;
export class Streams {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry();
    const p = new Float32Array((SEG + 1) * 2 * 3), idx = [];
    for (let i = 0; i <= SEG; i++) for (let k = 0; k < 2; k++) p.set([i / SEG, k * 2 - 1, 0], (i * 2 + k) * 3);
    for (let i = 0; i < SEG; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
    g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.instanceCount = N;
    this.u = { uMir: { value: 1 }, uPow: { value: 1 } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 iA, iB; varying vec2 vP; varying float vA; uniform float uMir;
        // iA: центр x,y, радиус, z;  iB: угол головы, длина дуги, толщина, прозрачность
        void main(){ float s = position.x; vP = vec2(s, position.y); vA = iB.w;
          float a = iB.x - (1.0 - s) * iB.y; vec2 d = vec2(cos(a), sin(a));
          float w = iB.z * pow(sin(3.14159 * pow(s, 1.35)), 0.8);
          vec3 p = vec3(iA.xy + d * (iA.z + position.y * w + 0.25 * sin(s * 3.0)), iA.w + 0.9 * sin(s * 2.4 + iA.x));
          p.x *= uMir; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec2 vP; varying float vA; uniform float uPow;
        void main(){ float e = abs(vP.y), s = vP.x;
          vec3 c = mix(vec3(0.0, 0.13, 0.80), vec3(0.01, 0.30, 1.0), smoothstep(0.1, 0.9, s));
          float core = smoothstep(0.55, 0.0, abs(vP.y + 0.35)) * smoothstep(0.1, 0.5, s) * smoothstep(1.0, 0.75, s);
          c = mix(c, vec3(0.55, 1.0, 1.5), core * 0.7);
          float a = smoothstep(1.0, 0.72, e) * smoothstep(0.0, 0.42, s) * vA * uPow;
          gl_FragColor = vec4(c, a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30; scene.add(this.mesh);
    this.s = Array.from({ length: N }, (_, i) => { const o = { i }; this.spawn(o, true); return o; });
    this.dir = 1; this.mir = 1;
  }

  spawn(o, any) {
    const right = o.i % 3 === 0, front = right;
    if (right) { o.x = 4.2 + Math.random() * 1.6; o.y = -3.4 + Math.random() * 1.6; o.r = 3.6 + Math.random() * 1.2; o.z = 4.3 + Math.random() * 0.7; o.a0 = 1.65; o.a1 = 3.5; }
    else { o.x = 0.2; o.y = -0.2; o.r = 3.35 + Math.random() * 2.6; o.z = -0.9 - Math.random() * 2.2; o.a0 = 1.5; o.a1 = 4.0; if (Math.random() < 0.3) { o.y += 4.2; o.x += 0.6; o.a1 = 3.4; } }
    o.len = 0.7 + Math.random() * 0.5; o.w = 0.085 + Math.random() * 0.08; o.v = 0.75 + Math.random() * 0.5;
    o.p = any ? Math.random() : -Math.random() * 0.35;
  }

  /** speed — темп, wind — порыв -1..1 (экранное направление, влево < 0) */
  update(dt, speed, wind) {
    const want = wind > 0.12 ? -1 : 1;
    this.mir += (want - this.mir) * Math.min(1, dt * 6); this.u.uMir.value = Math.abs(this.mir) < 0.08 ? 0.08 : this.mir;
    const g = Math.abs(wind); this.u.uPow.value = Math.min(1, Math.abs(this.mir));
    for (const o of this.s) {
      o.p += dt * o.v * (0.35 + speed * 0.42) * (1 + g * 1.1);
      if (o.p > 1) this.spawn(o);
      const p = Math.max(0, o.p), a = o.a0 + (o.a1 + o.len - o.a0) * p;        // голова бежит против часовой
      const f = Math.min(1, p * 5) * Math.min(1, (1 - p) * 4) * (0.72 + 0.28 * Math.min(1, speed)) * (0.95 + 0.2 * g);
      this.A.setXYZW(o.i, o.x, o.y, o.r, o.z); this.B.setXYZW(o.i, a, o.len * (1 + g * 0.35), o.w * (1 + g * 0.5), o.p < 0 ? 0 : f);
    }
    this.A.needsUpdate = this.B.needsUpdate = true;
  }
}
