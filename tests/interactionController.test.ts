import { beforeEach, describe, expect, it } from 'vitest';
import { GESTURE } from '../src/config/gestureConfig';
import type { GestureFrame } from '../src/gesture/gestureRecognizer';
import { InteractionController } from '../src/interaction/interactionController';
import { ViewMotion } from '../src/interaction/viewMotion';
import type { HoloPanel } from '../src/scene/holoPanel';
import type { PanelRing } from '../src/scene/panelRing';
import { FRAME_MS } from './helpers';

/** 3D の描画を使わず、選択・ドラッグ・拡大の状態だけを持つ、パネルの輪の代わり */
class FakeRing {
  /** カーソルの下にあるパネル */
  public under: HoloPanel | null = null;
  public selected: HoloPanel | null = null;
  public expanded: HoloPanel | null = null;
  public grabbed: HoloPanel | null = null;

  public pick = () => this.under;
  public hover = () => {};
  public drag = () => {};
  public select = (panel: HoloPanel | null) => {
    const previous = this.selected;
    this.selected = panel;
    return previous;
  };
  public grab = (panel: HoloPanel) => (this.grabbed = panel);
  public drop = () => (this.grabbed = null);
  public toggleExpand = (panel: HoloPanel) => (this.expanded = this.expanded === panel ? null : panel);
  public collapse = () => (this.expanded = null);
  public resetLayout = () => (this.expanded = this.selected = this.grabbed = null);
}

const PANEL_A = { name: 'A' } as unknown as HoloPanel;
const PANEL_B = { name: 'B' } as unknown as HoloPanel;

describe('InteractionController', () => {
  let ring: FakeRing;
  let view: ViewMotion;
  let controller: InteractionController;
  let notices: string[];
  let now: number;

  beforeEach(() => {
    ring = new FakeRing();
    view = new ViewMotion();
    notices = [];
    now = 0;
    controller = new InteractionController(view, ring as unknown as PanelRing, {
      onReset: () => notices.push('reset'),
      onExpand: (expanded) => notices.push(expanded ? 'expand' : 'collapse'),
    });
  });

  function step(overrides: Partial<GestureFrame> = {}, frames = 1): void {
    const still = { kind: 'move', pointer: { x: 0.5, y: 0.5 }, activeId: 1, velocity: { x: 0, y: 0 }, speed: 0 } as const;
    for (let i = 0; i < frames; i++) {
      now += FRAME_MS;
      const events = i === 0 ? (overrides.events ?? []) : [];
      controller.update({ ...still, palmProgress: 0, zoomScale: 1, hands: [], ...overrides, events }, 1, now, FRAME_MS);
    }
  }

  function tapOn(panel: HoloPanel | null): void {
    ring.under = panel;
    step({ kind: 'pinch', events: ['pinchStart'] });
    step({ events: ['tap'] });
  }

  it('パネルをつまんですぐ離すと、選んで拡大し、もう一度で戻す', () => {
    tapOn(PANEL_A);
    expect(ring).toMatchObject({ selected: PANEL_A, expanded: PANEL_A });
    tapOn(PANEL_A);
    expect(ring).toMatchObject({ selected: PANEL_A, expanded: null });
    expect(notices).toEqual(['expand', 'collapse']);
  });

  it('何もない所を軽くつまむと、拡大と選択を解く', () => {
    tapOn(PANEL_A);
    ring.under = null;
    step({}, 30);
    tapOn(null);
    expect(ring).toMatchObject({ selected: null, expanded: null });
  });

  it.each([
    ['何も選んでいなければ、選択なしに', null],
    ['別のパネルを選んでいれば、そのパネルに', PANEL_B],
  ])('両手ズームに移ると、先につまんだ手の選択を取り消す（%s戻す）', (_, before) => {
    ring.selected = before;
    ring.under = PANEL_A;
    step({ kind: 'pinch', events: ['pinchStart'] });
    expect(ring.selected).toBe(PANEL_A);
    step({ kind: 'zoom', events: ['cancel', 'zoomStart'] });
    expect(ring.selected).toBe(before);
  });

  it('つまむ動きでカーソルが外れても、直前に狙っていたパネルを選ぶ', () => {
    ring.under = PANEL_A;
    step();
    ring.under = null;
    step({ kind: 'pinch', events: ['pinchStart'] });
    expect(ring.selected).toBe(PANEL_A);
  });

  it('狙いを外してから時間がたっていれば、選ばない', () => {
    ring.under = PANEL_A;
    step();
    ring.under = null;
    step({}, Math.ceil(GESTURE.pointer.hoverMemoryMs / FRAME_MS) + 1);
    step({ kind: 'pinch', events: ['pinchStart'] });
    expect(ring.selected).toBeNull();
  });

  it('つまんで動かすと、パネルの上ではパネルをつかみ、何もない所では地球儀を回す', () => {
    const moving = { kind: 'drag', velocity: { x: 0.4, y: 0 }, speed: 0.4 } as const;
    ring.under = PANEL_A;
    step({ kind: 'pinch', events: ['pinchStart'] });
    const start = view.yaw;
    step({ ...moving, events: ['dragStart'] }, 20);
    expect(ring.grabbed).toBe(PANEL_A);
    expect(Math.abs(view.yaw - start)).toBeLessThan(0.02);

    step({ events: ['release'] });
    ring.under = null;
    step({}, 30);
    step({ kind: 'pinch', events: ['pinchStart'] });
    const free = view.yaw;
    step({ ...moving, events: ['dragStart'] }, 20);
    expect(ring.grabbed).toBeNull();
    expect(view.yaw - free).toBeGreaterThan(0.2);
  });

  it('リセットで、パネルの配置を戻して知らせる', () => {
    tapOn(PANEL_A);
    step({ kind: 'palm', events: ['reset'] });
    expect(ring).toMatchObject({ selected: null, expanded: null });
    expect(notices).toContain('reset');
  });
});
