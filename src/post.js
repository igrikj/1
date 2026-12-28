// HDR pipeline: sun shafts through the shadow map, ambient occlusion, motion blur, depth of field, bloom, film grade.
import * as THREE from 'three';
import { G, GLSL_COMMON, GLSL_SHADOW, bindG } from './core.js';
const VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const cam0 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scn = new THREE.Scene(), quad = new THREE.Mesh(tri); quad.frustumCulled = false; scn.add(quad);
const HF = THREE.HalfFloatType, rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });
const mat = (fs, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fs, uniforms: u, depthTest: false, depthWrite: false, ...o });
const U = o => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, { value: x }]));
const DEPTH = `uniform sampler2D tD; uniform mat4 uIP; uniform mat4 uIV; uniform vec2 uNF;
float lin(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
vec3 wpos(vec2 uv,float d){ vec4 c=uIP*vec4(uv*2.-1.,d*2.-1.,1.); c/=c.w; return (uIV*c).xyz; }`;

export class Post {
  constructor(renderer, q) { this.r = renderer; this.q = q; this.sets = new Map(); this.make(); }
  make() {
    const M4 = () => new THREE.Matrix4(), V2 = (x = 0, y = 0) => new THREE.Vector2(x, y);
    const base = () => U({ tD: null, uIP: M4(), uIV: M4(), uNF: V2(.03, 200) });
    this.vol = mat(DEPTH + GLSL_COMMON + GLSL_SHADOW + /* glsl */`uniform vec3 uCam; uniform float uFrame; uniform float uAmt;
      void main(){ float d=textureLod(tD,v,0.).r; vec3 p=wpos(v,d); vec3 r=p-uCam; float L=length(r); r/=L; L=min(L,24.); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFrame*5.588,vec2(.06711056,.00583715))));
       float st=L/float(STEPS); float acc=0.; for(int i=0;i<STEPS;i++){ float t=st*(float(i)+j); vec3 q=uCam+r*t; if(q.y<-.4) break; vec4 s=uShadowM*vec4(q,1.); vec2 g=q.xz-uSun.xz/max(uSun.y,.2)*q.y; float sh=mix(1.,canopy(g,0.),max(uDapple,.35)*.94);
         if(all(greaterThan(s.xyz,vec3(0.)))&&all(lessThan(s.xyz,vec3(1.)))) sh*=texture(uShadow,vec3(s.xy,s.z-.0008)); else sh*=farShade(g,9.); // beams are cut by the tree itself, then by the trunks and crowns around it
         acc+=sh*st*exp(-uFog.y*2.2*max(q.y,0.))*smoothstep(.5,3.4,t)*(.55+.9*vn3(q*.6+vec3(-uTime*.12,uTime*.03,uTime*.07))); }
       float m=dot(r,uSun); vec2 g=vec2(.70,.25); vec2 ph=(1.-g*g)/(12.566*pow(1.+g*g-2.*g*m,vec2(1.5)));
       // far crowns outside the scene split the light too: spokes that all run back to the sun and shift as the camera travels
       vec3 A=normalize(cross(uSun,vec3(0.,1.,0.))),B=cross(A,uSun); vec2 pq=normalize(vec2(dot(r,A),dot(r,B))+1e-5); vec2 cs=vec2(dot(uCam,A),dot(uCam,B))*.22; float sp=vn3(vec3(pq*2.6+cs,uTime*.03))*.55+vn3(vec3(pq*7.5+cs*2.,4.+uTime*.05))*.45; sp=smoothstep(.34,.68,sp);
       vec3 bc=mix(uSunCol,vec3(dot(uSunCol,vec3(.3,.5,.2)))*vec3(1.,1.,1.02),uSnow*.75); gl_FragColor=vec4(bc*acc*(ph.x*.20+ph.y*.70)*mix(1.,sp*1.9+.08,.80*smoothstep(1.,.985,m)*smoothstep(-.75,.1,m))*uAmt*.0118,1.); }`, { ...base(), ...bindG({}), ...U({ uCam: new THREE.Vector3(), uFrame: 0, uAmt: 1 }) }, { defines: { STEPS: this.q.volSteps } });
    this.blur = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=vec3(0.); float w=0.; for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){ float k=1./(1.+float(x*x+y*y)*.35); c+=texture2D(t,v+vec2(x,y)*px).rgb*k; w+=k; } gl_FragColor=vec4(c/w,1.); }`, U({ t: null, px: V2() }));
    this.ao = mat(DEPTH + /* glsl */`uniform vec2 px; uniform float uProj; uniform float uFrame;
      void main(){ float d=textureLod(tD,v,0.).r; if(d>=1.){ gl_FragColor=vec4(1.); return; } float z=lin(d); vec3 p=wpos(v,d); vec3 n=normalize(cross(dFdx(p),dFdy(p))); float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283; float R0=.16,o=0.; float a0=a; 
       for(int i=0;i<16;i++){ bool big=i>=9; float R=big?.62:R0,rs=clamp(R*uProj/z,2.*px.y,big?.20:.09); float f=big?(float(i-9)+.5)/7.:(float(i)+.5)/9.; float q=a0+float(i)*2.39996; vec2 s=v+vec2(cos(q)*px.x/px.y,sin(q))*rs*f; vec3 e=wpos(s,textureLod(tD,s,0.).r)-p; float l=length(e); o+=max(0.,dot(e,n)/(l+1e-4)-.12)*smoothstep(R*1.6,R*.2,l)*(big?.72:1.); } gl_FragColor=vec4(vec3(clamp(1.-o*.27,0.,1.)),1.); }`, { ...base(), ...U({ px: V2(), uProj: 1, uFrame: 0 }) });
    this.comb = mat(DEPTH + /* glsl */`uniform sampler2D tC,tV,tA; uniform mat4 uPrev; uniform float uMB; uniform float uAO; float ig(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      // one broken or absurdly bright pixel would be drawn out into a white streak: its neighbours stand in for it
      bool bad(vec3 c){ return any(equal(floatBitsToUint(c)&uvec3(0x7f800000u),uvec3(0x7f800000u)))||max(c.r,max(c.g,c.b))>900.; }
      vec3 mend(vec2 u){ vec2 px=1./vec2(textureSize(tC,0)); vec4 s=vec4(0.); for(int i=0;i<8;i++){ float a=float(i)*.7854; vec3 c=textureLod(tC,u+vec2(cos(a),sin(a))*px*2.2,0.).rgb; if(!bad(c)) s+=vec4(c,1.); } return s.rgb/max(s.w,1.); }
      vec3 at(vec2 u){ vec4 c4=textureLod(tC,u,0.); if(bad(c4.rgb)) c4=vec4(mend(u),0.); vec3 c=clamp(c4.rgb,0.,60.); float a=textureLod(tA,u,0.).r; return c*mix(1.,a,uAO*clamp(c4.a,0.,1.))+textureLod(tV,u,0.).rgb; }
      void main(){ float d=textureLod(tD,v,0.).r; vec3 p=wpos(v,min(d,.9999)); vec4 q=uPrev*vec4(p,1.); vec2 vel=(v-(q.xy/q.w*.5+.5))*uMB; float l=length(vel); if(l>.045) vel*=.045/l; vec3 c=at(v); if(l>.0012){ float j=ig(gl_FragCoord.xy)-.5; float w=1.; for(int i=0;i<MB;i++){ float t=(float(i)+.5+j)/float(MB)-.5; vec2 u=v+vel*t; if(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.){ c+=at(u); w+=1.; } } c/=w; } gl_FragColor=vec4(c,1.); }`, { ...base(), ...U({ tC: null, tV: null, tA: null, uPrev: M4(), uMB: .5, uAO: 1 }) }, { defines: { MB: this.q.mb } });
    // circle of confusion: negative in front of focus
    this.pre = mat(DEPTH + `uniform sampler2D tC; uniform vec3 uF; void main(){ float z=lin(textureLod(tD,v,0.).r); float c=clamp((z-uF.x)/z*uF.y,-1.,1.); c=sign(c)*max(0.,abs(c)-.06); vec3 k=texture2D(tC,v).rgb; gl_FragColor=vec4(k/(1.+max(k.r,max(k.g,k.b))*.12),c); }`, { ...base(), ...U({ tC: null, uF: new THREE.Vector3(1.4, 1, 0) }) });
    // an even spiral of taps, the same for every pixel (a per-pixel twist draws brush strokes), then a small second disc fills the gaps between them
    this.dof = mat(`uniform sampler2D t; uniform vec2 px; uniform float uR; void main(){ vec4 c=texture2D(t,v); vec4 a=vec4(c.rgb,1.)*(1.+dot(c.rgb,vec3(.33))*.35); float near=0.; for(int i=1;i<TAPS;i++){ float f=float(i); float r=sqrt(f/float(TAPS)); float q=f*2.39996; vec4 s=texture2D(t,v+vec2(cos(q),sin(q))*r*uR*px); float sc=s.a>0.?min(s.a,abs(c.a)+.12):-s.a; float w=smoothstep(r-.18,r+.02,sc)*(1.+dot(s.rgb,vec3(.33))*.35); a+=vec4(s.rgb*w,w); near=max(near,s.a<0.?smoothstep(r-.1,r+.05,-s.a):0.); } gl_FragColor=vec4(a.rgb/a.w,near); }`, U({ t: null, px: V2(), uR: 12 }), { defines: { TAPS: this.q.dofTaps } });
    this.fill = mat(`uniform sampler2D t,tP; uniform vec2 px; uniform float uR; void main(){ vec4 c=texture2D(t,v); float k=max(max(texture2D(tP,v).a,0.),c.a); vec4 a=vec4(c.rgb,1.); float n=c.a; for(int i=0;i<12;i++){ float f=float(i)+.7; float r=sqrt(f/12.); float q=f*2.39996; vec2 u=v+vec2(cos(q),sin(q))*r*k*uR*px; vec4 s=texture2D(t,u); float w=smoothstep(.35*k,.75*k+.001,max(max(texture2D(tP,u).a,0.),s.a)); a+=vec4(s.rgb*w,w); n+=s.a; } gl_FragColor=vec4(a.rgb/a.w,n/13.); }`, U({ t: null, tP: null, px: V2(), uR: 4 }));
    this.down = mat(`uniform sampler2D t; uniform vec2 px; uniform float uT; void main(){ vec3 c=texture2D(t,v).rgb*.25; c+=(texture2D(t,v+px*vec2(1,1)).rgb+texture2D(t,v+px*vec2(-1,1)).rgb+texture2D(t,v+px*vec2(1,-1)).rgb+texture2D(t,v+px*vec2(-1,-1)).rgb)*.125; c+=(texture2D(t,v+px*vec2(2,0)).rgb+texture2D(t,v-px*vec2(2,0)).rgb+texture2D(t,v+px*vec2(0,2)).rgb+texture2D(t,v-px*vec2(0,2)).rgb)*.0625; if(uT>0.){ float b=max(c.r,max(c.g,c.b)); c*=smoothstep(uT*.6,uT*1.8,b); c=min(c,vec3(12.)); } gl_FragColor=vec4(c,1.); }`, U({ t: null, px: V2(), uT: 0 }));
    this.up = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,v).rgb*.25; for(int i=0;i<8;i++){ float a=float(i)*.7854; c+=texture2D(t,v+vec2(cos(a),sin(a))*px*1.6).rgb*.09375; } gl_FragColor=vec4(c,1.); }`, U({ t: null, px: V2() }), { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.fin = mat(DEPTH + /* glsl */`uniform sampler2D tC,tS,tP,tB; uniform vec3 uF; uniform float uDof,uExp,uTimeF,uVig,uSat,uFlash; uniform vec3 uLift,uGain; uniform vec2 px;
      // ACES: reference rendering transform and output transform (Hill's fit)
      vec3 aces(vec3 c){ const mat3 I=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),O=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=I*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(O*c,0.,1.); }
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec3 S(vec2 u){ vec3 c=texture2D(tC,u).rgb; float m=0.; vec3 bl=c; if(uDof>0.){ vec2 h=px; float k=0.; for(int i=0;i<5;i++){ vec2 o=i==4?vec2(0.):vec2(i&1,i>>1)*1.5-.75; float z=lin(textureLod(tD,u+o*px,0.).r); k+=smoothstep(.015,.16,clamp((z-uF.x)/z*uF.y,-1.,1.)-.06)*.2; } vec4 a=vec4(0.); float n=0.; for(int i=0;i<4;i++){ vec2 o=u+h*(vec2(i&1,i>>1)*2.-1.); vec4 s=texture2D(tS,o); float w=smoothstep(0.,.10,max(texture2D(tP,o).a,s.a))+.002; a+=vec4(s.rgb*w,w); n+=s.a*.25; } bl=a.rgb/a.w; bl/=max(1.-max(bl.r,max(bl.g,bl.b))*.12,.05); m=max(k,smoothstep(.04,.45,n)); }
       if(m<.6){ vec3 n=(texture2D(tC,u+vec2(px.x,0.)).rgb+texture2D(tC,u-vec2(px.x,0.)).rgb+texture2D(tC,u+vec2(0.,px.y)).rgb+texture2D(tC,u-vec2(0.,px.y)).rgb)*.25; c=max(c+clamp((c-n)*.38,-.25*c-.02,.25*c+.02),0.); } return mix(c,bl,m); }
      void main(){ vec2 e=v-.5; float r2=dot(e,e); vec3 c=S(v),bl=texture2D(tB,v).rgb; c+=bl*vec3(.036,.024,.018); // the red layer of the film glows widest
       c*=uExp*1.67*(1.-uVig*smoothstep(.06,.60,r2)); float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,uSat),0.); c=pow(aces(c),vec3(1./2.2)); c=max(c-.026,0.)*1.0267; l=dot(c,vec3(.2126,.7152,.0722));
       c=mix(c,c*c*(3.-2.*c),.26)*mix(vec3(1.),uGain,smoothstep(.25,.85,l))+uLift*(1.-l)*(1.-l); c=mix(c,vec3(1.),uFlash); c+=(h(gl_FragCoord.xy+fract(uTimeF)*431.)-.5)*.026*(1.-l*.6); gl_FragColor=vec4(clamp(c,0.,1.),1.); }`,
      { ...base(), ...U({ tC: null, tS: null, tP: null, tB: null, uF: new THREE.Vector3(1.4, 1, 0), uDof: 1, uExp: 1, uTimeF: 0, uVig: .55, uSat: 1.12, uFlash: 0, uLift: new THREE.Vector3(), uGain: new THREE.Vector3(1, 1, 1), px: V2() }) });
  }
  set(id, w, h) {
    let s = this.sets.get(id); if (s && s.w === w && s.h === h) return s; if (s) s.all.forEach(x => x.dispose());
    const q = this.q; s = { w, h, prev: s?.prev || new THREE.Matrix4(), fresh: true };
    s.main = new THREE.WebGLRenderTarget(w, h, { type: HF, samples: q.msaa, depthBuffer: true }); s.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    s.comb = rt(w, h); const vs = q.volScale; s.v1 = rt(w * vs, h * vs); s.v2 = rt(w * vs, h * vs); s.a1 = rt(w / 2, h / 2); s.a2 = rt(w / 2, h / 2); s.pre = rt(w / 2, h / 2); s.dof = rt(w / 2, h / 2); s.fill = rt(w / 2, h / 2); s.b = [0, 1, 2, 3, 4].map(i => rt(w / (4 << i), h / (4 << i)));
    s.all = [s.main, s.comb, s.v1, s.v2, s.a1, s.a2, s.pre, s.dof, s.fill, ...s.b]; this.sets.set(id, s); return s;
  }
  pass(m, target) { quad.material = m; this.r.setRenderTarget(target); this.r.render(scn, cam0); }
  /** Render one camera into a rectangle of the canvas (pixels, origin bottom-left). */
  render(id, scene, camera, rect, look, scale = 1) {
    const r = this.r, s = this.set(id, Math.max(64, Math.round(rect.w * scale)), Math.max(64, Math.round(rect.h * scale))), q = this.q; camera.updateMatrixWorld();
    r.setRenderTarget(s.main); r.clear(); r.render(scene, camera);
    const D = s.main.depthTexture, common = m => { const u = m.uniforms; u.tD.value = D; u.uIP.value.copy(camera.projectionMatrixInverse); u.uIV.value.copy(camera.matrixWorld); u.uNF.value.set(camera.near, camera.far); };
    this.frame = (this.frame || 0) + 1;
    if (q.vol && G.uShadow.value) { common(this.vol); this.vol.uniforms.uCam.value.setFromMatrixPosition(camera.matrixWorld); this.vol.uniforms.uFrame.value = q.still ? 0 : this.frame % 16; this.vol.uniforms.uAmt.value = look.shafts; this.pass(this.vol, s.v1); this.blur.uniforms.t.value = s.v1.texture; this.blur.uniforms.px.value.set(1.2 / s.v1.width, 1.2 / s.v1.height); this.pass(this.blur, s.v2); }
    else { r.setRenderTarget(s.v2); r.setClearColor(0, 1); r.clear(); }
    if (q.ao) { common(this.ao); this.ao.uniforms.px.value.set(1 / s.a1.width, 1 / s.a1.height); this.ao.uniforms.uProj.value = .5 / Math.tan(camera.fov * Math.PI / 360); this.pass(this.ao, s.a1); this.blur.uniforms.t.value = s.a1.texture; this.blur.uniforms.px.value.set(1 / s.a1.width, 1 / s.a1.height); this.pass(this.blur, s.a2); }
    const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); common(this.comb); const c = this.comb.uniforms; c.tC.value = s.main.texture; c.tV.value = s.v2.texture; c.tA.value = s.a2.texture; c.uAO.value = q.ao ? look.ao ?? .9 : 0; c.uPrev.value.copy(s.fresh ? vp : s.prev); const now = performance.now(), gone = s.tm ? now - s.tm : 16.7; s.tm = now; c.uMB.value = (look.motionBlur ?? .55) * Math.min(1, 16.7 / Math.max(gone, 4)); /* the shutter stays open equally long at any frame rate */ this.pass(this.comb, s.comb); s.prev.copy(vp); s.fresh = false;
    if (q.dof) { common(this.pre); this.pre.uniforms.tC.value = s.comb.texture; this.pre.uniforms.uF.value.set(look.focus, look.aperture, 0); this.pass(this.pre, s.pre); this.dof.uniforms.t.value = s.pre.texture; this.dof.uniforms.px.value.set(1 / s.pre.width, 1 / s.pre.height); const R = s.h * .0135; this.dof.uniforms.uR.value = R; this.pass(this.dof, s.dof); const u = this.fill.uniforms; u.t.value = s.dof.texture; u.tP.value = s.pre.texture; u.px.value.set(1 / s.pre.width, 1 / s.pre.height); u.uR.value = R * 1.9 / Math.sqrt(q.dofTaps); this.pass(this.fill, s.fill); }
    let src = s.comb; s.b.forEach((b, i) => { this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.down.uniforms.uT.value = i ? 0 : look.bloomT ?? .9; this.pass(this.down, b); src = b; });
    const ac = r.autoClear; r.autoClear = false; for (let i = s.b.length - 1; i > 0; i--) { this.up.uniforms.t.value = s.b[i].texture; this.up.uniforms.px.value.set(1 / s.b[i].width, 1 / s.b[i].height); this.pass(this.up, s.b[i - 1]); }
    const f = this.fin.uniforms; f.tC.value = s.comb.texture; f.tS.value = s.fill.texture; f.tP.value = s.pre.texture; common(this.fin); f.uF.value.set(look.focus, look.aperture, 0); f.tB.value = s.b[0].texture; f.uDof.value = q.dof ? 1 : 0; f.uExp.value = look.exposure; f.uTimeF.value = q.still ? .3 : performance.now() / 1000; f.uVig.value = look.vig ?? .55; f.uSat.value = look.sat ?? 1.1; f.uFlash.value = look.flash || 0; f.uLift.value.set(...(look.lift || [0, 0, 0])); f.uGain.value.set(...(look.gain || [1, 1, 1])); f.px.value.set(1 / s.w, 1 / s.h);
    quad.material = this.fin; r.setRenderTarget(null); r.setViewport(rect.x / r.getPixelRatio(), rect.y / r.getPixelRatio(), rect.w / r.getPixelRatio(), rect.h / r.getPixelRatio()); r.setScissor(rect.x / r.getPixelRatio(), rect.y / r.getPixelRatio(), rect.w / r.getPixelRatio(), rect.h / r.getPixelRatio()); r.setScissorTest(true); r.render(scn, cam0); r.setScissorTest(false); r.autoClear = ac;
  }
  drop(id) { const s = this.sets.get(id); if (s) { s.all.forEach(x => x.dispose()); this.sets.delete(id); } }
  dispose() { for (const k of [...this.sets.keys()]) this.drop(k); }
}
