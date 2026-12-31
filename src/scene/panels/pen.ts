import { CHART } from '../../config/sceneConfig';
import type { Level } from '../../data/mockMetrics';

/** 数字は幅のそろった技術書風の書体、日本語は OS の UI 書体。外部のフォントは読み込まない */
export const FONT_STACK =
  '"Bahnschrift", "DIN Alternate", "Yu Gothic UI", "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif';

interface TextStyle {
  size: number;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  weight?: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * パネル 1 枚分の描画道具。
 * 周回中は小さく映るため文字を大きく、拡大中（detail）は文字を抑えて情報を増やす。
 */
export class Pen {
  /** 本文の文字サイズ */
  public readonly unit: number;
  public readonly margin: number;

  constructor(
    public readonly ctx: CanvasRenderingContext2D,
    public readonly width: number,
    public readonly height: number,
    public readonly detail: boolean,
  ) {
    this.unit = detail ? 27 : 40;
    this.margin = detail ? 52 : 60;
  }

  /** データの線の太さ。画面上でおよそ 2px になるようにする */
  public get stroke(): number {
    return this.detail ? 3 : 5;
  }

  /** 地色と見出しを描き、残りの描画範囲を返す */
  public begin(title: string): Box {
    const { ctx, margin, unit } = this;
    ctx.fillStyle = CHART.surface;
    ctx.fillRect(0, 0, this.width, this.height);
    const titleSize = unit * 1.25;
    this.text(title, margin, margin + titleSize * 0.5, { size: titleSize, weight: 600 });
    this.text('ダミーの数値', this.width - margin, margin + titleSize * 0.5, {
      size: unit * 0.72,
      color: CHART.textSecondary,
      align: 'right',
    });
    const top = margin + titleSize + unit * 0.9;
    return { x: margin, y: top, width: this.width - margin * 2, height: this.height - top - margin };
  }

  public text(value: string, x: number, y: number, style: TextStyle): number {
    const { ctx } = this;
    ctx.font = `${style.weight ?? 400} ${style.size}px ${FONT_STACK}`;
    ctx.fillStyle = style.color ?? CHART.textPrimary;
    ctx.textAlign = style.align ?? 'left';
    ctx.textBaseline = style.baseline ?? 'middle';
    ctx.fillText(value, x, y);
    return ctx.measureText(value).width;
  }

  public hairline(x1: number, y1: number, x2: number, y2: number, color: string = CHART.grid): void {
    this.path([x1, y1, x2, y2], color, this.detail ? 1.5 : 2.5);
  }

  /** 座標を [x, y, x, y, ...] の順に受け取って線で結ぶ */
  public path(points: readonly number[], color: string, width: number): void {
    const { ctx } = this;
    ctx.beginPath();
    for (let i = 0; i + 1 < points.length; i += 2) ctx.lineTo(points[i] ?? 0, points[i + 1] ?? 0);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /** 起点が直角で、値の側だけ丸い横棒 */
  public bar(x: number, y: number, width: number, height: number, color: string): void {
    const { ctx } = this;
    const radius = Math.min(height / 2, width, this.detail ? 6 : 9);
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(width, 1), height, [0, radius, radius, 0]);
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** 地色の縁を付けた点。線や他の点と重なっても輪郭が分かる */
  public dot(x: number, y: number, radius: number, color: string): void {
    const { ctx } = this;
    for (const [r, fill] of [[radius + this.stroke * 0.9, CHART.surface], [radius, color]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }

  /** 状態の印。色だけに頼らないよう、段階ごとに形も変える */
  public levelIcon(level: Level, x: number, y: number, size: number): void {
    const { ctx } = this;
    const r = size / 2;
    ctx.beginPath();
    if (level === 'warning') {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 1.1, y + r * 0.9);
      ctx.lineTo(x - r * 1.1, y + r * 0.9);
      ctx.closePath();
    } else if (level === 'critical') {
      ctx.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
    } else {
      ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
    }
    ctx.fillStyle = { info: CHART.textSecondary, warning: CHART.warning, critical: CHART.critical }[level];
    ctx.fill();
    if (level === 'warning') {
      this.text('!', x, y + r * 0.12, { size: size * 0.82, weight: 700, align: 'center', color: CHART.surface });
    } else if (level === 'critical') {
      const arm = r * 0.4;
      for (const side of [1, -1]) {
        this.path([x - arm, y - arm * side, x + arm, y + arm * side], CHART.textPrimary, size * 0.16);
      }
    }
  }
}
