import { CHART } from '../../config/sceneConfig';
import type { MockMetrics } from '../../data/mockMetrics';
import type { Pen } from './pen';

/** ノードのつながりと、その上を流れる通信 */
export function drawNetwork(pen: Pen, metrics: MockMetrics): void {
  const box = pen.begin('ネットワーク');
  const { unit, detail } = pen;
  const degraded = metrics.nodes.filter((node) => node.degraded);
  const footer = unit * 1.9;
  const area = { x: box.x + unit, y: box.y, width: box.width - unit * 2, height: box.height - footer };
  const place = (index: number): [number, number] => {
    const node = metrics.nodes[index];
    return [area.x + area.width * (node?.x ?? 0), area.y + area.height * (node?.y ?? 0)];
  };

  metrics.links.forEach(([from, to], i) => {
    const [x1, y1] = place(from);
    const [x2, y2] = place(to);
    pen.path([x1, y1, x2, y2], CHART.axis, detail ? 2 : 3.5);
    const t = (metrics.elapsed * (0.28 + (i % 4) * 0.07) + i * 0.37) % 1;
    const { ctx } = pen;
    ctx.beginPath();
    ctx.arc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, pen.stroke * 1.1, 0, Math.PI * 2);
    ctx.fillStyle = CHART.textPrimary;
    ctx.fill();
  });

  metrics.nodes.forEach((node, i) => {
    const [x, y] = place(i);
    const isCore = i < 2;
    if (node.degraded) pen.levelIcon('warning', x, y, unit * (detail ? 1.3 : 1.15));
    else pen.dot(x, y, unit * (isCore ? 0.52 : 0.34), CHART.series1);
    if (!detail) return;
    // 下端のノードは、名前が枠からはみ出さないよう上に書く
    const above = node.y > 0.8;
    pen.text(node.name, x, y + unit * (above ? -1.25 : 1.35), {
      size: unit * 0.82,
      color: CHART.textSecondary,
      align: 'center',
    });
  });

  const y = box.y + box.height - unit * 0.45;
  const total = metrics.nodes.length;
  let x = box.x;
  x += pen.text(`${total - degraded.length} / ${total}`, x, y, { size: unit * 1.25, weight: 600 }) + unit * 0.4;
  x += pen.text('台が正常', x, y, { size: unit * 0.95, color: CHART.textSecondary }) + unit * 1.2;
  for (const node of degraded) {
    pen.levelIcon('warning', x + unit * 0.4, y, unit * 0.9);
    x += unit * 1.2;
    x += pen.text(`${node.name} が低速`, x, y, { size: unit * 0.95 }) + unit;
  }
}
