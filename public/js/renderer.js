import * as S from './shaders.js';
import { program, tex, target, packedMesh, gridMesh, F } from './gl.js';
import { WS, HN } from './world.js';
import { m4mul, m4inv, persp, viewFrom, lookBasis, add, sub, mul, mad, dot, len, norm, clamp, pnoise, rngFrom } from './math.js';
export const QUALITY = {
  low: {
    h: 480,
    div: 3,
    vst: 6,
    sh: 768,
    shn: 3,
    cs: 4,
    leaves: [16000, 5000],
    lgrid: [3, 4],
    mb: 5,
    far: 19,
    dust: 450,
    flakes: 3000,
    alt: 1,
  },
  mid: {
    h: 600,
    div: 2,
    vst: 7,
    sh: 1024,
    shn: 4,
    cs: 6,
    leaves: [34000, 12000],
    lgrid: [4, 5],
    mb: 6,
    far: 22,
    dust: 900,
    flakes: 6000,
    alt: 1,
  },
  high: {
    h: 720,
    div: 2,
    vst: 10,
    sh: 1536,
    shn: 6,
    cs: 9,
    leaves: [72000, 26000],
    lgrid: [4, 6],
    mb: 8,
    far: 26,
    dust: 1500,
    flakes: 9000,
    alt: 0,
  },
  ultra: {
    h: 900,
    div: 2,
    vst: 14,
    sh: 2048,
    shn: 8,
    cs: 12,
    leaves: [120000, 44000],
    lgrid: [5, 7],
    mb: 10,
    far: 30,
    dust: 2200,
    flakes: 12000,
    alt: 0,
  },
};
const NL = 4,
  NB = 4,
  NP = 24; // torches, small lamps, puffs of breath
export class Renderer {
  constructor(gl, assets, world, q) {
    this.gl = gl;
    this.A = assets;
    this.W = world;
    this.frame = 0;
    this.look = { sig: 0.15, fogVar: 0.85, noise: 1, dist: 0.22, mb: 0.55, bloom: 0.1, codec: 1, blend: 0.1 };
    const T = assets.tex;
    this.ht = tex(gl, HN, HN, 'rgba16f', 'LINEAR', half(world.data), 'REPEAT');
    this.n3 = noise3(gl);
    this.empty = gl.createVertexArray();
    this.trk = target(gl, assets.small ? 2048 : 4096, assets.small ? 2048 : 4096, ['rgba8'], 'LINEAR');
    gl.bindTexture(gl.TEXTURE_2D, this.trk.tx);
    for (const w of ['S', 'T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_WRAP_' + w], gl.REPEAT);
    this.trk.bind();
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.prints = [];
    this.snow = [0, 0, 0, 0];
    this.inst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, 4096 * 32, gl.DYNAMIC_DRAW);
    this.scratch = new Float32Array(4096 * 8);
    this.models = {};
    for (const k in assets.models.json) {
      this.models[k] = {};
      for (const p in assets.models.json[k]) this.models[k][p] = packedMesh(gl, assets.models.bin, assets.models.json[k][p], this.inst);
    }
    this.people = {};
    for (const k in assets.people.json) {
      this.people[k] = {};
      const P = assets.people.json[k].parts;
      for (const p in P) this.people[k][p] = packedMesh(gl, assets.people.bin, P[p]);
    }
    this.torch = torchMesh(gl, this.inst);
    const bark = (t, tint, nb, moss, bury = 0) => ({
      kind: 'BARK',
      uA: T[t + '_col'],
      uB: T[t + '_nrm'],
      uA2: T.litter_col,
      uB2: T.litter_nrm,
      uCol: [...tint, 1],
      uPar: [nb, moss, 0, bury],
    });
    const solid = (k) =>
      k.startsWith('oak')
        ? bark('oak', [0.5, 0.45, 0.4], 1.35, -0.1, 0.05)
        : k.startsWith('pine')
          ? bark('pine', [0.55, 0.5, 0.46], 1.2, -0.16, 0.05)
          : k.startsWith('birch')
            ? bark('birch', [0.66, 0.65, 0.61], 1, -0.2, 0.05)
            : k.startsWith('rock')
              ? bark('rock', [0.62, 0.62, 0.6], 1.2, 0.07)
              : k.startsWith('log') || k.startsWith('stump')
                ? { ...bark('oak', [0.66, 0.58, 0.5], 1.45, 0.03), uA2: T.litter_col, uPar: [1.45, 0.03, 0.56, 0] }
                : k.startsWith('deb')
                  ? bark('oak', [0.5, 0.46, 0.42], 1, 0.0)
                  : /^(bat|cone|ball|pole)/.test(k)
                    ? { kind: 'PLAIN', uCol: [1, 1, 1, 1], uPar: [k === 'bat' ? 0.35 : 0.8, 0, 0, 0] }
                    : /^(grass|fern)/.test(k)
                      ? { kind: 'PLAIN', uCol: [1, 1, 1, 1], uPar: [0, 0, 0, 0] }
                      : bark('oak', [0.62, 0.6, 0.58], 0.8, -0.1);
    // scans: uPar = how deep the litter climbs, material id (1 = leaf), translucency
    const scan = (k) => {
      const t = k.replace(/\d+$/, ''),
        fern = t === 's_fern',
        item = /^s_(crate|radio|therm|pit)/.test(k);
      return {
        kind: 'SCAN',
        uA: T[t + '_col'],
        uB: T[t + '_nrm'],
        uA2: T.litter_col,
        uB2: T.litter_nrm,
        uCol: fern
          ? [0.75, 0.46, 0.45, 1]
          : t === 's_rock'
            ? [0.42, 0.45, 0.58, 1]
            : t === 's_stump'
              ? [0.72, 0.7, 0.72, 1]
              : item
                ? [0.8, 0.8, 0.8, 1]
                : [0.68, 0.68, 0.7, 1],
        uPar: fern ? [0, 1, 0.45, 0] : [t === 's_stump' ? 1 : t === 's_rock' ? 0.6 : item ? 0.02 : 0.25, 0, 0, item ? 1 : 0],
      };
    };
    const leaf = (k) =>
      k.startsWith('spruce')
        ? { kind: 'CARD', uA: T.spruce_col, uB: T.spruce_nrm, uCol: [0.75, 0.8, 0.75, 1], uPar: [1, 0.5, 0, 0] }
        : { kind: 'CARD', uA: T.leaf_col, uB: T.leaf_nrm, uCol: [0.85, 0.78, 0.7, 1], uPar: [1, 0.8, 0, 0] };
    this.props = Object.entries(world.props).map(([k, list]) => {
      const lod = !!this.models[k + '_l0'],
        b = lod ? k + '_l0' : k,
        m = this.models[b];
      let r = 0;
      for (const p of Object.values(m))
        r = Math.max(
          r,
          Math.hypot(Math.max(Math.abs(p.lo[0]), Math.abs(p.lo[0] + p.ext[0])), Math.max(Math.abs(p.lo[2]), Math.abs(p.lo[2] + p.ext[2]))),
        );
      const small = /^(grass|deb|rock1|rock3|s_bark|s_branch|bat|cone|ball|s_therm)/.test(k);
      return {
        k,
        list,
        lod,
        hi: m,
        lo: lod ? this.models[k + '_l1'] : m,
        r,
        small,
        max: k.startsWith('grass') ? 13 : small ? 15 : 99,
        shMax: k.startsWith('grass') ? 6 : small ? 7 : 18,
        solid: k.startsWith('s_') ? scan(k) : solid(k),
        leaf: leaf(k),
      };
    });
    this.ground = terrainMesh(gl);
    this.sc = {};
    this.P = {};
    this.setQuality(q);
  }
  setQuality(name) {
    this.qn = name;
    const q = (this.q = { ...QUALITY[name] }),
      gl = this.gl,
      D = `#define NL ${NL}\n#define NB ${NB}\n#define NP ${NP}\n#define VDIV ${q.div}\n#define VST ${q.vst}\n#define SHN ${q.shn}\n#define CSN ${q.cs}\n#define MBN ${q.mb}\n#define BLEND ${this.look.blend.toFixed(3)}\n`;
    const P = (this.P = {}),
      mk = (n, v, f, d = '') => (P[n] = program(gl, v, f, D + d));
    for (const k of ['TERRAIN', 'LEAVES', 'BARK', 'SCAN', 'CARD', 'PLAIN', 'TORCH']) {
      mk(k, S.geoVS, S.geoFS, `#define ${k}\n`);
      mk('D' + k, S.geoVS, S.geoFS, `#define ${k}\n#define DEPTH\n`);
    }
    for (const k of ['CLOTH', 'VEST', 'SKINM', 'HAIR']) mk(k, S.geoVS, S.geoFS, `#define SKIN\n#define ${k}\n`);
    mk('DSKIN', S.geoVS, S.geoFS, '#define SKIN\n#define DEPTH\n');
    for (const k of ['VEST', 'HAIR']) mk('D' + k, S.geoVS, S.geoFS, `#define SKIN\n#define ${k}\n#define DEPTH\n`);
    for (const [n, f] of Object.entries({
      light: S.lightFS,
      fog: S.fogFS,
      comp: S.compFS,
      taa: S.taaFS,
      down: S.downFS,
      up: S.upFS,
      exp: S.expFS,
      cam: S.camFS,
      codec: S.codecFS,
    }))
      mk(n, S.fsVS, f);
    mk('pt', S.ptVS, S.ptFS);
    mk('st', S.stVS, S.stFS);
    mk('fi', S.fiVS, S.fiFS);
    if (this.shT) gl.deleteTexture(this.shT);
    this.shT = gl.createTexture();
    const A = gl.TEXTURE_2D_ARRAY;
    gl.bindTexture(A, this.shT);
    gl.texStorage3D(A, 1, gl.DEPTH_COMPONENT24, q.sh, q.sh, NL);
    for (const [k, v] of [
      ['MIN_FILTER', 'LINEAR'],
      ['MAG_FILTER', 'LINEAR'],
      ['WRAP_S', 'CLAMP_TO_EDGE'],
      ['WRAP_T', 'CLAMP_TO_EDGE'],
      ['COMPARE_MODE', 'COMPARE_REF_TO_TEXTURE'],
      ['COMPARE_FUNC', 'LEQUAL'],
    ])
      gl.texParameteri(A, gl['TEXTURE_' + k], gl[v]);
    this.shF = Array.from({ length: NL }, (_, i) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shT, 0, i);
      gl.drawBuffers([gl.NONE]);
      return f;
    });
    this.leafMesh = leafGrid(gl, ...q.lgrid);
    this.leafFar = leafGrid(gl, ...(q.alt ? [2, 3] : [3, 4]));
    this.LM = new Float32Array(NL * 16);
    this.size = null;
    this.reset = 1;
  }
  resize(ow, oh, k = 1) {
    // ow/oh: output pixels, k: dynamic resolution
    const asp = ow / oh,
      s = Math.min(this.q.h, Math.min(ow, oh) * 1.25) * k,
      w = Math.round((asp > 1 ? s * asp : s) / 8) * 8,
      h = Math.round((asp > 1 ? s : s / asp) / 8) * 8,
      key = [w, h, ow, oh].join();
    if (this.size === key) return;
    this.size = key;
    const gl = this.gl;
    Object.values(this.rt || {})
      .flat()
      .forEach((r) => r && r.free && r.free());
    if (this.z) gl.deleteTexture(this.z);
    this.w = w;
    this.h = h;
    this.ow = ow;
    this.oh = oh;
    this.asp = w / h;
    this.z = tex(gl, w, h, 'd24', 'NEAREST');
    const q = this.q;
    const R = (this.rt = {
      g: target(gl, w, h, ['rgba8', 'rgba16f'], 'NEAREST', this.z),
      l: target(gl, w, h, ['rgba16f'], 'NEAREST'),
      f: target(gl, Math.ceil(w / q.div), Math.ceil(h / q.div), ['rgba16f'], 'NEAREST'),
      c: target(gl, w, h, ['rgba16f'], 'LINEAR'),
      t: [0, 1].map(() => target(gl, w, h, ['rgba16f'], 'LINEAR')),
      e: [0, 1].map(() => target(gl, 1, 1, ['rgba16f'], 'NEAREST')),
      b: [],
      u: [],
    });
    for (let i = 1; i <= 6; i++) {
      R.b.push(target(gl, w >> i, h >> i, ['rgba16f']));
      if (i < 6) R.u.push(target(gl, w >> i, h >> i, ['rgba16f']));
    }
    R.v = target(gl, w, h, ['rgba8']);
    gl.bindTexture(gl.TEXTURE_2D, R.v.tx);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.reset = 1;
  }
  // collects the instances of a prop list that a light or the camera can see
  cull(p, pos, dir, cos, far, want, side) {
    const L = p.list,
      s = this.scratch;
    let n = 0;
    const sx = pos[0],
      sz = pos[2],
      tan = Math.sqrt(1 - cos * cos) / cos;
    for (let i = 0; i < L.length && n < 4096; i++) {
      const q = L[i],
        x = q[0] + Math.round((sx - q[0]) / WS) * WS,
        z = q[2] + Math.round((sz - q[2]) / WS) * WS,
        dx = x - sx,
        dz = z - sz,
        d2 = dx * dx + dz * dz,
        r = p.r * q[3];
      if (d2 > (far + r) * (far + r)) continue;
      const f = dx * dir[0] + dz * dir[2],
        R = r + 0.4;
      if (cos > 0.02 && d2 > R * R * 4) {
        const lat = Math.abs(dx * dir[2] - dz * dir[0]),
          h = Math.hypot(dir[0], dir[2]);
        if (h > 0.55 && (f < -R || lat > ((f / h) * tan * 1.0) / h + R * 1.6 + 0.5)) continue;
      }
      if (want !== undefined && d2 < side * side !== want) continue;
      const k = n++ * 8;
      s[k] = x;
      s[k + 1] = q[1];
      s[k + 2] = z;
      s[k + 3] = q[3];
      s[k + 4] = q[4];
      s[k + 5] = q[5];
      s[k + 6] = q[6];
      s[k + 7] = q[7];
    }
    return n;
  }
  upload(n) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, 4096 * 32, gl.DYNAMIC_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.scratch, 0, n * 8);
  }
  static(m, mat, n, com, depth) {
    const gl = this.gl,
      pr = this.P[(depth ? 'D' : '') + mat.kind].use(com);
    pr.set({ uLo: m.lo, uExt: m.ext, uUm: m.um, ...mat });
    gl.bindVertexArray(m.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, m.n, m.T, 0, n);
    this.tris += (m.n / 3) * n;
  }
  person(o, com, depth, first, far) {
    const gl = this.gl,
      B = this.people[o.o.rig],
      M = o.o.mats,
      hide = first ? /^(sleeveR|sleeveL|handL|handR)$/ : null;
    for (const k in B) {
      if (hide && !hide.test(k)) continue;
      const mt = M[k];
      if (!mt) continue;
      const m = B[k],
        v = k === 'vest',
        hr = k === 'hair',
        coat = /^(jacket|sleeve|hood)/.test(k),
        kind = depth ? (v ? 'DVEST' : hr ? 'DHAIR' : 'DSKIN') : v ? 'VEST' : hr ? 'HAIR' : k === 'head' ? 'SKINM' : 'CLOTH';
      if (v && o.inside) continue; // the vest comes off with the jacket
      const pr = this.P[kind].use(com);
      pr.set({
        uLo: m.lo,
        uExt: m.ext,
        uUm: m.um,
        uBones: o.bones,
        uA: v
          ? this.A.tex.vest_col
          : hr
            ? this.A.tex.hair_col
            : this.A.tex['skin_' + (this.A.people.json[o.o.rig].info.sex === 'female' ? 'f' : 'm')],
        uFx: [...(mt.fx || [0, 0, 0]), coat && o.inside ? 1 : 0],
        uCol2: mt.col2 || [0, 0, 0, 0],
        uDull: o.extra ? (k === 'eyes' ? 2 : 1) : 0,
        uLin: M.lining || [0.5, 0.1, 0.03],
        uH: this.A.people.json[o.o.rig].info.height / 1.8,
        uB: this.A.tex.vest_nrm,
        uCol: k[0] === 'l' ? [...mt.col.slice(0, 3), 2 + B.jacket.lo[1]] : mt.col || [1, 1, 1, 1],
        uPar: v ? [Math.abs(o.J.uarmR[0]), o.J.uarmR[1], 0, 0] : mt.par || [0.8, 1, 0, 300],
      });
      gl.bindVertexArray(m.vao);
      const lo = depth || far;
      if (lo && m.n1) gl.drawElements(gl.TRIANGLES, m.n1, m.T, m.off1);
      else gl.drawElements(gl.TRIANGLES, m.n, m.T, 0);
      this.tris += (lo && m.n1 ? m.n1 : m.n) / 3;
    }
    // torch / head lamp body, oriented along the beam
    const d = o.lightDir,
      r = this.torch;
    const P = o.o.torch === 'hand' ? mad(o.grip, d, 0) : o.lamp;
    const X = norm([d[2], 0, -d[0]]),
      Y = [d[1] * X[2] - d[2] * X[1], d[2] * X[0] - d[0] * X[2], d[0] * X[1] - d[1] * X[0]];
    const bones = new Float32Array(16);
    bones.set([X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, d[0], d[1], d[2], 0, P[0], P[1], P[2], 1]);
    const hl = o.o.torch !== 'hand';
    const pr = this.P[depth ? 'DTORCH' : 'TORCH'].use(com);
    if (depth && !hl && o.lightIndex === com.li) return;
    pr.set({ uLo: [0, 0, 0], uExt: hl ? [1.15, 1.15, 0.28] : [1, 1, 1], uUm: 1, uPar: [0, 0, 0, 0], uM: bones });
    gl.bindVertexArray(r.vao);
    gl.drawElements(gl.TRIANGLES, r.n, r.T, 0);
  }
  clearTracks() {
    this.trk.bind();
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    this.prints.length = 0;
  }
  // soles pressed into the snow: [x, z, heading, half width, half length, depth, mirrored]
  stamp() {
    if (!this.prints.length) return;
    const gl = this.gl;
    this.trk.bind();
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.empty);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    const w = (v) => ((v % WS) + WS) % WS,
      p = this.P.st.use();
    for (const [x, z, a, hw, hl, d, m] of this.prints)
      for (const i of [0, -1, 1])
        for (const j of [0, -1, 1]) {
          const X = w(x) + i * WS,
            Z = w(z) + j * WS;
          if (X < -1 || X > WS + 1 || Z < -1 || Z > WS + 1) continue;
          p.set({ uSt: [X, Z, a, 0], uSz: [hw, hl, d, m] });
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    this.prints.length = 0;
  }
  scene(com, eye, dir, cos, far, depth, o) {
    const gl = this.gl,
      T = this.A.tex,
      q = this.q;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    for (const p of this.props) {
      const mx = Math.min(far, depth ? p.shMax : p.max);
      if (!depth && p.lod) {
        for (const near of [true, false]) {
          const n = this.cull(p, eye, dir, cos, mx, near, q.alt ? 7 : 11);
          if (!n) continue;
          this.upload(n);
          const m = near ? p.hi : p.lo;
          if (m.solid) this.static(m.solid, p.solid, n, com, depth);
          if (m.leaf) this.static(m.leaf, p.leaf, n, com, depth);
        }
      } else {
        const n = this.cull(p, eye, dir, cos, mx);
        if (!n) continue;
        this.upload(n);
        if (p.lo.solid) this.static(p.lo.solid, p.solid, n, com, depth);
        if (p.lo.leaf || p.hi.leaf) this.static(p.lo.leaf || p.hi.leaf, p.leaf, n, com, depth);
      }
    }
    for (const f of o.people) {
      const d = Math.hypot(f.pos[0] - eye[0], f.pos[2] - eye[2]);
      if (d > far + 1) continue;
      if (f.isPlayer) {
        if (!depth) this.person(f, com, 0, 1);
        else if (com.li !== 0) this.person(f, com, 1, 0);
        continue;
      }
      this.person(f, com, depth, 0, d > (q.alt ? 5.5 : 9));
    }
    const snap = [Math.round(eye[0] / 0.5) * 0.5, Math.round(eye[2] / 0.5) * 0.5];
    gl.bindVertexArray(this.ground.vao);
    this.P[depth ? 'DTERRAIN' : 'TERRAIN']
      .use(com)
      .set({ uSnap: snap, uA: T.litter_col, uB: T.litter_nrm, uA2: T.soil_col, uB2: T.soil_nrm });
    gl.drawElements(gl.TRIANGLES, this.ground.n, this.ground.T, 0);
    const D = depth ? 'DLEAVES' : 'LEAVES';
    const pr = this.P[D].use(com);
    pr.set({ uA: T.leaf_col, uB: T.leaf_nrm, uFwd: dir });
    const c = depth
      ? [[9, 0, (q.leaves[0] * (q.alt ? 0.3 : 0.6)) | 0, this.leafFar]]
      : [
          [9, 0, q.leaves[0], this.leafMesh],
          [24, 1, q.leaves[1], this.leafFar],
        ];
    if (depth && com.li !== 0) return;
    for (const [s, sd, n, lm] of c) {
      gl.bindVertexArray(lm.vao);
      pr.set({ uS: s, uSeed: sd, uCam: o.cam, uFwd: o.fwd });
      gl.drawElementsInstanced(gl.TRIANGLES, lm.n, lm.T, 0, n);
      this.tris += (lm.n / 3) * n;
    }
  }
  render(o, dt) {
    // o: {cam, R (camera axes), tan:[x,y], people, lights:[{pos,dir,col,I,hot,cos}], time}
    const gl = this.gl,
      q = this.q,
      L = this.look,
      w = this.w,
      h = this.h,
      P = this.P,
      R = this.rt,
      T = this.A.tex,
      fr = ++this.frame;
    this.tris = 0;
    const hal = (i, b) => {
      let f = 1,
        r = 0;
      while (i > 0) {
        f /= b;
        r += f * (i % b);
        i = (i / b) | 0;
      }
      return r;
    };
    const proj = persp(o.tan[0], o.tan[1], 0.05, 60),
      view = viewFrom(o.R, o.cam),
      cvp = m4mul(proj, view),
      pj = proj.slice();
    const jx = hal((fr % 16) + 1, 2) - 0.5,
      jy = hal((fr % 16) + 1, 3) - 0.5;
    pj[8] += (jx * 2) / w;
    pj[9] += (jy * 2) / h;
    const vp = m4mul(pj, view),
      ivp = m4inv(vp),
      pvp = this.pvp && !this.reset ? this.pvp : cvp;
    const fwd = mul(o.R[2], -1);
    o.fwd = fwd;
    const cosV = Math.max(0.12, (1 / Math.hypot(1, o.tan[0], 0)) * 0.96);
    const lp = new Float32Array(16),
      ld = new Float32Array(16),
      lc = new Float32Array(16),
      vpl = new Float32Array(16);
    o.lights.forEach((l, i) => {
      lp.set([...l.pos, l.I], i * 4);
      ld.set([...l.dir, l.cos], i * 4);
      lc.set([...l.col, l.hot], i * 4);
      let t = 0.6;
      for (; t < 14; t += 0.35) {
        const p = mad(l.pos, l.dir, t);
        if (p[1] < this.W.height(p[0], p[2])) break;
      }
      const hp = mad(l.pos, l.dir, Math.max(0.3, t - 0.45));
      vpl.set([hp[0], hp[1], hp[2], (t < 14 ? 0.0026 : 0.0008) * Math.exp(-L.sig * t)], i * 4);
    });
    const bp = new Float32Array(NB * 4),
      bc = new Float32Array(NB * 4);
    (o.lamps || []).slice(0, NB).forEach((l, i) => {
      bp.set([...l.pos, l.I], i * 4);
      bc.set([...l.col, l.r], i * 4);
    });
    this.stamp();
    const com = {
      uVP: vp,
      uCam: o.cam,
      uTime: o.time,
      uFrame: fr % 1024,
      uHT: this.ht,
      uWind: 1,
      uN3: this.n3,
      uSnow: this.snow,
      uTr: this.trk.tx,
      li: -1,
    };
    // shadow maps
    gl.colorMask(false, false, false, false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 2.5);
    o.lights.forEach((l, i) => {
      if (l.I <= 0) return;
      if (q.alt && i && !this.reset && !l.fresh && (fr + i) % 3 && this.LMok) return;
      const t = Math.tan(Math.acos(l.cos)) * 1.03,
        pr = persp(t, t, i ? 0.16 : 0.12, 26),
        vw = viewFrom(lookBasis(l.dir), l.pos),
        m = m4mul(pr, vw);
      this.LM.set(m, i * 16);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shF[i]);
      gl.viewport(0, 0, q.sh, q.sh);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.scene({ ...com, uVP: m, li: i }, l.pos, l.dir, l.cos, i ? 15 : 18, 1, o);
    });
    this.LMok = 1;
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
    // geometry
    R.g.bind();
    gl.depthMask(true);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
    this.scene(com, o.cam, fwd, cosV, q.far, 0, o);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.bindVertexArray(this.empty);
    const li = {
      uLP: lp,
      uLD: ld,
      uLC: lc,
      uLM: this.LM,
      uSh: this.shT,
      uSig: L.sig,
      uShT: 1 / q.sh,
      uCam: o.cam,
      uTime: o.time,
      uFrame: fr % 1024,
      uIVP: ivp,
      uVP: vp,
      uRes: [w, h],
      uZ: this.z,
      uAmb: L.amb || [2.6e-6, 3.6e-6, 4.4e-6].map((x) => x * (1 + 1.6 * this.snow[0])),
      uBP: bp,
      uBC: bc,
      uSnow: this.snow,
      uN3: this.n3,
    };
    const full = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    R.l.bind();
    P.light.use({ ...li, uG0: R.g.t[0], uG1: R.g.t[1], uVPL: vpl, uCS: 1 });
    full();
    R.f.bind();
    P.fog.use({ ...li, uGl: L.glow ?? 0.00011, uVar: L.fogVar });
    full();
    R.c.bind();
    P.comp.use({ uZ: this.z, uL: R.l.tx, uF: R.f.tx, uFr: [R.f.w, R.f.h], uRes: [w, h], uSig: L.sig, uCam: o.cam });
    full();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    const pt = P.pt.use({ ...li, uPx: h / (2 * o.tan[1]) });
    pt.set({ uKind: 0 });
    gl.drawArrays(gl.POINTS, 0, NL);
    pt.set({ uKind: 1 });
    gl.drawArrays(gl.POINTS, 0, q.dust);
    if (this.snow[1] > 0.01) {
      pt.set({ uKind: 2 });
      gl.drawArrays(gl.POINTS, 0, q.flakes);
    }
    if (o.puffs?.length) {
      const pf = new Float32Array(NP * 4),
        pa = new Float32Array(NP);
      o.puffs.slice(0, NP).forEach((u, i) => {
        pf.set([...u.p, u.r], i * 4);
        pa[i] = u.a;
      });
      pt.set({ uKind: 3, uPf: pf, uPa: pa });
      gl.drawArrays(gl.POINTS, 0, Math.min(NP, o.puffs.length));
    }
    if (o.lamps?.length) {
      pt.set({ uKind: 4 });
      gl.drawArrays(gl.POINTS, 0, NB);
    }
    if (o.fire) {
      P.fi.use({ uVP: vp, uPos: o.fire.pos, uCam: o.cam, uTime: o.time, uI: o.fire.I, uZ: this.z, uN3: this.n3 });
      gl.drawArrays(gl.TRIANGLES, 0, 18);
    }
    gl.disable(gl.BLEND);
    // temporal resolve, bloom, exposure
    const cur = R.t[fr & 1],
      old = R.t[(fr + 1) & 1],
      ex = R.e[fr & 1],
      eo = R.e[(fr + 1) & 1];
    cur.bind();
    P.taa.use({
      uC: R.c.tx,
      uH: this.reset ? R.c.tx : old.tx,
      uZ: this.z,
      uIVP: ivp,
      uPVP: pvp,
      uCVP: cvp,
      uRes: [w, h],
      uK: this.lastE || 400,
    });
    full();
    let src = cur;
    R.b.forEach((b, i) => {
      b.bind();
      P.down.use({ uT: src.tx, uFirst: i ? 0 : 60 });
      full();
      src = b;
    });
    for (let i = R.u.length - 1; i >= 0; i--) {
      R.u[i].bind();
      P.up.use({ uT: src.tx, uT2: R.b[i].tx, uR: 0.62 });
      full();
      src = R.u[i];
    }
    ex.bind();
    P.exp.use({ uT: R.b[4].tx, uP: eo.tx, uDt: dt, uReset: this.reset || o.snapExposure ? 1 : 0, uKey: L.key || [0.046, 30, 1300] });
    full();
    R.v.bind();
    P.cam.use({
      uT: cur.tx,
      uBl: src.tx,
      uE: ex.tx,
      uZ: this.z,
      uIVP: ivp,
      uPVP: pvp,
      uRes: [w, h],
      uDist: L.dist,
      uMB: L.mb,
      uNoise: L.noise,
      uAsp: this.asp,
      uBloom: L.bloom,
      uSd: Math.floor(o.time * 30) % 61,
      uCam: o.cam,
    });
    full();
    gl.bindTexture(gl.TEXTURE_2D, R.v.tx);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.ow, this.oh);
    P.codec.use({ uT: R.v.tx, uQ: L.codec, uSd: fr % 61 });
    full();
    this.pvp = cvp;
    this.reset = 0;
    const er = gl.getError();
    if (er && !this.warned) {
      this.warned = 1;
      console.error('GL error', er);
    }
  }
  compile() {
    const l = Object.values(this.P).filter((p) => !p.ready);
    if (l.length) l[0].finish();
    return l.length;
  }
}
function half(f) {
  const o = new Uint16Array(f.length),
    a = new Float32Array(1),
    u = new Uint32Array(a.buffer);
  for (let i = 0; i < f.length; i++) {
    a[0] = f[i];
    const x = u[0],
      s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 255) - 112,
      m = x & 0x7fffff;
    o[i] = e <= 0 ? s : e > 30 ? s | 0x7bff : s | ((e << 10) + ((m + 0x1000) >>> 13));
  }
  return o;
}
function noise3(gl) {
  // tiling fbm in two octave bands
  const N = 48,
    r = rngFrom(77),
    lat = {},
    L = (c, s) => (lat[c + '_' + s] ||= Float32Array.from({ length: c * c * c }, r)),
    sm = (t) => t * t * (3 - 2 * t);
  const val = (x, y, z, c, s) => {
    const g = L(c, s),
      xi = x * c,
      yi = y * c,
      zi = z * c,
      a = Math.floor(xi),
      b = Math.floor(yi),
      d = Math.floor(zi),
      u = sm(xi - a),
      v = sm(yi - b),
      w = sm(zi - d),
      q = (i, j, k) => g[(((d + k) % c) * c + ((b + j) % c)) * c + ((a + i) % c)],
      m = (p, q_, t) => p + (q_ - p) * t;
    return m(
      m(m(q(0, 0, 0), q(1, 0, 0), u), m(q(0, 1, 0), q(1, 1, 0), u), v),
      m(m(q(0, 0, 1), q(1, 0, 1), u), m(q(0, 1, 1), q(1, 1, 1), u), v),
      w,
    );
  };
  const D = new Uint8Array(N * N * N * 4);
  let i = 0;
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const a = x / N,
          b = y / N,
          c = z / N,
          l = val(a, b, c, 3, 0) * 0.55 + val(a, b, c, 6, 1) * 0.3 + val(a, b, c, 12, 2) * 0.15,
          h = val(a, b, c, 5, 3) * 0.5 + val(a, b, c, 10, 4) * 0.32 + val(a, b, c, 20, 5) * 0.18;
        D[i++] = l * 255;
        D[i++] = h * 255;
        D[i++] = 0;
        D[i++] = 255;
      }
  const t = gl.createTexture(),
    T = gl.TEXTURE_3D;
  gl.bindTexture(T, t);
  gl.texImage3D(T, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, D);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of ['S', 'T', 'R']) gl.texParameteri(T, gl['TEXTURE_WRAP_' + w], gl.REPEAT);
  return t;
}
function terrainMesh(gl) {
  const n = 200,
    P = [],
    I = [];
  const f = (i) => {
    const t = (i / n) * 2 - 1;
    return Math.sign(t) * (Math.abs(t) * 10 + Math.abs(t) ** 3 * 20);
  };
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push(f(i), f(j));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  return gridMesh(gl, new Float32Array(P), new Uint16Array(I));
}
function leafGrid(gl, u, v) {
  const P = [],
    I = [];
  for (let j = 0; j < v; j++) for (let i = 0; i < u; i++) P.push((i / (u - 1)) * 2 - 1, (j / (v - 1)) * 2 - 1);
  for (let j = 0; j < v - 1; j++)
    for (let i = 0; i < u - 1; i++) {
      const a = j * u + i;
      I.push(a, a + 1, a + u, a + 1, a + u + 1, a + u);
    }
  return gridMesh(gl, new Float32Array(P), new Uint16Array(I));
}
function torchMesh(gl) {
  // lathe: tail cap, knurled tube, head, glass
  const pr = [
      [-0.062, 0],
      [-0.062, 0.0125],
      [-0.055, 0.0138],
      [-0.045, 0.0138],
      [-0.043, 0.0125],
      [0.045, 0.0125],
      [0.052, 0.0135],
      [0.066, 0.0215],
      [0.072, 0.0225],
      [0.108, 0.0225],
      [0.112, 0.0215],
      [0.112, 0.0195],
      [0.107, 0.019],
      [0.107, 0],
    ],
    n = 24,
    P = [],
    N = [],
    U = [],
    C = [],
    I = [];
  pr.forEach(([z, r], i) => {
    const a = pr[Math.max(0, i - 1)],
      b = pr[Math.min(pr.length - 1, i + 1)],
      dz = b[0] - a[0],
      dr = b[1] - a[1],
      l = Math.hypot(dz, dr) || 1;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2,
        c = Math.cos(t),
        s = Math.sin(t);
      P.push(c * r, s * r, z);
      N.push((c * dz) / l, (s * dz) / l, -dr / l);
      U.push(k / n, (z + 0.1) * 5);
      const lens = i >= 12;
      C.push(lens ? 1 : 0.5, lens ? 1 : 0, i > 3 && i < 6 ? 1 : 0, 1);
    }
  });
  for (let i = 0; i < pr.length - 1; i++)
    for (let k = 0; k < n; k++) {
      const a = i * (n + 1) + k;
      I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  [
    [0, P, 3],
    [1, N, 3],
    [2, U, 2],
    [3, C, 4],
  ].forEach(([l, d, s]) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, s, gl.FLOAT, false, 0, 0);
  });
  const e = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, n: I.length, T: gl.UNSIGNED_SHORT };
}
