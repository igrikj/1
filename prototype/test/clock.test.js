import test from 'node:test';
import assert from 'node:assert/strict';
import { Clock } from '../client/clock.js';
import { CFG } from '../shared/config.js';

for (const hz of [30, 60, 75, 144, 240]) test(`шагов 30 в секунду при ${hz} кадрах`, () => {
  const c = new Clock(1000, CFG.TICK); let n = 0;
  for (let i = 1; i <= hz * 10; i++) n += c.steps(c.frame(1000 + (i * 1000) / hz));
  assert.ok(Math.abs(n - 300) <= 1, `вышло ${n} за 10 секунд`);
});

test('первый кадр раньше загрузки и долгая пауза не дают рывка', () => {
  const c = new Clock(5000, CFG.TICK);
  assert.equal(c.frame(4200), 0);
  assert.ok(c.steps(c.frame(60000)) <= 3);
});
