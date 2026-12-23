// Взрывы, бомбы на спинах, следы на полу.
import * as THREE from 'three';
const N = 420, o = new THREE.Object3D(), col = new THREE.Color();
export class Fx {
  constructor(scene, flash) {
    this.flash = flash; this.p = []; this.im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ emissive: '#ffffff', emissiveIntensity: 0.25 }), N); this.im.frustumCulled = false; this.im.count = 0; for (let i = 0; i < N; i++) this.im.setColorAt(i, col.set('#fff')); scene.add(this.im);
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const g = sc.getContext('2d'), gr = g.createRadialGradient(64, 64, 8, 64, 64, 62); gr.addColorStop(0, 'rgba(25,12,6,.85)'); gr.addColorStop(0.55, 'rgba(45,22,10,.55)'); gr.addColorStop(1, 'rgba(45,22,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); this.marks = Array.from({ length: 24 }, () => { const q = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), m); q.rotation.x = -Math.PI / 2; q.position.y = 0.02; q.visible = false; scene.add(q); return q; }); this.mk = 0;
    this.bombs = Array.from({ length: 12 }, () => { const b = new THREE.Group(), s = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 18), new THREE.MeshStandardMaterial({ color: '#17171c', roughness: 0.25, emissive: '#ff2a10', emissiveIntensity: 0 })); s.castShadow = true; const n = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.16, 14), new THREE.MeshStandardMaterial({ color: '#8b8b90', roughness: 0.4 })); n.position.y = 0.48; const f = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 6), new THREE.MeshStandardMaterial({ color: '#d9c39a' })); f.position.set(0.06, 0.68, 0); f.rotation.z = -0.4; const k = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: '#ffd84a' })); k.position.set(0.13, 0.86, 0); b.add(s, n, f, k); b.visible = false; b.s = s; b.k = k; scene.add(b); return b; });
  }
  spit(x, y, z, v, up, size, life, color, grav = 14, grow = 0) { if (this.p.length >= N) this.p.shift(); const a = Math.random() * 6.283, u = Math.random(); this.p.push({ x, y, z, vx: Math.cos(a) * v * u, vz: Math.sin(a) * v * u, vy: up * (0.4 + Math.random() * 0.8), size: size * (0.6 + Math.random() * 0.8), life, t: 0, color, grav, grow }); }
  boom(x, z) {
    for (let i = 0; i < 26; i++) this.spit(x, 1.3, z, 11, 8, 0.42, 0.45, i % 2 ? '#ffb02e' : '#ff5a1f', 6, 1.2); for (let i = 0; i < 20; i++) this.spit(x, 1.4, z, 5, 5, 0.7, 1.4, i % 2 ? '#6d5a50' : '#94806f', -1, 1.6); for (let i = 0; i < 18; i++) this.spit(x, 1.6, z, 10, 13, 0.17, 1.7, i % 3 ? '#a3301a' : '#e8b88f', 22);
    this.flash.position.set(x, 3, z); this.flash.intensity = 420; const m = this.marks[this.mk++ % 24]; m.position.x = x; m.position.z = z; m.rotation.z = Math.random() * 6; m.visible = true;
  }
  clear() { this.p.length = 0; for (const m of this.marks) m.visible = false; }
  update(dt, eye) {
    this.flash.intensity *= Math.exp(-dt * 11); let n = 0;
    this.p = this.p.filter((q) => (q.t += dt) < q.life);
    for (const q of this.p) { q.vy -= q.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const dr = Math.exp(-dt * (q.grow ? 4 : 0.8)); q.vx *= dr; q.vz *= dr; if (q.y < q.size) { q.y = q.size; q.vy = Math.abs(q.vy) * 0.3; } const k = q.t / q.life; o.position.set(q.x, q.y, q.z); const near = Math.max(0, Math.min(1, (Math.hypot(q.x - eye.x, q.y - eye.y, q.z - eye.z) - 2) / 5)); o.scale.setScalar(q.size * (1 + q.grow * k) * Math.min(1, (1 - k) * 2.2) * near); o.rotation.set(q.t * 5, q.t * 7, 0); o.updateMatrix(); this.im.setMatrixAt(n, o.matrix); this.im.setColorAt(n++, col.set(q.color)); }
    this.im.count = n; this.im.instanceMatrix.needsUpdate = true; this.im.instanceColor.needsUpdate = true;
  }
}
