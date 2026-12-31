import { describe, expect, it } from 'vitest';
import { ResolutionGovernor } from '../src/scene/resolutionGovernor';

const FRAMES_PER_SAMPLE = 90;

function run(governor: ResolutionGovernor, dtMs: number, samples: number): number {
  let changes = 0;
  for (let i = 0; i < FRAMES_PER_SAMPLE * samples; i++) if (governor.observe(dtMs)) changes++;
  return changes;
}

/** 読み込み直後の猶予を過ぎた状態にする */
function warm(): ResolutionGovernor {
  const governor = new ResolutionGovernor(() => 1);
  for (let i = 0; i < 120; i++) governor.observe(16.7);
  return governor;
}

describe('解像度の自動調整', () => {
  it('毎秒 60 回で動いている間は変えない', () => {
    const governor = warm();
    expect(run(governor, 16.7, 30)).toBe(0);
    expect(governor.pixelRatio).toBe(1);
  });

  it('遅い状態が続くと下げるが、下限より下げない', () => {
    const governor = warm();
    run(governor, 40, 20);
    expect(governor.pixelRatio).toBeCloseTo(0.6);
  });

  it('一時的に遅くなっただけなら、元の細かさに戻る', () => {
    const governor = warm();
    run(governor, 40, 1);
    expect(governor.pixelRatio).toBeLessThan(1);
    run(governor, 16.7, 6);
    expect(governor.pixelRatio).toBe(1);
  });

  it('上げるとまた遅くなる PC では、上げ直す間隔を延ばす', () => {
    const governor = warm();
    run(governor, 40, 1);
    const samplesUntilRaise = () => {
      for (let samples = 1; samples <= 100; samples++) if (run(governor, 16.7, 1) > 0) return samples;
      return Infinity;
    };
    const first = samplesUntilRaise();
    run(governor, 40, 1);
    const second = samplesUntilRaise();
    expect(second).toBe(first * 2);
  });

  it('タブを離れていた間の長い間隔は数えない', () => {
    const governor = warm();
    expect(run(governor, 5000, 10)).toBe(0);
  });
});
