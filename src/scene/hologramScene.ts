import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { COLORS, VIEW } from '../config/sceneConfig';
import { MockMetrics } from '../data/mockMetrics';
import { smoothingFactor } from '../gesture/smoothing';
import type { ViewMotion } from '../interaction/viewMotion';
import { Globe } from './globe';
import { SHARED_UNIFORMS } from './materials';
import { PanelRing } from './panelRing';
import { ResolutionGovernor } from './resolutionGovernor';
import { Stage } from './stage';

const BLOOM = { strength: 0.38, radius: 0.5, threshold: 0.12 } as const;
/** 拡大したパネルの文字がにじまないよう、発光を弱める割合 */
const READING_BLOOM = 0.35;
/** 開始画面で、文字と重ならないように空間をずらす量（画面の幅・高さに対する割合） */
const START_SHIFT = { wide: { x: 0.2, y: 0 }, tall: { x: 0, y: -0.2 } } as const;
const SHIFT_MS = 260;

/** 3D 空間の全体。レンダラ、カメラ、発光処理をまとめる */
export class HologramScene {
  public readonly panels: PanelRing;
  private readonly metrics = new MockMetrics();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 0.1, 80);
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly globe: Globe;
  private readonly stage = new Stage();
  private readonly governor = new ResolutionGovernor();
  private seconds = 0;
  /** 空間を画面の中央に置くとき 0、開始画面の位置にずらすとき 1 */
  private shift = 1;
  private shiftTarget = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene.background = new THREE.Color(COLORS.background);

    this.globe = new Globe(this.metrics.regions);
    this.panels = new PanelRing(this.camera, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    this.scene.add(this.stage.backdrop, this.stage.rail, this.globe.group, this.panels.group);

    // 細い線がちらつかないよう、合成用の描画先でも輪郭をなめらかにする
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    window.addEventListener('resize', this.resize);
  }

  /** 画面の高さ ÷ 幅 */
  public get heightRatio(): number {
    return this.canvas.clientHeight / Math.max(1, this.canvas.clientWidth);
  }

  /** 開始画面では脇に寄せ、操作中は中央に置く */
  public setCentered(centered: boolean): void {
    this.shiftTarget = centered ? 0 : 1;
  }

  public update(view: ViewMotion, now: number, dtMs: number): void {
    this.seconds += dtMs / 1000;
    SHARED_UNIFORMS.uTime.value = this.seconds;
    this.metrics.update(dtMs);
    this.shift += (this.shiftTarget - this.shift) * smoothingFactor(dtMs, SHIFT_MS);
    this.placeCamera(view.zoom);

    this.globe.update(view.yaw, view.pitch, this.seconds);
    const tilt = this.panels.update(view.ringYaw, view.pitch, this.metrics, now, dtMs);
    this.stage.rail.quaternion.copy(tilt).multiply(spin.setFromAxisAngle(UP, view.ringYaw));
    this.stage.update(this.camera, view.yaw, this.seconds);

    const strength = BLOOM.strength * (this.panels.expanded ? READING_BLOOM : 1);
    this.bloom.strength += (strength - this.bloom.strength) * smoothingFactor(dtMs, 160);
  }

  public render(dtMs: number): void {
    if (this.governor.observe(dtMs)) this.resize();
    this.composer.render(dtMs / 1000);
  }

  private placeCamera(zoom: number): void {
    // 縦長の画面では、パネルの輪が横に収まるところまで引く
    const fit = Math.max(1, VIEW.fitAspect / this.camera.aspect);
    this.camera.position
      .set(0, VIEW.elevation, VIEW.baseDistance)
      .setLength((VIEW.baseDistance * fit) / zoom);
    this.camera.lookAt(0, 0, 0);
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const { x, y } = this.camera.aspect > 1.1 ? START_SHIFT.wide : START_SHIFT.tall;
    this.camera.setViewOffset(width, height, -x * this.shift * width, -y * this.shift * height, width, height);
    this.camera.updateMatrixWorld();
  }

  private readonly resize = (): void => {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const ratio = this.governor.pixelRatio;
    this.camera.aspect = width / height;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    SHARED_UNIFORMS.uViewportHeight.value = height * ratio;
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const spin = new THREE.Quaternion();
