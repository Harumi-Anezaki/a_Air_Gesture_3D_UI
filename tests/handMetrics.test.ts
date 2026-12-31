import { describe, expect, it } from 'vitest';
import { GESTURE } from '../src/config/gestureConfig';
import { measureHand } from '../src/gesture/handMetrics';
import { sample, shifted } from './helpers';

const { pinch, palm } = GESTURE;
const measure = (name: string) => {
  const hand = sample(name);
  return measureHand(hand.image, hand.world, hand.aspect);
};

describe('実際の手の座標としきい値', () => {
  it.each(['ok_a', 'ok_c'])('つまんだ手（%s）は、ピンチの条件を満たす', (name) => {
    const hand = measure(name);
    expect(hand.pinchRatio).toBeLessThan(pinch.enterRatio);
    expect(hand.indexReach).toBeGreaterThanOrEqual(pinch.minIndexReach);
  });

  it('握り拳は、距離だけならピンチに見えるが、人差し指の伸びで除かれる', () => {
    const hand = measure('fist');
    expect(hand.pinchRatio).toBeLessThan(pinch.enterRatio);
    expect(hand.indexReach).toBeLessThan(pinch.minIndexReach);
  });

  it.each(['woman_hands_0', 'woman_hands_1'])('力を抜いた手（%s）は、ピンチが解除され、パーにもならない', (name) => {
    const hand = measure(name);
    expect(hand.pinchRatio).toBeGreaterThan(pinch.exitRatio);
    expect(hand.pinchRatio).toBeLessThan(palm.exitRatio);
  });

  it.each(['left_hands_0', 'left_hands_1', 'right_hands_0', 'right_hands_1'])('開いた手（%s）は、パーの条件を満たす', (name) => {
    const hand = measure(name);
    expect(hand.minReach).toBeGreaterThanOrEqual(palm.enterReach);
    expect(hand.pinchRatio).toBeGreaterThanOrEqual(palm.enterRatio);
  });

  it.each(['pointing_up', 'thumb_up', 'victory', 'fist'])('指を折った手（%s）は、パーにならない', (name) => {
    expect(measure(name).minReach).toBeLessThan(palm.exitReach);
  });

  it('判定に使う比率は、映像の中の位置と大きさによらない', () => {
    const hand = sample('ok_c');
    const moved = shifted(hand, 0.2, -0.1);
    const small = { ...hand, image: hand.image.map((p) => ({ x: p.x * 0.4, y: p.y * 0.4, z: p.z })) };
    const base = measureHand(hand.image, hand.world, hand.aspect).pinchRatio;
    expect(measureHand(moved.image, moved.world, moved.aspect).pinchRatio).toBeCloseTo(base, 6);
    expect(measureHand(small.image, small.world, small.aspect).pinchRatio).toBeCloseTo(base, 6);
  });
});
