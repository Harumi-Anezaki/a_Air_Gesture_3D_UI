import type { MockMetrics } from '../../data/mockMetrics';
import { drawTraffic, drawWaveform } from './lineCharts';
import { drawNetwork } from './networkPanel';
import type { Pen } from './pen';
import { drawEvents, drawLatency, drawSystem } from './statusPanels';

export interface PanelDesign {
  /** パネルの名前。3D 空間の物体の名前にも使う */
  name: string;
  /** 描き直しの間隔（ミリ秒）。動きの細かい図だけ短くし、周回中（compact）は間引く */
  refreshMs: { compact: number; detail: number };
  draw(pen: Pen, metrics: MockMetrics): void;
}

/** 輪に並べる順。隣り合うパネルの種類が偏らないようにする */
export const PANEL_DESIGNS: readonly PanelDesign[] = [
  { name: '信号波形', refreshMs: { compact: 66, detail: 33 }, draw: drawWaveform },
  { name: 'システム状態', refreshMs: { compact: 500, detail: 250 }, draw: drawSystem },
  { name: 'ネットワーク', refreshMs: { compact: 100, detail: 33 }, draw: drawNetwork },
  { name: '通信量', refreshMs: { compact: 500, detail: 250 }, draw: drawTraffic },
  { name: 'イベント記録', refreshMs: { compact: 1000, detail: 500 }, draw: drawEvents },
  { name: '地域別の応答時間', refreshMs: { compact: 1000, detail: 500 }, draw: drawLatency },
];
