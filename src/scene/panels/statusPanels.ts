import { CHART } from '../../config/sceneConfig';
import type { MockMetrics } from '../../data/mockMetrics';
import type { Pen } from './pen';

const HIGH_LOAD = 0.8;
const CRITICAL_LOAD = 0.93;

/** 使用率の一覧。割合を示すため、名前・横棒・数値を 1 行ずつ並べる */
export function drawSystem(pen: Pen, metrics: MockMetrics): void {
  const box = pen.begin('システム状態');
  const { unit, detail } = pen;
  const rows = detail ? metrics.load : metrics.load.slice(0, 3);
  const footer = detail ? unit * 3.6 : 0;
  const pitch = (box.height - footer) / rows.length;

  rows.forEach(({ name, value }, i) => {
    const y = box.y + pitch * (i + 0.36);
    const level = value >= CRITICAL_LOAD ? 'critical' : value >= HIGH_LOAD ? 'warning' : null;
    const nameWidth = pen.text(name, box.x, y, { size: unit, color: CHART.textSecondary });
    if (level) {
      const iconX = box.x + nameWidth + unit;
      pen.levelIcon(level, iconX, y, unit * 0.9);
      pen.text(level === 'critical' ? '限界に近い' : '高負荷', iconX + unit * 0.8, y, { size: unit * 0.85 });
    }
    pen.text(`${Math.round(value * 100)}%`, box.x + box.width, y, { size: unit * 1.45, weight: 600, align: 'right' });
    const barY = y + unit * 1.05;
    const thickness = detail ? 14 : 20;
    pen.bar(box.x, barY, box.width, thickness, CHART.track);
    pen.bar(box.x, barY, box.width * value, thickness, level ? CHART[level] : CHART.series1);
  });

  if (!detail) return;
  const hours = 412 + Math.floor(metrics.elapsed / 3600);
  const facts = [
    ['稼働時間', `${hours} 時間`],
    ['本体温度', `${(47 + 6 * (metrics.load[0]?.value ?? 0)).toFixed(1)} ℃`],
    ['処理中', `${Math.round(180 + 60 * (metrics.load[0]?.value ?? 0))} 件`],
  ] as const;
  facts.forEach(([label, value], i) => {
    const x = box.x + (box.width / facts.length) * i;
    const y = box.y + box.height - unit * 2;
    pen.text(label, x, y, { size: unit * 0.85, color: CHART.textSecondary });
    pen.text(value, x, y + unit * 1.45, { size: unit * 1.35, weight: 600 });
  });
}

/** 地域ごとの応答時間。長さで比べるため、同じ色の横棒を短い順に並べる */
export function drawLatency(pen: Pen, metrics: MockMetrics): void {
  const box = pen.begin('地域別の応答時間');
  const { unit, detail } = pen;
  const rows = [...metrics.regions].sort((a, b) => a.latencyMs - b.latencyMs);
  const pitch = box.height / rows.length;
  const nameWidth = unit * 7.6;
  const valueRoom = unit * 3.4;
  const longest = 300;

  pen.hairline(box.x + nameWidth, box.y, box.x + nameWidth, box.y + box.height, CHART.axis);
  rows.forEach(({ name, latencyMs }, i) => {
    const y = box.y + pitch * (i + 0.5);
    const thickness = Math.min(detail ? 24 : 34, pitch * 0.5);
    const length = ((box.width - nameWidth - valueRoom) * latencyMs) / longest;
    pen.text(name, box.x + nameWidth - unit * 0.5, y, { size: unit * 0.95, color: CHART.textSecondary, align: 'right' });
    pen.bar(box.x + nameWidth, y - thickness / 2, length, thickness, CHART.series1);
    pen.text(`${Math.round(latencyMs)} ms`, box.x + nameWidth + length + unit * 0.45, y, { size: unit, weight: 600 });
  });
}

/** 新しい順の記録。周回中は読める行数だけにする */
export function drawEvents(pen: Pen, metrics: MockMetrics): void {
  const box = pen.begin('イベント記録');
  const { unit, detail } = pen;
  const count = detail ? 10 : 5;
  const pitch = box.height / count;
  metrics.events.slice(0, count).forEach((entry, i) => {
    const y = box.y + pitch * (i + 0.5);
    if (i > 0) pen.hairline(box.x, box.y + pitch * i, box.x + box.width, box.y + pitch * i);
    const timeWidth = unit * 4.4;
    pen.text(entry.time, box.x, y, { size: unit * 0.88, color: CHART.textSecondary });
    pen.levelIcon(entry.level, box.x + timeWidth + unit * 0.2, y, unit * 0.9);
    pen.text(entry.text, box.x + timeWidth + unit * 1.2, y, { size: unit * 0.95 });
  });
}
