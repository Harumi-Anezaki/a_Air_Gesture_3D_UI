export interface Landmark {
  x: number;
  y: number;
  z: number;
}

/** 検出した 1 つの手 */
export interface DetectedHand {
  /** カメラ映像上の 21 点（左上が 0,0、右下が 1,1） */
  image: Landmark[];
  /** 手の中心を原点とする 21 点の推定位置（メートル） */
  world: Landmark[];
  score: number;
}

/** メイン画面 → Worker */
export type TrackerRequest =
  | { type: 'init'; wasmLoaderUrl: string; wasmBinaryUrl: string; modelUrl: string }
  | { type: 'frame'; bitmap: ImageBitmap; timestamp: number };

/** Worker → メイン画面 */
export type TrackerResponse =
  | { type: 'loaded' }
  | { type: 'ready' }
  | { type: 'result'; hands: DetectedHand[]; inferenceMs: number }
  | { type: 'error'; message: string };
