import { measureHand } from '../src/gesture/handMetrics';
import type { HandState } from '../src/input/inputTypes';
import type { DetectedHand, Landmark } from '../src/tracking/trackingTypes';
import samples from './fixtures/handSamples.json';

/** テストで使う、カメラの検出間隔（毎秒 25 回）と描画間隔（毎秒 60 回） */
export const DETECT_MS = 40;
export const FRAME_MS = 1000 / 60;

export interface HandSample extends DetectedHand {
  aspect: number;
}

/** 公開写真の手を MediaPipe 0.10.35 で測った座標 */
export function sample(name: string): HandSample {
  const found = samples.find((entry) => entry.name === name);
  if (!found) throw new Error(`unknown sample: ${name}`);
  return { image: found.landmarks.map(toLandmark), world: found.world.map(toLandmark), aspect: found.aspect, score: 1 };
}

/** 手の形を保ったまま、映像上の位置をずらす */
export function shifted(hand: HandSample, dx: number, dy = 0): HandSample {
  return { ...hand, image: hand.image.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
}

/** 手のひらの中心（カーソルの基準になる 5 点の平均）が、指定した位置に来るようにずらす */
export function palmAt(hand: HandSample, x: number, y: number): HandSample {
  const { centerX, centerY } = measureHand(hand.image, hand.world, hand.aspect);
  return shifted(hand, x - centerX, y - centerY);
}

export function handState(overrides: Partial<HandState> = {}): HandState {
  const x = overrides.x ?? 0.5;
  const y = overrides.y ?? 0.5;
  return { id: 1, x, y, spanX: x, spanY: y, pinching: false, palmOpen: false, pinchRatio: null, ...overrides };
}

function toLandmark(values: number[]): Landmark {
  const [x = 0, y = 0, z = 0] = values;
  return { x, y, z };
}
