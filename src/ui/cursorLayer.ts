import { GESTURE } from '../config/gestureConfig';
import type { GestureFrame } from '../gesture/gestureRecognizer';
import type { HandState } from '../input/inputTypes';
import { element, svg } from './dom';

const RING = { open: 19, near: 10, held: 13 } as const;
/** ピンチ比がこの値以上なら、輪を最大の大きさにする */
const OPEN_RATIO = 0.6;
const PALM_RADIUS = 30;
const PALM_LENGTH = 2 * Math.PI * PALM_RADIUS;

interface Cursor {
  root: SVGGElement;
  ring: SVGCircleElement;
  dot: SVGCircleElement;
  palm: SVGCircleElement;
}

/**
 * 手の位置を示すカーソル。
 * 指を近づけるほど輪が縮み、つまむと塗りつぶされるため、あとどれだけでつまめるかが分かる。
 */
export class CursorLayer {
  private readonly root = element('#cursor-layer', SVGSVGElement);
  private readonly cursors = [createCursor(), createCursor()];
  private readonly span = svg('line', { class: 'cursor-span' });
  private readonly spanLabel = svg('text', { class: 'cursor-span-label' });

  constructor() {
    this.root.append(this.span, this.spanLabel, ...this.cursors.map((cursor) => cursor.root));
  }

  public update(frame: GestureFrame, zoom: number): void {
    const { clientWidth: width, clientHeight: height } = this.root;
    this.cursors.forEach((cursor, index) => {
      const hand = frame.hands[index];
      cursor.root.style.display = hand ? '' : 'none';
      if (hand) drawCursor(cursor, hand, hand.id === frame.activeId, frame, width, height);
    });
    this.drawSpan(frame, zoom, width, height);
  }

  /** 両手ズームの間、2 つの手を線で結び、今の倍率を添える */
  private drawSpan(frame: GestureFrame, zoom: number, width: number, height: number): void {
    const [a, b] = frame.hands;
    const visible = frame.kind === 'zoom' && a !== undefined && b !== undefined;
    this.span.style.display = visible ? '' : 'none';
    this.spanLabel.style.display = visible ? '' : 'none';
    if (!visible) return;
    set(this.span, { x1: a.x * width, y1: a.y * height, x2: b.x * width, y2: b.y * height });
    set(this.spanLabel, { x: ((a.x + b.x) / 2) * width, y: ((a.y + b.y) / 2) * height - 16 });
    this.spanLabel.textContent = `${Math.round(zoom * 100)}%`;
  }
}

function createCursor(): Cursor {
  const ring = svg('circle', { class: 'cursor-ring' });
  const dot = svg('circle', { class: 'cursor-dot' });
  const palm = svg('circle', { class: 'cursor-palm', r: PALM_RADIUS, 'stroke-dasharray': PALM_LENGTH });
  return { root: svg('g', { class: 'cursor' }, [palm, ring, dot]), ring, dot, palm };
}

function drawCursor(
  cursor: Cursor,
  hand: HandState,
  isActive: boolean,
  frame: GestureFrame,
  width: number,
  height: number,
): void {
  cursor.root.style.transform = `translate(${hand.x * width}px, ${hand.y * height}px)`;
  cursor.root.classList.toggle('is-active', isActive || frame.kind === 'zoom');
  cursor.root.classList.toggle('is-pinching', hand.pinching);
  set(cursor.ring, { r: hand.pinching ? RING.held : ringRadius(hand.pinchRatio) });
  set(cursor.dot, { r: hand.pinching ? 7 : 2.5 });
  const progress = isActive ? frame.palmProgress : 0;
  cursor.palm.style.display = progress > 0 ? '' : 'none';
  set(cursor.palm, { 'stroke-dashoffset': PALM_LENGTH * (1 - progress) });
}

function ringRadius(pinchRatio: number | null): number {
  if (pinchRatio === null) return RING.open;
  const { enterRatio } = GESTURE.pinch;
  const openness = Math.min(1, Math.max(0, (pinchRatio - enterRatio) / (OPEN_RATIO - enterRatio)));
  return RING.near + (RING.open - RING.near) * openness;
}

function set(node: SVGElement, attributes: Record<string, number>): void {
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value.toFixed(1));
}
