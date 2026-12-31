import { GESTURE } from '../config/gestureConfig';
import { COLORS } from '../config/sceneConfig';
import { readSetting, STORAGE_KEYS, writeSetting } from '../config/storageKeys';
import { HAND_BONES } from '../gesture/handMetrics';
import type { GestureFrame, GestureKind } from '../gesture/gestureRecognizer';
import type { InputMode } from '../input/inputTypes';
import type { CameraChoice } from '../tracking/cameraStream';
import type { TrackerResult } from '../tracking/handTracker';
import { element, svg } from './dom';
import { RateMeter } from './rateMeter';

const GESTURE_NAMES: Record<Exclude<GestureKind, 'none'>, string> = {
  move: '移動',
  pinch: 'ピンチ（選択）',
  drag: 'ピンチしてドラッグ',
  zoom: '両手ピンチ（ズーム）',
  palm: 'パー（リセット待ち）',
};
/** 目で読める速さで数値を更新する間隔 */
const NUMBER_INTERVAL_MS = 250;
/** ピンチ比の目盛りの右端 */
const METER_MAX = 0.6;

/** 右下のデバッグ表示。カメラ映像、骨格、認識中のジェスチャー、FPS を示す */
export class DebugPanel {
  public readonly renderRate = new RateMeter();
  private readonly detectRate = new RateMeter();
  private readonly root = element('#debug', HTMLElement);
  private readonly toggle = element('#debug-toggle', HTMLButtonElement);
  private readonly state = element('#debug-state', HTMLSpanElement);
  private readonly body = element('#debug-body', HTMLDivElement);
  private readonly video = element('#debug-video', HTMLCanvasElement);
  private readonly gesture = element('#debug-gesture', HTMLParagraphElement);
  private readonly select = element('#camera-choice select', HTMLSelectElement);
  private readonly pinchOutput = element('#debug-pinch output', HTMLOutputElement);
  private readonly pinchBar = svg('rect', { x: 0, y: 4, height: 6, class: 'pinch-bar' });
  /** 検出に回したフレーム。骨格と映像の時刻をそろえるため、結果が届くまで取っておく */
  private readonly frozen = document.createElement('canvas');
  private mode: InputMode = 'camera';
  private inferenceMs = 0;
  private numbersAt = 0;
  private visible = readSetting(STORAGE_KEYS.debugVisible) !== 'false';

  constructor(onChooseCamera: (id: string) => void) {
    this.frozen.width = this.video.width;
    this.frozen.height = this.video.height;
    const { enterRatio, exitRatio } = GESTURE.pinch;
    element('#debug-pinch svg', SVGSVGElement).append(
      svg('rect', { x: 0, y: 4, width: 120, height: 6, class: 'pinch-track' }),
      this.pinchBar,
      ...[enterRatio, exitRatio].map((ratio) =>
        svg('rect', { x: (ratio / METER_MAX) * 120 - 0.5, y: 0, width: 1, height: 14, class: 'pinch-limit' }),
      ),
    );
    this.toggle.addEventListener('click', () => this.setVisible(!this.visible));
    window.addEventListener('keydown', (event) => {
      if (event.code !== 'KeyD' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLSelectElement) return;
      this.setVisible(!this.visible);
    });
    this.select.addEventListener('change', () => onChooseCamera(this.select.value));
    this.setVisible(this.visible);
  }

  /** カメラ映像を出しているとき、画面の右側で隠している幅。背の低いマウス用の表示では 0 とする */
  public get coveredWidth(): number {
    return this.visible && this.mode === 'camera' ? window.innerWidth - this.root.getBoundingClientRect().left : 0;
  }

  public setMode(mode: InputMode): void {
    this.mode = mode;
    this.detectRate.reset();
    const pen = this.pen();
    pen.fillStyle = COLORS.panelSurface;
    pen.fillRect(0, 0, this.video.width, this.video.height);
    this.video.hidden = mode === 'mouse';
  }

  public setCameras(cameras: readonly CameraChoice[], currentId: string | null): void {
    this.select.replaceChildren(...cameras.map(({ id, label }) => new Option(label, id, false, id === currentId)));
  }

  /** 検出に回す瞬間の映像を写し取る。表示がオフの間は何もしない */
  public capture(source: HTMLVideoElement): void {
    if (!this.visible) return;
    const pen = this.frozen.getContext('2d');
    if (!pen) return;
    const { width, height } = this.frozen;
    // 映像の縦横比を保ったまま、はみ出す分を切り落とす
    const scale = Math.max(width / source.videoWidth, height / source.videoHeight);
    const w = source.videoWidth * scale;
    const h = source.videoHeight * scale;
    pen.setTransform(-1, 0, 0, 1, width, 0);
    pen.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
    pen.setTransform(1, 0, 0, 1, 0, 0);
  }

  public showResult(result: TrackerResult, now: number): void {
    this.detectRate.tick(now);
    this.inferenceMs += (result.inferenceMs - this.inferenceMs) * 0.2;
    if (!this.visible) return;
    const pen = this.pen();
    pen.drawImage(this.frozen, 0, 0);
    pen.fillStyle = 'rgb(4 8 13 / 0.35)';
    pen.fillRect(0, 0, this.video.width, this.video.height);
    for (const hand of result.hands) this.drawBones(pen, hand.image, result.aspect);
  }

  public update(frame: GestureFrame, now: number): void {
    this.renderRate.tick(now);
    if (!this.visible || now - this.numbersAt < NUMBER_INTERVAL_MS) return;
    this.numbersAt = now;
    setText(this.gesture, this.nameOf(frame));
    this.setNumber('render', `${Math.round(this.renderRate.perSecond(now))} fps`);
    this.setNumber('detect', `${Math.round(this.detectRate.perSecond(now))} fps`);
    this.setNumber('inference', this.inferenceMs > 0 ? `${Math.round(this.inferenceMs)} ms` : '―');

    const active = frame.hands.find((hand) => hand.id === frame.activeId);
    const ratio = active?.pinchRatio ?? null;
    setText(this.pinchOutput, ratio === null ? '―' : ratio.toFixed(2));
    this.pinchBar.setAttribute('width', String((Math.min(ratio ?? 0, METER_MAX) / METER_MAX) * 120));
    this.pinchBar.classList.toggle('is-pinching', active?.pinching ?? false);
  }

  private nameOf(frame: GestureFrame): string {
    if (frame.kind !== 'none') return GESTURE_NAMES[frame.kind];
    if (frame.hands.length > 0) return '両手を離すのを待っています';
    return this.mode === 'camera' ? '手が見えません' : 'カーソルが画面の外です';
  }

  private setVisible(visible: boolean): void {
    this.visible = visible;
    this.body.hidden = !visible;
    this.toggle.setAttribute('aria-expanded', String(visible));
    setText(this.state, visible ? 'オン' : 'オフ');
    writeSetting(STORAGE_KEYS.debugVisible, String(visible));
  }

  private setNumber(name: string, value: string): void {
    setText(element(`[data-number="${name}"]`, HTMLElement, this.body), value);
  }

  private drawBones(pen: CanvasRenderingContext2D, points: TrackerResult['hands'][number]['image'], aspect: number): void {
    const { width, height } = this.video;
    const scale = Math.max(width / aspect, height);
    const place = (index: number): [number, number] => {
      const point = points[index];
      if (!point) return [0, 0];
      return [width / 2 - (point.x - 0.5) * scale * aspect, height / 2 + (point.y - 0.5) * scale];
    };
    pen.beginPath();
    for (const [a, b] of HAND_BONES) {
      pen.moveTo(...place(a));
      pen.lineTo(...place(b));
    }
    pen.strokeStyle = COLORS.hand;
    pen.lineWidth = 4;
    pen.lineCap = 'round';
    pen.stroke();
    pen.fillStyle = '#fff';
    for (let i = 0; i < points.length; i++) {
      pen.beginPath();
      pen.arc(...place(i), 4.5, 0, Math.PI * 2);
      pen.fill();
    }
  }

  private pen(): CanvasRenderingContext2D {
    const pen = this.video.getContext('2d');
    if (!pen) throw new Error('2D canvas is not available');
    return pen;
  }
}

/** 変わったときだけ書き換え、無駄な再描画を避ける */
function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
