"""Second generation of the cat sculpt. Proportions are measured from photographs of standing house cats:
trunk depth half the height at the withers, head with cheeks .40 of it, eyes .43 of the head width apart, forearm a third of the head.
The surface is the dense undercoat, not the bare skin: guard hairs only finish it."""
import math, numpy as np
from scipy.ndimage import gaussian_filter
from scipy.interpolate import PchipInterpolator

def V(*a): return np.array(a, np.float64)
def rot(ax,deg):
    a=math.radians(deg);c,s=math.cos(a),math.sin(a)
    return {'x':np.array([[1,0,0],[0,c,-s],[0,s,c]]),'y':np.array([[c,0,s],[0,1,0],[-s,0,c]]),'z':np.array([[c,-s,0],[s,c,0],[0,0,1]])}[ax]

def joints(B):
    l=B['leg'];bl=B['bodyLen'];w=B['bodyW']**.6;hs=B['headS'];up=(l-1)*.150
    b=lambda x,y,z:V(x,y+up,z*bl); J={}
    J['hips']=b(0,.207,-.138); J['spine1']=b(0,.213,-.090); J['spine2']=b(0,.215,-.040); J['spine3']=b(0,.213,.010); J['chest']=b(0,.207,.058)
    J['neck1']=b(0,.217,.095); J['neck2']=b(0,.237,.112)+V(0,.006,.0)*(B['neckL']-1)*4
    J['head']=J['neck2']+V(0,.018,.012); J['_hc']=J['head']+V(0,.0195,.032)*(hs/1.5)**.9; c=.01*hs; hc=J['_hc']
    J['jaw']=hc+V(0,-1.3,.6)*c; J['jaw_e']=hc+V(0,-2.0,2.8)*c; J['head_e']=hc+V(0,0,3.6)*c
    J['scap']=b(.026*w,.238,.052); J['shoulder']=b(.035*w,.172,.108); J['elbow']=V(.0385*w,.119*l,.060*bl); J['wrist']=V(.0365*w,.035*l,.078*bl); J['ftoe']=V(.0370*w,.012,.094*bl); J['ftoe_e']=J['ftoe']+V(0,-.002,.017)
    J['hip']=b(.033*w,.194,-.128); J['knee']=V(.0455*w,.124*l,-.084*bl); J['hock']=V(.0400*w,.0675*l,-.162*bl); J['htoe']=V(.0400*w,.012,-.134*bl); J['htoe_e']=J['htoe']+V(0,-.002,.017)
    t0=b(0,.219,-.172);L=.285*B['tail']
    for i in range(11): u=i/10; J[f'tail{i}']=t0+V(0,-.030*math.sin(u*1.5),-L*u*.985)
    return J

def frame(B,J): return J['_hc'],.01*B['headS'],2.35+1.85*B['muzzle'],B['drop']

def torso(F,B,J):
    w=B['bodyW'];bl=B['bodyLen'];up=(B['leg']-1)*.150;be=B['belly']
    T=np.array([ # z, top, bottom, half width
     [-.188,.216,.202,.005],[-.181,.230,.176,.022],[-.163,.2395,.156,.0385],[-.132,.2445,.150,.0480],[-.095,.2465,.142,.0512],[-.055,.2455,.130,.0528],[-.010,.2430,.121,.0540],
     [.030,.2425,.1160,.0532],[.064,.2455,.1140,.0498],[.088,.2440,.1200,.0430],[.105,.2360,.1310,.0360],[.117,.2230,.1500,.0245],[.124,.2050,.1760,.0060]])
    if B.get('one'): T[:,2]+=(.006+.009*np.clip((T[:,0]+.03)/.06,0,1))*(T[:,0]<.11)*(T[:,0]>-.17)
    if B.get('lean'): T[:,2]+=np.interp(T[:,0],[-.16,-.12,-.085,-.045,-.01,.03,.08,.11],[.004,.024,.040,.036,.027,.022,.024,.016]); T[:,1]-=np.interp(T[:,0],[-.13,-.08,-.03,.03,.07],[0,.003,.004,.004,0])
    z=T[:,0]*bl;g=np.exp(-((T[:,0]+.02)/.07)**2)*(be-1)*.05;yt=PchipInterpolator(z,T[:,1]+up);yb=PchipInterpolator(z,T[:,2]+up-g);hw=PchipInterpolator(z,T[:,3]*w)
    sl,X,Y,Z=F.box(V(0,.2+up,z[0]),V(0,.2+up,z[-1]),.130)
    zz=np.clip(Z,z[0],z[-1]);a=hw(zz);t,b=yt(zz),yb(zz);yc=b+(t-b)*.46;h=np.where(Y>yc,t-yc,yc-b);y=Y-yc
    q=(np.abs(X/a)**2.15+np.abs(y/h)**2.15)**(1/2.15);d=(q-1)*np.minimum(a,h);ez=np.abs(Z-zz);d=np.where(ez>0,np.sqrt(np.maximum(d,0)**2+ez**2),d)
    F.add(sl,d.astype(np.float32),.012)

def limbs(F,B,J):
    t=B['legT'];w=B['bodyW'];s,e,wr,ft=J['shoulder'],J['elbow'],J['wrist'],J['ftoe']
    F.ell((J['scap']+s)/2+V(-.001,-.004,-.006),(.0185*w,.046,.032),.030,rot('x',-24))                 # shoulder blade under loose skin
    F.chain([s+V(-.006,.006,-.014),(s+e)/2+V(-.002,.0,-.002),e+V(-.0008,.0,.0),e*.5+wr*.5+V(0,0,.001),wr,ft+V(0,.004,-.006)],np.array([.0300,.0268,.0222,.0180,.0152,.0150])*t,.024)
    F.ell(e+V(0,.006,-.012),(.0090*t,.013,.011),.018)                                                   # elbow
    paw(F,ft,t,1.0)
    hi,k,h,ht=J['hip'],J['knee'],J['hock'],J['htoe']
    F.chain([hi+V(-.004,.004,-.002),(hi+k)/2+V(.004,.001,.003),k+V(.001,.005,-.003)],np.array([.0440,.0430,.0325])*t**.6,.030,flat=.80*w**.5)
    F.ell((hi+k)/2+V(-.002,-.010,-.028),(.0225*w**.5,.048,.037),.028,rot('x',-22))                      # back of the thigh
    F.chain([k+V(-.002,.008,-.008),k*.55+h*.45+V(0,.000,-.001),h+V(0,.001,.001),(h+ht)/2+V(0,0,.0),ht+V(0,.004,-.008)],np.array([.0310,.0215,.0134,.0128,.0138])*t,.020)
    F.ell(h+V(0,.004,-.005),(.0088*t,.0110,.0090),.012)                                                 # point of the hock
    paw(F,ht,t,.95)

def limbs1(F,B,J):
    """one-piece cat: every leg grows out of the body, the skin runs over the joint in one long curve"""
    t=B['legT'];w=B['bodyW'];s,e,wr,ft=J['shoulder'],J['elbow'],J['wrist'],J['ftoe']
    g=.72 if B.get('lean') else 1.; F.ell((J['scap']+s)/2+V(-.004,-.006*g,-.004),(.0200*w*g,.052*g,.036*g),.050*g,rot('x',-24))
    F.chain([s+V(-.012,.012,-.016),(s+e)/2+V(-.005,.006,-.004),e+V(-.0010,.002,.0),e*.5+wr*.5+V(0,0,.001),wr+V(0,.001,0),ft+V(0,.005,-.006)],np.array([.0360*g,.0325*g,.0262*g**.5,.0214,.0176,.0164])*t,.052*g)
    paw1(F,ft,t,1.0)
    hi,k,h,ht=J['hip'],J['knee'],J['hock'],J['htoe']
    F.chain([hi+V(-.008,.006,-.002),(hi+k)/2+V(-.002,.004,.001),k+V(-.004,.006,-.006)],np.array([.0450,.0450*g**.7,.0360*g])*t**.6*g**.5,.056*g,flat=.74*w**.5)
    F.ell((hi+k)/2+V(-.006,-.008+.004*(g<1),-.026),(.0250*w**.5*g,.052*g**.6,.040*g**.6),.050*g,rot('x',-22))
    F.chain([k+V(-.004,.010,-.012),k*.55+h*.45+V(0,.002,.001),h+V(0,.002,.002),(h+ht)/2+V(0,.001,.001),ht+V(0,.005,-.008)],np.array([.0350*g,.0262,.0176,.0158,.0158])*t,.044*g)
    paw1(F,ht,t,.96)
def paw1(F,c,t,s):
    F.ell(c+V(0,.0030,-.004),(.0186*t*s,.0132,.0200),.012)
    for dx,dz in TOES: F.ell(c+V(dx*.92*t*s,-.0018,dz),(.0068*t*s,.0092,.0112),.0042)
    F.ell(c+V(0,-.0090,-.002),(.0088*t*s,.0028,.0072),.0018)
    for dx,dz in TOES: F.ell(c+V(dx*.95*t*s,-.0098,dz+.004),(.0036,.0020,.0048),.0012)
def neck1(F,B,J):
    o,c,zt,md=frame(B,J);nk=B['neck'];P=lambda x,y,z:o+V(x,y,z)*c
    F.cone(J['chest']+V(0,-.012,-.010),J['neck1']+V(0,-.006,.002),.0495*nk,.0475*nk,.060)
    F.cone(J['neck1']+V(0,-.010,.0),P(0,-.35,-.45),.0470*nk,.0385*nk,.050)
    F.cone(J['neck1']+V(0,-.034,.002),P(0,-1.20,.35),.0420*nk,.0320*nk,.060)

TOES=((-.0128,.0060),(-.0046,.0118),(.0046,.0118),(.0128,.0060))
def paw(F,c,t,s):
    F.ell(c+V(0,.0020,-.003),(.0176*t*s,.0118,.0178),.007)
    for dx,dz in TOES: F.ell(c+V(dx*t*s,-.0030,dz),(.0058*t*s,.0082,.0112),.0022)
    F.ell(c+V(0,-.0090,-.002),(.0088*t*s,.0028,.0072),.0018)
    for dx,dz in TOES: F.ell(c+V(dx*.95*t*s,-.0098,dz+.004),(.0036,.0020,.0048),.0012)

EARP=[.76]       # how pointed the ear is: less is rounder
SMILE=[.21,.20]     # how deep the line hangs under the pad, how far its corner turns up; set per breed
def lip(ax,z,zt,md):
    """height of the lip line, head units: down from the philtrum, round under the whisker pad, up towards the corner"""
    return -.84-md-SMILE[0]*np.sin(np.clip(ax/.60,0,1)*np.pi*.5)+SMILE[1]*np.clip((ax-.60)/.60,0,1)**1.4

def neck(F,B,J):
    o,c,zt,md=frame(B,J);nk=B['neck'];P=lambda x,y,z:o+V(x,y,z)*c
    # neck: short, it runs from the nape straight into the shoulders
    F.cone(J['neck1']+V(0,-.012,-.012),J['neck2']+V(0,.0,.002),.0415*nk,.0345*nk,.040)
    F.cone(J['neck1']+V(0,-.026,.004),P(0,-1.30,.05),.0310*nk,.0300*nk,.044)
    F.cone(J['neck2'],P(0,.2,-1.0),.0330*nk,.0320*nk,.024)

def head(F,B,J):
    o,c,zt,md=frame(B,J);W=B['headW'];mw=B['muzW'];ck=B['cheek'];br=B['brow']
    P=lambda x,y,z:o+V(x,y,z)*c
    R=lambda x,y,z:V(x,y,z)*c
    # skull
    F.ell(P(0,.35,-.35),R(2.46*W,2.18,2.60),.012)
    F.ell(P(0,.86+br,.88),R(2.02*W,1.36,1.40),.014)                                     # forehead
    F.ell(P(1.66*W,-.84,.02),R(1.42*ck,1.46*ck,1.70),.018,rot('y',-10))                 # jowls
    F.cone(P(1.55*W,-.25,1.10),P(1.75*W,-.65,.30),.90*c,1.0*c,.012)                       # cheekbone
    if B.get('flat'): return flat(F,B,J,P,R)
    bw=B.get('bridge',1.); ch=B.get('chin',1.)
    # muzzle
    F.cone(P(0,1.05,1.50),P(0,.02-md,zt-.46),.74*c*bw,.50*c*bw**.5,.011)                 # bridge
    F.cone(P(0,-.55,1.55),P(0,-.62-md,zt-1.02),1.42*c,.80*c*mw,.016)
    F.ell(P(.55*mw,-.56-md,zt-.66),R(.62*mw,.52,.72),.0075,rot('y',-14))                  # whisker pads
    F.cone(P(0,-1.55,.4),P(0,-1.10-md,zt-1.60),1.05*c,.40*c*mw*ch,.014)
    F.cone(P(1.25*W,-1.55,.4),P(.40,-1.06-md,zt-1.50),.74*c,.42*c,.014)                   # jaw
    F.ell(P(0,-1.02-md,zt-1.10),R(.35*mw*ch,.28*ch,.42),.0070)                          # chin
    F.ell(P(0,.02-md,zt-.10),R(.40*mw**.5,.25,.32),.0036)                                 # nose leather
    F.ell(P(.24,-.06-md,zt-.05),R(.15,.14,.18),.0018)
    # eyes: a full globe with soft lids round it
    e=eye(B,J); F.ell(e['c']+e['f']*e['r']*1.12,V(1.30,1.14,.95)*e['r'],.0190,sub=True)              # orbit
    F.ell(e['c'],V(1,1,1)*e['r']*1.105,.0095)
    F.cone(e['c']+V(-.55*e['r'],1.06*e['r'],.18*e['r']),e['c']+V(.75*e['r'],1.02*e['r'],-.22*e['r']),.34*c,.30*c,.012)      # brow
    F.cone(P(0,1.0,1.85),P(0,-.25-md*.3,zt-.95),.66*c*bw*min(1,W)**2.4,.56*c*bw*min(1,W)**2.4,.012)                          # the bridge stays broad between the eyes
    ear(F,B,J); mouth(F,B,J)

def flat(F,B,J,P,R):
    """the face of an exotic: the nose is a button between the eyes under a deep stop, the pads and the chin stand as far forward as it does"""
    o,c,zt,md=frame(B,J);W=B['headW'];mw=B['muzW'];e=eye(B,J)
    F.ell(P(1.45*W,-1.30,1.10),R(1.25,1.0,1.15),.016)                                    # full cheeks under the eyes
    F.cone(P(0,-1.0,1.0),P(0,-.85-md,zt-1.15),1.55*c,1.05*c,.016)
    F.ell(e['c']+e['f']*e['r']*1.15,V(1.16,1.02,.80)*e['r'],.0130,sub=True); F.ell(e['c'],V(1,1,1)*e['r']*1.105,.0080)      # shallow sockets, big round globes
    F.cone(e['c']+V(-.60*e['r'],1.02*e['r'],.10*e['r']),e['c']+V(.75*e['r'],.98*e['r'],-.25*e['r']),.36*c,.32*c,.010)
    F.cone(P(0,.9,1.75),P(0,.05-md,zt-.72),.62*c,.42*c,.010)                             # short bridge
    F.ell(P(.60*mw,-.60-md,zt-.68),R(.68*mw,.56,.80),.0042,rot('y',-16))                 # pads, wide and puffy, hanging at the corners
    F.ell(P(.88*mw,-1.02-md,zt-1.02),R(.50*mw,.52,.72),.0046,rot('y',-22))
    F.ell(P(0,-1.24-md,zt-.90),R(.42*mw,.40,.68),.0050)                                 # a strong chin
    F.cone(P(1.15*W,-1.9,.6),P(.30,-1.22-md,zt-1.45),.80*c,.50*c,.012)
    F.ell(P(0,.40-md,zt+.12),R(.66,.20,.50),.0055,sub=True)                              # the stop
    F.ell(P(0,.02-md,zt-.12),R(.44,.24,.34),.0036); F.ell(P(.24,-.05-md,zt-.05),R(.15,.13,.18),.0018)
    ear(F,B,J); mouth(F,B,J)

def mouth(F,B,J):
    o,c,zt,md=frame(B,J);mw=B['muzW'];P=lambda x,y,z:o+V(x,y,z)*c;R=lambda x,y,z:V(x,y,z)*c
    # mouth: a fine line with a turned up corner
    sl,X,Y,Z=F.box(P(0,-.95-md,zt-1.0),P(1.5,-.95-md,zt),.012); x=X/c; z=(Z-o[2])/c; y=(Y-o[1])/c
    d=np.maximum(np.maximum(np.abs(y-lip(x,z,zt,md))*c-.00038,(x-1.06*mw*B.get('half',1.))*c),(zt-1.9-z)*c); F.sub(sl,d,.0010)
    sl,X,Y,Z=F.box(P(0,-.6-md,zt),P(0,-.6-md,zt),.012); y=(Y-o[1])/c; z=(Z-o[2])/c
    d=np.maximum(np.maximum(np.sqrt(X**2+((z-zt+.20)*c)**2)-.0016,(y+.16+md)*c),(-.86-md-y)*c); F.sub(sl,d,.0028)
    F.ell(P(.21,-.05-md,zt+.13),R(.10,.07,.16),.0006,sub=True)
    # the lids stay closed here: the shader opens them along an exact curve (eyeGap in src/fur.js)

def eye(B,J):
    o,c,zt,md=frame(B,J);W=B['headW'];r=.92*c*B['eye'];a=math.radians(17);f=V(math.sin(a),.06,math.cos(a));f/=np.linalg.norm(f);s=np.cross(V(0,1,0),f);s/=np.linalg.norm(s);u=np.cross(f,s)
    p=o+V(1.42*W**.8*B.get('eyeX',1.),.30+B.get('eyeY',0),2.20)*c-f*r*.86
    return dict(c=p,r=r,f=f,M=np.array([s,u,f]))

def ear_frame(B,J):
    o,c,_,_=frame(B,J);W=B['headW'];s=B['ear'];ou=B['earOut']
    ex=B.get('earX',1.)*1.66*W; base=o+V(ex,1.44,-.50)*c; tip=o+V(ex+1.10*B.get('earT',1.)+.9*ou,1.44+2.80*s-.5*ou,-.80+B.get('earF',0))*c
    a=tip-base;L=np.linalg.norm(a);a/=L;f=V(.42+.3*ou,0,1.);f-=a*(f@a);f/=np.linalg.norm(f);sd=np.cross(a,f)
    return base,a,f,sd,L,c
def ear_wd(B,c): return 1.50*c*B['ear']**.6*B['earW']
def ear_w(t,wd): return .0012+wd*np.clip(1.010-t,.0004,None)**EARP[0]*(1+.52*np.clip(t,0,1)-.06*np.clip(t,0,1)**2)*(1-5.5*np.clip(-t,0,1)**1.5)          # soft sides, rounded tip, the root narrows into the skull
def ear_cup(x,z,t,w,wd,L):
    """distances to the outer and the inner wall of the ear"""
    bow=-.10*wd*(1-np.clip(t,0,1)); tk=np.maximum(w*.66,.0019); o=(np.sqrt((x/w)**2+((z-bow)/tk)**2)-1)*np.minimum(w*.60,tk); wi=np.maximum(w-np.maximum(.08*w,.0014),1e-4); i=(np.sqrt((x/wi)**2+((z-bow-w*.26-np.maximum(.0016-.15*w,0))/(wi*.82))**2)-1)*wi*.68; return o,i
def ear(F,B,J):
    base,a,f,sd,L,c=ear_frame(B,J);wd=ear_wd(B,c); sl,X,Y,Z=F.box(base,base+a*L,wd*2.0); D=np.stack([X,Y,Z],-1)-base
    t=(D@a)/L;x=D@sd;z=D@f;tt=np.clip(t,-.30,1);w=ear_w(tt,wd);o,i=ear_cup(x,z,tt,w,wd,L)
    o=np.maximum(np.maximum(o,(t-1.0)*L),(-.30-t)*L); fl=.04+.34*(x/wd)**2; e=(fl-t)*L*.8; k=.006; h=np.maximum(k-np.abs(i-e),0)/k; i=np.maximum(np.maximum(i,e)+h*h*k*.25,(t-.97)*L)     # the cup has a floor above the skull
    F.add(sl,o.astype(np.float32),.0125); F.sub(sl,i.astype(np.float32),.0036)

def tail(F,B,J):
    r=PchipInterpolator([0,.10,.35,.75,.95,1.0],np.array([.0190,.0150,.0132,.0116,.0086,.0058])*B['tailT'])
    F.chain([J[f'tail{i}'] for i in range(11)],[float(r(i/10)) for i in range(11)],.022,sub=3)

def build(F,B,J):
    if B.get('one'): return build1(F,B,J)
    F.mg=.042; torso(F,B,J); limbs(F,B,J); neck(F,B,J); tail(F,B,J)
    y=F.ax[1][None,:,None]; w=np.clip((y-.036)/.014,0,1); F.d=(F.d*(1-w)+gaussian_filter(F.d,.0036/F.h)*w).astype(np.float32)   # skin over muscle: no seams between the volumes
    head(F,B,J)

def build1(F,B,J):
    th=.74 if B.get('lean') else 1.; lo=(1-th)*.030
    F.mg=.060; torso(F,B,J); F.chain([J['hips']+V(0,-.004+lo,.02),J['spine1']+V(0,lo,0),J['spine2']+V(0,lo,0),J['spine3']+V(0,-.004+lo*.6,0)],np.array([.045,.047*th**.6,.047*th**.6,.046])*th**.5,.050*th); F.cone(J['spine1']+V(.013*th,-.014+lo,0),J['spine3']+V(.010*th,-.014,0),.047*th**1.3,.044*th,.050*th); limbs1(F,B,J); neck1(F,B,J); tail(F,B,J)
    y=F.ax[1][None,:,None]; sm=lambda r:(lambda h:np.concatenate([h[3:0:-1],h],0))(gaussian_filter(F.d[3:],r/F.h,mode=('mirror','nearest','nearest'))); a=sm(.0034); b=sm(.0085); ss=lambda lo,hi,x:np.clip((x-lo)/(hi-lo),0,1); w=ss(.030,.046,y); v=ss(.062,.115,y); Z=F.ax[2][None,None,:]; v=v*ss(J['tail1'][2]-.01,J['tail0'][2]+.02,Z)
    F.d=(F.d*(1-w)+(a*(1-v)+b*v)*w).astype(np.float32); lean(F,B,J) if B.get('lean') else None; F.ks=B['headS']/1.80; head(F,B,J); F.ks=1.

def lean(F,B,J):
    """a cat that has missed too many dinners: hollow flanks, hip bones and shoulder blades under the skin, a spine one can count"""
    w=B['bodyW'];bl=B['bodyLen'];up=(B['leg']-1)*.150;b=lambda x,y,z:V(x,y+up,z*bl); mg,F.mg=F.mg,.010
    F.ell(b(.078*w,.186,-.074),(.0230,.034,.026),.050,rot('x',-14),sub=True)                             # the flank falls in between the last rib and the thigh
    F.ell(b(.052*w,.212,.092),(.0110,.026,.012),.022,sub=True)                                           # behind the collar
    F.cone(b(.018*w,.2420,-.116),b(.040*w,.2310,-.110),.0080,.0080,.010)                                 # hip bone
    F.cone(b(.017*w,.2480,.050),b(.036*w,.2260,.068),.0075,.0090,.010)                                   # top of the shoulder blade
    F.chain([b(0,.2385,-.150),b(0,.2420,-.095),b(0,.2415,-.040),b(0,.2385,.015),b(0,.2395,.060)],[.0060,.0072,.0074,.0074,.0060],.012)      # spine
    F.mg=mg

# ---- skin: a leg pulls only what lies close to its own bone, the belly and the flank hang on the spine
REACH=dict(scap=(.030,.056),humer=(.024,.044),radius=(.019,.032),mcarp=(.018,.030),ftoe=(.022,.035),femur=(.046,.078),tibia=(.024,.042),mtars=(.017,.029),htoe=(.022,.035))
LOW=[0.]   # short legs: the belly hangs this much lower
def trunk(co): t=np.clip((co[:,1]-.078-LOW[0])/.024,0,1); return t*t*(3-2*t)      # 0 on the free legs, 1 on the body
def midline(co,bi,n):
    """no leg reaches across the middle of the belly or the chest, the lower leg does not even come near"""
    ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); M=np.ones((len(co),n))
    for s,sg in (('L',1),('R',-1)):
        for k in REACH: lo=k not in('scap','humer','femur'); M[:,bi[k+s]]=ss(.007 if lo else .001,.019 if lo else .015,co[:,0]*sg)
    return 1+(M-1)*trunk(co)[:,None]
def limit(Wt,co,H,T,bi,segd,hm):
    ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); W=Wt.copy()
    for s,sg in (('L',1),('R',-1)):
        for k,(a,b) in REACH.items():
            i=bi[k+s]; W[:,i]*=ss(b,a,segd(co,H[i],T[i]))
    sp=[bi[k] for k in ('hips','spine1','spine2','spine3','chest','neck1')]; D=np.stack([segd(co*V(0,0,1),H[i]*V(0,0,1),T[i]*V(0,0,1)) for i in sp],1); G=np.exp(-(D/.022)**2)+1e-9; G/=G.sum(1,keepdims=True)
    for s in 'LR': e=H[bi['radius'+s]]; W[:,bi['radius'+s]]*=ss(.012,-.008,co[:,1]-e[1])                    # the forearm starts at the elbow: the chest beside it stays put
    W*=midline(co,bi,W.shape[1]); lost=np.maximum(1-W.sum(1),0)*(1-hm)*trunk(co); W[:,sp]+=lost[:,None]*G; W+=(W.sum(1,keepdims=True)<1e-5)*Wt; W/=W.sum(1,keepdims=True)
    t0,t1=H[bi['tail0']],T[bi['tail9']]; u=(t0[2]-co[:,2])/(t0[2]-t1[2])*10; k=ss(.1,.9,u)*ss(.14,.17,co[:,1])*(1-hm); R=np.zeros_like(W)                 # the tail: each ring between its two neighbours
    for i in range(10): h=1-np.abs(np.clip(u,.5,9.5)-i-.5); R[:,bi[f'tail{i}']]=np.clip(h,0,1)
    return W*(1-k)[:,None]+R/np.maximum(R.sum(1,keepdims=True),1e-6)*k[:,None]

# ---- coat: length, direction and how flat it lies
def groom(co,nr,q,J,B,hm,mask,Wt,bi,ed):
    f=COATS[B['coat']]; ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); mix=lambda a,b,w:a*(1-w)+b*w
    y,z=co[:,1],co[:,2]; bl=B['bodyLen']; up=(B['leg']-1)*.150; W=lambda *n:sum(Wt[:,bi[k+s]] for k in n for s in 'LR'); body=1-hm
    lw=np.clip(W('radius','mcarp','ftoe','mtars','htoe')+.6*W('tibia')+.35*W('humer'),0,1); tw=np.clip(sum(Wt[:,bi[f'tail{i}']] for i in range(10)),0,1); tu=np.clip((J['tail0'][2]-z)/(.285*B['tail']),0,1)
    L=np.full(len(co),float(f['body'])); L=mix(L,f['belly'],ss(-.2,-.85,nr[:,1])*ss(.095,.13,y-up)*body); chest=ss(.060*bl,.110*bl,z)*ss(.45,-.25,nr[:,1])*body; L=mix(L,f['chest'],chest)
    if 'ruff' in f: L=mix(L,f['ruff'],ss(.075*bl,.115*bl,z)*ss(.85,.1,nr[:,1])*(1-chest)*body)      # the mane goes all round the neck
    L=mix(L,f['leg'],lw*ss(.135,.100,y)); L=mix(L,f['breech'],np.clip(ss(-.115*bl,-.165*bl,z)*W('femur')*ss(.2,-.5,nr[:,2]),0,1)); L=mix(L,f['paw'],ss(.038,.020,y)); L=mix(L,f['tail'],tw*ss(0,.2,tu)); L*=1-.25*ss(.90,1,tu)*tw
    zt=2.35+1.85*B['muzzle']; nz=np.array([0,-.05-B['drop'],zt]); dn=np.linalg.norm((q-nz)/np.array([1.,1.,1.15]),axis=1)
    hl=mix(f['nose'],f['face'],ss(.5,2.6,dn)); hl=mix(hl,f['crown'],ss(2.6,4.6,dn)*ss(-.6,.6,q[:,1])); hl=mix(hl,f['cheek'],ss(1.3,2.7,np.abs(q[:,0]))*ss(.4,-.8,q[:,1])*ss(1.9,.2,q[:,2])); hl=mix(hl,f['cheek'],ss(-1.7,-2.6,q[:,1])*ss(1.6,.0,q[:,2]))
    ew=np.clip(Wt[:,bi['earL']]+Wt[:,bi['earR']],0,1); hl=mix(hl,f['ear'],ss(.15,.7,ew)); L=mix(L,hl,hm); L[(mask==1)|(mask==2)|(mask==4)]=0; L[mask==3]*=.6
    # direction: back along the body, down the legs, away from the nose over the face
    d=np.zeros_like(co); d[:,2]=-1; d[:,1]=-.42*ss(.5,-.5,nr[:,1])-.12
    fz=(np.maximum(ss(.10,.75,nr[:,2]),ss(.45,.95,-nr[:,2])*(1-tw)))[:,None]; v=np.zeros_like(co); v[:,1]=-1; v[:,2]=-.15; d=d*(1-fz)+v*fz
    l=np.zeros_like(co); l[:,1]=-1; l[:,2]=-.22; d=d*(1-lw)[:,None]+l*lw[:,None]
    toe=ss(.030,.016,y)[:,None]; v=np.zeros_like(co); v[:,2]=1; v[:,1]=-.45; d=d*(1-toe)+v*toe
    rd=q-np.array([0,-.05-B['drop']+.35,zt+.9]); rd/=np.linalg.norm(rd,axis=1,keepdims=True); rd[:,1]-=.55*ss(-.8,-2.2,q[:,1]); d=d*(1-hm)[:,None]+rd*hm[:,None]
    e=np.zeros_like(co); e[:,1]=1; e[:,0]=np.sign(co[:,0])*.35; d=d*(1-ew)[:,None]+e*ew[:,None]
    tang=lambda d:(lambda t:t/(np.linalg.norm(t,axis=1,keepdims=True)+1e-6))(d-nr*(d*nr).sum(1,keepdims=True)); d=tang(d); N=len(co); deg=np.maximum(np.bincount(ed.ravel(),minlength=N),1)[:,None]
    for _ in range(14): S=np.zeros_like(d); np.add.at(S,ed[:,0],d[ed[:,1]]); np.add.at(S,ed[:,1],d[ed[:,0]]); d=tang(d*.4+S/deg*.6)
    for _ in range(5): S=np.zeros(N); np.add.at(S,ed[:,0],L[ed[:,1]]); np.add.at(S,ed[:,1],L[ed[:,0]]); L=np.where((mask==0)&(L>0),L*.5+S/deg[:,0]*.5,L)
    lay=np.full(N,f['lay']); lay=mix(lay,.95,hm*ss(3.8,2.2,dn)); lay=mix(lay,f['lay']-.10,np.clip(chest+hm*ss(1.3,2.7,np.abs(q[:,0]))*ss(.4,-.8,q[:,1]),0,1)); lay=mix(lay,f.get('tl',.72),tw); lay=np.where((tw>.5)&(tu>.96)&(nr[:,2]<-.6),.10,lay); lay=mix(lay,.88,lw)
    return L/1000,d,lay
COATS={ # millimetres
 'short': dict(body=12,belly=16,chest=16,leg=7.5,breech=15,paw=2.6,nose=2.0,face=5.2,crown=6.5,cheek=13.5,ear=2.2,tail=10.5,lay=.84),
 'sleek': dict(body=8.5,belly=10,chest=10.5,leg=5.0,breech=8,paw=2.2,nose=1.8,face=3.6,crown=4.6,cheek=6.0,ear=1.3,tail=7.0,lay=.89),
 'plush': dict(body=14,belly=16,chest=17,leg=7.0,breech=12,paw=2.6,nose=2.3,face=6.2,crown=7.5,cheek=16,ear=2.0,tail=12,lay=.62),
 'teddy': dict(body=17,belly=19,chest=21,leg=8.5,breech=15,paw=3.0,nose=2.0,face=6.6,crown=8.5,cheek=18,ear=2.4,tail=19,lay=.58),
 'velvet':dict(body=13,belly=15,chest=16,leg=7.0,breech=12,paw=2.6,nose=2.2,face=5.8,crown=7.0,cheek=14.5,ear=2.0,tail=12,lay=.66),
 'scruff':dict(body=9,belly=9,chest=10,leg=5.4,breech=9,paw=2.4,nose=1.9,face=4.4,crown=6.0,cheek=12.5,ear=1.5,tail=8.5,lay=.74),
 'satin': dict(body=9.5,belly=11.5,chest=12.5,leg=6.2,breech=9.5,paw=2.8,nose=2.0,face=4.4,crown=5.4,cheek=9.0,ear=1.9,tail=11,lay=.84),
 'semi':  dict(body=27,belly=38,chest=44,ruff=38,leg=11,breech=42,paw=5.0,nose=2.3,face=6.4,crown=9.0,cheek=26,ear=3.0,tail=40,lay=.76,tl=.42),
 'long':  dict(body=34,belly=50,chest=56,ruff=46,leg=14,breech=52,paw=6.5,nose=2.4,face=7.0,crown=11,cheek=32,ear=3.4,tail=58,lay=.78)}
