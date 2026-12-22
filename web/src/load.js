import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export const loadGLB = (u8) => new Promise((ok, no) => new GLTFLoader().parse(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength), '', ok, no));
