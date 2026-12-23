import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Person, Dog } from './people.js';
const q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight); r.shadowMap.enabled = true; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; document.body.append(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(q.get('bg') || '#cfc0be');
s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.55;
const L = new THREE.DirectionalLight('#fff3dd', 2.2); L.position.set(-3, 6, -5); L.castShadow = true; L.shadow.normalBias = 0.03; L.shadow.bias = -0.0005; L.shadow.mapSize.set(2048, 2048); Object.assign(L.shadow.camera, { left: -8, right: 8, top: 6, bottom: -6 }); s.add(L);
const f = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ color: q.get('fl') || '#cfc0be' })); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; s.add(f);
const keys = (q.get('k') || 'groom0,waiter,uncle,photo,coord,mil,guard,tamada,ex,dj,florist,planner').split(',');
const anims = (q.get('a') || 'i').split(',');
window.people = []; const per = Number(q.get('row') || 99);
const n = Math.min(per, keys.length), gap = Number(q.get('gap') || 0.95);
keys.forEach((k, i) => {
  const c = k === 'dog' ? new Dog(s) : new Person(k, s);
  if (q.get('swan') && c.setSwan) c.setSwan(true);
  people.push(c); const x = (i % per - (n - 1) / 2) * gap, z0 = Math.floor(i / per) * Number(q.get('dz') || 3);
  for (let j = 0; j < 40; j++) c.update({ x: -x, z: z0, yaw: Number(q.get('yaw') || 0), a: anims[i % anims.length], v: 1.4, talk: q.get('talk'), dirt: Number(q.get('dirt') || 0) }, 1 / 30, 2 + j / 30);
  if (c.blinkT !== undefined) { c.blinkT = 1; c.update({ x: -x, z: z0, yaw: Number(q.get('yaw') || 0), a: anims[i % anims.length], v: 1.4, talk: q.get('talk'), dirt: Number(q.get('dirt') || 0) }, 0.001, 3.4); }
});
const cam = new THREE.PerspectiveCamera(Number(q.get('fov') || 30), innerWidth / innerHeight, 0.05, 100);
const cx = Number(q.get('x') || 0); cam.position.set(cx, Number(q.get('y') || 1.25), -Number(q.get('d') || 9)); cam.lookAt(cx, Number(q.get('ty') || 0.95), 0);
r.render(s, cam); window.ready = r.info.render;
