// Толпа: все тараканы, включая вас, рисуются одинаково, поэтому по картинке игрока от бота не отличить.
// Анимации и мимика один раз проигрываются оригинальным RoachView и записываются в текстуру костей.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoachView } from './roach.js';
import { makeRoachMaterials, roachU } from './roach_mat.js';
import { file } from './files.js';
import { CFG } from '../shared/config.js';

const FPS = 60, MAX = 96, K = CFG.SIZE.toFixed(3);
// имя: [клип, лицо, петля, сколько кругов писать, встречный ветер]
export const CLIPS = {
  idle: ['idle', 'scared', 1, 2, 0], walk: ['run', 'panic', 1, 2, 0.25], run: ['sprint', 'scream', 1, 2, 0.9],
  jump: ['jump', 'focus', 0, 1, 0.3], eat: ['duck', 'happy', 1, 3, 0], dance: ['dance', 'happy', 1, 2, 0.1],
  peek: ['peek', 'scared', 1, 1, 0], tired: ['tired', 'tired', 1, 1, 0], hit: ['hit', 'scream', 0, 1, 0],
  bomb: ['teeter', 'scream', 1, 2, 0.5],
};
const MORPH = { // open, smile, grit, oh, щель: как в FACES у оригинала
  panic: [0.12, 0, 0, 0, 0.2], focus: [0, 0, 1, 0, 0], scared: [0.45, 0, 0, 0, 0.2], scream: [1, 0, 0, 0, 0.2],
  happy: [0, 1, 0, 0, 0], tired: [0.35, 0, 0, 0.3, 0.2],
};

export async function loadCrowd() {
  const [glb, lods] = await Promise.all([file('roach.glb'), file('roach-lods.bin')]);
  const gltf = await new Promise((ok, no) => new GLTFLoader().parse(glb.slice().buffer, '', ok, no));
  return new Crowd(gltf, lods);
}

export class Crowd {
  constructor(gltf, lodBytes) {
    this.obj = new THREE.Group();
    const parts = {};
    gltf.scene.traverse((o) => { if (o.isSkinnedMesh) parts[o.name.replace('roach_', '')] = o; });
    this.bake(gltf, parts.skin);
    const buf = lodBytes.slice().buffer, hl = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)).trim()), all = new Uint32Array(buf, 4 + hl);
    const mats = makeRoachMaterials(); mats.lips = mats.skin.clone(); mats.lips.onBeforeCompile = mats.skin.onBeforeCompile;
    this.lod = [0, 1, 2].map((l) => {
      const inst = { n: 0, pos: iattr(4), tilt: iattr(3), anim: iattr(4), morph: iattr(4), meshes: [] };
      for (const [name, src] of Object.entries(parts)) {
        const [o, n] = l ? head[name][l - 1] : [0, 1]; if (!n) continue;
        const g = new THREE.InstancedBufferGeometry(), s = src.geometry;
        for (const a of ['position', 'normal', 'color', 'uv', 'skinIndex', 'skinWeight']) if (s.attributes[a]) g.setAttribute(a, s.attributes[a]);
        const hasMorph = !!s.morphAttributes.position; if (hasMorph) s.morphAttributes.position.forEach((a, i) => g.setAttribute('mph' + i, a));
        g.setIndex(l ? new THREE.BufferAttribute(all.slice(o, o + n), 1) : s.index);
        g.setAttribute('iPos', inst.pos); g.setAttribute('iTilt', inst.tilt); g.setAttribute('iAnim', inst.anim); g.setAttribute('iMorph', inst.morph); g.instanceCount = 0;
        const m = new THREE.Mesh(g, this.material(mats[name], hasMorph, l)); m.frustumCulled = false;
        m.receiveShadow = name === 'skin' || name === 'shell' || name === 'lips';
        if (name === 'membrane') m.renderOrder = 20; if (name === 'sweat') m.renderOrder = 22;
        inst.meshes.push(m); this.obj.add(m);
      }
      return inst;
    });
    // тень всем отбрасывает самая простая версия
    this.shade = { n: 0, pos: iattr(4), tilt: iattr(3), anim: iattr(4), morph: iattr(4), meshes: [] };
    const none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); none.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', 'vec4 mvPosition = vec4(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0);'); };
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); this.hook(depth, false);
    for (const name of ['skin', 'shell']) {
      const g = new THREE.InstancedBufferGeometry(), s = parts[name].geometry, [o, n] = head[name][1];
      for (const a of ['position', 'skinIndex', 'skinWeight']) g.setAttribute(a, s.attributes[a]);
      g.setIndex(new THREE.BufferAttribute(all.slice(o, o + n), 1)); g.setAttribute('iPos', this.shade.pos); g.setAttribute('iTilt', this.shade.tilt); g.setAttribute('iAnim', this.shade.anim); g.instanceCount = 0;
      const m = new THREE.Mesh(g, none); m.customDepthMaterial = depth; m.castShadow = true; m.frustumCulled = false; this.shade.meshes.push(m); this.obj.add(m);
    }
  }

  bake(gltf, skin) {
    const v = new RoachView(gltf), sk = skin.skeleton, nb = sk.bones.length, rows = [], M = new THREE.Matrix4(), P = new THREE.Matrix4();
    this.nb = nb; this.clip = {}; this.chest = sk.bones.findIndex((b) => b.name === 'shellTip'); this.top = skin.skeleton.boneInverses[this.chest].clone().invert();
    const snap = () => { const r = new Float32Array(nb * 12); v.obj.updateMatrixWorld(true); for (let i = 0; i < nb; i++) { M.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]).multiply(P.copy(skin.bindMatrix)); const e = M.elements; for (let k = 0; k < 3; k++) for (let c = 0; c < 4; c++) r[i * 12 + k * 4 + c] = e[c * 4 + k]; } return r; };
    for (const [name, [clip, face, loop, turns, wind]] of Object.entries(CLIPS)) {
      const L = v.act[clip].getClip().duration, n = Math.round(L * turns * FPS), ctx = { wind: 0, vx: 0, vy: 0, speed: wind, look: null };
      for (const k in v.act) v.act[k].stop(); v.cur = null; v.face = face; v.blink = 0; v.blinkT = 99;
      v.play(clip, 0, { once: !loop });
      const step = () => v.update(1 / FPS, ctx), pre = [], own = [], mix = loop ? Math.min(n >> 1, 24) : 0;
      if (loop) { const w = Math.ceil(2 / L / turns) * n - mix; for (let i = 0; i < w; i++) step(); for (let i = 0; i < mix; i++) { step(); pre.push(snap()); } }
      if (name === 'idle') v.blinkT = 1.3;
      for (let i = 0; i < n; i++) { step(); own.push(snap()); }
      // конец петли плавно переходит в её начало: усы и пот иначе дёргались бы
      for (let i = 0; i < mix; i++) { const a = own[n - mix + i], b = pre[i], k = (i + 1) / mix; for (let q = 0; q < a.length; q++) a[q] += (b[q] - a[q]) * k; }
      this.clip[name] = { at: rows.length, n, loop: !!loop, morph: MORPH[face], dur: n / FPS }; rows.push(...own);
    }
    const data = new Float32Array(rows.length * nb * 12); rows.forEach((r, i) => data.set(r, i * nb * 12)); this.data = data;
    this.tex = new THREE.DataTexture(data, nb * 3, rows.length, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
  }

  hook(mat, morph) {
    const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey?.() || '';
    mat.onBeforeCompile = (s, r) => {
      prev?.call(mat, s, r); s.uniforms.tBones = { value: this.tex };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 skinIndex, skinWeight, iPos, iAnim; attribute vec3 iTilt; ${morph ? 'attribute vec3 mph0, mph1, mph2, mph3; attribute vec4 iMorph;' : ''}
        uniform sampler2D tBones; varying float vGap; mat4 crowdM; mat3 crowdR;
        mat4 crowdBone(float id, float row) { int x = int(id + 0.5) * 3, y = int(row + 0.5);
          return transpose(mat4(texelFetch(tBones, ivec2(x, y), 0), texelFetch(tBones, ivec2(x + 1, y), 0), texelFetch(tBones, ivec2(x + 2, y), 0), vec4(0.0, 0.0, 0.0, 1.0))); }
        mat4 crowdPose(float row) { mat4 m = crowdBone(skinIndex.x, row) * skinWeight.x;
          if (skinWeight.y > 0.0) m += crowdBone(skinIndex.y, row) * skinWeight.y; if (skinWeight.z > 0.0) m += crowdBone(skinIndex.z, row) * skinWeight.z; if (skinWeight.w > 0.0) m += crowdBone(skinIndex.w, row) * skinWeight.w; return m; }
        void crowdInit() { crowdM = crowdPose(iAnim.x); if (iAnim.z > 0.001) crowdM = crowdM * (1.0 - iAnim.z) + crowdPose(iAnim.y) * iAnim.z;
          float c = cos(iPos.w), s = sin(iPos.w); crowdM = mat4(c * ${K}, 0.0, -s * ${K}, 0.0, 0.0, ${K}, 0.0, 0.0, s * ${K}, 0.0, c * ${K}, 0.0, iPos.xyz, 1.0) * crowdM;
          if (iTilt.z != 0.0) { vec3 k = vec3(iTilt.x, 0.0, iTilt.y), pv = iPos.xyz + vec3(0.0, 1.35 * ${K}, 0.0); float a = cos(iTilt.z), b = sin(iTilt.z), o = 1.0 - a; mat3 T = mat3(a + k.x * k.x * o, k.z * b, k.x * k.z * o, -k.z * b, a, k.x * b, k.x * k.z * o, -k.x * b, a + k.z * k.z * o); crowdM = mat4(vec4(T[0], 0.0), vec4(T[1], 0.0), vec4(T[2], 0.0), vec4(pv - T * pv - vec3(0.0, 0.55 * ${K} * abs(b), 0.0), 1.0)) * crowdM; }
          crowdR = mat3(crowdM); vGap = iAnim.w; }`)
        .replace('void main() {', 'void main() { crowdInit();')
        .replace('#include <skinnormal_vertex>', 'objectNormal = crowdR * objectNormal;')
        .replace('#include <skinning_vertex>', `${morph ? 'transformed += mph0 * iMorph.x + mph1 * iMorph.y + mph2 * iMorph.z + mph3 * iMorph.w;' : ''} transformed = (crowdM * vec4(transformed, 1.0)).xyz;`);
    };
    mat.customProgramCacheKey = () => 'crowd' + key + morph;
    return mat;
  }
  material(m, morph) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; return this.hook(c, morph); }

  begin() { for (const l of [...this.lod, this.shade]) l.n = 0; }
  /** r: { x, y, z, yaw, a: {name,t}, b: {name,t}, mix } */
  add(r, lod, shadow = true) {
    const A = this.clip[r.a.name], B = this.clip[r.b.name], fa = frame(A, r.a.t), fb = frame(B, r.b.t), k = r.mix, ma = A.morph, mb = B.morph;
    const put = (l) => { const i = l.n * 4; if (l.n >= MAX) return; l.n++;
      l.pos.array.set([r.x, r.y, r.z, r.yaw], i); l.tilt.array.set([r.tx || 0, r.tz || 0, r.ta || 0], i / 4 * 3); l.anim.array.set([fa, fb, k, ma[4] + (mb[4] - ma[4]) * k], i); for (let q = 0; q < 4; q++) l.morph.array[i + q] = ma[q] + (mb[q] - ma[q]) * k; };
    if (lod >= 0) put(this.lod[lod]); if (shadow) put(this.shade);
  }
  end(cam, sunDir, sun) {
    for (const l of [...this.lod, this.shade]) { l.pos.needsUpdate = l.tilt.needsUpdate = l.anim.needsUpdate = l.morph.needsUpdate = true; for (const m of l.meshes) { m.geometry.instanceCount = l.n; m.visible = l.n > 0; } }
    const vi = cam.matrixWorldInverse; roachU.uSunV.value.copy(sunDir).transformDirection(vi); roachU.uUpV.value.set(0, 1, 0).transformDirection(vi); roachU.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  }
  /** Точка на спине, где сидит бомба. */
  back(r, out) {
    const o = (frame(this.clip[r.a.name], r.a.t) * this.nb + this.chest) * 12, d = this.data, x = 0, y = 1.6, z = -0.5;
    out.set(d[o] * x + d[o + 1] * y + d[o + 2] * z + d[o + 3], d[o + 4] * x + d[o + 5] * y + d[o + 6] * z + d[o + 7], d[o + 8] * x + d[o + 9] * y + d[o + 10] * z + d[o + 11]);
    out.applyAxisAngle(UP, r.yaw).multiplyScalar(CFG.SIZE); if (r.ta) { out.y -= 1.35 * CFG.SIZE; out.applyAxisAngle(AX.set(r.tx, 0, r.tz), r.ta); out.y += 1.35 * CFG.SIZE - 0.55 * CFG.SIZE * Math.abs(Math.sin(r.ta)); } return out.add({ x: r.x, y: r.y, z: r.z });
  }
}
const UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3();
const iattr = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
const frame = (c, t) => { const f = Math.floor(t * FPS); return c.at + (c.loop ? ((f % c.n) + c.n) % c.n : Math.max(0, Math.min(c.n - 1, f))); };
