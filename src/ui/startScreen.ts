import type { InputMode } from '../input/inputTypes';
import type { CameraProblem } from '../tracking/cameraStream';
import { element } from './dom';

export const CAMERA_MESSAGES: Record<CameraProblem, string> = {
  denied: 'カメラの使用が許可されていません。アドレスバーにあるカメラの印から許可して、もう一度お試しください。',
  missing: '使えるカメラが見つかりません。カメラを接続してから、もう一度お試しください。',
  busy: 'カメラを開けません。ほかのアプリがカメラを使っていないか確認してください。',
  unsupported: 'このページではカメラを使えません。localhost か https のアドレスで開いてください。',
  unknown: 'カメラを開始できませんでした。接続を確認して、もう一度お試しください。',
};

/** 最初の画面。カメラとマウスのどちらで操作するかを選ぶ */
export class StartScreen {
  private readonly status = element('#start-status', HTMLParagraphElement);
  private readonly buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-start]')];

  constructor(onChoose: (mode: InputMode) => void) {
    for (const button of this.buttons) {
      button.addEventListener('click', () => onChoose(button.dataset.start === 'camera' ? 'camera' : 'mouse'));
    }
  }

  public showProgress(message: string): void {
    this.status.textContent = message;
    this.status.classList.remove('is-problem');
    // マウスでの開始はいつでも選べるように残す
    this.setCameraEnabled(false);
  }

  public showProblem(message: string): void {
    this.status.textContent = `${message}「マウスで試す」なら、カメラなしで動かせます。`;
    this.status.classList.add('is-problem');
    this.setCameraEnabled(true);
  }

  public clear(): void {
    this.status.textContent = '';
    this.setCameraEnabled(true);
  }

  private setCameraEnabled(enabled: boolean): void {
    for (const button of this.buttons) {
      if (button.dataset.start === 'camera') button.disabled = !enabled;
    }
  }
}
