// Собирает сервис комнат для сайта одним файлом: dist/roach-online/server.mjs. На сервере нужен только Node 18+.
import { build } from 'esbuild';
await build({ entryPoints: ['server/online.js'], bundle: true, platform: 'node', format: 'esm', target: 'node18', outfile: 'dist/roach-online/server.mjs', external: ['bufferutil', 'utf-8-validate'], legalComments: 'eof', charset: 'utf8', banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } });
console.log('dist/roach-online/server.mjs');
