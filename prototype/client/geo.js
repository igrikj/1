// Мелкие помощники: лепим сложные модели из простых форм и сливаем в одну сетку с цветами вершин.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color();

export class Baker {
  constructor() { this.g = []; }
  /** geo – геометрия, color – цвет, p – позиция, r – поворот (Эйлер), s – масштаб */
  add(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    E.set(r[0], r[1], r[2]);
    const sc = Array.isArray(s) ? V(...s) : V(s, s, s);
    g.applyMatrix4(M.compose(V(...p), Q.setFromEuler(E), sc));
    if (sc.x * sc.y * sc.z < 0) flip(g);
    C.set(color);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = C.r; a[i * 3 + 1] = C.g; a[i * 3 + 2] = C.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.g.push(g);
    return this;
  }
  merge() { const g = mergeGeometries(this.g); this.g = []; return g; }
  mesh(mat, shadow = true) {
    if (!this.g.length) return null;
    const m = new THREE.Mesh(this.merge(), mat);
    m.castShadow = shadow; m.receiveShadow = true;
    return m;
  }
}
function flip(g) {
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k];
    for (let i = 0; i < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) {
      const o = i * a.itemSize + c, q = o + a.itemSize, t = a.array[o];
      a.array[o] = a.array[q]; a.array[q] = t;
    }
  }
}

export const sph = (r, a = 18, b = 14) => new THREE.SphereGeometry(r, a, b);
export const cyl = (r0, r1, h, n = 18, open = false) => new THREE.CylinderGeometry(r0, r1, h, n, 1, open);
export const box = (x, y, z, r = 0.015, seg = 1) => new RoundedBoxGeometry(x, y, z, seg, Math.min(r, x / 2.01, y / 2.01, z / 2.01));
export const caps = (r, l, a = 6, b = 12) => new THREE.CapsuleGeometry(r, l, a, b);
export const cone = (r, h, n = 16) => new THREE.ConeGeometry(r, h, n);
export const tor = (r, t, a = 10, b = 28, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, a, b, arc);
export const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
export const tube = (pts, r, n = 14, k = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), n, r, k);

/** Кривая радиуса по высоте: плавная интерполяция между точками [радиус, высота]. */
export function profile(pts) {
  return (y) => {
    if (y <= pts[0][1]) return pts[0][0];
    for (let i = 1; i < pts.length; i++) if (y <= pts[i][1]) {
      const [r0, y0] = pts[i - 1], [r1, y1] = pts[i], t = (y - y0) / (y1 - y0), u = t * t * (3 - 2 * t);
      return r0 + (r1 - r0) * u;
    }
    return pts[pts.length - 1][0];
  };
}

/** Поверхность по параметрам u,v ∈ [0,1]. fn возвращает [x,y,z]. */
export function surf(fn, nu, nv) {
  const pos = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...fn(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Шар, у которого радиус зависит от направления: волосы, платки, головы. */
export function blob(r, fn, a = 34, b = 26) {
  const g = new THREE.SphereGeometry(1, a, b), p = g.attributes.position, v = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const k = r * fn(v.x, v.y, v.z);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals();
  // шов сферы: усредняем нормали на стыке
  const n = g.attributes.normal;
  for (let j = 0; j <= b; j++) {
    const i0 = j * (a + 1), i1 = i0 + a;
    const x = n.getX(i0) + n.getX(i1), y = n.getY(i0) + n.getY(i1), z = n.getZ(i0) + n.getZ(i1), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(i0, x / l, y / l, z / l); n.setXYZ(i1, x / l, y / l, z / l);
  }
  return g;
}

export const shade = (c, k) => { const q = new THREE.Color(c); if (k < 0) q.multiplyScalar(1 + k); else q.lerp(new THREE.Color('#fff'), k); return '#' + q.getHexString(); };

export function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  return t;
}
