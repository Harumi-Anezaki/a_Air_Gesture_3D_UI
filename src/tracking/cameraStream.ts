export type CameraProblem = 'denied' | 'missing' | 'busy' | 'unsupported' | 'unknown';

export class CameraError extends Error {
  constructor(public readonly problem: CameraProblem) {
    super(`camera unavailable: ${problem}`);
    this.name = 'CameraError';
  }
}

export interface CameraChoice {
  id: string;
  label: string;
}

/**
 * Web カメラの映像。
 * 映像はこの `<video>` とその先の検出処理だけに渡し、保存も送信もしない。
 */
export class CameraStream {
  public readonly video = document.createElement('video');
  /** カメラが抜かれた、別のアプリに取られたなど、途中で映像が止まったときに呼ぶ */
  public onLost: (() => void) | null = null;
  private stream: MediaStream | null = null;
  /** 開く・閉じるたびに進める番号。許可を待つ間に閉じられたかどうかを見分ける */
  private generation = 0;

  constructor() {
    this.video.muted = true;
    this.video.playsInline = true;
  }

  public get deviceId(): string | null {
    return this.stream?.getVideoTracks()[0]?.getSettings().deviceId ?? null;
  }

  /** @param preferredId 前回選んだカメラ。見つからなければ既定のカメラを使う */
  public async open(preferredId?: string | null): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported');
    this.close();
    const { generation } = this;
    let stream: MediaStream;
    try {
      stream = await this.request(preferredId ?? null);
    } catch (error) {
      throw new CameraError(problemOf(error));
    }
    if (generation !== this.generation) {
      // 許可を待つ間にマウス操作へ切り替えられた場合など。カメラを点けたままにしない
      for (const track of stream.getTracks()) track.stop();
      throw new CameraError('unknown');
    }
    this.stream = stream;
    this.stream.getVideoTracks()[0]?.addEventListener('ended', this.handleEnded);
    this.video.srcObject = this.stream;
    await this.video.play();
  }

  /** 選べるカメラの一覧。名前は、カメラの使用を許可した後でないと取得できない */
  public async list(): Promise<CameraChoice[]> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === 'videoinput')
      .map((device, index) => ({ id: device.deviceId, label: device.label || `カメラ ${index + 1}` }));
  }

  /** カメラを止める。カメラのランプも消える */
  public close(): void {
    this.generation++;
    for (const track of this.stream?.getTracks() ?? []) {
      track.removeEventListener('ended', this.handleEnded);
      track.stop();
    }
    this.stream = null;
    this.video.srcObject = null;
  }

  private readonly handleEnded = (): void => {
    this.close();
    this.onLost?.();
  };

  private async request(deviceId: string | null): Promise<MediaStream> {
    const base: MediaTrackConstraints = {
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30 },
    };
    if (deviceId) {
      try {
        return await getVideo({ ...base, deviceId: { exact: deviceId } });
      } catch (error) {
        // 前回のカメラがもう接続されていないときだけ、既定のカメラで開き直す
        if (problemOf(error) !== 'missing') throw error;
      }
    }
    return getVideo({ ...base, facingMode: 'user' });
  }
}

function getVideo(video: MediaTrackConstraints): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({ video, audio: false });
}

function problemOf(error: unknown): CameraProblem {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    case 'NotReadableError':
    case 'AbortError':
      return 'busy';
    default:
      return 'unknown';
  }
}
