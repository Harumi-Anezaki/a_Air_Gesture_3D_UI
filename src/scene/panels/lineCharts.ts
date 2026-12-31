import { CHART } from '../../config/sceneConfig';
import { TRAFFIC_SECONDS, WAVE_SECONDS, type MockMetrics } from '../../data/mockMetrics';
import type { Box, Pen } from './pen';

interface Axis {
  min: number;
  max: number;
  ticks: readonly number[];
  format(value: number): string;
}

/** 目盛り線と、拡大時だけの軸の数字を描き、線を引く範囲を返す */
function drawFrame(pen: Pen, box: Box, axis: Axis, seconds: number, rightRoom: number): Box {
  const { unit, detail } = pen;
  const left = detail ? unit * 2.6 : 0;
  const bottom = detail ? unit * 1.7 : 0;
  const plot: Box = { x: box.x + left, y: box.y, width: box.width - left - rightRoom, height: box.height - bottom };
  for (const tick of axis.ticks) {
    const y = yOf(plot, axis, tick);
    pen.hairline(plot.x, y, plot.x + plot.width, y, tick === 0 ? CHART.axis : CHART.grid);
    if (detail) {
      pen.text(axis.format(tick), plot.x - unit * 0.6, y, { size: unit * 0.82, color: CHART.textSecondary, align: 'right' });
    }
  }
  if (detail) {
    const y = plot.y + plot.height + unit * 1.15;
    pen.text(`${seconds}秒前`, plot.x, y, { size: unit * 0.82, color: CHART.textSecondary });
    pen.text('今', plot.x + plot.width, y, { size: unit * 0.82, color: CHART.textSecondary, align: 'right' });
  }
  return plot;
}

function yOf(plot: Box, axis: Axis, value: number): number {
  return plot.y + plot.height * (1 - (value - axis.min) / (axis.max - axis.min));
}

function drawSeries(pen: Pen, plot: Box, axis: Axis, values: readonly number[], color: string, wash: boolean): number {
  const step = plot.width / Math.max(values.length - 1, 1);
  const points = values.flatMap((value, i) => [plot.x + i * step, yOf(plot, axis, value)]);
  if (wash) {
    const { ctx } = pen;
    const base = yOf(plot, axis, Math.max(0, axis.min));
    ctx.beginPath();
    ctx.moveTo(plot.x, base);
    for (let i = 0; i + 1 < points.length; i += 2) ctx.lineTo(points[i] ?? 0, points[i + 1] ?? 0);
    ctx.lineTo(plot.x + plot.width, base);
    ctx.closePath();
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  pen.path(points, color, pen.stroke);
  const lastY = points[points.length - 1] ?? 0;
  pen.dot(plot.x + plot.width, lastY, pen.stroke * 2, color);
  return lastY;
}

export function drawWaveform(pen: Pen, metrics: MockMetrics): void {
  const box = pen.begin('信号波形');
  const { unit } = pen;
  const axis: Axis = { min: -1, max: 1.2, ticks: [-1, 0, 1], format: (v) => (v > 0 ? `+${v}` : `${v}`) };
  const plot = drawFrame(pen, box, axis, WAVE_SECONDS, unit * 2.6);
  const y = drawSeries(pen, plot, axis, metrics.wave, CHART.series1, false);
  const value = metrics.wave[metrics.wave.length - 1] ?? 0;
  pen.text(`${value < 0 ? '-' : '+'}${Math.abs(value).toFixed(2)}`, plot.x + plot.width + unit * 0.6, y, {
    size: unit,
    weight: 600,
  });
}

export function drawTraffic(pen: Pen, metrics: MockMetrics): void {
  const box = pen.begin('通信量');
  const { unit } = pen;
  const series = [
    { name: '受信', values: metrics.received, color: CHART.series1 },
    { name: '送信', values: metrics.sent, color: CHART.series2 },
  ];

  // 凡例と今の値。文字は文字色のままにし、横の線の色で系列を示す
  let x = box.x;
  for (const { name, values, color } of series) {
    const y = box.y + unit * 0.4;
    pen.path([x, y, x + unit * 0.9, y], color, pen.stroke * 1.4);
    x += unit * 1.3;
    x += pen.text(name, x, y, { size: unit, color: CHART.textSecondary }) + unit * 0.45;
    x += pen.text(`${Math.round(values[values.length - 1] ?? 0)}`, x, y, { size: unit * 1.25, weight: 600 }) + unit * 0.3;
    x += pen.text('Mbps', x, y + unit * 0.1, { size: unit * 0.8, color: CHART.textSecondary }) + unit * 1.4;
  }

  const axis: Axis = { min: 0, max: 1000, ticks: [0, 500, 1000], format: (v) => v.toLocaleString('ja-JP') };
  const chart: Box = { ...box, y: box.y + unit * 1.9, height: box.height - unit * 1.9 };
  const plot = drawFrame(pen, chart, axis, TRAFFIC_SECONDS, pen.stroke * 3);
  for (const { values, color } of series) drawSeries(pen, plot, axis, values, color, true);
}
