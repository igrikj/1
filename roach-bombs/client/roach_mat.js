// Из игры «Таракан на мяче». Щель рта стала своей у каждого таракана (vGap), кости считает crowd.js.
// Материалы таракана: кожа с подсветкой насквозь, глаза, рот, крылья.
import * as THREE from 'three';
import { GLSL_NOISE } from './glsl.js';

export const roachU = {
  uSunV: { value: new THREE.Vector3(0, 1, 0) },     // направление на солнце (в системе вида)
  uSunC: { value: new THREE.Color(1, 1, 1) },
  uRimC: { value: new THREE.Color(0.55, 0.6, 0.7) },
  uBounce: { value: new THREE.Color(0.30, 0.13, 0.05) },
  uUpV: { value: new THREE.Vector3(0, 1, 0) },
  uPupil: { value: 1 },
  uTime: { value: 0 },
  uFlash: { value: 0 },
};

const MOUTH = 'vec3(0.0, 1.885, 0.36)';

let uid = 0;
export function patch(mat, { vs = '', vsMain = '', fs = '', color = '', normal = '', rough = '', light = '' }) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, roachU);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBind; varying vec3 vBindN;\n${vs}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = position; vBindN = normal;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${vsMain}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBind; varying vec3 vBindN;
        uniform vec3 uSunV, uSunC, uRimC, uBounce, uUpV; uniform float uPupil, uTime, uFlash; varying float vGap, vKind;\n${GLSL_NOISE}\n${fs}`)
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
        float amb = clamp(dot(probeE(worldP, inverseTransformDirection(normal, viewMatrix)), vec3(0.33)) * 0.6 * envMapIntensity, 0.0, 1.2);
        ${light}`)
      .replace('#include <opaque_fragment>', `outgoingLight += uFlash * vec3(1.0, 0.9, 0.8) * (0.3 + pow(1.0 - ndv, 2.0));\n#include <opaque_fragment>`);
  };
  const id = 'p' + uid++; mat.customProgramCacheKey = () => id;     // иначе three.js переиспользует чужой шейдер
  return mat;
}

// мягкое рассеяние под кожей + контровой свет + зелёный отсвет мяча снизу
export const SKIN_LIGHT = `
  float wrap = clamp((ndl + 0.55) / 1.55, 0.0, 1.0) - clamp(ndl, 0.0, 1.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * gobo * wrap * vec3(1.0, 0.52, 0.16) * 0.7 * bakedAO;
  float fr = pow(1.0 - ndv, 3.0);
  reflectedLight.directSpecular += uRimC * amb * fr * smoothstep(-0.35, 0.8, up) * 0.55 * bakedAO;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * amb * smoothstep(0.2, -0.9, up) * 0.55 * bakedAO;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.62, 0.15) * fr * 0.22 * amb;`;

// зернистость: возмущаем нормаль градиентом шума
const BUMP = (freq, amp, k2 = 2.3) => `
      { vec3 q = vBind * ${freq.toFixed(1)}; float e = 0.6;
        float n0 = vnoise(q) + 0.5 * vnoise(q * ${k2.toFixed(1)});
        vec3 g = vec3(vnoise(q + vec3(e,0,0)) + 0.5*vnoise(q*${k2.toFixed(1)}+vec3(e,0,0)), vnoise(q + vec3(0,e,0)) + 0.5*vnoise(q*${k2.toFixed(1)}+vec3(0,e,0)), vnoise(q + vec3(0,0,e)) + 0.5*vnoise(q*${k2.toFixed(1)}+vec3(0,0,e))) - n0;
        vec3 gv = (viewMatrix * vec4(g, 0.0)).xyz;
        normal = normalize(normal - (gv - normal * dot(gv, normal)) * ${amp.toFixed(3)}); }`;

export function makeRoachMaterials() {
  const skin = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, envMapIntensity: 0.65 }), {
    fs: `
      float gr(float d, float w){ return exp(-(d / w) * (d / w)); }
      // мелкие складки: брюшко, лоб, сгибы лап. Возвращает глубину 0..1
      float folds(vec3 p){
        float ax = abs(p.x), f = 0.0, m = smoothstep(0.10, 0.27, p.z) * smoothstep(1.74, 1.66, p.y) * smoothstep(0.47, 0.38, ax);
        float arc = 0.055 * (1.0 - (ax / 0.42) * (ax / 0.42));
        f += m * (0.7 * gr(p.y - 1.60 + arc, 0.012) + gr(p.y - 1.405 + arc, 0.013) + 0.9 * gr(p.y - 1.215 + arc, 0.013) + 0.8 * gr(p.y - 1.015 + arc * 0.8, 0.012));
        float fm = smoothstep(0.12, 0.04, ax) * step(0.1, p.z);
        f += 0.5 * fm * (gr(p.y - 2.292 - 0.012 * cos(p.x * 26.0), 0.007) + 0.7 * gr(p.y - 2.327 - 0.010 * cos(p.x * 30.0), 0.006));
        f += 0.55 * gr(length((p - vec3(sign(p.x) * 0.232, 1.90, 0.275)) * vec3(1.0, 1.0, 0.6)) - 0.193, 0.011) * step(0.2, p.z) * smoothstep(1.92, 1.80, p.y);
        float arm = step(0.33, ax) * step(p.y, 1.72) * smoothstep(0.13, 0.11, abs(p.z - 0.03)) * step(ax, 0.56);
        f += 0.6 * arm * (gr(p.y - 1.345 + p.x * 0.12, 0.008) + gr(p.y - 1.312 + p.x * 0.12, 0.007) + gr(p.y - 0.968, 0.007) + 0.7 * gr(p.y - 0.942, 0.006));
        float leg = step(p.y, 0.62) * smoothstep(-0.09, 0.03, p.z);
        f += 0.6 * leg * (gr(p.y - 0.535, 0.009) + gr(p.y - 0.505, 0.009) + gr(p.y - 0.472, 0.007) + gr(p.y - 0.205, 0.008) + 0.7 * gr(p.y - 0.178, 0.007));
        return f;
      }
      float freckle(vec3 p){                                                // веснушки: щёки и лоб
        vec2 q = p.xy * 34.0, c = floor(q); float r = 0.0;
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 k = c + vec2(i, j); float h = hash13(vec3(k, 3.0)); vec2 o = vec2(hash13(vec3(k, 7.0)), hash13(vec3(k, 9.0)));
          r = max(r, step(0.62, h) * smoothstep(0.22 + 0.16 * h, 0.08, length(q - k - o))); }
        float ax = abs(p.x); return r * step(0.1, p.z) * max(smoothstep(0.11, 0.04, length(vec2(ax - 0.245, p.y - 1.95) * vec2(1.0, 1.4))), 0.7 * smoothstep(0.12, 0.05, length(vec2(ax, (p.y - 2.29) * 1.6))));
      }`,
    color: `int kd = int(vKind + 0.5); if (kd == 1) diffuseColor.rgb *= vec3(0.42, 0.34, 0.34); else if (kd == 2) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1))) * vec3(1.25, 0.95, 0.42), 0.75); else if (kd == 3) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1))) * vec3(1.6, 1.25, 1.12), 0.8);
      float fold = folds(vBind); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.42, 0.34), clamp(fold, 0.0, 1.0) * 0.62); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.46, 0.36), freckle(vBind) * 0.75);`,
    normal: BUMP(64, 0.06) + `
      { float H = -folds(vBind) * 0.0085; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
        vec3 g = sign(det) * (dFdx(H) * r1 + dFdy(H) * r2); normal = normalize(abs(det) * normal - g); }`,
    rough: `roughnessFactor = clamp(roughnessFactor + (vnoise(vBind * 30.0) - 0.5) * 0.2, 0.25, 1.0);`,
    light: SKIN_LIGHT + `
      // персиковый пушок по краю силуэта
      reflectedLight.directDiffuse += diffuseColor.rgb * (uSunC * gobo * (0.25 + 0.75 * clamp(ndl + 0.4, 0.0, 1.0)) + vec3(0.05, 0.05, 0.06)) * pow(1.0 - ndv, 2.2) * 0.55 * (0.7 + 0.6 * vnoise(vBind * 120.0));`,
  });

  const shell = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, envMapIntensity: 1.15 }), {
    // виды: рыжий, чёрный, полосатый, мраморный
    color: `int kd = int(vKind + 0.5); if (kd > 0) { float l = clamp(dot(diffuseColor.rgb, vec3(0.6, 0.3, 0.1)) / 0.17, 0.35, 1.6); vec3 q = vBind; float n = vnoise(q * 7.0) * 0.6 + vnoise(q * 17.0) * 0.4;
      if (kd == 1) diffuseColor.rgb = mix(vec3(0.007, 0.006, 0.01), vec3(0.022, 0.016, 0.026), n) * l;
      else if (kd == 2) diffuseColor.rgb = mix(vec3(0.62, 0.33, 0.05), vec3(0.045, 0.018, 0.01), smoothstep(-0.12, 0.12, sin(q.y * 15.0 + abs(q.x) * 5.0 + (n - 0.5) * 1.4))) * (0.4 + 0.6 * l);
      else { float v = abs(vnoise(q * 4.5 + 3.0) - 0.5) + abs(vnoise(q * 9.0) - 0.5) * 0.5; diffuseColor.rgb = mix(vec3(0.16, 0.075, 0.05), vec3(0.74, 0.66, 0.53), smoothstep(0.03, 0.17, v)) * (0.4 + 0.6 * l); } }`,
    normal: BUMP(58, 0.075, 2.7),
    rough: `roughnessFactor = clamp(roughnessFactor + (vnoise(vBind * 22.0) - 0.5) * 0.3 + (1.0 - vColor.a) * 0.3, 0.16, 1.0);`,
    light: `
      float wrap = clamp((ndl + 0.35) / 1.35, 0.0, 1.0) - clamp(ndl, 0.0, 1.0);
      reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * gobo * wrap * vec3(1.0, 0.42, 0.2) * 0.6 * bakedAO;
      float fr = pow(1.0 - ndv, 3.5);
      reflectedLight.directSpecular += uRimC * amb * fr * smoothstep(-0.4, 0.8, up) * 0.75 * bakedAO;
      reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * amb * smoothstep(0.2, -0.9, up) * 0.4 * bakedAO;`,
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

  const eyes = patch(new THREE.MeshStandardMaterial({ roughness: 0.06, envMapIntensity: 1.1 }), {
    color: `
      vec3 d = normalize(vBindN); float th = acos(clamp(d.z, -1.0, 1.0));
      float a = atan(d.y, d.x);
      float fib = vnoise(vec3(cos(a) * 9.0, sin(a) * 9.0, th * 4.0));
      vec3 iris = mix(vec3(0.035, 0.010, 0.004), vec3(0.16, 0.052, 0.014), fib) * smoothstep(0.7, -0.9, d.y);
      diffuseColor.rgb = mix(vec3(0.003), iris, smoothstep(0.55 * uPupil, 0.80 * uPupil, th) * smoothstep(1.35, 1.0, th));`,
    light: `
      reflectedLight.directSpecular += vec3(2.8) * smoothstep(0.945, 0.958, dot(normal, normalize(vec3(-0.34, 0.42, 0.84))));
      reflectedLight.directSpecular += vec3(0.7, 0.85, 1.0) * smoothstep(0.982, 0.990, dot(normal, normalize(vec3(0.36, -0.30, 0.88))));
      reflectedLight.directSpecular += vec3(0.16, 0.26, 0.4) * smoothstep(0.35, 0.9, up) * pow(1.0 - ndv, 1.5);`,
  });

  const mouth = patch(new THREE.MeshStandardMaterial({ roughness: 0.22, envMapIntensity: 0.5, side: THREE.DoubleSide }), {
    vs: 'varying vec2 vMuv; varying vec3 vMp; varying vec3 vTx; varying vec3 vTy;',
    vsMain: `vMuv = uv; vMp = transformed - ${MOUTH};
      vTx = (modelViewMatrix * vec4(crowdR * vec3(1.0, 0.0, 0.0), 0.0)).xyz; vTy = (modelViewMatrix * vec4(crowdR * vec3(0.0, 1.0, 0.0), 0.0)).xyz;`,
    fs: 'varying vec2 vMuv; varying vec3 vMp; varying vec3 vTx; varying vec3 vTy;',
    color: `
      vec3 V = normalize(vViewPosition);
      vec2 par = -vec2(dot(V, normalize(vTx)), dot(V, normalize(vTy)));
      vec2 pt = vMp.xy + par * 0.014;                                         // зубы чуть глубже губ
      float mid = pt.y + 0.006 + 1.9 * pt.x * pt.x;
      float tx = pt.x / 0.029 + (mid > 0.0 ? 0.0 : 0.5), fx = abs(fract(tx) - 0.5) * 2.0;
      float row = abs(mid) - vGap - 0.0035;
      float tooth = smoothstep(0.0, 0.003, row - 0.006 * pow(fx, 4.0)) * smoothstep(1.0, 0.84, fx);
      vec3 tc = vec3(0.90, 0.85, 0.74) * (0.75 + 0.25 * smoothstep(1.0, 0.2, fx));
      // глубина рта и язык
      vec2 uvp = vMuv + vec2(par.x * 0.5, par.y * 0.45);
      float tong = smoothstep(0.06, -0.06, uvp.y - (0.52 - 0.34 * uvp.x * uvp.x));
      vec3 tcol = mix(vec3(0.70, 0.13, 0.09), vec3(0.95, 0.30, 0.22), smoothstep(0.05, 0.42, uvp.y)) * mix(0.72, 1.0, smoothstep(0.0, 0.16, abs(uvp.x)));
      vec3 deep = mix(vec3(0.045, 0.006, 0.006), tcol, tong);
      deep = mix(vec3(0.24, 0.05, 0.035), deep, smoothstep(0.0, 0.02, vGap));
      vec3 c = mix(deep, tc, tooth);
      float edge = min(min(vMuv.y, 1.0 - vMuv.y) * 2.4, (1.0 - abs(vMuv.x)) * 2.2);
      c *= mix(0.32, 1.0, smoothstep(0.0, 0.5, edge)) * mix(1.0, 0.62, smoothstep(0.5, 1.0, vMuv.y));
      diffuseColor.rgb = c;`,
  });

  const sweat = patch(new THREE.MeshStandardMaterial({ color: 0xb8e0ff, roughness: 0.04, transparent: true, envMapIntensity: 1.6 }), {
    light: `
      float fr = pow(1.0 - ndv, 2.0);
      diffuseColor.a = clamp(0.78 + fr * 0.4, 0.0, 1.0);
      reflectedLight.directSpecular += vec3(3.0) * smoothstep(0.955, 0.972, dot(normal, normalize(vec3(-0.38, 0.45, 0.8))));
      reflectedLight.directSpecular += vec3(0.55, 0.8, 1.0) * smoothstep(0.2, 0.95, dot(normal, normalize(vec3(0.4, -0.75, 0.5)))) * 0.45;`,
  });
  return { skin, shell, membrane, eyes, mouth, lips: skin, sweat };
}
