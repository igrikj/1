// Материалы таракана: кожа с подсветкой насквозь, глаза, рот, крылья.
import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';

export const roachU = {
  uSunV: { value: new THREE.Vector3(0, 1, 0) },     // направление на солнце (в системе вида)
  uSunC: { value: new THREE.Color(1, 1, 1) },
  uRimC: { value: new THREE.Color(0.75, 0.9, 1.2) },
  uBounce: { value: new THREE.Color(0.32, 0.5, 0.06) },
  uUpV: { value: new THREE.Vector3(0, 1, 0) },
  uPupil: { value: 1 },
  uGap: { value: 0 },
  uTime: { value: 0 },
  uFlash: { value: 0 },
};

const HEAD = 'vec3(0.0, 2.17, 0.06)';

export function patch(mat, { vs = '', vsMain = '', fs = '', color = '', normal = '', rough = '', light = '' }) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, roachU);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBind; varying vec3 vBindN;\n${vs}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = position; vBindN = normal;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${vsMain}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBind; varying vec3 vBindN;
        uniform vec3 uSunV, uSunC, uRimC, uBounce, uUpV; uniform float uPupil, uGap, uTime, uFlash;\n${GLSL_NOISE}\n${fs}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <aomap_fragment>', `
        #ifdef USE_COLOR_ALPHA
          float bakedAO = vColor.a;
        #else
          float bakedAO = 1.0;
        #endif
        reflectedLight.indirectDiffuse *= bakedAO;
        reflectedLight.indirectSpecular *= bakedAO * bakedAO;
        reflectedLight.directDiffuse *= mix(0.55, 1.0, bakedAO);
        float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float ndl = dot(normal, uSunV);
        float up = dot(normal, uUpV);
        ${light}`)
      .replace('#include <opaque_fragment>', `outgoingLight += uFlash * vec3(1.0, 0.9, 0.8) * (0.3 + pow(1.0 - ndv, 2.0));\n#include <opaque_fragment>`);
  };
  return mat;
}

// мягкое рассеяние под кожей + контровой свет + зелёный отсвет мяча снизу
export const SKIN_LIGHT = `
  float wrap = clamp((ndl + 0.55) / 1.55, 0.0, 1.0) - clamp(ndl, 0.0, 1.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * wrap * vec3(1.0, 0.52, 0.16) * 0.7 * bakedAO;
  float fr = pow(1.0 - ndv, 3.0);
  reflectedLight.directSpecular += uRimC * fr * smoothstep(-0.35, 0.8, up) * 0.55 * bakedAO;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * smoothstep(0.2, -0.9, up) * 0.55 * bakedAO;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.62, 0.15) * fr * 0.22;`;

export function makeRoachMaterials() {
  const skin = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, envMapIntensity: 0.75 }), {
    normal: `
      { // микрорельеф кожи
        vec3 q = vBind * 46.0;
        float e = 0.6;
        float n0 = vnoise(q) + 0.5 * vnoise(q * 2.3);
        vec3 g = vec3(vnoise(q + vec3(e,0,0)) + 0.5*vnoise(q*2.3+vec3(e,0,0)), vnoise(q + vec3(0,e,0)) + 0.5*vnoise(q*2.3+vec3(0,e,0)), vnoise(q + vec3(0,0,e)) + 0.5*vnoise(q*2.3+vec3(0,0,e))) - n0;
        vec3 gv = (viewMatrix * vec4(g, 0.0)).xyz;
        normal = normalize(normal - (gv - normal * dot(gv, normal)) * 0.16);
      }`,
    rough: `roughnessFactor = clamp(roughnessFactor + (vnoise(vBind * 24.0) - 0.5) * 0.22, 0.2, 1.0);`,
    light: SKIN_LIGHT,
  });

  const wings = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, side: THREE.DoubleSide, envMapIntensity: 1.0 }), {
    light: SKIN_LIGHT + `
      float back = clamp(-ndl * 0.8 + 0.2, 0.0, 1.0);
      reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * back * vec3(1.6, 0.5, 0.15) * 0.8;`,
  });

  const membrane = patch(new THREE.MeshStandardMaterial({ color: 0xffe2b0, roughness: 0.2, transparent: true, depthWrite: false, side: THREE.DoubleSide }), {
    vs: 'varying vec2 vWuv;', vsMain: 'vWuv = uv;', fs: 'varying vec2 vWuv;',
    color: `
      float v1 = abs(sin(vWuv.x * 9.0 + vWuv.y * 1.6));
      float v2 = abs(sin(vWuv.y * 22.0 + vWuv.x * vWuv.x * 5.0));
      float vein = max(smoothstep(0.16, 0.02, v1), smoothstep(0.1, 0.0, v2) * 0.7);
      vein = max(vein, smoothstep(0.9, 1.0, abs(vWuv.x)));
      diffuseColor.rgb = mix(vec3(1.0, 0.85, 0.6), vec3(0.45, 0.16, 0.04), vein);
      diffuseColor.a = mix(0.34, 0.8, vein);`,
    light: `
      float fr = pow(1.0 - ndv, 2.0);
      reflectedLight.directSpecular += (0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + vWuv.y * 9.0 + ndv * 6.0)) * (0.12 + fr * 0.4);`,
  });

  const eyes = patch(new THREE.MeshStandardMaterial({ roughness: 0.12, envMapIntensity: 0.7 }), {
    color: `
      vec3 d = normalize(vBindN);
      float th = acos(clamp(d.z, -1.0, 1.0));
      float a = atan(d.y, d.x);
      float IR = 0.55, PR = 0.3 * uPupil;
      float aa = fwidth(th) + 0.012;
      vec3 scl = mix(vec3(0.93, 0.91, 0.87), vec3(0.80, 0.55, 0.42), smoothstep(0.75, 1.5, th) * 0.75);
      float fib = vnoise(vec3(cos(a) * 7.0, sin(a) * 7.0, th * 5.0)) * 0.6 + vnoise(vec3(cos(a) * 19.0, sin(a) * 19.0, th * 3.0)) * 0.4;
      vec3 iris = mix(vec3(0.085, 0.022, 0.006), vec3(0.36, 0.105, 0.016), smoothstep(0.12, 0.85, fib));
      iris *= 0.55 + 1.1 * smoothstep(0.5, -0.9, d.y / max(sin(th), 0.05)) ;
      iris *= mix(1.0, 0.22, smoothstep(IR - 0.15, IR, th));
      vec3 c = mix(iris, scl, smoothstep(IR - aa, IR + aa, th));
      c = mix(vec3(0.004), c, smoothstep(PR - aa, PR + aa, th));
      c *= mix(1.0, 0.55, smoothstep(0.15, 0.95, d.y));                      // тень от века
      diffuseColor.rgb = c;`,
    light: `
      // блики как в мультфильме: крупный от солнца и мягкий от неба
      reflectedLight.directSpecular += vec3(2.6) * smoothstep(0.978, 0.984, dot(normal, normalize(vec3(-0.30, 0.34, 0.89))));
      reflectedLight.directSpecular += vec3(0.35, 0.5, 0.65) * smoothstep(0.990, 0.997, dot(normal, normalize(vec3(0.26, -0.24, 0.93))));`,
  });

  const mouth = patch(new THREE.MeshStandardMaterial({ roughness: 0.25, envMapIntensity: 0.5, side: THREE.DoubleSide }), {
    vs: 'varying vec2 vMuv; varying vec3 vMp; varying vec3 vTx; varying vec3 vTy;',
    vsMain: `vMuv = uv; vMp = transformed - ${HEAD};
      #ifdef USE_SKINNING
        mat4 sm = boneMatX * skinWeight.x;
        vTx = (modelViewMatrix * sm * vec4(1.0, 0.0, 0.0, 0.0)).xyz; vTy = (modelViewMatrix * sm * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      #endif`,
    fs: 'varying vec2 vMuv; varying vec3 vMp; varying vec3 vTx; varying vec3 vTy;',
    color: `
      vec3 V = normalize(vViewPosition);
      vec2 par = -vec2(dot(V, normalize(vTx)), dot(V, normalize(vTy)));
      vec2 p = vMp.xy;
      vec2 pt = p + par * 0.028;                                              // зубы чуть глубже губ
      float mid = pt.y - mix(-0.262 + pt.x * 0.1 + pt.x * pt.x * 0.7, -0.27, clamp(uGap * 6.0, 0.0, 1.0));
      float w = 0.056;
      float tx = pt.x / w + (mid > 0.0 ? 0.0 : 0.5);
      float fx = abs(fract(tx) - 0.5) * 2.0;
      float row = abs(mid) - uGap;                                            // >0 — внутри ряда зубов
      float round_ = row - 0.012 * pow(fx, 4.0);
      float tooth = smoothstep(0.0, 0.006, round_) * smoothstep(1.0, 0.86, fx);
      vec3 tc = vec3(0.92, 0.87, 0.76) * (0.72 + 0.28 * smoothstep(1.0, 0.2, fx)) * (0.8 + 0.2 * smoothstep(0.0, 0.03, row));
      vec2 pd = p + par * 0.11;
      vec3 deep = mix(vec3(0.05, 0.006, 0.006), vec3(0.62, 0.09, 0.08), smoothstep(0.02, -0.01, length((pd - vec2(0.0, -0.36)) * vec2(0.75, 1.0)) - 0.1) * step(0.03, uGap));
      deep = mix(vec3(0.30, 0.13, 0.07), deep, smoothstep(0.0, 0.03, uGap));
      vec3 c = mix(deep, tc, tooth);
      float edge = min(min(vMuv.y, 1.0 - vMuv.y) * 2.4, (1.0 - abs(vMuv.x)) * 2.2);
      c *= mix(0.28, 1.0, smoothstep(0.0, 0.55, edge)) * mix(1.0, 0.72, smoothstep(0.55, 1.0, vMuv.y));
      diffuseColor.rgb = c;`,
  });
  const lips = skin;
  return { skin, wings, membrane, eyes, mouth, lips };
}
