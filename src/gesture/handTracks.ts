import { GESTURE } from '../config/gestureConfig';
import type { HandState } from '../input/inputTypes';
import type { DetectedHand } from '../tracking/trackingTypes';
import { DebouncedFlag } from './debounce';
import { measureHand, type HandMetrics } from './handMetrics';
import { Ema, PointFilter, smoothingFactor, type Point } from './smoothing';

/** 検出結果そのものが届かなくなったとき（カメラの停止など）に、手を消すまでの時間 */
const STALL_TIMEOUT_MS = 1000;

interface Track {
  readonly id: number;
  metrics: HandMetrics;
  /** 平滑化したカーソル位置。検出のたびに更新する */
  target: Point;
  /** 描画の間隔でなめらかにつないだカーソル位置 */
  eased: Point;
  updatedAt: number;
  /** 検出結果に現れなくなった時刻 */
  missingSince: number | null;
  readonly filter: PointFilter;
  readonly ratio: Ema;
  readonly pinch: DebouncedFlag;
  readonly palm: DebouncedFlag;
}

/**
 * 検出した手を、フレームをまたいで同じ手として追い続ける。
 * 平滑化と、ピンチ・パーのデバウンスも手ごとに行う。
 *
 * MediaPipe の左右ラベルはフレームごとに入れ替わることがあるため使わず、
 * 位置の近さで同じ手かどうかを決める。
 */
export class HandTracks {
  private tracks: Track[] = [];
  private nextId = 1;
  private aspect = 1;

  /**
   * 検出結果が届くたびに呼ぶ。
   * @param aspect カメラ映像の幅 ÷ 高さ
   */
  public ingest(hands: readonly DetectedHand[], aspect: number, now: number): void {
    this.aspect = aspect;
    const candidates = selectHands(hands, aspect);
    const matched = this.match(candidates, aspect);

    for (const track of this.tracks) {
      if (!matched.has(track)) track.missingSince ??= now;
    }
    for (const [track, metrics] of matched) updateTrack(track, metrics, now);

    const known = new Set(matched.values());
    for (const metrics of candidates) {
      if (known.has(metrics) || this.tracks.length >= GESTURE.tracking.maxHands) continue;
      this.tracks.push(this.createTrack(metrics, now));
    }
  }

  /** 描画のたびに呼ぶ。猶予を過ぎた手を消し、残りの手の状態を返す */
  public sample(now: number, dtMs: number): HandState[] {
    this.tracks = this.tracks.filter((track) => {
      const lost = track.missingSince !== null && now - track.missingSince >= GESTURE.tracking.lostGraceMs;
      return !lost && now - track.updatedAt < STALL_TIMEOUT_MS;
    });

    const k = smoothingFactor(dtMs, GESTURE.pointer.easeMs);
    return this.tracks.map((track) => {
      track.eased.x += (track.target.x - track.eased.x) * k;
      track.eased.y += (track.target.y - track.eased.y) * k;
      return {
        id: track.id,
        x: clamp01(track.eased.x),
        y: clamp01(track.eased.y),
        spanX: 1 - track.metrics.centerX,
        spanY: track.metrics.centerY / this.aspect,
        pinching: track.pinch.value,
        palmOpen: track.palm.value,
        pinchRatio: track.ratio.value,
      };
    });
  }

  public clear(): void {
    this.tracks = [];
  }

  /** 近い組から順に、前のフレームの手と対応付ける */
  private match(candidates: readonly HandMetrics[], aspect: number): Map<Track, HandMetrics> {
    const pairs = this.tracks
      .flatMap((track) => candidates.map((metrics) => ({ track, metrics, gap: gapBetween(track.metrics, metrics, aspect) })))
      .filter((pair) => pair.gap <= GESTURE.tracking.maxJump)
      .sort((a, b) => a.gap - b.gap);

    const result = new Map<Track, HandMetrics>();
    const used = new Set<HandMetrics>();
    for (const { track, metrics } of pairs) {
      if (result.has(track) || used.has(metrics)) continue;
      result.set(track, metrics);
      used.add(metrics);
    }
    return result;
  }

  private createTrack(metrics: HandMetrics, now: number): Track {
    const { pointer, pinch, palm } = GESTURE;
    const start = toScreen(metrics);
    const track: Track = {
      id: this.nextId++,
      metrics,
      target: { ...start },
      eased: { ...start },
      updatedAt: now,
      missingSince: null,
      filter: new PointFilter(pointer.minCutoff, pointer.beta),
      ratio: new Ema(pinch.smoothingMs),
      pinch: new DebouncedFlag(pinch.enterMs, pinch.exitMs),
      palm: new DebouncedFlag(palm.enterMs, palm.exitMs),
    };
    updateTrack(track, metrics, now);
    return track;
  }
}

function updateTrack(track: Track, metrics: HandMetrics, now: number): void {
  const dtMs = now - track.updatedAt;
  track.metrics = metrics;
  track.updatedAt = now;
  track.missingSince = null;

  const filtered = track.filter.update(toScreen(metrics), dtMs);
  track.target.x = filtered.x;
  track.target.y = filtered.y;

  const { pinch, palm } = GESTURE;
  const ratio = track.ratio.update(metrics.pinchRatio, dtMs);
  track.pinch.update(
    ratio < pinch.enterRatio && metrics.indexReach >= pinch.minIndexReach,
    ratio > pinch.exitRatio,
    now,
  );
  track.palm.update(
    metrics.minReach >= palm.enterReach && ratio >= palm.enterRatio,
    metrics.minReach < palm.exitReach || ratio < palm.exitRatio,
    now,
  );
}

/** 小さすぎる手（遠くの人）と、同じ手の二重検出を除く */
function selectHands(hands: readonly DetectedHand[], aspect: number): HandMetrics[] {
  const { minPalmSize, duplicateDistance, maxHands } = GESTURE.tracking;
  const selected: HandMetrics[] = [];
  for (const hand of [...hands].sort((a, b) => b.score - a.score)) {
    const metrics = measureHand(hand.image, hand.world, aspect);
    if (metrics.palmSize < minPalmSize) continue;
    const duplicated = selected.some(
      (other) => gapBetween(other, metrics, aspect) < duplicateDistance * Math.max(other.palmSize, metrics.palmSize),
    );
    if (!duplicated && selected.length < maxHands) selected.push(metrics);
  }
  return selected;
}

/** 手のひらの中心どうしの距離（映像の高さを 1 とする） */
function gapBetween(a: HandMetrics, b: HandMetrics, aspect: number): number {
  return Math.hypot((a.centerX - b.centerX) * aspect, a.centerY - b.centerY);
}

/** 映像上の位置を画面上の位置に変換する。鏡のように見えるよう左右を反転する */
function toScreen(metrics: HandMetrics): Point {
  const { left, right, top, bottom } = GESTURE.pointer.activeArea;
  return {
    x: (1 - metrics.centerX - left) / (right - left),
    y: (metrics.centerY - top) / (bottom - top),
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
