"""Neutral clay/colour preview of packed models: preview.py json bin out.png name[,name..] [yaw]"""
import bpy, json, sys, numpy as np
J = json.load(open(sys.argv[1])); B = open(sys.argv[2], 'rb').read(); names = sys.argv[4].split(','); yaw = float(sys.argv[5]) if len(sys.argv) > 5 else .5; skip = set((sys.argv[6] if len(sys.argv) > 6 else '').split(','))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; COL = dict(cloth=(.05, .07, .06), vest=(.55, .75, .05), pants=(.05, .05, .07), glove=(.03, .03, .03), skin=(.6, .4, .32), eye=(.8, .8, .8), knit=(.25, .07, .05), boot=(.06, .04, .03), pack=(.10, .11, .07), strap=(.02, .02, .02), solid=(.28, .22, .17), leaf=(.45, .25, .09))
x = 0; H = 0; mats = {}
for nm in names:
    e = J[nm]; parts = e.get('parts', e); w = 0
    for pn, p in parts.items():
        if pn in skip: continue
        n = p['n']; q = np.frombuffer(B, '<u2', n * 4, p['p']).reshape(-1, 4)[:, :3] / 65535; lo, hi = np.array(p['lo']), np.array(p['hi']); P = q * (hi - lo) + lo; I = np.frombuffer(B, '<u4' if p.get('i32') else '<u2', p['t'] * 3, p['i']).reshape(-1, 3); N = np.frombuffer(B, 'i1', n * 4, p['nr']).reshape(-1, 4)[:, :3] / 127.
        me = bpy.data.meshes.new(pn); c, s = np.cos(yaw), np.sin(yaw); R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); Q = P @ R.T; Q = np.c_[Q[:, 0], -Q[:, 2], Q[:, 1]]; me.from_pydata(Q.tolist(), [], I.tolist()); me.shade_smooth(); M = N @ R.T; me.normals_split_custom_set_from_vertices(np.c_[M[:, 0], -M[:, 2], M[:, 1]].tolist()); o = bpy.data.objects.new(pn, me); o.location.x = x; sc.collection.objects.link(o)
        k = p.get('mat', pn)
        if k not in mats: m = bpy.data.materials.new(k); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*COL[k], 1); b.inputs['Roughness'].default_value = .7; mats[k] = m
        me.materials.append(mats[k]); w = max(w, np.abs(P[:, [0, 2]]).max()); H = max(H, P[:, 1].max())
    x += 2 * w + .1; last = w
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; W = x; Z = float(sys.argv[7]) if len(sys.argv) > 7 else 1; cam.ortho_scale = max(W, (H + .2) * 1.6) * 1.02 / Z; c = bpy.data.objects.new('c', cam); c.location = ((x - last * 1) / 2 - .0 * last - .25 * last, -20, H / 2 if Z == 1 else H * .72); c.rotation_euler = (1.5708, 0, 0); sc.collection.objects.link(c); sc.camera = c
for rot, en in (((.9, .2, .7), 3.2), ((1.2, 0, -1.9), 1.2)): l = bpy.data.lights.new('s', 'SUN'); l.energy = en; l.angle = .1; lo = bpy.data.objects.new('s', l); lo.rotation_euler = rot; sc.collection.objects.link(lo)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.35, .38, .42, 1); r = sc.render; r.engine = 'CYCLES'; sc.cycles.samples = 12; r.resolution_x, r.resolution_y = 1280, 800; sc.cycles.max_bounces = 2; sc.cycles.use_denoising = False; r.filepath = sys.argv[3]; bpy.ops.render.render(write_still=True)
