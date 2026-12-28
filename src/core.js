// Shared maths, random numbers, wind model and GLSL used by every material.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

export function rng(seed) { // mulberry32: identical on every client, so a seed is a whole tree
  let a = seed >>> 0;
  const f = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f(); f.int = (a, b) => Math.floor(f.range(a, b + 1)); f.pick = l => l[Math.floor(f() * l.length)];
  f.norm = () => (f() + f() + f() + f() - 2) * 1.2;
  return f;
}
const P = (() => { const r = rng(7), p = [...Array(256).keys()]; for (let i = 255; i; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return p.concat(p); })();
const h1 = i => P[i & 255] / 255;
export function noise1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(h1(i), h1(i + 1), u) * 2 - 1; }
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const H = (i, j, k) => P[P[P[X + i & 255] + (Y + j & 255)] + (Z + k & 255)] / 255;
  return lerp(lerp(lerp(H(0, 0, 0), H(1, 0, 0), u), lerp(H(0, 1, 0), H(1, 1, 0), u), v), lerp(lerp(H(0, 0, 1), H(1, 0, 1), u), lerp(H(0, 1, 1), H(1, 1, 1), u), v), w) * 2 - 1;
}

// ---------------------------------------------------------------- wind
export class Wind {
  constructor() { this.base = .35; this.gustiness = .6; this.dir = new THREE.Vector3(1, 0, .2).normalize(); this.vec = new THREE.Vector3(); this.t0 = 0; this.power = 0; this.gust = 0; this.seed = 0; }
  peek(t) { return Math.pow(clamp(.5 + .75 * noise1(t * .27 + (this.seed % 997) * 1.7)), 2.2); } // the gust that is on its way
  // deterministic in (seed, time): every player in a room feels the same gusts
  sample(t) {
    const s = this.seed % 997;
    const slow = .5 + .5 * noise1(t * .11 + s), g = Math.pow(clamp(.5 + .75 * noise1(t * .27 + s * 1.7)), 2.2), fl = .5 + .5 * noise1(t * 1.3 + s * .3);
    this.gust = g; this.power = this.base * (.35 + .65 * slow) + this.gustiness * g * (.75 + .25 * fl);
    const a = .8 * noise1(t * .045 + s * 2.1) + s;
    this.dir.set(Math.cos(a), 0, Math.sin(a)); this.vec.copy(this.dir).multiplyScalar(this.power); return this.vec;
  }
}

// ---------------------------------------------------------------- shared uniforms
const V4 = (x = 0, y = 0, z = 0, w = 0) => new THREE.Vector4(x, y, z, w);
export const G = {
  uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(.4, .6, .5).normalize() }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uSky: { value: new THREE.Color(.5, .6, .7) }, uGnd: { value: new THREE.Color(.2, .18, .15) },
  uFog: { value: V4(.02, .12, 0, 0) }, uFogCol: { value: new THREE.Color(.6, .65, .7) }, uFogSun: { value: V4(1, .9, .7, .5) },
  uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 }, uShadowTx: { value: 1 / 2048 },
  uFade: { value: V4(0, 0, 0, 0) }, uFadeA: { value: new THREE.Vector3() }, uPrey: { value: V4(0, 0, 0, 0) }, uOwn: { value: new THREE.Vector3(-9, -9, 0) }, uSnow: { value: 0 }, uRim: { value: 0 }, uWet: { value: 0 }, uDapple: { value: 0 }, uGobo: { value: new THREE.Vector2(.46, .60) }, uFarS: { value: null }, uCats: { value: Array.from({ length: 8 }, () => V4(0, -99, 0, .2)) },
};

export const GLSL_COMMON = /* glsl */`
uniform float uTime; uniform vec3 uWind; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uGnd;
uniform vec4 uFog; uniform vec3 uFogCol; uniform vec4 uFogSun; uniform vec4 uFade; uniform vec3 uFadeA; uniform vec4 uPrey; uniform vec3 uOwn; uniform float uSnow,uRim; uniform float uDapple; uniform vec2 uGobo; uniform vec4 uCats[8]; uniform sampler2D uFarS;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+1.),f.x),f.y);}
float vn3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+1.),f.x),f.y),f.z);}
float fbm2(vec2 p){return vn2(p)*.5+vn2(p*2.03+17.)*.25+vn2(p*4.1+5.)*.125+vn2(p*8.2+31.)*.0625;}
float fbm3(vec3 p){return vn3(p)*.5+vn3(p*2.03+17.)*.25+vn3(p*4.1+5.)*.125;}
vec3 qrot(vec4 q,vec3 v){vec3 t=2.*cross(q.xyz,v);return v+q.w*t+cross(q.xyz,t);}
// travelling gust field: what bends the leaves, the fur, the moss and the grass
vec3 windAt(vec3 p){ vec3 d=uWind; float g=vn2(p.xz*.55-d.xz*uTime*.0-uTime*vec2(.9,.55))*1.1+vn3(p*3.1+vec3(uTime*2.3,uTime*1.1,-uTime*1.7))*.55; return d*g+vec3(vn3(p*5.+uTime*3.1)-.5,vn3(p*5.3-uTime*2.7)-.5,vn3(p*4.7+uTime*2.9+9.)-.5)*length(d)*.55; }
// blades and fronds lean away from a passing cat (two points along each body)
vec2 catPush(vec3 p){ vec2 s=vec2(0.); for(int i=0;i<8;i++){ vec2 d=p.xz-uCats[i].xz; float l=length(d); if(l<uCats[i].w&&abs(p.y-uCats[i].y)<.3) s+=d/(l+.02)*(1.-l/uCats[i].w)*1.7; } return s; }
// light falling through the unseen canopy above: soft moving patches
float farShade(vec2 q,float r){ vec2 u=q/72.+.5; vec2 e=smoothstep(vec2(0.),vec2(.04),u)*smoothstep(vec2(1.),vec2(.96),u); return mix(1.,textureLod(uFarS,u,1.3).r,e.x*e.y*mix(.30,.92,smoothstep(1.5,6.,r))); }
// the same holes in the crown overhead light the ground and carve the beams in the air
float canopy(vec2 q,float fine){ q+=uWind.xz*.12*sin(uTime*.9+q.x*.4); return smoothstep(uGobo.x,uGobo.y,vn2(q*.27+2.)*.58+vn2(q*.95+9.)*.42+fine); }
float dapple(vec3 p){ vec2 q=p.xz-uSun.xz/max(uSun.y,.2)*p.y; float r=length(p.xz),fs=farShade(q,r); if(uDapple<=0.) return fs; float near=smoothstep(1.2,5.,r); return fs*mix(1.,mix(.05,1.18,canopy(q,(vn2(q*4.6+3.)-.5)*.13)),uDapple*mix(.6,1.,near)); }
vec3 fogApply(vec3 c,vec3 wp,vec3 cam){ vec3 v=wp-cam; float d=length(v); vec3 r=v/max(d,1e-4); float by=uFog.y*v.y; float od=uFog.x*exp(-uFog.y*max(cam.y,-2.))*max(d-2.2,0.)*(abs(by)>1e-3?(1.-exp(-by))/by:1.); float T=exp(-od); float m=max(dot(r,uSun),0.); vec3 f=uFogCol*(.92+.16*r.y)+uFogSun.rgb*uFogSun.a*(pow(m,5.)*.55+pow(m,28.)*.8); return c*T+f*(1.-T); }
`;
export const GLSL_SHADOW = /* glsl */`
uniform highp sampler2DShadow uShadow; uniform mat4 uShadowM; uniform float uShadowOn; uniform float uShadowTx;
float sunShadow(vec3 wp,float bias){ if(uShadowOn<.5) return 1.; vec4 s=uShadowM*vec4(wp,1.); s.xyz/=s.w; if(any(lessThan(s.xyz,vec3(.001)))||any(greaterThan(s.xyz,vec3(.999)))) return 1.; s.z-=bias; float d=uShadowTx*.62;
 return .2*(texture(uShadow,s.xyz)+texture(uShadow,vec3(s.xy+d*vec2(1.,2.),s.z))+texture(uShadow,vec3(s.xy+d*vec2(-2.,1.),s.z))+texture(uShadow,vec3(s.xy+d*vec2(-1.,-2.),s.z))+texture(uShadow,vec3(s.xy+d*vec2(2.,-1.),s.z))); }
`;

// Every material goes through the same analytic height fog
const C = THREE.ShaderChunk;
// there is no temporal filter here, so a fixed kernel beats per-pixel rotation that would show as a weave
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replaceAll('interleavedGradientNoise( gl_FragCoord.xy ) * PI2', '0.6');
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\n{ vec4 fw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nfw=instanceMatrix*fw;\n#endif\nvFogW=(modelMatrix*fw).xyz; }\n#endif';
C.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb=fogApply(gl_FragColor.rgb,vFogW,cameraPosition);\n#endif';

export function bindG(u) { for (const k in G) u[k] = G[k]; return u; }
/** Patch a built-in material: vp/fp = declarations, the rest replace or follow shader chunks. */
export function patch(mat, o) {
  mat.onBeforeCompile = sh => {
    bindG(sh.uniforms); Object.assign(sh.uniforms, o.uniforms || {});
    let v = sh.vertexShader, f = sh.fragmentShader;
    v = v.replace('#include <common>', '#include <common>\n' + GLSL_COMMON + (o.vp || ''));
    if (o.vNormal) v = v.replace('#include <beginnormal_vertex>', o.vNormal);
    v = v.replace('#include <begin_vertex>', o.vPos || '#include <begin_vertex>');
    if (o.vEnd) v = v.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + o.vEnd);
    f = f.replace('#include <common>', '#include <common>\n' + GLSL_COMMON + (o.shadow ? GLSL_SHADOW : '') + (o.fp || ''));
    for (const [k, c] of Object.entries(o.f || {})) f = f.replace(`#include <${k}>`, c.replace('@@', `\n#include <${k}>\n`));
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => o.key || 'k' + (o._id ||= Math.random());
  return mat;
}
/** Free-form shader with the common header, fog and sun shadow available. */
export function shader(o) {
  const u = bindG(o.uniforms || {});
  return new THREE.ShaderMaterial({ ...o, uniforms: u, fog: false, vertexShader: GLSL_COMMON + o.vertexShader, fragmentShader: GLSL_COMMON + GLSL_SHADOW + o.fragmentShader });
}

// ---------------------------------------------------------------- loading
const TL = new THREE.TextureLoader();
export const stats = { total: 0, done: 0, on: null };
const track = p => { stats.total++; return p.then(r => { stats.done++; stats.on?.(); return r; }); };
export function tex(name, { srgb = false, wrap = true, aniso = 8 } = {}) {
  return track(new Promise((ok, no) => TL.load('assets/' + name + '.webp', t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; ok(t); }, undefined, no)));
}
export const json = u => track(fetch('assets/' + u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }));
export const image = u => track(new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'assets/' + u; }));
export function pixels(img, w = img.width, h = img.height) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; }
