import { describe, expect, it } from 'vitest';
import { GESTURE } from '../src/config/gestureConfig';
import { DebouncedFlag } from '../src/gesture/debounce';
import { Ema, PointFilter } from '../src/gesture/smoothing';
import { DETECT_MS } from './helpers';

/** 毎回同じ並びになる疑似乱数（-1〜1） */
function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return (state / 0xffffffff) * 2 - 1;
  };
}
const spread = (values: number[]) => {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
};

describe('カーソルの平滑化', () => {
  const create = () => new PointFilter(GESTURE.pointer.minCutoff, GESTURE.pointer.beta);

  it('止まっている手のブレを半分以下にする', () => {
    const random = noise(7);
    const filter = create();
    const raw: number[] = [];
    const smooth: number[] = [];
    for (let i = 0; i < 400; i++) {
      const x = 0.5 + random() * 0.006;
      raw.push(x);
      smooth.push(filter.update({ x, y: 0.5 }, DETECT_MS).x);
    }
    expect(spread(smooth.slice(50))).toBeLessThan(spread(raw.slice(50)) * 0.5);
  });

  it('速い動きには、検出 2 回分以内の遅れで追従する', () => {
    const filter = create();
    const speed = 1.2; // 画面幅/秒
    let output = 0;
    let input = 0;
    for (let i = 0; i <= 20; i++) {
      input = (speed * i * DETECT_MS) / 1000;
      output = filter.update({ x: input, y: 0 }, DETECT_MS).x;
    }
    const lagMs = ((input - output) / speed) * 1000;
    expect(lagMs).toBeLessThan(DETECT_MS * 2);
  });
});

describe('Ema', () => {
  it('更新間隔が変わっても、同じ時間で同じだけ近づく', () => {
    const coarse = new Ema(80);
    const fine = new Ema(80);
    coarse.update(0, 0);
    fine.update(0, 0);
    coarse.update(1, 100);
    for (let i = 0; i < 10; i++) fine.update(1, 10);
    expect(fine.value).toBeCloseTo(coarse.value ?? NaN, 6);
  });
});

describe('DebouncedFlag', () => {
  it('条件が決めた時間続くまで切り替わらない', () => {
    const flag = new DebouncedFlag(60, 90);
    expect(flag.update(true, false, 0)).toBe(false);
    expect(flag.update(true, false, 40)).toBe(false);
    expect(flag.update(true, false, 80)).toBe(true);
    expect(flag.update(false, true, 120)).toBe(true);
    expect(flag.update(false, true, 200)).toBe(true);
    expect(flag.update(false, true, 210)).toBe(false);
  });

  it('一瞬だけの誤検出では切り替わらない', () => {
    const flag = new DebouncedFlag(60, 90);
    for (let t = 0; t < 1000; t += 80) {
      flag.update(true, false, t);
      expect(flag.update(false, true, t + 40)).toBe(false);
    }
  });

  it('入る値と出る値の間では、今の状態を保つ', () => {
    const flag = new DebouncedFlag(60, 90);
    flag.update(true, false, 0);
    flag.update(true, false, 60);
    for (let t = 100; t < 2000; t += 40) expect(flag.update(false, false, t)).toBe(true);
  });
});
