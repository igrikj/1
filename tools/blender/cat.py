"""Builds one cat breed: anatomical SDF -> mesh -> decimate -> armature + heat weights -> JSON.
usage: python cat.py <breed> <out_dir> [voxel_mm]"""
import sys, json, math, numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates
from skimage import measure
sys.path.insert(0,__file__.rsplit('/',1)[0]); import sculpt as S2   # breeds marked v2 are sculpted there

BREEDS = {
 'ginger':  dict(v2=1,coat='short',drop=.85,scale=1.0,bodyW=.80,bodyLen=1.0,belly=1.0,leg=1.0,legT=.93,headS=1.77,headW=1.0,cheek=1.0,muzzle=.58,muzW=1.0,ear=1.0,earOut=.10,earW=1.0,tail=1.0,tailT=1.0,neck=1.0,neckL=1.0,eye=.87,top=.74,brow=.0),
 'siamese': dict(v2=1,coat='sleek',drop=.90,scale=.98,bodyW=.71,bodyLen=1.05,belly=.90,leg=1.09,legT=.83,headS=1.62,headW=.92,cheek=.84,muzzle=.78,muzW=.88,ear=1.30,earOut=.50,earW=1.20,tail=1.14,tailT=.78,neck=.84,neckL=1.5,eye=.86,top=.74,brow=.04),
 'coon':    dict(v2=1,coat='long',drop=.98,scale=1.13,bodyW=.86,bodyLen=1.10,belly=1.0,leg=1.05,legT=1.08,headS=1.70,headW=.97,cheek=.95,muzzle=.82,muzW=1.20,ear=1.30,earOut=.02,earW=1.10,tail=1.18,tailT=.95,neck=1.05,neckL=1.2,eye=.82,top=.74,brow=.10),
 'british': dict(v2=1,coat='plush',drop=.74,scale=1.04,bodyW=1.08,bodyLen=.94,belly=1.45,leg=.90,legT=1.20,headS=1.86,headW=1.07,cheek=1.27,muzzle=.46,muzW=1.16,ear=.92,earOut=.44,earW=1.06,tail=.84,tailT=1.45,neck=1.26,neckL=.6,eye=.90,top=.74,brow=-.06),
}

def V(*a): return np.array(a, np.float64)

class Field:
    """Half-space (x>=0) signed distance grid with local smooth blending."""
    def __init__(s, lo, hi, h):
        s.lo=np.array(lo); s.h=h; s.n=np.ceil((np.array(hi)-s.lo)/h).astype(int)+1
        s.d=np.full(s.n, .05, np.float32); s.mg=0.   # mg: extra reach, so that a later wide blend finds true distances here
        s.ax=[(s.lo[i]+np.arange(s.n[i])*h).astype(np.float32) for i in range(3)]
    def box(s, a, b, m):
        i0=np.clip(np.floor((np.minimum(a,b)-m-s.lo)/s.h).astype(int),0,s.n-1); i1=np.clip(np.ceil((np.maximum(a,b)+m-s.lo)/s.h).astype(int)+1,1,s.n)
        sl=tuple(slice(i0[k],i1[k]) for k in range(3))
        X,Y,Z=np.meshgrid(*[s.ax[k][sl[k]] for k in range(3)],indexing='ij')
        return sl,X,Y,Z
    def add(s, sl, d, k):
        a=s.d[sl]
        if k<=0: s.d[sl]=np.minimum(a,d); return
        h=np.maximum(k-np.abs(a-d),0)/k; s.d[sl]=(np.minimum(a,d)-h*h*k*.25).astype(np.float32)
    def sub(s, sl, d, k):
        a=s.d[sl]; d=-d
        h=np.maximum(k-np.abs(a-d),0)/max(k,1e-9); s.d[sl]=(np.maximum(a,d)+h*h*k*.25).astype(np.float32)
    def cone(s, a, b, ra, rb, k, flat=None):
        a=V(*a);b=V(*b);sl,X,Y,Z=s.box(a,b,max(ra,rb)*1.5+k+.004+s.mg)
        ab=b-a;L2=ab@ab
        t=np.clip(((X-a[0])*ab[0]+(Y-a[1])*ab[1]+(Z-a[2])*ab[2])/L2,0,1)
        dx,dy,dz=X-(a[0]+t*ab[0]),Y-(a[1]+t*ab[1]),Z-(a[2]+t*ab[2])
        if flat: dx=dx/flat
        r=np.sqrt(dx*dx+dy*dy+dz*dz)-(ra+(rb-ra)*(t*t*(3-2*t)*.5+t*.5)); s.add(sl,r,k)
    def ell(s, c, r, k, R=None, sub=False):
        c=V(*c);r=V(*r);m=r.max()+k+.004+(k*4 if sub else s.mg);sl,X,Y,Z=s.box(c,c,m)
        P=np.stack([X-c[0],Y-c[1],Z-c[2]],-1)
        if R is not None: P=P@R
        q=P/r; k0=np.sqrt((q*q).sum(-1)); k1=np.sqrt(((P/(r*r))**2).sum(-1))+1e-9; d=k0*(k0-1)/k1
        (s.sub if sub else s.add)(sl,d,k)

    def chain(s, pts, rad, k, flat=None, sub=4):
        """one smooth tube through several joints: no swelling where the pieces meet"""
        P=np.array(pts,float);n=len(P);u=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))];from_=np.linspace(0,u[-1],(n-1)*sub+1)
        from scipy.interpolate import CubicSpline
        Q=np.stack([PchipInterpolator(u,P[:,i])(from_)*.5+CubicSpline(u,P[:,i],bc_type='natural')(from_)*.5 for i in range(3)],1) if n>2 else np.stack([np.interp(from_,u,P[:,i]) for i in range(3)],1)
        R=PchipInterpolator(u,rad)(from_); m=max(rad)*1.3+k+.004+s.mg; sl,X,Y,Z=s.box(Q.min(0),Q.max(0),m); D=np.full(X.shape,9.,np.float32)
        ax=[X[:,0,0],Y[0,:,0],Z[0,0,:]]
        for i in range(len(Q)-1):
            a,ab=Q[i],Q[i+1]-Q[i]; lo,hi=np.minimum(a,Q[i+1])-m,np.maximum(a,Q[i+1])+m; w=tuple(slice(*np.searchsorted(ax[j],(lo[j],hi[j]))) for j in range(3)); x,y,z=X[w],Y[w],Z[w]
            t=np.clip(((x-a[0])*ab[0]+(y-a[1])*ab[1]+(z-a[2])*ab[2])/(ab@ab),0,1);dx,dy,dz=x-(a[0]+t*ab[0]),y-(a[1]+t*ab[1]),z-(a[2]+t*ab[2])
            if flat: dx=dx/flat
            D[w]=np.minimum(D[w],np.sqrt(dx*dx+dy*dy+dz*dz)-(R[i]+(R[i+1]-R[i])*t))
        s.add(sl,D.astype(np.float32),k)

def rot(ax,deg):
    a=math.radians(deg);c,s=math.cos(a),math.sin(a)
    return {'x':np.array([[1,0,0],[0,c,-s],[0,s,c]]),'y':np.array([[c,0,s],[0,1,0],[-s,0,c]]),'z':np.array([[c,-s,0],[s,c,0],[0,0,1]])}[ax]

def joints(B):
    """Skeleton joint positions (metres, before breed scale). y up, z forward, x left."""
    l=B['leg'];bl=B['bodyLen'];w=B['bodyW'];hs=B['headS']
    up=(l-1)*.165                       # longer legs lift the trunk
    def b(x,y,z): return V(x,y+up,z*bl)
    J={}
    J['hips']=b(0,.212,-.150)
    J['spine1']=b(0,.219,-.095); J['spine2']=b(0,.221,-.040); J['spine3']=b(0,.219,.015); J['chest']=b(0,.214,.065)
    J['neck1']=b(0,.222,.122); J['neck2']=b(0,.250,.150)+V(0,.006,.002)*(1/B['neck']-1)*3.5
    J['head']=J['neck2']+V(0,.026,.022)*hs**.5
    hc=J['head']+V(0,.014,.026)*hs**.9; J['_hc']=hc
    c=.01*hs
    J['jaw']=hc+V(0,-.9,.9)*c; J['jaw_e']=hc+V(0,-1.4,3.6*B['muzzle'])*c
    J['head_e']=hc+V(0,.0,4.6*B['muzzle'])*c
    sx=.036*w**.6
    J['scap']=b(sx*.72,.246,.072); J['shoulder']=b(sx*1.02,.176,.130)
    J['elbow']=V(sx*1.12,.121*l,.076*bl); J['wrist']=V(sx*1.02,.034*l,.100*bl); J['ftoe']=V(sx*1.02,.012,.120*bl); J['ftoe_e']=J['ftoe']+V(0,-.002,.016)
    hx=.036*w**.6
    J['hip']=b(hx*.95,.196,-.136); J['knee']=V(hx*1.32,.124*l,-.088*bl); J['hock']=V(hx*1.12,.064*l,-.168*bl)
    J['htoe']=V(hx*1.12,.013,-.140*bl); J['htoe_e']=J['htoe']+V(0,-.002,.018)
    t0=b(0,.216,-.186);n=10;L=.30*B['tail']
    for i in range(n+1):
        u=i/n; J[f'tail{i}']=t0+V(0,-.034*math.sin(u*1.5),-L*u*.985)
    return J

def torso(F,B,J):
    w=B['bodyW'];bl=B['bodyLen'];up=(B['leg']-1)*.165;be=B['belly']
    T=np.array([ # z, yc, halfW, halfH
     [-.196,.208,.006,.006],[-.186,.206,.022,.024],[-.165,.202,.035,.038],[-.135,.200,.0415,.044],[-.095,.200,.0405,.0425],[-.050,.196,.0405,.0445],
     [-.005,.191,.042,.048],[.040,.188,.044,.051],[.080,.189,.044,.052],[.112,.194,.041,.049],[.138,.201,.034,.041],[.158,.208,.022,.027],[.170,.211,.006,.006]])
    z=T[:,0]*bl;yc=PchipInterpolator(z,T[:,1]+up);hw=PchipInterpolator(z,T[:,2]*w);bb=1+(be-1)*np.exp(-((T[:,0]+.02)/.07)**2);hh=PchipInterpolator(z,T[:,3]*bb*(w**.4))
    sl,X,Y,Z=F.box(V(0,.2+up,z[0]),V(0,.2+up,z[-1]),.075)
    zz=np.clip(Z,z[0],z[-1]);a=hw(zz);h=hh(zz);y=Y-yc(zz)
    y=np.where(y<0,y*(1-.10*np.clip(-y/h,0,1)),y)  # slightly fuller keel
    q=np.sqrt((X/a)**2+(y/h)**2);d=(q-1)*np.minimum(a,h);ez=np.maximum(np.abs(Z-zz),0);d=np.where(ez>0,np.sqrt(np.maximum(d,0)**2+ez**2),d)
    F.add(sl,d.astype(np.float32),.012)

def limbs(F,B,J):
    t=B['legT'];w=B['bodyW']
    s,e,wr,ft=J['shoulder'],J['elbow'],J['wrist'],J['ftoe']
    F.ell((J['scap']+J['shoulder'])/2+V(-.002,-.004,-.008),(.0155*w,.045,.031),.022,rot('x',-24))
    F.cone(s+V(-.004,.0,-.006),e+V(-.002,.004,.0),.0275*t**.7,.0185*t,.020)
    F.ell(s*.45+e*.55+V(0,.010,-.012),(.013*t,.030,.017),.014,rot('x',-35))      # triceps
    F.cone(e+V(0,0,-.002),e*.45+wr*.55,.0175*t,.0128*t,.010); F.cone(e*.45+wr*.55,wr,.0128*t,.0104*t,.008)
    F.ell(e+V(0,.003,-.009),(.008*t,.009,.009),.010)                                  # olecranon
    F.cone(wr,ft+V(0,.001,-.004),.0108*t,.0108*t,.007)
    F.ell(wr+V(0,-.004,-.008),(.0045,.005,.005),.005)                                 # carpal pad
    paw(F,ft,t,1.0)
    hi,k,h,ht=J['hip'],J['knee'],J['hock'],J['htoe']
    F.cone(hi+V(-.004,.004,.004),k+V(-.004,.004,-.006),.036*t**.5,.0235*t**.7,.026,flat=.78*w**.5)
    F.ell((hi+k)/2+V(-.001,-.002,-.022),(.0175*w**.5,.047,.034),.024,rot('x',-20))    # hamstrings
    F.cone(k+V(0,-.002,-.002),k*.55+h*.45,.0205*t**.8,.0135*t,.014); F.cone(k*.55+h*.45,h,.0135*t,.0088*t,.010)
    F.cone(h+V(0,.004,-.004),k*.6+h*.4+V(0,-.006,-.016),.0052,.0065,.007)            # achilles
    F.cone(h,ht+V(0,.002,-.006),.0098*t,.0098*t,.007); paw(F,ht,t,.95)

def paw(F,c,t,s):
    g=.0064*t*s
    F.ell(c+V(0,.0015,-.002),(.0128*t*s,.0086*t**.7,.0140),.005)
    for dx,dz in((-.0112,.0035),(-.0040,.0098),(.0040,.0098),(.0112,.0035)):
        F.ell(c+V(dx*t*s,-.0016,dz+.0055),(g*.84,g*1.0,.0102),.0014)
    F.ell(c+V(0,-.0090,-.002),(.0082*t*s,.0028,.0070),.0018)                          # main pad
    for dx,dz in((-.0105,.004),(-.0037,.0095),(.0037,.0095),(.0105,.004)): F.ell(c+V(dx*t*s,-.0084,dz+.0070),(.0031,.0022,.0045),.0012)

def head_frame(B,J): return J['_hc'], .01*B['headS']

def lip(ax,z,zt,md):
    """height of the lip line, head units: a short drop from the philtrum, then almost level towards the corner"""
    return -.90-md-.20*np.clip(ax/.50,0,1)**1.4+.07*np.clip((ax-.50)/1.0,0,1)-.04*(zt-z)

def head(F,B,J):
    o,c=head_frame(B,J);W=B['headW'];M=B['muzzle'];mw=B['muzW'];ck=B['cheek'];ey=B['eye'];br=B['brow']
    P=lambda x,y,z:o+V(x,y,z)*c
    R=lambda x,y,z:V(x,y,z)*c
    F.cone(J['neck1']+V(0,-.004,-.012),J['neck2']+V(0,.002,.006),.0360*B['neck'],.030*B['neck'],.055)
    F.cone(J['neck1']+V(0,-.018,.016),J['neck2']+V(0,-.008,.008),.022*B['neck'],.022*B['neck'],.045)               # throat: one long line from chin to chest
    F.cone(J['neck2']+V(0,.002,.0),J['head']+V(0,.004,.012),.0295*B['neck'],.0265*B['neck'],.02)
    nk=B['neck']; F.cone(P(1.10*W,-1.05,-.9),J['neck1']*V(0,1,1)+V(.0085*nk,-.002,.004),1.62*c*ck**.35*nk**.3,.0290*nk,.022)   # side of the neck: runs straight out of the jowl, no groove behind the cheek
    F.ell(P(0,.35,-.25),R(2.86*W,2.60,3.05),.010)
    F.ell(P(0,1.05+br,1.15),R(1.95*W,1.45,1.5),.012)
    F.ell(P(1.62*W,-.75,.55),R(1.32*ck,1.42*ck,1.75),.012,rot('y',-14))
    F.cone(P(.95*W,.15,2.0),P(1.45*W,-.35,1.2),.78*c,.8*c,.010)                       # zygomatic
    zt=2.35+1.85*M; md=B.get('drop',.66)                                              # nose this far below the skull axis
    F.cone(P(0,1.18,1.95),P(0,.18-md,zt-.16),.80*c,.42*c,.008)
    F.cone(P(0,-.15,1.9),P(0,-.36-md,zt-.66),1.22*c,.74*c*mw,.009)
    F.ell(P(.56*mw,-.60-md,zt-.50),R(.74*mw,.56,.78),.0046,rot('y',-18))                  # whisker pad
    F.cone(P(.0,-1.00,.7),P(0,-1.16-md,zt-1.45),1.30*c,.66*c*mw,.010)
    F.ell(P(0,-1.17-md,zt-.98),R(.54*mw,.40,.60),.004)                                   # chin
    F.ell(P(0,.04-md,zt+.12),R(.42*mw**.5,.25,.25),.0026)                                 # nose leather
    F.ell(P(.22,-.06-md,zt+.15),R(.15,.13,.18),.0016)
    # eyes
    e=eye(B,J); F.ell(e['c'],V(1,1,1)*e['r']*1.15,.0070)
    F.ell(e['c']+e['f']*e['r']*.1+V(0,.95*c,0),R(.95,.34*B.get('ridge',.75),.70*B.get('ridge',.75)),.008,rot('y',16))       # brow ridge
    # ears
    ear(F,B,J)
    # mouth slit
    sl,X,Y,Z=F.box(P(0,-.95-md,zt-1.2),P(1.6,-.95-md,zt),.012)
    x=X/c; z=(Z-o[2])/c; y=(Y-o[1])/c
    ym=lip(x,z,zt,md)
    d=np.maximum(np.maximum(np.abs(y-ym)*c-.00030,(z*0+x-1.30*mw)*c),(zt-2.35-z)*c); F.sub(sl,d,.0004)
    sl,X,Y,Z=F.box(P(0,-.6-md,zt),P(0,-.6-md,zt),.012); y=(Y-o[1])/c; z=(Z-o[2])/c        # philtrum
    d=np.maximum(np.maximum(np.sqrt(X**2+((z-zt-.0)*c)**2)-.00070,(y+.12+md)*c),(-.92-md-y)*c); F.sub(sl,d,.0008)
    F.ell(P(.20,-.04-md,zt+.37),R(.10,.07,.16),.0005,sub=True)                           # nostril
    # eyeball cavity then almond opening
    F.ell(e['c'],V(1,1,1)*e['r']*1.045,.0002,sub=True)
    sl,X,Y,Z=F.box(e['c']+e['f']*e['r'],e['c']+e['f']*e['r'],e['r']*1.3)
    D=np.stack([X-e['c'][0],Y-e['c'][1],Z-e['c'][2]],-1)@e['M'].T; ff=np.maximum(D[...,2],1e-5)
    u,v=D[...,0]/ff,D[...,1]/ff; u2=np.clip(np.abs(u)/.98,0,1)
    top=B['top']*(1-u2**2.3)**.8; bot=-.66*(1-u2**2.0)**.9; tilt=.17*u
    d=np.maximum(np.maximum((v-tilt-top),(bot+tilt-v)),np.abs(u)-.98)*ff*.75; d=np.where(D[...,2]<.35*e['r'],np.maximum(d,.35*e['r']-D[...,2]),d); F.sub(sl,d,.0007)

def eye(B,J):
    if B.get('v2'): return S2.eye(B,J)
    o,c=head_frame(B,J);W=B['headW'];r=1.13*c*B['eye'];p=o+V(1.10*W**.8,.62+B.get('eyeY',0),1.36+.25*(B['muzzle']-1))*c
    f=V(math.sin(math.radians(19)),.07,math.cos(math.radians(19)));f/=np.linalg.norm(f);u=V(0,1,0);s=np.cross(u,f);s/=np.linalg.norm(s);u=np.cross(f,s)
    p=p+f*(1-B['eye'])*1.13*c*.80   # a smaller eye still sits at the surface
    return dict(c=p,r=r,f=f,M=np.array([s,u,f]))

def ear_frame(B,J):
    if B.get('v2'): return S2.ear_frame(B,J)
    o,c=head_frame(B,J);W=B['headW'];s=B['ear'];ou=B['earOut']
    base=o+V(1.72*W+.10*ou,1.55-.25*ou,-.55)*c; tip=o+V((1.72+.95+.75*ou)*W,1.55+3.45*s-.55*ou,-.80)*c
    a=tip-base;L=np.linalg.norm(a);a/=L;f=V(.50+.2*ou,0,1.);f-=a*(f@a);f/=np.linalg.norm(f);sd=np.cross(a,f)
    return base,a,f,sd,L,c

def ear(F,B,J):
    base,a,f,sd,L,c=ear_frame(B,J);wd=1.86*c*B['ear']**.75*B['earW']
    sl,X,Y,Z=F.box(base,base+a*L,wd*1.3); D=np.stack([X,Y,Z],-1)-base
    t=(D@a)/L;x=D@sd;z=D@f;tt=np.clip(t,-.25,1);w=wd*np.sqrt(np.clip(1.03-tt,0.0008,None))*np.clip(1.03-tt*.98,0,1.2)**.42*np.clip(.52+tt*2.1,.12,1)
    bow=-.12*wd*(1-np.clip(tt,0,1))
    outer=(np.sqrt((x/w)**2+((z-bow)/(w*.70))**2)-1)*w*.62; outer=np.maximum(outer,(t-1.0)*L);outer=np.maximum(outer,(-.25-t)*L)
    wi=w*.945; inner=(np.sqrt((x/wi)**2+((z-bow-w*.27)/(wi*.88))**2)-1)*wi*.7; inner=np.maximum(inner,(-.02-t)*L-.0)
    F.add(sl,outer.astype(np.float32),.0055); F.sub(sl,inner.astype(np.float32),.0010)

def tail(F,B,J):
    r=PchipInterpolator([0,.08,.3,.7,.95,1.0],np.array([.0155,.0115,.0090,.0072,.0055,.0045])*B['tailT'])
    for i in range(10): F.cone(J[f'tail{i}'],J[f'tail{i+1}'],float(r(i/10)),float(r((i+1)/10)),.0008 if i else .018)

def build_field(B,vox):
    if B.get('v2'):
        J=S2.joints(B); w=B['bodyW']; F=Field((-3*vox,-.004,J['tail10'][2]-.016),(.094*w**.5,J['_hc'][1]+.100,J['_hc'][2]+.082),vox); S2.build(F,B,J); return F,J
    J=joints(B); zmax=J['_hc'][2]+.062; zmin=J['tail10'][2]-.012; ymax=J['_hc'][1]+.075
    F=Field((-3*vox,-.004,zmin),(.075*B['bodyW'],ymax,zmax),vox)
    torso(F,B,J); limbs(F,B,J); tail(F,B,J); head(F,B,J)
    return F,J

BONES=[('hips',None,'hips','spine1'),('spine1','hips','spine1','spine2'),('spine2','spine1','spine2','spine3'),('spine3','spine2','spine3','chest'),('chest','spine3','chest','neck1'),
 ('neck1','chest','neck1','neck2'),('neck2','neck1','neck2','head'),('head','neck2','head','head_e'),('jaw','head','jaw','jaw_e')]
for i in range(10): BONES.append((f'tail{i}','hips' if i==0 else f'tail{i-1}',f'tail{i}',f'tail{i+1}'))
for s in 'LR':
    BONES+= [('scap'+s,'chest','scap','shoulder'),('humer'+s,'scap'+s,'shoulder','elbow'),('radius'+s,'humer'+s,'elbow','wrist'),('mcarp'+s,'radius'+s,'wrist','ftoe'),('ftoe'+s,'mcarp'+s,'ftoe','ftoe_e'),
             ('femur'+s,'hips','hip','knee'),('tibia'+s,'femur'+s,'knee','hock'),('mtars'+s,'tibia'+s,'hock','htoe'),('htoe'+s,'mtars'+s,'htoe','htoe_e'),('ear'+s,'head','earb','eart')]

def main():
    import bpy, os
    breed,out=sys.argv[1],sys.argv[2]; vox=(float(sys.argv[3]) if len(sys.argv)>3 else 1.0)/1000
    B=BREEDS[breed]; v2=B.get('v2'); F,J=build_field(B,vox)
    if v2: globals()['lip']=S2.lip
    d=F.d
    # mirror x: weld on the plane by building the full field instead
    k=int(round((0-F.lo[0])/vox)); half=d[k:]; full=np.concatenate([half[:0:-1],half],0)
    v,f,n,_=measure.marching_cubes(full,0.0,spacing=(vox,)*3); v=v+V(-(half.shape[0]-1)*vox,F.lo[1],F.lo[2])
    comps=measure.label(full<0); keep=comps[tuple((np.array([half.shape[0]-1,(J['chest'][1]-F.lo[1])/vox,(J['chest'][2]-F.lo[2])/vox])).astype(int))]
    voids=measure.label(full>=0).max(); print(breed,'verts',len(v),'comps',comps.max(),'voids',voids,flush=True)
    base,a,fdir,sd,L,c=ear_frame(B,J); J['earb']=base+a*L*.05; J['eart']=base+a*L
    E=eye(B,J)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me=bpy.data.meshes.new('cat'); me.from_pydata(v.tolist(),[],f.tolist()); ob=bpy.data.objects.new('cat',me); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active=ob; ob.select_set(True)
    # keep only the largest shell
    if comps.max()>1 or voids>1: bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
    objs=sorted([o for o in bpy.context.scene.objects if o.type=='MESH'],key=lambda o:-len(o.data.vertices)); ob=objs[0]
    for o in objs[1:]: bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob
    me=ob.data; co=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3)
    hc=J['_hc']; face=np.clip(1-np.linalg.norm((co-(hc+V(0,0,.022)))/V(.05,.05,.045),axis=1)*.8,0,1)
    pawm=np.clip(1-(co[:,1]-.016)/.012,0,1)
    De=np.c_[np.abs(co[:,0]),co[:,1:]]-base; te=(De@a)/L; earm=np.clip((te+.1)/.2,0,1)*np.clip(1-np.linalg.norm(De-np.outer(De@a,a),axis=1)/(2.3*c),0,1)**.5
    vg=ob.vertex_groups.new(name='dec'); qm=(co-hc)/(.01*B['headS']); zm=2.35+1.85*B['muzzle']; mth=np.clip(1.6-np.abs(qm[:,1]-lip(np.abs(qm[:,0]),qm[:,2],zm,B.get('drop',.66)))/.35,0,1)*(qm[:,2]>zm-2.7)*(np.abs(qm[:,0])<1.7*B['muzW']); nkm=np.clip(1.5-np.hypot((qm[:,2]+2.2)/2.4,(qm[:,1]+1.2)/3.0),0,1); w=np.clip(1-(face*1.0+pawm*.55+earm*.8+mth+nkm*.42),.0,1)
    for q in range(0,21): 
        idx=np.where(np.round(w*20)==q)[0].tolist()
        if idx: vg.add(idx,q/20,'REPLACE')
    # bone heat is solved on a plain copy of the surface and carried over: the solver gives up on the whole cat at one bad edge
    px=ob.copy(); px.data=ob.data.copy(); bpy.context.collection.objects.link(px); px.vertex_groups.clear(); pm=px.modifiers.new('d','DECIMATE'); pm.ratio=16000/len(px.data.polygons)
    bpy.ops.object.select_all(action='DESELECT'); px.select_set(True); bpy.context.view_layer.objects.active=px; bpy.ops.object.modifier_apply(modifier='d')
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob
    sm=ob.modifiers.new('s','SMOOTH'); sm.factor=.4; sm.iterations=2
    m=ob.modifiers.new('d','DECIMATE'); m.ratio=20500/len(me.polygons); m.vertex_group='dec'; m.vertex_group_factor=1.1; m.use_symmetry=True; m.symmetry_axis='X'
    for md in ('s','d'): bpy.ops.object.modifier_apply(modifier=md)
    me=ob.data
    import bmesh
    for lim in (.024,.013):   # flat parts come out as long slivers that crumple when the skin bends: cut them
        bm=bmesh.new(); bm.from_mesh(me); le=[e for e in bm.edges if e.calc_length()>lim]
        bmesh.ops.subdivide_edges(bm,edges=le,cuts=1,use_grid_fill=False); bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3],quad_method='SHORT_EDGE',ngon_method='BEAUTY'); bm.to_mesh(me); bm.free()
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.symmetrize(bm,input=bm.verts[:]+bm.edges[:]+bm.faces[:],direction='X',dist=.00008); bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3]); bm.to_mesh(me); bm.free()   # one half is the mirror of the other
    # collapsing edges leaves a few points off the surface: pull strays back to their neighbours, then everything onto the field
    N=len(me.vertices); co=np.empty(N*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); org=V(-(half.shape[0]-1)*vox,F.lo[1],F.lo[2]); smp=lambda a,p:map_coordinates(a,((p-org)/vox).T,order=1,mode='nearest')
    ed=np.empty(len(me.edges)*2,int); me.edges.foreach_get('vertices',ed); ed=ed.reshape(-1,2); G=np.gradient(full,vox)
    for _ in range(12):
        q0=(co-hc)/(.01*B['headS']); zt0=2.35+1.85*B['muzzle']; md0=B.get('drop',.66); slit=(np.abs(q0[:,1]-lip(np.abs(q0[:,0]),q0[:,2],zt0,md0))<.30)&(np.abs(q0[:,0])<1.6*B['muzW'])&(q0[:,2]>zt0-2.7); slit|=(np.abs(q0[:,0])<.14)&(q0[:,2]>zt0-.7)&(np.abs(q0[:,1]+.5+md0)<.6); slit&=np.abs(smp(full,co))<.0030
        off=(np.abs(smp(full,co))>.0016)&~slit
        if not off.any(): break
        S=np.zeros((N,3)); C=np.zeros(N); np.add.at(S,ed[:,0],co[ed[:,1]]); np.add.at(S,ed[:,1],co[ed[:,0]]); np.add.at(C,ed.ravel(),1); co[off]=(S/C[:,None])[off]
    print(breed,'strays left',int(off.sum()))
    for _ in range(3):
        g=np.stack([smp(x,co) for x in G],1); l=np.linalg.norm(g,axis=1,keepdims=True)+1e-9; co-=np.clip(smp(full,co)[:,None]/l,-.0005,.0005)*g/l*np.clip(l,0,1)*(~slit)[:,None]
    # a few triangles come out of the collapse turned over: relax their corners along the surface until every one faces outwards
    fa=np.empty(len(me.polygons)*3,int); me.polygons.foreach_get('vertices',fa); fa=fa.reshape(-1,3)
    def facing():
        fn=np.cross(co[fa[:,1]]-co[fa[:,0]],co[fa[:,2]]-co[fa[:,0]]); m=co[fa].mean(1); g=np.stack([smp(x,m) for x in G],1); return (fn*g).sum(1)/(np.linalg.norm(fn,axis=1)*np.linalg.norm(g,axis=1)+1e-15)
    De=np.c_[np.abs(co[:,0]),co[:,1:]]-base; te=(De@a)/L; thin=slit|((te>.03)&(np.linalg.norm(De-np.outer(De@a,a),axis=1)<2.4*c)); deg_=np.bincount(ed.ravel(),minlength=N)[:,None]; t0=facing(); hist=[]; best=(1e9,co)
    for it in range(60):
        bad=facing()<.45; hist.append(int((bad&~thin[fa].any(1)).sum())); best=(hist[-1],co.copy()) if hist[-1]<best[0] else best; act=np.zeros(N); act[fa[bad].ravel()]=1
        S=np.zeros((N,3)); np.add.at(S,ed[:,0],co[ed[:,1]]); np.add.at(S,ed[:,1],co[ed[:,0]]); lap=S/deg_-co; A_=np.zeros(N); np.maximum.at(A_,ed[:,0],act[ed[:,1]]); np.maximum.at(A_,ed[:,1],act[ed[:,0]]); k=np.maximum(act*.7,A_*.35)
        if it<4: k=np.maximum(k,.25)
        g=np.stack([smp(x,co) for x in G],1); gl=np.linalg.norm(g,axis=1,keepdims=True)+1e-9; un=g/gl; lap-=un*(lap*un).sum(1,keepdims=True); co+=lap*(k*~thin)[:,None]
        for _ in range(2):
            g=np.stack([smp(x,co) for x in G],1); l=np.linalg.norm(g,axis=1,keepdims=True)+1e-9; co-=np.clip(smp(full,co)[:,None]/l,-.0008,.0008)*g/l*np.clip(l,0,1)*(~thin)[:,None]
        if it>4 and hist[-1]==0: break
    co=best[1]
    print(breed,'turned triangles',int((t0<.2).sum()),'->',int((facing()<.2).sum()),'in thin parts',int(((facing()<.2)&thin[fa].any(1)).sum()),'history',hist[::6])
    me.vertices.foreach_set('co',co.ravel()); me.update()
    # armature + automatic (bone heat) weights
    ad=bpy.data.armatures.new('rig'); ao=bpy.data.objects.new('rig',ad); bpy.context.collection.objects.link(ao)
    bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT'); eb={}
    def pos(n,s): p=J[n].copy(); p[0]*=(-1 if s=='R' else 1); return p
    info=[]
    for name,par,h,t in BONES:
        s=name[-1] if name[-1] in 'LR' and name[:-1] in('scap','humer','radius','mcarp','ftoe','femur','tibia','mtars','htoe','ear') else 'L'
        b=ad.edit_bones.new(name); b.head=pos(h,s); b.tail=pos(t,s); eb[name]=b
        if par: b.parent=eb[par]
        info.append(dict(n=name,p=[x[0] for x in BONES].index(par) if par else -1,h=[round(float(x),5) for x in pos(h,s)*B['scale']],t=[round(float(x),5) for x in pos(t,s)*B['scale']]))
    bpy.ops.object.mode_set(mode='OBJECT'); ob.vertex_groups.clear()
    # heat solver is unreliable at centimetre scale: scale up while solving
    for o in(px,ao): o.scale=(20,20,20)
    bpy.ops.object.select_all(action='DESELECT'); px.select_set(True); ao.select_set(True); bpy.context.view_layer.objects.active=ao
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    N=len(me.vertices); co=np.empty(N*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); pme=px.data; pN=len(pme.vertices); pc=np.empty(pN*3); pme.vertices.foreach_get('co',pc); pc=pc.reshape(-1,3)/20
    names=[g.name for g in px.vertex_groups]; bi={b[0]:i for i,b in enumerate(BONES)}; Pw=np.zeros((pN,len(BONES)),np.float32)
    for vt in pme.vertices:
        for g in vt.groups: Pw[vt.index,bi[names[g.group]]]=g.weight
    from scipy.spatial import cKDTree
    has=Pw.sum(1)>1e-4; print(breed,'proxy verts',pN,'without weights',int((~has).sum())); assert has.mean()>.9,'bone heat failed'
    dd,ii_=cKDTree(pc[has]).query(co,k=5); kw=1/(dd+1e-4)**2; kw/=kw.sum(1,keepdims=True); Wt=np.einsum('ij,ijk->ik',kw,Pw[has][ii_]).astype(np.float32)
    zero=(Wt.sum(1)<1e-4).sum(); print(breed,'tris',len(me.polygons),'verts',N,'unweighted',zero)
    # segment distance fallback + rigid overrides for skull / ears / jaw
    H=np.array([b['h'] for b in info])/B['scale'];T=np.array([b['t'] for b in info])/B['scale']
    def segd(p,a,b): ab=b-a; t=np.clip(((p-a)@ab)/(ab@ab),0,1); return np.linalg.norm(p-(a+t[:,None]*ab),axis=1)
    bad=Wt.sum(1)<1e-4
    if bad.any():
        D=np.stack([segd(co[bad],H[i],T[i]) for i in range(len(BONES))],1); W2=np.exp(-(D/.012)**2)+1e-12; Wt[bad]=W2
    for n_ in ('earL','earR','jaw'): Wt[:,bi[n_]]=0      # these move only what is assigned to them below
    Wt+=(Wt.sum(1,keepdims=True)<1e-4)*np.eye(len(BONES),dtype=np.float32)[bi['head']]; Wt/=Wt.sum(1,keepdims=True)
    from scipy.spatial import cKDTree                    # the solver is not symmetric, the cat is
    mi=cKDTree(co).query(co*V(-1,1,1))[1]; sw_=[bi[b[0][:-1]+{'L':'R','R':'L'}[b[0][-1]]] if b[0][-1] in 'LR' and b[0][:-1] in('scap','humer','radius','mcarp','ftoe','femur','tibia','mtars','htoe','ear') else i for i,b in enumerate(BONES)]; Wt=.5*(Wt+Wt[mi][:,sw_]); print(breed,'mirror error mm',float(np.linalg.norm(co[mi]*V(-1,1,1)-co,axis=1).max()*1000))
    cs=.01*B['headS']; q=(co-hc)/cs; hm=np.clip((.55*(q[:,1]+1.2)+.83*(q[:,2]+1.7)+1.7)/3.0,0,1); hm=hm*hm*(3-2*hm)   # skull against neck: one soft plane across the atlas
    De=np.c_[np.abs(co[:,0]),co[:,1:]]-base; te=(De@a)/L; re=np.linalg.norm(De-np.outer(De@a,a),axis=1)/(2.1*cs*B['ear']**.75); em=np.clip((te-.02)/.16,0,1)*np.clip((1.5-re)/.25,0,1); hm=np.maximum(hm,em*em*(3-2*em))   # the whole ear rides on the skull
    R=np.zeros_like(Wt); R[:,bi['head']]=1
    M=B['muzzle'];mw=B['muzW'];zt=2.35+1.85*M; md=B.get('drop',.66); ax=np.abs(q[:,0]); ym=lip(ax,q[:,2],zt,md)
    jw=np.clip((ym-q[:,1])/.10+.5,0,1)*np.clip((q[:,2]-.1)/1.5,0,1)*np.clip((2.3*B['headW']-ax)/.7,0,1); R[:,bi['jaw']]=jw; R[:,bi['head']]=1-jw
    for s,sg in(('L',1),('R',-1)):
        p=co.copy(); p[:,0]*=sg; D=p-base; t=(D@a)/L; rr=np.linalg.norm(D-np.outer(D@a,a),axis=1)/(2.1*cs*B['ear']**.75)
        ew=np.clip((t+.02)/.26,0,1)*np.clip((1.5-rr)/.25,0,1); ew=ew*ew*(3-2*ew); R*=(1-ew)[:,None]; R[:,bi['ear'+s]]+=ew
    Wt=Wt*(1-hm)[:,None]+R*hm[:,None]
    for i,b in enumerate(BONES):   # nothing from the far side of the body
        if b[0][-1]=='L' and b[0][:-1] in('scap','humer','radius','mcarp','ftoe','femur','tibia','mtars','htoe'): Wt[co[:,0]<-.004,i]=0
        if b[0][-1]=='R' and b[0][:-1] in('scap','humer','radius','mcarp','ftoe','femur','tibia','mtars','htoe'): Wt[co[:,0]>.004,i]=0
    if v2: Wt=S2.limit(Wt,co,H,T,bi,segd,hm)
    # the neck: average the weights over space, so no patch of skin turns more than its neighbours
    zw=np.clip((q[:,2]+9)/2,0,1)*np.clip((1.0-q[:,2])/1.2,0,1)*np.clip((q[:,1]+6)/2,0,1)*(1-em)
    for _ in range(3):
        dd,ii_=cKDTree(co).query(co,k=48); gk=np.exp(-(dd/.0065)**2); gk/=gk.sum(1,keepdims=True); Wt=Wt*(1-zw)[:,None]+np.einsum('ij,ijk->ik',gk,Wt[ii_])*zw[:,None]
    # smooth the weights along edges a little
    ed=np.empty(len(me.edges)*2,int); me.edges.foreach_get('vertices',ed); ed=ed.reshape(-1,2); deg=np.bincount(ed.ravel(),minlength=N)[:,None]
    body=(1-hm)[:,None]
    body=body**.6
    mid=S2.midline(co,bi,len(BONES)) if v2 else None
    for it in range(28 if v2 else 7):
        if v2 and it%4==0: Wt=Wt*mid; Wt/=np.maximum(Wt.sum(1,keepdims=True),1e-6)
        S=np.zeros_like(Wt); np.add.at(S,ed[:,0],Wt[ed[:,1]]); np.add.at(S,ed[:,1],Wt[ed[:,0]]); bo=body if it<7 else body*S2.trunk(co)[:,None]; Wt=Wt*(1-.5*bo)+(S/np.maximum(deg,1))*.5*bo
    o4=np.argsort(-Wt,1)[:,:5]; w4=np.take_along_axis(Wt,o4,1); w4=np.maximum(w4[:,:4]-(w4[:,4:] if v2 else 0),1e-6); o4=o4[:,:4]     # less the fifth: no jump where one bone hands over to another
    w4/=w4.sum(1,keepdims=True)
    fa=np.empty(len(me.polygons)*3,int); me.polygons.foreach_get('vertices',fa); fa=fa.reshape(-1,3)
    fn=np.cross(co[fa[:,1]]-co[fa[:,0]],co[fa[:,2]]-co[fa[:,0]]); nr=np.zeros((N,3)); [np.add.at(nr,fa[:,i],fn) for i in range(3)]; nr/=np.linalg.norm(nr,axis=1,keepdims=True)+1e-12
    # smoother normals from the field gradient
    g=np.gradient(full,vox); idx=((co-V(-(half.shape[0]-1)*vox,F.lo[1],F.lo[2]))/vox).T; gn=np.stack([map_coordinates(x,idx,order=1,mode='nearest') for x in g],1); gn/=np.linalg.norm(gn,axis=1,keepdims=True)+1e-9
    nr=np.where((nr*gn).sum(1,keepdims=True)>.5,nr*.4+gn*.6,nr); l=np.linalg.norm(nr,axis=1,keepdims=True); nr=np.where(l>1e-3,nr/np.maximum(l,1e-3),gn)      # a folded sliver has no normal of its own
    # masks: 0 fur 1 nose 2 pads 3 inner ear 4 mouth/eyelid rim
    mask=np.zeros(N,int); ap=co.copy(); ap[:,0]=np.abs(ap[:,0])
    mask[(q[:,2]>zt-.02)&(q[:,1]>-.44-md)&(q[:,1]<.26-md)&(ax<.54*mw)]=1
    for s in('ftoe','htoe'): mask[(np.abs(co[:,2]-J[s][2])<.030)&(co[:,1]<.0065)&(nr[:,1]<-.55)]=2
    if v2: mask[(q[:,2]>zt-.42)&(q[:,1]>-.44-md)&(q[:,1]<.26-md)&(ax<.56*mw)]=1
    D=ap-base; t=(D@a)/L; wd=S2.ear_wd(B,cs) if v2 else 1.86*cs*B['ear']**.75*B['earW']; tt=np.clip(t,0,1); wt=wd*np.sqrt(np.clip(1.03-tt,.0008,None))*np.clip(1.03-tt*.98,0,1.2)**.42*np.clip(.52+tt*2.1,.12,1)
    x=D@sd; z=D@fdir; bow=-.12*wd*(1-tt); wi=wt*.945; oo=(np.sqrt((x/wt)**2+((z-bow)/(wt*.70))**2)-1)*wt*.62; ii=(np.sqrt((x/wi)**2+((z-bow-wt*.27)/(wi*.88))**2)-1)*wi*.7
    if v2: oo,ii=S2.ear_cup(x,z,tt,S2.ear_w(tt,wd),wd,L)
    mask[(t>.02)&(t<1.0)&(oo<-.0003)&(np.abs(ii)<.0011)]=3; print(breed,'inner ear verts',int((mask==3).sum()))   # on the wall of the cup, not on the skull in front of it
    D=ap-E['c']; mask[(np.linalg.norm(D,axis=1)<E['r']*1.135)&((D@E['f'])>.2*E['r'])]=4
    inm=(np.abs(q[:,1]-ym)<.05)&(ax<1.28*mw)&(q[:,2]>zt-2.4)&(np.abs(nr[:,1])>.8)&(q[:,2]<zt-.35); mask[inm]=4
    fur=FUR[breed]; furl,comb,lay=(S2.groom(co,nr,q,J,B,hm,mask,Wt,bi,ed) if v2 else groom(co,nr,q,ap,J,B,hm,mask,fur,Wt,bi))
    S=B['scale']; print('orient',float((nr*gn).sum(1).mean()))
    np.savez(f'{out}/{breed}.npz',co=co*S,nr=nr,fa=fa,w4=w4,o4=o4,mask=mask,furl=furl)
    R=lambda x,k:np.round(np.asarray(x)*k).astype(int).ravel().tolist()
    meta=dict(name=breed,v=2 if v2 else 1,toes=[[round(x*B['legT'],5),round(z_,5)] for x,z_ in S2.TOES] if v2 else [],bones=info,scale=S,hc=(hc*S).tolist(),hs=cs*S,zt=zt,md=md,muzW=mw,headW=B['headW'],
      eye=dict(c=(E['c']*S).tolist(),r=E['r']*S,f=E['f'].tolist(),s=E['M'][0].tolist(),u=E['M'][1].tolist()),
      ear=dict(w=wd*S,b=(base*S).tolist(),a=a.tolist(),f=fdir.tolist(),s=sd.tolist(),L=L*S),
      pos=R(co*S,1e5),nor=R(nr,1e3),idx=fa.ravel().tolist(),si=o4.ravel().tolist(),sw=R(w4,1e3),fur=R(furl*S,1e5),comb=R(comb,1e3),lay=R(lay,1e2),mask=mask.tolist())
    json.dump(meta,open(f'{out}/{breed}.json','w'),separators=(',',':'))
    json.dump({k:meta[k] for k in('hc','hs','eye')},open(f'{out}/{breed}.meta.json','w'))

FUR={ # millimetres
 'ginger': dict(body=17,belly=20,ruff=20,leg=9,paw=4.5,face=6.0,cheek=11,tail=17,ear=3,brit=22,lay=.80),
 'siamese':dict(body=8.5,belly=9,ruff=9,leg=6,paw=4,face=4.2,cheek=6,tail=8,ear=2.6,brit=9,lay=.88),
 'coon':   dict(body=32,belly=46,ruff=56,leg=14,paw=9,face=8.5,cheek=30,tail=54,ear=6,brit=50,lay=.70),
 'british':dict(body=17,belly=18,ruff=18,leg=11,paw=6,face=8.0,cheek=13,tail=18,ear=4,brit=18,lay=.52)}

def groom(co,nr,q,ap,J,B,hm,mask,fu,Wt,bi):
    ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
    y,z=co[:,1],co[:,2]; bl=B['bodyLen']; leg=B['leg']
    L=np.full(len(co),float(fu['body']))
    mix=lambda a,b,w:a*(1-w)+b*w
    up=(leg-1)*.165
    L=mix(L,fu['belly'],ss(-.1,-.8,nr[:,1])*ss(.10,.15,y-up)*(1-hm))
    ruff=ss(.075*bl,.135*bl,z)*ss(.35,-.35,nr[:,1])*(1-hm); L=mix(L,fu['ruff'],ruff)
    W=lambda *n:sum(Wt[:,bi[k+s]] for k in n for s in 'LR')
    lw=np.clip(W('radius','mcarp','ftoe','mtars','htoe')+.55*W('tibia','humer'),0,1); L=mix(L,fu['leg'],lw)
    back=ss(-.12*bl,-.17*bl,z)*W('femur'); L=mix(L,fu['brit'],np.clip(back*ss(.2,-.5,nr[:,2]),0,1))
    L=mix(L,fu['paw'],ss(.040,.022,y))
    tw=sum(Wt[:,bi[f'tail{i}']] for i in range(10)); tu=np.clip((J['tail0'][2]-z)/(.30*B['tail']),0,1); L=mix(L,fu['tail'],np.clip(tw,0,1)*ss(.0,.22,tu)); L*=1-.30*ss(.90,1,tu)*tw
    r=np.sqrt((q[:,0]/3)**2+((q[:,1]+.1)/2.6)**2); front=ss(-.4,2.6,q[:,2])
    hl=mix(fu['body']*.55,fu['face'],front); hl=mix(hl,fu['cheek'],ss(-.1,-1.6,q[:,1])*ss(1.0,2.2,np.abs(q[:,0]))*ss(2.2,.4,q[:,2]))
    hl=mix(hl,fu['ruff']*.7,ss(-1.0,-2.2,q[:,1])*ss(2.6,.8,q[:,2])*ss(0,-.8,nr[:,1]))
    ew=np.clip(Wt[:,bi['earL']]+Wt[:,bi['earR']],0,1); hl=mix(hl,fu['ear'],ew); L=mix(L,hl,hm)
    L[mask==1]=0; L[mask==2]=0; L[mask==4]=0; L[mask==3]*=.55
    # comb field: nose -> tail along the body, radially from the nose on the face, down the legs
    d=np.zeros_like(co); d[:,2]=-1; d[:,1]=-.35*ss(.3,-.5,nr[:,1])-.18
    fz=np.maximum(ss(.15,.70,nr[:,2]),ss(.55,.95,-nr[:,2])*(1-np.clip(tw,0,1)))[:,None]; dn=np.zeros_like(co); dn[:,1]=-1; dn[:,2]=-.12; d=d*(1-fz)+dn*fz   # chest and rump: straight down, or the parting would whirl
    l=np.zeros_like(co); l[:,1]=-1; l[:,2]=-.25; d=d*(1-lw)[:,None]+l*lw[:,None]
    toe=ss(.034,.018,y); pd=np.zeros_like(co); pd[:,2]=1; pd[:,1]=-.4; d=d*(1-toe)[:,None]+pd*toe[:,None]
    rd=q-np.array([0,.15-B.get('drop',.66)*.6,4.4]); rd/=np.linalg.norm(rd,axis=1,keepdims=True); rd[:,1]-=.25*ss(.2,-1.5,q[:,1]); d=d*(1-hm)[:,None]+rd*hm[:,None]
    ed=np.zeros_like(co); ed[:,1]=1; ed[:,0]=np.sign(co[:,0])*.3; d=d*(1-ew)[:,None]+ed*ew[:,None]
    d-=nr*(d*nr).sum(1,keepdims=True); d/=np.linalg.norm(d,axis=1,keepdims=True)+1e-6
    lay=np.full(len(co),fu['lay']); lay=mix(lay,.9,front*hm); lay=mix(lay,.62,np.clip(tw,0,1)); lay=mix(lay,.93,np.clip(tw,0,1)*ss(.62,.96,tu)); lay=np.where((tw>.5)&(tu>.94)&(nr[:,2]<-.55),.04,lay);   # the brush closes to a point
    lay=mix(lay,.93,lw*.8); lay=mix(lay,fu['lay']*.8,ruff)
    lay=mix(lay,.52,np.clip(4.4*hm*(1-hm),0,1)*(1-ew))   # behind the jowl the coat stands off the neck
    return L/1000,d,lay
if __name__=='__main__': main()
