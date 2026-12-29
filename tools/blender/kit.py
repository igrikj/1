"""Building kit for the places that are not trees. Parts (boxes with rounded edges, tubes, sheets, distance fields, scans) are
collected into one mesh; light is gathered per vertex with rays; the walkable map is taken from the finished mesh itself.
Coordinates are the game's: metres, y up. Texture v runs downwards, like rows of an image."""
import sys, json, math, zlib, base64, glob, os, numpy as np
import igl.embree as emb
A=np.asarray; rng=np.random.default_rng(1)
def V3(*a): return np.array(a,float)
def nrm(a): return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def rot(ax,deg):
    a=nrm(A(ax,float)); c,s=math.cos(math.radians(deg)),math.sin(math.radians(deg)); x,y,z=a; K=np.array([[0,-z,y],[z,0,-x],[-y,x,0]]); return np.eye(3)+s*K+(1-c)*K@K
def M(t=(0,0,0),r=None,s=1.):
    m=np.eye(4); m[:3,:3]=(np.eye(3) if r is None else r)*s; m[:3,3]=t; return m
def E(yaw=0,pitch=0,roll=0): return rot((0,1,0),yaw)@rot((1,0,0),pitch)@rot((0,0,1),roll)   # degrees
def look(x,up=(0,1,0)):  # frame whose first axis runs along x
    x=nrm(A(x,float)); u=A(up,float); u=u if abs(x@u)<.97 else V3(1,0,.01); z=nrm(np.cross(x,u)); return np.stack([x,np.cross(z,x),z],1)
def ap(m,v): return v@m[:3,:3].T+m[:3,3]
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))

# ---------------------------------------------------------------- noise
_G=np.random.default_rng(5).random((64,64,64)).astype(np.float32)
def vnoise(p):
    i=np.floor(p).astype(int); f=(p-i).astype(np.float32); f=f*f*(3-2*f); i&=63; j=(i+1)&63; g=_G; x,y,z=i.T; X,Y,Z=j.T; a,b,c=f.T
    return ((g[x,y,z]*(1-a)+g[X,y,z]*a)*(1-b)+(g[x,Y,z]*(1-a)+g[X,Y,z]*a)*b)*(1-c)+((g[x,y,Z]*(1-a)+g[X,y,Z]*a)*(1-b)+(g[x,Y,Z]*(1-a)+g[X,Y,Z]*a)*b)*c
def fbm(p,o=4): return sum(vnoise(p*2.03**k+17.3*k)*.5**(k+1) for k in range(o))/(1-.5**o)

# ---------------------------------------------------------------- shapes: each returns V, F, uv (metres) or None
def box(x,y,z,b=.005,n=(1,1,1)):
    """rounded box, n = extra cuts along each axis"""
    h=A([x,y,z],float)/2; b=min(b,h.min()*.95); Vs=[];Fs=[];o=0
    def line(k): m=np.linspace(-h[k]+b,h[k]-b,n[k]+1); return np.r_[-h[k],m,h[k]]
    for ax in range(3):
        u,v=[(1,2),(2,0),(0,1)][ax]; U,W=line(u),line(v)
        for sg in (-1,1):
            g=np.zeros((len(U),len(W),3)); g[...,u]=U[:,None]; g[...,v]=W[None]; g[...,ax]=sg*h[ax]; q=g.reshape(-1,3); c=np.clip(q,-h+b,h-b); d=q-c; q=c+b*nrm(d); Vs.append(q); a,e=len(U),len(W); i=(np.arange(a-1)[:,None]*e+np.arange(e-1)).ravel()
            f=np.r_[np.c_[i,i+e,i+1],np.c_[i+1,i+e,i+e+1]] if sg>0 else np.r_[np.c_[i,i+1,i+e],np.c_[i+1,i+e+1,i+e]]; Fs.append(f+o); o+=len(q)
    V=np.concatenate(Vs); F=np.concatenate(Fs); return weld(V,F)+(None,)
def weld(V,F,e=1e-5):
    k=np.round(V/e).astype(np.int64); _,i,j=np.unique(k,axis=0,return_index=True,return_inverse=True); F=j.reshape(-1)[F]; F=F[(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2])]; return V[i],F
def frames(P):
    P=A(P,float); T=np.gradient(P,axis=0); T=nrm(T); u=V3(0,1,0) if abs(T[0][1])<.9 else V3(1,0,0); U=[]
    for t in T: u=nrm(u-t*(u@t)); U.append(u)
    U=A(U); return T,U,np.cross(T,U)
def tube(P,r,seg=8,cap=True,shape=None,ph=0.):
    """pipe along points; shape(angle)->radius factor. uv: along, around"""
    P=A(P,float); n=len(P); r=np.broadcast_to(A(r,float),(n,)); T,U,W=frames(P); a=np.linspace(0,2*np.pi,seg+1)+ph; k=np.ones(seg+1) if shape is None else shape(a); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
    V=P[:,None]+(U[:,None]*np.cos(a)[None,:,None]+W[:,None]*np.sin(a)[None,:,None])*(r[:,None]*k[None])[...,None]; uv=np.stack([np.broadcast_to(L[:,None],(n,seg+1)),np.broadcast_to(a*max(r.max(),.004),(n,seg+1))],-1); i=(np.arange(n-1)[:,None]*(seg+1)+np.arange(seg)).ravel(); e=seg+1
    F=np.r_[np.c_[i,i+1,i+e],np.c_[i+1,i+e+1,i+e]]; V=V.reshape(-1,3); uv=uv.reshape(-1,2)
    if cap:
        for q,sg in ((0,-1),(n-1,1)):
            c=len(V); ring=V[q*e:q*e+e]; V=np.r_[V,ring,P[q][None]]; uv=np.r_[uv,np.c_[np.cos(a),np.sin(a)]*r[q],[[0,0]]]; j=np.arange(seg)+c; F=np.r_[F,np.c_[j,np.full(seg,c+e),j+1] if sg<0 else np.c_[j,j+1,np.full(seg,c+e)]]
    return V,F,uv
def lathe(prof,seg=24,a0=0,a1=360,inside=False):
    """profile (r,y) turned round y, listed so that the outside is on the right hand going up"""
    p=A(prof,float); p=p[::-1] if not inside and (p[0,1]>p[-1,1]+1e-9 or p[0,0]==0<p[-1,0] and p[0,1]==p[-1,1]) else p; n=len(p); a=np.radians(np.linspace(a0,a1,seg+1)); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; V=np.stack([p[:,:1]*np.cos(a),np.broadcast_to(p[:,1:],(n,seg+1)),p[:,:1]*np.sin(a)],-1).reshape(-1,3); uv=np.stack([np.broadcast_to(a*max(p[:,0].max(),.01),(n,seg+1)),np.broadcast_to(L[:,None],(n,seg+1))],-1).reshape(-1,2); i=(np.arange(n-1)[:,None]*(seg+1)+np.arange(seg)).ravel(); e=seg+1; F=np.r_[np.c_[i,i+e,i+1],np.c_[i+1,i+e,i+e+1]]
    t=V[F]; ar=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1); return V,F[ar>1e-10],uv
def sheet(G,th=0.):
    """grid of points (n,m,3) -> surface, with thickness a closed slab"""
    G=A(G,float); n,m,_=G.shape; du=np.linalg.norm(np.diff(G,axis=0),axis=2).mean(1); dv=np.linalg.norm(np.diff(G,axis=1),axis=2).mean(0); u=np.r_[0,np.cumsum(du)]; v=np.r_[0,np.cumsum(dv)]; uv=np.stack(np.meshgrid(u,v,indexing='ij'),-1).reshape(-1,2); i=(np.arange(n-1)[:,None]*m+np.arange(m-1)).ravel(); F=np.r_[np.c_[i,i+m,i+1],np.c_[i+1,i+m,i+m+1]]; V=G.reshape(-1,3)
    if not th: return V,F,uv
    N=vnormals(V,F); k=len(V); rim=np.r_[np.arange(m),np.arange(1,n)*m+m-1,(n-1)*m+np.arange(m-2,-1,-1),np.arange(n-2,-1,-1)*m]; a,b=rim[:-1],rim[1:]; q=2*k; VV=np.r_[V+N*th/2,V-N*th/2]; R=np.r_[VV[a],VV[b],VV[a+k],VV[b+k]]; l=len(a); j=np.arange(l)+q
    return np.r_[VV,R],np.r_[F,F[:,::-1]+k,np.c_[j,j+l,j+2*l],np.c_[j+l,j+3*l,j+2*l]],np.r_[uv,uv,uv[a],uv[b],uv[a]+.01,uv[b]+.01]
def many(g,Ms):
    """copies of one shape: V, F, uv and the number of the copy for every point"""
    V,F,uv=(list(g)+[None])[:3]; Ms=A(Ms); k,n=len(Ms),len(V); W=np.einsum('kij,nj->kni',Ms[:,:3,:3],V)+Ms[:,None,:3,3]; f=(F[None]+np.arange(k)[:,None,None]*n).reshape(-1,3); return W.reshape(-1,3),f,None if uv is None else np.tile(uv,(k,1)),np.repeat(np.arange(k),n)
IVY=[(0,-.42),(.26,-.50),(.30,-.22),(.55,-.05),(.26,.06),(.0,.56),(-.26,.06),(-.55,-.05),(-.30,-.22),(-.26,-.50)]; OVAL=[(0,-.5),(.22,-.30),(.30,.0),(.20,.30),(0,.55),(-.20,.30),(-.30,.0),(-.22,-.30)]
def leaves(P,N,size,R,shape=IVY,cup=.18,droop=.5,down=(0,-1,0)):
    """small leaves with a fold along the middle, seen from both sides: V, F, uv, number of the leaf"""
    s=A(shape,float); k=len(s); q=np.r_[s,[[0,-.05]]]; z=np.abs(q[:,0])*cup; n=len(P); j=np.arange(k); f=np.c_[j,(j+1)%k,np.full(k,k)]; N=nrm(A(N,float)+R.normal(0,.35,(n,3))); d=nrm(A(down,float)*droop+R.normal(0,.6,(n,3))); y=nrm(d-N*(d*N).sum(1,keepdims=True)); x=np.cross(y,N); sz=A(size)*R.uniform(.6,1.25,n)
    V=(P[:,None]+(x[:,None]*q[None,:,:1]+y[:,None]*(q[None,:,1:]+.45)+N[:,None]*z[None,:,None])*sz[:,None,None]).reshape(-1,3); F=(f[None]+np.arange(n)[:,None,None]*(k+1)).reshape(-1,3); m=len(V); idx=np.repeat(np.arange(n),k+1); uv=np.tile(q*.08,(n,1)); nn=np.repeat(N,k+1,0); return np.r_[V,V],np.r_[F,F[:,::-1]+m],np.r_[uv,uv],np.r_[idx,idx],np.r_[nn,nn]
def vnormals(V,F):
    t=V[F]; n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]); N=np.zeros_like(V); [np.add.at(N,F[:,k],n) for k in range(3)]; return nrm(N)
def poly(pts,th,b=.0,n=1):
    """flat convex-ish polygon (x,y) given a thickness along z"""
    p=A(pts,float); k=len(p); c=p.mean(0); f=np.r_[p,[c]]; V=np.r_[np.c_[f,np.full(k+1,th/2)],np.c_[f,np.full(k+1,-th/2)]]; i=np.arange(k); j=(i+1)%k; e=k+1; area=np.sum(p[:,0]*np.roll(p[:,1],-1)-np.roll(p[:,0],-1)*p[:,1]); F=np.r_[np.c_[i,j,np.full(k,k)],np.c_[j+e,i+e,np.full(k,k+e)],np.c_[i,i+e,j],np.c_[j,i+e,j+e]]; return V,(F if area>0 else F[:,::-1]),None

# ---------------------------------------------------------------- distance fields
def smin(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
def smax(a,b,k): return -smin(-a,-b,k)
def sd_box(p,h,r=0): q=np.abs(p)-A(h)+r; return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def sd_ell(p,r): r=A(r,float); k0=np.linalg.norm(p/r,axis=-1); k1=np.linalg.norm(p/r**2,axis=-1); return k0*(k0-1)/np.maximum(k1,1e-6)
def sd_poly(p,v):
    """signed distance to a 2D polygon"""
    v=A(v,float); d=np.full(len(p),1e9); s=np.ones(len(p)); j=len(v)-1
    for i in range(len(v)):
        e=v[j]-v[i]; w=p-v[i]; b=w-e*np.clip((w@e)/(e@e),0,1)[:,None]; d=np.minimum(d,(b*b).sum(1)); c=np.stack([p[:,1]>=v[i][1],p[:,1]<v[j][1],e[0]*w[:,1]>e[1]*w[:,0]]); s=np.where(c.all(0)|(~c).all(0),-s,s); j=i
    return s*np.sqrt(d)
def field(fn,lo,hi,vox,tris,grad=True):
    """zero surface of fn on a grid, simplified to about `tris` triangles; normals come from the field"""
    from skimage import measure; import fast_simplification as fs
    lo,hi=A(lo,float),A(hi,float); n=np.ceil((hi-lo)/vox).astype(int)+1; d=np.empty(n,np.float32); y=lo[1]+np.arange(n[1])*vox; z=lo[2]+np.arange(n[2])*vox; Y,Z=np.meshgrid(y,z,indexing='ij')
    for i in range(0,n[0],4):
        x=lo[0]+np.arange(i,min(i+4,n[0]))*vox; p=np.stack([np.repeat(x,Y.size),np.tile(Y.ravel(),len(x)),np.tile(Z.ravel(),len(x))],1); d[i:i+4]=fn(p).reshape(len(x),n[1],n[2])
    v,f,_,_=measure.marching_cubes(d,0.,spacing=(vox,)*3); v=v+lo; f=f[:,::-1]
    t=v[f]; k=np.einsum('ij,ij->',t[:,0],np.cross(t[:,1],t[:,2])); f=f if k>0 else f[:,::-1]
    if len(f)>tris: v,f=fs.simplify(v.astype(np.float32),f.astype(np.int32),target_reduction=1-tris/len(f),agg=3); v=v.astype(float); f=f.astype(np.int64)
    N=vnormals(v,f)
    if grad:
        e=vox*.6; g=np.stack([fn(v+e*np.eye(3)[k])-fn(v-e*np.eye(3)[k]) for k in range(3)],1); g=nrm(g); w=ss(.2,.75,(g*N).sum(1))[:,None]; N=nrm(g*w+N*(1-w))
    return v,f,N

# ---------------------------------------------------------------- scans (Poly Haven, CC0)
_scan={}
def scan(name,tris,root,only=None,skip=()):
    """glTF -> V,F,N,uv in game axes, thinned out in Blender so that the texture map survives"""
    k=(name,tris,only)
    if k in _scan: return _scan[k]
    import bpy; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=glob.glob(f'{root}/{name}/*.gltf')[0]); ob=[o for o in bpy.data.objects if o.type=='MESH' and (not only or o.name in only) and o.name not in skip]; tot=sum(len(p.vertices)-2 for o in ob for p in o.data.polygons); out=[];o0=0
    for o in ob:
        if tot>tris: m=o.modifiers.new('d','DECIMATE'); m.ratio=tris/tot; m.use_collapse_triangulate=True
    dg=bpy.context.evaluated_depsgraph_get()
    for o in ob:
        me=o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); W=A(o.matrix_world); L=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('loops',L); vi=np.empty(len(me.loops),int); me.loops.foreach_get('vertex_index',vi); co=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3)@W[:3,:3].T+W[:3,3]; no=np.empty(len(me.loops)*3); me.corner_normals.foreach_get('vector',no); no=nrm(no.reshape(-1,3)@np.linalg.inv(W[:3,:3])); uv=np.empty(len(me.loops)*2); me.uv_layers.active.data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
        c=np.c_[co[vi[L]],no[L],uv[L]]; _,i,j=np.unique(np.round(c,4),axis=0,return_index=True,return_inverse=True); c=c[i]; out.append((c,j.reshape(-1,3)+o0)); o0+=len(c)
    c=np.concatenate([a for a,_ in out]); F=np.concatenate([b for _,b in out]); sw=lambda q:np.c_[q[:,0],q[:,2],-q[:,1]]; r=_scan[k]=(sw(c[:,:3]),F,sw(c[:,3:6]),np.c_[c[:,6],1-c[:,7]]); return r

class Kit:
    def __init__(s,name,layers,tile,seed=1): s.name=name; s.L=layers; s.tile=tile; s.P=[]; s.beams=[]; s.ex={}; s.R=np.random.default_rng(seed); s.at=[np.eye(4)]; s.reg={}; s.turn={'wood'}; s.lamps=[]
    # nested frames: everything put while a frame is open moves with it
    def push(s,m): s.at.append(s.at[-1]@m)
    def pop(s): s.at.pop()
    def put(s,g,m=None,mat='paint',to=None,wear=0.,tint=(1,1,1),deg=38,col=True,chunk='main',glow=0.,N=None,grain='x',uv=None,node=None,ao=1.,vary=0.,soft=0,scale=None,look_only=False):
        """add a part. to/wear: second surface and how much of it shows (number or function of local points). grain: axis along texture u"""
        V,F=g[0],g[1]; uvm=g[2] if len(g)>2 and uv is None else uv; V=A(V,float); F=A(F,int); T=s.at[-1]@(np.eye(4) if m is None else m); loc=V
        t=V[F]; fn=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]); ar=np.linalg.norm(fn,axis=1); ok=ar>1e-12; F=F[ok]; fn=fn[ok]/ar[ok][:,None]; ar=ar[ok]; ax=np.abs(fn).argmax(1) if uvm is None else np.zeros(len(F),int)
        if N is None: # normals split where faces meet at more than `deg`
            c=F.ravel(); o=np.argsort(c,kind='stable'); cs=c[o]; st=np.searchsorted(cs,np.arange(len(V))); en=np.searchsorted(cs,np.arange(len(V)),side='right'); cnt=(en-st)[c]; rep=np.repeat(np.arange(len(c)),cnt); off=np.arange(cnt.sum())-np.repeat(np.cumsum(cnt)-cnt,cnt); fo=o[st[c][rep]+off]//3; fs=rep//3; w=((fn[fs]*fn[fo]).sum(1)>math.cos(math.radians(deg)))*ar[fo]; cn=np.zeros((len(c),3)); np.add.at(cn,rep,fn[fo]*w[:,None]); cn=nrm(cn)
        else: c=F.ravel(); cn=A(N,float)[c]
        key=np.c_[c,np.round(cn*50).astype(int),np.repeat(ax,3)]; _,i,j=np.unique(key,axis=0,return_index=True,return_inverse=True); vi=c[i]; F=j.reshape(-1,3); Nn=cn[i]; P=loc[vi]
        tl=scale or s.tile.get(mat,1.)
        if uvm is None:
            a=np.repeat(ax,3)[i]; g_={'x':0,'y':1,'z':2}[grain]; u=P[:,g_].copy(); oth=np.zeros(len(P)); rest=[k for k in range(3) if k!=g_]
            for q in range(3):
                mk=a==q
                if q==g_: u[mk]=P[mk][:,rest[0]]; oth[mk]=P[mk][:,rest[1]]
                else: r=[k for k in rest if k!=q][0]; oth[mk]=P[mk][:,r]
            uvo=np.c_[u,-oth]/tl+s.R.random(2)//.001*.001
        elif mat in s.reg or uv is not None and scale==0: uvo=A(uvm,float)[vi]
        else: uvo=A(uvm,float)[vi]/tl+(s.R.random(2) if soft==0 else 0)
        if mat in s.turn: uvo=uvo[:,::-1]                                            # boards run down the picture
        if mat in s.reg: x0,y0,w,h,lay=s.reg[mat]; q=np.clip(uvo,0,1) if uvo.min()>=-.01 and uvo.max()<=1.01 else uvo%1.; uvo=np.c_[x0+.002+q[:,0]*(w-.004),y0+.002+q[:,1]*(h-.004)]; mat=lay
        own=lambda a,k:isinstance(a,np.ndarray) and a.shape==((len(V),3) if k==3 else (len(V),))
        n=len(P); W=wear[vi] if own(wear,1) else wear(P) if callable(wear) else np.broadcast_to(A(wear,float),(n,)); tn=tint[vi] if own(tint,3) else tint(P) if callable(tint) else np.broadcast_to(A(tint,float),(n,3)); tn=tn*(1+vary*(s.R.random(3)*.35+s.R.random()*.65-.5)*2) if vary else tn
        gl=glow[vi] if own(glow,1) else glow(P) if callable(glow) else np.broadcast_to(A(glow,float),(n,))
        nd=np.full((n,3),-1.) if node is None else node(ap(T,P)); R=T[:3,:3]; Nw=nrm(Nn@np.linalg.inv(R)); s.P.append(dict(V=ap(T,P),F=F if np.linalg.det(R)>0 else F[:,::-1],N=Nw,uv=uvo,tint=tn,a=np.full(n,s.L.index(mat)),b=np.full(n,s.L.index(to or mat)),wear=np.clip(W,0,1),glow=gl,node=nd,col=col,chunk=chunk,ao=np.full(n,float(ao)),look=look_only)); return s.P[-1]
    def scan(s,name,m,tris,root,tint=(1,1,1),only=None,skip=(),col=True,sc=1.,**k): V,F,N,uv=scan(name,tris,root,only,skip); return s.put((V*sc,F,uv),m,name,N=N,tint=tint,col=col,**k)
    def lantern(s,m,root,k=.6,tris=1300):
        """a storm lantern that burns: the scan, a warm globe over its dark one, and the light it gives"""
        s.scan('Lantern_01',m,tris,root,col=False); s.put(lathe([(0,.084),(.034,.086),(.0405,.112),(.0405,.142),(.030,.170),(0,.172)],16),m,'paint',tint=lambda p:V3(1.5,.72,.24)*(.55+.75*np.exp(-((p[:,1]-.118)/.026)**2))[:,None],glow=1.7,col=False); s.lamp(ap(m,V3(0,.125,0)),k,.09,2.6,.19)
    def beam(s,kind,P,r,name='',a=None,b=None,own=True,**k):
        """something a cat walks (beam, rope, rod) or climbs (post)"""
        P=ap(s.at[-1],A(P,float)); r=np.broadcast_to(A(r,float),(len(P),)); s.beams.append(dict(k=kind,p=np.round(P,4).tolist(),r=np.round(r,4).tolist(),n=name,a=a,b=b,**k)); return len(s.beams)-1
    def bind(s,i,cloth=0.):
        """vertices that move with beam i"""
        P=A(s.beams[i]['p'])
        def f(v):
            d=np.full(len(v),1e9); k=np.zeros(len(v)); w=np.zeros(len(v))
            for j in range(len(P)-1): e=P[j+1]-P[j]; t=np.clip(((v-P[j])@e)/(e@e),0,1); q=np.linalg.norm(v-P[j]-t[:,None]*e,axis=1); m=q<d; d[m]=q[m]; k[m]=j; w[m]=t[m]
            return np.c_[np.full(len(v),i),k,w]
        return f
    def merge(s,ps):
        o=0; F=[]
        for p in ps: F.append(p['F']+o); o+=len(p['V'])
        return {**{k:np.concatenate([p[k] for p in ps]) for k in ('V','N','uv','tint','a','b','wear','glow','node','ao')},'F':np.concatenate(F)}

    # ------------------------------------------------------------ light and walkable map
    def lamp(s,p,k=.2,r=.10,reach=2.4,clear=.17):
        """a lamp whose light is baked into what stands around it. k: strength, clear: its own cage throws no shadow"""
        s.lamps.append((ap(s.at[-1],A(p,float)),k,r,reach,clear))
    def bounce(s,lo,hi,g,inv=None):
        """light thrown back by the walls of a lit room: a box in its own frame, strength"""
        s.rooms=getattr(s,'rooms',[])+[(A(lo,float),A(hi,float),g,inv)]
    def lamplight(s,V,F):
        for lo,hi,g,inv in getattr(s,'rooms',[]):
            for p in s.P:
                if p['chunk'] in ('far','solid','glass') or not len(p['V']): continue
                P,n=p['V'],p['N']
                if inv is not None: P=P@inv[:3,:3].T+inv[:3,3]; n=n@inv[:3,:3].T
                i=np.flatnonzero(((P>lo)&(P<hi)).all(1))
                if not len(i): continue
                e=(lo+hi)/2-P[i]; e/=np.linalg.norm(e,axis=1)[:,None]+1e-6; w=np.clip((n[i]*e).sum(1)*1.6+.35,0,1); p['glow']=np.array(p['glow']); p['glow'][i]+=g*w*(.45+.55*p['ao'][i])
        c=V[F].mean(1)
        for q,k,r,reach,clear in s.lamps:
            d=np.linalg.norm(c-q,axis=1); f=F[(d<reach*1.5)&(d>clear)]; todo=[]
            for p in s.P:
                if p['chunk'] in ('far','solid','glass'): continue
                e=q-p['V']; d=np.linalg.norm(e,axis=1); i=np.flatnonzero((d<reach)&(d>.03)); 
                if len(i): e=e[i]/d[i][:,None]; nl=(p['N'][i]*e).sum(1); nl=np.where(p['wear'][i]*(p['a'][i]==p['b'][i])>.99,np.abs(nl)*.8+.2,nl*.86+.14); j=nl>.01; todo.append((p,i[j],nl[j]*k/(d[i][j]**2+r*r)*ss(reach,reach*.55,d[i][j])))
            if not todo: continue
            P=np.concatenate([p['V'][i]+p['N'][i]*.012 for p,i,_ in todo]); u,inv=np.unique(f,return_inverse=True); W=np.r_[V[u],P]; vis=A(emb.bone_visible(A(W,float,order='C'),A(inv.reshape(-1,3),np.int64,order='C'),A(q,float),A(q+[0,1e-4,0],float)),bool)[len(u):]; o=0
            for p,i,g in todo: p['glow']=np.array(p['glow']); np.add.at(p['glow'],i,g*vis[o:o+len(i)]); o+=len(i)
    def light(s,ground=None,rays=160,floor=.05,far=None):
        ps=[p for p in s.P if p['chunk'] not in ('glass','far','solid') and not p['look']]; Q=s.merge(ps); V,F=Q['V'],Q['F']
        if ground is not None: g=np.linspace(-14,14,57); X,Z=np.meshgrid(g,g,indexing='ij'); G=sheet(np.stack([X,ground(X,Z),Z],-1)); F=np.r_[F,G[1]+len(V)]; V=np.r_[V,G[0]]
        ei=emb.EmbreeIntersector(); ei.init(A(V,np.float32),A(F,np.int32)) if hasattr(ei,'init') else None
        for p in s.P:
            if p['chunk'] in ('far','solid'): continue
            o=1-A(emb.ambient_occlusion(A(V,float,order='C'),A(F,np.int64,order='C'),A(p['V']+p['N']*.004,float,order='C'),A(p['N'],float,order='C'),rays)).ravel(); p['ao']=p['ao']*(floor+(1-floor)*np.clip(o*1.04,0,1)**.9)
        s.lamplight(V,F)
    def walk(s,half,top,ground=None,h=.05,seats=26):
        """which space is solid, where paws can stand: from the finished mesh. half: half size of the square, top: height"""
        from scipy import ndimage as nd
        ps=[p for p in s.P if p['col'] and p['chunk']!='far']; Q=s.merge(ps); V,F=Q['V'],Q['F']; y0=-1.; n=int(round(2*half/h)); ny=int(round((top-y0)/h)); t=V[F]; ar=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)/2; k=np.maximum(1,np.ceil(ar/(.016**2))).astype(int); r=np.random.default_rng(3); fi=np.repeat(np.arange(len(F)),k); u=r.random((len(fi),2)); u=np.where(u.sum(1)[:,None]>1,1-u,u); pts=np.r_[t[fi,0]+(t[fi,1]-t[fi,0])*u[:,:1]+(t[fi,2]-t[fi,0])*u[:,1:],V]
        i=np.floor((pts-[-half,y0,-half])/h).astype(int); ok=((i>=0)&(i<[n,ny,n])).all(1); i=i[ok]; S=np.zeros((n,ny,n),bool); S[i[:,0],i[:,1],i[:,2]]=True
        c=-half+(np.arange(n)+.5)*h; X,Z=np.meshgrid(c,c,indexing='ij'); gy=np.zeros((n,n)) if ground is None else ground(X,Z); yy=y0+(np.arange(ny)+.5)*h; S|=(yy[None,:,None]<gy[:,None,:]-h*.4)
        # space a cat can get to: a small box moved about from the open air
        fat=nd.binary_dilation(S,np.ones((3,1,3),bool)); fat=nd.binary_dilation(fat,np.ones((1,4,1),bool),origin=(0,1,0)); lab,_=nd.label(~fat); air=lab==lab[0,ny-2,0]; air=nd.binary_dilation(air,np.ones((3,4,3),bool),origin=(0,-1,0))&~S; S2=~air   # what cannot be reached is as good as solid
        # exact heights of every top face that has room above it
        cols=[];cnt=np.zeros((n,n),np.uint8); org=[];ix=[]
        for a in range(n):
            for b in range(n):
                q=S2[a,:,b]; d=np.flatnonzero(np.diff(np.r_[False,q,False].astype(int))); sp=d.reshape(-1,2); cnt[a,b]=len(sp)
                for lo,hi in sp: ix.append((a,b,lo,hi)); org.append((c[a],y0+hi*h+.03,c[b]))
        ix=A(ix); org=A(org); ei=emb.EmbreeIntersector(); T=np.full(len(org),1e9)
        import igl
        vt=s.down(V,F,org); base=gy[ix[:,0],ix[:,1]]; exact=np.where(np.abs(vt-(y0+ix[:,3]*h))<h*1.6,vt,y0+ix[:,3]*h-h*.5); near=np.abs(base-(y0+ix[:,3]*h))<h*1.4; exact=np.where(near&(vt<base),base,exact)
        s.vox=dict(n=n,h=h,half=half,y0=y0,ny=ny,cnt=cnt,lo=ix[:,2].astype(np.uint8),hi=ix[:,3].astype(np.uint8),top=np.clip(np.round((exact-y0)*4000),0,65535).astype(np.uint16)); s.ix=ix; s.exact=exact; s.S2=S2; s.gyG=gy
        # places to stand: flat enough, with headroom, not plain ground
        H=np.full((n,n),np.nan); sp=[]; free=lambda a,b,y:not S2[a,min(ny-1,y):min(ny,y+4),b].any()
        for (a,b,lo,hi),y in zip(ix,exact):
            if a%4!=2 or b%4!=2 or hi>=ny-5 or not free(a,b,hi) or y<gy[a,b]+.10: continue
            sp.append((c[a],y,c[b]))
        s.spots=A(sp) if sp else np.zeros((0,3)); hid={(a,b,hi):1 for a,b,lo,hi in ix}; g=[]; own=[list(q) for q in s.ex.get('ghosts',[])]
        for (a,b,lo,hi),y in zip(ix,exact): # seats for the bird: level, dry and with room for the wings
            if a%3 or b%3 or y<gy[a,b]+.22 or a<2 or b<2 or a>n-3 or b>n-3 or np.hypot(c[a],c[b])>half-.55: continue
            top=min(ny,hi+8); 
            if S2[a-1:a+2,hi+1:top,b-1:b+2].any(): continue
            if not all(S2[a+i,max(0,hi-2):hi+1,b+j].any() for i in (-1,0,1) for j in (-1,0,1)): continue
            g.append((c[a],y,c[b]))
        g=A(g) if g else np.zeros((0,3)); pick=[q[:3] for q in own]; w=np.full(len(g),9.)
        for q in pick: w=np.minimum(w,np.linalg.norm(g-q,axis=1)) if len(g) else w
        while len(g) and len(pick)<seats+len(own):
            k=int((np.minimum(w,2.2)*(1+.25*np.clip(g[:,1],0,3))).argmax())
            if w[k]<.55: break
            pick.append(g[k]); w=np.minimum(w,np.linalg.norm(g-g[k],axis=1))
        s.ex['ghosts']=own+[[round(float(v),3) for v in q]+[round(float(s.R.uniform(0,6.28)),2)] for q in pick[len(own):]]; print(s.name,'cells',n,'spans',len(ix),'spots',len(sp),'seats',len(s.ex['ghosts']),flush=True)
    def down(s,V,F,O):
        """height of the first face below each point"""
        import trimesh; m=trimesh.Trimesh(V,F,process=False); ei=emb.EmbreeIntersector(); out=np.full(len(O),-1e9)
        # plain grid of triangles in the plane: few points per triangle, so this is quick enough without a ray library
        t=V[F]; lo=t[:,:,[0,2]].min(1); hi=t[:,:,[0,2]].max(1); h=.05; o2=O[:,[0,2]]; key=np.floor(o2/h).astype(int); from collections import defaultdict; D=defaultdict(list); [D[tuple(k)].append(i) for i,k in enumerate(key)]
        for (kx,kz),idx in D.items(): pass
        cx=(kx0:=key.min(0)); nx=key.max(0)-cx+1; cell=(key-cx)@[nx[1],1]; order=np.argsort(cell); cs=cell[order]; a=np.floor(lo/h).astype(int)-cx; b=np.floor(hi/h).astype(int)-cx; a=np.maximum(a,0); b=np.minimum(b,nx-1); sz=np.maximum(b-a+1,0); num=sz[:,0]*sz[:,1]; fi=np.repeat(np.arange(len(F)),num); off=np.arange(num.sum())-np.repeat(np.cumsum(num)-num,num); gx=a[fi,0]+off//np.maximum(sz[fi,1],1); gz=a[fi,1]+off%np.maximum(sz[fi,1],1); q=gx*nx[1]+gz; st=np.searchsorted(cs,q); en=np.searchsorted(cs,q,side='right'); m=en-st; rep=np.repeat(np.arange(len(q)),m); po=order[st[rep]+np.arange(m.sum())-np.repeat(np.cumsum(m)-m,m)]; f=fi[rep]
        A0,B0,C0=t[f,0],t[f,1],t[f,2]; P=O[po]; d=(B0[:,2]-C0[:,2])*(A0[:,0]-C0[:,0])+(C0[:,0]-B0[:,0])*(A0[:,2]-C0[:,2]); d=np.where(np.abs(d)<1e-12,1e-12,d); u=((B0[:,2]-C0[:,2])*(P[:,0]-C0[:,0])+(C0[:,0]-B0[:,0])*(P[:,2]-C0[:,2]))/d; v=((C0[:,2]-A0[:,2])*(P[:,0]-C0[:,0])+(A0[:,0]-C0[:,0])*(P[:,2]-C0[:,2]))/d; w=1-u-v; ins=(u>=-1e-6)&(v>=-1e-6)&(w>=-1e-6); y=u*A0[:,1]+v*B0[:,1]+w*C0[:,1]; ins&=y<=P[:,1]; np.maximum.at(out,po[ins],y[ins]); return out

    # ------------------------------------------------------------ out
    def save(s,path):
        import struct
        by=[]; d=dict(name=s.name,layers=s.L,chunks=[],beams=s.beams,**s.ex); at=lambda a:by.append(A(a).tobytes())
        def split(a,bits=16): # low bytes, then high bytes: packs far better
            a=A(a).astype(np.uint16); by.append((a&255).astype(np.uint8).tobytes()); bits>8 and by.append((a>>8).astype(np.uint8).tobytes())
        def zz(a): b=np.where(a<0,-2*a-1,2*a); assert b.max()<65536,'too far apart'; return b
        for ch in dict.fromkeys(p['chunk'] for p in s.P if p['chunk']!='solid'):
            Q=s.merge([p for p in s.P if p['chunk']==ch]); F=Q['F']; _,first=np.unique(F.ravel(),return_index=True); seen=F.ravel()[np.sort(first)]; mp=np.full(len(Q['V']),-1); mp[seen]=np.arange(len(seen)); F=mp[F]; Q={k:(v[seen] if k!='F' else F) for k,v in Q.items()}; n=len(seen); sc=max(1e-4,np.abs(Q['V']).max()/16000)   # differences between neighbours have to fit into 16 bits
            q=np.round(Q['V']/sc).astype(int); split(zz(np.diff(q,axis=0,prepend=0)).T); N=np.round(Q['N']*127).astype(np.int8); at(N.T.copy()); us=2048 if np.abs(Q['uv']).max()<7.8 else 16000/np.abs(Q['uv']).max(); u=np.round(Q['uv']*us).astype(int); split(zz(np.diff(u,axis=0,prepend=0)).T); u8=lambda a:np.clip(np.round(a),0,255).astype(np.uint8); at(u8(np.clip(Q['tint'],0,1.6)/1.6*255).T.copy()); at(u8(Q['ao']*255)); at(u8(Q['a'])); at(u8(Q['b'])); at(u8(Q['wear']*255)); at(u8(np.sqrt(np.clip(Q['glow'],0,4)/4)*255))
            dyn=bool((Q['node'][:,0]>=0).any())
            if dyn: at(u8(Q['node'][:,0]+1)); at(u8(np.maximum(Q['node'][:,1],0))); at(u8(np.maximum(Q['node'][:,2],0)*255))
            f=F.ravel(); hi=np.maximum.accumulate(np.r_[-1,f])[:-1]+1; r=hi-f; split(r&0xffff); by.append((r>>16).astype(np.uint8).tobytes()); d['chunks'].append(dict(name=ch,n=n,t=len(F),sc=sc,us=us,dyn=dyn)); print(s.name,ch,'verts',n,'tris',len(F),flush=True)
        if hasattr(s,'vox'): v=s.vox; d['vox']={k:v[k] for k in ('n','h','half','y0','ny')}|{'m':len(v['lo'])}; at(v['cnt']); at(v['lo']); at(v['hi']); split(v['top']); d['spots']=len(s.spots); split(np.round((s.spots+[v['half'],-v['y0'],v['half']])*2500).astype(int).T)
        if os.environ.get('CLAY'): # colours for a quick look outside the game
            Q=s.merge([p for p in s.P if p['chunk'] not in ('glass','solid')]); C=A(s.clay)[Q['a']]; C2=A(s.clay)[Q['b']]; w=Q['wear'][:,None]; np.savez(os.environ['CLAY'],V=Q['V'],F=Q['F'],N=Q['N'],col=(C*(1-w)+C2*w)*np.clip(Q['tint'],0,2)*Q['ao'][:,None]**.3,**({'void':1} if s.ex.get('void') else {}))
        raw=b''.join(by); z=zlib.compress(raw,9); d['z']=base64.b64encode(z).decode(); json.dump(d,open(path,'w'),separators=(',',':')); print(s.name,'raw',len(raw)//1024,'KB packed',os.path.getsize(path)//1024,'KB',flush=True)
