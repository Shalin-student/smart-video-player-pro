import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests of the finished app in a real Chrome. Run them with: npm run test:browser
export default defineConfig({
  test: {
    root: fileURLToPath(new URL('.', import.meta.url)),
    include: ['*.test.ts'],
    globalSetup: ['./server.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    expect: { poll: { timeout: 10_000 } },
    fileParallelism: false,
    retry: process.env.CI ? 2 : 0,
  },
});
