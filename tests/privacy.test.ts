import wasmLoader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?raw';
import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import visionBundle from '../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs?raw';
import packageJson from '../package.json';

/**
 * 「カメラ映像を外部へ送らない」設計が、後の変更で崩れたことに気づくためのテスト。
 * 経緯と理由は docs/DECISIONS.md にある。
 */
const appSources = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });
const styles = import.meta.glob<string>('../src/**/*.css', { query: '?raw', import: 'default', eager: true });
const everySource = Object.entries({ ...appSources, ...styles, '../index.html': indexHtml });

function csp(): Map<string, string[]> {
  const content = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(indexHtml)?.[1] ?? '';
  return new Map(
    content.split(';').map((directive) => {
      const [name = '', ...values] = directive.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

function filesContaining(pattern: RegExp): string[] {
  return everySource.filter(([, code]) => pattern.test(code)).map(([path]) => path.replace('../', ''));
}

describe('映像を外部に送らない', () => {
  it('MediaPipe は、使用統計の送信機能がない 0.10.35 に固定する', () => {
    expect(packageJson.dependencies['@mediapipe/tasks-vision']).toBe('0.10.35');
  });

  it('読み込んでいる MediaPipe の本体に、外部の送信先や送信用の処理がない', () => {
    expect(visionBundle.match(/https?:\/\/[^"'`\s]*/g) ?? []).toEqual([]);
    for (const code of [visionBundle, wasmLoader]) {
      // type.googleapis.com は、データの型を表す名前。送信先ではない
      const suspicious = code.replaceAll('type.googleapis.com/', '').match(/[\w.]*googleapis[\w./]*/g) ?? [];
      expect(suspicious).toEqual([]);
      expect(code.match(/sendBeacon|WebSocket|EventSource|RTCPeerConnection/g) ?? []).toEqual([]);
    }
  });

  it('ブラウザの機能（CSP）で、配信元以外との通信を禁止する', () => {
    const policy = csp();
    expect(policy.get('default-src')).toEqual(["'none'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('img-src')).toEqual(["'self'", 'data:']);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    // 通常の URL の Worker には CSP が効かないため、CSP を引き継ぐ Blob だけを許可する
    expect(policy.get('worker-src')).toEqual(['blob:']);
    expect([...policy.values()].flat().filter((value) => /\*|https?:|^\/\//.test(value))).toEqual([]);
  });

  it('Worker は、CSP を引き継ぐ Blob からだけ起動する', () => {
    expect(filesContaining(/new (Shared)?Worker\(/)).toEqual(['src/tracking/handTracker.ts']);
    expect(appSources['../src/tracking/handTracker.ts']).toContain('new Worker(blobUrl,');
  });

  it('アプリのコードに、外部のアドレスを書かない', () => {
    const svgNamespace = /http:\/\/www\.w3\.org\/2000\/svg/g;
    const external = everySource.filter(([, code]) => /https?:\/\//.test(code.replace(svgNamespace, '')));
    expect(external.map(([path]) => path)).toEqual([]);
  });

  it('通信は、検出モデルの読み込み 1 か所だけにする', () => {
    expect(filesContaining(/\bfetch\(/)).toEqual(['src/tracking/handTracker.worker.ts']);
    expect(filesContaining(/XMLHttpRequest|sendBeacon|WebSocket|EventSource|RTCPeerConnection/)).toEqual([]);
  });

  it('映像を録画・書き出しする処理を持たない', () => {
    expect(filesContaining(/MediaRecorder|toDataURL|toBlob|convertToBlob|showSaveFilePicker|indexedDB/)).toEqual([]);
  });
});
