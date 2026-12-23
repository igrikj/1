// Свет комнаты. Прямое солнце считается на лету, отражённый свет запечён трассировщиком (tools/bake.js).
import * as THREE from 'three';
export const SUN = new THREE.Vector3(-0.72, 0.5, 0.2).normalize(), SUN_I = 9, SUN_C = '#ffd9a8';
export const DOOR = { x: -34.9, step: 15, half: 5.6, y0: 4, y1: 100, bar: 11 }; // три балконные двери в левой стене
export const VOL = { min: [-35, 0, -25], max: [35, 16, 25], n: [34, 8, 24] };
const f = (v) => v.toFixed(5), D = DOOR;
// Доля солнца в точке: луч идёт назад к дверям, переплёт размывается тем сильнее, чем он дальше.
export const GOBO = `
const vec3 SUN_D = vec3(${SUN.toArray().map(f)});
float goboBar(float d, float hw, float s){ return smoothstep(-s, s, hw - abs(d)) * min(1.0, hw * 1.6 / s); }
float goboAt(vec3 w){ float t = max(0.0, (w.x - (${f(D.x)})) / -SUN_D.x), y = w.y + SUN_D.y * t, z = w.z + SUN_D.z * t, s = 0.06 + 0.011 * t;
  float q = mod(z + ${f(D.step / 2)}, ${f(D.step)}) - ${f(D.step / 2)};
  float g = smoothstep(-s, s, ${f(D.half)} - abs(q)) * step(abs(z), ${f(D.step * 1.5)}) * smoothstep(-s, s, y - ${f(D.y0)});
  g *= 1.0 - goboBar(q, 0.42, s); g *= 1.0 - goboBar(mod(y - ${f(D.y0)} + ${f(D.bar / 2)}, ${f(D.bar)}) - ${f(D.bar / 2)}, 0.24, s); return g; }
`;
const N = VOL.n, PROBE = `
uniform highp sampler3D tPr, tPg, tPb;
vec3 probeE(vec3 w, vec3 n){ vec3 p = w + n * 0.5; vec3 c = vec3((p.x - (${f(VOL.min[0])})) / ${f(VOL.max[0] - VOL.min[0])}, sqrt(clamp(p.y / ${f(VOL.max[1])}, 0.0, 1.0)), (p.z - (${f(VOL.min[2])})) / ${f(VOL.max[2] - VOL.min[2])});
  c = (clamp(c, 0.0, 1.0) * vec3(${N.map((v) => f(v - 1))}) + 0.5) / vec3(${N.map(f)}); vec4 r = texture(tPr, c), g = texture(tPg, c), b = texture(tPb, c), q = vec4(n, 1.0);
  return max(vec3(dot(r, q), dot(g, q), dot(b, q)), vec3(r.w, g.w, b.w) * 0.12); }
`;
/** Меняет общие куски шейдеров three.js; вызывать до первого кадра. */
export function installLight(bake) {
  const C = THREE.ShaderChunk, sub = (k, a, b) => { if (!C[k].includes(a)) throw new Error('Не найдено место в шейдере ' + k); C[k] = C[k].replace(a, b); };
  C.envmap_common_pars_fragment = GOBO + '\nfloat gobo = 1.0; vec3 worldP = vec3(0.0);\n' + C.envmap_common_pars_fragment;
  C.lights_fragment_begin = 'worldP = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition; gobo = goboAt(worldP);\n' + C.lights_fragment_begin;
  sub('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= gobo;');
  if (!bake) return;
  C.envmap_physical_pars_fragment = PROBE + C.envmap_physical_pars_fragment;
  sub('envmap_physical_pars_fragment', 'return PI * envMapColor.rgb * envMapIntensity;', 'return probeE(worldP, worldNormal) * envMapIntensity;');
  // отражение берётся из снимка комнаты с поправкой на место и гаснет там, куда свет не доходит
  sub('envmap_physical_pars_fragment', 'vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );', `vec3 pv = mix(vec3(-35.0, 0.0, -25.0), vec3(35.0, 60.0, 25.0), step(0.0, reflectVec)); vec3 pt = (pv - worldP) / (reflectVec + 1e-5); reflectVec = normalize(worldP + reflectVec * max(0.0, min(min(pt.x, pt.y), pt.z)) - vec3(0.0, 6.0, 0.0));
    vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness ); envMapColor.rgb *= clamp(dot(probeE(worldP, inverseTransformDirection(normal, viewMatrix)), vec3(0.4)) / ${f(bake.mean)}, 0.12, 1.3);`);
  Object.assign(THREE.ShaderLib.physical.uniforms, { tPr: { value: bake.probe[0] }, tPg: { value: bake.probe[1] }, tPb: { value: bake.probe[2] } });
}
export function readBake(bytes) {
  const buf = bytes.slice().buffer, hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)).trim()); let o = 4 + hl; const n = h.vol[0] * h.vol[1] * h.vol[2] * 4;
  const probe = [0, 1, 2].map(() => { const t = new THREE.Data3DTexture(new Uint16Array(buf, o, n), ...h.vol); o += n * 2; t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; });
  const floor = new THREE.DataTexture(new Uint16Array(buf, o, h.floor[0] * h.floor[1] * 4), ...h.floor, THREE.RGBAFormat, THREE.HalfFloatType); floor.minFilter = floor.magFilter = THREE.LinearFilter; floor.needsUpdate = true;
  return { probe, floor, mean: h.mean };
}
