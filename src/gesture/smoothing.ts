/** 経過時間と時定数から、指数移動平均の係数を求める。FPS が変わっても同じ速さで追従する。 */
export function smoothingFactor(dtMs: number, tauMs: number): number {
  if (tauMs <= 0) return 1;
  return 1 - Math.exp(-Math.max(0, dtMs) / tauMs);
}

/** 時間を考慮した指数移動平均（EMA）。 */
export class Ema {
  private current: number | null = null;

  constructor(private readonly tauMs: number) {}

  public get value(): number | null {
    return this.current;
  }

  public update(next: number, dtMs: number): number {
    this.current =
      this.current === null ? next : this.current + (next - this.current) * smoothingFactor(dtMs, this.tauMs);
    return this.current;
  }

  public reset(): void {
    this.current = null;
  }
}

export interface Point {
  x: number;
  y: number;
}

/**
 * One Euro フィルタの 2 次元版。
 * 動きが遅いほど強く平滑化し、速いほど追従を優先する指数移動平均。
 * 軌道がゆがまないよう、x と y で同じ係数を使う。
 */
export class PointFilter {
  private readonly position: Point = { x: 0, y: 0 };
  private readonly velocity: Point = { x: 0, y: 0 };
  private primed = false;

  constructor(
    private readonly minCutoffHz: number,
    private readonly beta: number,
    private readonly velocityCutoffHz = 1,
  ) {}

  public update(next: Point, dtMs: number): Readonly<Point> {
    if (!this.primed || dtMs <= 0) {
      this.primed = true;
      this.position.x = next.x;
      this.position.y = next.y;
      return this.position;
    }
    const dt = dtMs / 1000;
    const kv = lowPassFactor(this.velocityCutoffHz, dt);
    this.velocity.x += kv * ((next.x - this.position.x) / dt - this.velocity.x);
    this.velocity.y += kv * ((next.y - this.position.y) / dt - this.velocity.y);

    const speed = Math.hypot(this.velocity.x, this.velocity.y);
    const k = lowPassFactor(this.minCutoffHz + this.beta * speed, dt);
    this.position.x += k * (next.x - this.position.x);
    this.position.y += k * (next.y - this.position.y);
    return this.position;
  }
}

function lowPassFactor(cutoffHz: number, dtSec: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
}
