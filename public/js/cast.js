// Who is in the forest. Bodies come from tools/make_people.py, everything else about a person is here: clothes, lamp, gait, voice.
import { clamp } from './math.js';
const cloth = (c, r = 0.82, n = 1, mode = 0, f = 260, o = {}) => ({ col: [...c, 1], par: [r, n, mode, f], ...o });
const BEAM = (hot, spill, col, I) => ({ hot, cos: Math.cos(spill), col, I });
const wear = (o) => {
  const two = o.yoke ? { col2: [...o.yoke, 1], fx: [o.quilt || 0, o.split || 1.3, 1] } : { fx: [o.quilt || 0, 0, 0] },
    arm = o.arm || o.jacket;
  return {
    lining: o.lining,
    jacket: { ...cloth(o.jacket, o.shine || 0.74, 1, 0, 340, two), col: [...o.jacket, 0.9] },
    sleeveL: cloth(arm, o.shine || 0.74, 1, o.pipe ? -1.31 : 0, 340, { fx: [o.quilt || 0, 0, 0] }),
    sleeveR: cloth(arm, o.shine || 0.74, 1, o.pipe ? -1.31 : 0, 340, { fx: [o.quilt || 0, 0, 0] }),
    hood: cloth(
      (o.yoke || o.jacket).map((x) => x * 0.9),
      0.8,
      1,
      0,
      340,
    ),
    legL: cloth(o.pants, 0.86, 1, 0, 420),
    legR: cloth(o.pants, 0.86, 1, 0, 420),
    handL: cloth(o.glove || [0.016, 0.016, 0.018], 0.7, 1, 0, 300),
    handR: cloth(o.glove || [0.016, 0.016, 0.018], 0.7, 1, 0, 300),
    beanie: cloth(o.hat || [0, 0, 0], 0.95, 2, 0, 190),
    pom: cloth(o.pom || [0.5, 0.5, 0.46], 0.95, 2.6, 0, 700),
    hair: { col: [...o.hair, 1], par: [0.5, 0, 0, 0] },
    // white soles below the split line
    boots: cloth(o.boots, 0.6, 0.5, 0, 30, { col2: [...(o.sole || [0.42, 0.41, 0.38]), 1], fx: [0, 0.034, -1] }),
    eyes: { col: [1, 1, 1, 0], par: [0.12, 0, 1, 1] },
    head: { col: [1, 1, 1, 0], par: [0.5, 0, 0, 1] },
    vest: {},
    pack: { ...cloth(o.pack || [0, 0, 0], 0.7, 1.4, -1.86, 60), col: [...(o.pack || [0, 0, 0]), 0.7] },
    straps: cloth([0.014, 0.014, 0.015], 0.6, 1, 0, 200),
  };
};
export const CAST = [
  {
    id: 'tema',
    name: 'Тёма',
    acc: 'Тёму',
    dat: 'Тёме',
    torch: 'hand',
    beam: BEAM(0.13, 0.8, [1, 0.965, 0.9], 2.2),
    voice: { f: 128, form: 1, rate: 1 },
    o: { seed: 3, phase: 0.1, aimK: 6, lean: 0.05, slot: [0.2, 4.2], pace: 0.95 },
    mats: wear({
      jacket: [0.05, 0.062, 0.03],
      arm: [0.036, 0.044, 0.023],
      yoke: [0.2, 0.1, 0.012],
      split: 1.33,
      pants: [0.03, 0.03, 0.034],
      hat: [0.03, 0.03, 0.032],
      hair: [0.05, 0.03, 0.017],
      boots: [0.03, 0.03, 0.034],
      lining: [0.42, 0.06, 0.02],
    }),
  },
  {
    id: 'lera',
    name: 'Лера',
    acc: 'Леру',
    dat: 'Лере',
    girl: true,
    torch: 'head',
    tilt: -0.5,
    beam: BEAM(0.17, 0.86, [0.8, 0.92, 1.12], 2.0),
    voice: { f: 212, form: 1.17, rate: 1.08 },
    o: { seed: 23, phase: 0.6, slot: [0.62, 5.6], pace: 0.9 },
    mats: wear({
      jacket: [0.27, 0.022, 0.018],
      quilt: 0.058,
      shine: 0.5,
      pants: [0.038, 0.052, 0.085],
      hat: [0.4, 0.38, 0.34],
      hair: [0.2, 0.095, 0.036],
      boots: [0.3, 0.29, 0.27],
      pack: [0.03, 0.036, 0.026],
      glove: [0.05, 0.045, 0.045],
      pipe: 1,
      lining: [0.03, 0.09, 0.2],
    }),
  },
  {
    id: 'gosha',
    name: 'Гоша',
    acc: 'Гошу',
    dat: 'Гоше',
    torch: 'hand',
    beam: BEAM(0.12, 0.74, [0.93, 0.97, 1.02], 2.5),
    voice: { f: 112, form: 0.93, rate: 0.95 },
    o: { seed: 37, phase: 0.9, slot: [-0.55, 6.0], pace: 0.85, leftUp: 1 },
    mats: wear({
      jacket: [0.022, 0.032, 0.062],
      pants: [0.034, 0.031, 0.025],
      hat: [0.3, 0.105, 0.012],
      pom: [0.55, 0.5, 0.42],
      hair: [0.17, 0.062, 0.02],
      boots: [0.05, 0.03, 0.016],
      sole: [0.1, 0.07, 0.04],
      pack: [0.02, 0.05, 0.045],
      lining: [0.05, 0.16, 0.03],
    }),
  },
  {
    id: 'max',
    name: 'Макс',
    acc: 'Макса',
    dat: 'Максу',
    torch: 'hand',
    beam: BEAM(0.135, 0.8, [0.84, 0.94, 1.08], 2.3),
    voice: { f: 104, form: 0.97, rate: 1.12 },
    o: { seed: 11, phase: 0.2, slot: [-0.1, 5.0], pace: 1 },
    mats: wear({
      jacket: [0.024, 0.025, 0.027],
      arm: [0.17, 0.17, 0.16],
      pants: [0.05, 0.066, 0.1],
      hair: [0.022, 0.019, 0.018],
      boots: [0.028, 0.03, 0.034],
      lining: [0.3, 0.2, 0.02],
    }),
  },
];
// options for Person: the first-person camera hangs on the chest, so its place depends on how thick the jacket is
export function options(c, rig, extra = {}) {
  const j = rig.info.joints.chest;
  return {
    rig: c.id,
    torch: c.torch,
    tilt: c.tilt,
    mats: c.mats,
    cam: [0.015, 0.085, clamp(rig.info.front - j[2] + 0.045, 0.17, 0.26)],
    ...c.o,
    ...extra,
  };
}
