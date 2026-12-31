import { HandTracks } from '../gesture/handTracks';
import type { CameraStream } from '../tracking/cameraStream';
import type { HandTracker, TrackerResult } from '../tracking/handTracker';
import type { HandState, InputSource } from './inputTypes';

export interface HandInputHandlers {
  onCapture(video: HTMLVideoElement): void;
  onResult(result: TrackerResult): void;
  onError(message: string): void;
}

/** カメラで検出した手を、画面操作の入力に変換する */
export class HandInput implements InputSource {
  private readonly tracks = new HandTracks();

  constructor(
    camera: CameraStream,
    private readonly tracker: HandTracker,
    handlers: HandInputHandlers,
  ) {
    tracker.start(camera.video, {
      onCapture: handlers.onCapture,
      onError: handlers.onError,
      onResult: (result) => {
        this.tracks.ingest(result.hands, result.aspect, performance.now());
        handlers.onResult(result);
      },
    });
  }

  public sample(now: number, dtMs: number): readonly HandState[] {
    return this.tracks.sample(now, dtMs);
  }

  public takeWheelZoom(): number {
    return 1;
  }

  public dispose(): void {
    this.tracker.stop();
    this.tracks.clear();
  }
}
