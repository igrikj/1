"""A fishing boat left on her side by the tide: open hatch and wheelhouse, rigging to walk, a broken pier, rocks and pools.
usage: python tide.py <scan_dir> <out.json>     x towards the bow, y up, the sea lies towards +z; metres"""
import sys, numpy as np, math
sys.path.insert(0,__file__.rsplit('/',1)[0]); from kit import *; from kit import _scan
from scipy.interpolate import PchipInterpolator as PC
ROOT,OUT=sys.argv[1:3]
K=Kit('tide',['hull','wood','rope','rust','paint','props','metal','wet','leaf','stone'],dict(hull=1.,wood=1.25,rope=.42,rust=1.1,paint=1.5,metal=.9,wet=.5,leaf=.5,stone=.8),seed=12); K.turn={'wood'}
K.ex['mats']=[[0,0,1.,1.1],[1,0,1.,1.1],[2,0,1.,1.],[3,.12,1.,1.2],[4,0,.75,.8],[5,0,1.,1.],[4,1,.38,.35],[4,.25,.30,.25],[4,0,.62,.15],[6,0,1.,1.]]
K.reg=dict(lifebuoy=(0,0,.5,.5,'props'),coast_rocks_01=(.5,0,.5,.5,'props'),wooden_bucket_01=(0,.5,.25,.25,'props'),Lantern_01=(.25,.5,.25,.25,'props'),plastic_crate_01=(.5,.5,.25,.25,'props'),wooden_crate_01=(.75,.5,.25,.25,'props'),ocean_buoy=(0,.75,.25,.25,'props'),barrel_03=(.25,.75,.25,.25,'props'))
R=K.R; f2=lambda p,s,o=3,k=0:fbm(p*s+k,o); SEA=-.075; SD=nrm(V3(.31,0,.95))
BLUE=(.22,.48,.64); CREAM=(1.0,.92,.76); RED=(.62,.17,.10); GREY=(.62,.60,.55)
# ================================================================ sand
def base(x,z): s=x*SD[0]+z*SD[2]; return -.30*ss(5.2,11,s)-1.6*ss(10,40,s)+.55*ss(3.5,13,-s)+2.2*ss(10,42,-s)
PILE=[(-4.55,2.75),(-3.05,2.75),(-4.55,4.15),(-3.05,4.15),(-1.55,3.55),(.15,4.05),(1.95,4.45)]
def ground(x,z,detail=True):
    x,z=np.broadcast_arrays(A(x,float),A(z,float)); sh=x.shape; p=np.stack([x.ravel(),0*x.ravel(),z.ravel()],1); h=base(p[:,0],p[:,2]); r=np.hypot(p[:,0],p[:,2]); k=ss(8.,6.2,np.maximum(np.abs(p[:,0]),np.abs(p[:,2])))
    e=np.hypot((p[:,0]-.3)/3.9,(p[:,2]-.45)/1.35); d=-.150*np.exp(-((e-1.)/.20)**2)*(.35+.9*f2(p,.9,2,4)); d+=.075*np.exp(-((e-1.42)/.22)**2)*(p[:,2]<.4)                       # the sea has scoured a trench round the hull and thrown up a bank
    for a,b in PILE: q=np.hypot(p[:,0]-a,p[:,2]-b); d-=.11*np.exp(-(q/.30)**2)
    d+=.10*(f2(p,.42,2,9)-.5)-.16*ss(.56,.72,f2(p,.36,2,21))*ss(1.2,2.4,np.abs(p[:,2])); d+=.012*np.sin(p[:,2]*20+p[:,0]*4+6*f2(p,1.3,2,2))*ss(.35,.6,f2(p,.8,2,5)); return (h+d*k).reshape(sh)
n=161; H=8.; g=np.linspace(-H,H,n); X,Z=np.meshgrid(g,g,indexing='ij'); q=np.round((ground(X,Z)-base(X,Z))*8000).astype(np.int16); K.ex['sand']=dict(n=n,half=H,q=base64.b64encode(np.diff(q.ravel(),prepend=0).astype(np.int16).tobytes()).decode()); K.ex['sea']=SEA
gh=lambda x,z:float(ground(x,z))

# ================================================================ hull
xs0,xs1=-3.1,3.35
P_=lambda kv:PC([a for a,_ in kv],[b for _,b in kv],extrapolate=True)
beamw=P_([(0,.80),(.18,1.07),(.42,1.20),(.66,1.02),(.84,.62),(.95,.24),(1,.035)]); sheer=P_([(0,1.60),(.2,1.42),(.42,1.34),(.65,1.44),(.85,1.74),(1,2.06)]); keel=P_([(0,.20),(.12,.06),(.3,0),(.70,0),(.86,.06),(.95,.24),(1,.48)])
def hullp(u,v,off=0.):
    """point of the skin: u along (stern to bow), v from keel to sheer; off: outwards"""
    u,v=np.broadcast_arrays(A(u,float),A(v,float)); b=beamw(u); y0,y1=keel(u),sheer(u); w=ss(.52,1.,u); t=np.clip(v,0,1)*np.pi/2; gz=(np.sin(t)**.80)*(1-w)+w*(v**1.15*.96+.04); gy_=(1-np.cos(t)**1.25)*(1-w)+w*v**.95; x=xs0+(xs1-xs0)*u+.62*ss(.62,1.,u)*v**1.3-.16*(1-u)**6*v; return np.stack([x,y0+(y1-y0)*gy_,b*gz],-1)
def hulln(u,v): e=2e-3; a=hullp(u+e,v)-hullp(u-e,v); b=hullp(u,np.minimum(v+e,1))-hullp(u,np.maximum(v-e,0)); n=np.cross(a,b); return nrm(-n)*np.where((-n)[...,2:]<0,-1,1)
BOAT=M((0,-.13,-.05),rot((1,0,0),9.5)@rot((0,0,1),1.2)); K.push(BOAT); INV=np.linalg.inv(BOAT)
NS=11; ve=np.linspace(0,1,NS+1)**.93; GAP={(-1,4):(.300,.428),(-1,5):(.285,.455),(-1,6):(.330,.440),(1,3):(.61,.66)}                       # planks missing on the high side: the way into the hold
def painted(p,s): # antifouling, a white line, blue above
    y=p[:,1]; wl=.60; c=np.where((y<wl)[:,None],V3(*RED),V3(*BLUE)); c=np.where(((y>wl)&(y<wl+.055))[:,None],V3(*CREAM),c); c=np.where((s>=NS-1),1,0)*V3(*CREAM)+(1-(s>=NS-1))*c; slime=ss(.50,.12,y)*ss(.38,.62,f2(p,3.1,3,2)); return c*(1-slime[:,None])+slime[:,None]*V3(.10,.16,.05)
for sg in (-1,1):
    for s in range(NS):
        runs=[(0,1)]; g_=GAP.get((sg,s)); runs=[(0,g_[0]),(g_[1],1)] if g_ else runs
        for ri,(a,b) in enumerate(runs):
            nu=max(4,int(62*(b-a))); u=np.linspace(a,b,nu); v=np.linspace(ve[s]-(.012 if s else 0),ve[s+1],4); U,Vv=np.meshgrid(u,v,indexing='ij'); lap=np.linspace(.024,.0,4)[None,:,None]; P=hullp(U,Vv)+hulln(U,Vv)*lap
            if g_: e=(nu-1) if ri==0 else 0; P[e,:,0]+=R.uniform(-.09,.09,4); P[e]+=hulln(u[e],v)*R.uniform(-.03,.05)
            P=P*V3(1,1,sg); vi=(np.tile(np.linspace(.06,.94,4)[None],(nu,1))+s*3%6)/6+.112; L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P[:,1],axis=0),axis=1))]
            V,F,uv=sheet(P if sg<0 else P[:,::-1],.026); m=nu*4; q=np.stack([np.tile(L[:,None],(1,4))+s*.37,vi if sg<0 else vi[:,::-1]],-1).reshape(-1,2); uv=np.r_[q,q,uv[2*m:]*.2]; K.put((V,F,uv),None,'hull','wood',wear=lambda p,s=s:np.clip(.05+2.3*(f2(p,2.6,4,s*.0+7)-.50)+.35*ss(.75,.35,p[:,1])*ss(.4,.6,f2(p,5,2)),0,1),tint=lambda p,s=s:painted(p,s)*(.82+.36*f2(p,1.7,2,s))[:,None],soft=1,deg=50)
# transom, keel, stem and rudder
v=np.linspace(0,1,14); q=hullp(0.,v); prof=np.r_[q[:,[2,1]]*[1,1],(q[::-1][:,[2,1]]*[-1,1])]; V,F,_=poly(prof[:-1],.05); 
for _ in range(2): t=V[F]; e=np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); w_,i=np.unique(e,axis=0,return_inverse=True); i=i.reshape(3,-1)+len(V); a,b,c=F.T; V=np.r_[V,(V[w_[:,0]]+V[w_[:,1]])/2]; F=np.r_[np.c_[a,i[0],i[2]],np.c_[i[0],b,i[1]],np.c_[i[2],i[1],c],np.c_[i[0],i[1],i[2]]]
Vt=np.c_[xs0-.16*ss(.2,1.6,V[:,1])*1.+V[:,2],V[:,1],-V[:,0]]; K.put((Vt,F),None,'hull','wood',wear=lambda p:np.clip(.1+2.2*(f2(p,2.6,4,3)-.5),0,1),tint=lambda p:painted(p,0),deg=50)
u=np.linspace(0,1,40); kp=np.stack([xs0+(xs1-xs0)*u,keel(u)-.055,0*u],1); K.put(tube(kp,.075,4,ph=.785),None,'wood','rust',wear=.12,tint=(.60,.52,.46)); st=hullp(1.,np.linspace(0,1,12))*V3(1,1,0)+V3(.02,0,0); st=np.r_[kp[-3:-1],st,[st[-1]+V3(.05,.16,0)]]; K.put(tube(st,.062,4,ph=.785),None,'wood','hull',wear=.3,tint=(.75,.66,.58))
K.put(box(.46,.86,.05,.012,(3,4,1)),M((xs0-.34,.56,0),rot((0,1,0),14)),'hull','wood',wear=lambda p:np.clip(.2+2*(f2(p,3,3)-.5),0,1),tint=lambda p:painted(p+V3(0,.45,0),0)); K.put(tube([(xs0-.17,.2,0),(xs0-.24,1.75,0)],.024,8),None,'metal','rust',wear=.7,tint=(.4,.38,.36))
for y in (.35,.85): K.put(box(.34,.05,.07,.006),M((xs0-.22,y,0)),'metal','rust',wear=.85,tint=(.4,.38,.36))
K.put(lathe([(0,.06),(.035,.05),(.05,0),(.05,-.05),(0,-.07)],10),M((xs0-.10,.20,0),rot((0,0,1),90)),'metal','rust',wear=.4,tint=(.75,.58,.30))
for a in (0,120,240): K.put(box(.022,.21,.12,.01,(1,3,2)),M((xs0-.13,.20,0),rot((1,0,0),a))@M((0,.13,0),rot((0,1,0),32)),'metal','rust',wear=.35,tint=(.80,.60,.30))    # screw
# frames, stringers and the floor of the hold
for u0 in np.arange(.05,.93,.047):
    v=np.linspace(.0,.985,13)
    for sg in (-1,1): P=(hullp(u0,v)-hulln(np.full(13,u0),v)*.050)*V3(1,1,sg); K.put(tube(P,.026,4,ph=.785),None,'wood',tint=(.52,.45,.40))
def width(x,y,m=.075): # half breadth inside the skin at this height
    x,y=np.broadcast_arrays(A(x,float),A(y,float)); u=np.clip((x-xs0)/(xs1-xs0),0,1); v=np.linspace(0,1,40); out=np.zeros(x.size)
    for i,(uu,yy,xx) in enumerate(zip(u.ravel(),y.ravel(),x.ravel())):
        for _ in range(3): Q=hullp(uu,v); k=np.interp(yy,Q[:,1],v); uu=np.clip(uu+(xx-hullp(uu,k)[0])/(xs1-xs0),0,1)
        out[i]=np.interp(yy,hullp(uu,v)[:,1],hullp(uu,v)[:,2])-m
    return out.reshape(x.shape)
FL=.30
for i,z in enumerate(np.arange(-.60,.61,.15)): L0,L1=-1.55,2.0; K.put(box(L1-L0,.022,.142,.004,(9,1,1)),M(((L0+L1)/2,FL+R.normal(0,.003),z),E(R.normal(0,.3))),'wood',tint=(.72,.62,.54),vary=.12) if i!=3 else [K.put(box(b-a,.022,.142,.004,(4,1,1)),M(((a+b)/2,FL,z)),'wood',tint=(.72,.62,.54),vary=.12) for a,b in ((L0,-.1),(.62,L1))]
# deck
dy=lambda x:sheer((np.asarray(x)-xs0)/(xs1-xs0))-.37
HX=(-.62,.36); HZ=.44; WX=(-2.42,-1.02); sw=.118
for z in np.arange(-1.06,1.07,sw):
    x=np.linspace(xs0+.02,xs1+.30,120); ok=width(x,dy(x),.03)>abs(z)+.02; i=np.flatnonzero(ok); 
    if len(i)<6: continue
    a,b=x[i[0]],x[i[-1]]; runs=[(a,b)] if abs(z)>HZ else [(a,HX[0]),(HX[1],b)]; J=[]
    for a,b in runs: c=a+(b-a)*R.uniform(.35,.65); J+=[(a,c),(c,b)] if b-a>2. else [(a,b)]
    for a,b in J: m=max(3,int((b-a)/.25)); xx=np.linspace(a+.002,b-.002,m); G=np.stack([np.stack([xx,dy(xx)+.012*(1-(z/1.1)**2)*2+R.normal(0,.0012),np.full(m,z+s_*(sw/2-.0035))],1) for s_ in (-1,1)],1); K.put(sheet(G if True else G[:,::-1],.034),None,'wood',tint=(1.08,1.0,.92),vary=.10,wear=lambda p:.22*ss(.55,.75,f2(p,2,3)),to='hull')
u=np.linspace(.02,.985,46)
for sg in (-1,1): # cap rail, rubbing strake, knees
    S=hullp(u,1.)*V3(1,1,sg)-V3(0,0,sg*.03); K.put(sheet(np.stack([S+V3(0,.018,0)+V3(0,0,c*.075) for c in np.linspace(-1,1,3)],1) if sg>0 else np.stack([S+V3(0,.018,0)+V3(0,0,-c*.075) for c in np.linspace(-1,1,3)],1)[:,::-1],.040),None,'hull','wood',wear=lambda p:np.clip(.62+2*(f2(p,3,3)-.5),0,1),tint=CREAM,col=False)
    Q=hullp(u,.93)*V3(1,1,sg)+hulln(u,np.full(len(u),.93))*V3(1,1,sg)*.030; K.put(tube(Q,.032,6),None,'wood',tint=(.70,.60,.52),col=False)
    i=np.linspace(0,45,12).astype(int); K.beam('beam',S[i]+V3(0,.012,0),.030,f'rail{"PS"[sg>0]}')
    for uu in np.arange(.08,.95,.075): p=hullp(uu,1.)*V3(1,1,sg); K.put(box(.05,.34,.07,.006),M(p+V3(0,-.18,-sg*.065)),'wood',tint=(.75,.68,.60))
S0=hullp(0.,1.); K.put(box(.13,.045,1.62,.010,(1,1,6)),M((S0[0]+.02,S0[1]+.018,0)),'hull','wood',wear=.5,tint=CREAM)
# hatch
hy=float(dy(0.))+.02
for a,b,c,d in ((HX[1]-HX[0]+.08,.05,(HX[0]+HX[1])/2,-HZ-.02),(HX[1]-HX[0]+.08,.05,(HX[0]+HX[1])/2,HZ+.02),(.05,2*HZ,HX[0]-.02,0),(.05,2*HZ,HX[1]+.02,0)): K.put(box(a,.17,b,.008,(4,1,4)),M((c,hy+.07,d)),'hull','wood',wear=.4,tint=CREAM)
K.push(M((.62,hy+.16,.40),rot((0,1,0),9)@rot((1,0,0),-24))); [K.put(box(1.0,.03,.118,.005,(4,1,1)),M((0,0,-.30+i*.121)),'wood','hull',wear=.3,tint=(.9,.82,.72),vary=.12) for i in range(6)]; [K.put(box(.06,.03,.72,.005),M((x,-.028,0)),'wood',tint=(.8,.7,.6)) for x in (-.35,.35)]; K.pop()    # its lid lies beside it
for i in range(5): K.put(tube([(HX[1]-.02,FL+.10+i*.155,-.14),(HX[1]-.02,FL+.10+i*.155,.14)],.013,6),None,'metal','rust',wear=.7,tint=(.5,.48,.45),col=False)

# ================================================================ wheelhouse
wy=float(dy(-1.7))+.02; WZ=.60; WT=wy+1.56
def panel(*a,**k):
    K.turn.add('hull'); r=panel_(*a,**k); K.turn.discard('hull'); return r
def panel_(a,b,y0,y1,holes=(),th=.035,col=CREAM,out=1):
    a,b=A(a,float),A(b,float); L=np.linalg.norm(b-a); d=(b-a)/L; bw=.118; n=int(round(L/bw)); w=L/n; fr=M((a[0],0,a[1]),rot((0,1,0),-math.degrees(math.atan2(d[1],d[0]))))
    for i in range(n):
        x=(i+.5)*w; hs=sorted([h for h in holes if h[0]<x<h[1]],key=lambda h:h[2]); y=y0; seg=[]
        for h in hs: seg.append((y,h[2])); y=h[3]
        seg.append((y,y1)); [K.put(box(w-.004,q-p,th,.004,(1,max(1,int((q-p)/.2)),1)),fr@M((x,(p+q)/2,0)),'hull','wood',wear=lambda p_,x=x:np.clip(.22+2.4*(f2(p_+x*3,2.8,4,4)-.5),0,1),tint=A(col)*R.uniform(.92,1.04),uv=None) for p,q in seg if q-p>.02]
    for h in holes:
        for (p,q,r_,s_) in ((h[1]-h[0]+.10,.05,(h[0]+h[1])/2,h[3]),(h[1]-h[0]+.10,.05,(h[0]+h[1])/2,h[2]) if h[2]>y0+.05 else (0,0,0,0),(.05,h[3]-h[2],h[0],(h[2]+h[3])/2),(.05,h[3]-h[2],h[1],(h[2]+h[3])/2)):
            if p: K.put(box(p,q,th+.03,.006),fr@M((r_,s_,0)),'hull','wood',wear=.35,tint=A(BLUE)*1.15)
    return fr
w1,w2=wy+.78,wy+1.28
FP=panel((WX[1],WZ),(WX[1],-WZ),wy,WT,((.10,.54,w1,w2),(.66,1.10,w1,w2))); panel((WX[0],-WZ),(WX[0],WZ),wy,WT,((.36,.92,wy,wy+1.32),)); LP=panel((WX[1],-WZ),(WX[0],-WZ),wy,WT,((.30,.92,w1,w2),)); RP=panel((WX[0],WZ),(WX[1],WZ),wy,WT,((.44,1.06,w1,w2),))
K.put(box(WX[1]-WX[0]-.04,.03,2*WZ-.04,.004,(5,1,5)),M(((WX[0]+WX[1])/2,wy+.005,0)),'wood',tint=(.85,.75,.65))
def pane(fr,h,broken):
    a,b,c,d=h; q=A([(a,c),(b,c),(b,d),(a,d)]); m=q.mean(0); V=[];F=[]
    if broken:
        for k in range(4):
            p0,p1=q[k],q[(k+1)%4]
            for t in range(4): e0=p0+(p1-p0)*t/4; e1=p0+(p1-p0)*(t+1)/4; o=len(V); V+=[e0,e1,(e0+e1)/2+nrm(m-(e0+e1)/2)*R.uniform(.02,.16)]; F.append((o,o+1,o+2))
    else: V=list(q); F=[(0,1,2),(0,2,3)]
    V=A(V); K.put((np.c_[V,0*V[:,0]],A(F),V*.6),fr,'paint',chunk='glass',tint=(.72,.86,.84),deg=80,col=not broken)
pane(FP,(.10,.54,w1,w2),False); pane(FP,(.66,1.10,w1,w2),True); pane(RP,(.44,1.06,w1,w2),False)
xr=np.linspace(WX[0]-.14,WX[1]+.16,12); zr=np.linspace(-WZ-.12,WZ+.12,9); G=np.stack(np.meshgrid(xr,zr,indexing='ij'),-1); Yr=WT+.055+.075*(1-(G[...,1]/(WZ+.12))**2); K.put(sheet(np.stack([G[...,0],Yr,G[...,1]],-1),.035),None,'paint','rust',wear=lambda p:np.clip(.08+1.6*(f2(p,2.6,4,1)-.5),0,1),tint=(.86,.84,.76))
for sg in (-1,1): K.put(tube([(WX[0]+.05,WT+.02,sg*(WZ+.10)),(WX[0]+.10,WT+.13,sg*(WZ-.02)),(WX[1]-.10,WT+.13,sg*(WZ-.02)),(WX[1]-.05,WT+.02,sg*(WZ+.10))],.012,7),None,'metal','rust',wear=.4,tint=(.7,.7,.66),col=False)
K.turn.add('hull'); K.push(M((WX[0]-.01,wy+.66,-.24),rot((0,1,0),105))); [K.put(box(.108,1.30,.028,.004,(1,5,1)),M((.055+.112*i,0,0)),'hull','wood',wear=.3+.1*i%.3,tint=A(BLUE)*1.15) for i in range(5)]; [K.put(box(.54,.07,.02,.004),M((.28,y,-.022)),'wood',tint=(.8,.72,.62)) for y in (-.5,.45)]; K.pop(); K.turn.discard('hull')     # door
# inside: wheel, bench with a blanket, lamp
SW=M((WX[1]-.20,wy+.70,-.20),rot((0,0,1),82)); t=np.linspace(0,2*np.pi,33); K.put(tube(np.c_[np.cos(t)*.175,0*t,np.sin(t)*.175],.013,7,cap=False),SW,'wood',tint=(.95,.62,.38),col=False); K.put(lathe([(0,.03),(.04,.025),(.045,-.02),(.02,-.14)],16),SW,'rust',tint=(.62,.44,.20),col=False)
for a in range(8): c,s=math.cos(a*math.pi/4+.2),math.sin(a*math.pi/4+.2); K.put(tube([[c*.03,0,s*.03],[c*.18,0,s*.18],[c*.21,0,s*.21],[c*.255,0,s*.255]],[.008,.009,.007,.011],6),SW,'wood',tint=(.95,.62,.38),col=False)
K.put(box(.34,.62,.50,.01,(2,3,2)),M((WX[1]-.17,wy+.31,-.20)) if False else M((WX[1]-.10,wy+.31,-.20)),'hull','wood',wear=.4,tint=BLUE)
K.put(box(1.0,.05,.36,.008,(4,1,2)),M((-1.80,wy+.42,.38)),'wood',tint=(.85,.72,.60)); K.put(box(.05,.42,.34,.006),M((-2.25,wy+.21,.38)),'wood'); K.put(box(.05,.42,.34,.006),M((-1.35,wy+.21,.38)),'wood')
xx=np.linspace(-.44,.44,20); zz=np.linspace(-.21,.165,12); G=np.zeros((20,12,3)); 
for i,x in enumerate(xx):
    for j,z in enumerate(zz): zc=max(z,-.17); G[i,j]=(x+.02*math.sin(z*20),.045+.018*math.sin(x*14+z*9)*.6-(.16*max(0,-.165-z)*5),z)
K.put(sheet(G,.02),M((-1.80,wy+.435,.38)),'rope',tint=lambda p:np.where((np.sin(p[:,0]*42)>.55)[:,None],V3(1.2,1.1,.9),V3(.62,.16,.12)))
K.put(lathe([(0,.0),(.16,.0),(.19,.05),(.17,.085),(.12,.10),(0,.085)],16),M((-1.60,wy+.47,.40),None,.9),'rope',tint=(.95,.82,.62))
LX=M((-1.50,wy+1.08,-.38),E(25)); K.lantern(LX,ROOT,1.7); K.put(tube([(-1.50,wy+1.36,-.38),(-1.50,WT+.03,-.38)],.004,4),None,'rust',col=False)
# on the roof and walls
K.scan('lifebuoy',M((-1.72,wy+.44,-WZ-.075),E(180,0,8),.80),1300,ROOT,tint=(1.,.95,.88),col=False)
K.put(tube([(-2.2,WT+.05,.30),(-2.2,WT+.55,.30),(-2.23,WT+.66,.30),(-2.33,WT+.70,.30)],.042,10),None,'metal','rust',wear=.65,tint=(.4,.38,.36)); K.put(tube([(-1.18,WT+.12,0),(-1.18,WT+.22,0)],.014,7),None,'metal',tint=(.6,.6,.56),col=False); K.put(lathe([(0,-.09),(.05,-.085),(.085,-.03),(.092,.05),(.085,.06),(.07,.045),(0,.02)],18),M((-1.16,WT+.29,0),rot((0,0,1),-84)),'metal','rust',wear=.3,tint=(.75,.75,.70),col=False)

# ================================================================ mast, boom, rigging
MX=.80; my=float(dy(MX)); MT=5.02
P=[(MX,my-.5,0),(MX,my+1,0),(MX+.01,3.2,0),(MX+.02,MT,0)]; K.put(tube(P,[.075,.072,.062,.045],14),None,'wood',tint=(1.0,.80,.58)); K.beam('post',[(MX,my-.3,0),(MX,my+.3,0),(MX,my+1,0),(MX+.01,2.9,0),(MX+.015,3.9,0),(MX+.02,MT,0)],[.074,.073,.071,.064,.055,.046],'mast'); K.put(lathe([(.085,-.05),(.10,-.03),(.10,.03),(.085,.05)],14),M((MX,my+.05,0)),'metal','rust',wear=.6,tint=(.5,.48,.45),col=False); K.put(lathe([(0,.07),(.03,.06),(.05,.02),(.05,0)],10),M((MX+.02,MT,0)),'paint',tint=CREAM,col=False)
XT=4.02; K.put(box(.07,.05,1.36,.012,(1,1,6)),M((MX+.05,XT,0)),'wood',tint=(1.0,.80,.58),col=False); K.beam('beam',[(MX+.05,XT,-.66),(MX+.05,XT,0),(MX+.05,XT,.66)],[.026]*3,'spreader')
GN=(MX-.06,2.42,0); BE=(-2.95,3.28,.10); pb=np.stack([A(GN)+(A(BE)-GN)*t for t in np.linspace(0,1,7)]); K.put(tube(pb,[.044,.048,.050,.050,.048,.044,.038],10),None,'wood',tint=(1.0,.80,.58),col=False); K.beam('beam',pb,[.044,.048,.050,.050,.048,.044,.038],'boom'); K.put(box(.12,.10,.05,.01),M(A(GN)+V3(-.03,0,0)),'metal','rust',wear=.6,tint=(.5,.48,.45),col=False)
def rope(a,b,sag,r,name,T,n=15,tint=(.95,.80,.56),walk=True,seg=6):
    a,b=A(a,float),A(b,float); t_=np.linspace(0,1,n)[:,None]; P=a+(b-a)*t_; P[:,1]-=sag*4*(t_*(1-t_))[:,0]; i=K.beam('rope',P,max(r,.012),name,T=T) if walk else None; W=ap(K.at[-1],P); K.put(tube(P,r,seg),None,'rope',tint=tint,col=False,node=K.bind(i) if walk else None); return i,P
stem=hullp(1.,1.); rope(BE,(MX,MT-.14,0),.05,.011,'topping',160); rope((stem[0]-.03,stem[1]+.15,0),(MX+.05,MT-.10,0),.06,.013,'forestay',200)
for sg in (-1,1): # shrouds with rungs of rope
    top=V3(MX+.03,XT-.06,sg*.06); ft=[hullp((x-xs0)/(xs1-xs0),1.)*V3(1,1,sg) for x in (.42,.74,1.06)]
    for f in ft: K.put(tube([f+V3(0,-.05,0),f+V3(0,.12,0)],.020,6),None,'metal','rust',wear=.6,tint=(.5,.5,.46),col=False); K.put(tube([f+V3(0,.12,0),top],.0075,5),None,'rope',tint=(.55,.46,.34),col=False)
    for k in np.arange(.08,.88,.085): a,b=[f+V3(0,.12,0)+(top-f-V3(0,.12,0))*k for f in (ft[0],ft[2])]; m=(a+b)/2-V3(0,.012,0); K.put(tube([a,m,b],.0055,4),None,'rope',tint=(.75,.62,.44),col=False)
i=K.beam('rod',[(-2.05,WT+.08,-.42),(-2.06,WT+.55,-.43),(-2.09,WT+1.0,-.45),(-2.14,WT+1.42,-.47)],[.0050,.0042,.0034,.0022],'whip'); K.put(tube(A([(-2.05,WT+.08,-.42),(-2.06,WT+.55,-.43),(-2.09,WT+1.0,-.45),(-2.14,WT+1.42,-.47)]),[.0050,.0042,.0034,.0022],6),None,'paint',tint=(.9,.9,.86),col=False,node=K.bind(i))
# flags on a halyard
a,b=V3(MX+.05,XT-.05,.55),V3(*hullp((.1-xs0)/(xs1-xs0),1.))*V3(1,1,1); ih,P=rope(a,b,.02,.004,'halyard',40,11,(.9,.85,.7),False)
for k,c in ((.10,(.75,.10,.08)),(.21,(1.05,.80,.16)),(.32,(.10,.20,.52))):
    p=a+(b-a)*k; q=a+(b-a)*(k+.085); G=np.stack([[p+(q-p)*v_+V3(-.26*u_,-.05*u_*u_,.05*math.sin(u_*6+k*30)*u_) for v_ in np.linspace(0,1,4)] for u_ in np.linspace(0,1,8)]); K.put(sheet(G,.002),None,'rope',tint=c,col=False,deg=80,wear=1.)

# ================================================================ nets
def strands(Ls,r):
    """many thin cords of equal length at once: (k,n,3)"""
    L=A(Ls,float); k,n,_=L.shape; T=nrm(np.gradient(L,axis=1)); u=nrm(np.cross(T,V3(.3,.2,.9))); w=np.cross(T,u); V=np.stack([L+(u*math.cos(a)+w*math.sin(a))*r for a in (0,2.094,4.189)],2).reshape(-1,3); q=np.arange(k*n).reshape(k,n)[:,:-1].ravel()*3; F=np.concatenate([np.c_[q+j,q+3+j,q+(j+1)%3] for j in range(3)]+[np.c_[q+(j+1)%3,q+3+j,q+3+(j+1)%3] for j in range(3)]); uv=np.repeat(np.stack([np.tile(np.arange(n)*.05,(k,1)),np.tile(np.arange(k)[:,None]*.13,(1,n))],-1).reshape(-1,2),3,0); return V,F,uv
def net(G,r=.0034,tint=(.34,.44,.36),**o):
    """grid of points -> diamond mesh"""
    G=A(G,float); a,b,_=G.shape; D1=[];D2=[]
    for s in range(0,b,1): j=np.arange(a); D1.append(G[j,np.abs((s+j)%(2*b-2)-(b-1))]); D2.append(G[j,np.abs((s-j)%(2*b-2)-(b-1))])
    for D in (D1,D2): K.put(strands(D,r),None,'rope',tint=tint,col=False,deg=80,chunk='fine',**o)
ln=lambda k:A(GN)+(A(BE)-GN)*k
G=np.zeros((22,30,3)); 
for j in range(30):
    k=.05+.36*j/29; c=ln(k)
    for i_ in range(22): s=(i_/21-.42)*2.0; d=abs(s); G[i_,j]=c+V3(.05*math.sin(j*1.1+s*5)*d,.052-.95*max(0,d-.03)**1.06*(.82+.18*math.sin(j*.8)),np.sign(s)*(.045+.10*d+.05*math.sin(j*.9+2*s)*d))
net(G)
for j in range(7): k=.07+.32*j/6; c=ln(k); K.put(lathe([(.040*math.cos(q_)**.75,.046*math.sin(q_)) for q_ in np.linspace(-1.5707,1.5707,11)],18),M(c+V3(.02*math.sin(j*3),-.98-.05*math.sin(j*2.1),.20+.02*math.cos(j*2)),E(j*40,70)),'paint',tint=(1.05,.40,.08),col=False)
def heap(cx,cz,y,r,h,seed,tint,cords=26): # net thrown in a heap
    q=np.random.default_rng(seed); th=lambda x,z:h*np.maximum(0,1-((x/r)**2+(z/r)**2))**.7*(.75+.5*vnoise(np.stack([x*9+seed,0*x,z*9],-1).reshape(-1,3)).reshape(np.shape(x))); a=np.linspace(-1,1,26); X_,Z_=np.meshgrid(a*r,a*r,indexing='ij'); k=np.maximum(1,np.hypot(X_,Z_)/r); X_,Z_=X_/k,Z_/k; Y_=th(X_,Z_)
    K.put(sheet(np.stack([X_,Y_-.012,Z_],-1)),M((cx,y,cz)),'rope',tint=A(tint)*.45,deg=60)
    Ls=[]
    for c in range(cords): t=np.linspace(0,1,34); a_=q.uniform(0,6.28); w=q.uniform(3,9); x=r*(.15+.80*q.random())*np.cos(a_+t*w)*(1-.2*np.sin(t*9+c)); z=r*(.15+.80*q.random())*np.sin(a_+t*w*q.choice([-1,1])); m=np.maximum(1,np.hypot(x,z)/(r*.97)); x,z=x/m,z/m; Ls.append(np.stack([x+cx,th(x,z)+y+.004+.012*q.random(34),z+cz],1))
    K.put(strands(Ls,.0055),None,'rope',tint=tint,col=False,deg=80,chunk='fine')
heap(2.25,-.05,float(dy(2.25))+.02,.42,.24,3,(.30,.46,.42)); 
def flt(p,r=.075,c=(1.05,.38,.07)): V,F,uv=lathe([(math.cos(q_),math.sin(q_)) for q_ in np.linspace(-1.5707,1.5707,13)],22); K.put((V*r,F,uv*r),M(p,E(R.uniform(0,360),R.uniform(0,60))),'paint','rope',wear=lambda p_:np.clip(1.6*(f2(p_+p[0],9,3)-.52),0,1),tint=c); K.put(tube([(0,r*.95,0),(0,r*1.2,0)],r*.22,6),M(p,E(R.uniform(0,360),R.uniform(0,60))),'paint',tint=A(c)*.7,col=False)
for p in ((2.55,.12,.20),(2.02,.22,-.22),(2.42,.24,-.18),(1.95,.10,.28)): flt((p[0],float(dy(p[0]))+.05+p[1],p[2]))
def coil(c,r,turns,m=None,rr=.013,tint=(.95,.80,.55)): t=np.linspace(0,turns*2*np.pi,int(turns*18)); lay=t/(2*np.pi); K.put(tube(np.c_[np.cos(t)*(r-.024*(lay%4)),.014+.022*(lay//4)+.004*np.sin(t*3),np.sin(t)*(r-.024*(lay%4))],rr,6),M(c) if m is None else m,'rope',tint=tint,col=False); K.put(lathe([(r+.012,0),(r+.012,.022*math.ceil(turns/4)+.012),(r-.10,.022*math.ceil(turns/4)+.012),(r-.10,0)],12),M(c) if m is None else m,'rope',chunk='solid')
coil((1.35,float(dy(1.35))+.02,.55),.19,11); coil((-2.72,float(dy(-2.72))+.02,.30),.17,8)
# boxes of fish: what every cat dreams of
def fish(m,L=.24,seed=0):
    q=np.random.default_rng(seed); t=np.linspace(0,1,11); r=A([.004,.020,.032,.038,.039,.036,.030,.022,.014,.009,.007])*L/.24*1.15; a=np.linspace(0,2*np.pi,9); V=np.stack([np.broadcast_to((t*L*.86)[:,None],(11,9)),np.cos(a)[None]*r[:,None]*1.,np.sin(a)[None]*r[:,None]*.50],-1); V,F,uv=sheet(V); c=lambda p:np.where((p[:,1]>.35*.03)[:,None],V3(.16,.26,.34),V3(1.05,1.05,1.0))*(.85+.3*vnoise(p*90))[:,None]
    m=m@M(r=rot((1,0,0),90)); K.put((V,F[:,::-1],uv),m,'wet',tint=c,col=False,deg=80); s=L*.86; tail=A([(s-.01,.006,0),(s-.01,-.006,0),(L*1.12,.050*L/.24,.003),(L*1.03,0,0),(L*1.12,-.046*L/.24,-.003)]); f=A([(0,1,3),(0,3,2),(1,4,3)]); K.put((np.r_[tail,tail],np.r_[f,f[:,::-1]+5]),m,'wet',tint=(.35,.42,.46),col=False)
    for sg in (-1,1): K.put(lathe([(0,.002),(.0048,.0015),(.0055,0)],8),m@M((L*.085,.006,sg*.0125*L/.24),rot((1,0,0),90*sg)),'wet',tint=(.03,.03,.03),col=False)
def fbox(x,z,yaw,y,n,seed):
    q=np.random.default_rng(seed); K.push(M((x,y,z),E(yaw))); K.scan('plastic_crate_01',M((0,0,0),None,1.15),1200,ROOT,tint=(.75,.95,1.1))
    if n: K.put(box(.28,.02,.40,.008,(3,1,3)),M((0,.10,0)),'paint',tint=(.95,1.02,1.08),col=False)
    for i in range(n): fish(M((q.uniform(-.14,-.09),.125+.018*(i//5),-.16+.075*(i%5)+q.normal(0,.008)),E(q.normal(0,14)))@M(r=rot((1,0,0),0 if i%2 else 180)),q.uniform(.20,.26),seed*20+i)
    K.pop()
fbox(1.72,-.62,12,float(dy(1.72))+.02,9,1); fbox(1.72,.66,-20,float(dy(1.72))+.02,0,2)
K.scan('wooden_bucket_01',M((-.80,float(dy(-.8))+.02,.72),E(30),.8),1000,ROOT); K.scan('wooden_crate_01',M((1.05,FL+.02,.30),E(82),.75),1200,ROOT); K.scan('barrel_03',M((-1.0,FL+.02,-.05),E(20),.55),900,ROOT)      # things left in the hold
# somebody lives in the hold: a lantern on a hook, a hammock of old net, a plate
K.lantern(M((-.95,dy(-.95)-.46,.34),E(70)),ROOT,1.5); K.put(tube([(-.95,dy(-.95)-.18,.34),(-.95,dy(-.95)-.02,.34)],.004,4),None,'rust',col=False)
K.put(box(.52,.09,.40,.04,(5,1,4)),M((1.52,FL+.06,-.18),E(12)),'rope',tint=lambda p:np.where((np.sin(p[:,0]*55)>.45)[:,None],V3(1.1,1.0,.8),V3(.20,.34,.46))); K.put(lathe([(0,0),(.055,.0),(.085,.018),(.082,.022),(.05,.006),(0,.006)],18),M((.98,FL+.012,-.30)),'paint',tint=(1.05,1.02,.95),col=False)
# winch
K.push(M((1.28,float(dy(1.28))+.02,-.02))); [K.put(box(.06,.30,.20,.01),M((0,.15,z)),'metal','rust',wear=.75,tint=(.30,.42,.36)) for z in (-.20,.20)]; K.put(lathe([(.095,-.17),(.095,-.15),(.055,-.145),(.055,.145),(.095,.15),(.095,.17)],16),M((0,.24,0),rot((1,0,0),90)),'metal','rust',wear=.8,tint=(.5,.5,.46)); K.put(tube([(0,.24,.17),(0,.24,.30),(.0,.36,.30),(0,.36,.38)],.012,6),None,'metal','rust',wear=.5,col=False); K.pop()
# barnacles and weed on the bottom
q=np.random.default_rng(5); n=620; u=q.uniform(.03,.93,n); v=q.uniform(.02,.52,n)**.9; sg=q.choice([-1,1],n); P=hullp(u,v); N=hulln(u,v); keep=f2(P*V3(1,1,1)+sg[:,None],2.4,2,3)>.45; P=(P+N*.024)[keep]*np.c_[np.ones((keep.sum(),2)),sg[keep]]; N=N[keep]*np.c_[np.ones((keep.sum(),2)),sg[keep]]; Ms=[M(p,look(n_)@rot((0,0,1),-90),s) for p,n_,s in zip(P,N,q.uniform(.010,.022,len(P)))]; V,F,uv,i=many(lathe([(1.,0),(.55,.95),(.36,.80),(0,.5)],6),Ms); K.put((V,F),None,'stone',tint=(1.1,1.05,.95),col=False,deg=30,chunk='fine')
def weed(P,N,L,seed,tint=((.10,.14,.04),(.17,.19,.05),(.24,.17,.05)),w=.011,down=(0,-1,0)):
    q=np.random.default_rng(seed); n=len(P); k=6; D=nrm(A(down)[None]+q.normal(0,.22,(n,3))+A(N)*.12); s=nrm(np.cross(D,A(N)+q.normal(0,.3,(n,3)))); ln_=L*q.uniform(.5,1.2,n); t=np.linspace(0,1,k); C=A(P)[:,None]+D[:,None]*(ln_[:,None]*t)[...,None]+A(N)[:,None]*(.012+.030*np.sin(t*7+q.uniform(0,6,(n,1)))*t)[...,None]; W_=(w*(1.05-t)**.5*(1+.3*np.sin(t*19)))[None,:,None]*s[:,None]; V=np.stack([C-W_,C+W_],2).reshape(-1,3); b=np.arange(k-1)*2; f=np.r_[np.c_[b,b+1,b+2],np.c_[b+1,b+3,b+2]]; F=(f[None]+np.arange(n)[:,None,None]*2*k).reshape(-1,3); m=len(V); c=np.repeat(A(tint)[q.integers(0,len(tint),n)]*q.uniform(.7,1.3,(n,1)),2*k,0); K.put((np.r_[V,V],np.r_[F,F[:,::-1]+m]),None,'wet',tint=np.r_[c,c],col=False,deg=80,chunk='fine')
n=190; u=q.uniform(.05,.9,n); v=q.uniform(.22,.44,n); sg=np.r_[np.full(n//2,-1),np.full(n-n//2,1)]; S=np.c_[np.ones((n,2)),sg]; weed((hullp(u,v)+hulln(u,v)*.03)*S,hulln(u,v)*S,.13,8)
K.pop()

# ================================================================ props that hold her up
w=lambda *p:ap(BOAT,V3(*p))
for x,yy in ((.55,1.02),(-1.55,1.05)): a=w(x,yy,float(width(x,yy,-.06))); b=V3(a[0]+.04,gh(a[0],a[2]+.45)-.06,a[2]+.45); K.put(tube([a+V3(0,.12,-.06),a,b],.050,9),None,'wood',tint=(.62,.55,.48)); K.put(box(.34,.05,.26,.01),M((b[0],gh(b[0],b[2])+.015,b[2]),E(20)),'wood',tint=(.6,.5,.42))
# anchor and chain
def link(m,r=.0075,L=.030,W=.018): t=np.linspace(0,2*np.pi,11); return tube(np.c_[np.cos(t)*L,0*t,np.sin(t)*W],r,5,cap=False)
ha=w(*(hullp(.985,.80)*V3(1,1,-1)+V3(0,0,-.03))); an=V3(4.55,gh(4.55,-1.75),-1.75); t=np.linspace(0,1,60); C=ha[None]+(an-ha)[None]*(t**.55)[:,None]; C[:,1]=ha[1]+(an[1]-ha[1])*np.minimum(1,t*2.1)**.75; gy_=ground(C[:,0],C[:,2])+.014; C[:,1]=np.maximum(C[:,1],gy_); C[:,2]+=.12*np.sin(t*9)*(t>.45)*(t-.45); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]; s=np.arange(0,d[-1],.047); Q=np.stack([np.interp(s,d,C[:,k]) for k in range(3)],1); T=nrm(np.gradient(Q,axis=0)); V,F,uv,i=many(link(None),[M(p,look(t_)@rot((1,0,0),90*(k%2)+20)) for k,(p,t_) in enumerate(zip(Q,T))]); K.put((V,F),None,'rust','metal',wear=.15,tint=(1.1,.95,.85),col=False)
K.push(M(an+V3(.05,.10,-.05),E(-35,8,82))); K.put(tube([(0,0,0),(0,.62,0)],[.030,.022],8),None,'rust',tint=(.9,.8,.72)); K.put(tube([(-.28,.54,0),(0,.55,0),(.28,.54,0)],.018,7),None,'rust',tint=(.9,.8,.72)); K.put(tube([(0,.17,-.30),(0,.05,-.20),(0,0,0),(0,.05,.20),(0,.17,.30)],[.012,.024,.034,.024,.012],8),None,'rust',tint=(.9,.8,.72)); [K.put(box(.11,.15,.016,.004),M((0,.15,sg*.265),rot((1,0,0),-38*sg)),'rust',tint=(.9,.8,.72)) for sg in (-1,1)]; t=np.linspace(0,6.2832,15); K.put(tube(np.c_[np.cos(t)*.05,.66+np.sin(t)*.05,0*t],.010,6,cap=False),None,'rust',col=False); K.pop()
# ================================================================ pier
PT=1.62; PW=dict(mat='wood',to='wet')
def pile(x,z,top,r=.105,lean=(0,0),climb=True):
    g=gh(x,z); P=[(x,g-.5,z),(x+lean[0]*.3,(g+top)*.4,z+lean[1]*.3),(x+lean[0],top,z+lean[1])]; K.put(tube(np.stack([np.interp(np.linspace(0,2,9),[0,1,2],A(P)[:,k]) for k in range(3)],1),np.linspace(r*1.06,r*.94,9),14),None,'wood',tint=lambda p:V3(.80,.72,.62)*(1-ss(g+.95,g+.5,p[:,1])[:,None])+V3(.16,.19,.09)*ss(g+.95,g+.5,p[:,1])[:,None])
    if climb: K.beam('post',[(x,g-.4,z),(x+lean[0]*.3,(g+top)*.4,z+lean[1]*.3),(x+lean[0]*.7,g+(top-g)*.75,z+lean[1]*.7),(x+lean[0],top,z+lean[1])],[r,r,r*.97,r*.94],f'pile{len(K.beams)}')
    q=np.random.default_rng(int(abs(x*77+z*13))); n=46; a=q.uniform(0,6.28,n); y=g+q.uniform(.02,.62,n)**1.; N=np.c_[np.cos(a),0*a,np.sin(a)]; Pn=np.c_[x+N[:,0]*r*1.0,y,z+N[:,2]*r*1.0]; V,F,uv,i=many(lathe([(1.,0),(.55,.95),(.36,.80),(0,.5)],6),[M(p,look(n_)@rot((0,0,1),-90),s) for p,n_,s in zip(Pn,N,q.uniform(.010,.022,n))]); K.put((V,F),None,'stone',tint=(1.1,1.05,.95),col=False,deg=30,chunk='fine'); a=q.uniform(0,6.28,26); N=np.c_[np.cos(a),0*a,np.sin(a)]; weed(np.c_[x+N[:,0]*r*1.03,g+q.uniform(.30,.62,26),z+N[:,2]*r*1.03],N,.20,int(abs(x*31)))
(a0,b0),(a1,b1),(a2,b2),(a3,b3)=PILE[:4]
pile(a0,b0,3.05); pile(a1,b1,PT-.07); pile(a2,b2,PT-.07); pile(a3,b3,2.35); pile(*PILE[4],1.75,.10,(.05,.04)); pile(*PILE[5],1.42,.10,(-.10,.05)); pile(*PILE[6],1.95,.10,(.06,-.05))
for z in (b0,b2): K.put(box(2.2,.16,.09,.01,(6,1,1)),M((-3.75,PT-.17,z-.13)),'wood',tint=(.72,.64,.56)); K.put(box(2.2,.16,.09,.01,(6,1,1)),M((-3.75,PT-.17,z+.13)),'wood',tint=(.72,.64,.56))
for i,x in enumerate(np.arange(-4.92,-2.60,.168)): 
    if i in (4,11): continue
    L=2.05+R.uniform(-.06,.06)-(.5 if i==12 else 0); K.put(box(.150,.042,L,.007,(1,1,7)),M((x,PT-.07+R.normal(0,.003),3.45+R.normal(0,.02)-(.25 if i==12 else 0)),E(R.normal(0,.8),0,R.normal(0,.6))),'wood',tint=(1.02,.95,.86),vary=.12)
K.put(tube([(a0-.02,2.92,b0),(a0+.30,2.94,b0),(a0+.42,2.90,b0)],.012,7),None,'metal','rust',wear=.7,col=False); LT=M((a0+.40,2.58,b0),E(10)); K.lantern(LT,ROOT,1.1)
i,P=rope((a0,2.62,b0),(a3-.05,2.16,b3),.10,.010,'pierrope',90,13); rope((a3+.04,2.10,b3),(PILE[4][0]+.05,1.62,PILE[4][1]+.02),.08,.010,'rope1',90,11); rope((PILE[4][0]+.06,1.58,PILE[4][1]+.04),(PILE[5][0]-.10,1.30,PILE[5][1]+.05),.14,.010,'rope2',80,13); 
i,P=rope((PILE[5][0]-.08,1.33,PILE[5][1]+.05),(PILE[6][0]+.05,1.80,PILE[6][1]-.05),.13,.010,'rope3',80,13)
# fish hung up to dry between the last two piles
ln=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
for k,s in enumerate(np.arange(.30,ln[-1]-.2,.20)): p=A([np.interp(s,ln,P[:,j]) for j in range(3)]); n0=len(K.P); fish(M(p+V3(0,-.075-.30,0),rot((0,1,0),20*math.sin(k*2.))@rot((0,0,1),90)),.26,k+60); K.put(tube([p,p+V3(0,-.10,0)],.0022,3,cap=False),None,'rope',tint=(.8,.7,.5),col=False); [K.P[j].update(node=K.bind(i)(K.P[j]['V'])) for j in range(n0,len(K.P))]
# gangplank to the stern, a ladder down to the sand
sa=w(*(hullp(.10,1.)+V3(0,.05,-.10))); sb=V3(-3.12,PT-.045,2.62); L=np.linalg.norm(sb-sa)+.5; m=(sa+sb)/2+V3(0,.02,0); K.put(box(L,.04,.24,.006,(9,1,1)),M(m,look(sb-sa)),'wood',tint=(.95,.86,.76)); [K.put(box(.03,.022,.22,.003),M(sa+(sb-sa)*t_+V3(0,.052,0),look(sb-sa)),'wood',tint=(.8,.7,.6)) for t_ in np.linspace(.1,.95,8)]
gx,gz=-5.12,3.35; g0=gh(gx-.25,gz)
for dz in (-.17,.17): K.put(tube([(gx-.34,g0-.1,gz+dz),(gx-.02,PT+.25,gz+dz)],.024,7),None,'wood',tint=(.7,.62,.54),col=False)
for t_ in np.arange(.10,.92,.13): x=gx-.34+.32*t_; y=g0-.1+(PT+.35-g0)*t_; K.put(tube([(x,y,gz-.17),(x,y,gz+.17)],.014,6),None,'wood',tint=(.7,.62,.54),col=False)
K.scan('wooden_crate_01',M((-4.35,PT-.045,3.95),E(12)),1300,ROOT); K.scan('barrel_03',M((-3.45,PT-.045,3.95),E(12),.72),1100,ROOT); coil((-4.35,PT-.045,3.15),.20,12); fbox(-3.35,3.10,70,PT-.045,8,3); flt((-3.95,PT+.03,4.25)); flt((-3.98,PT+.02,4.08),.065,(1.1,.85,.12))
heap(3.0,2.15,gh(3.,2.15)-.01,.50,.22,9,(.20,.36,.46),30); flt((3.35,gh(3.35,2.3)+.06,2.3)); flt((2.75,gh(2.75,2.5)+.05,2.5),.08); flt((3.15,gh(3.1,1.7)+.07,1.72),.075,(1.1,.9,.5))
# lobster pots
def potl(x,z,yaw,seed,y=None,sc=1.):
    K.push(M((x,gh(x,z)+.02 if y is None else y,z),E(yaw,0,0),sc)); a=np.linspace(0,np.pi,9)
    for s in (-.30,-.10,.10,.30): K.put(tube(np.stack([np.full(9,s),.03+np.sin(a)*.27,np.cos(a)*.20],1),.011,5),None,'wood',tint=(.75,.62,.48),col=False)
    for b_ in np.linspace(0,np.pi,8): K.put(box(.68,.012,.034,.003),M((0,.03+math.sin(b_)*.285,math.cos(b_)*.215),rot((1,0,0),90-math.degrees(b_))),'wood',tint=(.85,.72,.58),col=False,vary=.1)
    K.put(box(.68,.03,.44,.004),M((0,.015,0)),'wood',tint=(.75,.65,.55)); G=np.stack([np.stack([np.full(14,s),.03+np.sin(np.linspace(0,np.pi,14))*.262,np.cos(np.linspace(0,np.pi,14))*.192],1) for s in np.linspace(-.33,.33,12)]); net(G,.0026,(.22,.34,.30)); K.put(lathe([(.21,-.33),(.29,-.2),(.29,.2),(.21,.33)],10),M((0,.10,0),rot((0,0,1),90)),'rope',chunk='solid') if False else K.put(box(.68,.30,.40,.10,(1,1,1)),M((0,.15,0)),'wood',chunk='solid'); K.pop()
potl(-1.55,-2.35,20,1); potl(-.85,-2.60,-14,2); potl(-1.22,-2.44,6,3,gh(-1.2,-2.45)+.32)
# upturned dinghy
K.push(M((1.75,gh(1.75,-2.75)-.02,-2.75),E(28,0,4))); u=np.linspace(0,1,20); bw=P_([(0,.44),(.45,.58),(.8,.42),(1,.03)])
def dn(u,v): a=v*np.pi/2; return np.stack([-1.15+2.35*u,.56*(np.cos(a)**.75)*(1-.25*(2*u-1)**2)+.03,bw(u)*np.sin(a)**.8],-1)
for sg in (-1,1):
    for s in range(6): v=np.linspace(s/6,(s+1)/6+.012,3); U,Vv=np.meshgrid(u,v,indexing='ij'); P=dn(U,np.minimum(Vv,1)); P=P+nrm(P-V3(0,.1,0)*1.-P*V3(1,0,0))*np.linspace(0,.016,3)[None,:,None]; P=P*V3(1,1,sg); K.put(sheet(P[:,::-1] if sg<0 else P,.018),None,'hull','wood',wear=lambda p:np.clip(.25+2.4*(f2(p,2.8,4,14)-.5),0,1),tint=lambda p,s=s:(V3(*CREAM) if s==5 else V3(.52,.62,.36))*(.8+.4*f2(p,2,2))[:,None],deg=50)
P=dn(u,np.zeros(20))+V3(0,.02,0); K.put(tube(P,.028,6),None,'wood',tint=(.8,.7,.6)); K.put(poly([(z,y) for y,z in ((.03,-.44),(.03,.44),(.34,.36),(.45,.14),(.45,-.14),(.34,-.36))],.03),M((-1.14,0,0),rot((0,1,0),90)),'hull','wood',wear=.4,tint=(.52,.62,.36)); K.pop()
K.put(tube([(.55,gh(.6,-3.4)+.04,-3.45),(2.7,gh(2.7,-3.5)+.05,-3.62)],.020,7),None,'wood',tint=(.95,.80,.62),col=False); K.put(box(.52,.014,.13,.006,(3,1,1)),M((.35,gh(.35,-3.42)+.03,-3.43),E(4)),'wood',tint=(.95,.80,.62),col=False)       # an oar
# rocks with weed
v_,_,_,_=scan('coast_rocks_01',2400,ROOT); print('rocks',v_.min(0).round(2),v_.max(0).round(2)); sr=1.9/np.ptp(v_[:,0]) if np.ptp(v_[:,0])>0 else 1
for x,z,yw,s,sy in ((4.35,1.15,20,1.0,1.),(-5.2,-1.6,140,1.25,1.1),(5.1,-3.6,250,.8,.9)): g=gh(x,z); K.scan('coast_rocks_01',M((x,g-.10-v_[:,1].min()*sr*s,z),E(yw),sr*s),2400,ROOT,tint=(.92,.86,.80),wear=0.)
# wrack line, shells, starfish, pebbles
q=np.random.default_rng(31); n=520; a=q.uniform(-7.4,7.4,n); s=3.25+.35*np.sin(a*.9)+q.normal(0,.16,n); X_=a*SD[2]+s*SD[0]; Z_=-a*SD[0]+s*SD[2]; ok=(np.abs(X_)<7.6)&(np.abs(Z_)<7.6); X_,Z_=X_[ok],Z_[ok]; P=np.c_[X_,ground(X_,Z_)+.012,Z_]; th=q.uniform(0,6.28,len(P)); weed(P,np.tile([0,1.,0],(len(P),1))+q.normal(0,.15,(len(P),3)),.20,77,w=.013,down=(1,0,.0)) if False else None
for g_ in range(6):
    m=(np.arange(len(P))%6)==g_; an_=g_*1.05; weed(P[m],np.tile([0,1.,0],(m.sum(),1)),.21,80+g_,w=.013,down=(math.cos(an_),0,math.sin(an_)))
n=150; X_=q.uniform(-6.5,6.5,n); Z_=q.uniform(-6.5,6.5,n); ok=~((np.abs(X_-.2)<3.6)&(np.abs(Z_)<1.25)); X_,Z_=X_[ok],Z_[ok]; n=len(X_); Ms=[M((x,gh(x,z)+.002,z),E(q.uniform(0,360),q.normal(0,14)),s) for x,z,s in zip(X_,Z_,q.uniform(.012,.032,n))]; a=np.linspace(0,np.pi,9); G=np.stack([np.stack([r_*np.cos(a)*(1+.0*r_),.42*np.sin(r_*2.6)*(1+.14*np.cos(a*8)),r_*np.sin(a)*1.05-.35],1) for r_ in np.linspace(.05,1,6)]); V,F,uv=sheet(G,.05); V,F,uv,i=many((V,F),Ms)[:4]; K.put((V,F),None,'stone',tint=(A([(1.15,1.05,.92),(1.1,.78,.62),(.72,.60,.58),(1.2,1.15,1.05)])[q.integers(0,4,n)])[i],col=False,deg=60,chunk='fine')
def star(x,z,s,c,yw): a=np.linspace(0,2*np.pi,31)[:-1]; r_=.34+.66*np.maximum(0,np.cos(a*2.5))**2.0*1.; r_=np.abs(np.cos(a*2.5))**1.3*.72+.28; V=np.r_[np.c_[np.cos(a)*r_,0*a,np.sin(a)*r_],np.c_[np.cos(a)*r_*.55,.13+0*a,np.sin(a)*r_*.55],[[0,.20,0]]]; j=np.arange(30); k=(j+1)%30; F=np.r_[np.c_[j,j+30,k],np.c_[k,j+30,k+30],np.c_[j+30,np.full(30,60),k+30]]; K.put((V*s,F),M((x,gh(x,z)+.004,z),E(yw)),'stone',tint=c,col=False,deg=60)
star(2.45,1.75,.085,(1.1,.42,.16),20); star(-2.35,-1.75,.07,(.95,.30,.25),50); star(4.05,.45,.08,(1.1,.55,.20),0); star(-.6,2.55,.075,(1.,.38,.2),70)
def crab(x,z,yw): 
    K.push(M((x,gh(x,z)+.035,z),E(yw),1.)); C=dict(tint=(.85,.26,.12),col=False); V,F,uv=lathe([(0,.022),(.03,.019),(.046,.006),(.040,-.010),(0,-.014)],12); K.put((V*V3(1.25,1,.9),F,uv),None,'wet',**C)
    for sg in (-1,1):
        for k in range(4): z_=-.026+.017*k; K.put(tube([(sg*.045,0,z_),(sg*.080,.020,z_*1.5),(sg*.108,-.032,z_*2.)],[.005,.004,.0018],5),None,'wet',**C)
        K.put(tube([(sg*.040,0,.030),(sg*.066,.008,.060),(sg*.046,.012,.086)],[.006,.007,.010],6),None,'wet',**C); K.put(tube([(sg*.046,.012,.086),(sg*.030,.016,.112)],[.013,.003],6),None,'wet',**C); K.put(tube([(sg*.012,.010,.036),(sg*.013,.026,.042)],[.002,.0035],5),None,'wet',tint=(.02,.02,.02),col=False)
    K.pop()
crab(3.55,-.95,130); crab(-3.85,1.35,-60); crab(.75,2.85,200)
# bottle with a letter
K.push(M((-2.95,gh(-2.95,-2.1)+.030,-2.1),E(35)@rot((0,0,1),84))); K.put(lathe([(0,0),(.036,0),(.038,.02),(.038,.15),(.030,.18),(.014,.21),(.013,.27),(.017,.272),(.017,.285),(.012,.287)],16),None,'paint',chunk='glass',tint=(.30,.75,.45),col=False,deg=60); K.put(tube([(0,.03,0),(0,.16,0)],.018,9),None,'rope',tint=(1.3,1.15,.85),col=False); K.put(tube([(0,.262,0),(0,.31,0)],.0125,8),None,'rope',tint=(.8,.55,.32),col=False); K.pop()
# marram grass on the dune side
q=np.random.default_rng(14); T=[]
for k in range(46):
    a=q.uniform(-7,7); s=-q.uniform(5.0,7.3)-.0*a; x,z=a*SD[2]+s*SD[0],-a*SD[0]+s*SD[2]
    if max(abs(x),abs(z))>7.8: continue
    n=int(q.integers(26,52)); T+=[(x+q.normal(0,.07),z+q.normal(0,.07),q.uniform(.28,.62)) for _ in range(n)]
T=A(T); n=len(T); k=5; t=np.linspace(0,1,k); a=q.uniform(0,6.28,n); bend=q.uniform(.15,.75,n); D=np.c_[np.cos(a),0*a,np.sin(a)]; D=D*.8+V3(.35,0,-.15); C=np.c_[T[:,0],ground(T[:,0],T[:,1])-.02,T[:,1]][:,None]+D[:,None]*(bend*T[:,2])[:,None,None]*(t**2)[None,:,None]+V3(0,1,0)*(T[:,2][:,None]*(t-.25*bend[:,None]*t**2))[...,None]; s=np.stack([-D[:,2],0*a,D[:,0]],1); W_=(.0042*(1-t*.92))[None,:,None]*nrm(s)[:,None]; V=np.stack([C-W_,C+W_],2).reshape(-1,3); b=np.arange(k-1)*2; f=np.r_[np.c_[b,b+1,b+2],np.c_[b+1,b+3,b+2]]; F=(f[None]+np.arange(n)[:,None,None]*2*k).reshape(-1,3); m=len(V); c=np.repeat(A([(.34,.38,.14),(.52,.48,.22),(.66,.55,.30)])[q.integers(0,3,n)]*q.uniform(.7,1.2,(n,1)),2*k,0); N=np.repeat(nrm(D*.4+V3(0,1,0)),2*k,0); K.put((np.r_[V,V],np.r_[F,F[:,::-1]+m]),None,'leaf',tint=np.r_[c,c],N=np.r_[N,N],col=False,chunk='fine',wear=1.); print('grass blades',n)

# ================================================================ out on the water
far=dict(chunk='far',col=False)
def smack(x,z,yw,s,c):
    K.push(M((x,SEA-.12,z),E(yw,0,2),s)); 
    for sg in (-1,1): U,Vv=np.meshgrid(np.linspace(0,1,12),np.linspace(.35,1,4),indexing='ij'); P=hullp(U,Vv)*V3(1,1,sg)-V3(0,.55,0); K.put(sheet(P if sg<0 else P[:,::-1]),None,'paint',tint=c,**far)
    K.put(box(4.6,.05,1.9,.01),M((0,.45,0)),'wood',**far); K.put(box(1.4,1.3,1.2,.03),M((-1.6,1.1,0)),'hull',tint=(.80,.70,.56),**far); K.put(box(1.7,.09,1.5,.02),M((-1.6,1.80,0)),'paint',tint=c,**far); [K.put(box(.34,.36,.02,.005),M((-1.6+dx,1.36,sz*.61)),'paint',tint=(1.3,.80,.34) if dx>0 else (.06,.08,.10),glow=1.2 if dx>0 else 0.,**far) for dx in (-.34,.34) for sz in (-1,1)]; [K.put(box(.02,.36,.40,.005),M((-.89,1.36,dz)),'paint',tint=(1.3,.80,.34),glow=1.2,**far) for dz in (-.28,.28)]; K.put(tube([(-2.1,1.8,.3),(-2.1,2.5,.3)],.07,6),None,'rust',**far); heapy=[K.put(box(.5,.25,.36,.03),M((x_,.62,z_)),'wood',**far) for x_,z_ in ((1.7,.3),(2.2,-.2),(.1,.4))]; K.put(tube([(.8,.4,0),(.8,4.6,0)],.06,5),None,'wood',**far); K.put(tube([(.8,1.9,0),(-2.8,2.8,0)],.045,5),None,'wood',**far); K.put(tube([(3.6,1.3,0),(.8,4.5,0)],.015,3),None,'rope',**far); K.put(tube([(-2.8,2.8,0),(.8,4.5,0)],.015,3),None,'rope',**far); K.put(lathe([(0,.10),(.10,0),(0,-.10)],6),M((.8,4.7,0)),'leaf',tint=(1.5,.9,.4),glow=3.,**far); K.pop()
smack(9.5,30,160,1.3,(.52,.14,.10)); smack(24,38,20,1.5,(.10,.22,.20)); smack(-12,46,200,1.6,(.20,.28,.40))
K.scan('ocean_buoy',M((8.2,SEA+.05,13.5),E(20,6,4),.95),1500,ROOT,**({'chunk':'far','col':False}))
LH=V3(-46,3.2,8.); K.push(M(LH)); K.put(lathe([(1.25-.43*k/26,9.5*k/26) for k in range(27)]+[(1.1,9.6),(1.1,9.9),(.70,9.95),(.70,11.2),(.95,11.25),(.0,12.4)],18),None,'paint',tint=lambda p:np.where((np.floor(p[:,1]/2.2)%2>0)[:,None]&(p[:,1]<9.6)[:,None],V3(.72,.14,.10),V3(1.1,1.05,.98)),**far); K.put(lathe([(.72,10.0),(.72,11.15)],14),None,'leaf',tint=(1.5,1.1,.6),glow=3.,**far); K.put(box(4.,2.4,3.,.05),M((3.2,1.0,0)),'paint',tint=(1.05,1.,.9),**far); K.put(poly([(-2.3,0),(2.3,0),(0,1.3)],3.3),M((3.2,2.2,0)),'rust',tint=(1.1,.8,.7),**far); K.pop(); a=np.linspace(-1,1,17); X_,Z_=np.meshgrid(a*22,a*11,indexing='ij'); Y_=4.6*np.maximum(0,1-(X_/22)**2-(Z_/11)**2)**.6*(.75+.5*vnoise(np.stack([X_*.3,0*X_,Z_*.3],-1).reshape(-1,3)).reshape(X_.shape))-1.2; K.put(sheet(np.stack([X_+LH[0],Y_,Z_+LH[2]],-1)),None,'stone',tint=(.52,.46,.34),deg=70,**far)

K.ex['smoke']=[[round(float(v),3) for v in w(-2.36,WT+.74,.30)]+[.55]]
K.ex['starts']=[[3.6,0,-1.9,-60],[-3.2,0,-1.5,60],[2.6,0,2.9,-150],[-1.9,0,2.3,110]]
bw_=lambda *p:[round(float(v),3) for v in w(*p)]
K.ex['ghosts']=[bw_(-1.6,WT+.165,-.1)+[.3],bw_(-1.3,WT+.15,.35)+[1.2],[a0,3.08,b0,.6],[a3,2.38,b3,2.],[PILE[4][0]+.05,1.78,PILE[4][1]+.04,1.],[PILE[6][0]+.06,1.98,PILE[6][1]-.05,2.5]]
print('parts',len(K.P),flush=True); K.bounce((WX[0]-.02,wy-.06,-WZ-.02),(WX[1]+.02,WT+.05,WZ+.02),.12,INV); K.bounce((-1.7,FL-.08,-.80),(1.9,wy-.05,.80),.075,INV); K.light(ground=ground,rays=128); [p.update(ao=p['ao']**.72) for p in K.P]; K.walk(6.4,5.4,ground=ground,seats=24)
K.clay=[(.62,.62,.60),(.48,.38,.30),(.62,.55,.42),(.40,.17,.07),(.62,.62,.60),(.5,.45,.4),(.55,.55,.55),(.4,.42,.45),(.6,.6,.6),(.6,.57,.52)]
K.save(OUT)
