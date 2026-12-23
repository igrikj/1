// Все настройки баланса в одном месте. Время в секундах, 1 единица = примерно ширина таракана.
export const CFG = {
  DT: 1 / 30, SNAP: 1 / 15,
  ROUND: 180, REVEAL: 6,
  CROWD: 54,                 // всего тараканов на кухне вместе с игроками
  WALK: 3.4, RUN: 7.6, ACC: 26, TURN: 11, JUMP: 7.4, GRAV: 20,
  REACH: 2.7,                // с какого расстояния цепляется бомба
  FUSE: 7, TICK: 4,          // бомба молчит FUSE-TICK секунд, потом тикает у всех на виду
  PASS: 2.5,                 // меньше этого после передачи не остаётся
  CD: 6, CD_MISS: 14,        // перезарядка: обычная и после убийства невиновного
  SHAME: 2.4,                // сколько виновник стоит, закрыв лицо
  BLAST: 3.2, STUN: 0.9, FLEE: 10,
  EAT: 2.6, LIST: 3,
  PTS: { kill: 3, bot: -1, food: 1, list: 2, alive: 3 },
};
// Коды действий, которые видят все
export const ACT = { idle: 0, walk: 1, run: 2, jump: 3, eat: 4, dance: 5, peek: 6, tired: 7, hit: 8, bomb: 9 };
export const ACT_NAME = Object.keys(ACT);
export const BTN = { run: 1, jump: 2, eat: 4 };
