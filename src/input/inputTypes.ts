export type InputMode = 'camera' | 'mouse';

/**
 * 手 1 つ分の状態。
 * カメラで検出した手もマウスも、この形にそろえてから同じ判定処理に渡す。
 */
export interface HandState {
  id: number;
  /** カーソルの位置。画面の左上が (0,0)、右下が (1,1) */
  x: number;
  y: number;
  /** 両手の間隔を測るための位置。画面の端で止めない（単位はカメラ映像の幅） */
  spanX: number;
  spanY: number;
  pinching: boolean;
  palmOpen: boolean;
  /** 判定に使ったピンチ比（デバッグ表示用）。マウスでは null */
  pinchRatio: number | null;
}

export interface InputSource {
  /** 描画 1 回ごとに呼び、今の手の状態を返す */
  sample(now: number, dtMs: number): readonly HandState[];
  /** 前回の呼び出しから溜まった、ホイールによるズーム倍率を取り出す */
  takeWheelZoom(): number;
  dispose(): void;
}
