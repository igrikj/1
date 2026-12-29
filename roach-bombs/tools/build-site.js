// Собирает папку для сайта Labs: dist/just-another-roach. Игра против ботов, файлы отдельно, есть счётчик игр /pulse/.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
const name = 'just-another-roach', out = 'dist/' + name, title = 'Just Another Roach';
const about = 'Hide in a crowd of roaches, find your target, plant the bomb and don’t give yourself away.';
await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
await cp('client/assets', out + '/assets', { recursive: true }); await cp('client/fonts', out + '/fonts', { recursive: true });
const js = (await build({ entryPoints: ['client/site.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'eof', charset: 'utf8' })).outputFiles[0].contents, css = await readFile('client/style.css');
await writeFile(out + '/game.js', js); await writeFile(out + '/style.css', css);
const v = (b) => createHash('sha256').update(b).digest('hex').slice(0, 8);
const body = (await readFile('client/index.html', 'utf8')).match(/<!--BODY-->([\s\S]*)<!--\/BODY-->/)[1];
await writeFile(out + '/index.html', `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${about}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:image" content="https://labs.lustrafx.com/img/roach-og.jpg">
<link rel="icon" href="../img/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="style.css?v=${v(css)}">
</head>
<body>${body}<script type="module" src="game.js?v=${v(js)}"></script>
<script defer src="/pulse/beat.js" data-game="${name}" data-playing="body:not(:has(#resume:not([hidden]))) #hud:not([hidden])"></script>
</body>
</html>
`);
console.log(out);
