import { GESTURE } from '../config/gestureConfig';
import type { HandState, InputMode } from '../input/inputTypes';
import { Ema, type Point } from './smoothing';

/** 今の操作。none は、手が見えないか、両手ズームの後で手が離れるのを待っている状態 */
export type GestureKind = 'none' | 'move' | 'pinch' | 'drag' | 'zoom' | 'palm';

export type GestureEvent =
  /** つまみ始めた */
  | 'pinchStart'
  /** つまんですぐ離した */
  | 'tap'
  /** つまんだまま動かし始めた */
  | 'dragStart'
  /** つまみを離した（tap にならなかったとき） */
  | 'release'
  /** 手を見失った、または両手ズームに移ったため、つまみを取り消した */
  | 'cancel'
  | 'zoomStart'
  | 'zoomEnd'
  /** パーを維持し終えた */
  | 'reset';

export interface GestureFrame {
  kind: GestureKind;
  /** 操作中の手の位置 */
  pointer: Point | null;
  activeId: number | null;
  /** カーソルの速度（画面幅/秒） */
  velocity: Readonly<Point>;
  speed: number;
  /** パーの維持の進み具合（0〜1） */
  palmProgress: number;
  /** 両手ズームの倍率。開始時を 1 とする */
  zoomScale: number;
  events: readonly GestureEvent[];
  hands: readonly HandState[];
}

/** 押し始めの一瞬は進み具合を出さない。手を開いて動かしているだけのときのちらつきを防ぐ */
const PALM_SHOW_AFTER_MS = 150;

/**
 * 手の状態の並びから、操作の種類と出来事を決める。
 * 優先順位は、両手ピンチ → 片手ピンチ → パー → 移動。
 * カメラとマウスの両方がこの処理を通る。
 */
export class GestureRecognizer {
  private activeId: number | null = null;
  private lastPointer: Point | null = null;
  private readonly velocityX = new Ema(GESTURE.pointer.speedSmoothingMs);
  private readonly velocityY = new Ema(GESTURE.pointer.speedSmoothingMs);

  private press: { at: number; x: number; y: number; dragging: boolean } | null = null;
  private zoom: { ids: readonly [number, number]; startSpan: number } | null = null;
  private readonly span = new Ema(GESTURE.zoom.smoothingMs);
  private zoomPendingSince: number | null = null;
  /** 両手ズームの後、すべてのピンチが離れるまで次のピンチを受け付けない */
  private awaitingRelease = false;

  private palmHeldMs = 0;
  private palmLocked = false;
  /** これ以上動いたらドラッグとみなす距離 */
  private maxTapTravel: number = GESTURE.tap.maxTravel.camera;

  /** 入力方法に合わせて判定を切り替える */
  public setMode(mode: InputMode): void {
    this.maxTapTravel = GESTURE.tap.maxTravel[mode];
    this.reset();
  }

  /** @param heightRatio 画面の高さ ÷ 幅。縦の動きを「画面幅」の単位にそろえるために使う */
  public update(hands: readonly HandState[], now: number, dtMs: number, heightRatio: number): GestureFrame {
    const events: GestureEvent[] = [];
    const pinching = hands.filter((hand) => hand.pinching);
    if (pinching.length === 0) this.awaitingRelease = false;

    const active = this.chooseActive(hands, pinching);
    this.trackVelocity(active, dtMs, heightRatio);

    const zoomScale = this.updateZoom(pinching, now, dtMs, events);
    if (!this.zoom) this.updatePress(active, now, heightRatio, events);
    const palmProgress = this.updatePalm(active, dtMs, events);

    const velocity = { x: this.velocityX.value ?? 0, y: this.velocityY.value ?? 0 };
    return {
      kind: this.currentKind(active, palmProgress),
      pointer: active ? { x: active.x, y: active.y } : null,
      activeId: active?.id ?? null,
      velocity,
      speed: Math.hypot(velocity.x, velocity.y),
      palmProgress,
      zoomScale,
      events,
      hands,
    };
  }

  /** 途中の操作を捨てる */
  public reset(): void {
    this.activeId = null;
    this.lastPointer = null;
    this.velocityX.reset();
    this.velocityY.reset();
    this.press = null;
    this.zoom = null;
    this.span.reset();
    this.zoomPendingSince = null;
    this.awaitingRelease = false;
    this.palmHeldMs = 0;
    this.palmLocked = false;
  }

  private currentKind(active: HandState | null, palmProgress: number): GestureKind {
    if (this.zoom) return 'zoom';
    if (this.press) return this.press.dragging ? 'drag' : 'pinch';
    if (!active || this.awaitingRelease) return 'none';
    return palmProgress > 0 ? 'palm' : 'move';
  }

  /** 操作する手を決める。つまんでいる間は変えず、それ以外では先につまんだ手を優先する */
  private chooseActive(hands: readonly HandState[], pinching: readonly HandState[]): HandState | null {
    const current = hands.find((hand) => hand.id === this.activeId) ?? null;
    if (this.press) return current;
    const next = current?.pinching ? current : (pinching[0] ?? current ?? hands[0] ?? null);
    if ((next?.id ?? null) !== this.activeId) {
      this.activeId = next?.id ?? null;
      this.lastPointer = null;
    }
    return next;
  }

  private trackVelocity(active: HandState | null, dtMs: number, heightRatio: number): void {
    if (!active || !this.lastPointer) {
      this.velocityX.reset();
      this.velocityY.reset();
    } else if (dtMs > 0) {
      const perSecond = 1000 / dtMs;
      this.velocityX.update((active.x - this.lastPointer.x) * perSecond, dtMs);
      this.velocityY.update((active.y - this.lastPointer.y) * heightRatio * perSecond, dtMs);
    }
    this.lastPointer = active ? { x: active.x, y: active.y } : null;
  }

  private updateZoom(pinching: readonly HandState[], now: number, dtMs: number, events: GestureEvent[]): number {
    const { enterMs, minSpan } = GESTURE.zoom;

    if (this.zoom) {
      const [first, second] = this.zoom.ids.map((id) => pinching.find((hand) => hand.id === id));
      if (!first || !second) {
        this.zoom = null;
        this.span.reset();
        this.awaitingRelease = pinching.length > 0;
        events.push('zoomEnd');
        return 1;
      }
      const span = this.span.update(spanBetween(first, second), dtMs);
      return withDeadZone(Math.max(span, minSpan) / this.zoom.startSpan);
    }

    const [first, second] = pinching;
    if (!first || !second || this.awaitingRelease) {
      this.zoomPendingSince = null;
      return 1;
    }
    this.zoomPendingSince ??= now;
    if (now - this.zoomPendingSince < enterMs) return 1;

    this.zoomPendingSince = null;
    if (this.press) {
      this.press = null;
      events.push('cancel');
    }
    const span = Math.max(spanBetween(first, second), minSpan);
    this.span.reset();
    this.span.update(span, 0);
    this.zoom = { ids: [first.id, second.id], startSpan: span };
    events.push('zoomStart');
    return 1;
  }

  private updatePress(active: HandState | null, now: number, heightRatio: number, events: GestureEvent[]): void {
    if (!this.press) {
      if (active?.pinching && !this.awaitingRelease) {
        this.press = { at: now, x: active.x, y: active.y, dragging: false };
        events.push('pinchStart');
      }
      return;
    }

    if (!active) {
      this.press = null;
      events.push('cancel');
      return;
    }

    const travel = Math.hypot(active.x - this.press.x, (active.y - this.press.y) * heightRatio);
    if (!this.press.dragging && travel >= this.maxTapTravel) {
      this.press.dragging = true;
      events.push('dragStart');
    }
    if (!active.pinching) {
      const isTap = !this.press.dragging && now - this.press.at <= GESTURE.tap.maxMs;
      this.press = null;
      events.push(isTap ? 'tap' : 'release');
    }
  }

  private updatePalm(active: HandState | null, dtMs: number, events: GestureEvent[]): number {
    const { holdMs, maxSpeed, decayRate } = GESTURE.palm;
    if (!active?.palmOpen || active.pinching || this.zoom || this.press) {
      this.palmHeldMs = 0;
      if (!active?.palmOpen) this.palmLocked = false;
      return 0;
    }
    if (this.palmLocked) return 0;

    const speed = Math.hypot(this.velocityX.value ?? 0, this.velocityY.value ?? 0);
    this.palmHeldMs = Math.max(0, this.palmHeldMs + (speed <= maxSpeed ? dtMs : -dtMs * decayRate));
    if (this.palmHeldMs >= holdMs) {
      this.palmHeldMs = 0;
      this.palmLocked = true;
      events.push('reset');
      return 0;
    }
    return Math.max(0, (this.palmHeldMs - PALM_SHOW_AFTER_MS) / (holdMs - PALM_SHOW_AFTER_MS));
  }
}

function spanBetween(a: HandState, b: HandState): number {
  return Math.hypot(a.spanX - b.spanX, a.spanY - b.spanY);
}

/** 小さな変化を無視する。範囲を出た瞬間に倍率が跳ねないよう、無視した分を差し引く */
function withDeadZone(scale: number): number {
  const { deadZone } = GESTURE.zoom;
  if (scale > 1 + deadZone) return scale - deadZone;
  if (scale < 1 - deadZone) return scale + deadZone;
  return 1;
}
