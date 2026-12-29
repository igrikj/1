// Draws a place made of parts: one material for paint, rust, wood, brick and cloth, worn where the maker of the place said so, and one for glass.
import * as THREE from 'three';
import { patch, pixels } from './core.js';
import { NODE_GLSL, FADE, FADE_A } from './treemesh.js';

const cache = {};
/** a strip of square pictures, one under another, as a texture with layers */
function layers(name, img, size, srgb) {
  const k = name + size; if (cache[k]) return cache[k]; const n = Math.round(img.height / img.width), t = new THREE.DataArrayTexture(pixels(img, size, size * n), size, size, n); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.onUpdate = () => { t.image.data = new Uint8Array(4); t.onUpdate = null; }; t.needsUpdate = true; return cache[k] = t;
}
// what stands between the lens and the cat opens, but never the floor she stands on
const CUT = FADE + 'fade=uFade.w>0.?max(nearFade*.96,win*smoothstep(.10,.32,gap)*uOwn.z*step(uFade.y-.13,vFogW.y)*.95):0.; fade=max(fade,uFade.w>0.?prey*.0:0.);';

export function buildSite(site, T, qual, env) {
  const D = site.data0, key = D.name, S = qual.shadow >= 2048 ? 1024 : 512, group = new THREE.Group(); site.group = group; const mats = D.mats, N = mats.length, tab = Array.from({ length: 24 }, (_, i) => new THREE.Vector4(...(mats[i] || [0, 0, 1, 1])));
  const U = { uTc: { value: layers(key + '_c', T.img[key + '_c'], S, true) }, uTd: { value: layers(key + '_d', T.img[key + '_d'], S, false) }, uLay: { value: tab }, uNodes: { value: site.texture }, uDust: { value: new THREE.Vector4(...(env.p.dust || [.30, .26, .20, .35])) }, uMossC: { value: new THREE.Vector4(...(env.p.mossy || [.10, .13, .03, 0])) } };
  const PRE = /* glsl */`precision highp sampler2DArray; uniform sampler2DArray uTc,uTd; uniform vec4 uLay[24]; uniform vec4 uDust,uMossC; varying vec2 vSuv; centroid varying vec4 vC; centroid varying vec2 vWG; flat varying vec2 vAB; varying vec3 vRest,vWN; vec4 sD; float sMet,sRgh,sW,sLf;
    mat3 frameOf(vec3 N,vec2 uv){ vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(uv),s1=dFdy(uv); vec3 a=cross(q1,N),b=cross(N,q0); vec3 t=a*s0.x+b*s1.x,c=a*s0.y+b*s1.y; float d=max(dot(t,t),dot(c,c)); float k=d==0.?0.:inversesqrt(d); return mat3(t*k,c*k,N); }`;
  const mat = dyn => patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, fog: true, alphaToCoverage: true }), { key: 'site' + (dyn ? 'd' : ''), uniforms: U,
    vp: (dyn ? NODE_GLSL + 'attribute vec3 aNode;' : '') + 'attribute vec4 aM; attribute vec4 aC; varying vec2 vSuv; centroid varying vec4 vC; centroid varying vec2 vWG; flat varying vec2 vAB; varying vec3 vRest,vWN;',
    vNormal: 'vec3 objectNormal=normal; vec3 tp=position;' + (dyn ? ' if(aNode.x>=0.){ float pc; nodeXf(aNode.x,aNode.y,aNode.z,tp,objectNormal,pc); }' : ''), vPos: 'vec3 transformed=tp; vRest=position; vWN=objectNormal; vSuv=uv; vC=vec4(aC.rgb*1.6,aC.a); vAB=aM.xy; vWG=aM.zw/255.;',
    fp: PRE, f: {
      map_fragment: `${CUT} { int a=int(vAB.x+.5),b=int(vAB.y+.5); vec4 la=uLay[a],lb=uLay[b]; vec3 ca=texture(uTc,vec3(vSuv,la.x)).rgb; vec4 da=texture(uTd,vec3(vSuv,la.x)); da.a=da.a*2.-1.; sW=0.; float edge=0.; float n1=fbm3(vRest*7.3),n2=vn3(vRest*47.);
        vec3 col=ca*vC.rgb; sD=da; sMet=la.y; sRgh=clamp(da.b*la.z,.04,1.); float bump=la.w;
        if(a!=b){ vec2 uvb=vSuv*1.31+.37; vec3 cb=texture(uTc,vec3(uvb,lb.x)).rgb; vec4 db=texture(uTd,vec3(uvb,lb.x)); db.a=db.a*2.-1.; float k=vWG.x*1.30-.15+(n1-.44)*1.15*smoothstep(0.,.10,vWG.x)*smoothstep(1.,.90,vWG.x)+(n2-.5)*.16*smoothstep(0.,.1,vWG.x)+(.5-da.a)*.14; sW=smoothstep(.50,.56,k); edge=smoothstep(.34,.52,k)*(1.-sW); vec3 rim=mix(col,mix(cb,vec3(.55,.50,.44),.25),.35)*vec3(.80,.62,.48); col=mix(mix(col,rim,edge),cb*mix(vec3(1.),vC.rgb,step(.5,uLay[b].y)),sW); sD=mix(da,db,sW); sMet=mix(sMet,lb.y,sW); sRgh=mix(mix(sRgh,.75,edge),clamp(db.b*lb.z,.04,1.),sW); bump=mix(bump,lb.w,sW); }
        sLf=a==b?step(.5,vWG.x):0.; float up=smoothstep(.45,.95,vWN.y)*(1.-sLf); float dst=(1.-sLf)*uDust.a*(up*.75+.25)*smoothstep(.35,.75,n1+.18*n2+(1.-vC.a)*.35); col=mix(col,uDust.rgb*(.6+.6*n2),dst*.55); sRgh=mix(sRgh,.92,dst*.8); sMet*=1.-dst*.7;
        if(uMossC.a>0.){ float m=(1.-sLf)*uMossC.a*smoothstep(.50,.70,fbm3(vRest*3.1+30.)*.8+.30*up-.10*sMet+(1.-vC.a)*.16-(da.a-.5)*.25); col=mix(col,uMossC.rgb*(.45+n2*1.1),m); sRgh=mix(sRgh,.98,m); sMet*=1.-m; }
        col*=mix(.42,1.,smoothstep(0.,.75,vC.a)); diffuseColor.rgb=col; sD.xy=(sD.xy*2.-1.)*bump; }`,
      alphatest_fragment: '@@ ' + FADE_A, roughnessmap_fragment: 'float roughnessFactor=sRgh;', metalnessmap_fragment: 'float metalnessFactor=sMet;',
      normal_fragment_maps: `{ mat3 fr=frameOf(normal,vSuv); vec3 t=vec3(sD.x,-sD.y,1.); t.z=sqrt(max(.05,1.-min(.95,dot(t.xy,t.xy)))); normal=normalize(fr*t); if(sW>.0&&sW<1.) normal=normalize(normal+.0); }`,
      emissivemap_fragment: '{ float gl=vWG.y*vWG.y*4.; totalEmissiveRadiance+=diffuseColor.rgb*gl*mix(vec3(1.25,.66,.27),vec3(1.),smoothstep(.75,1.3,gl)); }' /* below one: the light of a lamp near by; above: the lamp itself */,
      lights_fragment_end: `@@
        #if NUM_DIR_LIGHTS > 0
        if(sLf>.5){ /* leaves and linen: lit from behind they shine */ vec3 nv=normalize(normal); float nl=dot(nv,directLight.direction),sd=nl*dot(nv,normalize(vViewPosition)); vec3 thr=normalize(diffuseColor.rgb+.02)*vec3(1.30,1.35,.95); reflectedLight.directDiffuse=directLight.color*diffuseColor.rgb*RECIPROCAL_PI*(sd>0.?vec3(abs(nl)):thr*(abs(nl)*.85+.12)); }
        #endif
        ` + '{ float ds=dapple(vFogW); reflectedLight.directDiffuse*=ds; reflectedLight.directSpecular*=ds; }',
      aomap_fragment: 'float sao=vC.a*mix(.62,1.,sD.a); reflectedLight.indirectDiffuse*=sao; reflectedLight.indirectSpecular*=sao*sao;' } });
  const glass = () => patch(new THREE.MeshStandardMaterial({ roughness: .06, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true, envMapIntensity: 1.6 }), { key: 'siteG', uniforms: U, vp: 'attribute vec4 aM; attribute vec4 aC; varying vec2 vSuv; centroid varying vec4 vC; centroid varying vec2 vWG; varying vec3 vRest;', vPos: 'vec3 transformed=position; vRest=position; vSuv=uv; vC=vec4(aC.rgb*1.6,aC.a); vWG=aM.zw/255.;',
    fp: 'varying vec2 vSuv; centroid varying vec4 vC; centroid varying vec2 vWG; varying vec3 vRest; float gAl;', f: {
      map_fragment: `${CUT} { float d1=fbm3(vRest*5.),d2=vn3(vRest*vec3(60.,22.,60.)); float dirt=smoothstep(.40,.80,d1+.25*(1.-vC.a))*.55+.06*d2; vec2 q=vSuv-vec2(.27,1.235); float r=length(q),an=atan(q.y,q.x)*2.2; float sp=abs(fract(an+vn2(vec2(floor(an)*7.,r*16.))*.35)-.5); float cr=smoothstep(.022/(r*9.+.35),.0,sp*.5)*smoothstep(.34,.05,r)*step(.5,vWG.x*2.); float rg=smoothstep(.0022,.0,abs(fract(r*17.+vn2(vec2(an*2.,3.))*.7)-.5)*.06)*smoothstep(.20,.03,r)*step(.5,vWG.x*2.); float ck=clamp(cr+rg*.7,0.,1.); diffuseColor.rgb=mix(vC.rgb*.10,vec3(.42,.39,.33),clamp(dirt+.2,0.,1.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.88,.86),ck); gAl=clamp(.10+dirt*.72+ck*.65,0.,.92); diffuseColor.a=gAl; }`,
      roughnessmap_fragment: 'float roughnessFactor=clamp(.05+gAl*.7,.04,1.);', emissivemap_fragment: 'totalEmissiveRadiance+=vC.rgb*vWG.y*vWG.y*4.;',
      opaque_fragment: 'float fr=pow(1.-abs(dot(normalize(vViewPosition),normal)),4.); diffuseColor.a=clamp(max(diffuseColor.a,.16+.75*fr)+dot(reflectedLight.directSpecular,vec3(.3)),0.,1.)*(1.-fade); @@' } });
  for (const c of D.chunks) {
    if (qual.litter < .5 && c.name === 'fine') continue; const g = new THREE.BufferGeometry(), set = (n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm)); set('position', c.pos, 3); set('normal', c.nor, 3, true); set('uv', c.uv, 2); set('aM', c.mat, 4); set('aC', c.col, 4, true); g.setIndex(new THREE.BufferAttribute(c.ix, 1));
    if (c.dyn) { const a = new Float32Array(c.n * 3), B = D.beams; for (let i = 0; i < c.n; i++) { const k = c.bind[0][i]; if (!k) { a[i * 3] = -1; continue; } const b = B[k - 1].b, rv = B[k - 1].rv, s = c.bind[1][i], w = c.bind[2][i] / 255; const m = rv ? b.n - 2 - s : s; a[i * 3] = b.first + m; a[i * 3 + 1] = b.first + m + 1; a[i * 3 + 2] = rv ? 1 - w : w; } set('aNode', a, 3); }
    const gl = c.name === 'glass', m = new THREE.Mesh(g, gl ? glass() : mat(c.dyn)); m.frustumCulled = false; m.castShadow = !gl && c.name !== 'far'; m.receiveShadow = c.name !== 'far'; if (gl) m.renderOrder = 3; if (c.dyn) m.customDepthMaterial = patch(new THREE.MeshDepthMaterial(), { key: 'siteD', uniforms: U, vp: NODE_GLSL + 'attribute vec3 aNode;', vPos: 'vec3 transformed=position; if(aNode.x>=0.){ vec3 dn=vec3(0,1,0); float pc; nodeXf(aNode.x,aNode.y,aNode.z,transformed,dn,pc); }' }); group.add(m);
  }
  site.counts = { tris: D.chunks.reduce((s, c) => s + c.t, 0), nodes: site.nodes, spots: D.spots, branches: site.branches.length }; return group;
}
