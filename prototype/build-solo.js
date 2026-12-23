// Собирает dist/gorko-solo.html: вся игра одним файлом, открывается двойным щелчком.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const out = await build({
  entryPoints: ['client/solo.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, legalComments: 'inline', charset: 'utf8',
  plugins: [{ name: 'addons', setup(b) { b.onResolve({ filter: /^three\/addons\// }, (a) => b.resolve(a.path.replace('three/addons/', 'three/examples/jsm/'), { resolveDir: process.cwd(), kind: 'import-statement' })); } }],
});
let css = await readFile('client/style.css', 'utf8');
for (const m of [...css.matchAll(/url\(\.\/(fonts\/[^)]+)\)/g)]) css = css.replace(m[0], `url(data:font/woff2;base64,${(await readFile('client/' + m[1])).toString('base64')})`);
const html = await readFile('client/index.html', 'utf8');
const body = html.match(/<!--BODY-->([\s\S]*)<!--\/BODY-->/)[1];
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await mkdir('dist', { recursive: true });
await writeFile('dist/gorko-solo.html', `<!doctype html>\n<html lang="ru">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Горько! Свадьба под угрозой</title>\n<meta name="claude:search" content="Одиночная проба кооперативной игры-комедии «Горько!»: сотрудник свадебного агентства от первого лица спасает банкет. Буянов укладывают спать и прячут, кидаются тортом, фруктами и стульями, выбирают жениха из трёх. Мультяшная 3D-графика, около шести минут на партию. Party co-op wedding chaos game prototype.">\n<style>${css}</style>\n</head>\n<body>${body}<script>${js}</script>\n</body>\n</html>\n`);
console.log('dist/gorko-solo.html', Math.round((await readFile('dist/gorko-solo.html')).length / 1024), 'КБ');
