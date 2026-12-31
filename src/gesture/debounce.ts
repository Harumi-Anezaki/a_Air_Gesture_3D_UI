/**
 * 条件が一定時間続いたときだけ切り替わる真偽値。
 *
 * 入る条件（enter）と出る条件（exit）を別々に受け取る。しきい値に差をつけておくと、
 * 境目で値が揺れても切り替わらない（ヒステリシス）。どちらでもない間は、今の状態を保つ。
 */
export class DebouncedFlag {
  private state = false;
  private pendingSince: number | null = null;

  constructor(
    private readonly enterMs: number,
    private readonly exitMs: number,
  ) {}

  public get value(): boolean {
    return this.state;
  }

  public update(enter: boolean, exit: boolean, now: number): boolean {
    const wantsFlip = this.state ? exit : enter;
    if (!wantsFlip) {
      this.pendingSince = null;
      return this.state;
    }
    this.pendingSince ??= now;
    if (now - this.pendingSince >= (this.state ? this.exitMs : this.enterMs)) {
      this.state = !this.state;
      this.pendingSince = null;
    }
    return this.state;
  }
}
