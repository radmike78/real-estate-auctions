import { describe, expect, it } from 'vitest';
import { pressGuard } from './pressGuard';

describe('pressGuard (a double-click never answers two steps)', () => {
  it('refuses a press on another step straight after an accepted one, and accepts it after the gap', () => {
    let t = 1000;
    const press = pressGuard(400, () => t);
    expect(press('deal1|paid')).toBe(true);
    t += 120; // the second click of a double-click, now on the next step's button
    expect(press('deal1|finished')).toBe(false);
    t += 100; // a third fast click is refused too: the refused press didn't count
    expect(press('deal1|finished')).toBe(false);
    t += 400;
    expect(press('deal1|finished')).toBe(true);
  });

  it('lets the same step be pressed again at once, and any step on a first press', () => {
    let t = 0;
    const press = pressGuard(400, () => t);
    expect(press('a')).toBe(true);
    t += 50;
    expect(press('a')).toBe(true);
    expect(pressGuard(400, () => 0)('b')).toBe(true);
  });
});
