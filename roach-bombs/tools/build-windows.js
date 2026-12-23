// Собирает dist/roaches-windows: игра запускается файлом PLAY.bat без установки.
// Node.js берётся с nodejs.org и сверяется с опубликованной там же контрольной суммой.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
const NODE = 'v22.24.0', SITE = `https://nodejs.org/dist/${NODE}`, out = 'dist/roaches-windows', app = out + '/app', cache = `dist/node-${NODE}.exe`;
const curl = (...a) => execFileSync('curl', ['-fsSL', ...a], { maxBuffer: 1e8 });
await mkdir('dist', { recursive: true });
const sum = curl(`${SITE}/SHASUMS256.txt`).toString().split('\n').find((l) => l.endsWith(' win-x64/node.exe'))?.split(' ')[0];
if (!existsSync(cache)) curl('-o', cache, `${SITE}/win-x64/node.exe`);
if (!sum || createHash('sha256').update(await readFile(cache)).digest('hex') !== sum) { await rm(cache); throw new Error('Контрольная сумма node.exe не совпала'); }
await rm(out, { recursive: true, force: true }); await mkdir(app, { recursive: true });
await cp(cache, app + '/node.exe'); await writeFile(app + '/node-LICENSE.txt', curl(`https://raw.githubusercontent.com/nodejs/node/${NODE}/LICENSE`));
for (const d of ['server', 'shared', 'client']) await cp(d, `${app}/${d}`, { recursive: true, filter: (f) => !f.endsWith('solo.js') });
await cp('package.json', app + '/package.json');
for (const p of ['ws', 'cannon-es/package.json', 'cannon-es/LICENSE', 'cannon-es/dist/cannon-es.js', 'cannon-es/dist/cannon-es.cjs.js', 'three/package.json', 'three/LICENSE', 'three/build/three.module.js', 'three/examples/jsm/loaders/GLTFLoader.js', 'three/examples/jsm/utils/BufferGeometryUtils.js', 'three/examples/jsm/geometries/RoundedBoxGeometry.js']) await cp('node_modules/' + p, `${app}/node_modules/${p}`, { recursive: true });
const crlf = (s) => s.replace(/\n/g, '\r\n');
await writeFile(out + '/PLAY.bat', crlf(`@echo off
chcp 65001 >nul
title Roaches
cd /d "%~dp0"
if exist app\\node.exe app\\node.exe app\\server\\start.js --open
if not exist app\\node.exe echo Сначала распакуйте весь архив в обычную папку, потом запустите PLAY.bat оттуда.
pause
`));
await writeFile(out + '/README.txt', '\ufeff' + crlf(`СВОИ ТАРАКАНЫ – прототип

1. Распакуйте весь архив в обычную папку.
2. Дважды щёлкните PLAY.bat. Запускает только один человек, хозяин.
3. Windows спросит про доступ к сети для Node.js: разрешите для ЧАСТНЫХ сетей, иначе друзья не подключатся.
4. Откроется браузер. Впишите имя, нажмите «Скопировать ссылку» и отправьте её друзьям. Им ничего устанавливать не нужно.

Друзья должны быть в той же сети Wi-Fi и открывать ссылку на компьютере, лучше в Chrome или Edge.
Чёрное окно не закрывайте, пока играете.

Если страница у друзей не открывается: проверьте, что сеть у всех одна и не «гостевая», а в Windows у неё тип «Частная».
В чёрном окне могут быть ещё адреса, попробуйте их.
`));
console.log(out, 'готова');
