import { GESTURE } from '../config/gestureConfig';
import type { HandState, InputSource } from './inputTypes';

const MOUSE_HAND_ID = 0;
/** ホイール 1 目盛りの量。機種によって違うため、目安として使う */
const WHEEL_NOTCH = 100;

/**
 * カメラを使わずに試すための入力。
 * マウスを 1 つの手に見立て、カメラの手と同じ判定処理に渡す。
 *
 * 移動 = 手の移動、左ボタン = ピンチ、Space = パー、ホイール = 両手ズーム。
 * タッチ操作でも、指の移動と押下が同じように働く。
 */
export class MouseInput implements InputSource {
  private readonly hand: HandState = {
    id: MOUSE_HAND_ID,
    x: 0.5,
    y: 0.5,
    spanX: 0.5,
    spanY: 0.5,
    pinching: false,
    palmOpen: false,
    pinchRatio: null,
  };
  private inside = false;
  private pressed = false;
  /** 1 コマより短いクリックを取りこぼさないための印 */
  private clicked = false;
  private zoom = 1;
  private readonly listeners = new AbortController();

  constructor(private readonly surface: HTMLElement) {
    const { signal } = this.listeners;
    surface.addEventListener('pointermove', this.follow, { signal });
    surface.addEventListener('pointerdown', this.press, { signal });
    surface.addEventListener('pointerup', this.lift, { signal });
    surface.addEventListener('pointercancel', this.lift, { signal });
    surface.addEventListener('pointerleave', this.leave, { signal });
    surface.addEventListener('wheel', this.turnWheel, { signal, passive: false });
    window.addEventListener('keydown', this.keyDown, { signal });
    window.addEventListener('keyup', this.keyUp, { signal });
    window.addEventListener('blur', this.abandon, { signal });
  }

  public sample(): readonly HandState[] {
    this.hand.pinching = this.pressed || this.clicked;
    this.clicked = false;
    return this.inside || this.hand.palmOpen ? [{ ...this.hand }] : [];
  }

  public takeWheelZoom(): number {
    const { zoom } = this;
    this.zoom = 1;
    return zoom;
  }

  public dispose(): void {
    this.listeners.abort();
  }

  private readonly follow = (event: PointerEvent): void => {
    const box = this.surface.getBoundingClientRect();
    this.hand.x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    this.hand.y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    this.inside = true;
  };

  private readonly press = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.follow(event);
    this.pressed = true;
    this.clicked = true;
    this.surface.setPointerCapture(event.pointerId);
  };

  private readonly lift = (event: PointerEvent): void => {
    if (event.button > 0) return;
    this.pressed = false;
    if (event.pointerType === 'touch') this.inside = false;
  };

  private readonly leave = (): void => {
    if (!this.pressed) this.inside = false;
  };

  private readonly turnWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.zoom *= GESTURE.zoom.wheelStep ** (-event.deltaY / WHEEL_NOTCH);
  };

  private readonly keyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Space' || isControl(event.target)) return;
    event.preventDefault();
    this.hand.palmOpen = true;
  };

  private readonly keyUp = (event: KeyboardEvent): void => {
    if (event.code === 'Space') this.hand.palmOpen = false;
  };

  private readonly abandon = (): void => {
    this.pressed = false;
    this.hand.palmOpen = false;
  };
}

/** ボタンや選択欄を操作しているときの Space は、本来の働きを優先する */
function isControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button, select, input, a, summary') !== null;
}
