const MAX_RATIO = 1.5;
const MIN_RATIO = 0.6;
/** 平均を取るフレーム数 */
const SAMPLE_FRAMES = 90;
/** 平均がこれを超えたら（毎秒およそ 42 回未満）、描画の細かさを下げる */
const SLOW_FRAME_MS = 24;
/** 平均がこれ以下なら、余裕があるとみなす */
const SMOOTH_FRAME_MS = 18;
const STEP = 0.82;
/** 余裕のある測定がこの回数続いたら（毎秒 60 回でおよそ 9 秒）、1 段階上げ直す */
const RECOVER_AFTER_SAMPLES = 6;
/** 読み込み直後の一時的な遅さで下げないための猶予 */
const WARMUP_FRAMES = 120;
/** タブを離れていた間などの、測定に含めない長さ */
const IGNORE_ABOVE_MS = 200;

/**
 * 描画が間に合わない PC で、解像度を段階的に下げて滑らかさを保つ。
 * ほかのアプリの負荷などで一時的に遅くなっただけなら、しばらくして元に戻す。
 */
export class ResolutionGovernor {
  private scale = 1;
  private frames = -WARMUP_FRAMES;
  private total = 0;
  private smoothSamples = 0;
  /** 上げ直すまでに必要な回数。上げた直後にまた遅くなったら倍にし、上げ下げの往復を防ぐ */
  private patience = RECOVER_AFTER_SAMPLES;
  private justRaised = false;

  constructor(private readonly devicePixelRatio: () => number = () => window.devicePixelRatio) {}

  public get pixelRatio(): number {
    return Math.max(MIN_RATIO, Math.min(this.devicePixelRatio(), MAX_RATIO) * this.scale);
  }

  /** 描画 1 回ごとの間隔を渡す。解像度が変わったとき true を返す */
  public observe(dtMs: number): boolean {
    if (dtMs > IGNORE_ABOVE_MS) return false;
    this.frames++;
    if (this.frames <= 0) return false;
    this.total += dtMs;
    if (this.frames < SAMPLE_FRAMES) return false;
    const average = this.total / this.frames;
    this.frames = 0;
    this.total = 0;
    return average > SLOW_FRAME_MS ? this.lower() : this.considerRaising(average);
  }

  private lower(): boolean {
    if (this.justRaised) this.patience *= 2;
    this.justRaised = false;
    this.smoothSamples = 0;
    if (this.pixelRatio <= MIN_RATIO) return false;
    this.scale *= STEP;
    return true;
  }

  private considerRaising(average: number): boolean {
    this.justRaised = false;
    this.smoothSamples = average <= SMOOTH_FRAME_MS ? this.smoothSamples + 1 : 0;
    if (this.scale >= 1 || this.smoothSamples < this.patience) return false;
    this.smoothSamples = 0;
    this.justRaised = true;
    this.scale = Math.min(1, this.scale / STEP);
    return true;
  }
}
