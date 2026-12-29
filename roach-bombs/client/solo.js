// Одним файлом: модели и свет вшиты в страницу.
import glb from './assets/roach.glb';
import lods from './assets/roach-lods.bin';
import light from './assets/light.bin';
import cat from './assets/cat.bin';
import { playBots } from './bots.js';
globalThis.__FILES = { 'roach.glb': glb, 'roach-lods.bin': lods, 'light.bin': light, 'cat.bin': cat };
playBots();
