import { readSetting, STORAGE_KEYS, writeSetting } from './config/storageKeys';
import { GestureRecognizer } from './gesture/gestureRecognizer';
import { HandInput } from './input/handInput';
import type { InputMode, InputSource } from './input/inputTypes';
import { MouseInput } from './input/mouseInput';
import { InteractionController } from './interaction/interactionController';
import { ViewMotion } from './interaction/viewMotion';
import { HologramScene } from './scene/hologramScene';
import { CameraError, CameraStream } from './tracking/cameraStream';
import { HandTracker } from './tracking/handTracker';
import { CursorLayer } from './ui/cursorLayer';
import { DebugPanel } from './ui/debugPanel';
import { element } from './ui/dom';
import { GestureGuide } from './ui/gestureGuide';
import { CAMERA_MESSAGES, StartScreen } from './ui/startScreen';
import { Toast } from './ui/toast';

/** 動きが一気に進まないようにする、1 コマの長さの上限 */
const MAX_STEP_MS = 100;
/** これより長く止まっていたら、タブを離れていたとみなし、途中の操作を捨てる */
const RESUME_GAP_MS = 1000;
/** この時間、手が映らなければ助言を出す */
const NO_HAND_HINT_MS = 9000;

const canvas = element('#scene', HTMLCanvasElement);
const scene = new HologramScene(canvas);
const view = new ViewMotion();
const recognizer = new GestureRecognizer();
const camera = new CameraStream();
const cursor = new CursorLayer();
const guide = new GestureGuide();
const toast = new Toast();
const debug = new DebugPanel((id) => void switchCamera(id));
const interaction = new InteractionController(view, scene.panels, {
  onReset: () => toast.show('全体ビューに戻しました'),
  onExpand: showExpanded,
});
const start = new StartScreen((mode) => void begin(mode));
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')];

let input: InputSource | null = null;
let tracker: Promise<HandTracker> | null = null;
/** 開始の操作が重なったとき、最後の操作だけを有効にするための番号 */
let attempt = 0;
let lastHandAt = 0;
let previous = performance.now();

for (const button of modeButtons) {
  button.addEventListener('click', () => void begin(button.dataset.mode === 'camera' ? 'camera' : 'mouse'));
}
camera.onLost = () => returnToStart('カメラの映像が途切れました。');
requestAnimationFrame(loop);

function loop(now: number): void {
  const elapsed = now - previous;
  previous = now;
  const dtMs = Math.min(elapsed, MAX_STEP_MS);
  if (elapsed > RESUME_GAP_MS) dropGestures();

  const hands = input?.sample(now, dtMs) ?? [];
  const frame = recognizer.update(hands, now, dtMs, scene.heightRatio);
  scene.panels.setReadableWidth(1 - debug.coveredWidth / window.innerWidth);
  interaction.update(frame, input?.takeWheelZoom() ?? 1, now, dtMs);
  scene.update(view, now, dtMs);
  scene.render(elapsed);

  cursor.update(frame, view.zoom);
  guide.highlight(frame.kind);
  debug.update(frame, now);
  adviseWhenNoHand(hands.length > 0, now);
  requestAnimationFrame(loop);
}

async function begin(mode: InputMode): Promise<void> {
  if (mode === 'mouse') {
    attempt++;
    camera.close();
    activate('mouse', () => new MouseInput(canvas));
    return;
  }
  await beginCamera(readSetting(STORAGE_KEYS.cameraId));
}

async function beginCamera(deviceId: string | null): Promise<void> {
  const current = ++attempt;
  start.showProgress('カメラの使用を許可してください。手の検出モデルも読み込んでいます。');
  if (input) toast.show('カメラを準備しています');
  try {
    tracker ??= HandTracker.load();
    // 許可を待つ間に、検出モデルの読み込みも進める
    const [loaded] = await Promise.all([tracker, camera.open(deviceId)]);
    if (current !== attempt) return;
    const handlers = {
      onCapture: (video: HTMLVideoElement) => debug.capture(video),
      onResult: (result: Parameters<DebugPanel['showResult']>[0]) => debug.showResult(result, performance.now()),
      onError: (message: string) => {
        console.error('手の検出でエラーが起きました:', message);
        returnToStart('手の検出が止まりました。');
      },
    };
    activate('camera', () => new HandInput(camera, loaded, handlers));
    debug.setCameras(await camera.list(), camera.deviceId);
  } catch (error) {
    if (current !== attempt) return;
    if (!(error instanceof CameraError)) {
      tracker = null;
      console.error('手の検出を開始できませんでした:', error);
    }
    returnToStart(
      error instanceof CameraError ? CAMERA_MESSAGES[error.problem] : '手の検出を開始できませんでした。',
    );
  }
}

async function switchCamera(deviceId: string): Promise<void> {
  writeSetting(STORAGE_KEYS.cameraId, deviceId);
  await beginCamera(deviceId);
}

function activate(mode: InputMode, createInput: () => InputSource): void {
  // 検出処理は 1 つを使い回すため、前の入力を片付けてから次を作る
  input?.dispose();
  input = createInput();
  recognizer.setMode(mode);
  dropGestures();
  lastHandAt = performance.now();
  document.body.dataset.screen = 'running';
  document.body.dataset.input = mode;
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  guide.setMode(mode);
  debug.setMode(mode);
  start.clear();
  scene.setCentered(true);
  // Space キーが、直前に押したボタンではなく画面の操作として働くようにする
  canvas.focus({ preventScroll: true });
}

/** 拡大したパネルを読んでいる間は、重なる操作ガイドを隠し、戻し方だけを知らせる */
function showExpanded(expanded: boolean): void {
  document.body.toggleAttribute('data-expanded', expanded);
  if (!expanded) return;
  const action = document.body.dataset.input === 'mouse' ? 'クリックする' : 'つまむ';
  toast.show(`もう一度${action}と、元の大きさに戻ります`);
}

function returnToStart(problem: string): void {
  attempt++;
  input?.dispose();
  input = null;
  camera.close();
  dropGestures();
  document.body.dataset.screen = 'start';
  scene.setCentered(false);
  start.showProblem(problem);
}

/** 途中の操作を捨て、次の入力を新しい操作として扱う */
function dropGestures(): void {
  recognizer.reset();
  interaction.release();
}

function adviseWhenNoHand(visible: boolean, now: number): void {
  if (visible || document.body.dataset.input !== 'camera' || input === null) {
    lastHandAt = now;
    return;
  }
  if (now - lastHandAt < NO_HAND_HINT_MS) return;
  lastHandAt = now;
  toast.show('手が映っていません。明るい場所で、手のひら全体をカメラに向けてください');
}
