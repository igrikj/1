// Тела персонажей: у каждого свои пропорции. Общие для физики (сервер) и для моделей (клиент).
// Персонаж смотрит в −Z, его левая рука в −X. Все высоты – от пола у стоящей фигуры, метры.
//
// h – макушка без шляпы; hip – тазовый сустав; lx – разнос ног; th – бедро (голень = hip − th);
// tc, thh, tr – капсула туловища; neck – сустав головы; hc, hhh, hr – капсула головы;
// sx, sy – плечо; ua, fa – плечо и предплечье; ar, lr – толщина рук и ног;
// seat – сколько тела ниже тазового сустава; nod – насколько гнётся шея (нет – тонкая, болтается до 60°).
export const SHAPES = {
  long: { h: 1.985, hip: 0.98, lx: 0.055, th: 0.47, tc: 1.24, thh: 0.16, tr: 0.11, neck: 1.46, hc: 1.73, hhh: 0.17, hr: 0.09, sx: 0.135, sy: 1.42, ua: 0.3, fa: 0.3, ar: 0.045, lr: 0.05, seat: 0.05 },
  egg: { h: 1.15, hip: 0.3, lx: 0.13, th: 0.12, tc: 0.52, thh: 0.03, tr: 0.33, neck: 0.8, hc: 0.92, hhh: 0, hr: 0.22, sx: 0.32, sy: 0.72, ua: 0.17, fa: 0.18, ar: 0.06, lr: 0.06, seat: 0.12, nod: 0.3 },
  bun: { h: 1.32, hip: 0.34, lx: 0.14, th: 0.14, tc: 0.6, thh: 0.04, tr: 0.37, neck: 0.92, hc: 1.05, hhh: 0, hr: 0.25, sx: 0.36, sy: 0.82, ua: 0.19, fa: 0.2, ar: 0.06, lr: 0.06, seat: 0.13, nod: 0.3 },
  pear: { h: 1.605, hip: 0.38, lx: 0.18, th: 0.16, tc: 0.74, thh: 0.08, tr: 0.44, neck: 1.18, hc: 1.34, hhh: 0, hr: 0.25, sx: 0.4, sy: 1.1, ua: 0.27, fa: 0.25, ar: 0.085, lr: 0.1, seat: 0.16, nod: 0.25 },
  hook: { h: 1.65, hip: 0.72, lx: 0.1, th: 0.35, tc: 0.98, thh: 0.12, tr: 0.14, neck: 1.17, hc: 1.42, hhh: 0.08, hr: 0.14, sx: 0.16, sy: 1.13, ua: 0.29, fa: 0.29, ar: 0.05, lr: 0.08, seat: 0.06 },
  delta: { h: 1.65, hip: 0.64, lx: 0.085, th: 0.3, tc: 0.84, thh: 0.08, tr: 0.15, neck: 1.02, hc: 1.25, hhh: 0.06, hr: 0.2, sx: 0.185, sy: 0.96, ua: 0.22, fa: 0.21, ar: 0.055, lr: 0.065, seat: 0.06, nod: 0.6 },
  bell: { h: 1.6, hip: 0.62, lx: 0.09, th: 0.28, tc: 0.92, thh: 0.14, tr: 0.27, neck: 1.18, hc: 1.36, hhh: 0, hr: 0.22, sx: 0.29, sy: 1.1, ua: 0.23, fa: 0.23, ar: 0.05, lr: 0.06, seat: 0.15, nod: 0.3 },
  block: { h: 1.615, hip: 0.42, lx: 0.2, th: 0.18, tc: 0.9, thh: 0.16, tr: 0.33, neck: 1.38, hc: 1.49, hhh: 0, hr: 0.16, sx: 0.44, sy: 1.2, ua: 0.27, fa: 0.42, ar: 0.13, lr: 0.13, seat: 0.08, nod: 0.3 },
  carrot: { h: 1.51, hip: 0.74, lx: 0.055, th: 0.35, tc: 0.92, thh: 0.09, tr: 0.11, neck: 1.08, hc: 1.31, hhh: 0.08, hr: 0.13, sx: 0.125, sy: 1.04, ua: 0.25, fa: 0.25, ar: 0.042, lr: 0.045, seat: 0.04 },
  bull: { h: 1.78, hip: 0.8, lx: 0.055, th: 0.37, tc: 1.2, thh: 0.1, tr: 0.35, neck: 1.55, hc: 1.65, hhh: 0, hr: 0.16, sx: 0.47, sy: 1.4, ua: 0.29, fa: 0.27, ar: 0.14, lr: 0.05, seat: 0.08, nod: 0.3 },
  worm: { h: 1.86, hip: 0.76, lx: 0.11, th: 0.36, tc: 1.02, thh: 0.14, tr: 0.17, neck: 1.24, hc: 1.55, hhh: 0.18, hr: 0.11, sx: 0.2, sy: 1.19, ua: 0.26, fa: 0.25, ar: 0.07, lr: 0.11, seat: 0.08 },
  thumb: { h: 1.5, hip: 0.32, lx: 0.105, th: 0.13, tc: 0.62, thh: 0.14, tr: 0.22, neck: 0.95, hc: 1.18, hhh: 0.09, hr: 0.21, sx: 0.22, sy: 0.88, ua: 0.19, fa: 0.19, ar: 0.055, lr: 0.06, seat: 0.12, nod: 0.3 },
};

// Кто в каком теле. Гости – по ключу, игроки – по номеру места в команде.
export const BODY_OF = {
  groom0: 'long', groom1: 'long', groom2: 'long', bride: 'bell', uncle: 'pear', mil: 'bell', ex: 'bull', photo: 'hook',
  granny: 'egg', valera: 'worm', sveta: 'bell', gena: 'block', olya: 'delta', pasha: 'carrot',
};
export const CREW = [
  { key: 'waiter', title: 'Официант', body: 'egg' },
  { key: 'florist', title: 'Флорист', body: 'thumb' },
  { key: 'guard', title: 'Охрана', body: 'block' },
  { key: 'dj', title: 'Диджей', body: 'worm' },
  { key: 'planner', title: 'Организатор', body: 'bun' },
  { key: 'tamada', title: 'Тамада', body: 'carrot' },
  { key: 'coord', title: 'Координатор', body: 'delta' },
  { key: 'cook', title: 'Повар', body: 'thumb' },
];

const cache = {};
/** Скелет тела: части и суставы. hinge – сгиб вокруг оси X с пределами. */
export function skeleton(shape) {
  if (cache[shape]) return cache[shape];
  const B = SHAPES[shape], sn = B.hip - B.th, half = (l, r) => Math.max(0.01, l / 2 - r * 0.6);
  const parts = [
    { n: 'torso', c: [0, B.tc, 0], hh: B.thh, r: B.tr },
    { n: 'head', c: [0, B.hc, 0], hh: B.hhh, r: B.hr },
  ];
  const joints = [{ a: 0, b: 1, p: [0, B.neck, 0], hinge: [-(B.nod || 1.05), B.nod || 1.05] }]; // тонкая шея болтается, но не складывается пополам
  for (const s of [-1, 1]) parts.push({ n: s < 0 ? 'uarmL' : 'uarmR', c: [s * B.sx, B.sy - B.ua / 2, 0], hh: half(B.ua, B.ar), r: B.ar });
  for (const s of [-1, 1]) parts.push({ n: s < 0 ? 'farmL' : 'farmR', c: [s * B.sx, B.sy - B.ua - B.fa / 2, 0], hh: half(B.fa, B.ar), r: B.ar });
  for (const s of [-1, 1]) parts.push({ n: s < 0 ? 'thighL' : 'thighR', c: [s * B.lx, B.hip - B.th / 2, 0], hh: half(B.th, B.lr), r: B.lr });
  for (const s of [-1, 1]) parts.push({ n: s < 0 ? 'shinL' : 'shinR', c: [s * B.lx, sn / 2, 0], hh: half(sn, B.lr), r: B.lr });
  [-1, 1].forEach((s, i) => {
    joints.push({ a: 0, b: 2 + i, p: [s * B.sx, B.sy, 0] });
    joints.push({ a: 2 + i, b: 4 + i, p: [s * B.sx, B.sy - B.ua, 0], hinge: [-0.05, 2.3] });
    joints.push({ a: 0, b: 6 + i, p: [s * B.lx, B.hip, 0] });
    joints.push({ a: 6 + i, b: 8 + i, p: [s * B.lx, sn, 0], hinge: [-2.2, 0.05] });
  });
  return (cache[shape] = { B, parts, joints, reach: reach(parts, joints) });
}

/** Наибольшее расстояние между частями тела, когда руки и ноги вытянуты: путь через суставы. */
function reach(P, J) {
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const jd = J.map((a, i) => J.map((b, j) => (i === j ? 0 : a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b ? len(a.p, b.p) : 1e9)));
  for (let k = 0; k < J.length; k++) for (let i = 0; i < J.length; i++) for (let j = 0; j < J.length; j++) jd[i][j] = Math.min(jd[i][j], jd[i][k] + jd[k][j]);
  return P.map((_, i) => P.map((__, j) => {
    if (i === j) return 0;
    let d = 1e9;
    J.forEach((a, x) => J.forEach((b, y) => { if ((a.a === i || a.b === i) && (b.a === j || b.b === j)) d = Math.min(d, len(P[i].c, a.p) + jd[x][y] + len(b.p, P[j].c)); }));
    return d;
  }));
}
