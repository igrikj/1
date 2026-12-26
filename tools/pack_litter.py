import OpenEXR, sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
src, out = sys.argv[1], sys.argv[2]
f = OpenEXR.File(src, separate_channels=True); ch = {}
for p in f.parts:
    for k, v in p.channels.items(): ch[(p.name() + '.' if p.name() else '') + k if '.' not in k else k] = v.pixels
def g(*names):
    for k in ch:
        if all(n in k for n in names): return np.nan_to_num(ch[k].astype('f4'))
    raise KeyError((names, list(ch)))
C = np.dstack([g('Diffuse Color.' + c) if any('Diffuse Color.' in k for k in ch) else g('DiffCol.' + c) for c in 'RGB'])
Nn = np.dstack([g('Normal.' + c) for c in 'XYZ']); ao = g('Ambient Occlusion.R') if any('Ambient Occlusion' in k for k in ch) else g('AO.R')
z = g('Depth.') if any('Depth.' in k for k in ch) else g('.Z'); rough = g('data.R')
Nn[Nn[..., 2] < 0] *= -1; Nn /= np.linalg.norm(Nn, axis=2, keepdims=True) + 1e-6
h = 1 - z; h = np.clip((h - np.percentile(h, .3)) / (np.percentile(h, 99.7) - np.percentile(h, .3)), 0, 1)
big = gaussian_filter(h, h.shape[0] / 60, mode='wrap'); cav = np.clip(1 + (h - big) * 1.6, .25, 1); occ = np.clip(ao, 0, 1)**1.1 * cav
sv = lambda a, n: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1'), 'RGBA').save(f'{out}/{n}.png')
sv(np.dstack([np.clip(C, 0, 1)**(1 / 2.2), h]), 'litter_col'); sv(np.dstack([Nn[..., 0] * .5 + .5, Nn[..., 1] * .5 + .5, occ, rough]), 'litter_nrm')
print(C.mean((0, 1)), h.mean(), ao.mean(), rough.mean())
