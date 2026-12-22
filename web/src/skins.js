// «Это не мяч»: апельсин, ёж, диско-шар, яйцо, планета, цыплёнок.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch } from './roach_mat.js';
import { R } from './ball.js';
import { bakePeel, sticker } from './peel.js';

const CELL = `
  vec3 h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  vec4 cells(vec3 x){ vec3 i = floor(x), f = fract(x); float a = 9.0, b = 9.0; vec2 id = vec2(0.0);
    for (int X = -1; X <= 1; X++) for (int Y = -1; Y <= 1; Y++) for (int Z = -1; Z <= 1; Z++) { vec3 g = vec3(X, Y, Z), o = h3(i + g); float d = length(g + o - f); if (d < a) { b = a; a = d; id = o.xy; } else if (d < b) b = d; }
    return vec4(a, b, id); }
  vec3 bumpN(vec3 n, vec3 vp, float H){ vec3 sx = dFdx(-vp), sy = dFdy(-vp), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); return normalize(abs(det) * n - sign(det) * (dFdx(H) * r1 + dFdy(H) * r2)); }`;
const LUMPS = `
  vec4 lumps(vec3 d, float f, float rad){ vec3 q = d * f, c0 = floor(q), G = vec3(0.0); float H = 0.0;
    for (int X = -1; X <= 1; X++) for (int Y = -1; Y <= 1; Y++) for (int Z = -1; Z <= 1; Z++) { vec3 c = c0 + vec3(X, Y, Z), o = h3(c) + c - q; float k = rad * (0.8 + 0.5 * h3(c + 7.0).x), e = exp(-dot(o, o) / (k * k)); H += e; G += 2.0 * e * o / (k * k); } return vec4(G, H); }`;
const WRAP = (c, k) => `reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * (clamp((ndl + 0.5) / 1.5, 0.0, 1.0) - clamp(ndl, 0.0, 1.0)) * ${c} * ${k}; float fr = pow(1.0 - ndv, 3.0);`;

export class Skins {
  constructor(ball, geo, noise, renderer, res) {
    const peel = bakePeel(renderer, res);
    this.ball = ball; this.root = new THREE.Group(); this.solid = new THREE.Group(); this.deco = new THREE.Group(); this.front = new THREE.Group(); this.root.add(this.solid, this.deco, this.front);
    const U = this.U = { uCrack: { value: 0 }, uFeltC: { value: ball.u.uFelt.value }, uO2V: { value: new THREE.Matrix3() }, uBeat: { value: 0 }, uHeat: { value: 0 }, uNz: { value: noise }, uPeelN: { value: peel.n }, uPeelC: { value: peel.c }, uStick: { value: sticker(8) } };
    const decl = 'uniform float uCrack, uBeat, uHeat; uniform samplerCube uFeltC; uniform mat3 uO2V;' + CELL;
    const mk = (o, p) => { const m = patch(new THREE.MeshStandardMaterial(o), { fs: decl, ...p }), f = m.onBeforeCompile; m.onBeforeCompile = (s) => { f(s); Object.assign(s.uniforms, U); }; return m; };
    this.mat = {
      orange: mk({ roughness: 0.36, envMapIntensity: 0.34 }, {
        fs: decl + `uniform samplerCube uPeelN, uPeelC; uniform sampler2D uStick;
          vec4 stick(vec3 d){ vec3 s1 = normalize(vec3(0.42, 0.62, -0.66)), s2 = normalize(vec3(-0.30, -0.80, 0.52)); vec3 s = dot(d, s1) > dot(d, s2) ? s1 : s2; vec3 t = normalize(cross(vec3(0.3, 0.2, 1.0), s)), b = cross(s, t); vec2 p = vec2(dot(d, t), dot(d, b)) / vec2(0.52, 0.39) + 0.5; return texture2D(uStick, clamp(p, 0.0, 1.0)) * step(0.5, dot(d, s)); }`,
        color: `vec3 d = normalize(vBind); vec4 pn = textureCube(uPeelN, d), pc = textureCube(uPeelC, d), sk = stick(d); float pit = pn.a * (1.0 - 0.75 * sk.a); vec3 c = pc.rgb * pc.rgb;
          c = mix(c, c * vec3(0.74, 0.50, 0.38), pit * 0.70); c = mix(c, sk.rgb * 0.82, sk.a); diffuseColor.rgb = c;`,
        normal: 'vec3 pg = (pn.xyz - 0.5) * 2.0 * (1.0 - 0.60 * sk.a); normal = normalize(uO2V * normalize(d - pg));', rough: 'roughnessFactor = mix(pc.a + 0.18 * pit, 0.30, sk.a);',
        light: WRAP('vec3(1.0, 0.42, 0.06)', '0.75') + `reflectedLight.directDiffuse *= 1.0 - 0.32 * pit; reflectedLight.directSpecular *= vec3(0.74, 0.60, 0.40) * (1.0 - 0.7 * pit); reflectedLight.indirectSpecular *= vec3(1.0, 0.84, 0.60); reflectedLight.indirectSpecular *= 1.0 - 0.7 * pit;
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.45, 0.10) * fr * 0.35; reflectedLight.directSpecular += vec3(1.0, 0.62, 0.25) * fr * smoothstep(-0.2, 0.7, up) * 0.16;` }),
      disco: mk({ roughness: 0.07, metalness: 1.0, envMapIntensity: 0.42 }, {
        color: `vec3 d = normalize(vBind); const float N = 26.0; float la = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5; float r = floor(la * N); float lc = ((r + 0.5) / N - 0.5) * 3.14159265; float cn = max(3.0, floor(cos(lc) * 2.0 * N + 0.5));
          float lo = atan(d.z, d.x) / 6.2831853 + 0.5; float q = floor(lo * cn); float lq = ((q + 0.5) / cn - 0.5) * 6.2831853; vec3 tc = vec3(cos(lc) * cos(lq), sin(lc), cos(lc) * sin(lq)); vec3 jr = h3(vec3(r, q, 1.0));
          vec2 fe = abs(fract(vec2(la * N, lo * cn)) - 0.5); float gap = smoothstep(0.455, 0.485, max(fe.x, fe.y)); diffuseColor.rgb = mix(vec3(0.92, 0.94, 1.0) * (0.8 + 0.2 * jr.x), vec3(0.03), gap);`,
        normal: 'normal = normalize(mix(uO2V * normalize(tc + (jr - 0.5) * 0.10), normal, gap));', rough: 'roughnessFactor = mix(0.06, 0.8, gap);',
        light: `vec3 rr = reflect(-normalize(vViewPosition), normal); vec3 add = vec3(0.0);
          for (int i = 0; i < 7; i++) { float a = float(i) * 0.9 + uTime * (0.35 + 0.13 * float(i)); vec3 L = normalize(vec3(cos(a), 0.55 + 0.5 * sin(a * 1.7), 0.35 + 0.6 * sin(a))); vec3 k = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + float(i) * 1.9); add += k * k * (pow(max(dot(rr, L), 0.0), 22.0) * 1.1 + pow(max(dot(rr, L), 0.0), 220.0) * 5.0); }
          float fr = 0.0; reflectedLight.indirectDiffuse += vec3(0.10, 0.05, 0.22) * (1.0 - gap) * (0.6 + 0.6 * jr.y); reflectedLight.directSpecular += add * (1.0 - gap) * (0.7 + 0.6 * uBeat);` }),
      egg: mk({ roughness: 0.55, envMapIntensity: 0.6 }, {
        color: `vec3 d = normalize(vBind); float sp = smoothstep(0.16, 0.10, cells(d * 9.0).x) * step(0.55, vnoise(d * 4.0)) + smoothstep(0.2, 0.12, cells(d * 21.0).x) * 0.6 * step(0.5, vnoise(d * 5.0 + 9.0));
          vec4 k = cells(d * 2.6 + (vnoise(d * 7.0) - 0.5) * 0.5); vec4 k2 = cells(d * 6.0 + 3.0); float on = smoothstep(uCrack + 0.02, uCrack - 0.10, vnoise(d * 1.7 + 5.0) * 0.95 + 0.02); float cr = max(smoothstep(0.055, 0.015, k.y - k.x), smoothstep(0.05, 0.015, k2.y - k2.x) * step(0.35, uCrack) * 0.9) * on;
          vec3 c = mix(vec3(0.86, 0.70, 0.50), vec3(0.95, 0.84, 0.68), vnoise(d * 3.0)); c = mix(c, vec3(0.42, 0.22, 0.10), clamp(sp, 0.0, 1.0) * 0.8); c = mix(c, vec3(0.05, 0.025, 0.015), cr); diffuseColor.rgb = c;`,
        normal: 'normal = bumpN(normal, vViewPosition, -cr * 0.03 + vnoise(d * 60.0) * 0.003);', light: WRAP('vec3(1.0, 0.7, 0.45)', '0.6') + 'reflectedLight.indirectDiffuse += vec3(1.0, 0.55, 0.05) * cr * uCrack * 0.9;' }),
      planet: mk({ roughness: 0.9, envMapIntensity: 0.4 }, {
        color: `vec3 d = normalize(vBind); float H = vnoise(d * 5.0) * 0.10 + vnoise(d * 14.0) * 0.05 + vnoise(d * 32.0) * 0.012, sh = 0.0;
          for (int i = 0; i < 3; i++) { float f = i == 0 ? 2.8 : i == 1 ? 5.6 : 10.0; vec4 c4 = cells(d * f + float(i) * 7.0); float r = c4.x / (0.20 + 0.22 * c4.z); float b = smoothstep(1.0, 0.75, r), rim = exp(-pow((r - 1.02) / 0.16, 2.0)); H += (rim * 0.5 - b * 0.55) * 0.5 / f; sh += b * (0.4 - 0.1 * float(i)); }
          float sd = textureCube(uFeltC, d).b * 0.3; float road = smoothstep(0.062, 0.052, sd);
          vec3 c = mix(vec3(0.19, 0.24, 0.05), vec3(0.46, 0.50, 0.14), vnoise(d * 4.0 + 2.0) * 0.6 + vnoise(d * 17.0) * 0.4); c *= 1.0 - 0.45 * clamp(sh, 0.0, 1.0); c = mix(c, vec3(0.70, 0.70, 0.74), road); H *= 1.0 - road * 0.9;
          diffuseColor.rgb = c;`,
        normal: 'normal = bumpN(normal, vViewPosition, H * 1.3);', light: `float fr = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0); reflectedLight.directDiffuse *= 1.0 - 0.75 * uHeat; reflectedLight.indirectDiffuse *= 1.0 - 0.75 * uHeat; reflectedLight.directSpecular += vec3(0.25, 0.55, 1.0) * fr * (0.35 + 0.65 * clamp(ndl + 0.5, 0.0, 1.0)) * 0.9;
          float ln = smoothstep(0.008, 0.004, sd) * step(0.5, fract(atan(d.y, d.x) * 9.0)); reflectedLight.indirectDiffuse += vec3(1.0, 0.75, 0.25) * ln * 1.4; reflectedLight.indirectDiffuse += vec3(1.5, 0.22, 0.01) * uHeat * (0.25 + fr * 2.0 + smoothstep(0.55, 0.8, vnoise(d * 6.0 + vec3(0.0, uTime * 3.0, 0.0))));` }),
      toon: mk({ roughness: 1.0, envMapIntensity: 0.2 }, { color: `vec3 d = normalize(vBind); float sd = textureCube(uFeltC, d).b * 0.3; vec3 q = floor(d * 9.0); float ck = mod(q.x + q.y + q.z, 2.0); diffuseColor.rgb = mix(mix(vec3(0.22, 0.55, 0.01), vec3(0.42, 0.78, 0.03), ck), vec3(1.0), smoothstep(0.075, 0.065, sd)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.12, 0.02), smoothstep(0.016, 0.008, abs(sd - 0.078)));`, light: WRAP('vec3(1.0)', '0.5') }),
      globe: mk({ roughness: 0.28, envMapIntensity: 0.9 }, { color: `vec3 d = normalize(vBind); float l = vnoise(d * 2.4 + 1.0) * 0.5 + vnoise(d * 5.0) * 0.3 + vnoise(d * 11.0) * 0.2; float land = smoothstep(0.515, 0.53, l); vec3 c = mix(vec3(0.03, 0.22, 0.62), vec3(0.06, 0.36, 0.80), smoothstep(0.35, 0.5, l)); vec3 k = mix(mix(vec3(0.16, 0.50, 0.08), vec3(0.75, 0.55, 0.12), step(0.5, vnoise(d * 3.1 + 7.0))), vec3(0.70, 0.18, 0.08), step(0.62, vnoise(d * 3.6 + 20.0))); c = mix(c, k, land); c = mix(c, vec3(0.9), smoothstep(0.82, 0.86, abs(d.y) + l * 0.1));
          float la = asin(clamp(d.y, -1.0, 1.0)) * 6.0, lo = atan(d.z, d.x) * 6.0; vec2 gl = abs(fract(vec2(la, lo) / 1.5708) - 0.5), gw = fwidth(vec2(la, lo) / 1.5708); float ln = max(smoothstep(0.5 - gw.x * 1.5 - 0.012, 0.5, gl.x), smoothstep(0.5 - min(gw.y, 0.1) * 1.5 - 0.012, 0.5, gl.y)); diffuseColor.rgb = mix(c, vec3(0.95), ln * 0.55);`, normal: 'normal = bumpN(normal, vViewPosition, land * (0.05 + 0.05 * vnoise(d * 12.0)));', light: WRAP('vec3(1.0)', '0.5') + 'reflectedLight.directSpecular += vec3(0.4, 0.7, 1.0) * fr * 0.4;' }),
      meatball: mk({ roughness: 0.5, envMapIntensity: 0.6 }, { fs: decl + LUMPS, color: `vec3 d = normalize(vBind); vec4 l1 = lumps(d, 11.0, 0.52), l2 = lumps(d + 3.0, 27.0, 0.50); float hh = l1.w * 0.7 + l2.w * 0.3; vec3 c = mix(vec3(0.085, 0.024, 0.008), vec3(0.40, 0.155, 0.052), smoothstep(0.25, 1.15, hh)); c = mix(c, vec3(0.055, 0.016, 0.006), smoothstep(0.52, 0.72, vnoise(d * 3.0)) * 0.65);
          vec4 h = cells(d * 24.0 + 5.0), o = cells(d * 17.0 + 9.0); float gr = smoothstep(0.25, 0.20, h.x + 0.10 * vnoise(d * 90.0)) * step(0.70, h.z), on = smoothstep(0.23, 0.18, o.x) * step(0.78, o.w); c = mix(c, mix(vec3(0.05, 0.22, 0.015), vec3(0.16, 0.42, 0.05), h.w), gr); c = mix(c, vec3(0.80, 0.62, 0.34), on); diffuseColor.rgb = c;`,
        normal: 'vec3 pg = (l1.xyz * 0.20 + l2.xyz * 0.15) * (1.0 - 0.6 * max(gr, on)); pg -= d * dot(pg, d); normal = normalize(uO2V * normalize(d - pg));', rough: 'roughnessFactor = 0.26 + 0.35 * vnoise(d * 22.0);', light: WRAP('vec3(1.0, 0.45, 0.2)', '0.6') + 'float cv = smoothstep(0.1, 0.8, hh); reflectedLight.directDiffuse *= 0.45 + 0.55 * cv; reflectedLight.directSpecular *= cv; reflectedLight.indirectSpecular *= cv; reflectedLight.directSpecular += vec3(1.0, 0.6, 0.3) * fr * smoothstep(-0.2, 0.7, up) * 0.12;' }),
      hedgehog: mk({ roughness: 0.9 }, { color: 'vec3 d = normalize(vBind); diffuseColor.rgb = mix(vec3(0.10, 0.045, 0.018), vec3(0.24, 0.13, 0.06), vnoise(d * 30.0));', light: WRAP('vec3(1.0, 0.6, 0.3)', '0.5') }),
    };
    this.sphere = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 80), this.mat.orange); this.sphere.receiveShadow = true; this.sphere.frustumCulled = false; this.solid.add(this.sphere);
    this.pm = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 0.7 }), { light: WRAP('vec3(1.0, 0.55, 0.25)', '0.6') + 'reflectedLight.directSpecular += uRimC * fr * smoothstep(-0.3, 0.8, up) * 0.4 * bakedAO;' });
    this.sets = { hedgehog: this.makeQuills(geo), planet: this.makeTown(), chick: this.makeChick(geo) };
    for (const k in this.sets) { this.sets[k].visible = false; (k === 'chick' ? this.front : this.deco).add(this.sets[k]); }
    this.set('tennis');
  }

  /** Поставить объект на поверхность: al — вдоль вращения, phi — вбок. */
  put(o, al, phi, h = 0, yaw = 0) { o.quaternion.setFromEuler(new THREE.Euler(al, 0, 0)).multiply(_q.setFromAxisAngle(_z, -phi)); o.position.set(0, R + h, 0).applyQuaternion(o.quaternion); if (yaw) o.quaternion.multiply(_q.setFromAxisAngle(_y, yaw)); return o; }

  makeQuills(geo) {
    const g = new THREE.Group(), c = new THREE.ConeGeometry(0.055, 1, 5, 4); c.translate(0, 0.5, 0); const n = c.attributes.position.count, col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const y = c.attributes.position.getY(i), k = y < 0.3 ? [0.16, 0.07, 0.03] : y < 0.7 ? [0.72, 0.52, 0.32] : y < 0.9 ? [0.10, 0.045, 0.02] : [0.95, 0.85, 0.68]; col.set([...k, 1], i * 4); } c.setAttribute('color', new THREE.BufferAttribute(col, 4)); this.quillGeo = c;
    const N = 4200, m = new THREE.InstancedMesh(c, this.pm, N), o = new THREE.Object3D(); m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false;
    for (let i = 0; i < N; i++) { const x = 1 - 2 * (i + 0.5) / N, a = i * 2.39996323, ph = Math.asin(x), lane = THREE.MathUtils.smoothstep(Math.abs(ph), 0.60, 0.74), r = Math.sin(i * 91.7) * 0.5 + 0.5, r2 = Math.sin(i * 47.3) * 0.5 + 0.5;
      this.put(o, a, ph, -0.06); o.rotateX(0.55 + (1 - lane) * 0.72 + (r - 0.5) * 0.3); o.rotateZ((r2 - 0.5) * 0.7); const L = (0.62 + 0.75 * lane) * (0.75 + 0.5 * r); o.scale.set(1.0 + lane * 0.2, L, 1.0 + lane * 0.2); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
    g.add(m); for (const [al, ph] of [[1.4, 0.68], [4.4, -0.68]]) { const f = new THREE.Mesh(geo.hedge, this.pm); f.castShadow = true; this.put(f, al, ph, -0.1); f.rotateZ(Math.sign(ph) * 0.62); f.rotateX(-0.18); f.scale.setScalar(1.05); g.add(f); this.hf = f; }
    return g;
  }

  /** На планете живут крошечные теннисисты. */
  makeTown() {
    const g = new THREE.Group(), C = (ge, hex) => { const c = new THREE.Color(hex), n = ge.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, 1], i * 4); ge.setAttribute('color', new THREE.BufferAttribute(a, 4)); return ge.index ? ge.toNonIndexed() : ge; };
    const box = (w, h, d, x, y, z, c) => C(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), cap = (r, l, x, y, z, c) => C(new THREE.CapsuleGeometry(r, l, 3, 8).translate(x, y, z), c), cone = (r, h, x, y, z, c, n = 4) => C(new THREE.ConeGeometry(r, h, n).rotateY(n === 4 ? Math.PI / 4 : 0).translate(x, y, z), c);
    const court = mergeGeometries([box(1.3, 0.06, 2.3, 0, 0, 0, '#2a63c8'), box(1.16, 0.07, 0.03, 0, 0.005, 1.05, '#fff'), box(1.16, 0.07, 0.03, 0, 0.005, -1.05, '#fff'), box(0.03, 0.07, 2.1, 0.57, 0.005, 0, '#fff'), box(0.03, 0.07, 2.1, -0.57, 0.005, 0, '#fff'), box(1.3, 0.16, 0.03, 0, 0.1, 0, '#eef')]);
    const man = (c) => mergeGeometries([cap(0.075, 0.12, 0, 0.27, 0, c), C(new THREE.SphereGeometry(0.075, 10, 8).translate(0, 0.46, 0), '#e8b088'), cap(0.026, 0.12, 0.04, 0.1, 0, '#e8b088'), cap(0.026, 0.12, -0.04, 0.1, 0, '#e8b088'), C(new THREE.TorusGeometry(0.07, 0.015, 5, 12).translate(0.17, 0.42, 0), '#e33')]);
    const house = (c) => mergeGeometries([box(0.5, 0.42, 0.45, 0, 0.2, 0, c), cone(0.44, 0.32, 0, 0.56, 0, '#c0392b'), box(0.12, 0.2, 0.02, 0, 0.12, 0.23, '#5a3413'), box(0.1, 0.1, 0.02, 0.15, 0.27, 0.23, '#ffe27a')]), tree = mergeGeometries([cap(0.04, 0.2, 0, 0.12, 0, '#7a4a22'), cone(0.2, 0.5, 0, 0.5, 0, '#2f8f3a', 8)]), flag = mergeGeometries([cap(0.02, 0.7, 0, 0.35, 0, '#ddd'), box(0.3, 0.18, 0.02, 0.16, 0.62, 0, '#ff5a1f')]);
    this.men = []; const add = (ge, al, ph, s = 1, yaw = 0) => { const m = new THREE.Mesh(ge, this.pm); m.castShadow = true; this.put(m, al, ph, 0, yaw); m.scale.setScalar(s); g.add(m); return m; };
    for (let i = 0; i < 4; i++) { const al = i * 1.57 + 0.3, s = i % 2 ? 1 : -1, ph = s * 0.86; add(court, al, ph, 0.95, s * 0.2); for (const k of [1, -1]) { const m = add(man(k > 0 ? '#ffb200' : '#ffffff'), al + k * 0.19, ph, 1); this.men.push([m, al + k * 0.19, ph, i + k]); }
      add(house(i % 2 ? '#f4e3c0' : '#bfe3f4'), al + 0.75, s * 0.83, 0.95, s); add(tree, al + 0.6, s * 0.78, 1.1); add(tree, al + 0.95, s * 0.9, 0.9); add(tree, al + 0.5, -s * 0.8, 1.2); add(flag, al + 0.42, s * 0.74, 1); add(house('#ffd0c0'), al + 0.2, -s * 0.9, 0.9, -s); }
    return g;
  }

  makeChick(geo) {
    const g = new THREE.Group(), h = this.head = new THREE.Mesh(geo.chick, this.pm); h.castShadow = true; h.position.set(0, 2.1, 4.75); h.scale.setScalar(0.80); g.add(h);
    this.wings = [1, -1].map((s) => { const w = new THREE.Mesh(geo.chickWing, this.pm), p = new THREE.Group(); p.position.set(s * 4.25, 1.4, 0.8); w.scale.setScalar(1.5); p.add(w); g.add(p); return p; }); return g;
  }

  set(n) {
    this.name = n; const fur = n === 'tennis' || n === 'chick'; this.ball.group.visible = fur; if (fur) this.ball.palette(n); this.solid.visible = !fur && n !== 'none'; if (this.mat[n]) this.sphere.material = this.mat[n];
    for (const k in this.sets) this.sets[k].visible = k === n; this.U.uCrack.value = 0; this.U.uHeat.value = 0;
  }

  update(dt, t, frameQ, view, sq) {
    const b = this.ball, s = 1 / Math.sqrt(sq); this.root.scale.set(s, sq, s); this.sphere.quaternion.copy(b.q); this.deco.quaternion.copy(frameQ).multiply(_q.setFromAxisAngle(_x, b.spin || 0)); this.front.quaternion.copy(frameQ);
    if (this.name === 'disco' || this.name === 'orange' || this.name === 'meatball') this.U.uO2V.value.setFromMatrix4(_m.makeRotationFromQuaternion(b.q).premultiply(view));
    if (this.name === 'planet') for (const [m, al, ph, k] of this.men) this.put(m, al, ph + Math.sin(t * 2.3 + k) * 0.05, Math.abs(Math.sin(t * 6 + k)) * 0.12);
    if (this.name === 'chick') { this.head.rotation.set(Math.sin(t * 5.2) * 0.10 - 0.05, Math.sin(t * 1.3) * 0.22, Math.sin(t * 3.8) * 0.16); this.head.position.y = 2.1 + Math.abs(Math.sin(t * 3.8)) * 0.22; this.wings.forEach((w, i) => { const m = i ? -1 : 1; w.rotation.z = m * (0.35 + Math.abs(Math.sin(t * 7.6)) * 0.7); }); }
  }
}
const _q = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1), _m = new THREE.Matrix4();
