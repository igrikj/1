"""Square Poly Haven sets (CC0) stacked into two pictures for a place. usage: python -I strip.py <scan_dir> <out_dir> <place>
<place>_c.webp: colour; <place>_d.webp: normal x, normal y, roughness, and the relief in the upper half of alpha"""
import sys,json,os,numpy as np
from PIL import Image
src,out,place=sys.argv[1:4]; S=1024; lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4); srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)
# name: (folder, colour rule, roughness scale) ; colour rule: ('keep',gain) or ('grey',mean,amount of own colour) for things tinted by their maker
P=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'places.json')))[place]
def im(p,m='RGB',s=S):
    q=Image.open(p); 
    if q.mode.startswith('I'): q=Image.fromarray((np.asarray(q).astype(np.float32)/257).clip(0,255).astype(np.uint8))
    return np.asarray(q.convert(m).resize((s,s),Image.LANCZOS if q.width!=s else Image.NEAREST),np.float32)/255
def find(d,*ks):
    fs=[os.path.join(r,f) for r,_,f_ in os.walk(d) for f in f_]
    for k in ks:
        for f in fs:
            if k in os.path.basename(f).lower() and f.lower().endswith(('jpg','png')): return f
C=[];D=[]
for name,L in P['layers']:
    if 'atlas' in L:
        c=np.zeros((S,S,3),np.float32); d=np.zeros((S,S,4),np.float32); d[...,:2]=.5; d[...,2]=.8; d[...,3]=1
        for f,(x,y,w,h) in L['atlas'].items():
            x0,y0,n,m=int(x*S),int(y*S),int(w*S),int(h*S); b=f'{src}/{f}'; q=lambda p,md='RGB':np.asarray(Image.open(p).convert(md).resize((n,m),Image.LANCZOS),np.float32)/255
            c[y0:y0+m,x0:x0+n]=lin(q(find(b,'_diff','diffuse'))); nn=q(find(b,'nor_gl')); d[y0:y0+m,x0:x0+n,0]=nn[...,0]; d[y0:y0+m,x0:x0+n,1]=nn[...,1]; g=find(b,'_arm'); d[y0:y0+m,x0:x0+n,2]=q(g)[...,1] if g else q(find(b,'rough'),'L') if find(b,'rough') else .8; h=find(b,'metal','_arm')
    else:
        b=f"{src}/{L['from']}"; c=lin(im(f'{b}/Diffuse.jpg')); a=im(f'{b}/arm.jpg'); n=im(f'{b}/nor_gl.jpg'); hp=find(b,'displacement'); h=im(hp,'L') if hp else np.full((S,S),.5,np.float32); lo,hi=np.percentile(h,[1,99]); h=((h-lo)/max(hi-lo,1e-3)).clip(0,1); d=np.dstack([n[...,0],n[...,1],(a[...,1]*L.get('rough',1)).clip(0,1),h])
        if 'grey' in L: g=(c@np.array([.25,.6,.15],np.float32))[...,None]; g=g/g.mean()*L['grey']; k=L.get('own',0.); q=c/c.mean((0,1))*L['grey']; c=g*(1-k)+q*k
        c=c*L.get('gain',1); co=L.get('contrast',1.)
        if co!=1: m=c.mean((0,1)); c=np.maximum(m+(c-m)*co,.002)
    C.append(c); D.append(d); print(name,'mean',c.mean((0,1)).round(3),'rough',d[...,2].mean().round(2))
c=srgb(np.concatenate(C).clip(0,1)); d=np.concatenate(D).clip(0,1); d[...,3]=.5+.5*d[...,3]; q=lambda a:(a*255+.5).astype(np.uint8)
Image.fromarray(q(c)).save(f'{out}/{place}_c.webp',quality=P.get('qc',80),method=5); Image.fromarray(q(d),'RGBA').save(f'{out}/{place}_d.webp',quality=P.get('qd',80),alpha_quality=80,method=5); print(place,len(C),'layers',os.path.getsize(f'{out}/{place}_c.webp')//1024,os.path.getsize(f'{out}/{place}_d.webp')//1024,'KB')
