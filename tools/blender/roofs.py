"""Rooftops of an old town at sunset: a tiled roof with a dormer, a terrace with washing, a shed roof with a dovecote, and a deep lane between them.
usage: python roofs.py <scan_dir> <out.json>     x to the right, y up, z away from the street; metres"""
import sys, numpy as np, math
sys.path.insert(0,__file__.rsplit('/',1)[0]); from kit import *; from kit import _scan
ROOT,OUT=sys.argv[1:3]
K=Kit('roofs',['plaster','brick','floor','iron','wood','cloth','rust','paint','tiles','props','clay','metal','stone','leaf'],dict(plaster=1.9,brick=1.25,floor=1.6,iron=1.5,wood=1.25,cloth=.6,rust=1.1,paint=1.5,tiles=2.2,clay=.9,metal=.9,stone=1.4,leaf=.7),seed=8)
K.ex['mats']=[[0,0,1.,1.1],[1,0,1.,1.2],[2,0,.95,1.],[3,.25,.9,1.2],[4,0,1.,1.1],[5,0,1.,1.],[6,.12,1.,1.2],[7,0,.75,.8],[8,0,1.,1.],[9,0,1.,1.],[0,0,.88,.8],[7,1,.38,.35],[2,0,1.,.9],[7,0,.62,.15]]
K.reg=dict(exterior_aircon_unit=(0,0,.5,.5,'props'),concrete_cat_statue=(.5,0,.5,.5,'props'),planter_pot_clay=(0,.5,.25,.25,'props'),wooden_bucket_01=(.25,.5,.25,.25,'props'),wooden_crate_01=(.5,.5,.25,.25,'props'),plastic_crate_01=(.75,.5,.25,.25,'props'),Lantern_01=(0,.75,.25,.25,'props'),wooden_crate_02=(.25,.75,.25,.25,'props'))
K.ex['void']=-3.; R=K.R; OCHRE=(.98,.66,.36); ROSE=(.92,.50,.38); CREAM=(1.05,.92,.72); GREEN=(.12,.26,.20); WARM=(1.6,.92,.40)
f2=lambda p,s,o=3,k=0:fbm(p*s+k,o)
def solid(g,m=None): K.put(g,m,'stone',chunk='solid')                       # only for paws and leaps
def patchy(lo=.5,k=1.,s=1.3,o=11): return lambda p:np.clip((f2(p,s,4,o)-lo)*6*k,0,1)
def tone(c,a=.35,s=.9): return lambda p:V3(*c)*(1-a/2+a*f2(p,s,3,3))[:,None]
def wall(a,b,y0,y1,col=OCHRE,th=.22,lo=.60,n=None,holes=(),mat='plaster',**k):
    """upright wall from a to b (x,z) with openings (s0,s1,y0,y1) along it"""
    a,b=A(a,float),A(b,float); L=np.linalg.norm(b-a); xs=sorted({0,L,*[q for h in holes for q in h[:2]]}); ys=sorted({y0,y1,*[q for h in holes for q in h[2:]]}); fr=M((a[0],0,a[1]),rot((0,1,0),-math.degrees(math.atan2(b[1]-a[1],b[0]-a[0])))); VV=[];FF=[];o=0
    for i in range(len(xs)-1):
        for j in range(len(ys)-1):
            cx,cy=(xs[i]+xs[i+1])/2,(ys[j]+ys[j+1])/2
            if any(h[0]<cx<h[1] and h[2]<cy<h[3] for h in holes): continue
            w,h_=xs[i+1]-xs[i],ys[j+1]-ys[j]; g=box(w,h_,th,.0004,(max(1,int(w/.30)),max(1,int(h_/.30)),1)); VV.append(g[0]+[cx,cy,0]); FF.append(g[1]+o); o+=len(g[0])
    K.put((np.concatenate(VV),np.concatenate(FF)),fr,mat,'brick',wear=patchy(lo),tint=tone(col),**k); return fr
def shade(r,h): return lathe([(.012,h),(r*.35,h*.88),(r*.95,h*.05),(r,0),(r*.97,-.004),(r*.90,h*.02),(r*.32,h*.80),(.010,h*.90)],20)
# ---------------------------------------------------------------- clay tiles, one by one
TC=A([(.80,.36,.20),(.74,.31,.17),(.86,.43,.25),(.66,.29,.18),(.90,.52,.33),(.60,.31,.22),(.52,.36,.27)])*1.30
def tile(up,L=.40,w=.105,t=.011,seg=5):
    """half pipe, narrower at one end; up: cover, else pan. runs down along x"""
    a=np.linspace(math.radians(8),math.radians(172),seg+1); xs=A([0,L]); G=[]
    for r0 in (0,-t): G.append(A([[(x,(math.sin(q)*(w*(.86+.14*x/L)+r0)*.72)*(1 if up else -1),math.cos(q)*(w*((.86+.14*x/L) if up else (1.-.12*x/L))+r0)) for q in a] for x in xs]))
    V=np.r_[G[0].reshape(-1,3),G[1].reshape(-1,3)]; e=seg+1; F=[]
    q=lambda a_,b_,c,d,fl:F.extend([(a_,b_,c),(c,b_,d)] if fl else [(a_,c,b_),(c,d,b_)])
    for j in range(seg): q(j,j+1,e+j,e+j+1,up); q(2*e+j,2*e+j+1,3*e+j,3*e+j+1,not up); q(e+j,e+j+1,3*e+j,3*e+j+1,up); q(j,j+1,2*e+j,2*e+j+1,not up)
    for j in (0,seg): q(j,e+j,2*e+j,3*e+j,(j==0)==up)
    F=A(F); uv=np.r_[np.stack(np.meshgrid(xs,a*w,indexing='ij'),-1).reshape(-1,2)]*1.; return V,F,np.r_[uv,uv+.01]
def shingle(o,down,side,L,W,skip=lambda s,t:False,seed=0,pitch=.215,course=.325,lose=.012,mossy=.5):
    """cover a slope with tiles. o: top corner, down: unit vector to the eaves, side: along the ridge"""
    q=np.random.default_rng(seed); down,side=nrm(A(down,float)),nrm(A(side,float)); n=np.cross(side,down); n=n if n[1]>0 else -n; B=np.stack([down,n,np.cross(down,n)],1); nx=int(W/pitch); nr=int(math.ceil((L+.05)/course)); up=[];pan=[];cu=[];cp=[]
    for r in range(nr):
        for c in range(nx+1):
            for cover in (0,1):
                t=(c+(.5 if cover else 0))*W/nx; s=r*course-.02
                if (cover and c==nx) or skip(s+.2,t) or s>L-.12: continue
                lost=q.random()<lose
                if lost and cover: continue
                sl=q.uniform(.03,.13) if q.random()<.035 else 0; m=M(A(o)+down*(s+sl+q.normal(0,.006))+side*(t+q.normal(0,.004))+n*((.052 if cover else .058)+q.normal(0,.003)),B@rot((0,1,0),q.normal(0,1.1)+(q.normal(0,7) if sl else 0))@rot((0,0,1),-3.2+q.normal(0,.6)))
                k=TC[q.choice(7,p=[.24,.20,.17,.13,.10,.09,.07])]*q.uniform(.78,1.18)*(1 if cover else .78); (up if cover else pan).append(m); (cu if cover else cp).append(k)
    for ms,cs,u in ((up,cu,True),(pan,cp,False)):
        V,F,uv,i=many(tile(u),ms); uv=uv+np.repeat(q.random((len(ms),2)),len(V)//len(ms),0); K.put((V,F,uv),None,'clay','stone',tint=A(cs)[i],wear=lambda p:np.clip((f2(p,3.4,3,31)-.60)*5,0,1)*mossy,col=False,deg=50)
def slab(o,down,side,L,W,skip=None,th=.10,lift=.085,N=.12):
    """what the tiles lie on; also what a cat walks on"""
    down,side=nrm(A(down,float)),nrm(A(side,float)); n=np.cross(side,down); n=n if n[1]>0 else -n; a=int(round(L/N)); b=int(round(W/N)); da,db=L/a,W/b; keep=[(i,j) for i in range(a) for j in range(b) if not (skip and skip((i+.5)*da,(j+.5)*db))]
    for off,ch in ((lift,'solid'),(.0,'main')):
        V=[];F=[]
        for i,j in keep:
            c=[A(o)+down*(i+x)*da+side*(j+y)*db+n*off for x,y in ((0,0),(1,0),(1,1),(0,1))]; q=len(V); V+=c+[p-n*(th if ch=='main' else th+off) for p in c]; up=(np.cross(c[1]-c[0],c[2]-c[0])@n)>0; f=[(0,1,2),(0,2,3),(4,6,5),(4,7,6)]; F+=[tuple(q+k for k in (t if up else t[::-1])) for t in f]
            for (x,y),(dx,dy) in zip(((0,1),(1,2),(2,3),(3,0)),((0,-1),(1,0),(0,1),(-1,0))):
                if (i+dx,j+dy) not in KS(keep): t=[(x,x+4,y),(y,x+4,y+4)]; F+=[tuple(q+k for k in (g if up else g[::-1])) for g in t]
        K.put((A(V),A(F)),None,'wood',tint=(.55,.48,.42),chunk=ch,col=ch=='solid')
def KS(k,c={}):
    if id(k) not in c: c[id(k)]=set(k)
    return c[id(k)]
def ridge(a,b,seed=5,r=.115,L=.40):
    a,b=A(a,float),A(b,float); q=np.random.default_rng(seed); n=int(np.linalg.norm(b-a)/(L*.86)); d=nrm(b-a); B=np.stack([d,V3(0,1,0),np.cross(d,V3(0,1,0))],1); ms=[M(a+d*(i*L*.86)+V3(0,.015+q.normal(0,.004),0),B@rot((0,1,0),q.normal(0,1.5))@rot((0,0,1),-2.5)) for i in range(n)]; V,F,uv,i=many(tile(True,L,r,.013,7),ms); K.put((V,F,uv),None,'clay','stone',tint=(TC[q.choice(7,n)]*q.uniform(.8,1.1,(n,1)))[i],wear=.12,col=False,deg=50)
    K.put(box(np.linalg.norm(b-a),.10,.16,.03),M((a+b)/2+V3(0,.045,0),B),'clay',chunk='solid')
def beam(a,b,w,h,mat='wood',tint=(.70,.62,.54),**k): a,b=A(a,float),A(b,float); L=np.linalg.norm(b-a); return K.put(box(L,h,w,.006,(max(1,int(L/.4)),1,1)),M((a+b)/2,look(b-a)),mat,tint=tint,**({'vary':.12}|k))
def pipe(P,r,mat='metal',tint=(.5,.48,.45),seg=8,**k): return K.put(tube(P,r,seg),None,mat,'rust',wear=k.pop('wear',.35),tint=tint,**k)
def bulb(p,r=.020,k=None):
    if k is not None or r<.05: K.lamp(p,k or .10,.08,1.5,.10)
    K.put(lathe([(0,-.045),(.013,-.043),(.022,-.030),(.023,-.018),(.014,-.002),(.010,.006)],9),M(p,None,r/.020),'paint',tint=(1.5,.95,.42),glow=2.6,col=False); K.put(lathe([(.0095,.0),(.0105,.004),(.0105,.026),(.004,.032),(0,.032)],8),M(p,None,r/.020),'paint',tint=(.05,.05,.05),col=False)
def window(fr,x,y,w,h,z=.11,glow=1.,shut=None,sill=True,col=GREEN,op=(80,95)):
    """window in a wall: frame, bars, warm panes, shutters"""
    K.push(fr@M((x,y,z))); T=dict(mat='paint',to='wood',wear=.25,tint=(.80,.76,.66),col=False)
    for a,b,c,d in ((w+.08,.05,0,h/2),(w+.08,.05,0,-h/2),(.05,h,-w/2,0),(.05,h,w/2,0),(.03,h,0,0),(w,.022,0,h*.16)): K.put(box(a,b,.05,.006),M((c,d,.0)),**T)
    if glow: K.put((A([(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)]),A([(0,1,2),(0,2,3)])),M((0,0,-.012)),'paint',tint=lambda p:V3(1.5,.80,.30)*(.55+.6*ss(-h/2,h/2,p[:,1]))[:,None],glow=glow,col=False)
    if sill: K.put(box(w+.22,.05,.16,.010,(3,1,1)),M((0,-h/2-.05,.05)),'stone',tint=(.95,.90,.82))
    if shut:
        for sg,an in zip((-1,1),op):
            K.push(M((sg*(w/2+.03),0,.02),rot((0,1,0),-sg*(180-an) if an else 0))); sw=w/2; K.put(box(sw,h+.04,.022,.004),M((-sg*sw/2,0,0)),'paint','wood',wear=lambda p:np.clip(.10+1.6*(f2(p,5,3)-.5),0,1),tint=col,col=False)
            for k in range(int(h/.055)): K.put(box(sw-.08,.036,.012,.002),M((-sg*sw/2,-h/2+.05+k*.055,.016),rot((1,0,0),35)),'paint','wood',wear=.12,tint=A(col)*.9,col=False)
            K.pop()
    K.pop()

# ================================================================ A: the tiled house on the left
XR,YR,XW,XE,YE=-2.95,2.15,-5.02,-.95,.60; Z0,Z1=-3.7,2.2; run=XE-XR; SL=math.hypot(run,YR-YE); dE=(run/SL,(YE-YR)/SL,0); dW=(-(XR-XW)/math.hypot(XR-XW,YR-YE),(YE-YR)/math.hypot(XR-XW,YR-YE),0)
DZ0,DZ1=-1.42,-.32                                                       # the dormer sits here, on the lane side
inD=lambda s,t:.42<s<1.98 and DZ0-.02<Z0+t<DZ1+.02
shingle((XR,YR,Z0),dE,(0,0,1),SL,Z1-Z0,skip=lambda s,t:inD(s,t),seed=3); shingle((XR,YR,Z0),dW,(0,0,1),SL,Z1-Z0,seed=4,skip=lambda s,t:.35<s<1.05 and .92<Z0+t<1.58)
slab((XR,YR,Z0),dE,(0,0,1),SL,Z1-Z0,skip=inD); slab((XR,YR,Z0),dW,(0,0,1),SL,Z1-Z0); ridge((XR,YR+.03,Z0-.04),(XR,YR+.03,Z1+.10))
# walls down into the lane
FE=wall((XE-.16,Z0+.2),(XE-.16,Z1-.2),-8,.50,OCHRE,holes=((.9,1.6,-1.75,-.55),(3.9,4.6,-1.75,-.55),(2.4,3.1,-4.6,-3.4)),lo=.57)
for x,y in ((1.25,-1.15),(4.25,-1.15),(2.75,-4.0)): window(FE@M(r=rot((0,1,0),180)) if False else FE,x,y,.66,1.16,z=.05,glow=1.1 if x!=4.25 else .0,shut=True,op=(168,150) if x<2 else (120,172))
wall((XW+.16,Z1-.2),(XW+.16,Z0+.2),-8,.50,ROSE)
def gable(z,col,sg):
    pts=[(XW+.16,-8),(XE-.16,-8),(XE-.16,.50),(XR,YR-.10),(XW+.16,.50)]; g=poly(pts,.22); V,F=g[0],g[1]
    for _ in range(4): V,F=split(V,F)
    K.put((V,F),M((0,0,z)),'plaster','brick',wear=patchy(.56),tint=tone(col))
def split(V,F):
    e=np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); u,i=np.unique(e,axis=0,return_inverse=True); i=i.reshape(3,-1)+len(V); a,b,c=F.T; return np.r_[V,(V[u[:,0]]+V[u[:,1]])/2],np.r_[np.c_[a,i[0],i[2]],np.c_[i[0],b,i[1]],np.c_[i[2],i[1],c],np.c_[i[0],i[1],i[2]]]
gable(Z0+.2,OCHRE,-1); gable(Z1-.2,OCHRE,1)
# rafters' ends and gutter along the lane
for z in np.arange(Z0+.25,Z1,.42): beam((XE-.42,YE+.20,z),(XE+.03,YE-.10,z),.07,.09,tint=(.42,.34,.28),col=False)
a=np.linspace(math.pi,2*math.pi,8); zs=np.linspace(Z0-.05,Z1+.05,24); K.put(sheet(np.stack([np.stack([XE+.06+np.cos(a)*.062,YE-.035+np.sin(a)*.062-.02*np.exp(-((z-.9)/.5)**2),np.full(8,z)],1) for z in zs]),.006),None,'metal','rust',wear=lambda p:np.clip(.30+1.5*(f2(p,3,3)-.45),0,1),tint=(.42,.48,.44),col=False)
for z in np.arange(Z0+.2,Z1,.8): pipe([(XE-.10,YE+.02,z),(XE+.0,YE-.10,z),(XE+.06,YE-.105,z),(XE+.13,YE-.03,z)],.006,seg=5,col=False)
pipe([(XE+.06,YE-.09,Z1-.12),(XE+.05,YE-.25,Z1-.12),(XE+.00,YE-.42,Z1-.12),(XE+.00,-3,Z1-.12),(XE+.00,-7.9,Z1-.12)],.042,tint=(.42,.48,.44),col=False,wear=.45)
# the dormer: gabled, its window wide open, a small room behind
DX=-1.62; DY=.98; DT=1.72; dm=(DZ0+DZ1)/2; dw=DZ1-DZ0
KW=dict(mat='plaster',to='brick',wear=patchy(.64),tint=tone(CREAM))
for z in (DZ0+.06,DZ1-.06): K.put(poly([(DX-1.42,DY-.10),(DX+.0,DY-.10),(DX+.0,DT),(DX-1.42,DT)],.12),M((0,0,z)),**KW)           # cheeks
wn=.62; y0,y1=DY+.13,DT-.10
for z,w in ((DZ0+.02,(dw-wn)/2),(DZ1-.02,(dw-wn)/2)): K.put(box(.11,DT-DY+.12,w,.008,(1,4,1)),M((DX,(DT+DY-.12)/2,z+(w/2 if z<dm else -w/2))),**KW)
K.put(box(.11,.23,dw-.04,.008,(1,1,4)),M((DX,DY+.0,dm)),**KW); K.put(box(.11,.12,dw-.04,.008,(1,1,4)),M((DX,DT-.04,dm)),**KW); K.put(box(.20,.045,wn+.22,.010,(1,1,3)),M((DX+.07,y0+.0,dm)),'stone',tint=(1.,.94,.85))
K.put(poly([(DZ0-.02,DT-.02),(DZ1+.02,DT-.02),(dm,DT+.44)],.10),M((DX,0,0),rot((0,1,0),-90)),**KW)
for sg in (-1,1): # its own little roof
    o=(DX+.16,DT+.47,dm); d=nrm(V3(0,-.50,sg*.68)); L=.80; shingle(o,d,(-1,0,0),L,1.55,seed=9+sg,lose=0,skip=lambda s,t,L=L:False); slab(o,d,(-1,0,0),L,1.55,th=.06)
ridge((DX+.20,DT+.50,dm),(DX-1.36,DT+.50,dm),7,.095)
for sg in (-1,1): # casements stand open
    K.push(M((DX+.06,(y0+y1)/2+.02,dm+sg*wn/2),rot((0,1,0),sg*(-108 if sg>0 else -125)))); h=y1-y0-.02; w=wn/2
    for a_,b_,c,e in ((.035,w,h/2-.018,w/2),(.035,w,-h/2+.018,w/2),(h,.035,0,.018),(h,.035,0,w-.018)): K.put(box(.026,a_,b_,.004),M((0,c,e if sg<0 else -e)),'paint','wood',wear=.3,tint=(.82,.78,.68),col=False)
    q=w/2 if sg<0 else -w/2; K.put((A([(0,-h/2+.03,q-w/2+.03),(0,h/2-.03,q-w/2+.03),(0,h/2-.03,q+w/2-.03),(0,-h/2+.03,q+w/2-.03)]),A([(0,1,2),(0,2,3)]),A([(0,0),(0,1),(1,1),(1,0)])*.2),None,'paint',chunk='glass',tint=(.75,.85,.85),col=False,deg=80); K.pop()
K.put(box(1.42,.05,dw-.1,.004,(5,1,4)),M((DX-.72,DY+.02,dm)),'wood',tint=(.62,.50,.40)); K.put(box(.06,1.2,dw,.004,(1,4,4)),M((DX-1.42,DY+.5,dm)),'wood',tint=(.50,.42,.35))   # floor and back wall
K.put(box(.62,.10,.62,.045,(6,1,6)),M((DX-.92,DY+.10,dm+.14),E(8)),'cloth',tint=lambda p:V3(.62,.22,.16)*(1-.35*(np.sin(p[:,0]*60)>.2))[:,None],N=None); K.put(box(.34,.075,.28,.035,(4,1,4)),M((DX-1.05,DY+.18,dm+.26),E(-18,8)),'cloth',tint=(.95,.88,.72)) # cushion
K.lantern(M((DX-1.20,DY+.045,dm-.36),E(30)),ROOT,.60,1200); K.scan('wooden_crate_02',M((DX-.35,DY+.04,dm-.39),E(90),.55),1100,ROOT)
# chimney
CX,CZ=-3.62,1.25; K.push(M((CX,0,CZ)))
for i in range(15):
    y=1.32+i*.095; w,d=(.56,.46) if i<12 else (.62,.52) if i in(12,13) else (.56,.46); K.put(box(w,.088,d,.006,(3,1,2)),M((R.normal(0,.002),y,R.normal(0,.002)),E(R.normal(0,.5))),'brick','plaster',wear=lambda p:np.clip((f2(p+y,4,3,2)-.55)*4,0,1),tint=(1.05,.95,.88)); K.put(box(w-.02,.012,d-.02,.002),M((0,y+.049,0)),'plaster',tint=(.62,.58,.52),col=False)
K.put(box(.68,.06,.58,.012,(3,1,3)),M((0,2.745,0)),'stone','brick',wear=.2,tint=(.95,.88,.80))
for x,h in ((-.15,.36),(.16,.28)): K.put(lathe([(0,.02),(.050,.02),(.050,h),(.062,h+.01),(.082,h-.005),(.080,h-.05),(.068,h-.07),(.074,.08),(.095,.02),(.10,.0)][::-1],16),M((x,2.775,0)),'clay','stone',wear=.25,tint=(.78,.36,.21))
K.pop()

# ================================================================ B: terrace on the right
BX0,BX1,BZ0,BZ1,BY=.66,5.25,-4.45,1.50,.30
K.put(box(BX1-BX0,.26,BZ1-BZ0,.01,(12,1,16)),M(((BX0+BX1)/2,BY-.13,(BZ0+BZ1)/2)),'floor',tint=(.60,.42,.32))
q=.335; g=[];gc=[]                                                       # square clay floor tiles, some cracked and tilted
for i in range(int((BX1-BX0-.30)/q)):
    for j in range(int((BZ1-BZ0-.30)/q)):
        if R.random()<.02: continue
        g.append(M((BX0+.32+i*q,BY+.004+R.normal(0,.0016),BZ0+.32+j*q),rot((1,0,0),R.normal(0,.35))@rot((0,0,1),R.normal(0,.35)))); gc.append(A([(.72,.38,.25),(.64,.33,.22),(.78,.45,.31),(.58,.33,.25)])[R.integers(4)]*R.uniform(.82,1.12))
V,F,uv,i=many(box(q-.012,.022,q-.012,.004),g); K.put((V,F),None,'clay','floor',tint=A(gc)[i],wear=lambda p:np.clip((f2(p,1.6,4,5)-.56)*4,0,1),col=False)
FB=wall((BX0+.11,BZ1),(BX0+.11,BZ0),-8,BY,CREAM,holes=((1.1,1.8,-1.85,-.65),(3.6,4.3,-1.85,-.65)),lo=.58)
for x in (1.45,3.95): window(FB,x,-1.25,.66,1.16,z=.05,glow=1.0 if x>2 else .5,shut=True,op=(172,165),col=(.18,.30,.42))
wall((BX0,BZ0+.11),(BX1,BZ0+.11),-8,BY,CREAM); wall((BX1-.11,BZ0),(BX1-.11,BZ1),-8,BY,ROSE); wall((BX1,BZ1-.11),(BX0,BZ1-.11),-8,BY,CREAM)
def parapet(a,b,h=.34):
    a,b=A(a,float),A(b,float); L=np.linalg.norm(b-a); m=M(((a[0]+b[0])/2,0,(a[1]+b[1])/2),rot((0,1,0),-math.degrees(math.atan2(b[1]-a[1],b[0]-a[0])))); K.put(box(L,h,.18,.01,(max(2,int(L/.3)),2,1)),m@M((0,BY+h/2,0)),'plaster','brick',wear=patchy(.52),tint=tone(CREAM)); n=max(1,int(L/.62))
    for i in range(n): K.put(box(L/n-.008,.055,.25,.012,(3,1,1)),m@M((-L/2+(i+.5)*L/n,BY+h+.025+R.normal(0,.002),0),E(R.normal(0,.5),R.normal(0,.5))),'stone','plaster',wear=lambda p:np.clip((f2(p+i,4,3,8)-.58)*4,0,1),tint=A((.95,.88,.78))*R.uniform(.88,1.08))
parapet((BX0+.10,BZ0),(BX0+.10,-.10)); parapet((BX0+.10,.72),(BX0+.10,BZ1)); parapet((BX0,BZ0+.10),(BX1,BZ0+.10)); parapet((BX1-.10,BZ0),(BX1-.10,-.6)); parapet((BX0,BZ1-.10),(3.0,BZ1-.10))
# board across the lane
for k,z in enumerate((.17,.40)): K.put(box(2.55,.036,.215,.004,(7,1,1)),M((-.17,.66+.004*k,z),rot((0,0,1),-1.2 if k else -.9)@E(1.2*k-.5)),'wood',tint=A((.92,.84,.74))*(1-.12*k))
K.put(box(.20,.16,.52,.01),M((BX0+.10,.555,.29)),'brick',tint=(1.,.92,.85)); K.put(box(.24,.12,.50,.01),M((XE-.18,.585,.29),rot((0,0,1),-37)),'wood',tint=(.6,.5,.42))
# stair house with a lamp over the door
HX0,HX1,HZ0,HZ1,HT=3.0,4.95,-.72,1.42,2.10
wall((HX0,HZ0),(HX1,HZ0),BY,HT,ROSE,.16,lo=.60,holes=((.40,1.16,BY,BY+1.42),)); wall((HX0,HZ1),(HX0,HZ0),BY,HT,ROSE,.16,holes=((.75,1.40,BY+.62,BY+1.22),)); wall((HX1,HZ0),(HX1,HZ1),BY,HT,ROSE,.16); wall((HX1,HZ1),(HX0,HZ1),BY,HT,ROSE,.16)
window(M((HX0,0,HZ1))@M(r=rot((0,1,0),90)),1.075,BY+.92,.62,.58,z=-.06,glow=1.2,col=(.18,.30,.42))
K.put(box(HX1-HX0+.34,.09,HZ1-HZ0+.34,.012,(8,1,8)),M(((HX0+HX1)/2,HT+.045,(HZ0+HZ1)/2)),'stone','plaster',wear=.2,tint=(.90,.82,.72)); K.put(box(HX1-HX0+.10,.05,HZ1-HZ0+.10,.01,(8,1,8)),M(((HX0+HX1)/2,HT+.11,(HZ0+HZ1)/2)),'floor',tint=(.50,.46,.42))
K.put(box(.045,1.40,.76,.006,(1,4,3)),M((HX0+.40-.72*.39,BY+.715,HZ0-.03-.69*.39),rot((0,1,0),-133.8)),'paint','wood',wear=lambda p:np.clip(.12+1.8*(f2(p,3,3)-.5)+.4*ss(-.4,-.7,p[:,1]),0,1),tint=(.16,.32,.36))
RM=((HX0+HX1)/2,(HZ0+HZ1)/2)                                             # a small room: rug, shelf, a lamp, the hatch to the stairs, a bowl somebody fills every evening
K.put(sheet(np.stack(np.meshgrid(np.linspace(HX0+.1,HX1-.1,18),np.linspace(HZ0+.1,HZ1-.1,20),indexing='ij'),-1)[...,[0,0,1]]*[1,0,1]+[0,HT-.02,0],.01)[:2],None,'plaster',tint=CREAM,col=False)
pipe([(3.78,HT-.02,.30),(3.78,1.78,.30)],.004,seg=4,col=False); K.put(shade(.155,.095),M((3.78,1.69,.30)),'metal','rust',wear=.2,tint=(.20,.34,.30),col=False); bulb((3.78,1.68,.30),.028,2.4)
K.put(sheet(np.stack([np.stack([np.full(13,x),BY+.012+.004*np.sin(np.linspace(0,9,13)+x*7),np.linspace(-.42,.78,13)],1) for x in np.linspace(3.42,4.16,11)]),.008),None,'cloth',tint=lambda p:np.where((np.sin(p[:,2]*32)>.3)[:,None],V3(.72,.20,.15),np.where((np.sin(p[:,2]*32)<-.6)[:,None],V3(.95,.74,.36),V3(.24,.30,.42))),deg=60)
K.put(box(.62,.03,.62,.006,(4,1,4)),M((4.45,BY+.02,.95)),'wood',tint=(.62,.50,.40)); K.put(tube([(4.38,BY+.04,.70),(4.38,BY+.06,.70),(4.52,BY+.06,.70),(4.52,BY+.04,.70)],.007,6),None,'metal','rust',wear=.5,col=False)
for y,L_ in ((BY+.72,1.1),(BY+1.12,1.1)):
    K.put(box(.24,.028,L_,.004,(2,1,6)),M((HX1-.22,y,.0)),'wood',tint=(.85,.70,.56)); q=np.random.default_rng(int(y*100)); z=-.46
    while z<.46: r_=q.uniform(.030,.048); h=q.uniform(.09,.19); c=A([(.75,.36,.16),(.30,.42,.24),(.80,.66,.40),(.55,.14,.12),(.30,.36,.46)])[q.integers(5)]; K.put(lathe([(0,0),(r_,0),(r_*1.04,.01),(r_,h*.8),(r_*.7,h*.9),(r_*.75,h),(0,h)],12),M((HX1-.22+q.normal(0,.02),y+.014,z)),'paint',tint=c,col=False); z+=r_*2+q.uniform(.02,.07)
K.put(lathe([(0,.012),(.062,.010),(.080,.045),(.088,.047),(.082,.0),(0,.0)][::-1],20),M((3.52,BY+.02,-.10)),'paint',tint=(.30,.46,.62),col=False); q=np.random.default_rng(2); V,F,uv,i=many(box(.012,.008,.012,.003),[M((3.52+math.cos(a_)*r_,BY+.040+q.uniform(0,.014),-.10+math.sin(a_)*r_),E(q.uniform(0,360),q.uniform(0,60))) for a_,r_ in zip(q.uniform(0,6.28,60),q.uniform(0,.062,60))]); K.put((V,F),None,'wood',tint=(1.0,.62,.36),col=False,chunk='fine')
pipe([(HX0+.14,BY+.10,1.18),(HX0+.10,BY+1.25,1.26)],.013,'wood',(.95,.80,.55),6,wear=0,col=False); K.put(lathe([(.035,.16),(.05,.12),(.085,.0),(0,.0)][::-1],10),M((HX0+.145,BY+.0,1.175)),'cloth',tint=(1.05,.85,.48),col=False)
pipe([(HX0+.78,BY+1.72,HZ0-.07),(HX0+.78,BY+1.76,HZ0-.17),(HX0+.78,BY+1.70,HZ0-.24)],.009,seg=6,col=False); K.put(shade(.09,.056),M((HX0+.78,BY+1.655,HZ0-.24)),'metal','rust',wear=.3,tint=(.35,.40,.36),col=False); bulb((HX0+.78,BY+1.64,HZ0-.24),.026,.60)
# awning over the side window: a step on the way up
AW=sheet(np.stack([np.stack([np.full(13,HX0-.08-.62*t),np.full(13,BY+1.36-.26*t-.03*math.sin(t*3)),np.linspace(.02,1.02,13)],1) for t in np.linspace(0,1,8)]),.012); K.put(AW,None,'cloth',tint=lambda p:np.where((np.floor(p[:,2]/.125)%2>0)[:,None],V3(.72,.20,.14),V3(1.05,.95,.80)),deg=60)
for z in (.05,.99): pipe([(HX0-.08,BY+1.0,z),(HX0-.68,BY+1.09,z)],.009,seg=6,col=False); pipe([(HX0-.70,BY+1.09,z-.0),(HX0-.70,BY+1.10,z+.001)],.012,seg=6,col=False)
K.scan('exterior_aircon_unit',M((4.35,BY+.32,-.98),E(180)),1800,ROOT) if False else None
K.scan('wooden_crate_01',M((2.42,BY,1.12),E(4)),1500,ROOT); K.scan('wooden_crate_01',M((2.50,BY+.335,1.14),E(-9)),1500,ROOT,tint=(.9,.85,.8)); K.scan('plastic_crate_01',M((2.05,BY,.74),E(32)),1300,ROOT)
# pergola: four posts, beams, a vine and lamps
PGX,PGZ,PY=(1.02,2.95),(-4.02,-1.95),2.42; posts=[]
for i,x in enumerate(PGX):
    for j,z in enumerate(PGZ): K.put(box(.095,PY-BY,.095,.012,(1,8,1)),M((x,(PY+BY)/2,z),E(R.normal(0,1),R.normal(0,.5),R.normal(0,.5))),'wood',tint=(.62,.52,.44)); K.put(box(.17,.10,.17,.012),M((x,BY+.05,z)),'stone'); posts.append(K.beam('post',[(x,BY-.4,z),(x,BY+.3,z),(x,1.3,z),(x,PY,z)],[.056]*4,f'perg{i}{j}'))
for j,z in enumerate(PGZ): beam((PGX[0]-.30,PY-.03,z),(PGX[1]+.30,PY-.03,z),.07,.12,tint=(.60,.51,.43),col=False); K.beam('beam',[(PGX[0]-.28,PY-.012,z),(2.,PY-.012,z),(PGX[1]+.28,PY-.012,z)],[.042]*3,f'pb{j}')
for i,x in enumerate(np.linspace(PGX[0]+.05,PGX[1]-.05,6)): beam((x,PY+.06,PGZ[0]-.25),(x,PY+.065,PGZ[1]+.25),.05,.085,tint=(.64,.55,.47),col=False); K.beam('beam',[(x,PY+.070,PGZ[0]-.24),(x,PY+.070,-3.),(x,PY+.070,PGZ[1]+.24)],[.030]*3,f'pr{i}')
def vine(P,n,size=.085,seed=1,spread=.10,pal=((.20,.34,.07),(.28,.42,.09),(.14,.25,.06),(.55,.42,.09),(.52,.18,.07)),p=(.32,.26,.18,.14,.10),shape=IVY,mat='leaf'):
    q=np.random.default_rng(seed); P=A(P,float); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; s=q.uniform(.0,d[-1],n); C=np.stack([np.interp(s,d,P[:,k]) for k in range(3)],1)+q.normal(0,spread,(n,3))*V3(1,.8,1); N=nrm(q.normal(0,1,(n,3))+V3(0,.9,0)); V,F,uv,i,nn=leaves(C,N,size,q,shape); c=A(pal)[q.choice(len(pal),n,p=p)]*q.uniform(.75,1.3,(n,1)); K.put((V,F,uv),None,mat,tint=c[i],N=nn,col=False,chunk='fine',wear=1.)
def stem(P,r0=.018,r1=.005,**k): K.put(tube(P,np.linspace(r0,r1,len(P)),6),None,'wood',tint=(.42,.34,.27),col=False,**k)
t=np.linspace(0,1,14); tw=lambda c,h0,h1,r_=.075,w=2.2:np.c_[c[0]+np.cos(t*w*6.28)*r_,h0+(h1-h0)*t,c[1]+np.sin(t*w*6.28)*r_]
P1=tw((PGX[0],PGZ[0]),BY+.10,PY+.1); stem(P1,.022,.012); P2=np.r_[P1[-1:],[(1.35,PY+.13,-3.8),(1.8,PY+.13,-3.5),(2.3,PY+.12,-3.6),(2.9,PY+.12,-3.2)]]; stem(P2,.012,.005); P3=np.r_[P1[-1:],[(1.2,PY+.13,-3.4),(1.15,PY+.13,-2.8),(1.6,PY+.13,-2.3),(1.9,PY+.12,-1.9)]]; stem(P3,.012,.005)
vine(P1,150,.062,1,.045)
for j,Pq in enumerate((P2,P3,[(1.75,PY+.13,-3.5),(2.0,PY+.14,-3.0),(1.8,PY+.13,-2.5),(2.3,PY+.12,-2.1)],[(1.15,PY+.13,-3.1),(1.6,PY+.14,-2.9),(2.2,PY+.13,-2.7),(2.75,PY+.12,-2.75)],[(1.1,PY+.12,-4.0),(1.9,PY+.13,-4.05),(2.8,PY+.12,-3.9)],[(.98,PY+.12,-3.9),(.95,PY+.13,-3.0),(1.0,PY+.12,-2.0)])):
    if j>1: stem(Pq,.009,.004)
    vine(Pq,520 if j<2 else 420,.072,20+j,.085)
for x,z,l in ((1.45,-3.05,.55),(2.05,-3.55,.42),(1.75,-2.15,.48),(2.6,-3.3,.35),(1.25,-1.9,.5),(.98,-2.6,.6),(1.0,-3.4,.42),(1.6,-4.1,.5),(2.3,-4.08,.38),(2.35,-2.05,.4)): Pv=[(x,PY+.05,z),(x+.02,PY-l*.5,z+.03),(x-.02,PY-l,z)]; stem(Pv,.005,.002); vine(Pv,int(l*110),.058,int(l*100),.030)
def grapes(c): q=np.random.default_rng(int(c[0]*100)); n=26; h=q.uniform(0,1,n); P=np.c_[q.normal(0,.022,n)*(1.2-h),-h*.13,q.normal(0,.022,n)*(1.2-h)]+A(c); V,F,uv=lathe([(0,-1),(.7,-.7),(1,0),(.7,.7),(0,1)],7); V,F,uv,i=many((V,F,uv),[M(p,None,.0135) for p in P]); K.put((V,F),None,'leaf',tint=(A([.16,.05,.16])*q.uniform(.6,1.5,(n,1)))[i],col=False,deg=80,chunk='fine')
for c in ((1.55,PY-.06,-3.35),(2.15,PY-.05,-3.0),(1.35,PY-.05,-2.55),(1.95,PY-.05,-2.45),(2.45,PY-.06,-3.55)): grapes(c)
# table, two chairs, coffee; a book left open
K.push(M((2.0,BY,-3.0),E(14))); K.put(lathe([(0,.70),(.36,.70),(.375,.712),(.37,.725),(0,.728)][::1],28),None,'metal','rust',wear=lambda p:np.clip(.15+1.6*(f2(p,4,3)-.5),0,1),tint=(.26,.42,.40)); pipe([(0,.03,0),(0,.36,0),(0,.70,0)],.020,tint=(.26,.42,.40))
for a_ in (0,90,180,270): c,s=math.cos(math.radians(a_)),math.sin(math.radians(a_)); pipe([(0,.16,0),(c*.12,.13,s*.12),(c*.24,.03,s*.24),(c*.28,.012,s*.28)],.011,seg=6,tint=(.26,.42,.40),col=False)
K.put(lathe([(0,.0),(.030,.0),(.062,.008),(.064,.012),(.03,.006),(0,.005)],16),M((.12,.728,.06)),'paint',tint=(1.1,1.08,1.),col=False); K.put(lathe([(0,.004),(.022,.004),(.034,.040),(.036,.052),(.032,.052),(.030,.040),(0,.036)],16),M((.12,.734,.06)),'paint',tint=(1.1,1.08,1.),col=False); K.put(tube([(.152,.775,.06),(.172,.772,.06),(.170,.752,.06),(.150,.748,.06)],.0035,6),None,'paint',tint=(1.1,1.08,1.),col=False)
for sg in (-1,1): K.put(sheet(np.stack([np.stack([np.linspace(-.10,.10,5),np.full(5,.733+.016*math.sin(t_*2.6)),np.full(5,-.10+sg*t_*.14)],1) for t_ in np.linspace(0,1,6)]),.004),M((-.12,0,.02),E(24)),'cloth',tint=(1.12,1.05,.92),col=False)
K.pop()
def chair(x,z,yaw):
    K.push(M((x,BY,z),E(yaw))); C=dict(tint=(.26,.42,.40)); K.put(box(.38,.022,.38,.01,(4,1,4)),M((0,.44,0)),'wood',tint=(.75,.60,.46))
    for sx in (-1,1): pipe([(sx*.18,0,.18),(sx*.165,.44,.165)],.010,seg=6,**C); pipe([(sx*.18,0,-.20),(sx*.165,.44,-.17),(sx*.16,.66,-.19),(sx*.145,.86,-.225)],.010,seg=6,**C)
    pipe([(-.145,.86,-.225),(-.07,.90,-.235),(.07,.90,-.235),(.145,.86,-.225)],.010,seg=6,**C)
    for y in (.62,.72): K.put(box(.30,.05,.012,.004,(3,1,1)),M((0,y,-.195-.04*(y-.62)/.1)),'wood',tint=(.75,.60,.46),col=False)
    K.put(box(.36,.06,.36,.028,(5,1,5)),M((0,.475,0)),'cloth',tint=(.86,.62,.22)); K.pop()
chair(1.52,-3.32,-50); chair(2.62,-2.62,150)
# pots along the walls
GER=((.16,.30,.07),(.22,.38,.10),(.85,.10,.09),(.95,.30,.24)); LAV=((.26,.34,.18),(.34,.42,.24),(.42,.28,.62),(.55,.38,.75))
def pot(x,y,z,s,kind,seed):
    K.scan('planter_pot_clay',M((x,y,z),E(seed*50),s*1.5),700,ROOT,tint=(1.,.95,.9)); q=np.random.default_rng(seed); top=y+.21*s*1.5
    if kind=='ger': vine([(x-.05,top+.05,z),(x+.05,top+.10,z)],90,.060*s,seed,.075*s,GER,(.42,.26,.20,.12),OVAL)
    elif kind=='lav':
        for i in range(26): a_=q.uniform(0,6.28); d=q.uniform(.02,.11)*s; h=q.uniform(.16,.30)*s; P=[(x+math.cos(a_)*d*.3,top-.02,z+math.sin(a_)*d*.3),(x+math.cos(a_)*d*1.4,top+h,z+math.sin(a_)*d*1.4)]; K.put(tube(P,.0018,3,cap=False),None,'leaf',tint=(.26,.34,.18),col=False,chunk='fine'); vine([(P[1][0],P[1][1]-.05*s,P[1][2]),P[1]],9,.016,seed*40+i,.004,LAV[2:],(.6,.4),OVAL)
        vine([(x,top,z),(x,top+.08*s,z)],60,.040*s,seed+5,.05*s,LAV[:2],(.5,.5),OVAL)
    else: vine([(x,top,z),(x,top+.24*s,z)],110,.060*s,seed,.085*s,((.10,.22,.05),(.17,.31,.08),(.24,.38,.10)),(.4,.35,.25),OVAL); stem([(x,top-.03,z),(x+.01,top+.15*s,z),(x,top+.30*s,z)],.008,.003)
for a_ in ((1.02,BY,-1.35,1.0,'ger',1),(1.05,BY,-1.02,.75,'lav',2),(4.85,BY,-4.05,1.25,'bush',3),(4.50,BY,-4.12,.95,'ger',4),(4.12,BY,-4.10,.8,'lav',5),(3.35,BY,-4.12,1.1,'bush',6),(BX0+.10,BY+.395,-2.55,.62,'ger',7),(BX0+.10,BY+.395,1.15,.66,'lav',8),(4.86,BY,-3.55,.9,'lav',9),(4.60,HT+.13,1.0,.9,'ger',10)): pot(*a_)
K.scan('wooden_bucket_01',M((3.72,BY,-1.08),E(40)),1100,ROOT); K.scan('concrete_cat_statue',M((BX1-.10,BY+.395,-1.05),E(-115),1.15),1500,ROOT)
# skylight on the terrace
K.push(M((4.05,BY,-2.55))); 
for z in (-.42,.42): K.put(box(1.04,.16,.05,.006,(3,1,1)),M((0,.08,z)),'paint','rust',wear=.35,tint=(.55,.60,.56))
for x in (-.5,.5): K.put(box(.05,.16,.84,.006,(1,1,3)),M((x,.08,0)),'paint','rust',wear=.35,tint=(.55,.60,.56))
for sg in (-1,1):
    V=A([(-.5,.16,sg*.42),(.5,.16,sg*.42),(.5,.42,0),(-.5,.42,0)]); K.put((V,A([(0,1,2),(0,2,3)]) if sg<0 else A([(0,2,1),(0,3,2)]),V[:,[0,1]]*.3),None,'paint',chunk='glass',tint=(1.2,.85,.45),glow=.10,deg=80)
    for x in (-.5,-.17,.17,.5): beam((x,.16,sg*.42),(x,.425,0),.028,.024,'paint',(.60,.64,.60),col=False)
beam((-.52,.43,0),(.52,.43,0),.04,.035,'paint',(.60,.64,.60),col=False); K.put(box(.98,.02,.82,.002),M((0,.02,0)),'paint',tint=(1.3,.75,.30),glow=.9,col=False)
for x in (-.5,.5): K.put(poly([(-.42,.16),(.42,.16),(0,.42)],.02),M((x,0,0),rot((0,1,0),90)),'paint','rust',wear=.3,tint=(.55,.60,.56))
K.pop()

# ================================================================ C: iron shed roof at the back, with the dovecote
CZ0,CZ1,CX0,CX1=2.95,6.35,-1.75,5.1; CY=lambda z:1.52+(z-CZ0)*.33
def corr(x0,x1,z0,z1,lift,tint,seed,rust_=.35):
    xs=np.linspace(x0,x1,int((x1-x0)/.0195)); zs=np.linspace(z0,z1,6); q=np.random.default_rng(seed); X,Z=np.meshgrid(xs,zs,indexing='ij'); Y=CY(Z)+lift+.010*np.cos(X*2*np.pi/.078)+.012*np.sin((X-x0)*5+seed)*(Z<z0+.3); K.put(sheet(np.stack([X,Y,Z],-1)),None,'iron','rust',wear=lambda p:np.clip(rust_+1.9*(f2(p,2.4,3,seed)-.5)+.25*ss(z0+.35,z0,p[:,2]),0,1),tint=tint,col=False,deg=70)
    G=np.stack([X,Y-.002,Z],-1); V,F,uv=sheet(G); K.put((V,F[:,::-1],uv),None,'iron','rust',wear=.5,tint=A(tint)*.7,col=False,deg=70)
w=.94; n=int(math.ceil((CX1-CX0)/(w-.06)))
for r,(z0,z1) in enumerate(((4.55,6.35),(2.88,4.72))):
    for i in range(n): x0=CX0+i*(w-.06); corr(x0,min(x0+w,CX1+.05),z0,z1,.012*(1-r)*0+.016*r+.006*(i%2),A([(.95,.95,.92),(.72,.80,.78),(1.05,.92,.80),(.80,.55,.42)])[(i*3+r*2)%4]*R.uniform(.85,1.05),i*7+r,.20+.25*((i+r)%3==0))
K.put(box(CX1-CX0+.02,.02,(CZ1-2.90)/math.cos(math.atan(.33)),.002,(20,1,10)),M(((CX0+CX1)/2,CY((2.90+CZ1)/2)-.002,(2.90+CZ1)/2),rot((1,0,0),-math.degrees(math.atan(.33)))),'iron',chunk='solid'); K.put(box(CX1-CX0-.1,.08,(CZ1-2.98)/math.cos(math.atan(.33)),.002,(10,1,6)),M(((CX0+CX1)/2,CY((2.98+CZ1)/2)-.075,(2.98+CZ1)/2),rot((1,0,0),-math.degrees(math.atan(.33)))),'wood',tint=(.5,.42,.35),col=False)
FC=wall((CX1-.05,CZ0+.12),(CX0+.05,CZ0+.12),-8,1.40,A(OCHRE)*V3(.95,1.02,1.12),holes=((1.4,2.1,-.75,.55),(3.6,4.3,-.75,.55),(5.5,6.2,-.75,.55)),lo=.57)
for x,g_ in ((1.75,1.0),(3.95,0.),(5.85,1.2)): window(FC,x,-.10,.66,1.24,z=.05,glow=g_,shut=True,op=(170,140) if x<3 else (165,172),col=(.30,.16,.12))
wall((CX0+.05,CZ0+.1),(CX0+.05,CZ1),-8,1.45,ROSE); wall((CX1-.05,CZ1),(CX1-.05,CZ0+.1),-8,1.45,ROSE); 
for sg,x in ((-1,CX0+.05),(1,CX1-.05)): V,F,_=poly([(CZ0+.1,1.4),(CZ1,1.4),(CZ1,CY(CZ1)-.1),(CZ0+.1,CY(CZ0)-.06)],.2); K.put((V,F),M((x,0,0),rot((0,1,0),-90)),'plaster','brick',wear=.3,tint=ROSE)
for x in (2.35,2.65): beam((x,.66,1.30),(x,1.60,3.10),.035,.055,tint=(.80,.70,.58),col=False)                                       # ladder from the parapet to the iron roof
for i in range(8): t_=(i+.5)/8; pipe([(2.33,.675+.94*t_,1.30+1.80*t_),(2.67,.675+.94*t_,1.30+1.80*t_)],.014,'wood',(.80,.70,.58),6,wear=0,col=False)
K.beam('beam',[(2.5,.70,1.32),(2.5,1.17,2.22),(2.5,1.625,3.09)],[.030]*3,'ladder')
# dovecote: boards, a low door, holes with landing shelves
K.push(M((3.35,CY(4.55)-.10,4.55),E(-9))); W,H,D=1.55,1.05,1.05; WD=dict(mat='wood',vary=.14)
for x in (-W/2+.08,W/2-.08):
    for z in (-D/2+.08,D/2-.08): K.put(box(.09,.5,.09,.006),M((x,.02,z)),tint=(.6,.52,.45),**WD)
K.put(box(W,.05,D,.005,(5,1,4)),M((0,.27,0)),tint=(.75,.66,.56),**WD)
def boards(L,h,m,tint,hole=None,bw=.13):
    n=int(round(L/bw)); w=L/n
    for i in range(n):
        x=-L/2+(i+.5)*w; hs=[q for q in (hole or []) if q[0]-.001<x<q[1]+.001]; ys=[(0,h)] if not hs else [(0,hs[0][2]),(hs[0][3],h)]
        for a_,b_ in ys:
            if b_-a_>.02: K.put(box(w-.006,b_-a_,.022,.003,(1,max(1,int((b_-a_)/.25)),1)),m@M((x,(a_+b_)/2,R.normal(0,.002))),'wood','paint',wear=lambda p:np.clip(.75+2.4*(f2(p+x,4.4,3)-.52),0,1),tint=tint,vary=.10)
PB=(.62,.58,.48); base=.295
boards(W,H-.10,M((0,base,-D/2)),PB,[(-.62,-.16,.0,.52),(.12,.64,.50,.74)]); boards(W,H-.10,M((0,base,D/2)),PB); boards(D,H-.10,M((-W/2,base,0),rot((0,1,0),90)),PB); boards(D,H-.10,M((W/2,base,0),rot((0,1,0),90)),PB,[(-.30,.30,.20,.62)])
K.push(M((-.62,base+.26,-D/2-.02),rot((0,1,0),78))); K.put(box(.46,.52,.022,.004,(2,2,1)),M((.23,0,0)),'wood','paint',wear=.5,tint=PB); K.put(box(.40,.05,.02,.003),M((.23,.13,-.02)),**WD); K.put(box(.40,.05,.02,.003),M((.23,-.13,-.02)),**WD); K.pop()   # its door
K.put(box(.60,.028,.17,.004,(3,1,1)),M((.38,base+.47,-D/2-.09)),**WD); K.put(box(.15,.028,.66,.004,(1,1,3)),M((W/2+.08,base+.17,0)),**WD)
for sg in (-1,1): # roof boards
    m=M((0,base+H+.10,0))@M(r=rot((1,0,0),sg*31)); K.put(box(W+.26,.026,.74,.004,(6,1,4)),m@M((0,-.0,sg*.35)),'wood','paint',wear=.2,tint=(.55,.46,.40)); 
    for i in range(6): K.put(box(W+.28,.012,.13,.002,(4,1,1)),m@M((0,.020+.004*(i%2),sg*(.06+i*.118)),rot((1,0,0),-sg*3)),'iron','rust',wear=.55,tint=(.75,.62,.52),col=False)
K.put(box(W+.28,.03,.09,.01,(3,1,1)),M((0,base+H+.125,0)),'metal','rust',wear=.5,tint=(.6,.58,.52))
for sg in (-1,1): K.put(poly([(-D/2,H-.12),(D/2,H-.12),(0,H+.08)],.022),M((sg*W/2,base,0),rot((0,1,0),90)),tint=(.75,.66,.56),**WD)
q=np.random.default_rng(6); n=520; P=np.c_[q.uniform(-W/2+.08,W/2-.08,n),base+.012+q.uniform(0,.035,n),q.uniform(-D/2+.08,D/2-.08,n)]; a_=q.uniform(0,6.28,n); L=q.uniform(.05,.13,n); B=np.stack([np.cos(a_)*L,q.normal(0,.012,n),np.sin(a_)*L],1); s=np.stack([-np.sin(a_),0*a_,np.cos(a_)],1)*.0028; V=np.stack([P-s,P+s,P+B+s,P+B-s],1).reshape(-1,3); F=(A([(0,2,1),(0,3,2),(0,1,2),(0,2,3)])[None]+np.arange(n)[:,None,None]*4).reshape(-1,3); K.put((V,F),None,'cloth',tint=np.repeat(A([(1.15,.88,.42)])*q.uniform(.6,1.1,(n,1)),4,0),col=False,chunk='fine',deg=10)       # straw
for x in (-.45,0,.45): K.put(box(.40,.015,.30,.003),M((x,base+.42,D/2-.17)),**WD); K.put(box(.40,.07,.012,.003),M((x,base+.45,D/2-.32)),**WD)
K.pop()
# mast with an aerial, wires to the chimney and the dovecote
MX,MZ=-.55,3.75; MB=CY(MZ); pipe([(MX,MB-.05,MZ),(MX,MB+1.2,MZ),(MX+.01,MB+2.25,MZ)],[.030,.028,.026],tint=(.62,.62,.58),seg=10,wear=.3); K.beam('post',[(MX,MB-.4,MZ),(MX,MB+.6,MZ),(MX,MB+1.4,MZ),(MX+.01,MB+2.25,MZ)],[.032,.031,.030,.028],'mast'); K.put(box(.26,.02,.26,.004),M((MX,MB+.015,MZ),rot((1,0,0),-18)),'metal','rust',wear=.4,tint=(.5,.5,.46))
i=K.beam('beam',[(MX-.62,MB+2.04,MZ-.02),(MX,MB+2.06,MZ-.05),(MX+.72,MB+2.05,MZ-.07)],[.016]*3,'yagi'); pipe(K.beams[i]['p'],.012,tint=(.75,.75,.72),seg=8,wear=.15,col=False)
for k,x in enumerate(np.linspace(-.58,.68,8)): l=.34-.022*k; pipe([(MX+x,MB+2.062,MZ-.05-l),(MX+x,MB+2.062,MZ-.05+l)],.0045,tint=(.80,.80,.78),seg=5,wear=.1,col=False)
def rope(a,b,sag,r,name,T,n=15,tint=(.10,.095,.09),mat='paint',vis=None,**k):
    a,b=A(a,float),A(b,float); t_=np.linspace(0,1,n)[:,None]; P=a+(b-a)*t_; P[:,1]-=sag*4*(t_*(1-t_))[:,0]; i=K.beam('rope',P,r,name,T=T,**k); K.put(tube(P,vis or r,6),None,mat,tint=tint,col=False,node=K.bind(i)); return i,P
CT=V3(CX,2.70,CZ)
for y in (2.40,): pipe([(CX-.32,y,CZ-.27),(CX+.32,y,CZ-.27),(CX+.32,y,CZ+.27),(CX-.32,y,CZ+.27),(CX-.32,y,CZ-.27)],.008,seg=5,col=False)
rope((MX-.02,MB+1.85,MZ-.02),(CX+.30,2.42,CZ+.27),.16,.011,'cable',150,17)
# washing line between the pergola and the stair house
i,P=rope((PGX[1],2.02,PGZ[1]+.04),(HX0-.02,2.00,HZ0+.02),.05,.007,'line',120,13,tint=(.9,.86,.76),mat='cloth') if False else rope((PGX[0]+.02,1.98,PGZ[1]+.03),(1.05,1.93,1.38),.10,.008,'line',110,17,tint=(.92,.88,.78),mat='cloth')
pipe([(1.05,BY,1.40),(1.05,1.2,1.40),(1.05,2.02,1.40)],.022,tint=(.45,.48,.46)); K.beam('post',[(1.05,BY-.4,1.40),(1.05,.9,1.40),(1.05,1.5,1.40),(1.05,2.02,1.40)],[.028]*4,'pole')
ln=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; on=lambda s:A([np.interp(s,ln,P[:,k]) for k in range(3)])
def hang(s0,s1,h,tint,cut=None,seed=0,fold=.035,nx=15,ny=15):
    q=np.random.default_rng(seed); u=np.linspace(0,1,nx); v=np.linspace(0,1,ny); G=np.zeros((ny,nx,3)); ph=q.uniform(0,6.28,3)
    for a_,x in enumerate(u):
        c=on(s0+(s1-s0)*x)
        for b_,y in enumerate(v): G[b_,a_]=c+V3(fold*(math.sin(x*9+ph[0])*.6+math.sin(x*17+y*2+ph[1])*.4)*y+.05*math.sin(y*1.4)*y,-h*y*(1-.02*math.sin(x*8+ph[2])),.006*math.sin(y*7+ph[1]))
    if cut: keep=[(b_,a_) for b_ in range(ny-1) for a_ in range(nx-1) if cut((u[a_]+u[a_+1])/2,(v[b_]+v[b_+1])/2)]
    V,F,uv=sheet(G,.004) if not cut else sheet(G)
    if cut: k_=set(keep); f=[]; [f.extend([(b_*nx+a_,(b_+1)*nx+a_,b_*nx+a_+1),(b_*nx+a_+1,(b_+1)*nx+a_,(b_+1)*nx+a_+1)]) for b_,a_ in keep]; f=A(f); m=len(V); N=vnormals(V,f); V=np.r_[V+N*.0015,V-N*.0015]; F=np.r_[f,f[:,::-1]+m]; uv=np.r_[uv,uv]
    K.put((V,F,uv),None,'cloth',tint=tint,col=False,node=K.bind(i),deg=80,wear=1.)
    for x in (.04,.96) if s1-s0<.6 else (.03,.35,.67,.97): c=on(s0+(s1-s0)*x); K.put(box(.010,.055,.016,.003),M(c+V3(0,-.012,0)),'wood',tint=(1.1,.95,.72),col=False,node=K.bind(i))
stripe=lambda a_,b_,k:lambda p:np.where((np.sin(p[:,2]*k)>.1)[:,None],V3(*a_),V3(*b_))
shirt=lambda x,y:(y<.32) or .20<x<.80; pants=lambda x,y:(y<.30) or x<.44 or x>.56
hang(.16,1.02,1.02,(1.12,1.06,.96),None,1); hang(1.10,1.62,.62,stripe((.22,.36,.55),(1.05,1.0,.92),70),shirt,2,.02,21,17); hang(1.72,2.06,.66,(.62,.16,.12),pants,3,.02,17,15); hang(2.18,2.86,.80,stripe((1.05,.86,.42),(1.05,.98,.88),38),None,4); 
for s in (2.92,3.02): hang(s,s+.065,.20,(.95,.35,.28),lambda x,y:True,5+int(s*10),.004,4,7)
# lamps on a string from the pergola to the ridge
i,P=rope((PGX[0]-.02,PY-.05,PGZ[0]+.6),(XR+.10,YR+.16,-3.05),.30,.0085,'lamps',95,19,tint=(.05,.05,.05)); ln=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
def dyn_bulb(s): n0=len(K.P); bulb(on(s)+V3(0,-.035,0)); [K.P[k].update(node=K.bind(i)(K.P[k]['V'])) for k in range(n0,len(K.P))]
for s in np.arange(.25,ln[-1]-.1,.42): dyn_bulb(s)
i,P=rope((PGX[0],PY-.08,PGZ[1]-.02),(PGX[1],PY-.08,PGZ[0]+.02),.16,.004,'lamps2',60,13,tint=(.05,.05,.05)); ln=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
for s in np.arange(.25,ln[-1]-.1,.36): dyn_bulb(s)
# dish on the stair house, a step for the leap to it
K.push(M((3.45,HT+.13,.55),E(-60))); pipe([(0,0,0),(0,.30,0)],.018,tint=(.6,.6,.58)); K.put(sheet(np.stack([np.stack([np.cos(np.linspace(0,6.2832,21))*r_*.30,np.sin(np.linspace(0,6.2832,21))*r_*.33,np.full(21,.075*r_*r_)],1) for r_ in np.linspace(.02,1,7)]),.008),M((0,.40,.06),rot((1,0,0),-32)),'paint','rust',wear=lambda p:np.clip(.1+1.5*(f2(p,5,3)-.5),0,1),tint=(.95,.92,.85)); pipe([(0,.22,.10),(0,.30,.32),(0,.52,.36)],.008,tint=(.6,.6,.58),seg=6,col=False); K.put(box(.04,.05,.09,.01),M((0,.535,.34),rot((1,0,0),-30)),'paint',tint=(.15,.15,.15),col=False); K.pop()

# ================================================================ the town: only seen, never walked on
q=np.random.default_rng(21); far=dict(chunk='far',col=False)
def house(x,z,w,d,yaw,eave,rise,col,rc,seed):
    r=np.random.default_rng(seed); K.push(M((x,0,z),E(yaw))); g0=-8.5; h=eave-g0
    V=[(-w/2,g0,-d/2),(w/2,g0,-d/2),(w/2,g0,d/2),(-w/2,g0,d/2),(-w/2,eave,-d/2),(w/2,eave,-d/2),(w/2,eave,d/2),(-w/2,eave,d/2),(0,eave+rise,-d/2),(0,eave+rise,d/2)]; F=[(0,4,1),(1,4,5),(1,5,2),(2,5,6),(2,6,3),(3,6,7),(3,7,0),(0,7,4),(4,8,5),(6,9,7)]; K.put((A(V),A(F)),None,'plaster',tint=col,ao=.8,**far)
    o=.35; e=eave-.12; k=rise/(w/2); RV=[(-w/2-o,eave-o*k,-d/2-o),(0,eave+rise+.06,-d/2-o),(0,eave+rise+.06,d/2+o),(-w/2-o,eave-o*k,d/2+o),(w/2+o,eave-o*k,-d/2-o),(w/2+o,eave-o*k,d/2+o)]; s=math.hypot(w/2,rise); u=A([(-d/2,s),(-d/2,0),(d/2,0),(d/2,s),(-d/2,s),(d/2,s)]); K.put((A(RV),A([(0,2,1),(0,3,2),(1,2,5),(1,5,4)]),u),None,'tiles',tint=rc,**far)
    for _ in range(r.integers(1,4)): cx=r.uniform(-w*.32,w*.32); cz=r.uniform(-d*.4,d*.4); y=eave+rise-abs(cx)*k; K.put(box(.55,1.5,.45,.01),M((cx,y+.25,cz)),'brick',tint=(.8,.7,.65),**far); K.put(box(.68,.12,.58,.01),M((cx,y+1.0,cz)),'stone',**far)
    pv=[];pf=[];pg=[]
    for sd,L in ((0,d),(1,d),(2,w),(3,w)):
        for fl in range(int(h/2.9)):
            for c in range(max(1,int(L/2.1))):
                y=eave-1.25-fl*2.8; s_=-L/2+(c+.5)*L/max(1,int(L/2.1)); lit=r.random()<.34; sg=-1 if sd%2==0 else 1; n=len(pv); a,b=.45,.72; q_=[(s_-a,y-b),(s_+a,y-b),(s_+a,y+b),(s_-a,y+b)]
                pv+=[(sg*(w/2+.03),t_,v_) for v_,t_ in q_] if sd<2 else [(v_,t_,sg*(d/2+.03)) for v_,t_ in q_]; f=[(0,1,2),(0,2,3)]; fl_=(sd==0) or (sd==3); f=f if (sd in (0,3)) else [t_[::-1] for t_ in f]; f=[t_[::-1] for t_ in f] if sd<2 else f; pf+=[tuple(n+k_ for k_ in t_) for t_ in f]; pg+=[r.uniform(.5,1.4) if lit else 0]*4
    pg=A(pg); K.put((A(pv),A(pf)),None,'paint',tint=np.where(pg[:,None]>0,V3(1.5,.78,.28),V3(.07,.08,.09)),glow=pg,**far); K.pop()
W_=[(.95,.64,.36),(.92,.52,.40),(1.02,.88,.66),(.86,.72,.52),(.90,.44,.30),(.98,.78,.50)]; RT=[(1.,.95,.9),(.9,.8,.75),(1.1,.95,.85)]; placed=[(-3,-1,5.2),(3,-1.5,5.6),(1.7,4.6,5.2)]
for k in range(1400):
    r_=9.+62*q.random()**1.4; a_=q.uniform(0,6.283); x,z=math.cos(a_)*r_,math.sin(a_)*r_; s=q.uniform(5,10)*(1+.004*r_); d=q.uniform(6,13)
    if any(math.hypot(x-u,z-v)<(o_+max(s,d)*.56) for u,v,o_ in placed): continue
    placed.append((x,z,max(s,d)*.52)); near=ss(26,9,r_); house(x,z,s,d,q.choice([0,90])+q.normal(0,9),q.uniform(-3.4,.6)*1.-1.7*near+.012*r_,s*q.uniform(.22,.32),A(W_)[q.integers(6)]*q.uniform(.8,1.05),RT[q.integers(3)],k)
print('houses',len(placed)-3)
# the cathedral and its bell tower against the low sun
def tower(x,z,w,h):
    K.push(M((x,-8.5,z),E(12))); K.put(box(w,h,w,.02),M((0,h/2,0)),'plaster',tint=(.95,.62,.42),**far)
    for i in range(4): K.put(box(w+.3,.3,w+.3,.04),M((0,h*(.35+.2*i),0)),'stone',tint=(1.,.9,.8),**far)
    for sx in (-1,1):
        for sz in (-1,1): K.put(box(w*.16,3.,w*.16,.02),M((sx*w*.42,h+1.5,sz*w*.42)),'stone',tint=(1.,.9,.8),**far)
    K.put(box(w+.4,.35,w+.4,.04),M((0,h+3.1,0)),'stone',**far); K.put(lathe([(0,w*1.25),(w*.02,w*1.2),(w*.66,0)][::-1],4),M((0,h+3.25,0),E(45)),'iron',tint=(.40,.55,.50),**far); K.put(lathe([(0,.8),(.35,.5),(.45,.1),(.6,0)][::-1],10),M((0,h+1.2,0)),'metal',tint=(.6,.45,.2),**far); K.pop()
tower(-27,20,3.4,20); K.push(M((-35,-8.5,29),E(20))); K.put(box(15,11,10,.05),M((0,5.5,0)),'plaster',tint=(.95,.70,.50),**far); K.put(lathe([(5.2,11),(5.2,14),(5.35,14.2)],20),None,'stone',tint=(1.,.86,.72),**far); K.put(lathe([(5.4*math.cos(t_),14.2+5.6*math.sin(t_)) for t_ in np.linspace(0,1.5,12)],24),None,'iron',tint=(.42,.58,.52),**far); K.put(lathe([(.9,19.6),(.9,21.4),(1.1,21.5),(.5,22.6),(0,23.6)],10),None,'stone',**far); K.pop()
K.put(sheet(np.stack(np.meshgrid(np.linspace(-150,150,9),np.linspace(-150,150,9),indexing='ij'),-1)[...,[0,1]].reshape(9,9,2)@A([[1,0,0],[0,0,1]])+V3(0,-8.5,0)),None,'floor',tint=(.30,.27,.26),**far)
q=np.random.default_rng(3)
for z in (-2.5,1.8,5.5,-7): bulb((-.15,-4.6+q.normal(0,.2),z),.09); K.lamp((-.15,-4.6,z),7.,.30,5.5,.3)                                                        # street lamps deep below

K.ex['smoke']=[[CX-.15,3.16,CZ,.9],[-8.5,1.2,-9.,1.8],[10.5,.6,9.5,1.8]]
K.ex['starts']=[[2.6,.32,-1.25,-150],[1.75,.32,-.55,160],[-2.0,1.5,1.4,90],[1.5,1.8,3.4,200]]
K.ex['ghosts']=[[3.35,CY(4.55)-.10+.295+1.05+.14,4.55,1.4],[XR,YR+.12,-2.6,1.57],[XR,YR+.12,.2,1.57],[DX-.4,DT+.60,dm,0.],[BX0+.10,BY+.395,-1.7,1.57],[BX1-.10,BY+.395,-2.6,1.57],[CX,2.78,CZ+.20,.3]]
print('parts',len(K.P),flush=True); K.bounce((HX0-.02,BY-.05,HZ0-.02),(HX1+.02,HT+.02,HZ1+.02),.16); K.light(rays=128); ci=K.L.index('clay'); [p.update(ao=p['ao']**.62) for p in K.P if len(p['a']) and p['a'][0]==ci]; K.walk(6.5,5.2,ground=lambda X,Z:np.full(X.shape,-9.),seats=24)
K.clay=[(.62,.50,.40),(.50,.28,.20),(.55,.45,.40),(.55,.56,.56),(.45,.36,.28),(.62,.60,.55),(.40,.17,.07),(.62,.62,.60),(.55,.28,.18),(.4,.36,.32),(.62,.60,.58),(.6,.6,.6),(.55,.52,.48),(.6,.6,.6)]
K.save(OUT)
