"""Poly Haven (CC0) source maps -> compact game textures. usage: convert.py <src_dir> <out_dir>"""
import sys,numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
src,out=sys.argv[1:3]
M={'bark_plane':'japanese_sycamore','bark_oak':'jolcham_oak_bark_01','bark_fissure':'bark_brown_02','bark_cherry':'sakura_bark','g_leaves':'leaves_forest_ground','g_pave':'forest_floor','g_snow':'snow_02','g_grass':'forest_leaves_02','wall':'grey_plaster_02'}
def one(kv):
    k,n=kv;o=lambda s:Image.open(f'{src}/{n}_{s}.jpg').convert('RGB')
    o('diffuse').save(f'{out}/{k}_c.webp',quality=82,method=4);o('nor_gl').save(f'{out}/{k}_n.webp',quality=86,method=4)
    a=np.array(o('arm'));d=np.array(Image.open(f'{src}/{n}_displacement.jpg').convert('L'));a[...,2]=d;Image.fromarray(a).save(f'{out}/{k}_r.webp',quality=80,method=4)
with ThreadPoolExecutor(4) as ex:list(ex.map(one,M.items()))
