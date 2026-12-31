import * as THREE from 'three';
import { GLOBE, PANEL, RING, VIEW } from '../config/sceneConfig';
import type { MockMetrics } from '../data/mockMetrics';
import { smoothingFactor } from '../gesture/smoothing';
import { HoloPanel } from './holoPanel';
import { PANEL_DESIGNS } from './panels';

type Placement = 'orbit' | 'free' | 'expanded';

interface Slot {
  readonly panel: HoloPanel;
  /** 輪の上の持ち場 */
  readonly angle: number;
  placement: Placement;
  /** 拡大をやめたときに戻る置き方 */
  home: 'orbit' | 'free';
  /** 離した場所（空間に固定） */
  readonly anchor: THREE.Vector3;
  /** 拡大中の、画面の中心からのずれ */
  readonly shift: THREE.Vector2;
}

const EASE_MS = { orbit: 150, free: 60, expanded: 130 } as const;
const EXPAND_MS = 130;
/** 視点の上下に合わせて輪が傾く割合 */
const PITCH_SHARE = 0.12;
/** 横に回り込んだパネルを、輪に沿って外へ向ける角度 */
const OUTWARD_TURN = 0.32;
/** これよりカメラに近いパネルは、視界をふさがないように消していく */
const NEAR_FADE = { from: 1.6, to: 3 } as const;
/** これより薄いパネルは、見えていないものとして選べないようにする */
const MIN_PICKABLE_OPACITY = 0.15;

// 毎フレームの計算で使い回す作業用の変数
const pointer = new THREE.Vector2();
const scratchMatrix = new THREE.Matrix4();
const lookMatrix = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const target = new THREE.Vector3();
const facing = new THREE.Quaternion();
const scratch = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const GLOBE_SPHERE = new THREE.Sphere(new THREE.Vector3(), GLOBE.radius);

/** 地球儀の周りを回る情報パネルの並び。選択、ドラッグ、拡大の状態も持つ */
export class PanelRing {
  public readonly group = new THREE.Group();
  private readonly slots: Slot[];
  private readonly tilt = new THREE.Quaternion();
  private readonly raycaster = new THREE.Raycaster();
  private readonly dragPlane = new THREE.Plane();
  private readonly dragOffset = new THREE.Vector3();

  private hovered: HoloPanel | null = null;
  private selected: HoloPanel | null = null;
  private held: Slot | null = null;
  /** 拡大したパネルを置ける範囲の右端（画面の幅に対する割合） */
  private readableWidth = 1;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    anisotropy: number,
  ) {
    this.slots = PANEL_DESIGNS.map((design, index) => ({
      panel: new HoloPanel(design, anisotropy),
      angle: (index / PANEL_DESIGNS.length) * Math.PI * 2,
      placement: 'orbit' as const,
      home: 'orbit' as const,
      anchor: new THREE.Vector3(),
      shift: new THREE.Vector2(),
    }));
    this.group.add(...this.slots.map((slot) => slot.panel.mesh));
  }

  public get expanded(): HoloPanel | null {
    return this.slots.find((slot) => slot.placement === 'expanded')?.panel ?? null;
  }

  /** カーソルの下にあるパネル。画面の左上を (0,0)、右下を (1,1) とする */
  public pick(x: number, y: number): HoloPanel | null {
    this.aim(x, y);
    const { ray } = this.raycaster;
    const globeDistance = ray.intersectSphere(GLOBE_SPHERE, scratch)?.distanceTo(ray.origin) ?? Infinity;
    let nearest: HoloPanel | null = null;
    let nearestDistance = Infinity;
    for (const { panel, placement } of this.slots) {
      if (panel.targetOpacity < MIN_PICKABLE_OPACITY) continue;
      const { mesh } = panel;
      // 当たり判定は、見た目より少し広い長方形で行う
      const local = ray.clone().applyMatrix4(scratchMatrix.copy(mesh.matrixWorld).invert());
      const t = -local.origin.z / local.direction.z;
      if (!(t > 0)) continue;
      const hitX = Math.abs(local.origin.x + local.direction.x * t);
      const hitY = Math.abs(local.origin.y + local.direction.y * t);
      if (hitX > (PANEL.width / 2) * PANEL.hitScale || hitY > (PANEL.height / 2) * PANEL.hitScale) continue;
      // 拡大中のパネルは常に一番手前に描くため、当たり判定でも優先する
      const distance = placement === 'expanded' ? 0 : t * mesh.scale.x;
      // 地球儀の裏に隠れているパネルは選ばない。地球儀を回す操作の邪魔になる
      if (distance < nearestDistance && distance < globeDistance) {
        nearest = panel;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  /** 画面の右側が別の表示で隠れているとき、隠れていない幅の割合を伝える */
  public setReadableWidth(ratio: number): void {
    // 細い画面では避けきれないため、重なりを許して全幅を使う
    this.readableWidth = ratio >= PANEL.minReadableWidth ? ratio : 1;
  }

  public hover(panel: HoloPanel | null): void {
    this.hovered = panel;
  }

  /** 選択を切り替え、直前に選ばれていたパネルを返す */
  public select(panel: HoloPanel | null): HoloPanel | null {
    const previous = this.selected;
    this.selected = panel;
    return previous;
  }

  public grab(panel: HoloPanel, x: number, y: number): void {
    const slot = this.slotOf(panel);
    if (!slot) return;
    this.held = slot;
    this.camera.getWorldDirection(scratch);
    this.dragPlane.setFromNormalAndCoplanarPoint(scratch, panel.mesh.position);
    this.aim(x, y);
    const hit = this.raycaster.ray.intersectPlane(this.dragPlane, scratch);
    this.dragOffset.copy(panel.mesh.position).sub(hit ?? panel.mesh.position);
    if (slot.placement === 'orbit') {
      slot.placement = 'free';
      slot.home = 'free';
      slot.anchor.copy(panel.mesh.position);
    }
  }

  public drag(x: number, y: number): void {
    if (!this.held) return;
    this.aim(x, y);
    const hit = this.raycaster.ray.intersectPlane(this.dragPlane, scratch);
    if (!hit) return;
    hit.add(this.dragOffset);
    if (this.held.placement === 'expanded') {
      this.camera.worldToLocal(hit);
      this.held.shift.set(hit.x - this.expandedCenterX(), hit.y);
    } else {
      this.held.anchor.copy(hit);
    }
  }

  public drop(): void {
    this.held = null;
  }

  public toggleExpand(panel: HoloPanel): void {
    const slot = this.slotOf(panel);
    if (!slot) return;
    if (slot.placement === 'expanded') {
      this.collapse();
      return;
    }
    this.collapse();
    slot.placement = 'expanded';
    slot.shift.set(0, 0);
  }

  public collapse(): void {
    for (const slot of this.slots) {
      if (slot.placement === 'expanded') slot.placement = slot.home;
    }
  }

  /** すべてのパネルを輪に戻し、選択も解除する */
  public resetLayout(): void {
    for (const slot of this.slots) {
      slot.placement = 'orbit';
      slot.home = 'orbit';
    }
    this.held = null;
    this.hovered = null;
    this.selected = null;
  }

  /** 全パネルを 1 コマ分動かし、輪の傾きを返す */
  public update(ringYaw: number, pitch: number, metrics: MockMetrics, now: number, dtMs: number): THREE.Quaternion {
    const tiltAngle = RING.tilt + (pitch - VIEW.homePitch) * PITCH_SHARE;
    this.tilt.setFromAxisAngle(scratch.set(1, 0, 0), tiltAngle);
    const expanded = this.expanded;

    for (const slot of this.slots) {
      const { panel } = slot;
      const { mesh } = panel;
      const theta = slot.angle + ringYaw;
      const isExpanded = slot.placement === 'expanded';
      panel.expansion += ((isExpanded ? 1 : 0) - panel.expansion) * smoothingFactor(dtMs, EXPAND_MS);

      this.placeTarget(slot, theta);
      const ease = slot === this.held ? EASE_MS.free / 2 : EASE_MS[slot.placement];
      const k = smoothingFactor(dtMs, ease);
      mesh.position.lerp(target, k);
      mesh.quaternion.slerp(facing, k);

      const touch = panel === this.hovered || slot === this.held ? 1.05 : 1;
      const size = isExpanded ? this.expandedScale() : touch;
      mesh.scale.setScalar(mesh.scale.x + (size - mesh.scale.x) * k);
      mesh.renderOrder = isExpanded || slot === this.held ? 20 : 0;

      panel.targetFocus = this.focusOf(slot);
      panel.targetOpacity = this.opacityOf(slot, theta, expanded);
      panel.animate(dtMs);
    }
    this.redrawPanels(metrics, now);
    return this.tilt;
  }

  /** 定期の描き直しは、最も遅れている 1 枚だけにする。何枚も重なって 1 コマが重くなるのを防ぐ */
  private redrawPanels(metrics: MockMetrics, now: number): void {
    let next: HoloPanel | null = null;
    let longest = 1;
    for (const { panel } of this.slots) {
      const overdue = panel.overdue(now);
      if (overdue === Infinity) panel.redraw(metrics, now);
      else if (overdue >= longest) {
        next = panel;
        longest = overdue;
      }
    }
    next?.redraw(metrics, now);
  }

  private slotOf(panel: HoloPanel): Slot | undefined {
    return this.slots.find((slot) => slot.panel === panel);
  }

  private aim(x: number, y: number): void {
    this.raycaster.setFromCamera(pointer.set(x * 2 - 1, 1 - y * 2), this.camera);
  }

  /** 置き方に応じた目標の位置と向きを、target と facing に求める */
  private placeTarget(slot: Slot, theta: number): void {
    const { camera } = this;
    if (slot.placement === 'expanded') {
      target.set(this.expandedCenterX() + slot.shift.x, slot.shift.y, -PANEL.expandedDistance);
      camera.localToWorld(target);
      facing.copy(camera.quaternion);
      return;
    }
    if (slot.placement === 'orbit') {
      target.set(Math.sin(theta) * RING.radius, 0, Math.cos(theta) * RING.radius).applyQuaternion(this.tilt);
    } else {
      target.copy(slot.anchor);
    }
    // カメラのほうを向けつつ、輪に沿ってわずかに外を向ける
    lookMatrix.lookAt(camera.position, target, UP);
    facing.setFromRotationMatrix(lookMatrix);
    if (slot.placement === 'orbit') {
      facing.multiply(turn.setFromAxisAngle(UP, Math.sin(theta) * OUTWARD_TURN));
    }
  }

  /** 拡大したパネルを置く奥行きで、画面に映る範囲の高さ */
  private visibleHeight(): number {
    return 2 * Math.tan((this.camera.fov * Math.PI) / 360) * PANEL.expandedDistance;
  }

  private expandedCenterX(): number {
    return (-(1 - this.readableWidth) / 2) * this.visibleHeight() * this.camera.aspect;
  }

  private expandedScale(): number {
    const height = this.visibleHeight();
    const byHeight = (height * PANEL.expandedHeight) / PANEL.height;
    const byWidth = (height * this.camera.aspect * this.readableWidth * PANEL.expandedWidth) / PANEL.width;
    return Math.min(byHeight, byWidth);
  }

  private focusOf(slot: Slot): number {
    if (slot === this.held) return 1;
    if (slot.panel === this.selected) return 0.8;
    return slot.panel === this.hovered ? 0.55 : 0;
  }

  private opacityOf(slot: Slot, theta: number, expanded: HoloPanel | null): number {
    if (slot.placement === 'expanded' || slot === this.held) return 1;
    // 奥に回ったパネルを薄くする
    const depth = slot.placement === 'orbit' ? (Math.cos(theta) + 1) / 2 : 1;
    let opacity = 0.32 + 0.68 * Math.min(1, depth * 1.6);
    if (slot.panel === this.hovered) opacity = Math.max(opacity, 0.92);
    const distance = slot.panel.mesh.position.distanceTo(this.camera.position);
    opacity *= THREE.MathUtils.smoothstep(distance, NEAR_FADE.from, NEAR_FADE.to);
    return expanded ? opacity * 0.22 : opacity;
  }
}
