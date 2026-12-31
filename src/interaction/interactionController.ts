import { GESTURE } from '../config/gestureConfig';
import type { GestureFrame } from '../gesture/gestureRecognizer';
import type { Point } from '../gesture/smoothing';
import type { HoloPanel } from '../scene/holoPanel';
import type { PanelRing } from '../scene/panelRing';
import type { ViewMotion } from './viewMotion';

export interface InteractionEvents {
  /** 全体ビューに戻した */
  onReset(): void;
  /** パネルの拡大が始まった（true）、終わった（false） */
  onExpand(expanded: boolean): void;
}

/** ジェスチャーを、地球儀の回転・パネルの操作・ズーム・リセットに割り当てる */
export class InteractionController {
  /** つまんでいるパネル。パネル以外をつまんでいるときは null */
  private held: HoloPanel | null = null;
  /** つまみ始めた位置。ドラッグの間、パネルのこの点が指の下に来るようにする */
  private pinchedAt: Point | null = null;
  /** つまむ前に選ばれていたパネル */
  private selectedBefore: HoloPanel | null = null;
  private expanded = false;
  private lastHover: { panel: HoloPanel; at: number } | null = null;

  constructor(
    private readonly view: ViewMotion,
    private readonly panels: PanelRing,
    private readonly events: InteractionEvents,
  ) {}

  public update(frame: GestureFrame, wheelZoom: number, now: number, dtMs: number): void {
    const hovered = this.updateHover(frame, now);
    for (const event of frame.events) this.handle(event, frame, now);

    const { kind, pointer, velocity, speed } = frame;
    if (kind === 'zoom') this.view.zoomTo(frame.zoomScale);
    if (wheelZoom !== 1) this.view.zoomBy(wheelZoom);
    if (kind === 'drag' && pointer) this.panels.drag(pointer.x, pointer.y);

    if (kind === 'move' && !hovered) this.view.spin(velocity, speed, dtMs);
    // 何もない所をつまんで動かしたときは、地球儀を直接つかんで回す
    if (kind === 'drag' && !this.held) this.view.grab(velocity, dtMs);

    // パネルを狙っている間は動きを止め、カーソルから逃げないようにする
    this.view.update(dtMs, hovered !== null || this.held !== null);

    const expanded = this.panels.expanded !== null;
    if (expanded !== this.expanded) this.events.onExpand(expanded);
    this.expanded = expanded;
  }

  /** 入力方法を切り替えたときに、途中の操作を終わらせる */
  public release(): void {
    this.held = null;
    this.lastHover = null;
    this.panels.drop();
    this.panels.hover(null);
  }

  private updateHover(frame: GestureFrame, now: number): HoloPanel | null {
    const { kind, pointer, speed } = frame;
    const canAim = pointer !== null && (kind === 'move' || kind === 'palm') && speed <= GESTURE.pointer.hoverMaxSpeed;
    const panel = canAim ? this.panels.pick(pointer.x, pointer.y) : null;
    if (panel) this.lastHover = { panel, at: now };
    this.panels.hover(panel);
    return panel;
  }

  private handle(event: GestureFrame['events'][number], frame: GestureFrame, now: number): void {
    const { pointer } = frame;
    switch (event) {
      case 'pinchStart':
        this.pinchedAt = pointer && { x: pointer.x, y: pointer.y };
        this.held = pointer ? (this.panels.pick(pointer.x, pointer.y) ?? this.recentHover(now)) : null;
        if (this.held) this.selectedBefore = this.panels.select(this.held);
        break;
      case 'dragStart':
        if (this.held && this.pinchedAt) this.panels.grab(this.held, this.pinchedAt.x, this.pinchedAt.y);
        break;
      case 'tap':
        if (this.held) this.panels.toggleExpand(this.held);
        else this.dismiss();
        this.letGo();
        break;
      case 'release':
        this.letGo();
        break;
      case 'cancel':
        // 両手ズームに移ったときに、先につまんだ手の下のパネルを選んだままにしない
        if (this.held) this.panels.select(this.selectedBefore);
        this.letGo();
        break;
      case 'zoomStart':
        this.view.beginZoom();
        break;
      case 'zoomEnd':
        break;
      case 'reset':
        this.view.goHome();
        this.panels.resetLayout();
        this.events.onReset();
        break;
    }
  }

  private letGo(): void {
    this.held = null;
    this.panels.drop();
  }

  /** 何もない所を軽くつまんだときは、拡大と選択を解く */
  private dismiss(): void {
    this.panels.collapse();
    this.panels.select(null);
  }

  /** つまむ動きでカーソルがわずかに外れても、直前に狙っていたパネルを選ぶ */
  private recentHover(now: number): HoloPanel | null {
    const recent = this.lastHover;
    return recent && now - recent.at <= GESTURE.pointer.hoverMemoryMs ? recent.panel : null;
  }
}
