import { element } from './dom';

const VISIBLE_MS = 2600;

/** 画面の下に短く出す知らせ */
export class Toast {
  private readonly root = element('#toast', HTMLParagraphElement);
  private timer = 0;

  public show(message: string): void {
    this.root.textContent = message;
    this.root.classList.add('is-visible');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.root.classList.remove('is-visible'), VISIBLE_MS);
  }
}
