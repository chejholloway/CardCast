import '@testing-library/jest-dom';
import { afterEach, vi } from 'vitest';

// Setup MSW (Mock Service Worker)
import { server } from './server/tests/mswServer';

// Reset handlers and clear caches after each test
afterEach(() => {
  server.resetHandlers();
  vi.clearAllMocks();
});

// Mock chrome API for extension tests
if (typeof globalThis !== 'undefined') {
  Object.defineProperty(globalThis, 'chrome', {
    value: {
      runtime: {
        sendMessage: vi.fn(),
        onMessage: {
          addListener: vi.fn(),
        },
      },
      storage: {
        session: {
          get: vi.fn().mockResolvedValue({ bskySession: { did: 'test-did' } }),
          set: vi.fn(),
          remove: vi.fn(),
        },
      },
      tabs: {
        create: vi.fn(),
      },
    },
    writable: true,
    configurable: true,
  });
}

// Mock MutationObserver for component tests
if (typeof globalThis !== 'undefined' && !globalThis.MutationObserver) {
  globalThis.MutationObserver = vi.fn(() => ({
    observe: vi.fn(),
    disconnect: vi.fn(),
    takeRecords: vi.fn(),
  })) as any;
}
