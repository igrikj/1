"""Packs every material as two WebP files: col = rgb + (alpha|height), nrm = normal.xy + ao + roughness."""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from concurrent.futures import ThreadPoolExecutor
B, DL, OUT = sys.argv[1:4]; E = DL + '/ez/package/src/lib/assets'; V = DL + '/env/package/asset'; SK = DL + '/ara/package/assets/textures'
def im(p, s, m='RGB'): return np.asarray(Image.open(p).convert(m).resize((s, s) if np.isscalar(s) else s, Image.LANCZOS)).astype('f4') / 255
def sv(n, a, q=86): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1'), 'RGBA').save(f'{OUT}/{n}.webp', quality=q, alpha_quality=88, method=5, exact=True)
def pbr(n, col, nor, ao, rough, hgt, s, gl=True):
    c = im(col, s); N = im(nor, s); h = im(hgt, s, 'L') if hgt else np.clip(im(col, s, 'L') * 1.2, 0, 1); a = im(ao, s, 'L'); r = im(rough, s, 'L')
    if not gl: N[..., 1] = 1 - N[..., 1]
    h = (h - np.percentile(h, 1)) / (np.percentile(h, 99) - np.percentile(h, 1) + 1e-6); sv(n + '_col', np.dstack([c, h])); sv(n + '_nrm', np.dstack([N[..., :2], a, r]), 90)
def lit():
    c = np.asarray(Image.open(B + '/litter_col.png')).astype('f4') / 255; n = np.asarray(Image.open(B + '/litter_nrm.png')).astype('f4') / 255; l = c[..., :3].mean(-1); n[..., 3] = np.clip(.40 + .55 * (1 - c[..., 3]) * .6 + .25 * (.45 - l), .3, .95); sv('litter_col', c, 84); sv('litter_nrm', n, 88)
def leaf(): [sv(k, np.asarray(Image.open(f'{B}/{k}.png')).astype('f4') / 255, q) for k, q in (('leaf_col', 86), ('leaf_nrm', 84))]
def spruce():
    a = np.asarray(Image.open(E + '/leaves/pine_color.png').convert('RGBA').resize((512, 512), Image.LANCZOS)).astype('f4') / 255; al = a[..., 3]; r = a[..., :3] * [.62, .74, .66]
    bl = np.asarray(Image.fromarray((np.dstack([r * al[..., None], al]) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(5))).astype('f4') / 255; fill = bl[..., :3] / (bl[..., 3:] + .02); r = r * al[..., None] + np.clip(fill, 0, .3) * (1 - al[..., None]); sv('spruce_col', np.dstack([r, al])); sv('spruce_nrm', np.dstack([al * 0 + .5, al * 0 + .5, al * 0 + .55, al * 0 + .55]))
def vest():
    S = 1024; k = 2; I = Image.new('L', (S, S), 0); d = ImageDraw.Draw(I); Y = lambda v: int((1 - v) * S); U = lambda u: int((u % 1) * S); tape = Image.new('L', (S, S), 0); t = ImageDraw.Draw(tape)
    for v in (.13, .37): t.rectangle([0, Y(v + .085), S, Y(v)], fill=255)
    for u in (.085, -.085): t.rectangle([U(u) - 24, 0, U(u) + 24, Y(.41)], fill=255)
    al = Image.new('L', (S, S), 255); a = ImageDraw.Draw(al)
    for u in (.25, .75): a.ellipse([U(u) - 88, Y(.90), U(u) + 88, Y(.53)], fill=0)
    a.polygon([(0, Y(.60)), (0, 0), (120, 0)], fill=0); a.polygon([(S, Y(.60)), (S, 0), (S - 120, 0)], fill=0); a.rectangle([0, Y(.60), 3, S], fill=0)
    al = al.filter(ImageFilter.GaussianBlur(1.2)); A_ = np.asarray(al) / 255.; edge = np.clip((1 - np.asarray(al.filter(ImageFilter.GaussianBlur(9))) / 255.) * 3.2, 0, 1); T = np.asarray(tape.filter(ImageFilter.GaussianBlur(.7))) / 255.; r = np.random.default_rng(1); y, x = np.mgrid[0:S, 0:S]; mesh = .86 + .14 * np.sign(np.sin(x * .8) * np.sin(y * .8)); n = np.asarray(Image.fromarray((r.random((32, 32)) * 255).astype('u1')).resize((S, S), Image.BICUBIC)) / 255.
    fab = np.array([.70, .80, .10]) * (mesh * (.80 + .25 * n))[..., None]; bind = np.array([.16, .17, .15]); c = fab * (1 - (edge > .55)[..., None]) + bind * (edge > .55)[..., None]; prism = .9 + .1 * (((x + y) // 5 + (x - y) // 5) % 2); tc = np.array([.60, .61, .62]) * (prism * (.86 + .2 * n))[..., None]; c = c * (1 - T[..., None]) + tc * T[..., None]; dirt = np.clip(.35 - y / S * .0 - n * .6, 0, 1); 
    sv('vest_col', np.dstack([c, A_])); sv('vest_nrm', np.dstack([T * (.82 + .18 * n), A_ * 0 + .5, 1 - .35 * edge, .75 - .25 * T]), 92)
def skin(): [sv(f'skin_{t}', np.dstack([im(f'{SK}/skin_young_caucasian_{s}.jpg', 1024), np.ones((1024, 1024))]), 84) for t, s in (('m', 'male'), ('f', 'female'))]
def hair():
    # one atlas for all hair cards: grey strands, tinted per person; colours are bled outwards so that mip levels have no dark fringe
    A_ = np.zeros((2048, 2048, 4), 'f4')
    for n, x, y, z in (('hair_ponytail01_dye', 0, 0, 1024), ('hair_short02_dye', 1024, 0, 1024), ('hair_short04_dye', 0, 1024, 1024), ('eyebrows_eyebrow001', 1024, 1024, 512), ('eyebrows_eyebrow006', 1536, 1024, 512), ('eyelashes_eyelashes01', 1024, 1536, 512)):
        a = np.asarray(Image.open(f'{SK}/{n}.png').convert('RGBA').resize((z, z), Image.LANCZOS)).astype('f4') / 255
        if n[0] == 'e': a[..., :3] = 1
        else: a[int(z * .985):, :, 3] *= 0; a[:int(z * .02), int(z * .8):, 3] = 0   # the watermark lines at the rim
        A_[y:y + z, x:x + z] = a
    c, al = A_[..., :3] * A_[..., 3:], A_[..., 3]; out = A_[..., :3].copy(); todo = al < .5
    for r in (3, 9, 27):
        b = np.asarray(Image.fromarray((np.dstack([c, al]) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(r))).astype('f4') / 255; m = todo & (b[..., 3] > .02); out[m] = (b[..., :3] / (b[..., 3:] + 1e-3))[m]; todo &= ~m
    sv('hair_col', np.dstack([out, al]), 82)
jobs = [lit, leaf, spruce, vest, skin, hair,
 lambda: pbr('oak', V + '/bark_brown_02_2k_jpg/bark_brown_02_diff_2k.jpg', V + '/bark_brown_02_2k_jpg/bark_brown_02_nor_2k.jpg', V + '/bark_brown_02_2k_jpg/bark_brown_02_ao_2k.jpg', V + '/bark_brown_02_2k_jpg/bark_brown_02_rough_2k.jpg', V + '/bark_brown_02_2k_jpg/bark_brown_02_disp_2k.jpg', 1024),
 *[(lambda k: lambda: pbr(k, *[f'{E}/bark/{k}_{m}_1k.jpg' for m in ('color', 'normal', 'ao', 'roughness')], None, 1024))(k) for k in ('pine', 'birch')],
 lambda: pbr('rock', *[f'{V}/mossy_rock_2k_jpg/mossy_rock_{m}_2k.jpg' for m in ('diff', 'nor', 'ao', 'rough', 'disp')], 1024)]
names = ['litter', 'leaf', 'spruce', 'vest', 'skin', 'hair', 'oak', 'pine', 'birch', 'rock']; only = sys.argv[4:]   # optional: repack just these
with ThreadPoolExecutor(4) as ex: [f.result() for f in [ex.submit(j) for n, j in zip(names, jobs) if not only or n in only]]
