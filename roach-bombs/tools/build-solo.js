// Собирает игру одним файлом: dist/roaches-solo.html. Открывается двойным щелчком, друзей изображают боты.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const entry = process.argv[2] || 'client/solo.js', name = process.argv[3] || 'roaches-solo';
const out = await build({ entryPoints: [entry], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'inline', charset: 'utf8', loader: { '.glb': 'binary', '.bin': 'binary' } });
let css = await readFile('client/style.css', 'utf8').catch(() => '');
for (const m of [...css.matchAll(/url\((fonts\/[^)]+)\)/g)]) css = css.replace(m[0], `url(data:font/woff2;base64,${(await readFile('client/' + m[1])).toString('base64')})`);
const html = await readFile('client/index.html', 'utf8').catch(() => '');
const body = html.match(/<!--BODY-->([\s\S]*)<!--\/BODY-->/)?.[1] || '';
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await mkdir('dist', { recursive: true });
await writeFile(`dist/${name}.html`, `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Just Another Roach</title>
<meta name="claude:search" content="Third-person game: you are a roach in a crowd of identical roaches in a kitchen. Rivals hide among them. Work out who they are, stick a bomb on their back and do not give yourself away. Single player against bots. Social deduction party game, hidden in a crowd, cockroach, WebGL, 3D.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>${css}</style>
</head>
<body>${body}<script type="module">${js}</script>
</body>
</html>
`);
console.log(`dist/${name}.html`, Math.round((await readFile(`dist/${name}.html`)).length / 1024), 'КБ');
