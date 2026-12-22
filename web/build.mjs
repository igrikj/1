// Сборка в один самодостаточный HTML: код, модели и шрифт внутри.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
mkdirSync('dist', { recursive: true });
const targets = process.argv[2] === 'viewer' ? ['viewer'] : ['main'];
for (const t of targets) {
  const r = await build({ entryPoints: [`src/${t}.js`], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false,
    loader: { '.glb': 'binary', '.glsl': 'text' }, legalComments: 'none' });
  const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
  let html = t === 'viewer' ? '<!DOCTYPE html><meta charset=utf8><style>body{margin:0;overflow:hidden}</style><body><script type="module">/*JS*/</script>'
    : readFileSync('src/index.html', 'utf8');
  if (t === 'main') {
    const f = (n) => readFileSync(`node_modules/@fontsource/rubik/files/rubik-${n}.woff2`).toString('base64');
    html = html.replace(/\{\{font:([\w-]+)\}\}/g, (_, n) => `data:font/woff2;base64,${f(n)}`);
  }
  html = html.replace('/*JS*/', () => js);
  const out = t === 'viewer' ? 'dist/viewer.html' : 'dist/index.html';
  writeFileSync(out, html);
  console.log(out, (html.length / 1024).toFixed(0) + ' KB');
}
