import { describe, expect, it } from 'vitest';
import { VIEW } from '../src/config/sceneConfig';
import { ViewMotion } from '../src/interaction/viewMotion';
import { FRAME_MS } from './helpers';

const run = (view: ViewMotion, ms: number, step?: () => void, frozen = false) => {
  for (let t = 0; t < ms; t += FRAME_MS) {
    step?.();
    view.update(FRAME_MS, frozen);
  }
};

describe('ViewMotion', () => {
  it('ゆっくりした動きでは回さず、速い動きでは手と同じ向きに回す', () => {
    const slow = new ViewMotion();
    const still = new ViewMotion();
    run(slow, 500, () => slow.spin({ x: 0.15, y: 0 }, 0.15, FRAME_MS));
    run(still, 500);
    expect(slow.yaw).toBeCloseTo(still.yaw, 6);

    const fast = new ViewMotion();
    run(fast, 500, () => fast.spin({ x: 0.8, y: 0 }, 0.8, FRAME_MS));
    expect(fast.yaw - still.yaw).toBeGreaterThan(0.5);
  });

  it('手を止めると、惰性で少し回ってから止まる', () => {
    const view = new ViewMotion();
    run(view, 300, () => view.spin({ x: 1, y: 0 }, 1, FRAME_MS));
    const released = view.ringYaw;
    run(view, 4000);
    const settled = view.ringYaw;
    run(view, 1000);
    expect(settled - released).toBeGreaterThan(0.2);
    expect(view.ringYaw - settled).toBeLessThan(0.06);
  });

  it('パネルを触っている間は回らない', () => {
    const view = new ViewMotion();
    run(view, 1000, undefined, true);
    const before = view.ringYaw;
    run(view, 1000, undefined, true);
    expect(view.ringYaw - before).toBeLessThan(1e-3);
  });

  it('ズームは範囲を超えない', () => {
    const view = new ViewMotion();
    view.beginZoom();
    view.zoomTo(100);
    run(view, 2000);
    expect(view.zoom).toBeCloseTo(VIEW.maxZoom, 3);
    view.beginZoom();
    view.zoomTo(0.001);
    run(view, 2000);
    expect(view.zoom).toBeCloseTo(VIEW.minZoom, 3);
  });

  it('何周回した後でも、最短の向きで全体ビューに戻る', () => {
    const view = new ViewMotion();
    run(view, 6000, () => view.spin({ x: 1, y: 0.4 }, 1.1, FRAME_MS));
    view.zoomBy(1.5);
    const turns = view.yaw;
    view.goHome();
    run(view, 1800);
    expect(Math.abs(view.yaw - turns)).toBeLessThanOrEqual(Math.PI + 0.1);
    expect(Math.cos(view.yaw - VIEW.homeYaw)).toBeCloseTo(1, 3);
    expect(view.pitch).toBeCloseTo(VIEW.homePitch, 2);
    expect(view.zoom).toBeCloseTo(1, 2);
  });
});
