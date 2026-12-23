// Собирает dist/gorko-windows: папка для Windows, игра запускается файлом PLAY.bat без установки.
// Node.js берётся с nodejs.org и сверяется с опубликованной там же контрольной суммой.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const NODE = 'v22.24.0', SITE = `https://nodejs.org/dist/${NODE}`;
const out = 'dist/gorko-windows', app = out + '/app', cache = `dist/node-${NODE}.exe`;
const curl = (...a) => execFileSync('curl', ['-fsSL', ...a], { maxBuffer: 1e8 });

await mkdir('dist', { recursive: true });
const sum = curl(`${SITE}/SHASUMS256.txt`).toString().split('\n').find((l) => l.endsWith(' win-x64/node.exe'))?.split(' ')[0];
if (!existsSync(cache)) curl('-o', cache, `${SITE}/win-x64/node.exe`);
if (!sum || createHash('sha256').update(await readFile(cache)).digest('hex') !== sum) { await rm(cache); throw new Error('Контрольная сумма node.exe не совпала'); }

await rm(out, { recursive: true, force: true });
await mkdir(app, { recursive: true });
await cp(cache, app + '/node.exe');
await writeFile(app + '/node-LICENSE.txt', curl(`https://raw.githubusercontent.com/nodejs/node/${NODE}/LICENSE`));
const DEV = /gallery\.|hallview\.|solo\.js/;
for (const d of ['server', 'shared', 'client']) await cp(d, `${app}/${d}`, { recursive: true, filter: (f) => !DEV.test(f) });
await cp('package.json', app + '/package.json');
const mod = (p) => cp('node_modules/' + p, `${app}/node_modules/${p}`, { recursive: true });
for (const p of ['ws', '@dimforge/rapier3d-compat', 'three/package.json', 'three/LICENSE', 'three/build/three.module.js', 'three/build/three.core.js',
  'three/examples/jsm/environments/RoomEnvironment.js', 'three/examples/jsm/utils/BufferGeometryUtils.js', 'three/examples/jsm/geometries/RoundedBoxGeometry.js']) await mod(p);

const crlf = (s) => s.replace(/\n/g, '\r\n');
await writeFile(out + '/PLAY.bat', crlf(`@echo off
chcp 65001 >nul
title Gorko
cd /d "%~dp0"
if exist app\\node.exe app\\node.exe app\\server\\start.js --open
if not exist app\\node.exe echo Сначала распакуйте весь архив в обычную папку, потом запустите PLAY.bat оттуда.
pause
`));
await writeFile(out + '/README.txt', '\ufeff' + crlf(`ГОРЬКО! Свадьба под угрозой – прототип

1. Распакуйте весь архив в обычную папку, например на рабочий стол.
2. Дважды щёлкните PLAY.bat. Если Windows спросит, доверяете ли вы файлу: «Подробнее» – «Выполнить в любом случае».
3. Windows спросит про доступ к сети для Node.js: разрешите для ЧАСТНЫХ сетей, иначе друзья не подключатся.
4. Откроется браузер. Впишите имя, нажмите «Скопировать ссылку» и отправьте её друзьям.

Друзья должны быть в той же сети Wi-Fi и открывать ссылку на компьютере, лучше в Chrome или Edge.
Чёрное окно не закрывайте, пока играете. Чтобы выключить игру, закройте его.

Если у друзей страница не открывается:
- проверьте, что Wi-Fi у всех один и не «гостевой»;
- в Windows: Параметры – Сеть и Интернет – ваша сеть – тип профиля «Частная»;
- в чёрном окне могут быть ещё адреса, попробуйте их.

Микрофон работает только на вашем компьютере. Друзья вместо голоса жмут клавишу Q.
`));
console.log(out, 'готова');
