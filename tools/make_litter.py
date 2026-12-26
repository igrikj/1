"""Bakes a tileable forest-floor layer: thousands of modelled leaves + twigs dropped on scanned soil, rendered top-down in Cycles."""
import bpy, numpy as np, sys, math, os
SRC, SOIL, OUT, RES = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
T = 2.0; rng = np.random.default_rng(5); G = 512; HM = np.zeros((G, G))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
NU, NV = 5, 8; gu, gv = np.meshgrid(np.linspace(-1, 1, NU), np.linspace(-1, 1, NV)); gu = gu.ravel(); gv = gv.ravel()
quads = np.array([[j * NU + i, j * NU + i + 1, (j + 1) * NU + i + 1, (j + 1) * NU + i] for j in range(NV - 1) for i in range(NU - 1)])
def leaf(size, curl, cup, twist):
    x = gu * size / 2; y = gv * size / 2; z = cup * size * (gu**2) * .5
    a = twist * gv; x, z = x * np.cos(a) - z * np.sin(a), x * np.sin(a) + z * np.cos(a)
    if abs(curl) > 1e-3: R = size / 2 / curl; z2 = R - (R - z) * np.cos(y / R); y = (R - z) * np.sin(y / R); z = z2
    return np.c_[x, y, z]
V = []; F = []; UV = []; nv = 0; tint = []
def drop(P, h):
    c = rng.random(2) * T; ang = rng.random() * 2 * np.pi; ca, sa = np.cos(ang), np.sin(ang)
    xy = np.c_[P[:, 0] * ca - P[:, 1] * sa, P[:, 0] * sa + P[:, 1] * ca] + c
    ij = np.floor(xy / T * G).astype(int) % G; g = HM[ij[:, 1], ij[:, 0]]
    A = np.c_[xy - c, np.ones(len(xy))]; co, *_ = np.linalg.lstsq(A, g, rcond=None); co[:2] = np.clip(co[:2], -.55, .55) + rng.normal(0, .07, 2)
    base = A @ co; z = base + P[:, 2]; z += max(0, np.percentile(g - z, 70)) + .0006
    for k in range(3):
        o = rng.integers(-2, 3, (len(ij), 2)); jj = (ij + o) % G; np.maximum.at(HM, (jj[:, 1], jj[:, 0]), z * .92)
    return np.c_[xy, z], c
n = 3300
for i in range(n):
    kind = rng.choice(16, p=np.array([5, 6, 7, 6, 8, 9, 9, 8, 4, 4, 5, 5, 6, 5, 6, 7]) / 100); size = rng.uniform(.085, .15) * (1.15 if 8 <= kind <= 10 else 1)
    P = leaf(size, rng.normal(0, .55), rng.normal(.05, .30), rng.normal(0, .22)); P[:, 2] *= rng.choice([1, -1]); Q, c = drop(P, 0)
    j, k = kind // 4, kind % 4; uv = np.c_[(k + .5 + gu * .496) / 4, 1 - (j + .5 - gv * .496) / 4]
    for ox in (-T, 0, T):
        for oy in (-T, 0, T):
            W = Q + [ox, oy, 0]
            if W[:, 0].max() < -.01 or W[:, 0].min() > T + .01 or W[:, 1].max() < -.01 or W[:, 1].min() > T + .01: continue
            V.append(W); F.append(quads + nv); UV.append(uv[quads].reshape(-1, 2)); nv += len(W); tint += [rng.random()] * 0 + [i / n] * len(quads)
def mesh(name, V, F, UV=None):
    me = bpy.data.meshes.new(name); V = np.concatenate(V); F = np.concatenate(F); me.from_pydata(V.tolist(), [], F.tolist())
    if UV is not None: me.uv_layers.new(name='uv').data.foreach_set('uv', np.concatenate(UV).ravel().astype('f4'))
    me.shade_smooth(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
def img(p, srgb): im = bpy.data.images.load(p); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; return im
def aov(nt, sock_col):
    a = nt.nodes.new('ShaderNodeOutputAOV'); a.aov_name = 'data'; nt.links.new(sock_col, a.inputs['Color'])
def base(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); return m, nt, nt.nodes.new, nt.links.new
lo = mesh('leaves', V, F, UV); at = lo.data.attributes.new('tint', 'FLOAT', 'FACE'); at.data.foreach_set('value', np.array(tint, 'f4'))
m, nt, N, L = base('leaf'); tc = N('ShaderNodeTexImage'); tc.image = img(SRC + '/leaf_col.png', True); tn = N('ShaderNodeTexImage'); tn.image = img(SRC + '/leaf_nrm.png', False); tn.image.alpha_mode = 'CHANNEL_PACKED'
sp = N('ShaderNodeSeparateColor'); L(tn.outputs[0], sp.inputs[0]); cb = N('ShaderNodeCombineColor'); L(sp.outputs[0], cb.inputs[0]); L(sp.outputs[1], cb.inputs[1])
# rebuild normal z
def mth(op, a, b=None):
    q = N('ShaderNodeMath'); q.operation = op
    for i, s in enumerate((a, b)):
        if s is None: continue
        if isinstance(s, (int, float)): q.inputs[i].default_value = s
        else: L(s, q.inputs[i])
    return q.outputs[0]
nx = mth('SUBTRACT', mth('MULTIPLY', sp.outputs[0], 2.), 1.); ny = mth('SUBTRACT', mth('MULTIPLY', sp.outputs[1], 2.), 1.)
nz = mth('SQRT', mth('MAXIMUM', mth('SUBTRACT', 1., mth('ADD', mth('MULTIPLY', nx, nx), mth('MULTIPLY', ny, ny))), .02)); L(mth('ADD', mth('MULTIPLY', nz, .5), .5), cb.inputs[2])
nm = N('ShaderNodeNormalMap'); L(cb.outputs[0], nm.inputs['Color'])
ti = N('ShaderNodeAttribute'); ti.attribute_name = 'tint'; ra = N('ShaderNodeValToRGB'); L(ti.outputs['Fac'], ra.inputs[0]); ra.color_ramp.elements[0].color = (.30, .27, .25, 1); ra.color_ramp.elements[1].color = (1, .95, .88, 1); ra.color_ramp.elements.new(.55).color = (.62, .55, .50, 1)
mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; L(tc.outputs[0], mx.inputs[6]); L(ra.outputs[0], mx.inputs[7])
d = N('ShaderNodeBsdfDiffuse'); L(mx.outputs[2], d.inputs[0]); L(nm.outputs[0], d.inputs['Normal']); tr = N('ShaderNodeBsdfTransparent'); ms = N('ShaderNodeMixShader')
L(mth('GREATER_THAN', tc.outputs[1], .5), ms.inputs[0]); L(tr.outputs[0], ms.inputs[1]); L(d.outputs[0], ms.inputs[2]); o = N('ShaderNodeOutputMaterial'); L(ms.outputs[0], o.inputs[0])
cc = N('ShaderNodeCombineColor'); L(tn.outputs[1], cc.inputs[0]); L(sp.outputs[2], cc.inputs[1]); aov(nt, cc.outputs[0]); lo.data.materials.append(m)
# twigs
V = []; F = []; nv = 0
for i in range(260):
    Lg = rng.uniform(.05, .45) * rng.uniform(.4, 1); r = rng.uniform(.0012, .0045) * (1 + Lg); s = 9; t = np.linspace(0, 1, s); ang = rng.random() * 6.28; c = rng.random(2) * T
    w = np.cumsum(rng.normal(0, .035, s)) * Lg; p = np.c_[(t - .5) * Lg, w]; ca, sa = np.cos(ang), np.sin(ang); p = np.c_[p[:, 0] * ca - p[:, 1] * sa, p[:, 0] * sa + p[:, 1] * ca] + c
    ij = np.floor(p / T * G).astype(int) % G; z = np.full(s, np.percentile(HM[ij[:, 1], ij[:, 0]], 75) + r * 1.0) + np.linspace(-1, 1, s) * rng.normal(0, .004)
    th = np.linspace(0, 2 * np.pi, 7)[:-1]; nx_, ny_ = -sa, ca; rad = r * (1 - .55 * t)[:, None]
    ring = np.stack([p[:, 0:1] + nx_ * np.cos(th) * rad, p[:, 1:2] + ny_ * np.cos(th) * rad, z[:, None] + np.sin(th) * rad], -1).reshape(-1, 3)
    q = np.array([[a * 6 + b, a * 6 + (b + 1) % 6, (a + 1) * 6 + (b + 1) % 6, (a + 1) * 6 + b] for a in range(s - 1) for b in range(6)])
    for ox in (-T, 0, T):
        for oy in (-T, 0, T):
            W = ring + [ox, oy, 0]
            if W[:, 0].max() < 0 or W[:, 0].min() > T or W[:, 1].max() < 0 or W[:, 1].min() > T: continue
            V.append(W); F.append(q + nv); nv += len(W)
tw = mesh('twigs', V, F); m, nt, N, L = base('twig'); d = N('ShaderNodeBsdfDiffuse'); ns = N('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 90; rr = N('ShaderNodeValToRGB'); L(ns.outputs[0], rr.inputs[0])
rr.color_ramp.elements[0].color = (.030, .021, .015, 1); rr.color_ramp.elements[1].color = (.17, .125, .09, 1); L(rr.outputs[0], d.inputs[0]); bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .001; L(ns.outputs[0], bp.inputs['Height']); L(bp.outputs[0], d.inputs['Normal'])
o = N('ShaderNodeOutputMaterial'); L(d.outputs[0], o.inputs[0]); cc = N('ShaderNodeCombineColor'); cc.inputs[0].default_value = .8; aov(nt, cc.outputs[0]); tw.data.materials.append(m)
# soil from the scan
k = 128; xs = np.linspace(-.1, T + .1, k); X, Y = np.meshgrid(xs, xs); so = mesh('soil', [np.c_[X.ravel(), Y.ravel(), X.ravel() * 0 - .0005]], [np.array([[j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i] for j in range(k - 1) for i in range(k - 1)])])
m, nt, N, L = base('soil'); g = N('ShaderNodeNewGeometry'); mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.5, .5, .5); L(g.outputs['Position'], mp.inputs[0]); ti = N('ShaderNodeTexImage'); ti.image = img(SOIL, True); L(mp.outputs[0], ti.inputs[0])
mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; L(ti.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = (.26, .23, .21, 1); d = N('ShaderNodeBsdfDiffuse'); L(mx.outputs[2], d.inputs[0]); o = N('ShaderNodeOutputMaterial'); L(d.outputs[0], o.inputs[0])
cc = N('ShaderNodeCombineColor'); cc.inputs[0].default_value = .9; aov(nt, cc.outputs[0]); so.data.materials.append(m)
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = T; co = bpy.data.objects.new('c', cam); co.location = (T / 2, T / 2, 1); sc.collection.objects.link(co); sc.camera = co; cam.clip_end = 3
w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = .06
r = sc.render; r.engine = 'CYCLES'; r.resolution_x = r.resolution_y = RES; r.film_transparent = False; sc.cycles.samples = 20; sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False
sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 24; r.threads_mode = 'AUTO'; vl = sc.view_layers[0]
vl.use_pass_normal = vl.use_pass_diffuse_color = vl.use_pass_z = vl.use_pass_ambient_occlusion = True; vl.aovs.add().name = 'data'
s = r.image_settings
try: s.media_type = 'MULTI_LAYER_IMAGE'
except Exception: pass
s.file_format = 'OPEN_EXR_MULTILAYER'; s.color_depth = '32'; r.filepath = OUT; bpy.ops.render.render(write_still=True); print('height max', HM.max())
