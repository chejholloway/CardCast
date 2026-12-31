import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    globalSetup: ['./vitest.global-setup.ts'],
    setupFiles: ['./vitest.setup.ts'],
    include: ['server/**/*.test.ts', 'extension/**/*.test.{ts,tsx}'],
    exclude: ['node_modules', 'dist', '.next', 'extension/dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'vitest.setup.ts',
        'vitest.global-setup.ts',
        '**/*.test.ts',
        '**/*.test.tsx',
      ],
    },
    testTimeout: 10000,
    hookTimeout: 10000,
    environmentOptions: {
      env: {
        EXTENSION_SHARED_SECRET: 'test-secret-key-0000',
      },
    },
  },
});
