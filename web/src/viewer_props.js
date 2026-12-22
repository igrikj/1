// Просмотр моделей миров (в игру не входит).
import * as THREE from 'three';
import glb from '../assets/worlds.glb';
import { loadGLB } from './load.js';
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(innerWidth, innerHeight); document.body.appendChild(r.domElement); r.toneMapping = THREE.ACESFilmicToneMapping; r.setScissorTest(true);
const g = await loadGLB(glb), geo = {}; g.scene.traverse((o) => { if (o.isMesh) geo[o.name] = o.geometry; });
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: 2 });
window.V = { THREE, geo, mat };
window.sheet = (cells, cols) => { const rows = Math.ceil(cells.length / cols), w = innerWidth / cols, h = innerHeight / rows;
  cells.forEach((c, i) => { const s = new THREE.Scene(); s.background = new THREE.Color('#bcd9f2'); s.add(new THREE.HemisphereLight('#dff', '#875', 1.6)); const l = new THREE.DirectionalLight('#fff3dd', 2.6); l.position.set(-3, 5, 5); s.add(l);
    const o = new THREE.Group(); (c.build || (() => o.add(new THREE.Mesh(geo[c.n], mat))))(o, V); s.add(o); const b = new THREE.Box3().setFromObject(o), ct = b.getCenter(new THREE.Vector3()), R = b.getSize(new THREE.Vector3()).length() / 2;
    const cam = new THREE.PerspectiveCamera(26, w / h, 0.1, 500), a = (c.az ?? 25) * Math.PI / 180, e = (c.el ?? 20) * Math.PI / 180, d = R * (c.k || 4.2); if (c.at) ct.set(...c.at); cam.position.set(ct.x + Math.sin(a) * Math.cos(e) * d, ct.y + Math.sin(e) * d, ct.z + Math.cos(a) * Math.cos(e) * d); cam.lookAt(ct);
    const x = (i % cols) * w, y = innerHeight - (Math.floor(i / cols) + 1) * h; r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.render(s, cam); }); };
window.ready = true;
