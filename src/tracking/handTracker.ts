import wasmLoaderUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import wasmBinaryUrl from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import workerUrl from './handTracker.worker.ts?worker&url';
import type { DetectedHand, TrackerRequest, TrackerResponse } from './trackingTypes';

const MODEL_PATH = 'models/hand_landmarker.task';
const LOAD_TIMEOUT_MS = 30_000;

export interface TrackerResult {
  hands: DetectedHand[];
  /** カメラ映像の幅 ÷ 高さ */
  aspect: number;
  inferenceMs: number;
}

export interface TrackerHandlers {
  /** 検出に回すフレームを取り込んだ瞬間 */
  onCapture(video: HTMLVideoElement): void;
  onResult(result: TrackerResult): void;
  onError(message: string): void;
}

/**
 * 手の検出を Web Worker で行う。
 * 検出は 1 回に数十 ms かかり、画面の描画（1 コマ約 17ms）を止めてしまうため、別スレッドに分ける。
 */
export class HandTracker {
  private session = 0;
  private busy = false;
  private freshFrame = false;
  private aspect = 1;

  private constructor(private readonly worker: Worker) {}

  /** 検出モデルを読み込む。すべて同じ配信元から読み込み、外部には接続しない */
  public static async load(): Promise<HandTracker> {
    const worker = spawnIsolatedWorker();
    try {
      await handshake(worker);
      return new HandTracker(worker);
    } catch (error) {
      worker.terminate();
      throw error;
    }
  }

  public start(video: HTMLVideoElement, handlers: TrackerHandlers): void {
    const session = ++this.session;
    this.freshFrame = false;

    this.worker.onmessage = ({ data }: MessageEvent<TrackerResponse>) => {
      if (data.type !== 'result' && data.type !== 'error') return;
      this.busy = false;
      if (session !== this.session) return;
      if (data.type === 'error') handlers.onError(data.message);
      else handlers.onResult({ hands: data.hands, aspect: this.aspect, inferenceMs: data.inferenceMs });
      // 検出中に次のフレームが届いていれば、待たずにすぐ取り込む
      if (this.freshFrame) this.capture(video, session, handlers);
    };

    const onFrame = (): void => {
      if (session !== this.session) return;
      this.freshFrame = true;
      if (!this.busy) this.capture(video, session, handlers);
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
  }

  public stop(): void {
    this.session++;
  }

  private capture(video: HTMLVideoElement, session: number, handlers: TrackerHandlers): void {
    if (video.videoWidth === 0) return;
    this.busy = true;
    this.freshFrame = false;
    this.aspect = video.videoWidth / video.videoHeight;
    handlers.onCapture(video);
    const timestamp = performance.now();
    createImageBitmap(video).then(
      (bitmap) => {
        if (session !== this.session) {
          bitmap.close();
          this.busy = false;
          return;
        }
        send(this.worker, { type: 'frame', bitmap, timestamp }, [bitmap]);
      },
      () => {
        // カメラの切り替え中などで映像を読めなかったフレームは飛ばす
        this.busy = false;
      },
    );
  }
}

/**
 * Worker を Blob 経由で起動する。
 *
 * 通常の URL で起動した Worker には、ページの CSP（外部通信の禁止）が適用されない。
 * Blob から起動した Worker は CSP を引き継ぐため、映像を扱う処理も外部へ通信できなくなる。
 * index.html の CSP も、Blob 以外の Worker を拒否する設定にしている。
 *
 * 本体は動的な import() で読み込む。静的な import は「Worker の読み込み」とみなされ、
 * Blob だけを許す CSP（worker-src）に拒否される。
 */
function spawnIsolatedWorker(): Worker {
  const failed: TrackerResponse = { type: 'error', message: 'worker script could not be loaded' };
  const source = `import(${JSON.stringify(absolute(workerUrl))}).catch(() => postMessage(${JSON.stringify(failed)}));`;
  const blobUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  return new Worker(blobUrl, { type: 'module', name: 'hand-tracker' });
}

function handshake(worker: Worker): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS);
    const settle = (action: () => void) => {
      clearTimeout(timer);
      worker.onerror = null;
      action();
    };
    worker.onerror = (event) => settle(() => reject(new Error(event.message || 'worker failed to start')));
    worker.onmessage = ({ data }: MessageEvent<TrackerResponse>) => {
      if (data.type === 'loaded') {
        send(worker, {
          type: 'init',
          wasmLoaderUrl: absolute(wasmLoaderUrl),
          wasmBinaryUrl: absolute(wasmBinaryUrl),
          modelUrl: absolute(MODEL_PATH),
        });
      } else if (data.type === 'ready') {
        settle(resolve);
      } else if (data.type === 'error') {
        settle(() => reject(new Error(data.message)));
      }
    };
  });
}

function send(worker: Worker, request: TrackerRequest, transfer: Transferable[] = []): void {
  worker.postMessage(request, transfer);
}

/** Blob の Worker には基準となる URL がないため、絶対 URL にして渡す */
function absolute(url: string): string {
  return new URL(url, document.baseURI).href;
}
