import glyphs from '../data/handGlyphs.json';
import { HAND_BONES } from '../gesture/handMetrics';
import type { GestureKind } from '../gesture/gestureRecognizer';
import type { InputMode } from '../input/inputTypes';
import { element, svg } from './dom';

type Glyph = keyof typeof glyphs;

/** これより狭い画面では、3D の表示を隠さないよう、ガイドを畳んで始める */
const NARROW_SCREEN = '(max-width: 760px)';

interface GuideRow {
  /** この行が光る操作 */
  kind: GestureKind;
  /** 手の形。両手の操作では 2 つ並べる */
  hands: readonly Glyph[];
  camera: string;
  mouse: string;
  effect: string;
}

const ROWS: readonly GuideRow[] = [
  { kind: 'move', hands: ['point'], camera: '手を動かす', mouse: 'マウスを動かす', effect: 'カーソル移動。速く動かすと地球儀が回る' },
  { kind: 'pinch', hands: ['pinch'], camera: 'つまんですぐ離す', mouse: 'クリック', effect: 'パネルを選んで拡大。もう一度で戻す' },
  { kind: 'drag', hands: ['pinch'], camera: 'つまんで動かす', mouse: '左ドラッグ', effect: 'パネルを移動。何もない所なら地球儀を回す' },
  { kind: 'zoom', hands: ['pinch', 'pinch'], camera: '両手でつまんで広げる', mouse: 'ホイール', effect: '空間全体のズーム' },
  { kind: 'palm', hands: ['open'], camera: '手を開いて1秒止める', mouse: 'Space を1秒押す', effect: '全体ビューに戻す' },
];

/** 操作の一覧。今認識している操作の行を光らせる */
export class GestureGuide {
  private readonly rows = ROWS.map((row) => ({ row, item: document.createElement('li'), action: document.createElement('b') }));

  constructor() {
    element('#guide', HTMLDetailsElement).open = !window.matchMedia(NARROW_SCREEN).matches;
    const list = element('#guide-list', HTMLUListElement);
    for (const { row, item, action } of this.rows) {
      const effect = document.createElement('span');
      effect.textContent = row.effect;
      const text = document.createElement('p');
      text.append(action, effect);
      const icon = document.createElement('div');
      icon.className = 'guide-icon';
      icon.append(...row.hands.map((name, index) => handIcon(name, index > 0)));
      item.append(icon, text);
      list.append(item);
    }
  }

  public setMode(mode: InputMode): void {
    for (const { row, action } of this.rows) action.textContent = row[mode];
  }

  public highlight(kind: GestureKind): void {
    for (const { row, item } of this.rows) item.classList.toggle('is-current', row.kind === kind);
  }
}

/** 実際に検出した骨格の座標から作る、手の形の図 */
function handIcon(name: Glyph, mirrored: boolean): SVGSVGElement {
  const { width, points } = glyphs[name];
  const at = (index: number) => points[index] ?? [0, 0];
  const bones = HAND_BONES.map(([a, b]) => `M${at(a).join(' ')}L${at(b).join(' ')}`).join('');
  const shapes = [svg('path', { d: bones })];
  // つまむ形では、触れている指先に印を付けて区別しやすくする
  const tips = name === 'pinch' ? [at(4), at(8)] : [];
  const marks = tips.map(([x = 0, y = 0]) => svg('circle', { cx: x, cy: y, r: 0.075 }));
  const flip = mirrored ? `translate(${width} 0) scale(-1 1)` : '';
  const pad = 0.09;
  return svg('svg', { viewBox: `${-pad} ${-pad} ${width + pad * 2} ${1 + pad * 2}`, 'aria-hidden': 'true' }, [
    svg('g', { transform: flip }, [...shapes, ...marks]),
  ]);
}
