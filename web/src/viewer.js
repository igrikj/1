// Просмотрщик модели для проверки (в игру не входит).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import glb from '../assets/roach.glb';
import { makeRoachMaterials, roachU } from './roach_mat.js';

const W = innerWidth, H = innerHeight;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H); document.body.appendChild(r.domElement);
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#cfe6fb');
const es = new THREE.Scene();
es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: 1, vertexShader: 'varying vec3 p; void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p; void main(){ vec3 d=normalize(p); vec3 c=mix(vec3(.35,.5,.12),vec3(.55,.78,1.05),smoothstep(-.25,.15,d.y)); c+=vec3(6.,5.,3.6)*smoothstep(.9,.97,dot(d,normalize(vec3(-.6,.7,.5)))); c+=vec3(1.2,1.6,2.2)*smoothstep(.75,.95,dot(d,normalize(vec3(.9,.3,-.4)))); gl_FragColor=vec4(c,1.);}' })));
scene.environment = new THREE.PMREMGenerator(r).fromScene(es, 0.02).texture;
scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight(0xfff0d8, 3.0); sun.position.set(-4, 7, 5); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); sun.shadow.normalBias = 0.02; sun.shadow.bias = -0.0004; sun.target.position.set(0, 1.4, 0);
scene.add(sun, sun.target);
const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.MeshStandardMaterial({ color: '#8fce2a' })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const mats = makeRoachMaterials();
const g = await new Promise((ok, no) => new GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '', ok, no));
const root = g.scene; scene.add(root);
const bones = {}; root.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) { o.frustumCulled = false; const k = o.name.replace('roach_', ''); o.material = mats[k]; o.castShadow = !['membrane','mouth','sweat'].includes(k); o.receiveShadow = true; } });
const mixer = new THREE.AnimationMixer(root);
window.V = { THREE, bones, root, g, mixer, roachU, cam, scene };
r.autoClear = false;
// cells: [{az, el, dist, y, clip, t, pose, morph}]
window.sheet = (cells, cols) => {
  const rows = Math.ceil(cells.length / cols); r.setScissorTest(true); r.clear();
  const w = W / cols, h = H / rows;
  cells.forEach((c, i) => {
    mixer.stopAllAction(); for (const b of Object.values(bones)) { b.rotation.set(0, 0, 0); b.scale.set(1, 1, 1); }
    if (c.clip) { const cl = g.animations.find((a) => a.name === c.clip); mixer.clipAction(cl).reset().play(); mixer.setTime(c.t * cl.duration * 0.9999); }
    if (c.pose) c.pose(bones, V);
    root.traverse((o) => { if (o.morphTargetInfluences) o.morphTargetInfluences.fill(0).forEach((_, k) => { o.morphTargetInfluences[k] = (c.morph || [])[k] || 0; }); });
    roachU.uGap.value = c.gap ?? 0.2;
    const a = (c.az || 0) * Math.PI / 180, e = (c.el ?? 8) * Math.PI / 180, d = c.dist || 9, y = c.y ?? 1.45;
    cam.position.set(Math.sin(a) * Math.cos(e) * d, y + Math.sin(e) * d, Math.cos(a) * Math.cos(e) * d); cam.lookAt(0, y, 0); cam.aspect = w / h; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    roachU.uSunV.value.copy(sun.position).sub(sun.target.position).normalize().transformDirection(cam.matrixWorldInverse); roachU.uUpV.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse); roachU.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI * 1.0);
    const X = (i % cols) * w, Y = H - (Math.floor(i / cols) + 1) * h; r.setViewport(X, Y, w, h); r.setScissor(X, Y, w, h); r.render(scene, cam);
  });
};
window.ready = true;
