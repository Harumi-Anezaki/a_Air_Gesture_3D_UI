import { describe, expect, it } from 'vitest';
import { GESTURE } from '../src/config/gestureConfig';
import { HandTracks } from '../src/gesture/handTracks';
import { DETECT_MS, FRAME_MS, sample, shifted, type HandSample } from './helpers';

/** 検出（毎秒 25 回）と描画（毎秒 60 回）を実際と同じ間隔で交互に進める */
function run(tracks: HandTracks, from: number, ms: number, hands: HandSample[], aspect = 4 / 3) {
  let nextDetect = from;
  let states = tracks.sample(from, FRAME_MS);
  for (let t = from; t <= from + ms; t += FRAME_MS) {
    if (t >= nextDetect) {
      tracks.ingest(hands, hands[0]?.aspect ?? aspect, t);
      nextDetect += DETECT_MS;
    }
    states = tracks.sample(t, FRAME_MS);
  }
  return states;
}

describe('HandTracks', () => {
  it('つまむ、力を抜く、の順でピンチが入って切れる', () => {
    const tracks = new HandTracks();
    expect(run(tracks, 0, 200, [sample('ok_c')])[0]?.pinching).toBe(true);
    // 同じ場所で手の形だけが変わったとみなせるよう、中心を近づける
    const relaxed = shifted(sample('woman_hands_1'), -0.2, 0.1);
    expect(run(tracks, 220, 400, [relaxed])[0]?.pinching).toBe(false);
  });

  it('握り拳ではピンチにならない', () => {
    expect(run(new HandTracks(), 0, 1000, [sample('fist')])[0]?.pinching).toBe(false);
  });

  it('開いた手はパーと判定する', () => {
    expect(run(new HandTracks(), 0, 400, [sample('right_hands_0')])[0]?.palmOpen).toBe(true);
  });

  it('短い見失いでは同じ手として続き、長いと消える', () => {
    const tracks = new HandTracks();
    const id = run(tracks, 0, 200, [sample('ok_c')])[0]?.id;
    const during = run(tracks, 220, GESTURE.tracking.lostGraceMs - 100, []);
    expect(during[0]).toMatchObject({ id, pinching: true });
    const back = run(tracks, 400, 100, [sample('ok_c')]);
    expect(back[0]).toMatchObject({ id, pinching: true });
    expect(run(tracks, 520, GESTURE.tracking.lostGraceMs + 60, [])).toHaveLength(0);
  });

  it('検出が遅い PC（毎秒 4 回）でも、手が途切れない', () => {
    const tracks = new HandTracks();
    let missing = 0;
    for (let t = 0; t < 3000; t += FRAME_MS) {
      if (Math.floor(t / 250) !== Math.floor((t - FRAME_MS) / 250)) tracks.ingest([sample('ok_c')], 4 / 3, t);
      if (t > 0 && tracks.sample(t, FRAME_MS).length === 0) missing++;
    }
    expect(missing).toBe(0);
  });

  it('同じ手の二重検出は 1 つにまとめ、離れた 2 つの手は分ける', () => {
    const hand = sample('ok_c');
    const twin = { ...shifted(hand, 0.01), score: 0.7 };
    expect(run(new HandTracks(), 0, 100, [hand, twin])).toHaveLength(1);
    expect(run(new HandTracks(), 0, 100, [sample('right_hands_0'), sample('right_hands_1')])).toHaveLength(2);
  });

  it('遠くの小さな手は無視する', () => {
    const hand = sample('ok_c');
    const far = { ...hand, image: hand.image.map((p) => ({ x: 0.5 + p.x * 0.1, y: 0.5 + p.y * 0.1, z: p.z })) };
    expect(run(new HandTracks(), 0, 200, [far])).toHaveLength(0);
  });

  it('検出の順番が入れ替わっても、手の番号は入れ替わらない', () => {
    const tracks = new HandTracks();
    const [a, b] = [sample('right_hands_0'), sample('right_hands_1')];
    const before = run(tracks, 0, 100, [a, b]);
    const after = run(tracks, 120, 100, [b, a]);
    expect(after.map((hand) => [hand.id, hand.x.toFixed(3)])).toEqual(before.map((hand) => [hand.id, hand.x.toFixed(3)]));
  });

  it('鏡のように、映像の左にある手は画面の右に出る', () => {
    const hand = sample('pointing_up');
    const left = run(new HandTracks(), 0, 100, [shifted(hand, -0.2)])[0];
    const right = run(new HandTracks(), 0, 100, [shifted(hand, 0.2)])[0];
    expect(left?.x).toBeGreaterThan(0.5);
    expect(right?.x).toBeLessThan(0.5);
  });
});
