"""Paints the leaf atlas (4 species x 2 variants), a fern frond and the matching normal maps. All shapes are procedural."""
import numpy as np, sys
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, distance_transform_edt, zoom
from concurrent.futures import ProcessPoolExecutor
S=512
def fbm(rng,n=S,o=5,b=4):
    a=np.zeros((n,n));w=1
    for i in range(o):
        k=b*2**i; g=rng.random((k+3,k+3)); z=zoom(g,(n/k),order=1 if k>64 else 3)[:n,:n]; a+=w*(z-.5); w*=.55
    return a
def poly_lobed(rng,kind):
    if kind in('plane','maple'):
        c=np.array([0,.20]);lob=[(90,.80,1.),(90+50,.66,.95),(90-50,.66,.95),(90+104,.42,.8),(90-104,.42,.8)]
        lob=[(a+rng.normal(0,3),l*rng.uniform(.94,1.05),w) for a,l,w in lob]
        ph=np.linspace(-90,270,1600);r=np.full_like(ph,.17)
        for a,l,w in lob:
            d=np.abs((ph-a+180)%360-180); W=(37 if kind=='plane' else 36)*w; x=np.clip(1-d/W,0,1); r=np.maximum(r,.20+ (l-.20)*x**(1.0 if kind=='plane' else 1.25)*(.55+.45*x) if False else np.where(d<W,.20+(l-.20)*x**(.62 if kind=='plane' else .8),.17))
        te=(np.abs(((ph*(.085 if kind=='plane' else .14))%1)-.5)*2)**1.5; amp=.085 if kind=='plane' else .11
        r=r*(1+amp*(te-.5)*np.clip((r-.2)/.2,0,1)*2)
        r=np.where(np.abs(ph+90)<16,r*np.clip(.15+np.abs(ph+90)/16*.85,0,1),r)
        k=np.ones(9)/9; r=np.convolve(np.pad(r,4,mode='wrap'),k,'valid')
        p=np.stack([c[0]+r*np.cos(np.radians(ph)),c[1]+r*np.sin(np.radians(ph))],1); p[:,0]*=.98
        veins=[(c,c+l*.93*np.array([np.cos(np.radians(a)),np.sin(np.radians(a))]),1.) for a,l,w in lob]
        for (a,l,w) in lob[:3]:
            for q in(.35,.52,.68,.82):
                for sg in(-1,1):
                    s0=c+l*q*np.array([np.cos(np.radians(a)),np.sin(np.radians(a))]); an=np.radians(a+sg*42); veins.append((s0,s0+(1-q)*.42*np.array([np.cos(an),np.sin(an)]),.45))
        veins.append((np.array([0,-.02]),c,1.3)); return p,veins
    t=np.linspace(0,1,700)
    if kind=='oak':
        env=.52*np.sin(np.pi*np.clip(t,0,1)**.82)**.75*(.55+.6*t); n=4.6
        def side(o): 
            f=(.5+.5*np.cos(2*np.pi*(n*t**.95+o)))**1.4; return env*(1-.62*f*np.clip((t-.06)/.12,0,1))+.006
        L,R=side(rng.uniform(-.1,.1)),side(rng.uniform(.05,.3)); lat=[(q,.30) for q in np.linspace(.2,.86,5)]; up=.55
    else: # cherry / birch like, serrate
        env=.33*np.sin(np.pi*np.clip(t,0,1)**.78)**.9*(1.12-.35*t); te=((t*34)%1)**1.5
        L,R=[env*(1+.07*(te-.5)*np.sin(np.pi*t))+.004 for _ in range(2)]; lat=[(q,.27*np.sin(np.pi*q**.78)) for q in np.linspace(.14,.84,8)]; up=.62
    bend=rng.normal(0,.03)*np.sin(np.pi*t)*1.; y=.06+t*.92
    p=np.concatenate([np.stack([bend+R,y],1),np.stack([bend-L,y],1)[::-1]])
    veins=[(np.array([0,-.02]),np.array([0,.5]),1.),(np.array([0,.5]),np.array([0,.95]),.7)]
    for q,l in lat:
        for sg in(-1,1): s0=np.array([0,.06+.92*(q-.05)]);veins.append((s0,s0+np.array([sg*l*.92,l*up]),.55))
    return p,veins
def leaf(a):
    kind,seed=a;rng=np.random.default_rng(seed);p,veins=poly_lobed(rng,kind)
    U=lambda q:((q[...,0]*.5+.5)*S if False else (q[...,0]*.86*.5*1.12+.5)*S,(1-(q[...,1]*.90+.05))*S)
    ss=4;im=Image.new('L',(S*ss,S*ss));x,y=U(p);ImageDraw.Draw(im).polygon(list(zip(x*ss,y*ss)),fill=255)
    a0=U(np.array([0,-.05]));a1=U(np.array([0,.25]));ImageDraw.Draw(im).line([a0[0]*ss,a0[1]*ss,a1[0]*ss,a1[1]*ss],fill=255,width=int(5*ss))
    al=np.asarray(im.resize((S,S),Image.LANCZOS),float)/255
    X,Y=np.meshgrid(np.arange(S),np.arange(S));vh=np.zeros((S,S))
    wx=fbm(rng,b=3,o=3)*14;wy=fbm(rng,b=3,o=3)*14
    for s,e,w in veins:
        ax,ay=U(s);bx,by=U(e);dx,dy=bx-ax,by-ay;t=np.clip(((X+wx-ax)*dx+(Y+wy-ay)*dy)/(dx*dx+dy*dy+1e-9),0,1);d=np.hypot(X+wx-ax-t*dx,Y+wy-ay-t*dy);wd=(3.4*w)*(1-.65*t)+.7;vh=np.maximum(vh,np.exp(-(d/wd)**2)*(.55+.45*w)*(1-.4*t))
    ret=np.abs(fbm(rng,b=22,o=2));ret=np.exp(-(ret/.05)**2)*.35
    ed=np.clip(distance_transform_edt(al>.5)/34,0,1);m=fbm(rng,b=5,o=5)
    spots=np.clip((fbm(rng,b=14,o=3)-.42)*6,0,1)*(1-vh)
    lum=.70+.16*m+.22*vh+.06*ret-.10*(1-ed)**2; h=gaussian_filter(vh*1.0+ret*.25+m*.5,1.0)
    gy,gx=np.gradient(h*7);nz=1/np.sqrt(gx**2+gy**2+1);N=np.stack([-gx*nz,gy*nz,nz],-1)*.5+.5
    # R luminance, G age mask (edge browning / blotches), B vein, A alpha
    age=np.clip((1-ed)*.75+m*.9+spots*.9,0,1)
    return np.stack([np.clip(lum,0,1),age,np.clip(vh,0,1),al],-1),N
def fern(seed):
    rng=np.random.default_rng(seed);W,H=256,1024;ss=3;im=Image.new('L',(W*ss,H*ss));d=ImageDraw.Draw(im);ve=Image.new('L',(W*ss,H*ss));dv=ImageDraw.Draw(ve)
    d.line([W/2*ss,H*ss,W/2*ss,20*ss],fill=255,width=5*ss);dv.line([W/2*ss,H*ss,W/2*ss,20*ss],fill=255,width=4*ss)
    n=34
    for i in range(n):
        t=i/n;y=H*(.90-.87*t);l=W*.49*np.sin(np.pi*min(1,(t*.86+.16))**.9)**.8*(1-.15*t)
        for sg in(-1,1):
            k=9;b=[];tp=[]
            for j in range(k+1):
                u=j/k;x0=W/2+sg*l*u;y0=y-l*.30*u-8*u*u;w=14.5*(1-t*.55)*(1-u**1.7)*(.8 if j%2 else 1.15)+.6;tp.append((x0*ss,(y0-w)*ss));b.append((x0*ss,(y0+w)*ss))
            d.polygon(tp+b[::-1],fill=255);dv.line([(W/2*ss,y*ss),((W/2+sg*l)*ss,(y-l*.3-8)*ss)],fill=200,width=2*ss)
    al=np.asarray(im.resize((W,H),Image.LANCZOS),float)/255;v=np.asarray(ve.resize((W,H),Image.LANCZOS),float)/255
    m=zoom(rng.random((40,10)),(H/40,W/10),order=1);h=gaussian_filter(v+al*.6,1.5);gy,gx=np.gradient(h*5);nz=1/np.sqrt(gx**2+gy**2+1)
    return np.stack([.62+.25*m+.15*v,np.clip(m*.8,0,1),v,al],-1),np.stack([-gx*nz,gy*nz,nz],-1)*.5+.5
if __name__=='__main__':
    out=sys.argv[1];jobs=[(k,10*i+j) for j in range(2) for i,k in enumerate(['plane','oak','maple','cherry'])]
    with ProcessPoolExecutor(4) as ex: r=list(ex.map(leaf,jobs)); 
    f=fern(5)
    def dil(c,a):  # bleed colour under transparent texels so mipmaps have no halo
        w=gaussian_filter(a,6)+1e-4;o=c.copy()
        for i in range(c.shape[-1]): b=gaussian_filter(c[...,i]*a,6)/w; o[...,i]=c[...,i]*a+b*(1-a)
        return o
    A=np.zeros((S*2,S*4,4));N=np.zeros((S*2,S*4,3))
    for i,(c,n) in enumerate(r):
        y,x=i//4*S,i%4*S;A[y:y+S,x:x+S,:3]=dil(c[...,:3],c[...,3]);A[y:y+S,x:x+S,3]=c[...,3];N[y:y+S,x:x+S]=dil(n,c[...,3])
    q=lambda a:(np.clip(a,0,1)*255).astype('u1')
    # alpha kept out of the colour file: premultiplied decoding would destroy the masks
    Image.fromarray(q(A[...,:3])).save(out+'/leaf_c.webp',quality=88);Image.fromarray(q(np.concatenate([N[...,:2],A[...,3:]],-1))).save(out+'/leaf_n.webp',quality=92)
    Image.fromarray(q(dil(f[0][...,:3],f[0][...,3]))).save(out+'/fern_c.webp',quality=88);Image.fromarray(q(np.concatenate([dil(f[1],f[0][...,3])[...,:2],f[0][...,3:]],-1))).save(out+'/fern_n.webp',quality=92)
