import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests of the Android app on a real phone or an emulator that is connected with adb. Run them with: npm run test:android
export default defineConfig({
  test: {
    root: fileURLToPath(new URL('.', import.meta.url)),
    include: ['*.android.ts'],
    testTimeout: 150_000,
    hookTimeout: 300_000,
    expect: { poll: { timeout: 30_000, interval: 400 } },
    fileParallelism: false,
  },
});
