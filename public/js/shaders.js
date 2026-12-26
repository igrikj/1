// All GLSL. NL = number of torches (0 = player). Fog is single-scattered with shadow maps plus a cheap wide term for multiple scattering.
export const common = `
#define PI 3.14159265
const float WS=64.;
uniform vec3 uCam; uniform float uTime; uniform int uFrame; uniform vec4 uSnow; /* cover, fall, on clothes, thaw round the fire */
vec3 h3(uint n){ n=(n<<13U)^n; n=n*(n*n*15731U+789221U)+1376312589U; uvec3 k=n*uvec3(n,n*16807U,n*48271U); return vec3(k&uvec3(0x7fffffffU))/float(0x7fffffff); }
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+1.),f.x),f.y); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
`;
export const lights = `
uniform vec4 uLP[NL]; uniform vec4 uLD[NL]; uniform vec4 uLC[NL]; uniform mat4 uLM[NL]; uniform sampler2DArrayShadow uSh; uniform float uSig; uniform float uShT;
// LED reflector: hard hotspot, soft corona, faint wide spill, slightly dirty lens
float beam(int i,float c){ float a2=2.*(1.-c), h=uLC[i].w, co=uLD[i].w; float e=smoothstep(co,co+.03,c); return e*(exp(-a2/(h*h))+.11*exp(-a2/(h*h*6.))+.015*smoothstep(co-.02,mix(co,1.,.92),c)); }
float hg(float c,float g){ float g2=g*g; return (1.-g2)/(4.*PI*pow(1.+g2-2.*g*c,1.5)); }
float phase(float c){ return .85*hg(c,.80)+.15*hg(c,-.05); }
float shTap(int i,vec3 p){ vec4 q=uLM[i]*vec4(p,1.); if(q.w<=.02) return 1.; vec3 s=q.xyz/q.w*.5+.5; if(any(lessThan(s.xy,vec2(0)))||any(greaterThan(s.xy,vec2(1)))) return 1.; return texture(uSh,vec4(s.xy,float(i),s.z)); }
`;
const terr = `uniform sampler2D uHT; vec4 terr(vec2 p){ return textureLod(uHT,p/WS,0.); }\n`;
// ---- geometry ---------------------------------------------------------------------------------------------------
export const geoVS =
  common +
  terr +
  `
in vec3 aP; in vec3 aN; in vec2 aU; in vec4 aC; in vec4 aI0; in vec4 aI1; in vec4 aB; in vec4 aW;
uniform mat4 uVP; uniform vec3 uLo,uExt; uniform float uUm; uniform vec2 uSnap; uniform float uS,uSeed,uWind; uniform vec3 uFwd; uniform mat4 uBones[21]; uniform mat4 uM; uniform vec4 uCol;
out vec3 vP; out vec3 vN; out vec2 vU; out vec4 vC; out vec4 vX;
void main(){
#if defined(TERRAIN)
  vec2 p=aP.xy+uSnap; vec4 t=terr(p); vP=vec3(p.x,t.x,p.y); vN=normalize(vec3(-t.y,1.,-t.z)); vU=p; vC=vec4(1,0,0,0); vX=vec4(t.w,0,0,0);
#elif defined(LEAVES)
  // every leaf is derived from its index; the lattice wraps around the camera, so the carpet is endless and costs no CPU
  uint id=uint(gl_InstanceID)*2U+uint(uSeed); vec3 a=h3(id*7U+11U),b=h3(id*7U+401U),c=h3(id*13U+977U),d=h3(id*17U+3001U);
  vec2 ce=uCam.xz+uFwd.xz*uS*.36, q=a.xy*uS; q=ce+mod(q-ce+uS*.5,uS)-uS*.5; vec2 e=abs(q-ce)/(uS*.5); float fade=1.-smoothstep(.84,1.,max(e.x,e.y)); vec4 t=terr(q);
  float keep=step(a.z,t.w*1.15*(1.-.86*uSnow.x*uSnow.x)); vec3 pos=vec3(q.x,t.x,q.y); vec4 cl=uVP*vec4(pos,1.);
  if(keep*fade<=.01||cl.w<-.3||abs(cl.x)>cl.w*1.08+.3||abs(cl.y)>cl.w*1.08+.3){ gl_Position=vec4(2,2,2,1); vP=vN=vec3(0); vU=vec2(0); vC=vX=vec4(0); return; }
  float cell=floor(b.x*16.), sz=mix(.078,.135,b.y)*(cell>=8.&&cell<11.?1.18:1.)*mix(.3,1.,fade), cu=(b.z-.5)*2.1, cup=(c.x-.42)*1.0, tw=(c.y-.5)*1.1, up=step(.915,d.x);
  cu*=.45+.55*d.y; float x=aP.x*sz*.5,y=aP.y*sz*.5,z=cup*sz*aP.x*aP.x*.5+cu*aP.y*aP.y*sz*.25; float s=tw*aP.y,cs=cos(s),sn=sin(s); vec3 l=vec3(x*cs-z*sn,x*sn+z*cs,y); vec3 n=normalize(vec3(-2.*cup*aP.x-s,1.,-cu*aP.y));
  float ya=c.z*6.2832; vec3 nn=normalize(vec3(-t.y,1.,-t.z)+(vec3(d.yz,b.z)-.5)*vec3(.75,0.,.75)*(1.+up*4.5)); vec3 tx=normalize(cross(vec3(sin(ya),0.,cos(ya)),nn)),tz=cross(nn,tx);
  float lift=.003+d.z*d.z*.030+abs(cu)*sz*.10+up*sz*.32+max(0.,-cup)*sz*.2; vP=pos+nn*lift+tx*l.x+nn*l.y+tz*l.z; vN=normalize(tx*n.x+nn*n.y+tz*n.z);
  float j=floor(cell/4.),k=mod(cell,4.); vU=vec2((k+.5+aP.x*.494)/4.,1.-(j+.5-aP.y*.494)/4.); float age=h3(id*5U+77U).x; vC=vec4(mix(.42,1.12,age*age),lift*18.,.9,c.x); vX=vec4(t.w,sz,0,0);
#elif defined(TORCH)
  vP=(uM*vec4(uLo+aP*uExt,1.)).xyz; vN=normalize(mat3(uM)*aN); vU=aU; vC=aC; vX=vec4(0);
#elif defined(SKIN)
  mat4 M=uBones[int(aB.x)]*aW.x+uBones[int(aB.y)]*aW.y+uBones[int(aB.z)]*aW.z+uBones[int(aB.w)]*aW.w; vec3 r=uLo+aP*uExt; if(uCol.a>1.5) { float t=smoothstep(uCol.a-2.12,uCol.a-1.99,r.y); r+=aN*.036*t; r.z-=.012*t*step(aN.z,0.); } /* limb normals point inwards: this pulls the trouser tops in under the jacket */ vP=(M*vec4(r,1.)).xyz; vN=normalize(mat3(M)*aN); vU=aU*uUm; vC=aC; vX=vec4(r,0.);
#else
  vec3 l=(uLo+aP*uExt)*aI0.w; float c=aI1.x,s=aI1.y; mat3 Y=mat3(c,0,-s,0,1,0,s,0,c); vec3 o=Y*l; vP=aI0.xyz+o; vN=Y*aN; vec4 t0=terr(aI0.xz); float w=aI1.z>1.5?1.:aI1.z>.5?1.-smoothstep(.02,.9,l.y):1.;
  if(aI1.z>1.5){ vP.y+=dot(t0.yz,o.xz); vN=normalize(vN-vec3(t0.y,0.,t0.z)*vN.y*.8); } else vP.y+=(terr(vP.xz).x-t0.x)*w;
  float sw=aC.b*uWind*smoothstep(.2,2.5,l.y); vP.xz+=sw*vec2(sin(uTime*1.3+vP.x*1.7+vP.y),cos(uTime*1.1+vP.z*1.9))*.018; vU=aU*uUm; vC=aC; vX=vec4(aI1.w,l.y,terr(vP.xz).x,aI0.w);
#endif
  gl_Position=uVP*vec4(vP,1.);
}`;
export const geoFS =
  common +
  `
in vec3 vP; in vec3 vN; in vec2 vU; in vec4 vC; in vec4 vX; uniform sampler2D uA,uB,uA2,uB2; uniform vec4 uCol,uCol2; uniform vec4 uPar,uFx; uniform vec3 uLin; uniform float uH; uniform sampler3D uN3;
#ifndef DEPTH
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec3 bump(vec3 N,vec2 n,vec2 uv,float k){ vec3 P=vP-uCam, p1=dFdx(P),p2=dFdy(P); vec2 a=dFdx(uv),b=dFdy(uv); vec3 q=cross(p2,N),r=cross(N,p1),T=q*a.x+r*b.x,B=q*a.y+r*b.y; float m=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20)); n*=k; return normalize(T*m*n.x+B*m*n.y+N*sqrt(max(.04,1.-dot(n,n)))); }
// id: 0 solid, 1 foliage (x = translucency), 2 retroreflector, 3 emitter, 4 skin, 5 cloth.  ao scales the normal length.
uniform float uDull; // the one who is not a person: nothing on him answers the light
void put(vec3 al,float ro,vec3 N,float ao,float id,float x){ if(uDull>.5&&id==2.){ id=5.; x=.1; al*=.35; } o0=vec4(sqrt(clamp(al,0.,1.)),ro); o1=vec4(normalize(N)*mix(.25,1.,clamp(ao,0.,1.)),id+min(x,.98)); }
// normal from a height field given in metres, using screen derivatives of the surface position
vec3 relief(vec3 N,float h){ vec3 a=dFdx(vP),b=dFdy(vP),p=cross(b,N),q=cross(N,a); float d=dot(a,p); vec3 g=sign(d)*(dFdx(h)*p+dFdy(h)*q); return normalize(abs(d)*N-clamp(g,-abs(d)*1.5,abs(d)*1.5)); }
float ln(float d,float w){ float f=max(fwidth(d),1e-5); return 1.-smoothstep(w-f,w+f,abs(d)); }
float seg(vec2 p,vec2 a,vec2 b){ vec2 u=p-a,v=b-a; return length(u-v*clamp(dot(u,v)/dot(v,v),0.,1.)); }
uniform sampler2D uTr;
vec3 snowC(float d){ return mix(vec3(.50,.53,.60),vec3(.80,.82,.86),d); }
// snow that settled on top of things and was blown against one side of the trunks
void settle(inout vec3 a,inout float ro,inout vec3 N,vec3 g,float gh,float amt){ if(uSnow.x<=.01) return; float n=vn(vP.xz*6.+vP.y*4.)*.6+vn(vP.xz*31.+vP.y*23.)*.4; float k=smoothstep(.62,.80,g.y+(n-.5)*.7)*amt; k=max(k,smoothstep(.70,1.05,dot(g,vec3(.77,.15,.62))+(n-.5)*1.1)*.75*amt); k=max(k,smoothstep(.02,-.03,gh-.10*uSnow.x*(.5+n))*amt); k*=smoothstep(.05,.7,uSnow.x+n*.3-.1); a=mix(a,snowC(n),k); ro=mix(ro,.8,k); N=normalize(mix(N,g,k*.7)); }
vec4 S(sampler2D t,vec2 u){ vec4 c=texture(t,u); return vec4(c.rgb*c.rgb*(c.rgb*.3+.7),c.a); }
#endif
void main(){
#if defined(LEAVES)||defined(CARD)
  float al=texture(uA,vU).a; if(al<
  #ifdef DEPTH
  .5
  #else
  .42
  #endif
  ) discard;
#endif
#ifdef HAIR
  if(texture(uA,vU).a<.38) discard;
#endif
#ifdef VEST
  // the armholes are cut from the rest pose (uPar.xy = shoulder joint), so the edge stays clean while the cloth moves
  float cut=mix(uPar.x+.035,uPar.x-.070,smoothstep(uPar.y-.25,uPar.y-.09,vX.y))-abs(vX.x); if(cut<0.||texture(uA,vU).a<.5) discard;
#endif
#ifdef DEPTH
}
#else
  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 V=normalize(uCam-vP);
#if defined(TERRAIN)
  // two offset copies of the baked litter, switched by slow noise and by height, hide the 2 m tile
  vec2 u=vec2(vP.x,-vP.z)*.5; float k=vn(vP.xz*.55)*7., i=floor(k), f=k-i; vec2 oa=sin(vec2(3,7)*i)*3.7,ob=sin(vec2(3,7)*(i+1.))*3.7, dx=dFdx(u),dy=dFdy(u); vec4 ca=textureGrad(uA,u+oa,dx,dy),cb=textureGrad(uA,u+ob,dx,dy),na=textureGrad(uB,u+oa,dx,dy),nb=textureGrad(uB,u+ob,dx,dy);
  float m=smoothstep(-.12,.12,(f-.5)*2.+(cb.a-ca.a)*.8); vec4 c=mix(ca,cb,m), n=mix(na,nb,m); vec3 a=c.rgb*c.rgb;
  float big=vn(vP.xz*.9+7.),fine=vn(vP.xz*23.); float bare=smoothstep(.62,.18,vX.x+(c.a-.5)*.8+(big-.5)*.35); vec4 so=texture(uA2,u*.9+.13), sn=texture(uB2,u*.9+.13);
  vec3 soil=so.rgb*so.rgb; soil=mix(vec3(lum(soil)),soil,.8)*vec3(.40,.34,.30)*mix(.45,1.15,so.a)*mix(.7,1.1,big); a=mix(a*mix(.55,1.05,big),soil,bare); a=mix(vec3(lum(a)),a,.72)*vec3(.98,.88,.82);
  vec2 nx=mix(n.xy,sn.xy,bare)*2.-1.; N=normalize(N+vec3(nx.x,0.,-nx.y)*1.15); float ao=mix(n.z,sn.z,bare); float film=smoothstep(.45,.75,vn(vP.xz*3.7+11.)*.6+c.a*.5), ro=mix(mix(n.w*.92,.27,film*.8),mix(.45,.85,sn.w),bare); ao*=ao;
  if(uSnow.x>.01){ /* snow fills the hollows between the leaves first; feet press it down to them again */ vec3 g=normalize(vN); float n0=vn(vP.xz*1.7)*.55+vn(vP.xz*6.1)*.3+vn(vP.xz*29.)*.15, cv=smoothstep(.0,.30,uSnow.x*1.55-.62*n0-.34*mix(c.a,.4,bare)-.12); float far=1.-smoothstep(9.,16.,distance(vP,uCam)); vec2 e=vec2(1./float(textureSize(uTr,0).x),0.),tu=vP.xz/WS; float T=texture(uTr,tu).r*far; vec2 dT=vec2(texture(uTr,tu+e.xy).r-texture(uTr,tu-e.xy).r,texture(uTr,tu+e.yx).r-texture(uTr,tu-e.yx).r)*far;
    float h=.010*vn(vP.xz*13.)+.0035*vn(vP.xz*57.)+.0012*vn(vP.xz*210.); vec3 sN=normalize(relief(g,h)+vec3(dT.x,0.,dT.y)*2.6*cv); float px=smoothstep(.25,.8,T)*(1.-.30*uSnow.x); float k=cv*(1.-px*.85); vec3 sa=snowC(vn(vP.xz*23.))*mix(1.,.40,smoothstep(.1,.9,T)); a=mix(a,sa,k); float gl=step(.9965,h12(floor(vP.xz*330.)))*(1.-T)*far; ro=mix(ro,mix(.78,.16,gl),k); N=normalize(mix(N,sN+gl*(vec3(h12(floor(vP.xz*330.)+7.),0.,h12(floor(vP.xz*330.)+19.))-.5)*.9,k)); ao=mix(ao,1.-.7*smoothstep(.2,1.,T),k); }
  put(a,ro,N,ao,0.,0.);
#elif defined(LEAVES)
  vec4 c=S(uA,vU), n=texture(uB,vU); vec3 a=c.rgb*vC.x; float wet=vC.w; a=mix(vec3(lum(a)),a,.72)*vec3(.98,.86,.80)*mix(.96,.66,wet); float film=smoothstep(.30,.72,wet); float fz=smoothstep(.35,.9,uSnow.x*.9+vn(vP.xz*21.)*.55-.25)*step(.01,uSnow.x); a=mix(a,snowC(.8),fz*.8); film*=1.-fz; N=bump(N,n.xy*2.-1.,vU,mix(.95,.6,film)); put(a,mix(clamp(n.w,.42,.9),.13+.09*n.w,film),N,clamp(.42+vC.y,0.,1.),1.,n.z*.55);
#elif defined(CARD)
  vec4 c=S(uA,vU), n=texture(uB,vU); vec3 a=c.rgb*uCol.rgb*mix(.7,1.1,vX.x); a=mix(a,snowC(.9),uSnow.x*.8*smoothstep(.25,.8,abs(normalize(vN).y)*.6+vn(vP.xz*17.+vP.y*9.)*.6)); N=bump(N,n.xy*2.-1.,vU,.8); put(a,clamp(n.w*uPar.x,.25,1.),N,.85,1.,n.z*uPar.y);
#elif defined(BARK)
  vec4 c=S(uA,vU), n=texture(uB,vU); vec3 a=c.rgb*uCol.rgb; float ro=n.w; N=bump(N,n.xy*2.-1.,vU,uPar.x); a=mix(a,vec3(.105,.088,.066)*(.35+.9*c.a),vC.a);
  // moss climbs from the root collar and sits on upward faces; damp darkening near the ground
  float gh=vP.y-vX.z, up=max(N.y,0.), nz=vn(vU*vec2(7.,5.))*.6+vn(vP.xz*9.+vP.y*7.)*.4; float ms=smoothstep(.52,.80,nz+.55*vC.g*up+.38*exp(-max(gh,0.)*1.3)+.12*N.x-.22*vC.a+uPar.y); vec3 mc=mix(vec3(.012,.018,.006),vec3(.085,.098,.030),clamp(nz*c.a*1.5+.45*(vn(vU*vec2(90.,70.))-.4),0.,1.)); a=mix(a,mc,ms*.86); ro=mix(ro,.92,ms); a*=mix(.55,1.,smoothstep(-.05,.5,gh)); a=mix(vec3(lum(a)),a,.8);
  if(uPar.z>0.){ vec4 lt=texture(uA2,vP.xz*.5); float k=smoothstep(.0,.06,lt.a-1.05+uPar.z+.35*(vn(vP.xz*4.)-.5))*smoothstep(.70,.80,normalize(vN).y); vec3 lc=lt.rgb*lt.rgb; a=mix(a,mix(vec3(lum(lc)),lc,.62)*vec3(.80,.70,.64),k); ro=mix(ro,.5,k); }   // fallen leaves caught on top of logs and stumps
  if(uPar.w>0.){ /* roots: cracked skin, then the litter closes over them */ float cr=vn(vU*vec2(46.,9.)+vP.xz*3.)*.6+vn(vU*vec2(110.,31.))*.4; N=relief(N,vC.g*.010*cr+ms*.004*vn(vP.xz*140.+vP.y*90.)); a*=mix(1.,.55+.8*cr,vC.g);
    vec4 lt=texture(uA2,vP.xz*.5),ln2=texture(uB2,vP.xz*.5); vec3 g0=normalize(vN)*(gl_FrontFacing?1.:-1.); float k=smoothstep(-.02,.045,(lt.a-.5)*.14+uPar.w*(.35+1.1*vn(vP.xz*3.7))*smoothstep(.1,.8,g0.y+.35)-gh); vec3 lc=lt.rgb*lt.rgb; a=mix(a,mix(vec3(lum(lc)),lc,.62)*vec3(.80,.70,.64),k); ro=mix(ro,ln2.w,k); N=normalize(mix(N,g0+vec3(ln2.x-.5,0.,.5-ln2.y)*1.6,k)); ms*=1.-k; }
  settle(a,ro,N,normalize(vN)*(gl_FrontFacing?1.:-1.),gh,1.); put(a,clamp(ro,.3,1.),N,n.z*vC.r*mix(1.,.8,ms),0.,0.);
#elif defined(SCAN)
  // photoscans: own textures, wet near the soil, edges buried under the same litter as the ground around them
  vec4 c=S(uA,vU), n=texture(uB,vU); vec3 a=c.rgb*uCol.rgb*mix(.75,1.1,vX.x); float ro=n.w, gh=vP.y-vX.z, up=normalize(vN).y; N=bump(N,n.xy*2.-1.,vU,1.1); a*=mix(.62,1.,smoothstep(.0,.35,gh)); ro=mix(ro*.8,ro,smoothstep(.0,.4,gh+.3*(vn(vP.xz*5.)-.5))); a*=mix(.55,1.2,vn(vP.xz*6.+vP.y*9.)*.6+vn(vP.xz*47.+vP.y*61.)*.4);
  vec4 lt=texture(uA2,vP.xz*.5), ln2=texture(uB2,vP.xz*.5); float k=smoothstep(-.05,.10,(lt.a-.5)*.35+uPar.x*(.10+.22*vn(vP.xz*3.1))*smoothstep(.35,.8,up)-gh); vec3 lc=lt.rgb*lt.rgb; a=mix(a,mix(vec3(lum(lc)),lc,.62)*vec3(.80,.70,.64),k); ro=mix(ro,ln2.w,k); N=normalize(mix(N,normalize(vN)*(gl_FrontFacing?1.:-1.)+vec3(ln2.x-.5,0.,.5-ln2.y)*1.6,k));
  float damp=smoothstep(.62,.80,vn(vP.xz*13.+vP.y*19.)*.7+vn(vP.xz*71.+vP.y*53.)*.3); ro=mix(.88+.1*ro,.42,damp*(1.-k)*.7); a*=mix(1.,.6,damp); settle(a,ro,N,normalize(vN)*(gl_FrontFacing?1.:-1.),gh,1.-.75*step(.5,uPar.w)); if(uPar.w>.5) ro=n.w; put(a,uPar.y>.5?.55:clamp(ro,uPar.w>.5?.2:.42,1.),N,n.z*n.z*.9,uPar.y,uPar.z);
#elif defined(PLAIN)
  float v=vn(vP.xz*31.+vP.y*17.); vec3 a=vC.rgb*vC.rgb*uCol.rgb*mix(.6,1.25,v)*mix(.65,1.15,vX.x); a=mix(a,snowC(.9),uSnow.x*smoothstep(.45,.8,v*.6+abs(normalize(vN).y)*.5+.12*step(vX.y,.12))*.85); put(a,uPar.x>0.?uPar.x:.62,N,uPar.x>0.?1.:mix(.45,1.,smoothstep(0.,.12,vX.y)),uPar.x>0.?0.:1.,uPar.x>0.?0.:.45);
#elif defined(VEST)
  vec4 c=S(uA,vU), n=texture(uB,vU); float bi=1.-smoothstep(.009,.011,cut), r=n.x*(1.-bi); vec3 a=mix(c.rgb*(.75+.35*vn(vX.xy*14.)),vec3(.030,.032,.028),bi); N=relief(N,.0016*max(smoothstep(.2,.6,r),bi)); put(a,n.w,N,n.z,r>.45?2.:5.,r>.45?r*.95:.2);
#elif defined(SKINM)
  vec4 c=S(uA,vU); put(c.rgb*vec3(.80,.72,.68),.48,N,1.,4.,.5);
#elif defined(HAIR)
  vec4 c=texture(uA,vU); vec3 a=uCol.rgb*vC.r*(.25+1.5*c.r*c.r); put(a,mix(.62,.40,c.r),N,mix(.55,1.,c.r),1.,.12);
#elif defined(TORCH)
  float lens=step(.985,vC.r); if(lens>.5&&vC.g>.5) put(vec3(1),.2,N,1.,3.,uPar.z); else { float kn=step(.5,fract(vU.x*22.))*step(.5,fract(vU.y*60.)); put(vec3(.022),.34+.2*kn*vC.b,N,1.,0.,0.); }
#else
  // cloth, knit, leather, pack: vertex colour x material colour, creases from the drape, fibre noise, reflective piping
  if(uDull>1.5){ o0=vec4(.95,.95,.9,.2); o1=vec4(N,2.9); return; } // his eyes do
  vec3 q=vX.xyz; if(uCol.a>1.5&&q.y>uCol.a-1.975) discard; // trouser tops hide under the jacket
  float w=vn(vU*uPar.w), g=vn(q.xy*11.+q.z*7.), d1=vn(vU*uPar.w*.23+4.); vec3 bc=uCol.rgb; float lin=uFx.w; if(uFx.z!=0.) bc=mix(bc,uCol2.rgb,step(0.,(q.y-uFx.y+.006*sin(q.x*9.+q.z*7.))*uFx.z));
  if(lin>0.){ /* turned inside out: checked flannel lining, raw seams */ vec2 p=vU*vec2(9.,9.),e=fract(p); float s1=smoothstep(.30,.34,e.x)*(1.-smoothstep(.66,.70,e.x)),s2=smoothstep(.30,.34,e.y)*(1.-smoothstep(.66,.70,e.y)); bc=mix(vec3(.50,.42,.30),uLin,s1*.55+s2*.45); bc*=1.-.5*(1.-smoothstep(.0,.03,abs(fract(vU.x*2.6)-.5)))*step(.5,1.-uPar.z); }
  vec3 a=bc*(uPar.z>.5?vC.rgb:vec3(1.))*mix(.72,1.22,w)*mix(.78,1.12,g); vec2 n=vec2(w-vn(vU*uPar.w+vec2(.35,0.)),w-vn(vU*uPar.w+vec2(0.,.35))); N=normalize(N+(dFdx(vP)*0.+vec3(n.x,n.y,n.x-n.y))*.22*uPar.y); float mud=smoothstep(.55,.05,q.y+.25*(d1-.5)); a=mix(a,vec3(.045,.032,.022),mud*.65*step(.5,uCol.a));
  if(uFx.x>0.&&lin<=0.){ /* quilted down: puffed tubes between stitched lines */ float t=fract(vU.y/uFx.x),m=min(t,1.-t); N=relief(N,.011*sqrt(max(0.,1.-pow(2.*t-1.,2.)))*(.8+.4*vn(vU*vec2(26.,1.)+floor(vU.y/uFx.x)*7.))+.0016*vn(vU*vec2(60.,34.))); a*=mix(.45,1.,smoothstep(0.,.16,m)); }
  if(uCol.a>.85&&uCol.a<.95&&lin<=0.){ q/=uH; // jacket: zip, storm flap, yoke, hem channel, welt pockets
    vec2 p=vec2(abs(q.x),q.y); float fr=smoothstep(0.,.03,q.z), zp=fr*ln(p.x,.0045), fl=fr*ln(p.x-.026,.0012), yk=ln(q.y-1.345+q.x*q.x*.9*(1.-fr),.0013), hm=ln(q.y-.885,.0013), pk=seg(p,vec2(.085,1.075),vec2(.140,.955)), pw=fr*(1.-smoothstep(.009,.0105,pk)), pe=fr*ln(pk-.010,.0014), cp=max(abs(q.x-.092)-.036,abs(q.y-1.235)-.045), ce=fr*ln(cp,.0013);
    float sm=max(max(fl,yk),max(hm,max(pe,ce))); a*=1.-.55*sm; a=mix(a,vec3(.012)*(.6+1.2*step(.5,fract(q.y*210.))),zp); N=relief(N,-.0022*sm+.0018*pw+.0016*fr*step(p.x,.026)-.0012*zp); }
  else if(uCol.a>.65&&uCol.a<.75){ // pack: lid, webbing ladder, compression straps, front zip
    vec2 u=vec2(abs(vU.x-.5),vU.y); float wb=0.; for(int k=0;k<4;k++) wb=max(wb,step(u.x,.105)*ln(u.y-.30-.065*float(k),.011)); wb=max(wb,ln(u.x-.135,.0085)*step(u.y,.80)); float ld=ln(u.y-.80,.004), zp=ln(length((u-vec2(0.,.60))*vec2(1.,.75))-.118,.003)*step(.60,u.y); a=mix(a,vec3(.014,.015,.013)*(.7+.6*step(.5,fract(vU.x*160.))),wb); a*=1.-.6*max(ld,zp); N=relief(N,.0035*wb-.0035*ld-.002*zp); }
  float id=5.,x=.1; if(uPar.z<-.5){ float b=smoothstep(.006,.0,abs(vU.y-(-uPar.z-1.))-.016); if(b>.5&&lin<=0.){ id=2.; x=.75; a=vec3(.42); } } float ro=uPar.x; if(uSnow.z>.01){ float k=smoothstep(.55,.95,normalize(vN).y+(d1-.5)*.7)*uSnow.z*step(.9,vX.y); a=mix(a,snowC(w),k); ro=mix(ro,.8,k); id=k>.5?0.:id; } put(a,ro,N,.95,id,x);
#endif
}
#endif`;
// ---- screen passes ------------------------------------------------------------------------------------------------
export const fsVS = `out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0,1); }`;
const gbuf = `uniform sampler2D uG0,uG1,uZ; uniform mat4 uIVP; uniform vec2 uRes; vec3 wpos(vec2 u,float z){ vec4 p=uIVP*vec4(vec3(u,z)*2.-1.,1.); return p.xyz/p.w; }\n`;
export const lightFS =
  common +
  lights +
  gbuf +
  `
in vec2 uv; out vec4 o; uniform mat4 uVP; uniform vec4 uVPL[NL]; uniform vec3 uAmb; uniform float uCS; uniform vec4 uBP[NB],uBC[NB];
float contact(vec3 P,vec3 L,float len,float j){ vec4 a=uVP*vec4(P,1.),b=uVP*vec4(P+L*len,1.); float occ=0.; for(int k=0;k<CSN;k++){ float t=(float(k)+j)/float(CSN); t*=t; vec4 q=mix(a,b,t); vec3 s=q.xyz/q.w*.5+.5; if(any(lessThan(s.xy,vec2(0)))||any(greaterThan(s.xy,vec2(1)))) break; float z=textureLod(uZ,s.xy,0.).r; float n=.05,f=60.; float lz=2.*n*f/(f+n-(z*2.-1.)*(f-n)), d=q.w-lz; if(d>.004+.0012*q.w&&d<.07+len*t*.7) occ=max(occ,1.-t*t*.8); } return 1.-occ; }
void main(){
  float z=texelFetch(uZ,ivec2(gl_FragCoord.xy),0).r; if(z>=1.){ o=vec4(0); return; }
  vec4 g0=texelFetch(uG0,ivec2(gl_FragCoord.xy),0),g1=texelFetch(uG1,ivec2(gl_FragCoord.xy),0); vec3 A=g0.rgb*g0.rgb,P=wpos(uv,z),V=normalize(uCam-P); float nl=length(g1.xyz); vec3 N=g1.xyz/max(nl,1e-4); float ao=clamp((nl-.25)/.75,0.,1.),id=floor(g1.w),x=fract(g1.w); float ro=max(g0.a,.13),al=ro*ro,vd=distance(uCam,P); float j=ign(gl_FragCoord.xy+float(uFrame%16)*5.588);
  if(dot(N,V)<0.) N=normalize(N-V*dot(N,V)*1.02); float nv=clamp(dot(N,V),.03,1.); vec3 sum=vec3(0);
  float ang=j*6.2832; mat2 rot=mat2(cos(ang),sin(ang),-sin(ang),cos(ang));
  for(int i=0;i<NL;i++){ if(uLP[i].w<=0.) continue; vec3 Lv=uLP[i].xyz-P; float d2=dot(Lv,Lv),d=sqrt(d2); vec3 L=Lv/d; float c=dot(-L,uLD[i].xyz),pr=beam(i,c);
    // bounce off whatever the beam hits + glow of the lit fog itself: soft, unshadowed
    vec3 Bv=uVPL[i].xyz-P; float b2=dot(Bv,Bv)+.35; vec3 Bn=normalize(Bv); sum+=A*ao*uLC[i].rgb*uLP[i].w*uVPL[i].w*vec3(1.,.86,.70)*max(0.,dot(N,Bn)*.6+.4)/b2*exp(-uSig*sqrt(b2));
    if(id==3.){ if(d<.09){ float cv=dot(normalize(uCam-P),uLD[i].xyz); sum+=uLC[i].rgb*uLP[i].w*(beam(i,cv)*260.+.6); } continue; }
    if(pr<1e-4) continue; vec3 E=uLC[i].rgb*uLP[i].w*pr*exp(-uSig*d)/max(d2,.02); if(lum(E)<2e-6) continue; float ndl=dot(N,L); float front=clamp(ndl,0.,1.); bool thin=id==1.; if(front<=0.&&!thin) continue;
    vec3 Pb=P+N*(.006+.004*d)*(ndl>0.?1.:-1.)+L*.012; float s=0.; vec4 q=uLM[i]*vec4(Pb,1.); vec3 sp=q.xyz/q.w*.5+.5; sp.z-=.00012; float r=uShT*(1.4+.6*float(i==0)); for(int k=0;k<SHN;k++){ float fk=(float(k)+.5)/float(SHN); vec2 of=rot*(vec2(cos(float(k)*2.39996),sin(float(k)*2.39996))*sqrt(fk))*r; s+=texture(uSh,vec4(sp.xy+of,float(i),sp.z)); } s/=float(SHN); if(s<=.002) continue;
    if(uCS>0.&&vd<11.) s*=contact(P+N*.004,L,mix(.10,.32,smoothstep(1.,8.,vd)),j);
    vec3 H=normalize(L+V); float nh=clamp(dot(N,H),0.,1.),vh=clamp(dot(V,H),0.,1.); float D=al*al/(PI*pow(nh*nh*(al*al-1.)+1.,2.)),kk=al*.5,G=.25/((front*(1.-kk)+kk)*(nv*(1.-kk)+kk)),F=.04+.96*pow(1.-vh,5.); float fd=.5+2.*vh*vh*ro; float df=mix(1.,(1.+(fd-1.)*pow(1.-front,5.))*(1.+(fd-1.)*pow(1.-nv,5.)),.8)/PI;
    vec3 f=A*df*front*mix(.35,1.,ao)+vec3(min(D*G*F*1.5,60.)*front*mix(.4,1.,ao));
    if(thin) f+=A*sqrt(A+.02)*vec3(1.25,1.,.62)*x*max(-ndl*.85+.15,0.)*1.3; if(id==4.) f+=A*vec3(1.,.42,.25)*max(0.,ndl*.5+.18)*.14; if(id==5.) f+=A*pow(1.-nv,3.)*front*.4;
    if(id==2.){ float an=acos(clamp(dot(V,L),-1.,1.)); f=vec3(.92,.96,1.)*x*(58.*exp(-an/.045)+9.*exp(-an/.20)+.28)*pow(max(dot(N,L),0.),.7)+A*front*.2; }
    sum+=E*s*f; }
  for(int i=0;i<NB;i++){ if(uBP[i].w<=0.) continue; vec3 L=uBP[i].xyz-P; float d2=dot(L,L),d=sqrt(d2); L/=d; float nd=dot(N,L); float f=max(nd,0.)*.85+(id==1.?.35*max(-nd,0.):0.)+.10; if(id==2.) f+=6.*x*pow(max(dot(L,V),0.),60.); sum+=A*ao*uBC[i].rgb*uBP[i].w*f/(d2+uBC[i].w)*exp(-uSig*d)*.32; }
  sum+=A*uAmb*ao*(.55+.45*N.y); o=vec4(sum,1.);
}`;
export const fogFS =
  common +
  lights +
  gbuf +
  `
in vec2 uv; out vec4 o; uniform sampler3D uN3; uniform vec3 uAmb; uniform float uGl,uVar; uniform vec4 uBP[NB],uBC[NB];
float dens(vec3 p){ vec3 w=vec3(uTime*.045,-uTime*.008,uTime*.028); float a=texture(uN3,p*.105+w).r, b=texture(uN3,p*.37-w*1.7).g; float h=exp(-max(p.y+.4,0.)*.16); return max(.12,mix(1.,.10+2.1*smoothstep(.22,.80,a*.72+b*.34),uVar))*mix(.62,1.22,h); }
void main(){
  ivec2 fp=ivec2(gl_FragCoord.xy)*VDIV+(VDIV/2); vec2 u=(vec2(fp)+.5)/uRes; float z=texelFetch(uZ,min(fp,ivec2(uRes)-1),0).r; vec3 P=wpos(u,min(z,.99999)),R=P-uCam; float tm=min(length(R),42.); R=normalize(R); float j0=ign(gl_FragCoord.xy+float(uFrame%32)*5.588238); vec3 sum=vec3(0);
  for(int i=0;i<NL;i++){ if(uLP[i].w<=0.) continue; vec3 Lp=uLP[i].xyz,O=uCam-Lp,Ax=uLD[i].xyz; vec3 Lc=uLC[i].rgb*uLP[i].w; float dl=-dot(O,R),dist=sqrt(max(dot(O,O)-dl*dl,1e-5));
    // wide unshadowed halo: light that scattered more than once
    float A0=atan(-dl,dist),A1=atan(tm-dl,dist); float nearT=clamp(dl,0.,tm); sum+=Lc*uGl*(A1-A0)/max(dist,.06)*exp(-uSig*.75*(nearT+dist));
    // ray / cone interval, then equi-angular samples towards the lamp
    float co=mix(uLD[i].w,1.,.05),c2=co*co,rd=dot(R,Ax),od=dot(O,Ax),a=rd*rd-c2,b=2.*(rd*od-dot(O,R)*c2),c=od*od-dot(O,O)*c2,t0=0.,t1=tm,ds=b*b-4.*a*c;
    if(ds<=0.){ if(a<0.||od<0.) continue; } else { float s=sqrt(ds),r0=(-b-s)/(2.*a),r1=(-b+s)/(2.*a); if(a<0.){ float q=r0; r0=min(q,r1); r1=max(q,r1); if(od+rd*(r0+r1)*.5<=0.) continue; t0=max(0.,r0); t1=min(tm,r1); } else if(rd>0.) t0=max(0.,max(r0,r1)); else t1=min(tm,min(r0,r1)); }
    if(t1<=t0) continue; float a0=atan(t0-dl,dist),a1=atan(t1-dl,dist); float j=fract(j0+float(i)*.381966); vec3 acc=vec3(0);
    for(int k=0;k<VST;k++){ float e=(float(k)+j)/float(VST); float th=mix(a0,a1,e),t=clamp(dl+dist*tan(th),0.,tm); vec3 X=uCam+R*t,lv=X-Lp; float d=max(length(lv),1e-3); vec3 l=lv/d; float pr=beam(i,dot(l,Ax)); if(pr<2e-4) continue; float s=shTap(i,X-l*.05); if(s<=0.) continue; if(i==0) pr*=.30+.45*smoothstep(.3,2.2,d); acc+=pr*s*phase(dot(l,-R))*dens(X)*exp(-uSig*(d+t)); }
    sum+=Lc*acc*(a1-a0)/(dist*float(VST)); }
  for(int i=0;i<NB;i++){ if(uBP[i].w<=0.) continue; vec3 O=uCam-uBP[i].xyz; float dl=-dot(O,R),ds=sqrt(max(dot(O,O)-dl*dl,1e-5)); float A0=atan(-dl,ds),A1=atan(tm-dl,ds); sum+=uBC[i].rgb*uBP[i].w*.055*(A1-A0)/max(ds,uBC[i].w*1.6)*exp(-uSig*(clamp(dl,0.,tm)*.8+ds)); }
  float T=exp(-uSig*tm); vec3 am=uAmb*(1.-T)*(.72+.5*texture(uN3,(uCam+R*min(tm,7.))*.05+vec3(uTime*.012)).r); o=vec4(sum*uSig*.985+am,T);
}`;
export const compFS =
  common +
  gbuf +
  `
in vec2 uv; out vec4 o; uniform sampler2D uL,uF; uniform vec2 uFr; uniform float uSig;
vec3 ok(vec3 c){ return any(isnan(c))||any(isinf(c))?vec3(0):min(c,vec3(6e3)); }
float lz(float z){ return 2.*.05*60./(60.05-(z*2.-1.)*59.95); }
void main(){ float z=texelFetch(uZ,ivec2(gl_FragCoord.xy),0).r,d=lz(z); vec2 q=uv*uFr-.5; ivec2 b=ivec2(floor(q)); vec2 f=fract(q); vec4 s=vec4(0); float ws=0.; for(int k=0;k<4;k++){ ivec2 c=ivec2(k&1,k>>1),p=clamp(b+c,ivec2(0),ivec2(uFr)-1); float dz=lz(texelFetch(uZ,min(p*VDIV+VDIV/2,ivec2(uRes)-1),0).r); float w=(c.x==1?f.x:1.-f.x)*(c.y==1?f.y:1.-f.y)*(1e-3+1./(1.+pow(abs(dz-d)*6./(.3+.1*d),2.)))+1e-5; s+=vec4(ok(texelFetch(uF,p,0).rgb),1.)*w; ws+=w; } s/=ws; vec3 L=ok(texelFetch(uL,ivec2(gl_FragCoord.xy),0).rgb); o=vec4(L*exp(-uSig*min(d,42.))*(z<1.?1.:0.)+s.rgb,1.); }`;
// lens glare discs and drifting droplets, both drawn as points into the HDR frame
export const ptVS =
  common +
  lights +
  `
uniform mat4 uVP; uniform vec2 uRes; uniform sampler2D uZ; uniform float uKind,uPx; uniform vec4 uPf[NP]; uniform float uPa[NP]; uniform vec4 uBP[NB],uBC[NB]; uniform vec3 uAmb; out vec4 vC; out float vS; flat out vec3 vM;
void main(){ vC=vec4(0); vS=1.; vM=vec3(0,0,1); gl_Position=vec4(2,2,2,1); gl_PointSize=1.;
  if(uKind<.5){ int i=gl_VertexID; if(uLP[i].w<=0.) return; vec3 p=uLP[i].xyz+uLD[i].xyz*.012; vec4 q=uVP*vec4(p,1.); if(q.w<.3) return; vec3 v=uCam-p; float d=length(v),c=dot(v/d,uLD[i].xyz); vec2 s=q.xy/q.w*.5+.5; if(any(lessThan(s,vec2(0)))||any(greaterThan(s,vec2(1)))) return; float vis=0.; for(int k=0;k<9;k++){ vec2 o=vec2(float(k%3)-1.,float(k/3)-1.)*1.2/uRes; vis+=step(q.z/q.w*.5+.5-.00035,textureLod(uZ,s+o,0.).r); } vis/=9.; if(vis<=0.) return;
    float r=.022*uPx/q.w,R=max(r,1.1); gl_Position=q; gl_PointSize=min(R*5.,300.); float I=(beam(i,c)*420.+.75*smoothstep(-.35,.6,c))*(r*r)/(R*R); vC=vec4(uLC[i].rgb*uLP[i].w*I*exp(-uSig*d)*vis,1.); vS=R*2./gl_PointSize; }
  else if(uKind>3.5){ int i=gl_VertexID; if(uBP[i].w<=0.||uBC[i].w>.2) return; vec4 q=uVP*vec4(uBP[i].xyz,1.); if(q.w<.2) return; float d=distance(uCam,uBP[i].xyz), r=.030*uPx/q.w; gl_Position=q; gl_PointSize=max(r*2.,2.); vC=vec4(uBC[i].rgb*uBP[i].w*30.*min(1.,r*r)*exp(-uSig*d),2.); vS=q.w-.12; }
  else if(uKind>2.5){ int j=gl_VertexID; vec4 pf=uPf[j]; if(uPa[j]<=0.) return; vec4 q=uVP*vec4(pf.xyz,1.); if(q.w<.10) return; vec3 E=vec3(0); for(int i=0;i<NL;i++){ if(uLP[i].w<=0.) continue; vec3 l=pf.xyz-uLP[i].xyz; float d2=dot(l,l),d=sqrt(d2); l/=d; float b=beam(i,dot(l,uLD[i].xyz)); if(b<1e-4) continue; E+=uLC[i].rgb*uLP[i].w*b*shTap(i,pf.xyz)*(phase(dot(l,normalize(uCam-pf.xyz)))+.04)/max(d2,.08)*exp(-uSig*d); }
    for(int i=0;i<NB;i++) if(uBP[i].w>0.){ vec3 l=pf.xyz-uBP[i].xyz; E+=uBC[i].rgb*uBP[i].w*.05/(dot(l,l)+uBC[i].w); } float R=pf.w*uPx/q.w; gl_Position=q; gl_PointSize=min(R*2.,420.); vC=vec4(E*uPa[j]*exp(-uSig*q.w)*min(1.,q.w*3.-.3),3.); vS=q.w+float(j)*100.; }
  else if(uKind>1.5){ uint n=uint(gl_VertexID); vec3 h=h3(n*3U+5U),g=h3(n*11U+91U); float B=9.; vec3 p=h*B+vec3(.35,-1.05-.55*g.x,.22)*uTime+.16*sin(uTime*(.7+1.3*g)+h*6.); vec3 ce=uCam+normalize(vec3(uVP[0][3],uVP[1][3],uVP[2][3]))*2.6; p=ce+mod(p-ce+B*.5,B)-B*.5; vec4 q=uVP*vec4(p,1.); if(q.w<.18||h.y>uSnow.y+.001) return; vec3 E=uAmb*.6; for(int i=0;i<NL;i++){ if(uLP[i].w<=0.) continue; vec3 l=p-uLP[i].xyz; float d2=dot(l,l),d=sqrt(d2); l/=d; float b=beam(i,dot(l,uLD[i].xyz)); if(b<1e-4) continue; E+=uLC[i].rgb*uLP[i].w*b*shTap(i,p)*(.12+phase(dot(l,normalize(uCam-p)))*.5)/max(d2,.12)*exp(-uSig*d); }
    for(int i=0;i<NB;i++) if(uBP[i].w>0.){ vec3 l=p-uBP[i].xyz; E+=uBC[i].rgb*uBP[i].w*.08/(dot(l,l)+uBC[i].w); } float sz=mix(.0024,.0066,g.y*g.y)*uPx/q.w,co=abs(1.-2.2/q.w)*uPx*.0010,R=max(length(vec2(sz,co)),.8); /* the shutter is open while it falls: a short streak */ vec3 V=vec3(.35,-1.05-.55*g.x,.22)*.011; vec2 m=vec2(dot(V,normalize(vec3(uVP[0][0],uVP[1][0],uVP[2][0]))),dot(V,normalize(vec3(uVP[0][1],uVP[1][1],uVP[2][1]))))*uPx/q.w; float ml=min(length(m),60.); m=normalize(m+1e-6)*ml; gl_Position=q; gl_PointSize=min((R+ml)*2.,160.); vM=vec3(m,R)/(R+ml); vC=vec4(E*4.6*(sz*sz)/(R*R)/(1.+.45*ml/R)*exp(-uSig*q.w),2.); vS=q.w; }
  else { vec3 h=h3(uint(gl_VertexID)*3U+5U),g=h3(uint(gl_VertexID)*11U+91U); float B=5.; vec3 p=h*B+vec3(.10,-.09-.10*g.x,.06)*uTime+.05*sin(uTime*(.6+g)+h*6.); p=uCam+mod(p-uCam+B*.5,B)-B*.5; vec4 q=uVP*vec4(p,1.); if(q.w<.12) return; vec3 E=vec3(0); for(int i=0;i<NL;i++){ if(uLP[i].w<=0.) continue; vec3 l=p-uLP[i].xyz; float d2=dot(l,l),d=sqrt(d2); l/=d; float b=beam(i,dot(l,uLD[i].xyz)); if(b<1e-3) continue; E+=uLC[i].rgb*uLP[i].w*b*shTap(i,p)*(phase(dot(l,normalize(uCam-p)))+.03)/max(d2,.05)*exp(-uSig*d); }
    float sz=mix(.0008,.0022,g.y*g.y)*uPx/q.w, co=abs(1.-2.2/q.w)*uPx*.0011, R=max(length(vec2(sz,co)),.75); gl_Position=q; gl_PointSize=min(R*2.,40.); vC=vec4(E*2.2*(sz*sz)/(R*R)*exp(-uSig*q.w),2.); vS=q.w; } }`;
export const ptFS = `in vec4 vC; in float vS; flat in vec3 vM; out vec4 o; uniform sampler2D uZ; uniform sampler3D uN3; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=dot(p,p); if(r>1.) discard; if(vC.a>2.5){ float j=floor(vS/100.),w=vS-j*100.; float z=texelFetch(uZ,ivec2(gl_FragCoord.xy),0).r,d=6./(60.05-(z*2.-1.)*59.95); float n=texture(uN3,vec3(p*.13+j*.31,j*.137+w*.05)).g*.62+texture(uN3,vec3(p*.34-j*.17,j*.29)).r*.38; float f=1.-r; o=vec4(vC.rgb*.62*f*f*f*smoothstep(.36,.72,n+.08*f)*clamp((d-w)*8.+.6,0.,1.),0.); return; } if(vC.a<1.5){ float q=sqrt(r)/vS; o=vec4(vC.rgb*(exp(-q*q*1.4)+.004/(.05+r*4.)*(1.-r)),0.); } else { float z=texelFetch(uZ,ivec2(gl_FragCoord.xy),0).r; float d=6./(60.05-(z*2.-1.)*59.95); if(d<vS) discard; vec2 u=vec2(p.x,-p.y); u-=vM.xy*clamp(dot(u,vM.xy)/max(dot(vM.xy,vM.xy),1e-6),-1.,1.); o=vec4(vC.rgb*smoothstep(1.,.15,dot(u,u)/(vM.z*vM.z)),0.); } }`;
export const taaFS =
  common +
  gbuf +
  `
in vec2 uv; out vec4 o; uniform sampler2D uC,uH; uniform mat4 uPVP,uCVP; uniform float uK;
vec3 tm(vec3 c){ return c/(1.+lum(c)*uK); } vec3 it(vec3 c){ return c/max(1.-lum(c)*uK,1e-4); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec3 m=vec3(0),s=vec3(0),c0=vec3(0); float zm=1.; ivec2 mx=ivec2(uRes)-1; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(p+ivec2(x,y),ivec2(0),mx); vec3 c=tm(texelFetch(uC,q,0).rgb); if(x==0&&y==0) c0=c; m+=c; s+=c*c; zm=min(zm,texelFetch(uZ,q,0).r); } m/=9.; s=sqrt(max(s/9.-m*m,0.));
  vec3 W=wpos(uv,zm); vec4 h=uPVP*vec4(W,1.),n0=uCVP*vec4(W,1.); vec2 hu=uv-(n0.xy/n0.w-h.xy/h.w)*.5; float bad=(h.w<=0.||any(lessThan(hu,vec2(0)))||any(greaterThan(hu,vec2(1))))?1.:0.; 
  vec2 tp=hu*uRes,tc=floor(tp-.5)+.5,f=tp-tc,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2; vec2 t0=(tc-1.)/uRes,t3=(tc+2.)/uRes,t12=(tc+w2/w12)/uRes; vec4 H=vec4(textureLod(uH,vec2(t12.x,t0.y),0.).rgb,1.)*(w12.x*w0.y)+vec4(textureLod(uH,vec2(t0.x,t12.y),0.).rgb,1.)*(w0.x*w12.y)+vec4(textureLod(uH,t12,0.).rgb,1.)*(w12.x*w12.y)+vec4(textureLod(uH,vec2(t3.x,t12.y),0.).rgb,1.)*(w3.x*w12.y)+vec4(textureLod(uH,vec2(t12.x,t3.y),0.).rgb,1.)*(w12.x*w3.y);
  vec3 hc=tm(max(H.rgb/H.w,0.)); hc=clamp(hc,m-s*1.35,m+s*1.35); float k=mix(BLEND,1.,bad); o=vec4(it(mix(hc,c0,k)),1.); }`;
export const downFS =
  common +
  `in vec2 uv; out vec4 o; uniform sampler2D uT; uniform float uFirst; void main(){ vec2 t=1./vec2(textureSize(uT,0)); vec3 s=vec3(0); float w=0.; for(int k=0;k<4;k++){ vec2 q=vec2(k&1,k>>1)*2.-1.; vec3 c=textureLod(uT,uv+q*t,0.).rgb; float a=uFirst>0.?1./(1.+lum(c)*uFirst):1.; s+=c*a; w+=a; } o=vec4(s/w,1.); }`;
export const upFS =
  common +
  `in vec2 uv; out vec4 o; uniform sampler2D uT,uT2; uniform float uR; void main(){ vec2 t=1./vec2(textureSize(uT,0)); vec3 s=textureLod(uT,uv,0.).rgb*4.; for(int k=0;k<4;k++){ vec2 q=vec2(k&1,k>>1)*2.-1.; s+=textureLod(uT,uv+q*t,0.).rgb; s+=2.*textureLod(uT,uv+(k<2?vec2(q.x,0):vec2(0,q.x))*t,0.).rgb; } o=vec4(mix(textureLod(uT2,uv,0.).rgb,s/16.,uR),1.); }`;
export const expFS =
  common +
  `in vec2 uv; out vec4 o; uniform sampler2D uT,uP; uniform float uDt,uReset; uniform vec3 uKey; void main(){ float s=0.,w=0.; for(int y=0;y<12;y++)for(int x=0;x<12;x++){ vec2 u=(vec2(x,y)+.5)/12.; float k=exp(-dot(u-vec2(.5,.45),u-vec2(.5,.45))*5.); s+=log2(lum(textureLod(uT,u,0.).rgb)+1e-6)*k; w+=k; } float e=clamp(uKey.x/exp2(s/w),uKey.y,uKey.z),p=texelFetch(uP,ivec2(0),0).r; if(uReset>.5||p<=0.) p=e; float r=e<p?6.:1.6; o=vec4(exp2(mix(log2(p),log2(e),1.-exp(-uDt*r)))); }`;
// ---- the camera: glass, sensor, tone curve -----------------------------------------------------------------------
export const camFS =
  common +
  `
in vec2 uv; out vec4 o; uniform sampler2D uT,uBl,uE,uZ; uniform mat4 uIVP,uPVP; uniform vec2 uRes; uniform float uDist,uMB,uNoise,uAsp,uBloom; uniform float uSd;
vec2 lens(vec2 u,float k){ vec2 c=(u-.5)*vec2(uAsp,1.); float rm=.25*(uAsp*uAsp+1.),r=dot(c,c)/rm; c*=(1.+k*r+.35*k*r*r)/(1.+1.35*k); return c/vec2(uAsp,1.)+.5; }
vec3 curve(vec3 x){ x=max(x,0.); x*=1.25; vec3 a=x*(2.70*x+.012),b=x*(2.62*x+.60)+.19; return clamp(a/b,0.,1.); }
void main(){
  vec2 u=lens(uv,uDist); float z=textureLod(uZ,u,0.).r; vec4 w=uIVP*vec4(vec3(u,min(z,.99995))*2.-1.,1.); w/=w.w; vec4 h=uPVP*vec4(w.xyz,1.); vec2 ve=(u-(h.xy/h.w*.5+.5))*uMB; float L=length(ve); if(L>.05) ve*=.05/L; float j=ign(gl_FragCoord.xy+uSd*3.7)-.5; vec2 ca=(u-.5)*dot(u-.5,u-.5)*.010; vec3 c=vec3(0);
  for(int k=0;k<MBN;k++){ vec2 q=u-ve*((float(k)+j+.5)/float(MBN)-.5); c+=vec3(textureLod(uT,q+ca,0.).r,textureLod(uT,q,0.).g,textureLod(uT,q-ca,0.).b); } c/=float(MBN); vec3 bl=textureLod(uBl,u,0.).rgb; c=mix(c,bl,uBloom); vec2 vc=(uv-.5)*vec2(uAsp,1.)/length(vec2(uAsp,1.)*.5); float vg=dot(vc,vc); c*=mix(1.,.30,smoothstep(.12,1.05,vg)); c+=bl*.012; float e=texelFetch(uE,ivec2(0),0).r; c=max(c*e-.007,0.);
  // sensor: shot + read noise in linear light, coarse chroma blotches, all scaled by the gain the exposure asked for
  float gain=clamp(log2(e)*.12,0.,1.6); vec2 px=gl_FragCoord.xy; float sd=uSd*17.; vec3 n=vec3(h12(px+sd),h12(px+sd+91.7),h12(px+sd+47.3))+vec3(h12(px+sd+13.1),h12(px+sd+71.9),h12(px+sd+29.7))-1.; float ln=(n.x+n.y+n.z)*.45, cl=vn(px*.45+sd)+vn(px*.21-sd)-1.; vec3 cn=vec3(vn(px*.16+sd*1.3)-.5,(vn(px*.16-sd*1.7+40.)-.5)*.55,vn(px*.16+sd*.9+80.)-.5); float Y=lum(c); c+=uNoise*(.35+gain)*((ln*.020+cl*.012)*sqrt(Y+.006)+cn*.024*sqrt(Y+.010)); 
  float sat=mix(.62,.98,smoothstep(.015,.30,Y)); c=mix(vec3(lum(c)),c,sat); c=curve(c); c=mix(vec3(lum(c)),c,1.-smoothstep(.72,1.,lum(c))*.6); c=pow(c,vec3(1./2.2)); c=c*vec3(.985,1.,.992)+vec3(.018,.023,.024)*(1.-c); o=vec4(c,lum(c)); }`;
// ---- the recorder: 4:2:0 chroma, 8x8 blocks that lose residuals in the dark, sharpening halo -----------------------
export const codecFS =
  common +
  `in vec2 uv; out vec4 o; uniform sampler2D uT; uniform float uQ,uSd; const mat3 Y=mat3(.299,-.169,.5,.587,-.331,-.419,.114,.5,-.081);
vec3 yc(vec3 c){ return Y*c; } vec3 rg(vec3 y){ return vec3(y.x+1.402*y.z,y.x-.344*y.y-.714*y.z,y.x+1.772*y.y); }
void main(){ vec2 S=vec2(textureSize(uT,0)); vec3 c=textureLod(uT,uv,0.).rgb; vec2 t=1./S; vec3 b=(textureLod(uT,uv+vec2(t.x,0),0.).rgb+textureLod(uT,uv-vec2(t.x,0),0.).rgb+textureLod(uT,uv+vec2(0,t.y),0.).rgb+textureLod(uT,uv-vec2(0,t.y),0.).rgb)*.25; vec3 y=yc(c); y.x+=(y.x-lum(b))*.38; y.yz=yc(textureLod(uT,uv,1.6).rgb).yz;
  // residuals below the quantiser step vanish, so faint texture melts into smooth low-rate patches; block edges survive only in flat darkness
  vec2 bl=(floor(uv*S/8.)+.5)*8./S; vec3 dc=yc(textureLod(uT,bl,3.).rgb), sm=yc(textureLod(uT,uv,3.).rgb), s2=yc(textureLod(uT,uv,1.5).rgb); float act=abs(s2.x-sm.x), dark=1.-smoothstep(.03,.22,sm.x); float q=uQ*mix(.006,.022,dark)*(1.-smoothstep(.01,.06,act)); vec3 base=mix(sm,s2,smoothstep(.004,.03,act)); base+=(dc-sm)*.35*uQ*dark*(1.-smoothstep(.004,.02,act)); vec3 r=y-base; r=sign(r)*max(abs(r)-q,0.); float st=dark*uQ*.006+1e-4; base.x=mix(base.x,floor(base.x/st+.5)*st,.45*dark); y=base+r; o=vec4(clamp(rg(y)+(h12(gl_FragCoord.xy+uSd)-.5)/255.,0.,1.),1.); }`;

// ---- footprints: a wrapped map of the forest floor, soles are stamped into it -------------------------------------
export const stVS = `uniform vec4 uSt; uniform vec4 uSz; out vec2 vQ; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vQ=q; vec2 l=q*uSz.xy; float c=cos(uSt.z),s=sin(uSt.z); vec2 p=uSt.xy+vec2(l.x*c+l.y*s,-l.x*s+l.y*c); gl_Position=vec4(p/64.*2.-1.,0.,1.); }`;
export const stFS = `in vec2 vQ; out vec4 o; uniform vec4 uSz; void main(){ vec2 q=vQ; q.x*=uSz.w; float a=length((q-vec2(.04,.40))/vec2(.74,.50)),b=length((q-vec2(-.04,-.60))/vec2(.60,.34)); float d=min(a,b); d=min(d,length((q-vec2(-.06,-.1))/vec2(.46,.5))); float t=.86+.14*step(.45,fract(q.y*6.)); o=vec4(smoothstep(1.1,.8,d)*t*uSz.z,0.,0.,1.); }`;
// ---- fire: a few crossed sheets of rising noise ------------------------------------------------------------------
export const fiVS = `uniform mat4 uVP; uniform vec3 uPos,uCam; uniform float uTime; out vec3 vQ; void main(){ int k=gl_VertexID/6,v=gl_VertexID%6; vec2 q=vec2(v==1||v==2||v==4?1.:0.,v==2||v==4||v==5?1.:0.); vec2 to=normalize(uCam.xz-uPos.xz); vec2 s=vec2(to.y,-to.x); float o=float(k)-1.; vec3 p=uPos+vec3(s.x,0,s.y)*((q.x-.5)*.78+o*.13)+vec3(to.x,0,to.y)*(o*o*.10-.05)+vec3(0.,q.y*(.98-.16*abs(o))-.03,0.); vQ=vec3(q,float(k)); gl_Position=uVP*vec4(p,1.); }`;
export const fiFS = `in vec3 vQ; out vec4 o; uniform sampler2D uZ; uniform sampler3D uN3; uniform float uTime,uI; void main(){ vec2 q=vQ.xy; float z=texelFetch(uZ,ivec2(gl_FragCoord.xy),0).r; if(z<gl_FragCoord.z) discard; float t=uTime*(1.1+.13*vQ.z); float n=texture(uN3,vec3(q.x*.28+vQ.z*.37,q.y*.20-t*.42,t*.10)).r*.6+texture(uN3,vec3(q.x*.55+vQ.z*.21,q.y*.38-t*.85,t*.16)).g*.4; float x=(q.x-.5)*2.+(n-.5)*1.3*q.y; float w=mix(.62,.06,pow(q.y,.8)); float f=smoothstep(1.,.25,abs(x)/w)*smoothstep(0.,.06,q.y)*smoothstep(.30,.62,n+.42*(1.-q.y)-.30*q.y); vec3 c=mix(vec3(1.,.16,.015),vec3(1.,.55,.13),smoothstep(.15,.8,f*(1.-q.y*.7))); o=vec4(c*f*f*uI,0.); }`;
