"""The wreck in the meadow: a round old saloon that nobody will drive again, open enough for a cat to live in.
usage: python car.py <scan_dir> <out.json> [grid mm]     x runs forward, y up, z to the car's right"""
import sys, numpy as np, math
sys.path.insert(0,__file__.rsplit('/',1)[0]); from kit import *; from kit import _scan
from scipy.interpolate import PchipInterpolator as PC
from scipy.ndimage import map_coordinates
from skimage import measure
import fast_simplification as fs
ROOT,OUT=sys.argv[1:3]; VOX=float(sys.argv[3])/1000 if len(sys.argv)>3 else .0075
K=Kit('car',['paint','rust','leather','cloth','wood','grain','props','chrome'],dict(paint=1.6,rust=1.1,leather=.7,cloth=.5,wood=1.3,grain=.5,chrome=.9),seed=4)
K.ex['mats']=[[0,0,.80,.9],[1,.12,1.,1.2],[2,0,.85,1.],[3,0,1.,1.],[4,0,1.,1.1],[0,0,.62,.2],[5,0,1.,1.],[0,1,.34,.35]]   # picture in the strip, metal, roughness, relief
K.reg=dict(old_tyre=(0,0,.5,.5,'props'),rusted_wheel_rim_01=(.5,0,.5,.5,'props'),Barrel_01=(0,.5,.5,.5,'props'),metal_jerrycan_green=(.5,.5,.25,.25,'props'),wooden_crate_02=(.75,.5,.25,.25,'props'),metal_toolbox=(.5,.75,.25,.25,'props'),Lantern_01=(.75,.75,.25,.25,'props'))
R=K.R; TEAL=(.30,.62,.58); CREAM=(1.05,.96,.78); CHROME=(.80,.80,.78); DARK=(.10,.095,.09); RED=(.50,.13,.09)

# ================================================================ the body as one solid
T=lambda x,*kv:PC([a for a,_ in kv],[b for _,b in kv],extrapolate=True)(np.clip(x,kv[0][0],kv[-1][0]))
WX,WR=1.20,.315
def solid(p):
    x,y,z=p[:,0],p[:,1],np.abs(p[:,2])
    hw=T(x,(-2.02,.14),(-1.9,.36),(-1.7,.53),(-1.4,.65),(-1.,.70),(-.5,.715),(0,.715),(.5,.69),(.75,.64),(1.,.56),(1.3,.47),(1.6,.38),(1.82,.27),(1.95,.10)); top=T(x,(-2.02,.60),(-1.9,.74),(-1.7,.86),(-1.4,.95),(-1.,.985),(0,.99),(.6,.985),(.8,.975),(1.,.955),(1.3,.905),(1.6,.825),(1.82,.72),(1.95,.58)); bot=T(x,(-2.02,.50),(-1.85,.36),(-1.6,.27),(-1.2,.24),(0,.235),(1.,.25),(1.4,.29),(1.75,.36),(1.95,.50)); n=T(x,(-2.,2.2),(-1.2,3.2),(0,3.8),(.7,3.2),(1.9,2.2)); c=(top+bot)/2; h=(top-bot)/2
    a=((z/hw)**n+(np.abs(y-c)/h)**n)**(1/n); d=(a-1)*np.minimum(hw,h); d=smax(d,np.abs(x+.035)-1.985,.06)
    ct=T(x,(-1.66,.90),(-1.5,1.055),(-1.25,1.255),(-.95,1.405),(-.6,1.50),(-.2,1.535),(.15,1.515),(.38,1.435),(.56,1.27),(.74,1.02),(.84,.86)); cw=T(x,(-1.66,.42),(-1.5,.52),(-1.2,.605),(-.95,.645),(-.6,.67),(-.2,.675),(.15,.67),(.4,.66),(.6,.635),(.84,.60)); w=cw*(1-.26*np.clip((y-.95)/.58,0,1.2)**1.5); m=3.; b=((z/w)**m+(np.maximum(y-.6,0)/np.maximum(ct-.6,.05))**m)**(1/m); e=(b-1)*np.minimum(w,.45); e=np.maximum(e,.6-y); e=smax(e,np.maximum(x-.84,-1.66-x),.05); d=smin(d,e,.055)
    q=np.stack([x,y,z],1); d=smin(d,sd_ell(q-V3(1.20,.50,.655),(.66,.385,.205)),.075); d=smin(d,sd_ell(q-V3(-1.22,.52,.675),(.70,.40,.200)),.075)
    hx=np.clip(x,1.36,1.66); d=smin(d,np.sqrt((x-hx)**2+(y-.655)**2+(z-.665)**2)-.112,.06); d=np.maximum(d,x*0-9)
    rb=sd_box(q-V3(-.02,.245,.735),(.62,.030,.105),.028); d=smin(d,rb,.03)                                     # running board
    crease=.010*np.exp(-((y-T(x,(-1.9,.70),(-1,.845),(.6,.86),(1.8,.70)))/.012)**2)*(z>.3)*(np.abs(x)<1.8); return d-crease
lo,hi=V3(-2.10,.16,-.93),V3(2.06,1.60,.93); n=np.ceil((hi-lo)/VOX).astype(int)+1; ax=[lo[i]+np.arange(n[i])*VOX for i in range(3)]; Y,Z=np.meshgrid(ax[1],ax[2],indexing='ij'); D=np.empty(n,np.float32)
def grid(fn):
    o=np.empty(n,np.float32)
    for i in range(0,n[0],6): xs=ax[0][i:i+6]; p=np.stack([np.repeat(xs,Y.size),np.tile(Y.ravel(),len(xs)),np.tile(Z.ravel(),len(xs))],1); o[i:i+6]=fn(p).reshape(len(xs),n[1],n[2])
    return o
D=grid(solid); g=np.gradient(D,VOX); D=D/np.maximum(np.sqrt(sum(a*a for a in g)),.35); del g; print('solid',D.shape,flush=True)
at=lambda a,p:map_coordinates(a,((p-lo)/VOX).T,order=1,mode='nearest')
def dents(p):
    f=.010*(fbm(p*2.3,2)-.5)+.0035*(fbm(p*7+9,2)-.5)
    for c,r,k in (((-.35,1.52,.18),.36,.050),((1.55,.62,-.70),.28,.045),((.95,.93,.18),.22,.018),((-.15,.62,.74),.25,.026),((-1.5,.62,.80),.20,.030),((1.25,.88,-.25),.16,.014)): f=f+k*np.exp(-((p-V3(*c))**2).sum(1)/(r*r)*3)
    return f
D+=grid(dents)
def full(sel):  # a function of the grid only: x,y,z broadcast arrays
    return sel(ax[0][:,None,None],ax[1][None,:,None],ax[2][None,None,:]).astype(np.float32)
def poly2(a,b,pts,r):  # rounded outline on two of the axes, spread over the grid
    A_,B_=np.meshgrid(ax[a],ax[b],indexing='ij'); d=(sd_poly(np.stack([A_.ravel(),B_.ravel()],1),pts)-r).reshape(A_.shape); s=[None]*3; s[a]=s[b]=slice(None); return d[tuple(slice(None) if k in (a,b) else None for k in range(3))] if a<b else d.T[tuple(slice(None) if k in (a,b) else None for k in range(3))]
xx,yy,zz=ax[0][:,None,None],ax[1][None,:,None],ax[2][None,None,:]
shell=np.maximum(D,-(D+.019))
# ---- openings
side=(.30-np.abs(zz))
win=[(-.29,1.06),(.44,1.06),(.36,1.24),(.22,1.365),(-.29,1.40)]; qtr=[(-.47,1.06),(-.47,1.395),(-.74,1.365),(-1.0,1.265),(-1.12,1.15),(-1.06,1.06)]
W1=np.maximum(np.minimum(poly2(0,1,win,.028),poly2(0,1,qtr,.028)),side)
pane=lambda sg:[(sg*.055,1.075),(sg*.51,1.075),(sg*.475,1.24),(sg*.37,1.355),(sg*.055,1.385)]
WS=np.maximum(np.minimum(poly2(2,1,pane(1),.022),poly2(2,1,pane(-1),.022)),.30-xx)
a=np.sqrt((zz/.36)**2+((yy-1.245)/.135)**2); RW=np.maximum((a-1)*.135,xx+.80)
arch=np.maximum(np.minimum(np.sqrt((xx-WX)**2+(yy-.33)**2),np.sqrt((xx+WX)**2+(yy-.33)**2))-.372,.43-np.abs(zz))
door=[(-.34,.33),(.55,.33),(.565,1.0),(.44,1.29),(.27,1.44),(-.02,1.462),(-.34,1.455)]; DR=np.maximum(poly2(0,1,door,.012),.34-np.abs(zz))
# bonnet and boot lid: outlines seen from above
hood=[(.80,-.55),(.80,.55),(1.15,.42),(1.50,.31),(1.80,.17),(1.80,-.17),(1.50,-.31),(1.15,-.42)]; HD=np.maximum(poly2(0,2,hood,.012),.60-yy); boot=[(-1.88,-.20),(-1.88,.20),(-1.70,.36),(-1.42,.42),(-1.42,-.42),(-1.70,-.36)]; BT=np.maximum(poly2(0,2,boot,.02),.60-yy)
gap=.0045; body=np.maximum(shell,-np.minimum.reduce([W1+0*D,WS+0*D,RW+0*D,arch+0*D])); left=zz<0
cut=np.maximum(body,-np.where(left,DR+0*D,9)); cut=np.maximum(cut,-(np.abs(np.where(left,9,DR+0*D))-gap)); cut=np.maximum(cut,-(HD+0*D)); cut=np.maximum(cut,-(BT+0*D))
eat=grid(lambda p:.045*(.785-fbm(p*V3(3.6,4.4,3.6)+3,3)*(1+.42*ss(.50,.26,p[:,1])+.16*ss(1.2,.6,np.abs(np.abs(p[:,0])-1.2)*2))))  # rust has eaten through the sills and arches
def torn(p): e=np.sqrt(((p[:,0]+.56)/.19)**2+((p[:,2]-.14)/.155)**2); a=np.arctan2(p[:,2]-.14,p[:,0]+.56); return np.maximum((e-1)*.15+.030*np.sin(a*5+1)+.016*np.sin(a*11)+.06*(fbm(p*14,2)-.5),1.30-p[:,1])   # the one big hole, where a branch came through the roof
eat=np.minimum(eat,grid(torn)); cut=np.maximum(cut,-eat)
def mesh(d,tris):
    v,f,_,_=measure.marching_cubes(np.asarray(d,np.float32),0.,spacing=(VOX,)*3); lab=measure.label(d<0,connectivity=1); v=v+lo
    import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components as cc
    k,l=cc(sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),shape=(len(v),)*2),directed=False); big=np.bincount(l); f=f[big[l[f[:,0]]]>1500]
    t=v[f]; f=f if np.einsum('ij,ij->',t[:,0]-v.mean(0),np.cross(t[:,1]-v.mean(0),t[:,2]-v.mean(0)))>0 else f[:,::-1]
    if len(f)>tris: v,f=fs.simplify(v.astype(np.float32),f.astype(np.int32),target_reduction=1-tris/len(f),agg=2); v=v.astype(float); f=f.astype(np.int64)
    u=np.unique(f); m=np.full(len(v),-1); m[u]=np.arange(len(u)); v,f=v[u],m[f]; N=vnormals(v,f); e=VOX; q=np.stack([at(d,v+e*np.eye(3)[k])-at(d,v-e*np.eye(3)[k]) for k in range(3)],1); q=nrm(q); w=ss(.1,.7,(q*N).sum(1))[:,None]; return v,f,nrm(q*w+N*(1-w))
parts=dict(body=mesh(cut,30000),door=mesh(np.maximum(np.maximum(body,DR+gap),zz),5200),hood=mesh(np.maximum(np.maximum(shell,HD+gap),0*D-9),3800),boot=mesh(np.maximum(shell,BT+gap),2600)); print({k:len(v[1]) for k,v in parts.items()},flush=True)
inside=lambda p:ss(-.007,-.013,at(D,p))
def rusty(p,k=1.):  # low, on edges, on top where water stood
    y=p[:,1]; f=fbm(p*3.1+40,3); w=.18+.55*ss(.62,.24,y)+.50*ss(1.40,1.54,y)*ss(.35,.65,f)+.35*(f-.5)*2; w+=.35*ss(.12,.0,np.abs(np.abs(p[:,0])-WX)-.36)*(y<.75); w+=.45*ss(.05,.0,np.abs(y-1.03))*(np.abs(p[:,2])>.4); return np.clip(w*k,0,1)
two=lambda p:np.where((p[:,1]>T(p[:,0],(-1.9,.72),(-1,.86),(.6,.875),(1.8,.72)))[:,None]*(np.abs(p[:,0])<9)[:,None]*1>0,V3(*TEAL),V3(*TEAL)*.92)
def coat(p): i=inside(p)[:,None]; return two(p)*(1-i)+V3(.30,.27,.22)*i
CAR=M((0,-.055,0),E(0,0,0)@rot((1,0,0),3.2)@rot((0,0,1),-1.6)); K.push(CAR)
def panel(k,m=None,wk=1.,**o): v,f,N=parts[k]; return K.put((v,f),m,'paint','rust',wear=lambda p:np.clip(rusty(p,wk)+.35*inside(p),0,1),tint=coat,N=N,uv=tri(v,N),soft=1,**o)
def tri(v,N): a=np.abs(N).argmax(1); return np.where((a==0)[:,None],np.c_[v[:,2],-v[:,1]],np.where((a==1)[:,None],np.c_[v[:,0],v[:,2]],np.c_[v[:,0],-v[:,1]]))
panel('body')
hinge=V3(.555,0,-.70); DM=M(hinge)@M(r=rot((0,1,0),-64))@M(-hinge); panel('door',DM)
HM=M((.80,.965,0))@M(r=rot((0,1,0),1.2)@rot((0,0,1),4.0))@M((-.80,-.965,0)); panel('hood',HM,1.1)
BM=M((-1.42,.955,0))@M(r=rot((0,0,1),-58)@rot((1,0,0),2))@M((1.42,-.955,0)); panel('boot',BM,1.15)

rot4=lambda a,d:M(r=rot(a,d))
# ================================================================ inside
def cushion(w,h,d,rows,r=.05,tear=.0,seed=0):
    """pleated upholstery: x depth, y height, z width"""
    q=np.random.default_rng(seed); c=[(q.uniform(-d/2,d/2),q.uniform(-w/2,w/2),q.uniform(.05,.10)) for _ in range(3)]
    def f(p):
        a=sd_box(p,(d/2,h/2,w/2),r); pl=.010*np.abs(np.cos(p[:,2]*np.pi*rows/w))**.5; a=a-pl*ss(-.02,.02,p[:,1]+h*.15)+.006; a+=.020*np.exp(-((p[:,0]/(d*.3))**2+(p[:,2]/(w*.3))**2))*(p[:,1]>0)+.006*(fbm(p*9+seed,2)-.5)
        for x,z,s in c: a=smax(a,-(np.sqrt(((p[:,0]-x)*1.)**2+((p[:,2]-z)*1.8)**2+((p[:,1]-h/2)*1.5)**2)-s*tear),.02) if tear else a
        return a
    v,F,N=field(f,(-d/2-.03,-h/2-.03,-w/2-.03),(d/2+.03,h/2+.03,w/2+.03),.011,1700*max(1,w/.6)); hole=lambda p:sum(np.exp(-(((p[:,0]-x)**2+((p[:,2]-z)*1.8)**2+((p[:,1]-h/2)*1.5)**2)/(s*max(tear,.3))**2)**2) for x,z,s in c)
    return v,F,N,hole
def seat(w,x,y,z,seed,bh=.50,tear=1.,lean=-14,d=.50):
    for (a,b,c),m,s in (((w,.15,d),M((x,y,z),rot((0,0,1),5)),seed),((w,.13,bh),M((x-d*.44,y+bh*.50,z),rot((0,0,1),lean)@rot((0,0,1),90)),seed+7)):
        v,F,N,h=cushion(a,b,c,max(4,round(w*13)),tear=tear*(1.2 if s==seed else .8),seed=s); K.put((v,F),m,'leather','cloth',wear=lambda p,h=h:np.clip(h(p)*1.3+.10*fbm(p*8,2),0,1),tint=lambda p,h=h:V3(*RED)*(.75+.5*fbm(p*6+s,2))[:,None]*(1-h(p)[:,None].clip(0,1))+V3(.95,.80,.45)*h(p)[:,None].clip(0,1),N=N,uv=tri(v,N))
def coil(c,r,h,turns,m=None,th=.0028): t=np.linspace(0,turns*2*np.pi,int(turns*11)); K.put(tube(np.c_[np.cos(t)*r*(1-.2*t/t.max()),t/t.max()*h,np.sin(t)*r*(1-.2*t/t.max())]+0,th,4),M(c) if m is None else M(c)@m,'rust',tint=(.75,.62,.52),col=False)
PAN=lambda x0,x1,y,w,mat='rust',**k:K.put(sheet(np.stack(np.broadcast_arrays(np.linspace(x0,x1,26)[:,None],y+.008*np.cos(np.linspace(0,60,19))[None]*(np.abs(np.linspace(-1,1,19))[None]<.9)+.012*(vnoise(np.stack(np.broadcast_arrays(np.linspace(x0,x1,26)[:,None]*5,0.,np.linspace(-w,w,19)[None]*5),-1).reshape(-1,3)).reshape(26,19)-.5),np.linspace(-w,w,19)[None]),-1),.012),mat=mat,wear=.3,**k)
PAN(-1.02,.74,.285,.655,tint=(.62,.52,.44)); PAN(-1.90,-1.00,.47,.50,tint=(.70,.58,.48))
K.put(box(.10,.10,1.24,.03,(1,1,14)),M((-.02,.30,0)),'paint','rust',wear=.7,tint=(.3,.28,.25)); K.put(box(1.7,.09,.20,.04,(12,1,3)),M((-.15,.32,0)),'paint','rust',wear=.6,tint=(.3,.28,.25))    # cross member, tunnel
for z0 in (-.33,.33): K.put(sheet(np.stack(np.broadcast_arrays(np.linspace(-.45,.60,14)[:,None],.302+.02*fbm(np.stack(np.broadcast_arrays(np.linspace(-.45,.6,14)[:,None]*7,z0,np.linspace(-.24,.24,9)[None]*7),-1).reshape(-1,3),3).reshape(14,9),z0+np.linspace(-.24,.24,9)[None]),-1),.008),mat='cloth',tint=(.16,.12,.10))
K.put(sheet(np.stack(np.broadcast_arrays(.73+.03*np.sin(np.linspace(0,3,10))[:,None]*np.ones(15)[None],np.linspace(.27,.95,10)[:,None],np.linspace(-.60,.60,15)[None]),-1),.012),mat='paint',to='rust',wear=.55,tint=(.25,.24,.22))  # firewall
seat(.50,-.20,.43,-.33,3,tear=1.1); seat(.50,-.17,.43,.33,5,tear=.0,lean=-20); seat(1.12,-.80,.41,0,11,bh=.50,tear=1.25,lean=-16,d=.46)
for c in ((-.72,.45,.22),(-.80,.45,.33),(-.86,.45,-.18)): coil(c,.032,.12,4.5,M(r=E(0,R.uniform(-25,25),R.uniform(-25,25))))
# dashboard: painted steel with two dials, an open glove box
def dash(p): a=sd_box(p-V3(0,.02,0),(.055,.105,.60),.045); a=smax(a,-(sd_box(p-V3(-.06,.02,.32),(.09,.050,.13),.02)),.012); return a-.006*np.exp(-((p[:,1]+.02)/.01)**2)
v,F,N=field(dash,(-.09,-.12,-.64),(.09,.16,.64),.010,4200); K.put((v,F),M((.60,.915,0)),'paint','rust',wear=lambda p:.12+.5*(fbm(p*6,3)-.45),tint=TEAL,N=N,uv=tri(v,N))
K.put(box(.10,.008,.25,.003),M((.50,.875,.32),rot((0,0,1),-24)),'paint','rust',wear=.3,tint=TEAL)
for z0,r in ((-.33,.062),(-.18,.036),(-.06,.030)): Mz=M((.545,.945,z0),rot((0,0,1),90+8)); K.put(lathe([(0,.0),(r*.93,.0),(r*.95,.012),(r,.016),(r*1.08,.012),(r*1.10,-.01)],22),Mz,'chrome','rust',wear=.15,tint=CHROME,col=False); K.put(lathe([(0,.003),(r*.92,.003)],18),Mz,'grain',tint=(.85,.80,.66),col=False,glow=.05); K.put(box(r*.7,.002,.003,.0008),Mz@M((r*.25,.006,0),rot((0,1,0),40)),'paint',tint=(.6,.06,.04),col=False)
for z0 in (.02,.09,.16): K.put(lathe([(0,.022),(.010,.022),(.013,.016),(.009,0)],10),M((.545,.90,z0),rot((0,0,1),98)),'grain',tint=(.9,.85,.7),col=False)
# steering wheel
t=np.linspace(0,2*np.pi,49); SW=M((.36,.945,-.33),rot((0,0,1),-62)); K.put(tube(np.c_[np.cos(t)*.195,0*t,np.sin(t)*.195],.0115,9,cap=False),SW,'grain',tint=(.80,.74,.58)); K.put(lathe([(0,.030),(.030,.026),(.045,.010),(.046,-.02),(.022,-.05)],20),SW,'chrome','rust',wear=.2,tint=CHROME)
for a in (90,210,330): c,s_=math.cos(math.radians(a)),math.sin(math.radians(a)); K.put(tube([[c*.03,0,s_*.03],[c*.11,.004,s_*.11],[c*.19,0,s_*.19]],[.008,.0055,.008],6),SW,'chrome','rust',wear=.3,tint=CHROME)
K.put(tube([(.36,.945,-.33),(.52,.86,-.33),(.72,.70,-.33)],[.024,.020,.020],10),mat='paint',to='rust',wear=.3,tint=(.2,.19,.18)); K.put(tube([(.10,.33,.02),(.14,.46,.02),(.115,.60,.03)],[.010,.007,.006],7),mat='chrome',tint=CHROME,to='rust',wear=.3,col=False); K.put(lathe([(0,.022),(.016,.018),(.021,0),(.014,-.018),(0,-.022)],12),M((.115,.61,.03)),'grain',tint=(.08,.07,.07),col=False)
K.put(box(.03,.06,.20,.012,(1,1,3)),M((.40,1.35,0),rot((0,0,1),16)),'paint','rust',wear=.25,tint=(.12,.12,.12),col=False); K.put(tube([(.42,1.35,0),(.47,1.40,0)],.006,6),mat='chrome',tint=CHROME,col=False)
# headliner hanging down in shreds
for x0,z0,l in ((-.62,.20,.16),(-.45,-.25,.11),(-.80,-.02,.20)):
    g_=np.zeros((9,7,3)); 
    for i in range(9):
        for j in range(7): u,w_=i/8,j/6-.5; g_[i,j]=(x0+w_*.28*(1-.5*u),1.485-abs(z0)*.10-l*u*u-.01*math.sin(j*2),z0+u*.16+.03*math.sin(j*1.7+u*4)*u)
    K.put(sheet(g_,.003),mat='cloth',tint=(.62,.54,.42),col=False)

# ================================================================ glass
def onx(z,y,off=-.010): # where the skin stands at this height and side, looking along x
    x=np.full(len(z),.95); 
    for _ in range(60): x=x-np.clip(at(D,np.c_[x,y,z])-off,-.02,.03)*.8
    return x
def pane_glass(pts,shards,sg):
    p=A(pts,float); q=[]
    for i in range(len(p)): a,b=p[i],p[(i+1)%len(p)]; k=max(1,int(np.linalg.norm(b-a)/.05)); q+=[a+(b-a)*t/k for t in range(k)]
    q=A(q); c=q.mean(0); q=c+(q-c)*1.06
    if shards:
        V=[];F=[]
        for i in range(len(q)):
            if R.random()<.18: continue
            a,b=q[i],q[(i+1)%len(q)]; m=(a+b)/2; d=nrm(c-m); e=m+d*R.uniform(.02,.13)*(1.6 if R.random()<.2 else 1)+R.normal(0,.012,2); o=len(V); V+=[a,b,e]; F.append((o,o+1,o+2))
        V=A(V); F=A(F)
    else:
        n_=9; r=np.linspace(0,1,n_); V=np.concatenate([c+(q-c)*t for t in r]); k=len(q); i=(np.arange(n_-1)[:,None]*k+np.arange(k)).ravel(); j=(np.arange(n_-1)[:,None]*k+(np.arange(k)+1)%k).ravel(); F=np.r_[np.c_[i,j,i+k],np.c_[j,j+k,i+k]]
    P=np.c_[onx(V[:,0],V[:,1]),V[:,1],V[:,0]]; N=vnormals(P,F); K.put((P,F,V),mat='grain',chunk='glass',col=not shards,tint=(.72,.90,.84),deg=80)
pane_glass(pane(1),False,1); pane_glass(pane(-1),True,-1)
def side_glass(pts,z,m=None):
    q=A(pts,float); V=np.c_[q,np.full(len(q),z)]; F=A([(0,i,i+1) for i in range(1,len(q)-1)]); K.put((V,F,q),m,'grain',chunk='glass',col=False,tint=(.72,.90,.84),deg=80)
jag=lambda x0,x1,y0,h,n_:[(x0,y0)]+[(x1,y0)]+[(x1+(x0-x1)*i/n_,y0+h*(.35+.65*R.random())) for i in range(n_+1)]
side_glass([(-.31,1.03),(.47,1.03),(.44,1.13),(.30,1.19),(.21,1.10),(.10,1.21),(-.02,1.12),(-.16,1.26),(-.24,1.20),(-.31,1.33)],.640)
side_glass([(-.31,1.03),(.40,1.03),(.33,1.07),(.12,1.12),(.0,1.06),(-.18,1.10),(-.31,1.17)],-.640,DM); side_glass([(-1.08,1.05),(-.95,1.05),(-1.02,1.14),(-1.10,1.17)],-.60)

# ================================================================ brightwork, lamps, wheels
def chrome(g,m=None,w=.35,**k): return K.put(g,m,'chrome','rust',wear=lambda p:np.clip(w+.7*(fbm(p*7+2,3)-.5),0,1),tint=CHROME,**k)
def bumper(x,s,m=None):
    t=np.linspace(-1,1,33); P=np.c_[x-s*.20*np.abs(t)**2.6-.0*t,.425+.0*t,t*.80]; chrome(tube(P,.050,12,shape=lambda a:1-.55*np.abs(np.sin(a))**2),m,.42)
    for z0 in (-.30,.30): chrome(lathe([(0,.10),(.020,.095),(.027,.05),(.027,-.05),(.020,-.095),(0,-.10)],10),(M() if m is None else m)@M((x+s*.045,.43,z0),rot((0,0,1),-8*s)),.3); K.put(box(.22,.03,.03,.006),(M() if m is None else m)@M((x-s*.12,.40,z0)),'rust',tint=(.5,.42,.36),col=False)
bumper(2.02,1); bumper(-2.08,-1,M((0,.02,0),rot((1,0,0),7)))
for i in range(7): w_=.24-.018*i; t=np.linspace(-1,1,13); chrome(tube(np.c_[1.905-.05*np.abs(t)**2+.012*(i<3)-.016*i*(i>2),np.full(13,.44+.036*i),t*w_],.0075,6),None,.45,col=False)
def trim(pts,r=.006): chrome(tube(pts,r,6),None,.25,col=False)
for sg in (1,-1):
    xs=np.linspace(-1.55,1.50,60); ys=T(xs,(-1.9,.73),(-1,.873),(.6,.888),(1.8,.73)); z_=np.full(60,.95)
    for _ in range(80): z_=z_-np.clip(at(D,np.c_[xs,ys,z_*sg])-.002,-.01,.03)*.8
    P=np.c_[xs,ys,z_*sg]; seg=(xs<-.36)|(xs>.58) if sg<0 else xs<9; i0=0
    for a,b in ([(0,23),(43,60)] if sg<0 else [(0,38),(41,60)]): trim(P[a:b])
    # lamps: the right one still looks at you, the left one hangs out by its wire
    L=M((1.715,.655,sg*.665),rot((0,0,1),-90)) if sg>0 else M((1.80,.50,sg*.70),rot((0,0,1),-128)@rot((1,0,0),20)); chrome(lathe([(.096,-.03),(.104,-.012),(.108,.004),(.100,.018),(.088,.016)],28),L,.2,col=False); K.put(lathe([(.09,.012),(.085,-.01),(.05,-.044),(0,-.05)],22,inside=True),L,'chrome',tint=(1.1,1.08,1.),col=False)
    V,F,uv=lathe([(0,.040),(.035,.037),(.065,.029),(.090,.014)],22); K.put((V,F,uv),L,'grain',chunk='glass',tint=(.95,.97,.92),col=False,deg=80)
    if sg<0: K.put(tube([(1.62,.655,-.665),(1.70,.63,-.67),(1.74,.55,-.69),(1.77,.52,-.70)],.005,5),mat='grain',tint=(.05,.05,.05),col=False)
    chrome(box(.13,.016,.020,.007,(3,1,1)),(DM if sg<0 else M())@M((-.22,.90,sg*.745),rot((0,1,0),2*sg)),.3,col=False)
    for a in (0,1): K.put(lathe([(0,.030),(.026,.024),(.036,.006),(.036,-.01)],14),M((-1.80+.0*a,.62+.075*a,sg*(.56-.02*a)),rot((0,0,1),90)@rot((1,0,0),-sg*28)),'paint',tint=(.62,.05,.03) if not a else (.75,.36,.06),glow=.02,col=False)
chrome(tube([(.62,1.10,-.72),(.60,1.13,-.80)],.006,6),DM,.3,col=False); chrome(lathe([(0,-.030),(.040,-.022),(.056,-.004),(.058,.006),(0,.006)],20),DM@M((.585,1.15,-.84),rot((0,0,1),90)@rot((1,0,0),25)),.2,col=False)
for z0,a in ((-.30,28),(.16,-12)): c=M((onx(A([z0]),A([1.075]),.012)[0],1.075,z0)); K.put(tube([(0,0,0),(-.075,.11,math.tan(math.radians(a))*.12),(-.15,.235,math.tan(math.radians(a))*.26)],[.006,.004,.003],5),c,'rust',tint=(.35,.32,.30),col=False)
# the tail: round lamps in chrome rings, a handle on the lid, a number plate hanging by one screw, two pipes
def skin(y,z): # from behind, until the skin is met
    x=-2.25
    for _ in range(90): x+=float(np.clip(at(D,V3(x,y,z)[None])[0]-.001,-.01,.03))*.8
    e=.012; p=V3(x,y,z); return p,nrm(A([at(D,(p+e*np.eye(3)[k])[None])[0]-at(D,(p-e*np.eye(3)[k])[None])[0] for k in range(3)]))
def facing(p,n): return M(p,look(n)@rot((0,0,1),-90))
for sg in (1,-1):
    p,n=skin(.70,sg*.615); L=facing(p+n*.004,n); chrome(lathe([(.062,-.01),(.074,.004),(.074,.016),(.064,.024),(.055,.018)],24),L,.25,col=False); K.put(lathe([(0,.050),(.026,.046),(.046,.034),(.056,.014)],22),L,'paint',tint=(.62,.045,.03),glow=.10,col=False); K.put(lathe([(0,.0545),(.014,.0535),(.021,.050)],16),L,'paint',tint=(1.1,.42,.08),glow=.10,col=False)
    p,n=skin(.575,sg*.60); K.put(lathe([(0,.022),(.020,.018),(.030,.004)],16),facing(p,n),'paint',tint=(1.1,1.05,.95),col=False); chrome(lathe([(.029,.0),(.036,.006),(.034,.012)],16),facing(p,n),.3,col=False)
p,n=skin(.565,.02); L=facing(p+n*.018,n)@rot4((0,1,0),90)@rot4((0,1,0),13); K.put(box(.44,.006,.105,.003,(6,1,2)),L,'paint','rust',wear=lambda p:np.clip(.30+1.7*(fbm(p*13+3,3)-.5)+.5*ss(.19,.22,np.abs(p[:,0])),0,1),tint=(.86,.80,.64),col=False)
GL={'A':'0111010001111111000110001','C':'0111110000100001000001111','T':'1111100100001000010000100','0':'0111010011101011100101110','4':'1000110001111110000100001','2':'1111000001011101000011111','P':'1111010001111101000010000','R':'1111010001111101001010001','U':'1000110001100011000101110','9':'0111010001011110000111110'}
for ci,ch in enumerate('CAT 042'):
    if ch==' ': continue
    for q in range(25):
        if GL[ch][q]=='1': K.put(box(.0092,.004,.0125,.001),L@M((-.165+ci*.055+.0092*(q%5),.004,(-.026+.0125*(q//5)))),'paint',tint=(.05,.05,.06),col=False)
chrome(tube([(-.075,.0,0),(-.07,.026,0),(0,.034,0),(.07,.026,0),(.075,.0,0)],.0085,7),BM@facing(*skin(.735,0))@rot4((0,1,0),90),.25,col=False)
for z0 in (-.24,.24): chrome(tube([(-1.80,.315,z0),(-2.02,.305,z0),(-2.13,.300,z0)],.024,10,cap=False),None,.55,col=False); K.put(tube([(-1.80,.315,z0),(-2.02,.305,z0),(-2.125,.300,z0)],.0215,10),None,'grain',tint=(.02,.02,.02),col=False)
i=K.beam('rod',[(.80,.97,.60),(.78,1.18,.615),(.74,1.40,.635),(.68,1.62,.66),(.60,1.83,.69)],[.0040,.0034,.0028,.0022,.0016],'aerial'); K.put(tube(K.beams[i]['p'],[.0040,.0034,.0028,.0022,.0016],6),np.linalg.inv(CAR),'chrome',tint=CHROME,col=False,node=K.bind(i)); K.put(lathe([(0,.03),(.012,.026),(.018,0)],10),M((.80,.955,.60)),'chrome','rust',wear=.3,tint=CHROME,col=False)
def wheel(x,z,flat,sg,rim=True):
    v,F,N,uv=scan('old_tyre',1500,ROOT); up=M(r=np.eye(3)) ; q=v*V3(1.05,1.05,1.05); q[:,1]=np.where(q[:,1]<-.315+flat,-.315+flat+(q[:,1]+.315-flat)*.12,q[:,1]); bulge=ss(-.17,-.30+flat,q[:,1]); q[:,2]*=1+.35*bulge*(flat>0)
    K.put((q,F,uv),M((x,.315,z)),'old_tyre',N=N@up[:3,:3].T,tint=(.95,.88,.80))
    if rim: K.scan('rusted_wheel_rim_01',M((x,.315,z+sg*.012),E(0 if sg>0 else 180)),2200,ROOT,sc=.98); chrome(lathe([(0,.052),(.05,.046),(.082,.028),(.094,.004)],20),M((x,.315,z+sg*.055),rot((1,0,0),90*sg)),.5,col=False)
wheel(-WX,.665,.050,1); wheel(-WX,-.665,.062,-1); wheel(WX,-.655,.055,-1)
K.scan('rusted_wheel_rim_01',M((WX,.315,.60),E(12)),2200,ROOT,sc=.98); K.put(tube([(WX,.315,-.6),(WX,.315,.6)],.030,8),mat='rust',tint=(.5,.42,.36)); K.put(tube([(-WX,.315,-.6),(-WX,.315,.6)],.034,8),mat='rust',tint=(.5,.42,.36))
K.put(box(.62,.20,.46,.03,(4,2,3)),M((1.18,.60,0)),'rust',tint=(.55,.46,.40)); K.put(box(.40,.16,.12,.02,(3,1,1)),M((1.18,.74,0)),'paint','rust',wear=.6,tint=(.35,.12,.08))   # engine under the bonnet
q=np.random.default_rng(4); n=420; a_=q.uniform(0,6.28,n); rr=.19*np.sqrt(q.uniform(.15,1,n)); P=np.c_[-1.55+np.cos(a_)*rr*.9,.515+.07*(rr/.19)**2+q.uniform(0,.02,n),.10+np.sin(a_)*rr*1.25]; b_=a_+1.57+q.normal(0,.5,n); l_=q.uniform(.05,.12,n); B_=np.stack([np.cos(b_)*l_,q.normal(0,.014,n),np.sin(b_)*l_],1); s=np.stack([-np.sin(b_),0*b_,np.cos(b_)],1)*.0026; V=np.stack([P-s,P+s,P+B_+s,P+B_-s],1).reshape(-1,3); F=(A([(0,2,1),(0,3,2),(0,1,2),(0,2,3)])[None]+np.arange(n)[:,None,None]*4).reshape(-1,3); K.put((V,F),None,'cloth',tint=np.repeat(A([(1.15,.88,.42)])*q.uniform(.6,1.1,(n,1)),4,0),col=False,chunk='fine',deg=10)
K.put(lathe([(0,.0),(.20,.0),(.235,.045),(.20,.07),(.12,.035),(0,.030)],22),M((-1.55,.485,.10)),'cloth',tint=(.62,.46,.28),col=False)
K.pop()

# in the boot: a spare wheel, a small suitcase and a nest of straw somebody has slept in
# ================================================================ around it
for i in range(3): K.scan('old_tyre',M((-.55+.03*math.sin(i*4),.085+.150*i,1.72+.03*math.cos(i*3)),E(i*50,90+2*math.sin(i*7),2)),1100,ROOT,tint=(1.,.93,.85),sc=1.0)
K.scan('old_tyre',M((-1.12,.285,1.50),E(24,-17,0)),1100,ROOT,tint=(.95,.88,.80))
BW=dict(to='rust',wear=lambda p:np.clip(.34+1.5*(fbm(p*5.1+2,3)-.46)+.30*ss(.12,.0,p[:,1])+.25*ss(.70,.86,p[:,1]),0,1)); K.scan('Barrel_01',M((1.75,-.02,-1.62),E(130,1,2)),1500,ROOT,tint=(.50,.55,.50),**BW); K.scan('Barrel_01',M((-3.05,.24,.80),E(35)@rot((0,0,1),92)),1500,ROOT,tint=(.55,.55,.48),**BW)
K.scan('wooden_crate_02',M((2.28,-.02,-1.10),E(-22,0,1)),1500,ROOT); K.scan('metal_jerrycan_green',M((1.05,.0,-1.30),E(64,-3,2)),1300,ROOT); K.scan('metal_toolbox',M((-.62,.0,-1.42),E(-35,0,1)),1500,ROOT)
for i in range(4): K.put(box(.215,.10,.105,.008,(2,1,1)),M((1.18+.02*math.sin(i*5),.045+.10*(i//2),.60+(.06 if i%2 else -.06)),E(90*(i//2)+4*math.sin(i*3))),'grain','rust',wear=.12,tint=(.62,.27,.17),vary=.2)   # the missing wheel stands on bricks
# fence along the back: grey posts, sagging rails, one end on the ground
FZ=2.55; fx=np.array([-4.3,-2.75,-1.15,.45,2.05,3.6]); lean=[3,-4,2,-3,5,-8]; tops=[]
def plank(a,b,w=.10,th=.028,n_=8,sag=0.,tw=0.,**k):
    a,b=A(a,float),A(b,float); L=np.linalg.norm(b-a); v,F,_=box(L,w,th,.005,(n_,1,1)); u=v[:,0]/L; v=v.copy(); v[:,1]-=sag*(1-(2*u)**2)+.006*np.sin(u*9+L*3); q=np.radians(tw*u*2); y,z=v[:,1].copy(),v[:,2].copy(); v[:,1]=y*np.cos(q)-z*np.sin(q); v[:,2]=y*np.sin(q)+z*np.cos(q); return K.put((v,F),M((a+b)/2,look(b-a)),'wood',**({'tint':(1.55,1.50,1.42),'vary':.10}|k))
for i,x in enumerate(fx):
    h=1.18+.06*math.sin(i*5); m=M((x,-.12,FZ+.03*math.sin(i*3)),E(4*i,lean[i],lean[(i+2)%6]*.6)); K.push(m); K.put(tube([(0,0,0),(0,.4,.004),(0,.8,-.004),(0,h,0),(0,h+.02,0)],[.062,.058,.056,.054,.040],9),None,'wood',tint=(1.45,1.40,1.32)); tops.append(ap(m,V3(0,h,0)))
    K.beam('post',[(0,-.28,0),(0,.4,0),(0,.8,0),(0,h,0)],[.060,.058,.056,.054],f'fence{i}'); K.pop()
for j,(y,skip) in enumerate(((.96,2),(.52,4))):
    for i in range(5):
        if i==skip: continue
        a=V3(fx[i]-.10,y+.03*math.sin(i*4+j),FZ-.075); b=V3(fx[i+1]+.10,y+.03*math.cos(i*3+j),FZ-.075); 
        if i==4 and j==0: b[1]=.10
        plank(a,b,.115,.030,10,.025,3*math.sin(i),col=False); t=np.linspace(0,1,8)[:,None]; P=a+(b-a)*t; P[:,1]-=.025*(1-(2*t[:,0]-1)**2)-.040; K.beam('beam',P,.020,f'rail{j}{i}')
plank((-1.25,.06,2.25),(.35,.10,2.05),.115,.030,8,0,4); plank((-1.05,.50,2.42),(-.20,.05,1.98),.115,.030,8,0,4)
# a pole with a nesting box: the high seat of this place
PX,PZ=-2.55,-1.75; K.put(tube([(PX,-.3,PZ),(PX+.01,.8,PZ),(PX+.03,1.9,PZ+.02),(PX+.04,2.9,PZ+.03)],[.088,.080,.072,.064],14),mat='wood',tint=(1.30,1.22,1.12)); K.beam('post',[(PX,-.4,PZ),(PX,.2,PZ),(PX+.01,.8,PZ),(PX+.02,1.4,PZ+.01),(PX+.03,1.9,PZ+.02),(PX+.035,2.4,PZ+.025),(PX+.04,2.9,PZ+.03)],[.088,.085,.080,.076,.072,.068,.064],'pole')
K.push(M((PX+.04,2.62,PZ+.03),E(-52))); K.put(box(.022,.30,.22,.004,(1,3,2)),M((-.09,.16,0)),'wood',tint=(.9,.85,.8)); K.put(box(.022,.30,.22,.004,(1,3,2)),M((.11,.16,0)),'wood',tint=(.9,.85,.8)); 
for z0 in (-.105,.105): K.put(box(.20,.30,.018,.004,(2,3,1)),M((.01,.16,z0)),'wood',tint=(.85,.8,.74))
K.put(box(.36,.024,.32,.005,(3,1,3)),M((.03,.335,0),rot((0,0,1),-13)),'wood',tint=(.55,.50,.46)); K.put(lathe([(0,0),(.028,0),(.030,.002)],16),M((.1225,.21,0),rot((0,0,1),-90)),'grain',tint=(.02,.015,.012),col=False); K.put(tube([(.12,.13,0),(.21,.13,0)],.0065,6),mat='wood',col=False); K.pop()
# crossarm low enough to leap to, with a lantern on it
AR=[(PX-.62,2.06,PZ-.42),(PX,2.10,PZ+.02),(PX+.66,2.07,PZ+.50)]; K.put(tube(AR,[.034,.036,.032],9),mat='wood',tint=(1.25,1.18,1.08),col=False); K.beam('beam',[AR[0],[PX-.3,2.08,PZ-.2],AR[1],[PX+.33,2.085,PZ+.26],AR[2]],[.030,.033,.035,.033,.030],'arm'); K.lantern(M((PX+.58,1.72,PZ+.44),E(20)),ROOT,.35,1400); K.put(tube([(PX+.58,2.01,PZ+.44),(PX+.585,2.07,PZ+.44)],.003,4),mat='rust',col=False)
# long plank laid up to the boot, the easy way in
plank((-3.02,.05,-.55),(-1.98,.58,-.25),.20,.034,8,.012,5,tint=(1.40,1.32,1.22))

# ================================================================ ivy: grows over the tail and up the roof, following the skin
C3=np.linalg.inv(CAR); vines=[]
def creep(p,d,L,up=.5,seed=0):
    r=np.random.default_rng(seed); P=[];q=V3(*p); d=nrm(V3(*d))
    for i in range(int(L/.035)):
        e=.01; g_=nrm(A([at(D,(q+e*np.eye(3)[k])[None])[0]-at(D,(q-e*np.eye(3)[k])[None])[0] for k in range(3)])+1e-9); q=q-g_*np.clip(at(D,q[None])[0]-.006,-.03,.03); d=d+V3(r.normal(0,.22),up*.25+r.normal(0,.16),r.normal(0,.22)); d=nrm(d-g_*(d@g_)); P.append(np.r_[ap(CAR,q),g_]); q=q+d*.035
        if q[0]<lo[0]+.05 or q[1]<.2: break
    return A(P)
for k,(p,d,L,up) in enumerate((((-1.55,.40,.84),(-.1,1,0),1.7,.6),((-1.0,.42,.88),(.1,1,0),1.5,.5),((-1.75,.45,.75),(.2,1,-.2),1.9,.5),((-1.62,.50,-.82),(.3,1,.1),1.3,.5),((-.70,.40,.74),(-.2,1,-.1),1.2,.4),((-1.9,.50,.45),(.3,1,.1),1.5,.3),((-1.3,.80,.80),(.8,.5,-.4),1.6,.2),((-1.15,1.0,.62),(.6,.6,-.3),1.5,.2),((-.9,1.3,.5),(.7,.2,-.4),1.1,.05),((-1.25,.95,-.62),(.5,.6,.2),.9,.2),((-1.4,.70,.86),(-.5,.5,-.2),1.0,.2))):
    P=creep(p,d,L,up,k); 
    if len(P)>6: vines.append(np.round(P,3).tolist()); K.put(tube(P[:,:3],np.linspace(.0060,.0016,len(P)),5),mat='wood',tint=(.50,.40,.30),col=False)
LP=[];LN=[]
for v in vines:
    v=A(v); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(v[:,:3],axis=0),axis=1))]
    for q in np.arange(.06,d[-1],.021): i=min(len(v)-1,int(np.searchsorted(d,q))); LP.append(v[i,:3]+v[i,3:]*R.uniform(.006,.03)+R.normal(0,.020,3)); LN.append(v[i,3:])
V,F,uv,i,nn=leaves(A(LP),A(LN),.062,R); c=np.array([(.15,.26,.05),(.20,.33,.07),(.10,.19,.05),(.42,.30,.06),(.50,.13,.05)])[R.choice(5,len(LP),p=[.34,.26,.20,.10,.10])]*R.uniform(.75,1.3,(len(LP),1)); K.put((V,F,uv),mat='leather',tint=c[i],N=nn,col=False,chunk='fine',wear=1.)   # ivy
K.ex['starts']=[[2.9,0.,-.4,-90],[-1.1,0,-2.5,20],[.6,0,-2.6,-10],[3.0,0,1.5,-130]]
print('parts',len(K.P)); K.bounce((-1.98,.36,-.52),(-1.02,.86,.56),.06); K.light(); K.walk(5.8,3.8)
K.clay=[(.62,.62,.60),(.40,.17,.07),(.6,.5,.45),(.6,.55,.5),(.42,.36,.30),(.6,.6,.6),(.25,.22,.20),(.6,.6,.6)]
K.save(OUT)
