const WINDOW_MS = 1000;

/** 直近 1 秒間の回数から、毎秒の回数（FPS）を求める */
export class RateMeter {
  private times: number[] = [];

  public tick(now: number): void {
    this.times.push(now);
    this.trim(now);
  }

  public perSecond(now: number): number {
    this.trim(now);
    const first = this.times[0];
    const last = this.times[this.times.length - 1];
    if (first === undefined || last === undefined || last === first) return 0;
    return ((this.times.length - 1) * 1000) / (last - first);
  }

  public reset(): void {
    this.times = [];
  }

  private trim(now: number): void {
    while (this.times.length > 0 && now - (this.times[0] ?? now) > WINDOW_MS) this.times.shift();
  }
}
