"""Rock pigeon body (wings are assembled from individual feathers at runtime)."""
import sys,json,numpy as np
from skimage import measure
sys.argv=['x','ginger',sys.argv[1]]
src=open(__file__.replace('pigeon.py','cat.py')).read().split("\ndef main():")[0]; exec(src)
def main(out):
    import bpy
    vox=.0008; F=Field((-3*vox,-.002,-.13),(.075,.27,.13),vox)
    J=dict(body=V(0,.125,-.02),chest=V(0,.135,.035),neck1=V(0,.160,.062),neck2=V(0,.190,.072),head=V(0,.214,.076),head_e=V(0,.214,.112),tail=V(0,.112,-.085),tail_e=V(0,.10,-.12),hip=V(.022,.095,-.005),ank=V(.024,.045,-.022),foot=V(.024,.006,-.004),foot_e=V(.024,.004,.02))
    F.ell(V(0,.124,-.012),(.044,.045,.076),.012,rot('x',-14)); F.ell(V(0,.136,.036),(.041,.046,.046),.022); F.ell(V(0,.112,-.072),(.026,.018,.040),.022,rot('x',-10))
    F.cone(V(0,.150,.052),V(0,.188,.070),.034,.0215,.018); F.cone(V(0,.188,.070),V(0,.212,.076),.0205,.0165,.008)
    F.ell(V(0,.2165,.081),(.0148,.0155,.0195),.006)
    F.cone(V(0,.2145,.097),V(0,.2085,.1165),.0046,.0017,.003); F.ell(V(.0022,.2168,.1015),(.0025,.0021,.0042),.001)    # bill + cere
    F.cone(J['hip'],V(.024,.066,-.014),.015,.0085,.014); F.cone(V(.024,.066,-.014),J['ank'],.0068,.0036,.003); F.cone(J['ank'],J['foot'],.0030,.0030,.001)
    for a,l in((-28,.026),(0,.031),(28,.026)): F.cone(J['foot'],J['foot']+V(np.sin(np.radians(a))*l,-.002,np.cos(np.radians(a))*l),.0030,.0018,.0012)
    F.cone(J['foot'],J['foot']+V(0,-.002,-.016),.0027,.0016,.0012)
    d=F.d;half=d[int(round(-F.lo[0]/vox)):];full=np.concatenate([half[:0:-1],half],0);org=V(-(half.shape[0]-1)*vox,F.lo[1],F.lo[2])
    v,f,_,_=measure.marching_cubes(full,0.0,spacing=(vox,)*3);v+=org
    bpy.ops.wm.read_factory_settings(use_empty=True);me=bpy.data.meshes.new('p');me.from_pydata(v.tolist(),[],f.tolist());ob=bpy.data.objects.new('p',me);bpy.context.collection.objects.link(ob);bpy.context.view_layer.objects.active=ob;ob.select_set(True)
    sm=ob.modifiers.new('s','SMOOTH');sm.factor=.4;sm.iterations=2;m=ob.modifiers.new('d','DECIMATE');m.ratio=7000/len(f)
    for md in('s','d'):bpy.ops.object.modifier_apply(modifier=md)
    N=len(me.vertices);co=np.empty(N*3);me.vertices.foreach_get('co',co);co=co.reshape(-1,3);fa=np.empty(len(me.polygons)*3,int);me.polygons.foreach_get('vertices',fa);fa=fa.reshape(-1,3)
    BN=[('body',None,'body','chest'),('neck1','body','neck1','neck2'),('neck2','neck1','neck2','head'),('head','neck2','head','head_e'),('tail','body','tail','tail_e')]
    for s in'LR':BN+=[('thigh'+s,'body','hip','ank'),('shank'+s,'thigh'+s,'ank','foot'),('foot'+s,'shank'+s,'foot','foot_e')]
    sg=lambda n:-1 if n[-1]=='R' else 1
    H=np.array([J[b[2]]*[sg(b[0]),1,1] for b in BN]);T=np.array([J[b[3]]*[sg(b[0]),1,1] for b in BN])
    def segd(p,a,b):ab=b-a;t=np.clip(((p-a)@ab)/(ab@ab),0,1);return np.linalg.norm(p-(a+t[:,None]*ab),axis=1)
    D=np.stack([segd(co,H[i],T[i]) for i in range(len(BN))],1);D[:,0]=np.maximum(D[:,0]-.032,0);D[:,1]-=.006
    for i,b in enumerate(BN):
        if b[0][-1] in'LR' and len(b[0])>4:D[(co[:,0]*sg(b[0])<.004),i]=1
        if b[0][:-1] in('thigh','shank','foot'):D[co[:,1]>.088,i]=1
    hd=co[:,1]>.205;D[hd]=1;D[hd,3]=0
    W=np.exp(-(np.maximum(D,0)/.009)**2)+1e-9;o4=np.argsort(-W,1)[:,:4];w4=np.take_along_axis(W,o4,1);w4/=w4.sum(1,keepdims=True)
    fn=np.cross(co[fa[:,1]]-co[fa[:,0]],co[fa[:,2]]-co[fa[:,0]]);nr=np.zeros((N,3));[np.add.at(nr,fa[:,i],fn) for i in range(3)];nr/=np.linalg.norm(nr,axis=1,keepdims=True)+1e-12
    R=lambda x,k:np.round(np.asarray(x)*k).astype(int).ravel().tolist()
    json.dump(dict(bones=[dict(n=b[0],p=[x[0] for x in BN].index(b[1]) if b[1] else -1,h=H[i].tolist(),t=T[i].tolist()) for i,b in enumerate(BN)],pos=R(co,1e5),nor=R(nr,1e3),idx=fa.ravel().tolist(),si=o4.ravel().tolist(),sw=R(w4,1e3)),open(out+'/pigeon.json','w'),separators=(',',':'));print('pigeon',N)
main(sys.argv[2])
