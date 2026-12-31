import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 相対パスにして、サブフォルダに置いても動くようにする
  base: './',
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: false,
    // three.js 本体だけで 500KB を超えるため、警告の基準を実態に合わせる
    chunkSizeWarningLimit: 900,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
