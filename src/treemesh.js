// Turns the node skeleton into geometry: displaced bark, twigs, leaves, moss tufts, splinters.
import * as THREE from 'three';
import { rng, noise3, clamp, lerp, smooth, TAU, patch, shader, GLSL_COMMON } from './core.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

export const NODE_GLSL = /* glsl */`
uniform sampler2D uNodes;
vec4 ntx(int i){return texelFetch(uNodes,ivec2(i%384,i/384),0);}
void nodeXf(float ia,float ib,float w,inout vec3 p,inout vec3 n,out float piece){
  int a=int(ia+.5)*3,b=int(ib+.5)*3; vec4 a0=ntx(a),a1=ntx(a+1),b0=ntx(b),b1=ntx(b+1); vec3 ra=ntx(a+2).xyz,rb=ntx(b+2).xyz;
  if(abs(a0.w-b0.w)>.5) w=step(.5,w);
  vec3 pa=qrot(a1,p-ra)+a0.xyz,pb=qrot(b1,p-rb)+b0.xyz; p=mix(pa,pb,w); n=normalize(mix(qrot(a1,n),qrot(b1,n),w)); piece=w<.5?a0.w:b0.w; }
void nodeXf1(float ia,inout vec3 p,out vec4 q){int a=int(ia+.5)*3;vec4 a0=ntx(a);q=ntx(a+1);p=qrot(q,p-ntx(a+2).xyz)+a0.xyz;}
`;
// a window opens in whatever stands between the lens and the cat: a capsule around her body, the same size on screen at any depth
export const FADE = /* glsl */`
float fade=0.,nearFade=0.,win=0.,core=0.,gap=0.,cd=0.; { vec3 cv=vFogW-cameraPosition; cd=length(cv); if(uFade.w>0.){ vec3 cc=uFade.xyz-cameraPosition; float L2=dot(cc,cc),t=clamp(dot(cv,cc)/L2,.02,1.); vec3 o=cv/t-cc; o-=uFadeA*clamp(dot(o,uFadeA)/max(dot(uFadeA,uFadeA),1e-6),-1.,1.); gap=(1.-t)*sqrt(L2); nearFade=uFade.w>.1?smoothstep(1.10,.60,cd):smoothstep(.62,.22,cd); win=1.-smoothstep(uFade.w*.55,uFade.w,length(o)); core=(1.-smoothstep(uFade.w*.40,uFade.w*1.9,length(o)))*uOwn.z; core*=core*(3.-2.*core); fade=max(nearFade,win*smoothstep(.07,.20,gap)*.92); } else fade=nearFade=smoothstep(.75,.28,cd); }
float prey=0.; if(uPrey.w>0.){ vec3 cv=vFogW-cameraPosition,pc=uPrey.xyz-cameraPosition; float t=dot(cv,pc)/dot(pc,pc); if(t>.04&&t<1.04) prey=smoothstep(uPrey.w,uPrey.w*.60,length(cv/t-pc)); } /* foliage parts between the lens and the bird */`;
export const FADE_A = 'if(fade>.0){ diffuseColor.a*=1.-fade; diffuseColor.a=clamp(diffuseColor.a+(ign(gl_FragCoord.xy)-.5)*.24,0.,1.); if(diffuseColor.a<.04) discard; }';

export function buildTree(tree, T, qual) {
  const sp = tree.sp, R = rng(tree.seed * 31 + 5), group = new THREE.Group(); tree.group = group;
  const N = { uNodes: { value: tree.texture } };
  const pos = [], nor = [], uv = [], node = [], ext = [], idx = [], thin = []; let solid = 0;
  const relief = T.relief[sp.bark]; // CPU copy of the height map for true displacement
  const hAt = (u, v) => { const n = relief.n, x = ((u % 1) + 1) % 1 * n, y = (1 - ((v % 1) + 1) % 1) * n, i = Math.floor(x) % n, j = Math.floor(y) % n; return relief.d[(j * n + i) * 4 + 2] / 255 - .5; };
  const mossAt = (p, ny) => clamp(sp.moss * 1.25 * smooth(-.15, .75, ny + noise3(p.x * 2.1, p.y * 2.1, p.z * 2.1) * .75 + noise3(p.x * 9, p.y * 9, p.z * 9) * .25) - (sp.moss < .5 ? .25 : 0));
  const twigs = [], leaves = [], moss = [];
  const a = V(), t = V(), U = V(), S = V(), n = V(), p = V(), t0 = V();

  function tube(b, opt) {
    const { ptAt, rAt, len, na, seg, ringGap, uvS, disp, fixedNode, sink } = opt; const at = [0]; { const z0 = opt.out * .45 || 0, z1 = opt.out ? opt.out + rAt(opt.out) * 3 : 0; let s = 0; while (s < len) { s += s >= z0 && s < z1 ? Math.min(ringGap, Math.max(.008, rAt(s) * .24)) : ringGap; at.push(Math.min(s, len)); } if (at.length < 3) at.splice(1, 0, len / 2); } const nr = at.length - 1, base = pos.length / 3, wrap = b.level === 0 || b.leader ? Math.max(1, Math.round(TAU * tree.radiusAt(b, b.len * .3) / sp.barkScale)) : 0; let first = true;
    for (let i = 0; i <= nr; i++) {
      const s = at[i]; ptAt(s, a, t); const r = rAt(s);
      if (first) { if (Math.abs(t.y) > .9) U.set(1, 0, 0); else U.copy(UP); first = false; } else if (Math.abs(t0.y) < .9 && Math.abs(t.y) < .9) U.lerp(UP, .3);
      U.addScaledVector(t, -U.dot(t)).normalize(); S.crossVectors(t, U); t0.copy(t);
      let A, B, w; if (fixedNode !== undefined) { A = B = fixedNode; w = 0; } else { const k = tree.seg(b, s); A = b.first + k; B = A + 1; w = b._t; if (b.parent && s < .001) w = 0; }
      for (let j = 0; j <= seg; j++) {
        const f = (j / seg) * TAU - Math.PI, c = Math.cos(f), d = Math.sin(f); n.copy(U).multiplyScalar(c).addScaledVector(S, d);
        p.copy(a).addScaledVector(n, r); /* trunks carry a whole number of tiles around; thin wood is mirrored to stay seamless */ const wx = noise3(p.x * 2.6 + 7, p.y * 1.9, p.z * 2.6) * .07, uu = (wrap ? f / TAU * wrap : Math.abs(f) / Math.PI * Math.max(.18, Math.PI * r / sp.barkScale)) + b.id * .37 + wx, vv = s / sp.barkScale + b.id * .61; let rr = r;
        if (disp) {
          const lump = noise3(p.x * 4.3, p.y * 3.1, p.z * 4.3) * .055 + noise3(p.x * 11, p.y * 8, p.z * 11) * .025; rr = r * (1 + lump * (1 + sp.gnarl)) + hAt(uu, vv) * sp.relief * clamp(r / .14, .12, 1) * (b.lush ? .7 : 2);
          if (b.level === 0) { const y = Math.max(0, a.y), fl = tree.flareAt(a.y) - 1, lob = .5 + .5 * Math.cos(f * 5 + noise3(c * 1.5, d * 1.5, 3) * 3); rr *= 1 + fl * (.55 + .9 * lob); }
        }
        p.copy(a).addScaledVector(n, rr); const foot = sink ? sink(p, n, r) : 1; thin.push(solid * 255 * smooth(.095, .065, r)); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(uu, vv); node.push(A, B, w); ext.push((b.dead ?? b.parent?.dead) ? -1 : (b.lush ? clamp(smooth(-.45, .25, n.y + noise3(p.x * 5, p.y * 5, p.z * 5) * .55)) : mossAt(p, n.y)) * (fixedNode === undefined ? 1 : .5), lerp(.55, 1, n.y * .5 + .5) * (b.parent ? lerp(.74, 1, foot) : lerp(.5, 1, smooth(0, .5, a.y))), r);
      }
      if (i) for (let j = 0; j < seg; j++) { const q = base + i * (seg + 1) + j, r0 = q - seg - 1; idx.push(r0, r0 + 1, q, q, r0 + 1, q + 1); }
    }
    { const tip = pos.length / 3; ptAt(len, a, t); const last = base + nr * (seg + 1); p.copy(a).addScaledVector(t, rAt(len) * .8); const k = node.length - 3; thin.push(solid * 255); pos.push(p.x, p.y, p.z); nor.push(t.x, t.y, t.z); uv.push(0, 0); node.push(node[k], node[k + 1], node[k + 2]); ext.push(0, 1, .01); for (let j = 0; j < seg; j++) idx.push(last + j, last + j + 1, tip); }
  }
  const crv = b => { const c = new THREE.CatmullRomCurve3(b.pts, false, 'centripetal'); return (s, o, tg) => { const i = tree.seg(b, s), u = (i + b._t) / (b.n - 1); c.getPoint(u, o); c.getTangent(u, tg); }; };
  const crvs = new Map(); for (const b of tree.branches) {
    const at = crv(b), r0 = b.rad[0]; crvs.set(b, at); solid = b.level === 0 || b.leader ? 0 : 1; const parentR = b.parent ? tree.radiusAt(b.parent, b.s0) : 0, col = b.parent ? clamp(r0 / parentR, .3, 1) : 0;
    // the foot of a limb stays inside its parent on every side but the one it leaves from
    let sink = null, out = 0; if (b.parent && b.level < 3) { const pa = b.parent, pc = crvs.get(pa), o = V(), T0 = V(), c = V(), T1 = V(), w = V(), base = b.s0; pc(base, c, T0); at(Math.min(b.len * .5, parentR * 1.4), w, o); o.copy(w).sub(c).addScaledVector(T0, -w.clone().sub(c).dot(T0)); const L0 = o.length() || 1; o.divideScalar(L0); const reach = parentR * parentR * 1.4 / Math.max(L0, parentR * .3); out = Math.min(reach, parentR * 3) * .92;
      const H = Math.min(r0 * 1.25, parentR * .8);
      sink = (p, n, r) => { // near the parent the bark flares out and turns into the parent's own surface, like a real branch collar
        w.copy(p).sub(c); const sa = clamp(base + w.dot(T0), 0, pa.len); pc(sa, w, T1); const wx = p.x - w.x, wy = p.y - w.y, wz = p.z - w.z, al = wx * T1.x + wy * T1.y + wz * T1.z, rx = wx - al * T1.x, ry = wy - al * T1.y, rz = wz - al * T1.z, R0 = Math.hypot(rx, ry, rz) || 1e-6, ex = rx / R0, ey = ry / R0, ez = rz / R0, k = ex * o.x + ey * o.y + ez * o.z, lim = tree.radiusAt(pa, sa) * (pa.level === 0 ? tree.flareAt(w.y) : 1), h = R0 - lim; if (h > H * 1.6) return 1;
        if (k < .05 && h > -lim * .12) { const f = (lim * .86 - R0) * (1 - smooth(-.25, .05, k)); p.x += ex * f; p.y += ey * f; p.z += ez * f; if (k < -.2) return .8; }
        const x = clamp(1 - h / H), q = x * x, d = n.x * ex + n.y * ey + n.z * ez, tx = n.x - ex * d, ty = n.y - ey * d, tz = n.z - ez * d, tl = Math.hypot(tx, ty, tz) || 1, F = r * .62 * q * smooth(0, .35, tl) / tl, D = -Math.max(0, h) * q * q - .012 * smooth(.75, 1, x); p.x += tx * F + ex * D; p.y += ty * F + ey * D; p.z += tz * F + ez * D; const m = q * (2 - q) * .96; n.x = lerp(n.x, ex, m); n.y = lerp(n.y, ey, m); n.z = lerp(n.z, ez, m); n.normalize(); return smooth(0, H * 1.6, Math.max(h, 0)) * .75 + .25; }; }
    tube(b, { sink, out, ptAt: at, len: b.len, seg: b.level === 0 ? qual.trunkSeg : clamp(Math.round(r0 * 260), 7, qual.limbSeg), ringGap: b.level === 0 ? .05 : clamp(r0 * .8, .028, .06), disp: b.level < 2 || r0 > .02,
      rAt: s => tree.radiusAt(b, s) * (b.parent ? 1 + .16 * col * Math.exp(-Math.abs(s - out * 1.15) / (r0 * 1.8)) : 1) });
    if (b.level && sp.moss > .3 && !b.dead) { // moss tufts along the upper side
      const lu = b.lush ? 1.25 : 1, m = Math.round(b.len * 520 * (b.lush ? 27 : 1) * (b.lush ? Math.max(.5, qual.moss) : qual.moss) * smooth(.008, .05, r0)); for (let i = 0; i < m; i++) { const s = b.lush ? .55 + R() * 2.1 : R() * b.len * .92, r = tree.radiusAt(b, s); at(s, a, t); U.copy(UP).addScaledVector(t, -t.y).normalize(); S.crossVectors(t, U); const f = R.norm() * (b.lush ? .8 : 1.0); n.copy(U).multiplyScalar(Math.cos(f)).addScaledVector(S, Math.sin(f)); p.copy(a).addScaledVector(n, r); if (b.lush) p.addScaledVector(n, r * (noise3(p.x * 4.3, p.y * 3.1, p.z * 4.3) * .055 + noise3(p.x * 11, p.y * 8, p.z * 11) * .025) * (1 + sp.gnarl) + sp.relief * .35); let k = mossAt(p, n.y), cu = 1; if (b.lush) { const big = noise3(p.x * 5, p.y * 5, p.z * 5), fine = noise3(p.x * 17, p.y * 17, p.z * 17); k = 1.2 * smooth(-.30, .22, n.y + big * .55 + fine * .30); cu = clamp(.62 + big * .75 + fine * .80); } if (k * 1.1 < R() + .15) continue; moss.push({ p: p.clone(), n: n.clone(), c: cu, k: tree.nodeAt(b, s), h: lerp(.006, .017, R()) * lerp(.7, 1.35, k) * (b.lush ? lerp(.42, .95 * lu, cu * cu) * lerp(1, .5, smooth(.30, .0, Math.abs(s - 1.62))) : 1) }); }
    }
    if (b.level === 0 && sp.moss > .3) { const m = 5200 * qual.moss; for (let i = 0; i < m; i++) { const s = .35 + Math.pow(R(), 1.7) * b.len * .55, f = R() * TAU, r = tree.radiusAt(b, s) * tree.flareAt(s - .4) * 1.01; at(s, a, t); n.set(Math.cos(f), .1, Math.sin(f)); n.addScaledVector(t, -n.dot(t)).normalize(); p.copy(a).addScaledVector(n, r); const k = mossAt(p, .25 + .5 * noise3(n.x * 2, a.y, n.z * 2) - s * .10); if (k < R()) continue; moss.push({ p: p.clone(), n: n.clone(), k: tree.nodeAt(b, s), h: lerp(.006, .014, R()) }); } }
    // twigs with leaves
    if (b.level > 0) {
      const from = b.level === 1 ? .55 : .12, m = Math.max(2, Math.round((b.len * (1 - from)) * sp.twigs * (b.level === 1 ? 2.4 : 4.6) * qual.twigs * (b.dead ? .55 : 1))); let sg = 1;
      for (let i = 0; i <= m; i++) {
        const end = i === m, s = end ? b.len * .995 : b.len * lerp(from, .97, (i + R() * .7) / m); at(s, a, t); sg = -sg; const L = R.range(.16, .40) * (b.level === 1 ? 1.1 : .9), q0 = a.clone(), dir = t.clone(); S.crossVectors(t, UP).normalize();
        if (!end) { const ro = R() < .22 ? R.range(1.0, 2.1) : R.range(-.45, .75); dir.multiplyScalar(R.range(.25, .8)).addScaledVector(S, sg * Math.cos(ro) * R.range(.6, 1)).addScaledVector(UP, Math.sin(ro) * R.range(.6, 1)).normalize(); }
        const pts = [q0]; let q = q0; const c1 = R.norm() * .5, c2 = R.norm() * .4; for (let k = 1; k <= 4; k++) { q = q.clone().addScaledVector(dir, L / 4); pts.push(q); dir.addScaledVector(S, c1 * .25).addScaledVector(UP, c2 * .2 - .05).normalize(); }
        const nd = tree.nodeAt(b, s), rr = Math.min(.0042, tree.radiusAt(b, s) * .7), cv = new THREE.CatmullRomCurve3(pts); twigs.push(1);
        tube({ id: twigs.length, level: 3, parent: b }, { ptAt: (x, o, tg) => { cv.getPoint(x / L, o); cv.getTangent(x / L, tg); }, rAt: x => lerp(rr, .0012, x / L), len: L, seg: 4, ringGap: L / 4, disp: false, fixedNode: nd });
        if (b.dead) continue; const nl = Math.round(R.range(5, 9) * sp.density * qual.leaves);
        for (let k = 0; k < nl; k++) {
          const u = end || k ? lerp(.22, 1, (k + R() * .5) / nl) : 1; cv.getPoint(u, p); cv.getTangent(u, t); S.crossVectors(t, UP).normalize(); const sd = k % 2 ? 1 : -1;
          const y = t.clone().multiplyScalar(R.range(.2, .8)).addScaledVector(S, sd * R.range(.45, 1)).addScaledVector(UP, R.range(-.95, .10)).normalize(); // hangs outward and down
          const z = UP.clone().multiplyScalar(R.range(.4, 1)).addScaledVector(S, R.norm() * .6).addScaledVector(t, R.norm() * .5); z.addScaledVector(y, -z.dot(y)).normalize(); const x = V().crossVectors(y, z);
          leaves.push({ p: p.clone(), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), k: nd, s: sp.leafSize * R.range(.62, 1.15), r: R(), c: clamp(R() * .75 + noise3(p.x * .9, p.y * .9, p.z * .9) * .7 + .1) });
        }
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aNode', new THREE.Float32BufferAttribute(node, 3)); g.setAttribute('aExt', new THREE.Float32BufferAttribute(ext, 3)); g.setAttribute('aThin', new THREE.Uint8BufferAttribute(thin, 1, true)); g.setIndex(idx);
  // recompute displaced normals but keep the seam continuous
  { const keep = g.attributes.normal.array.slice(); g.computeVertexNormals(); const m = g.attributes.normal.array; for (let i = 0; i < m.length; i += 3) { const d = m[i] * keep[i] + m[i + 1] * keep[i + 1] + m[i + 2] * keep[i + 2]; const w = d > .3 ? .6 : 0; for (let j = 0; j < 3; j++) m[i + j] = lerp(keep[i + j], m[i + j], w); const l = Math.hypot(m[i], m[i + 1], m[i + 2]); m[i] /= l; m[i + 1] /= l; m[i + 2] /= l; } }
  g.boundingSphere = new THREE.Sphere(V(0, 5, 0), 12);

  const vtx = { vp: NODE_GLSL + 'attribute vec3 aNode;attribute vec3 aExt;attribute float aThin;varying vec3 vExt;varying float vPiece;varying vec3 vRest;varying vec3 vWN;varying float vThin;varying float vOwn;', vNormal: 'vOwn=step(uOwn.x-.5,aNode.x)*step(aNode.x,uOwn.y+.5); vec3 objectNormal=normal; vec3 tp=position; float pc; nodeXf(aNode.x,aNode.y,aNode.z,tp,objectNormal,pc); vPiece=pc; vExt=aExt; vThin=aThin; vRest=position; vWN=objectNormal;', vPos: 'vec3 transformed=tp;' };
  const bark = new THREE.MeshStandardMaterial({ map: T[sp.bark + '_c'], normalMap: T[sp.bark + '_n'], roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.25, 1.25), fog: true, alphaToCoverage: true });
  patch(bark, { ...vtx, key: 'bark', uniforms: { ...N, uArd: { value: T[sp.bark + '_r'] } }, fp: 'uniform sampler2D uArd;varying float vThin;varying float vOwn;varying vec3 vExt;varying float vPiece;varying vec3 vRest;varying vec3 vWN;float gMoss;float gSnow;vec3 gArd;', f: {
    map_fragment: `if(fwidth(vPiece)>1e-4) discard; ${FADE} fade=uFade.w>.1?mix(max(core*mix(smoothstep(.04,.16,gap),smoothstep(.24,.42,gap),vOwn),smoothstep(.76,.56,cd)),smoothstep(.38,.62,max(win*mix(smoothstep(.04,.13,gap),smoothstep(.26,.40,gap),vOwn),nearFade)),vThin):vThin*smoothstep(.38,.62,nearFade); fade=max(fade,prey*vThin*.96); @@
      gArd=texture2D(uArd,vMapUv).rgb; float mn=fbm3(vRest*26.); float mf=fbm3(vRest*95.); gMoss=smoothstep(.28,.74,vExt.x*1.05+(mn-.45)*.80+(mf-.45)*.75-(gArd.b-.5)*.45); vec3 mc=mix(vec3(.022,.034,.008),vec3(.150,.180,.034),smoothstep(.25,.75,fbm3(vRest*60.)))*mix(.8,1.25,vn3(vRest*4.));
      diffuseColor.rgb*=mix(.72,1.12,gArd.b); float dry=smoothstep(-.2,-.8,vExt.x); { float dl=dot(diffuseColor.rgb,vec3(.3,.5,.2)); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.150,.118,.088),vec3(.42,.345,.265),clamp(dl*2.6,0.,1.))*mix(.40,1.15,gArd.b)*mix(.8,1.15,mn),dry); } diffuseColor.rgb=mix(diffuseColor.rgb,mc,gMoss);
      if(uSnow>0.){ float dl=dot(diffuseColor.rgb,vec3(.3,.5,.2)); diffuseColor.rgb=mix(vec3(dl),diffuseColor.rgb,.5)*vec3(.60,.57,.58)*mix(.70,1.15,fbm3(vRest*vec3(7.,2.6,7.))*1.1); } gSnow=uSnow*max(smoothstep(.22,.60,vWN.y+(mn-.45)*.6+(.5-gArd.b)*.3),smoothstep(.86,1.08,dot(vWN,vec3(-.62,.10,.78))+(mn-.45)*1.5+(mf-.45)*.5)*.90); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.905,.97),gSnow);`,
    alphatest_fragment: '@@ ' + FADE_A, roughnessmap_fragment: 'float roughnessFactor=mix(mix(gArd.g,.98,gMoss),.62,gSnow);',
    normal_fragment_maps: '@@ normal=normalize(mix(normal,normalize(vNormal),max(gSnow*.7,gMoss*.35)));',
    aomap_fragment: 'float ambientOcclusion=clamp(vExt.y,0.,1.)*mix(.55,1.,gArd.r); reflectedLight.indirectDiffuse*=ambientOcclusion; reflectedLight.indirectSpecular*=ambientOcclusion*ambientOcclusion;' } });
  const mesh = new THREE.Mesh(g, bark); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial(), { key: 'barkD', uniforms: N, vp: NODE_GLSL + 'attribute vec3 aNode;', vPos: 'vec3 transformed=position; vec3 dn=vec3(0,1,0); float pc; nodeXf(aNode.x,aNode.y,aNode.z,transformed,dn,pc);' });
  group.add(mesh);

  if (leaves.length) group.add(leafMesh(leaves, sp, T, N, qual));
  if (moss.length) group.add(mossMesh(moss, N));
  tree.counts = { verts: pos.length / 3, tris: idx.length / 3, leaves: leaves.length, moss: moss.length, nodes: tree.nodes };
  return group;
}

export function leafGeo(hi) { // folded along the midrib, curling at the tip
  const nx = 2, ny = hi ? 3 : 2, p = [], u = [], ix = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = i / nx - .5, y = j / ny; p.push(x, y, Math.abs(x) * .30 - Math.pow(y, 2) * .22 + Math.sin(y * 3.1) * .06); u.push(i / nx, y); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; ix.push(a, a + 1, a + nx + 1, a + nx + 1, a + 1, a + nx + 2); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
export const LEAF_FRAG = /* glsl */`
uniform sampler2D uLc,uLn; uniform vec3 uPal[4]; uniform float uSpc; varying vec2 vLuv; varying vec3 vLeaf; vec4 gL;
vec3 palette(float c){ c=clamp(c,0.,.999)*3.; int i=int(c); float f=c-float(i); return mix(uPal[i],uPal[min(i+1,3)],smoothstep(.2,.8,f)); }
`;
export const LEAF_COLOR = /* glsl */`
 vec2 cell=vec2((uSpc+clamp(vLuv.x,.004,.996))/4.,(clamp(vLuv.y,.004,.996)+floor(vLeaf.y*1.999))*.5); vec4 ln=texture2D(uLn,cell); gL=texture2D(uLc,cell); float al=ln.b;
 diffuseColor.a=al; vec3 base=palette(vLeaf.x+gL.g*.42-.12); base=mix(base,base*vec3(1.25,1.18,.9)+.02,gL.b*.55); base=mix(base,vec3(.16,.085,.035),smoothstep(.62,1.,gL.g)*.75); diffuseColor.rgb=base*(gL.r*1.25)*mix(.72,1.18,fract(vLeaf.y*37.));
`;
// sunlight glowing through the blade: what makes foliage read as real against the light
export const LEAF_TRANS = /* glsl */`
 { float shd=1.;
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  shd=receiveShadow?getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,1.,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]):1.;
 #endif
  vec3 sv=normalize((viewMatrix*vec4(uSun,0.)).xyz); float bk=max(0.,-dot(normal,sv)); float fw=pow(max(0.,dot(-geometryViewDir,sv)),4.); vec3 tc=diffuseColor.rgb*vec3(1.35,1.25,.55); reflectedLight.directDiffuse+=uSunCol*shd*tc*(bk*.42+fw*.35)*(1.-gL.b*.35); reflectedLight.indirectDiffuse+=uSky*diffuseColor.rgb*.18; }
@@`;
function leafMesh(L, sp, T, N, qual) {
  const g = leafGeo(qual.leaves > .9), n = L.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Float32Array(n * 3);
  L.forEach((l, i) => { a.set([l.p.x, l.p.y, l.p.z, l.k], i * 4); b.set([l.q.x, l.q.y, l.q.z, l.q.w], i * 4); c.set([l.c, l.r, l.s], i * 3); });
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iQ', new THREE.InstancedBufferAttribute(b, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(c, 3)); g.instanceCount = n;
  const vp = NODE_GLSL + 'attribute vec4 iP;attribute vec4 iQ;attribute vec3 iC;varying vec2 vLuv;varying vec3 vLeaf;', body = /* glsl */`
   vec3 A=iP.xyz; vec4 nq; nodeXf1(iP.w,A,nq); vec3 wv=windAt(A); float wl=length(wv); float ph=iC.y*61.; float fl=sin(uTime*(7.+iC.y*7.)+ph)*(.10+wl*.55)+sin(uTime*(3.1+iC.y*2.)+ph*1.7)*(.05+wl*.30);
   vec3 lp=position; float ca=cos(fl),sa=sin(fl); lp.xz=mat2(ca,sa,-sa,ca)*lp.xz; vec3 ln=normal; ln.xz=mat2(ca,sa,-sa,ca)*ln.xz; vec3 ax=qrot(nq,qrot(iQ,vec3(0,1,0))); vec3 l=qrot(nq,qrot(iQ,lp))*iC.z; float len=length(l); l+=wv*iC.z*lp.y*(.55+.35*sin(uTime*5.+ph)); l*=len/max(length(l),1e-5);
   vec3 lnw=qrot(nq,qrot(iQ,ln)); lnw=normalize(lnw+wv*.25); vLuv=uv; vLeaf=vec3(iC.x,iC.y,iC.z);`;
  const U = { ...N, uLc: { value: T.leaf_c }, uLn: { value: T.leaf_n }, uPal: { value: sp.pal.map(p => new THREE.Vector3(...p)) }, uSpc: { value: sp.leaf } };
  const m = patch(new THREE.MeshStandardMaterial({ roughness: .62, side: THREE.DoubleSide, alphaTest: .5, alphaToCoverage: true, fog: true }), { key: 'leaf', uniforms: U, vp, vNormal: body + 'vec3 objectNormal=lnw;', vPos: 'vec3 transformed=A+l;', fp: LEAF_FRAG, f: {
    map_fragment: FADE + 'if(uFade.w>0.) fade=max(max(fade,prey*.985),smoothstep(uFade.w>.1?1.15:.95,uFade.w>.1?.65:.40,cd)*.97);' + LEAF_COLOR, alphatest_fragment: '@@ ' + FADE_A, normal_fragment_maps: 'vec2 ln2=(ln.rg*2.-1.)*.55; normal=normalize(normal+ (vec4(ln2.x,ln2.y,0.,0.)).xyz*.6);', lights_fragment_end: LEAF_TRANS } });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
  mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), { key: 'leafD', uniforms: U, vp, vPos: body + 'vec3 transformed=A+l;', fp: LEAF_FRAG, f: { map_fragment: 'vec2 cell=vec2((uSpc+vLuv.x)/4.,(vLuv.y+floor(vLeaf.y*1.999))*.5); if(texture2D(uLn,cell).b<.45) discard;' } });
  return mesh;
}

export const BLADE_LIGHT = /* glsl */`
vec3 bladeLight(vec3 alb,vec3 n,vec3 wp,float ao,float tr){ vec3 v=normalize(cameraPosition-wp); float sh=sunShadow(wp,.0006); float nl=dot(n,uSun); float d=max(0.,nl*.75+.25); float back=pow(max(0.,dot(-v,uSun)),3.)*tr; vec3 amb=mix(uGnd,uSky,n.y*.5+.5)*ao; return alb*(uSunCol*sh*dapple(wp)*(d*.95+back)*mix(.6,1.,ao)+amb*3.1416*.95)*.3183; }`;
function mossMesh(M, N) {
  const p = [], ix = [], R = rng(3); // one tuft: a few curved blades
  for (let b = 0; b < 6; b++) { const a = R() * TAU, r = R() * .8, ox = Math.cos(a) * r, oz = Math.sin(a) * r, f = R() * TAU, w = .16, h = R.range(.6, 1), k = R() * TAU, lx = Math.cos(k) * .5, lz = Math.sin(k) * .5, o = p.length / 3; p.push(ox - Math.cos(f) * w, 0, oz - Math.sin(f) * w, ox + Math.cos(f) * w, 0, oz + Math.sin(f) * w, ox - Math.cos(f) * w * .7 + lx * .35, h * .55, oz - Math.sin(f) * w * .7 + lz * .35, ox + Math.cos(f) * w * .7 + lx * .35, h * .55, oz + Math.sin(f) * w * .7 + lz * .35, ox + lx, h, oz + lz); ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const n = M.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  M.forEach((m, i) => { a.set([m.p.x, m.p.y, m.p.z, m.k], i * 4); const c = .25 + .75 * (m.c ?? 1); b.set([m.n.x * c, m.n.y * c, m.n.z * c, m.h], i * 4); }); /* the length of the normal says how high the cushion stands */ g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iN', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const m = shader({ side: THREE.DoubleSide, uniforms: { ...N }, vertexShader: NODE_GLSL + /* glsl */`attribute vec4 iP;attribute vec4 iN;varying vec3 vW;varying vec3 vN;varying float vH;varying float vR;varying float vK;
   void main(){ vec3 A=iP.xyz; vec4 q; nodeXf1(iP.w,A,q); float nl=length(iN.xyz); vK=(nl-.25)/.75; vec3 n=qrot(q,iN.xyz/nl); vec3 s=normalize(cross(n,vec3(.31,.2,.93))),t=cross(n,s); float h=iN.w; { vec3 cv=A-cameraPosition,cc=uFade.xyz-cameraPosition; float t=clamp(dot(cv,cc)/dot(cc,cc),.02,1.); vec3 o=cv/t-cc; o-=uFadeA*clamp(dot(o,uFadeA)/max(dot(uFadeA,uFadeA),1e-6),-1.,1.); h*=smoothstep(.22,.62,length(cv))*(1.-(1.-smoothstep(uFade.w*.5,uFade.w,length(o)))*smoothstep(.10,.24,(1.-t)*length(cc))*step(.001,uFade.w)); } vH=position.y; vR=h13(iP.xyz*91.); vec3 w=windAt(A)*.35; vec3 up=normalize(n+vec3(0,.35,0)); vec3 p=A-n*.002+(s*position.x+t*position.z)*h*.95+up*position.y*h*(1.+vR*.4)+w*position.y*position.y*h; vW=p; vN=normalize(n+(s*position.x+t*position.z)*.7); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: BLADE_LIGHT + /* glsl */`varying vec3 vW;varying vec3 vN;varying float vH;varying float vR;varying float vK; void main(){ vec3 c=mix(vec3(.025,.040,.006),mix(mix(vec3(.055,.090,.010),vec3(.10,.125,.014),vR),mix(vec3(.19,.25,.030),vec3(.30,.30,.045),vR),smoothstep(.45,1.,vK)),smoothstep(.0,1.,vH)); c=mix(c,vec3(.8,.84,.9),uSnow*smoothstep(.3,.8,vN.y)*vH); vec3 L=bladeLight(c,normalize(vN),vW,mix(.35,1.,vH),1.1); gl_FragColor=vec4(fogApply(L,vW,cameraPosition),1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}

/** Pale torn fibres on both faces of a break. */
export function splinters(tree, P, seedN = 1) {
  const R = rng(seedN + P.node), k = P.node, par = tree.par[k], r = tree.r[k], c = V().fromArray(tree.rest, k * 3), a = V().fromArray(tree.rest, par * 3), t = c.clone().sub(a).normalize(), m = a.clone().lerp(c, .5), s = V().crossVectors(t, UP).normalize(), u = V().crossVectors(s, t), pos = [], node = [], nor = [], ix = [];
  for (const [nd, sg] of [[par, 1], [k, -1]]) for (let i = 0; i < 16; i++) { const f = R() * TAU, q = Math.sqrt(R()) * r * .85, o = m.clone().addScaledVector(s, Math.cos(f) * q).addScaledVector(u, Math.sin(f) * q).addScaledVector(t, -sg * .012), L = R.range(.012, .06) * (.6 + r * 16), w = r * R.range(.18, .4), g2 = R() * TAU, b = pos.length / 3; for (let j = 0; j < 3; j++) { const e = g2 + j * 2.09, p = o.clone().addScaledVector(s, Math.cos(e) * w).addScaledVector(u, Math.sin(e) * w); pos.push(p.x, p.y, p.z); nor.push(...s.clone().multiplyScalar(Math.cos(e)).addScaledVector(u, Math.sin(e)).toArray()); } const e = o.addScaledVector(t, sg * L).addScaledVector(s, R.norm() * w); pos.push(e.x, e.y, e.z); nor.push(t.x * sg, t.y * sg, t.z * sg); for (let j = 0; j < 4; j++) node.push(nd, nd, 0); ix.push(b, b + 1, b + 3, b + 1, b + 2, b + 3, b + 2, b, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aNode', new THREE.Float32BufferAttribute(node, 3)); g.setIndex(ix);
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: .9, side: THREE.DoubleSide, fog: true }), { key: 'spl', uniforms: { uNodes: { value: tree.texture } }, vp: NODE_GLSL + 'attribute vec3 aNode;', vNormal: 'vec3 objectNormal=normal; vec3 tp=position; float pc; nodeXf(aNode.x,aNode.y,aNode.z,tp,objectNormal,pc);', vPos: 'vec3 transformed=tp;' });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; tree.group.add(mesh); return mesh;
}
