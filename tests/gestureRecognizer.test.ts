import { beforeEach, describe, expect, it } from 'vitest';
import { GESTURE } from '../src/config/gestureConfig';
import { GestureRecognizer, type GestureEvent, type GestureFrame } from '../src/gesture/gestureRecognizer';
import type { HandState } from '../src/input/inputTypes';
import { FRAME_MS, handState } from './helpers';

const HEIGHT_RATIO = 9 / 16;

describe('GestureRecognizer', () => {
  let recognizer: GestureRecognizer;
  let now: number;
  let events: GestureEvent[];
  let frame: GestureFrame;

  beforeEach(() => {
    recognizer = new GestureRecognizer();
    now = 1000;
    events = [];
  });

  /** 指定した時間だけ、毎秒 60 回の間隔で手の状態を送り続ける */
  const play = (ms: number, hands: HandState[] | ((progress: number) => HandState[])) => {
    const steps = Math.max(1, Math.round(ms / FRAME_MS));
    for (let i = 1; i <= steps; i++) {
      now += FRAME_MS;
      frame = recognizer.update(typeof hands === 'function' ? hands(i / steps) : hands, now, FRAME_MS, HEIGHT_RATIO);
      events.push(...frame.events);
    }
    return frame;
  };

  it('手がなければ none、見えていれば move になる', () => {
    expect(play(50, []).kind).toBe('none');
    expect(play(50, [handState()]).kind).toBe('move');
  });

  it('つまんですぐ離すと tap になる', () => {
    play(100, [handState()]);
    expect(play(200, [handState({ pinching: true })]).kind).toBe('pinch');
    play(50, [handState()]);
    expect(events).toEqual(['pinchStart', 'tap']);
  });

  it('長くつまんで離したときは tap にしない', () => {
    play(GESTURE.tap.maxMs + 100, [handState({ pinching: true })]);
    play(50, [handState()]);
    expect(events).toEqual(['pinchStart', 'release']);
  });

  it('つまんだまま動かすとドラッグになり、離すと終わる', () => {
    play(300, (t) => [handState({ x: 0.5 + 0.1 * t, pinching: true })]);
    expect(frame.kind).toBe('drag');
    play(50, [handState({ x: 0.6 })]);
    expect(events).toEqual(['pinchStart', 'dragStart', 'release']);
  });

  it('カメラの手は、マウスより大きく揺れてもドラッグにしない', () => {
    const drift = (t: number) => [handState({ x: 0.5 + 0.03 * t, pinching: true })];
    recognizer.setMode('camera');
    play(200, drift);
    play(50, [handState({ x: 0.53 })]);
    expect(events).toEqual(['pinchStart', 'tap']);

    events = [];
    recognizer.setMode('mouse');
    play(200, drift);
    play(50, [handState({ x: 0.53 })]);
    expect(events).toEqual(['pinchStart', 'dragStart', 'release']);
  });

  it('つまんだまま手を見失ったら、tap ではなく取り消しにする', () => {
    play(100, [handState({ pinching: true })]);
    play(50, []);
    expect(events).toEqual(['pinchStart', 'cancel']);
  });

  describe('両手ズーム', () => {
    const pair = (span: number, left = true, right = true) => [
      handState({ id: 1, x: 0.5 - span / 2, pinching: left }),
      handState({ id: 2, x: 0.5 + span / 2, pinching: right }),
    ];

    it('両手の間隔を 2 倍にすると、無視する範囲を引いた倍率になる', () => {
      play(200, pair(0.3));
      expect(frame.kind).toBe('zoom');
      play(400, (t) => pair(0.3 + 0.3 * t));
      play(600, pair(0.6));
      expect(frame.zoomScale).toBeCloseTo(2 - GESTURE.zoom.deadZone, 1);
    });

    it('わずかな揺れでは倍率を変えない', () => {
      play(200, pair(0.4));
      play(500, (t) => pair(0.4 * (1 + 0.03 * Math.sin(t * 20))));
      expect(frame.zoomScale).toBe(1);
    });

    it('片手ドラッグの途中で両手になったら、ドラッグを取り消してズームに移る', () => {
      play(200, (t) => [handState({ id: 1, x: 0.3 + 0.1 * t, pinching: true })]);
      play(200, [handState({ id: 1, x: 0.4, pinching: true }), handState({ id: 2, x: 0.8, pinching: true })]);
      expect(events).toEqual(['pinchStart', 'dragStart', 'cancel', 'zoomStart']);
    });

    it('終わった後は、両手を離すまで次のピンチを受け付けない', () => {
      play(200, pair(0.3));
      events = [];
      play(300, pair(0.3, true, false));
      expect(events).toEqual(['zoomEnd']);
      expect(frame.kind).toBe('none');
      play(100, pair(0.3, false, false));
      play(100, pair(0.3, true, false));
      expect(events).toEqual(['zoomEnd', 'pinchStart']);
    });
  });

  describe('パーの維持', () => {
    const open = (x = 0.5) => handState({ x, palmOpen: true });

    it('止めたまま決めた時間が過ぎると、1 回だけリセットする', () => {
      play(GESTURE.palm.holdMs * 0.6, [open()]);
      expect(frame.kind).toBe('palm');
      expect(events).toEqual([]);
      play(GESTURE.palm.holdMs * 3, [open()]);
      expect(events).toEqual(['reset']);
    });

    it('手の形を崩せば、もう一度リセットできる', () => {
      play(GESTURE.palm.holdMs + 100, [open()]);
      play(100, [handState()]);
      play(GESTURE.palm.holdMs + 100, [open()]);
      expect(events).toEqual(['reset', 'reset']);
    });

    it('手を開いたまま動かしている間は、リセットしない', () => {
      play(4000, (t) => [open(0.5 + 0.35 * Math.sin(t * Math.PI * 6))]);
      expect(events).toEqual([]);
    });
  });

  it('先につまんだ手が、カーソルを引き継ぐ', () => {
    play(100, [handState({ id: 1, x: 0.2 }), handState({ id: 2, x: 0.8 })]);
    expect(frame.activeId).toBe(1);
    play(100, [handState({ id: 1, x: 0.2 }), handState({ id: 2, x: 0.8, pinching: true })]);
    expect(frame.activeId).toBe(2);
    expect(frame.speed).toBe(0);
  });

  it('縦の速さも画面幅の単位で測る', () => {
    play(1000, (t) => [handState({ y: 0.2 + 0.5 * t })]);
    expect(frame.velocity.y).toBeCloseTo(0.5 * HEIGHT_RATIO, 2);
  });
});
