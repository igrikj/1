"""Poly Haven photoscans (CC0, glTF 1k) -> decimated meshes in scans.bin/json and WebP textures.
usage: make_scans.py <dir with one folder per asset> <build> <public/assets>"""
import sys, json, numpy as np, bpy, bmesh
from PIL import Image
SRC, OUT, TEX = sys.argv[1:4]
# engine name: (asset, object, triangles near, triangles far or 0, extra sink in metres)
ITEMS = {
    's_stump': ('tree_stump_01', 'tree_stump_01', 7000, 1500, .0),
    's_trunk': ('dead_tree_trunk', 'dead_tree_trunk', 5000, 900, .02),
    's_wreck': ('dead_tree_trunk_02', 'dead_tree_trunk_02', 7500, 1300, .02),
    's_branch0': ('dry_branches_medium_01', 'dry_branches_medium_01_a', 1500, 0, .01),
    's_branch1': ('dry_branches_medium_01', 'dry_branches_medium_01_b', 900, 0, .01),
    's_branch2': ('dry_branches_medium_01', 'dry_branches_medium_01_c', 800, 0, .01),
    **{f's_bark{i}': ('bark_debris_01', f'bark_debris_01_{c}', 500, 0, .01) for i, c in enumerate('abcd')},
    **{f's_rock{i}': ('rock_moss_set_01', f'rock_moss_set_01_rock0{n}', 3200, 700, .25) for i, n in enumerate((1, 3, 4, 5))},
    's_fern0': ('fern_02', 'fern_02_b', 0, 700, .0),
    's_fern1': ('fern_02', 'fern_02_c', 0, 700, .0),
    # story props; a list of objects is joined, lift = where it stands on the crate (x, y, z)
    's_crate': ('old_military_crate', [f'old_military_crate{k}_a' for k in ('', '_lid', '_loop', '_latch', '_cloth')], 7000, 0, .0),
    's_radio': ('vintage_radio_transceiver', 'vintage_radio_transceiver', 7000, 0, (-.02, .295, .02)),
    's_radiob': ('vintage_radio_transceiver', 'vintage_radio_transceiver_accessories', 5000, 0, (-.02, .295, .02)),
    's_therm': ('plastic_thermos', 'plastic_thermos', 2600, 0, .0),
    's_pit': ('stone_fire_pit', 'stone_fire_pit', 0, 0, .19),
}
J, blob = {}, b''
def put(a):
    global blob
    blob += b'\0' * (-len(blob) % 4); o = len(blob); blob += a.tobytes(); return o
def mesh(ob, tris, keep, hard=False):
    """Welds the UV splits, collapses to `tris`, returns position, normal, uv, index in engine axes."""
    me = ob.data.copy(); bm = bmesh.new(); bm.from_mesh(me)
    if not keep: bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); n = len(bm.faces); bm.free()
    o = bpy.data.objects.new('tmp', me); bpy.context.scene.collection.objects.link(o)
    if tris and tris < n:
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    bpy.data.objects.remove(o); nl = len(me.loops)
    P = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); N = np.empty(len(me.vertices) * 3); me.vertex_normals.foreach_get('vector', N); N = N.reshape(-1, 3)
    if hard:   # made things keep their edges
        me.shade_smooth(); me.set_sharp_from_angle(angle=.65); NL = np.empty(nl * 3); me.corner_normals.foreach_get('vector', NL); NL = NL.reshape(-1, 3)
    U = np.empty(nl * 2); me.uv_layers[0].data.foreach_get('uv', U); U = U.reshape(-1, 2); L = np.empty(nl, int); me.loops.foreach_get('vertex_index', L)
    key = np.c_[L, np.round(U * 8192), np.round(NL * 20) if hard else np.zeros((nl, 1))].astype('i8'); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); ax = lambda a: a[:, [0, 2, 1]] * [1, 1, -1]
    return ax(P[L[first]]), ax(NL[first] if hard else N[L[first]]), U[first], inv.reshape(-1, 3)
for name, (asset, obj, near, far, sink) in ITEMS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{SRC}/{asset}/{asset}.gltf'); fern = asset.startswith('fern'); mo = [o for o in bpy.data.objects if o.type == 'MESH']
    pick = [o for o in mo if o.name in obj] if isinstance(obj, list) else [o for o in mo if o.data.materials[0].name == obj] if name in ('s_radio', 's_radiob', 's_therm', 's_pit') else [bpy.data.objects[obj]]
    if len(pick) > 1 or name in ('s_crate', 's_radio', 's_radiob', 's_therm', 's_pit'):
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in pick]; bpy.context.view_layer.objects.active = pick[0]; bpy.ops.object.make_single_user(object=True, obdata=True); bpy.ops.object.join(); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); pick = [bpy.context.view_layer.objects.active]
    ob = pick[0]
    for tag, tris in ((('_l0', near), ('_l1', far)) if far else (('', near),)):
        P, N, U, I = mesh(ob, tris, fern, name in ('s_crate', 's_radio', 's_radiob', 's_therm', 's_pit')); P = P + sink if isinstance(sink, tuple) else P - [(P[:, 0].min() + P[:, 0].max()) / 2, P[:, 1].min() + sink if name in ('s_crate', 's_pit') else sink, (P[:, 2].min() + P[:, 2].max()) / 2]
        # stump, rocks: soil aprons and undersides stay below the leaves
        lo, hi = P.min(0), P.max(0); um = max(1., float(np.abs(U).max())); q = np.round((P - lo) / (hi - lo + 1e-9) * 65535).astype('<u2'); C = np.tile([1., .5, 0, 0], (len(P), 1))
        if fern: C[:, 2] = .6
        J[name + tag] = {'solid': dict(n=len(P), t=len(I), lo=lo.tolist(), hi=hi.tolist(), um=um, p=put(np.c_[q, q[:, :1] * 0]), nr=put(np.c_[np.round(N * 127), N[:, 0] * 0].astype('i1')), uv=put(np.round(U / um * 32767).astype('<i2')), c=put(np.round(C * 255).astype('u1')), i=put(I.astype('<u2')), i32=False)}
        assert len(P) < 65536; print(name + tag, len(P), len(I), lo.round(2), hi.round(2), flush=True)
open(OUT + '/scans.bin', 'wb').write(blob); json.dump(J, open(OUT + '/scans.json', 'w')); print('MB', len(blob) / 1e6)
im = lambda p, m='RGB': np.asarray(Image.open(p).convert(m)).astype('f4') / 255
def sv(n, a, q, s=1024): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1'), 'RGBA').resize((s, s), Image.LANCZOS).save(f'{TEX}/{n}.webp', quality=q, alpha_quality=85, method=5, exact=True)
for k, a in dict(s_stump='tree_stump_01', s_trunk='dead_tree_trunk', s_wreck='dead_tree_trunk_02', s_branch='dry_branches_medium_01', s_bark='bark_debris_01', s_rock='rock_moss_set_01', s_fern='fern_02', s_crate='old_military_crate', s_radio='vintage_radio_transceiver', s_radiob='vintage_radio_transceiver:vintage_radio_transceiver_accessories', s_therm='plastic_thermos', s_pit='stone_fire_pit').items():
    if len(sys.argv) > 4 and k not in sys.argv[4:]: continue   # optional: repack only these textures
    a, _, b = a.partition(':'); t = f'{SRC}/{a}/textures/{b or a}_'; c = im(t + 'diff_1k.jpg'); n = im(t + 'nor_gl_1k.jpg'); one = np.ones((1024, 1024))
    ao, ro = (one, im(t + 'rough_1k.jpg', 'L')) if a.startswith('rock') else np.moveaxis(im(t + 'arm_1k.jpg')[..., :2], -1, 0)
    new = k in ('s_crate', 's_radio', 's_radiob', 's_therm', 's_pit'); sv(k + '_col', np.dstack([c, one]), 82, 512 if k in ('s_radiob', 's_therm') else 1024); sv(k + '_nrm', np.dstack([n[..., :2], ao, ro]), 76, 512 if new or k in ('s_branch', 's_bark', 's_fern') else 1024)
if len(sys.argv) > 4: sys.exit()
# ground between the leaves: moss, twigs, old litter; height goes to alpha
t = f'{SRC}/forest_leaves_02/textures/forest_leaves_02_'; c = im(t + 'diff_2k.jpg'); h = im(t + 'disp_2k.jpg', 'F'); lo, hi = np.percentile(h, (1, 99)); n = im(t + 'nor_gl_2k.jpg'); arm = im(t + 'arm_2k.jpg')
sv('soil_col', np.dstack([c, (h - lo) / (hi - lo)]), 80, 2048); sv('soil_nrm', np.dstack([n[..., :2], arm[..., :2]]), 72, 1024)
