// Объёмные буквы из контуров шрифта Rubik.
import * as THREE from 'three';
import glyphs from '../assets/glyphs.json';
const cache = {};
/** Геометрия буквы: высота ~1, стоит на y=0, центр по x. */
export function letterGeo(ch) {
  if (cache[ch]) return cache[ch];
  const g = glyphs[ch] || glyphs['?'], p = new THREE.ShapePath();
  for (const c of g.c) { if (c[0] === 'M') p.moveTo(c[1], c[2]); else if (c[0] === 'L') p.lineTo(c[1], c[2]); else if (c[0] === 'Q') p.quadraticCurveTo(c[1], c[2], c[3], c[4]); else if (c[0] === 'C') p.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]); else p.currentPath?.closePath(); }
  const e = new THREE.ExtrudeGeometry(p.toShapes(false), { depth: 0.26, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.022, bevelSegments: 2, curveSegments: 5 });
  e.computeBoundingBox(); const b = e.boundingBox; e.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -0.13);
  const n = e.attributes.position.count, col = new Float32Array(n * 4).fill(1); e.setAttribute('color', new THREE.BufferAttribute(col, 4)); return (cache[ch] = e);
}
