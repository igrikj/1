"""Минимальный экспорт GLB: скелет, скиннинг, морфы, анимации."""
import json, struct
import numpy as np

FLOAT, USHORT, UBYTE, UINT = 5126, 5123, 5121, 5125


class GLB:
    def __init__(self):
        self.bin = bytearray()
        self.j = dict(asset=dict(version='2.0', generator='roach-on-ball models'), scene=0,
                      scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[],
                      materials=[], skins=[], animations=[])

    def acc(self, a, ctype, kind, norm=False, target=None, minmax=False):
        a = np.ascontiguousarray(a)
        while len(self.bin) % 4:
            self.bin.append(0)
        off = len(self.bin)
        raw = a.tobytes()
        self.bin += raw
        bv = dict(buffer=0, byteOffset=off, byteLength=len(raw))
        if target:
            bv['target'] = target
        self.j['bufferViews'].append(bv)
        d = dict(bufferView=len(self.j['bufferViews']) - 1, componentType=ctype, count=len(a), type=kind)
        if norm:
            d['normalized'] = True
        if minmax:
            b = a.reshape(len(a), -1)
            d['min'] = [float(x) for x in b.min(0)]
            d['max'] = [float(x) for x in b.max(0)]
        self.j['accessors'].append(d)
        return len(self.j['accessors']) - 1

    def material(self, name, **pbr):
        self.j['materials'].append(dict(name=name, pbrMetallicRoughness=dict(metallicFactor=0, **pbr)))
        return len(self.j['materials']) - 1

    def prim(self, m, material):
        """m: dict(v,n,t,[c rgba],[uv],[joints],[weights],[morphs=[(dv,dn)...]])"""
        at = dict(POSITION=self.acc(m['v'].astype('<f4'), FLOAT, 'VEC3', target=34962, minmax=True),
                  NORMAL=self.acc(np.pad(np.round(m['n'] * 127).astype('i1'), ((0, 0), (0, 1))), 5120, 'VEC3', True, 34962))
        # нормали int8x4: шаг 4 байта
        self.j['bufferViews'][-1]['byteStride'] = 4
        if 'c' in m:
            c = (np.clip(m['c'], 0, 1) * 65535).round().astype('<u2')   # rgb — линейный цвет, a — запечённое AO
            at['COLOR_0'] = self.acc(c, USHORT, 'VEC4', True, 34962)
        if 'fur' in m:                                                        # направление и длина шерсти
            at['_FUR'] = self.acc(np.round(np.clip(m['fur'], -1, 1) * 127).astype('i1'), 5120, 'VEC4', True, 34962)
        if 'uv' in m:
            at['TEXCOORD_0'] = self.acc(m['uv'].astype('<f4'), FLOAT, 'VEC2', target=34962)
        if 'joints' in m:
            at['JOINTS_0'] = self.acc(m['joints'].astype('u1'), UBYTE, 'VEC4', target=34962)
            w = np.round(m['weights'] * 255).astype(int)
            w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
            at['WEIGHTS_0'] = self.acc(w.astype('u1'), UBYTE, 'VEC4', True, 34962)
        t = m['t'].reshape(-1)
        big = len(m['v']) > 65535
        p = dict(attributes=at, material=material,
                 indices=self.acc(t.astype('<u4' if big else '<u2'), UINT if big else USHORT, 'SCALAR', target=34963))
        if 'morphs' in m:
            p['targets'] = [dict(POSITION=self.acc(dv.astype('<f4'), FLOAT, 'VEC3', target=34962, minmax=True),
                                 NORMAL=self.acc(dn.astype('<f4'), FLOAT, 'VEC3', target=34962)) for dv, dn in m['morphs']]
        return p

    def mesh(self, name, prims, morph_names=None):
        d = dict(name=name, primitives=prims)
        if morph_names:
            d['extras'] = dict(targetNames=morph_names)
            d['weights'] = [0] * len(morph_names)
        self.j['meshes'].append(d)
        return len(self.j['meshes']) - 1

    def node(self, root=False, **kw):
        self.j['nodes'].append(kw)
        i = len(self.j['nodes']) - 1
        if root:
            self.j['scenes'][0]['nodes'].append(i)
        return i

    def skeleton(self, bones):
        """bones: [(name, parent|None, world_pos)] -> skin, индексы узлов"""
        idx = {}
        pos = {b[0]: np.array(b[2], float) for b in bones}
        for name, par, p in bones:
            loc = pos[name] - (pos[par] if par else 0)
            idx[name] = self.node(root=par is None, name=name, translation=[round(float(x), 5) for x in loc])
            if par:
                self.j['nodes'][idx[par]].setdefault('children', []).append(idx[name])
        ibm = []
        for name, _, _ in bones:
            m = np.eye(4)
            m[:3, 3] = -pos[name]
            ibm.append(m.T)
        self.j['skins'].append(dict(joints=[idx[b[0]] for b in bones], skeleton=idx[bones[0][0]],
                                    inverseBindMatrices=self.acc(np.array(ibm).astype('<f4').reshape(-1, 16), FLOAT, 'MAT4')))
        return len(self.j['skins']) - 1, idx

    def animation(self, name, times, tracks):
        """tracks: [(node, path, array)]"""
        ta = self.acc(np.array(times, '<f4').reshape(-1, 1), FLOAT, 'SCALAR', minmax=True)
        s, c = [], []
        for node, path, arr in tracks:
            if path == 'rotation':
                a = np.round(np.clip(arr, -1, 1) * 32767).astype('<i2')
                acc = self.acc(a, 5122, 'VEC4', True)
            else:
                acc = self.acc(arr.astype('<f4'), FLOAT, 'VEC3')
            s.append(dict(input=ta, output=acc, interpolation='LINEAR'))
            c.append(dict(sampler=len(s) - 1, target=dict(node=node, path=path)))
        self.j['animations'].append(dict(name=name, samplers=s, channels=c))

    def save(self, path):
        for k in ('skins', 'animations'):
            if not self.j[k]:
                del self.j[k]
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'] = [dict(byteLength=len(self.bin))]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))
