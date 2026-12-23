// Все числа баланса в одном месте. Крутить здесь.
export const CFG = {
  TICK: 1 / 30,
  SNAP: 1 / 15,

  // Расписание банкета, секунды
  DURATION: 336,
  TOAST: [80, 122],
  DANCE: [200, 240],
  PHOTO: [288, 326],

  LOVE_START: 50,
  WIN_LOVE: 50,

  // Игрок
  WALK: 3.3,
  RUN: 4.7,
  // Скорость при переноске: [один, двое, трое и больше]
  CARRY: { 1: [0.6, 0.95, 1], 3: [0.26, 0.6, 0.9] },
  RUN_CARRY: 1.15,

  // Оглушение
  HUG_TIME: 2.0,
  SLEEP: 100,
  SNORE: 25,
  PLAYER_SLEEP: 7,
  DROPS_DELAY: 12,
  TRAY_NOISE: 9,

  // Подозрение
  SEE_DIST: 10,
  SEE_FOV: 1.05, // половина угла, рад
  SEE_FIRST: 6,
  SEE_FIRST_MIL: 13, // тёща
  SEE_HOLD: 1.3, // в секунду, пока тело на виду
  WITNESS: 8,
  WITNESS_MAX: 24,
  SUS_DECAY: 0.45,

  // Голос
  TALK_GAP: 2.0, // пауза, после которой гостю скучно
  TALK_NEED: 10, // сколько проговорить, чтобы гость успокоился
  CALM: 35,
  TOAST_NEED: 8,
  GORKO_TIME: 10,
  GORKO_CD: 60,
  MUSIC_TIME: 12,
  MUSIC_CD: 22,

  // Сколько Любви в секунду отнимают буяны
  DRAIN: { uncle: 0.24, ex: 0.3, claim: 0.2 },

  // Броски
  CHARGE: 0.7, // полный замах, секунды
  BLIND: 9, // торт в лицо
  TUMBLE: 5, // сбили с ног
  HARD_HIT: 7.2, // с такой скорости стул и арбуз вырубают по-настоящему
  FOOD_RESPAWN: 14,
  MAX_FIGHTERS: 5,

  DANCE_NEED: 8,
  PHOTO_SHARE: 0.7,

  TIPS: {
    win: 100, calm: 30, hide: 20, toast: 30, answer: 10,
    stickRight: 60, stickWrong: -30, taxi: -30, caught: -40,
    sabWin: 250, sabotage: 40, sabFired: -50, sabWrongGroom: 150,
    groom: 75, bet: [100, 60, 30],
  },
  SAB_CD: 30,
  SAB_MAX: 3,
};

export const BOWS = ['красная', 'синяя', 'жёлтая'];

export const TRAITS = [
  { id: 'tickle', act: 'Пощекотать', yes: 'Боится щекотки', no: 'Щекотки не боится', ryes: 'Ахаха! Хватит! Ой не могу!', rno: '…и что ты делаешь?' },
  { id: 'left', act: 'Кинуть помидор', yes: 'Левша', no: 'Правша', ryes: '*поймал помидор левой рукой*', rno: '*поймал помидор правой рукой*' },
  { id: 'nuts', act: 'Угостить орехами', yes: 'Аллергия на орехи', no: 'Орехи обожает', ryes: 'А-а-апчхи!!! Там что, орехи?!', rno: 'М-м-м, орешки. Ещё есть?' },
  { id: 'name', act: 'Спросить имя тёщи', yes: 'Знает, как зовут тёщу', no: 'Вечно путает имя тёщи', ryes: 'Тёщу? Людмила Петровна, кто ж её не знает.', rno: 'Тёщу?.. Э-э-э… Зинаида?' },
];
export const TRAIT_OPEN = [0, 0, 130, 175]; // когда в анкете проступает строка

export const ORDERS = {
  drink: { txt: 'Выпей 3 бокала', pay: 40, need: 3 },
  photo: { txt: 'Попади в кадр фотографу 2 раза', pay: 40, need: 2 },
  stage: { txt: 'Простой у микрофона 10 секунд подряд', pay: 40, need: 10 },
  granny: { txt: 'Побудь рядом с бабушкой Нюрой 12 секунд', pay: 40, need: 12 },
  carried: { txt: 'Пусть друзья пронесут тебя 5 метров (Z – прикинуться спящим)', pay: 80, need: 5 },
  gorko: { txt: 'Выруби двоих под крик «Горько!»', pay: 120, need: 2 },
  main: { txt: 'Вынеси тело через главный вход', pay: 120, need: 1 },
  slow: { txt: 'Продержи спящего гостя на танцполе 8 секунд', pay: 120, need: 8 },
};
