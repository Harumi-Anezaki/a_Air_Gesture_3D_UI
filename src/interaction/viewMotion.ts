import { GESTURE } from '../config/gestureConfig';
import { GLOBE, RING, VIEW } from '../config/sceneConfig';
import { smoothingFactor, type Point } from '../gesture/smoothing';

const TAU = Math.PI * 2;
const RETURN_MS = 230;
const ZOOM_EASE_MS = 110;
const FREEZE_EASE_MS = 120;
/** リセットの完了とみなす、残りの角度 */
const RETURN_EPSILON = 0.002;

/**
 * 地球儀の向き、パネルの輪の回転、ズームの状態。
 * 描画には依存しない。角度の正の向きは、地球儀の手前の面が右・下へ動く向き。
 */
export class ViewMotion {
  public yaw: number = VIEW.homeYaw;
  public pitch: number = VIEW.homePitch;
  public ringYaw = 0;
  public zoom = 1;

  private yawSpeed = 0;
  private pitchSpeed = 0;
  private zoomTarget = 1;
  private zoomBase = 1;
  private freeze = 0;
  private returning = false;

  /** 手の速さに応じて回す。ゆっくりした動きでは回さない */
  public spin(velocity: Readonly<Point>, speed: number, dtMs: number): void {
    const { startSpeed, fullSpeed, followMs } = GESTURE.spin;
    const grip = smoothstep(startSpeed, fullSpeed, speed);
    if (grip <= 0) return;
    this.returning = false;
    this.follow(velocity, smoothingFactor(dtMs, followMs) * grip);
  }

  /** 地球儀を直接つかんで回す。速さによらず手の動きに従う */
  public grab(velocity: Readonly<Point>, dtMs: number): void {
    this.returning = false;
    this.follow(velocity, smoothingFactor(dtMs, GESTURE.spin.followMs / 2));
  }

  public beginZoom(): void {
    this.returning = false;
    this.zoomBase = this.zoomTarget;
  }

  /** beginZoom の時点を 1 とした倍率で指定する */
  public zoomTo(scale: number): void {
    this.zoomTarget = clamp(this.zoomBase * scale, VIEW.minZoom, VIEW.maxZoom);
  }

  public zoomBy(factor: number): void {
    this.returning = false;
    this.zoomTarget = clamp(this.zoomTarget * factor, VIEW.minZoom, VIEW.maxZoom);
  }

  /** 全体ビューへ戻す */
  public goHome(): void {
    this.returning = true;
    this.yawSpeed = 0;
    this.pitchSpeed = 0;
    this.zoomTarget = 1;
  }

  /** @param frozen パネルを狙っている・触っている間は、回転を止めて狙いやすくする */
  public update(dtMs: number, frozen: boolean): void {
    const dt = dtMs / 1000;
    this.freeze += ((frozen ? 1 : 0) - this.freeze) * smoothingFactor(dtMs, FREEZE_EASE_MS);
    this.zoom += (this.zoomTarget - this.zoom) * smoothingFactor(dtMs, ZOOM_EASE_MS);

    const free = 1 - this.freeze;
    this.ringYaw = (this.ringYaw + (RING.orbitSpeed + this.yawSpeed * RING.spinShare) * free * dt) % TAU;

    if (this.returning) {
      this.stepHome(dtMs);
      return;
    }

    this.yaw += (GLOBE.idleSpin + this.yawSpeed) * free * dt;
    const pitch = this.pitch + this.pitchSpeed * free * dt;
    this.pitch = clamp(pitch, VIEW.minPitch, VIEW.maxPitch);
    if (this.pitch !== pitch) this.pitchSpeed = 0;

    const keep = 1 - smoothingFactor(dtMs, GESTURE.spin.coastMs);
    this.yawSpeed *= keep;
    this.pitchSpeed *= keep;
  }

  private follow(velocity: Readonly<Point>, k: number): void {
    const { radiansPerWidth, maxRadiansPerSec } = GESTURE.spin;
    const limit = (value: number) => clamp(value * radiansPerWidth, -maxRadiansPerSec, maxRadiansPerSec);
    this.yawSpeed += (limit(velocity.x) - this.yawSpeed) * k;
    this.pitchSpeed += (limit(velocity.y) - this.pitchSpeed) * k;
  }

  private stepHome(dtMs: number): void {
    // 何周も回した後でも、近いほうの向きへ最短で戻す
    const homeYaw = VIEW.homeYaw + Math.round((this.yaw - VIEW.homeYaw) / TAU) * TAU;
    const k = smoothingFactor(dtMs, RETURN_MS);
    this.yaw += (homeYaw - this.yaw) * k;
    this.pitch += (VIEW.homePitch - this.pitch) * k;
    const remaining = Math.abs(homeYaw - this.yaw) + Math.abs(VIEW.homePitch - this.pitch) + Math.abs(1 - this.zoom);
    if (remaining < RETURN_EPSILON) this.returning = false;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(from: number, to: number, value: number): number {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}
