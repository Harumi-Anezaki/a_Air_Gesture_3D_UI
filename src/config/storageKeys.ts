/** localStorage のキー。値はこのブラウザの中だけに保存される */
export const STORAGE_KEYS = {
  cameraId: 'air_gesture_3d_ui:camera_id',
  debugVisible: 'air_gesture_3d_ui:debug_visible',
} as const;

type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/** 保存が禁止されているブラウザでも動くよう、失敗は「保存なし」として扱う */
export function readSetting(key: StorageKey): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeSetting(key: StorageKey, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 保存できなくても、今の画面の設定はそのまま使える
  }
}
