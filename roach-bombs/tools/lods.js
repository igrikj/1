// Упрощённые версии таракана: новые индексы поверх тех же вершин, поэтому кости и мимика работают без изменений.
// node tools/lods.js -> client/assets/roach-lods.bin
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as S } from 'meshoptimizer';
await S.ready;
const b = readFileSync('client/assets/roach.glb'), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl);
const T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, N = { SCALAR: 1, VEC3: 3 };
const acc = (i) => {
  const a = j.accessors[i], v = j.bufferViews[a.bufferView], C = T[a.componentType], n = a.count * N[a.type], o = (v.byteOffset || 0) + (a.byteOffset || 0);
  if (v.byteStride && v.byteStride !== N[a.type] * C.BYTES_PER_ELEMENT) throw new Error('чередующиеся атрибуты не поддержаны');
  return new C(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + n * C.BYTES_PER_ELEMENT));
};
// доля треугольников для среднего и дальнего вида
const K = { skin: [0.13, 0.03], shell: [0.09, 0.02], membrane: [0.4, 0], eyes: [0.3, 0.08], sweat: [0.12, 0], mouth: [0.4, 0.15], lips: [0.4, 0.12] };
const head = {}, parts = []; let at = 0;
for (const m of j.meshes) {
  const p = m.primitives[0], pos = acc(p.attributes.POSITION), idx = new Uint32Array(acc(p.indices)), name = m.name.replace('roach_', '');
  head[name] = K[name].map((k) => {
    if (!k) return [0, 0];
    const [r] = S.simplify(idx, pos, 3, Math.floor(idx.length * k / 3) * 3, 0.08, []), o = at;
    parts.push(Buffer.from(new Uint32Array(r).buffer)); at += r.length;
    return [o, r.length];
  });
  console.log(name.padEnd(9), idx.length / 3, '->', head[name].map((x) => x[1] / 3).join(' -> '));
}
const h = Buffer.from(JSON.stringify(head).padEnd(1020)); const len = Buffer.alloc(4); len.writeUInt32LE(h.length);
writeFileSync('client/assets/roach-lods.bin', Buffer.concat([len, h, ...parts]));
console.log(j.skins.length, 'скелет(ов)', j.meshes.map((m) => [m.name, m.primitives[0].targets?.length, m.extras?.targetNames]), j.nodes.filter(n=>n.skin!==undefined).map(n=>n.skin));
