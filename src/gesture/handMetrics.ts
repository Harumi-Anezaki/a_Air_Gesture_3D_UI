import type { Landmark } from '../tracking/trackingTypes';

/** MediaPipe Hand Landmarker の 21 点の番号 */
export const LANDMARK = {
  wrist: 0,
  thumbTip: 4,
  indexBase: 5,
  indexTip: 8,
  middleBase: 9,
  ringBase: 13,
  pinkyBase: 17,
} as const;

/** 骨格ラインとして結ぶ点の組 */
export const HAND_BONES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/** 指先と第二関節の番号（人差し指、中指、薬指、小指） */
const FINGER_JOINTS: ReadonlyArray<readonly [tip: number, pip: number]> = [
  [8, 6],
  [12, 10],
  [16, 14],
  [20, 18],
];

/** 手のひらの中心として平均する点。指を動かしてもほとんど動かない 5 点を選ぶ */
const PALM_POINTS = [
  LANDMARK.wrist,
  LANDMARK.indexBase,
  LANDMARK.middleBase,
  LANDMARK.ringBase,
  LANDMARK.pinkyBase,
] as const;

export interface HandMetrics {
  /** 手のひらの中心（カメラ映像上の割合。左右反転はしていない） */
  centerX: number;
  centerY: number;
  /** 手のひらの大きさ（映像の高さを 1 とする） */
  palmSize: number;
  /** 親指先と人差し指先の距離 ÷ 手のひらの大きさ */
  pinchRatio: number;
  /** 人差し指の伸び */
  indexReach: number;
  /** 人差し指〜小指のうち、最も伸びていない指の伸び */
  minReach: number;
}

/**
 * 21 点の座標から、判定に使う値を求める。
 *
 * ピンチ比は映像上の 2 次元距離で測る。3 次元の推定座標は、指先が触れていても
 * 約 6cm 離れた値になることがあり、ピンチの判定には使えない。
 * 指の伸びは、手の傾きの影響を受けにくい 3 次元の推定座標で測る。
 */
export function measureHand(image: readonly Landmark[], world: readonly Landmark[], aspect: number): HandMetrics {
  let centerX = 0;
  let centerY = 0;
  for (const index of PALM_POINTS) {
    centerX += at(image, index).x / PALM_POINTS.length;
    centerY += at(image, index).y / PALM_POINTS.length;
  }

  // 手が前後に傾いても極端に小さくならないよう、縦と横の長いほうを大きさとする
  const palmSize = Math.max(
    imageDistance(image, LANDMARK.wrist, LANDMARK.middleBase, aspect),
    imageDistance(image, LANDMARK.indexBase, LANDMARK.pinkyBase, aspect),
    1e-6,
  );

  const wrist = at(world, LANDMARK.wrist);
  const reaches = FINGER_JOINTS.map(
    ([tip, pip]) => worldDistance(at(world, tip), wrist) / Math.max(worldDistance(at(world, pip), wrist), 1e-6),
  );

  return {
    centerX,
    centerY,
    palmSize,
    pinchRatio: imageDistance(image, LANDMARK.thumbTip, LANDMARK.indexTip, aspect) / palmSize,
    indexReach: reaches[0] ?? 0,
    minReach: Math.min(...reaches),
  };
}

function at(points: readonly Landmark[], index: number): Landmark {
  const point = points[index];
  if (!point) throw new RangeError(`landmark ${index} is missing`);
  return point;
}

function imageDistance(points: readonly Landmark[], a: number, b: number, aspect: number): number {
  const p = at(points, a);
  const q = at(points, b);
  return Math.hypot((p.x - q.x) * aspect, p.y - q.y);
}

function worldDistance(p: Landmark, q: Landmark): number {
  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
}
