// Loads everything once; each place asks only for the textures it needs.
import { tex, json, image, pixels } from './core.js';
import { unpack } from './unpack.js';
import { SPECIES } from './tree.js';
import { PLACES } from './env.js'; import { openSite } from './site.js';
export const T = { img: {}, relief: {}, cats: {} };
const once = {}; const need = (k, f) => once[k] ||= f().then(r => T[k] = r, e => { delete once[k]; throw e; }); /* a lost download may be asked for again */
export async function common() {
  await Promise.all([need('leaf_c', () => tex('tex/leaf_c', { wrap: false })), need('leaf_n', () => tex('tex/leaf_n', { wrap: false })), need('fern_c', () => tex('tex/fern_c', { wrap: false })), need('fern_n', () => tex('tex/fern_n', { wrap: false }))]);
}
export const cat = k => once['cat' + k] ||= json(`cats/${k}.json`).then(unpack).then(d => T.cats[k] = d).catch(e => { delete once['cat' + k]; throw e; });
export async function place(key, species) {
  const p = PLACES[key], b = SPECIES[species || p.species].bark, jobs = [];
  const set = n => jobs.push(need(n + '_c', () => tex('tex/' + n + '_c', { srgb: true })), need(n + '_n', () => tex('tex/' + n + '_n')), need(n + '_r', () => tex('tex/' + n + '_r')));
  const wood = !p.site || p.far; if (wood) set(b); if (p.ground) set(p.ground); if (p.site) jobs.push(need('site_' + p.site, () => json(`sites/${p.site}.json`).then(openSite)), ...['c', 'd'].map(k => T.img[p.site + '_' + k] || image(`sites/${p.site}_${k}.webp`).then(i => T.img[p.site + '_' + k] = i))); if (p.lawn) set(p.lawn); if (key === 'yard') set('wall'); if (PLACES[key].species !== species && p.far) set(SPECIES[p.species].bark);
  jobs.push(need(p.bg + '_bg', () => tex('env/' + p.bg + '_bg', { aniso: 1 })), image(`env/${p.bg}_ibl.png`).then(i => T.img[p.bg + '_ibl'] = i), image(`env/${p.bg}_ibe.png`).then(i => T.img[p.bg + '_ibe'] = i));
  await Promise.all(jobs); if (wood && !T.relief[b]) { const i = T[b + '_r'].image; T.relief[b] = { n: 256, d: pixels(i, 256, 256) }; }
}
