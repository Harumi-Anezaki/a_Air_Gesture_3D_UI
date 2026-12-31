import { HandLandmarker } from '@mediapipe/tasks-vision';
import { GESTURE } from '../config/gestureConfig';
import type { TrackerRequest, TrackerResponse } from './trackingTypes';

/** Worker の中で使う機能だけの型。DOM の型定義と衝突するため、必要な分だけ書く */
interface WorkerScope {
  onmessage: ((event: MessageEvent<TrackerRequest>) => void) | null;
  postMessage(message: TrackerResponse): void;
  /** MediaPipe が起動時に読む設定。ログの出力先をここで差し替えられる */
  Module?: { print(line: string): void; printErr(line: string): void };
}
const scope = self as unknown as WorkerScope;

/**
 * MediaPipe が毎回出す、動作に影響しない通知。
 * これだけを開発者向けの詳細ログに回し、それ以外の警告とエラーはそのまま表示する。
 */
const HARMLESS_NOTICES = [
  'OpenGL error checking is disabled',
  'Feedback manager requires a model with a single signature inference',
  'Using NORM_RECT without IMAGE_DIMENSIONS',
];

let landmarker: HandLandmarker | null = null;
let lastTimestamp = 0;

routeNativeLogs();
scope.onmessage = ({ data }) => {
  if (data.type === 'init') void initialize(data);
  else detect(data.bitmap, data.timestamp);
};
scope.postMessage({ type: 'loaded' });

async function initialize(request: Extract<TrackerRequest, { type: 'init' }>): Promise<void> {
  try {
    const response = await fetch(request.modelUrl);
    if (!response.ok) throw new Error(`model request failed (${response.status})`);
    await create(request, new Uint8Array(await response.arrayBuffer()));
    scope.postMessage({ type: 'ready' });
  } catch (error) {
    scope.postMessage({ type: 'error', message: messageOf(error) });
  }
}

async function create(urls: { wasmLoaderUrl: string; wasmBinaryUrl: string }, model: Uint8Array): Promise<void> {
  const { delegate, maxHands, minDetectionConfidence, minPresenceConfidence, minTrackingConfidence } = GESTURE.tracking;
  scope.Module = { print: (line) => console.debug(line), printErr: reportNativeLine };
  landmarker = await HandLandmarker.createFromOptions(
    { wasmLoaderPath: urls.wasmLoaderUrl, wasmBinaryPath: urls.wasmBinaryUrl },
    {
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode: 'VIDEO',
      numHands: maxHands,
      minHandDetectionConfidence: minDetectionConfidence,
      minHandPresenceConfidence: minPresenceConfidence,
      minTrackingConfidence,
    },
  );
  // 初回の検出は準備のために時間がかかるため、先に空の画像で済ませておく
  const blank = new OffscreenCanvas(64, 64);
  blank.getContext('2d')?.fillRect(0, 0, 64, 64);
  lastTimestamp += 1;
  landmarker.detectForVideo(blank, lastTimestamp);
}

function detect(bitmap: ImageBitmap, timestamp: number): void {
  if (!landmarker) {
    bitmap.close();
    return;
  }
  try {
    const startedAt = performance.now();
    // 時刻は必ず増えていなければならない
    lastTimestamp = Math.max(lastTimestamp + 1, Math.round(timestamp));
    const result = landmarker.detectForVideo(bitmap, lastTimestamp);
    scope.postMessage({
      type: 'result',
      hands: result.landmarks.map((image, index) => ({
        image: image.map(({ x, y, z }) => ({ x, y, z })),
        world: (result.worldLandmarks[index] ?? []).map(({ x, y, z }) => ({ x, y, z })),
        score: result.handedness[index]?.[0]?.score ?? 0,
      })),
      inferenceMs: performance.now() - startedAt,
    });
  } catch (error) {
    scope.postMessage({ type: 'error', message: messageOf(error) });
  } finally {
    bitmap.close();
  }
}

/** MediaPipe の情報ログは標準エラーに出るため、本当のエラーだけを console.error に残す */
function reportNativeLine(line: string): void {
  if (/^(INFO:|I\d{4} )/.test(line) || isHarmless(line)) console.debug(line);
  else console.error(line);
}

function routeNativeLogs(): void {
  const warn = console.warn.bind(console);
  console.warn = (...args: unknown[]) => {
    if (isHarmless(String(args[0]))) console.debug(...args);
    else warn(...args);
  };
}

function isHarmless(line: string): boolean {
  return HARMLESS_NOTICES.some((notice) => line.includes(notice));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
