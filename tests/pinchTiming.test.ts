import { describe, expect, it } from 'vitest';
import { GestureRecognizer, type GestureEvent } from '../src/gesture/gestureRecognizer';
import { HandTracks } from '../src/gesture/handTracks';
import { FRAME_MS, palmAt, sample } from './helpers';

const HEIGHT_RATIO = 9 / 16;
const POINTING = palmAt(sample('pointing_up'), 0.5, 0.5);
const PINCHING = palmAt(sample('ok_a'), 0.5, 0.5);

/** つまんで離すまでを、指定した検出間隔で再現し、起きた出来事を返す */
function pinchFor(pinchMs: number, detectMs: number, phase: number): GestureEvent[] {
  const tracks = new HandTracks();
  const recognizer = new GestureRecognizer();
  const events: GestureEvent[] = [];
  const pinchFrom = 600;
  let nextDetect = detectMs * phase;
  for (let t = 0; t < 1600; t += FRAME_MS) {
    if (t >= nextDetect) {
      const hand = nextDetect >= pinchFrom && nextDetect < pinchFrom + pinchMs ? PINCHING : POINTING;
      tracks.ingest([hand], hand.aspect, t);
      nextDetect += detectMs;
    }
    events.push(...recognizer.update(tracks.sample(t, FRAME_MS), t, FRAME_MS, HEIGHT_RATIO).events);
  }
  return events;
}

/** 検出の間隔。毎秒 30 回（カメラの上限）から、負荷の高い PC の 12 回まで */
const DETECT_INTERVALS = [33, 40, 50, 66, 80];
/** つまむ瞬間と、検出の瞬間のずれ */
const PHASES = [0, 0.25, 0.5, 0.75];

describe('検出の速さによらず、ピンチの感触をそろえる', () => {
  it.each(DETECT_INTERVALS)('検出が %i ミリ秒おきでも、0.22 秒の素早いつまみを 1 回の tap と数える', (detectMs) => {
    for (const phase of PHASES) expect(pinchFor(220, detectMs, phase)).toEqual(['pinchStart', 'tap']);
  });

  it.each(DETECT_INTERVALS)('検出が %i ミリ秒おきでも、1 回だけの誤検出には反応しない', (detectMs) => {
    for (const phase of PHASES) expect(pinchFor(detectMs * 0.99, detectMs, phase)).toEqual([]);
  });
});
