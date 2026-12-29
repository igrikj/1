"""Poly Haven (CC0) folder -> game ground texture set. usage: python -I ground.py <scan_dir>/<name> <out_dir> <key>"""
import sys,numpy as np
from PIL import Image
src,out,k=sys.argv[1:4]; o=lambda s:Image.open(f'{src}/{s}.jpg').convert('RGB').resize((1024,1024),Image.LANCZOS)
o('Diffuse').save(f'{out}/{k}_c.webp',quality=82,method=4); o('nor_gl').save(f'{out}/{k}_n.webp',quality=86,method=4)
a=np.array(o('arm')); d=np.array(Image.open(f'{src}/Displacement.jpg').convert('F').resize((1024,1024),Image.LANCZOS)); lo,hi=np.percentile(d,(1,99)); print('height',lo,hi); a[...,2]=np.clip((d-lo)/(hi-lo+1e-6)*255,0,255); Image.fromarray(a).save(f'{out}/{k}_r.webp',quality=80,method=4); print(np.array(o('Diffuse')).mean((0,1)),a.mean((0,1)))
