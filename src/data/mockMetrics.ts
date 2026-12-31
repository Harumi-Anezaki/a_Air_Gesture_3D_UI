/**
 * パネルに表示するダミーの数値。
 * 見た目を動かすために計算で作った値で、実際の機器や回線の状態ではない。
 */
export type Level = 'info' | 'warning' | 'critical';

export interface Region {
  name: string;
  /** 緯度・経度（度） */
  lat: number;
  lon: number;
  latencyMs: number;
}

export interface NetworkNode {
  name: string;
  /** 図の中の位置（0〜1） */
  x: number;
  y: number;
  degraded: boolean;
}

export interface EventEntry {
  time: string;
  level: Level;
  text: string;
}

export const WAVE_SECONDS = 8;
export const TRAFFIC_SECONDS = 60;
const WAVE_RATE = 30;
const TRAFFIC_RATE = 2;
const STEP_MS = 1000 / WAVE_RATE;
const MAX_EVENTS = 12;

const EVENT_POOL: ReadonlyArray<readonly [Level, string]> = [
  ['info', '東京の同期が完了'],
  ['info', '定期バックアップを開始'],
  ['warning', 'フランクフルトの応答が遅延'],
  ['info', '中継ノード C を再接続'],
  ['info', '証明書を自動更新'],
  ['critical', 'サンパウロの経路が切断'],
  ['info', '予備の経路に切り替え'],
  ['info', 'サンパウロの経路が復旧'],
  ['warning', 'キャッシュの使用率が 80% を超過'],
  ['info', 'キャッシュを整理'],
];

export class MockMetrics {
  public readonly load = [
    { name: 'CPU', value: 0.42 },
    { name: 'メモリ', value: 0.63 },
    { name: 'GPU', value: 0.31 },
    { name: 'ディスク', value: 0.54 },
  ];
  public readonly wave: number[] = [];
  public readonly received: number[] = [];
  public readonly sent: number[] = [];
  public readonly regions: Region[] = [
    { name: '東京', lat: 35.7, lon: 139.7, latencyMs: 8 },
    { name: 'シンガポール', lat: 1.35, lon: 103.8, latencyMs: 71 },
    { name: 'バージニア', lat: 39, lon: -77.5, latencyMs: 148 },
    { name: 'フランクフルト', lat: 50.1, lon: 8.7, latencyMs: 226 },
    { name: 'サンパウロ', lat: -23.5, lon: -46.6, latencyMs: 262 },
  ];
  public readonly nodes: NetworkNode[] = [
    { name: '中核 1', x: 0.36, y: 0.4, degraded: false },
    { name: '中核 2', x: 0.63, y: 0.55, degraded: false },
    { name: '中継 A', x: 0.12, y: 0.2, degraded: false },
    { name: '中継 B', x: 0.1, y: 0.72, degraded: false },
    { name: '中継 C', x: 0.38, y: 0.88, degraded: true },
    { name: '端末 1', x: 0.52, y: 0.1, degraded: false },
    { name: '端末 2', x: 0.86, y: 0.22, degraded: false },
    { name: '端末 3', x: 0.92, y: 0.62, degraded: false },
    { name: '端末 4', x: 0.72, y: 0.92, degraded: false },
  ];
  public readonly links: ReadonlyArray<readonly [number, number]> = [
    [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 4], [1, 5], [1, 6], [1, 7], [1, 8],
  ];
  public readonly events: EventEntry[] = [];
  /** 起動からの経過時間（秒）。動く図の位相に使う */
  public elapsed = 0;

  private readonly random = seededRandom(20261231);
  private debtMs = 0;
  private step = 0;
  private nextEventIn = 0;
  private eventIndex = 0;

  constructor() {
    for (let i = 0; i < WAVE_RATE * TRAFFIC_SECONDS; i++) this.advance();
    const now = Date.now();
    for (let i = 5; i >= 0; i--) this.pushEvent(new Date(now - i * 7000));
  }

  public update(dtMs: number): void {
    this.debtMs = Math.min(this.debtMs + dtMs, 1000);
    while (this.debtMs >= STEP_MS) {
      this.debtMs -= STEP_MS;
      this.advance();
      this.nextEventIn -= STEP_MS;
      if (this.nextEventIn <= 0) this.pushEvent(new Date());
    }
  }

  private advance(): void {
    this.step++;
    const t = this.step / WAVE_RATE;
    this.elapsed = t;

    const beat = Math.exp(-(((t % 1.6) - 0.8) ** 2) * 60);
    const wave = 0.34 * Math.sin(t * 5.1) + 0.2 * Math.sin(t * 13.7 + 1) + 0.55 * beat + 0.06 * this.jitter();
    push(this.wave, wave, WAVE_RATE * WAVE_SECONDS);

    if (this.step % (WAVE_RATE / TRAFFIC_RATE) === 0) {
      push(this.received, 640 + 170 * Math.sin(t / 7) + 90 * Math.sin(t / 2.3) + 45 * this.jitter(), TRAFFIC_RATE * TRAFFIC_SECONDS);
      push(this.sent, 270 + 80 * Math.sin(t / 5 + 2) + 40 * Math.sin(t / 1.7) + 25 * this.jitter(), TRAFFIC_RATE * TRAFFIC_SECONDS);
    }

    const rates = [0.31, 0.11, 0.23, 0.07];
    const centers = [0.46, 0.63, 0.35, 0.54];
    const swings = [0.17, 0.05, 0.2, 0.02];
    this.load.forEach((item, i) => {
      const goal = (centers[i] ?? 0) + (swings[i] ?? 0) * Math.sin(t * (rates[i] ?? 0) + i) + 0.03 * this.jitter();
      item.value += (goal - item.value) * 0.05;
    });
    for (const region of this.regions) {
      region.latencyMs += this.jitter() * 0.6 + (BASE_LATENCY[region.name] ?? 0) * 0.02 - region.latencyMs * 0.02;
    }
  }

  private pushEvent(at: Date): void {
    const entry = EVENT_POOL[this.eventIndex++ % EVENT_POOL.length];
    if (!entry) return;
    const [level, text] = entry;
    this.events.unshift({ level, text, time: at.toLocaleTimeString('ja-JP', { hour12: false }) });
    if (this.events.length > MAX_EVENTS) this.events.pop();
    this.nextEventIn = 3500 + this.random() * 4500;
  }

  /** -1〜1 の揺らぎ */
  private jitter(): number {
    return this.random() * 2 - 1;
  }
}

const BASE_LATENCY: Record<string, number> = {
  東京: 8,
  シンガポール: 71,
  バージニア: 148,
  フランクフルト: 226,
  サンパウロ: 262,
};

function push(buffer: number[], value: number, limit: number): void {
  buffer.push(value);
  if (buffer.length > limit) buffer.shift();
}

/** 毎回同じ並びになる疑似乱数（mulberry32） */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
