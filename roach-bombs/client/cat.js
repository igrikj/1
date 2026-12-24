// Кот. Тело вылеплено заранее (tools/cat.js): одна сетка с костями, цветом и направлением шерсти.
// Мех – слои щетины поверх сетки. Движение считается каждый кадр: лапы ставятся на пол через обратную кинематику.
import * as THREE from 'three';
import { CAT } from '../shared/cat.js';
import { GLSL_NOISE } from './glsl.js';
import { B, NAMES, HEAD, EYE } from './cat_rig.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, sst = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Читает сетку из cat.bin. */
function skin(bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), [M, I] = new Uint32Array(buf, 0, 2); let o = 8; const take = (T, n) => { const a = new T(buf, o, n); o += a.byteLength; return a; };
  const xyz = take(Int16Array, M * 4), nor = take(Int8Array, M * 4), comb = take(Int8Array, M * 4), col = take(Uint8Array, M * 4), si = take(Uint8Array, M * 4), sw = take(Uint8Array, M * 4), ix = take(Uint16Array, I), pos = new Float32Array(M * 3); for (let i = 0; i < M; i++) for (let q = 0; q < 3; q++) pos[i * 3 + q] = xyz[i * 4 + q] / 32767 * 32;
  const g = new THREE.BufferGeometry(), at = (n, a, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, a === pos ? 3 : 4, norm)); at('position', pos); at('normal', nor, true); at('aComb', comb, true); at('aCol', col, true); at('skinIndex', si); at('skinWeight', sw, true); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}
const LAYERS = matchMedia('(any-pointer: fine)').matches ? 12 : 6;
function furMat(h) {
  const m = new THREE.MeshStandardMaterial({ roughness: h ? 0.78 : 0.55 }); m.onBeforeCompile = (s) => {
    s.uniforms.uH = { value: h };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aComb, aCol; uniform float uH; varying vec3 vB, vCb; varying vec4 vC; varying float vF;')
      .replace('#include <begin_vertex>', 'vB = position; vF = max(aComb.w, 0.0); vC = aCol; vCb = aComb.xyz; vec3 transformed = position + (normal * uH * mix(1.0, 0.72, uH) + aComb.xyz * uH * uH * 0.85) * vF;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uH; varying vec3 vB, vCb; varying vec4 vC; varying float vF; ${GLSL_NOISE}`).replace('#include <color_fragment>', `
      // щетинка: шум, вытянутый вдоль шерсти; к кончику тоньше, пряди собираются в пучки
      vec3 cb = normalize(vCb + vec3(1e-4)), q = vB - cb * dot(vB, cb) * 0.72; float fr = mix(19.0, 12.0, smoothstep(0.15, 0.7, vF)), cl = vnoise(q * 2.4 + 7.0), n = vnoise(q * fr) * 0.62 + vnoise(q * fr * 2.1 + 3.0) * 0.38;
      float bare = smoothstep(0.05, 0.015, vF); if (uH > 0.0 && (vF < 0.02 || n < mix(0.24, 0.79, pow(uH, 0.75)) + (cl - 0.5) * 0.26 * uH)) discard;
      vec3 base = vC.rgb * vC.rgb; float deep = mix(0.5, 1.12, sqrt(uH)); deep = mix(deep, 1.0, max(bare, smoothstep(0.4, 0.12, vF) * 0.55));
      diffuseColor.rgb = base * deep * mix(1.0, (0.84 + 0.32 * cl) * (0.78 + 0.44 * n), 1.0 - bare) * mix(0.35, 1.0, vC.a);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.62, bare);')
      .replace('#include <opaque_fragment>', 'float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5); outgoingLight += diffuseColor.rgb * reflectedLight.indirectDiffuse * rim * uH * 1.6;\n#include <opaque_fragment>');
  }; m.customProgramCacheKey = () => 'cat'; return m;
}

export class CatView {
  constructor(scene, bytes) {
    const g = skin(bytes); this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root); this.b = {}; const list = NAMES.map((n) => { const o = this.b[n] = new THREE.Bone(), [p, x, y, z] = B[n]; if (p) { const q = B[p]; o.position.set(x - q[1], y - q[2], z - q[3]); this.b[p].add(o); } else { o.position.set(x, y, z); this.root.add(o); } o.rest = o.position.clone(); return o; });
    this.root.updateMatrixWorld(true); const sk = new THREE.Skeleton(list); for (let i = 0; i <= LAYERS; i++) { const m = new THREE.SkinnedMesh(g, furMat(i / LAYERS)); m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = !i; m.receiveShadow = true; this.root.add(m); }
    // глаза, веки, усы, клыки, язык
    this.pupil = { value: 0.3 }; const eye = new THREE.MeshPhysicalMaterial({ roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }); eye.onBeforeCompile = (s) => { s.uniforms.uP = this.pupil; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = normalize(position);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vE; uniform float uP; ${GLSL_NOISE}`).replace('#include <color_fragment>', `float r = length(vE.xy), a = atan(vE.y, vE.x), fib = vnoise(vec3(cos(a) * 9.0, sin(a) * 9.0, r * 2.5)) * 0.6 + vnoise(vec3(cos(a) * 24.0, sin(a) * 24.0, r * 4.0)) * 0.4;
        float w = uP * sqrt(max(0.0, 1.0 - pow(abs(vE.y) / 0.72, mix(1.6, 2.2, uP)))), pp = smoothstep(w + 0.035, w, abs(vE.x)); vec3 ir = mix(vec3(0.62, 0.72, 0.08), vec3(0.16, 0.6, 0.1), smoothstep(0.25, 0.75, r)) * (0.5 + 0.9 * fib) * (1.0 + 0.5 * smoothstep(0.1, -0.7, vE.y)); ir *= smoothstep(0.93, 0.76, r);
        diffuseColor.rgb = vE.z > 0.0 ? mix(ir, vec3(0.003), pp) * mix(1.0, 0.35, smoothstep(0.25, 0.75, vE.y)) : vec3(0.02); vec3 glow = vE.z > 0.0 ? ir * (1.0 - pp) * 0.22 : vec3(0.0);`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow * envMapIntensity;'); };
    const add = (bone, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat), q = B[bone]; m.position.set(x - q[1], y - q[2], z - q[3]); m.receiveShadow = true; this.b[bone].add(m); return m; }, white = new THREE.MeshStandardMaterial({ color: '#f6efe2', roughness: 0.35 }), lidM = new THREE.MeshStandardMaterial({ color: '#e3c9a2', roughness: 0.85 }), [hX, hY, hZ] = HEAD;
    this.eyes = []; this.lids = []; for (const m of [1, -1]) { const p = [hX + m * EYE.x, hY + EYE.y, hZ + EYE.z], o = add('head', new THREE.SphereGeometry(EYE.r, 40, 28), eye, ...p); o.rotation.y = m * EYE.yaw * 0.7; this.eyes.push(o); const l = add('head', new THREE.SphereGeometry(EYE.r + 0.045, 32, 14, 0, 6.3, 0, 1.57), lidM, ...p); l.m = m; l.rotation.order = 'YXZ'; this.lids.push(l); }
    const whisk = (x, y, z, dx, dy, dz, r) => { const c = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(dx * 0.5, dy * 0.5 + 0.35, dz * 0.4 + 0.25), V(dx, dy, dz)), g = new THREE.TubeGeometry(c, 16, r, 5), P = g.attributes.position, q = V(0, 0, 0); for (let i = 0; i < P.count; i++) { const u = Math.floor(i / 6) / 16; c.getPointAt(Math.min(1, u), q); for (const k of ['X', 'Y', 'Z']) P[`set${k}`](i, q[k.toLowerCase()] + (P[`get${k}`](i) - q[k.toLowerCase()]) * (1 - u * 0.9)); } return add('head', g, white, hX + x, hY + y, hZ + z); };
    this.fangs = []; for (const m of [1, -1]) { const f = add('head', new THREE.ConeGeometry(0.13, 0.62, 12), white, hX + m * 0.42, hY - 1.4, hZ + 3.0); f.rotation.x = Math.PI - 0.1; this.fangs.push(f); const f2 = add('jaw', new THREE.ConeGeometry(0.1, 0.4, 10), white, hX + m * 0.33, hY - 1.28, hZ + 2.85); this.fangs.push(f2); for (let i = 0; i < 6; i++) whisk(m * (0.85 + (i % 2) * 0.22), -0.72 - i * 0.075, 3.25 - (i % 2) * 0.25, m * (4.1 - Math.abs(i - 2) * 0.35), 0.75 - i * 0.42, -1.1 - i * 0.1, 0.026); for (let i = 0; i < 2; i++) whisk(m * (1.15 + i * 0.3), 1.55, 2.35, m * (0.7 + i * 0.5), 1.5 - i * 0.2, 0.5, 0.018); }
    this.maw = add('jaw', new THREE.SphereGeometry(0.62, 20, 14), new THREE.MeshStandardMaterial({ color: '#d4736c', roughness: 0.45 }), hX, hY - 1.5, hZ + 2.1); this.maw.scale.set(0.85, 0.22, 1.35); this.fangs.push(this.maw);
    // когти видны только в прыжке
    this.claws = []; for (const s of ['L', 'R']) for (let i = 0; i < 4; i++) { const c = add('wr' + s, new THREE.ConeGeometry(0.12, 0.75, 8), white, B['wr' + s][1] + (i - 1.5) * 0.56, 0.42, 8.3 - Math.abs(i - 1.5) * 0.22); c.rotation.x = 1.95; this.claws.push(c); }
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 p; uniform float k; void main(){ float r = length(p); gl_FragColor = vec4(0.02, 0.01, 0.005, k * smoothstep(1.0, 0.0, r)); }' });
    this.sh = [0, 1, 2, 3, 4].map((i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sm.clone()); m.rotation.x = -Math.PI / 2; m.position.y = 0.02 + i * 0.002; m.scale.set(i ? 2 : 7, i ? 2.3 : 15, 1); m.renderOrder = 1; m.visible = false; scene.add(m); return m; });
    this.ph = 0; this.blend = {}; this.feet = [V(2.2, 0, 6), V(-2.2, 0, 6), V(2.5, 0, -8), V(-2.5, 0, -8)]; this.t = 0; this.L = {}; for (const s of ['L', 'R']) for (const [a, b, c] of [['sh', 'el', 'wr'], ['th', 'kn', 'ho']]) this.L[a + s] = [this.b[b + s].rest.length(), this.b[c + s].rest.length()];
  }
  hide() { this.root.visible = false; for (const s of this.sh) s.visible = false; this.fresh = true; }
  /** Поворачивает кость так, чтобы её ребёнок оказался в стороне d (мировые координаты кота). */
  aim(bone, child, d) { const q = Q1.setFromUnitVectors(T1.copy(child.rest).normalize(), T2.copy(d).normalize()); bone.parent.getWorldQuaternion(Q2); bone.quaternion.copy(Q2.invert().multiply(Q3.copy(this.root.quaternion)).multiply(q)); bone.updateMatrixWorld(true); }
  /** c: { x, z, yaw, y, s, t, ax, az }, look: точка, куда смотрит */
  update(dt, c) {
    const { b, root } = this, fresh = this.fresh; this.fresh = false; this.t += dt; const T = this.t, s = c.s, t = c.t; root.visible = true;
    const moved = fresh ? 0 : Math.hypot(c.x - (this.px ?? c.x), c.z - (this.pz ?? c.z)), turned = fresh ? 0 : Math.abs(Math.atan2(Math.sin(c.yaw - (this.pyaw ?? c.yaw)), Math.cos(c.yaw - (this.pyaw ?? c.yaw)))); this.px = c.x; this.pz = c.z; this.pyaw = c.yaw; if (s === CAT.prowl || s === CAT.crouch) this.ph += (moved + turned * 5) / 13; const go = clamp((moved / Math.max(dt, 1e-3) + turned / Math.max(dt, 1e-3) * 5) / 6);
    const air = s === CAT.leap || s === CAT.in || (s === CAT.out && t > 0.9), aim = s === CAT.crouch, wig = aim ? sst(0.45, 0.7, t) * sst(1.25, 1.1, t) : 0, k = fresh ? 1 : 1 - Math.exp(-dt * (air ? 16 : 9)), W = this.blend, to = (n, v, q = k) => { W[n] = (W[n] ?? v) + (v - (W[n] ?? v)) * q; return W[n]; };
    const h = to('h', aim ? -3.7 : s === CAT.hold ? -2.1 * sst(1.4, 0.7, t) - 0.7 : s === CAT.out && t < 0.9 ? -4.5 * sst(0.2, 0.8, t) : air ? 0 : -1.2 + Math.sin(this.ph * 12.566) * 0.22 * go), pitch = to('p', aim ? 0.2 : s === CAT.hold ? 0.26 * sst(1.4, 0.8, t) : s === CAT.leap ? -0.12 + 0.4 * clamp(t / 0.42) : s === CAT.in ? 0.42 : air ? -0.75 : 0.03), arch = to('a', air ? -0.14 : aim ? 0.1 : 0.04);
    root.position.set(c.x, c.y, c.z); root.rotation.set(0, c.yaw, 0); b.hips.position.set(Math.sin(T * 17) * 0.42 * wig, B.hips[2] + h + pitch * 5, B.hips[3]); b.hips.rotation.set(pitch, Math.sin(T * 17) * 0.05 * wig, Math.sin(this.ph * 6.283) * 0.04 * go); b.mid.rotation.set(-arch, -Math.sin(this.ph * 6.283) * 0.07 * go, 0); b.chest.rotation.set(-arch - Math.sin(T * 2.1) * 0.012, 0, 0);
    // голова: на цель, а на прогулке по сторонам
    const eyes = aim || s === CAT.leap || s === CAT.hold; let ly = Math.sin(T * 0.9) * 0.5 * sst(-0.2, 0.6, Math.sin(T * 0.37)), lp = 0.22 + Math.sin(T * 0.6) * 0.08; if (eyes && (c.ax || c.az)) { const dx = c.ax - c.x, dz = c.az - c.z; ly = clamp(Math.atan2(Math.sin(Math.atan2(dx, dz) - c.yaw), Math.cos(Math.atan2(dx, dz) - c.yaw)), -1, 1); lp = Math.atan2(12 + h, Math.max(4, Math.hypot(dx, dz) - 9)); }
    const Y = to('ly', ly), X = to('lp', clamp(lp, -0.2, 1.05)); b.neck.rotation.set(X * 0.35 - pitch * 0.5 + (aim ? 0.35 : 0.1), Y * 0.45, 0); b.head.rotation.set(X * 0.65 - pitch * 0.5 - (aim ? 0.35 : 0.1), Y * 0.55, Math.sin(T * 0.7) * 0.05 * (eyes ? 0 : 1));
    const jw = b.jaw.rotation.x = to('j', s === CAT.leap ? 0.62 : s === CAT.hold && t < 0.5 ? 0.4 : 0); for (const f of this.fangs) f.visible = jw > 0.05; const back = to('e', aim ? 0.35 : s === CAT.leap ? 1 : 0); for (const [n, m] of [['earL', 1], ['earR', -1]]) b[n].rotation.set(-0.5 * back + Math.max(0, Math.sin(T * 1.3 + m) - 0.93) * 3, m * 0.5 * back, -m * 0.45 * back);
    this.pupil.value = to('pu', aim ? 0.46 : s === CAT.leap ? 0.5 : 0.2, 1 - Math.exp(-dt * 5)); this.bl = (this.bl ?? 2) - dt; if (this.bl < -0.22) this.bl = 2 + Math.random() * 3; const cl = this.bl < 0 && !eyes ? Math.sin(-this.bl / 0.22 * Math.PI) : 0; for (const l of this.lids) l.rotation.set(mix(aim ? -0.3 : -0.55, 1.25, cl), l.m * EYE.yaw, l.m * (aim ? -0.25 : EYE.tilt * 0.5)); for (const q of this.claws) q.scale.setScalar(to('cl', air || s === CAT.hold ? 1 : 0.01, k / 8 + 0.02));
    for (let i = 0; i < 6; i++) b['t' + i].rotation.set((air ? 0.05 : i < 2 ? -0.02 : -0.13) + Math.sin(T * 1.7 - i * 0.7) * 0.06 - pitch * (i ? 0 : 0.7), Math.sin(T * (aim ? 6 : 1.9) - i * 0.75) * (aim ? 0.24 : 0.13) * (0.4 + i * 0.2), 0);
    root.updateMatrixWorld(true);
    // лапы
    const legs = [['L', 1, 0], ['R', -1, 0], ['L', 1, 1], ['R', -1, 1]], PH = [0.25, 0.75, 0, 0.5];
    legs.forEach(([sd, m, hind], i) => {
      const f = this.feet[i], base = T3.set(m * (hind ? 2.4 : 2.05), 0, hind ? -8 : 5.4); let lift = 0, tip = 0;
      if (air) { const u = s === CAT.leap ? clamp(t / 0.42) : 0.6; if (hind) base.set(m * 2.1, 2.6 - (s === CAT.leap ? 1.4 * u : 0), -13.5); else base.set(m * 1.6, 7.5 - 6 * u, 11 + 2.5 * u); if (s === CAT.leap && !hind) base.y -= c.y * u * 0.6; tip = hind ? -0.9 : 0.3; }
      else if (s === CAT.hold) { const u = sst(1.3, 0.75, t); if (!hind) base.set(m * mix(2.05, 1.35, u), 0, mix(5.4, 9.6, u)); }
      else if (aim) { base.z += hind ? 1.6 - (i & 1) * 0.8 * wig : 1.4; base.y = hind ? Math.max(0, Math.sin(T * 17 + i * 3.14)) * 0.25 * wig : 0; }
      else { const p = (this.ph + PH[i]) % 1, st = 4.1 * go; if (p < 0.64) base.z += st * (1 - 2 * p / 0.64); else { const u = (p - 0.64) / 0.36, e = u * u * (3 - 2 * u); base.z += st * (2 * e - 1); lift = Math.sin(u * Math.PI) * 2 * go; tip = -Math.sin(u * Math.PI) * 0.7 * go; } }
      if (fresh || (s === CAT.prowl && !hind && !air)) f.lerp(base, fresh ? 1 : clamp(k * 3)); else f.lerp(base, clamp(k * (s === CAT.prowl ? 3 : 1.6)));
      const y = f.y + lift, A = b[(hind ? 'th' : 'sh') + sd], J = b[(hind ? 'kn' : 'el') + sd], E = b[(hind ? 'ho' : 'wr') + sd], [l1, l2] = this.L[(hind ? 'th' : 'sh') + sd]; const tq = to('tp' + i, tip);
      // последнее звено стоит на полу под своим углом, остальные два дотягиваются до него
      const off = hind ? T4.set(0, 2.2 * Math.cos(tq) + 0.9, -1.2 - 2.4 * Math.sin(-tq)) : T4.set(0, 1.9 * Math.cos(tq * 0.6), -0.5 - 1.6 * Math.sin(-tq)); if (hind && aim) off.set(0, 1.7, -2.3); const g = T5.set(f.x, y, f.z).add(off); root.localToWorld(g); const a = A.getWorldPosition(T6), d = T7.subVectors(g, a); let D = d.length(); const mx = (l1 + l2) * 0.985; if (D > mx) { d.multiplyScalar(mx / D); D = mx; } D = Math.max(D, Math.abs(l1 - l2) + 0.3);
      const ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), n = d.normalize(), pole = T8.set(m * 0.12, 0, hind ? 1 : -1).applyQuaternion(root.quaternion); pole.addScaledVector(n, -pole.dot(n)).normalize(); const jv = T9.copy(n).multiplyScalar(ca).addScaledVector(pole, Math.sqrt(1 - ca * ca)).clone(), ev = n.clone().multiplyScalar(D).addScaledVector(jv, -l1); const inv = Q4.copy(root.quaternion).invert(); this.aim(A, J, jv.applyQuaternion(inv)); this.aim(J, E, ev.applyQuaternion(inv));
      E.parent.getWorldQuaternion(Q2); const tilt = Q1.setFromAxisAngle(XA, hind ? (aim ? 0.75 : 0) - tq : -tq); E.quaternion.copy(Q2.invert().multiply(Q3.copy(root.quaternion)).multiply(tilt)); if (hind) b['ft' + sd].quaternion.setFromAxisAngle(XA, -((aim ? 0.75 : 0) - tq) * (air ? 0.3 : 1)); E.updateMatrixWorld(true);
      const S = this.sh[i + 1], w = root.localToWorld(T5.set(f.x, 0, f.z + (hind ? 0.8 : 0.9))); S.visible = c.y + y < 4; S.position.x = w.x; S.position.z = w.z; S.rotation.z = c.yaw; S.material.uniforms.k.value = 0.6 / (1 + (c.y + y) * 1.4);
    });
    const S = this.sh[0]; S.visible = c.y < 14; S.position.x = c.x; S.position.z = c.z; S.rotation.z = c.yaw; S.material.uniforms.k.value = 0.45 / (1 + (c.y + 4 + h) * 0.12);
  }
}
const [T1, T2, T3, T4, T5, T6, T7, T8, T9] = Array.from({ length: 9 }, () => new THREE.Vector3()), [Q1, Q2, Q3, Q4] = Array.from({ length: 4 }, () => new THREE.Quaternion()), XA = new THREE.Vector3(1, 0, 0);
