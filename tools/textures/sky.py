"""Poly Haven .hdr (CC0) -> backdrop and light of a place. usage: python -I sky.py <in.hdr> <out_dir> <name> [exposure] [pan]
name_bg.webp: 3072x1536, pow(c/6,1/2.2); name_ibl.png + name_ibe.png: 256x128 mantissa and exponent, the sun itself cut off (it is a lamp in the game)"""
import sys,numpy as np
from PIL import Image
def read(p):
    b=open(p,'rb').read(); i=b.index(b'\n\n')+2; j=b.index(b'\n',i); _,H,_,W=b[i:j].split(); H=int(H); W=int(W); d=np.frombuffer(b,np.uint8,offset=j+1); out=np.zeros((H,W,4),np.uint8); k=0
    for y in range(H):
        k+=4
        for c in range(4):
            x=0; row=out[y,:,c]
            while x<W:
                n=int(d[k]); k+=1
                if n>128: row[x:x+n-128]=d[k]; k+=1; x+=n-128
                else: row[x:x+n]=d[k:k+n]; k+=n; x+=n
    return (out[...,:3].astype(np.float32)+.5)/256*np.exp2(out[...,3:].astype(np.float32)-128)*(out[...,3:]>0)
def size(a,W,H): return np.stack([np.asarray(Image.fromarray(a[...,k]).resize((W,H),Image.BOX if W*4<=a.shape[1] else Image.LANCZOS)) for k in range(3)],-1).clip(0)
src,out,name=sys.argv[1:4]; ex=float(sys.argv[4]) if len(sys.argv)>4 else 0; a=read(src); H,W,_=a.shape; L=a@np.array([.25,.6,.15],np.float32)
s=np.asarray(Image.fromarray(np.minimum(L,1e4)).resize((512,256),Image.BOX)); y,x=np.unravel_index(s[:150].argmax(),(150,512)); print(name,'sun azimuth in the picture %.1f deg, height %.1f deg, peak %.0f, mean %.3f, zenith %s, horizon %s'%((x+.5)/512*360-180,90-(y+.5)/256*180,s.max(),np.minimum(L,8).mean(),a[:H//8].mean((0,1)).round(3),a[H//2-20:H//2].clip(0,8).mean((0,1)).round(3)))
k=ex or .42/np.median(L[H//4:H//2]); print('exposure',round(float(k),3)); a=a*k
b=np.clip(size(np.minimum(a,60),3072,1536)/6,0,1)**(1/2.2); Image.fromarray((b*255+.5).astype(np.uint8)).save(f'{out}/{name}_bg.webp',quality=82,method=5)
m=size(np.minimum(a,14),256,128); e=np.ceil(np.log2(np.maximum(m.max(-1),1e-6))).clip(-100,100); r=np.clip(m/np.exp2(e)[...,None]*255+.5,0,255).astype(np.uint8); Image.fromarray(r).save(f'{out}/{name}_ibl.png',optimize=True); Image.fromarray((e+128).astype(np.uint8),'L').save(f'{out}/{name}_ibe.png',optimize=True)
