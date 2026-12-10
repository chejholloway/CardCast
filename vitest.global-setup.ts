import { server as serverMsw } from './server/tests/mswServer';

export async function setup() {
  // Start server-side MSW for all tests
  serverMsw.listen({ onUnhandledRequest: 'warn' });

  // Set environment variables for tests (must match testHelpers.ts defaults)
  process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3000';
  process.env.EXTENSION_SHARED_SECRET = 'test-secret-key-0000';
  process.env.BLUESKY_SERVICE_URL = 'https://bsky.social';

  return async () => {
    // Reset handlers and close server after all tests
    serverMsw.resetHandlers();
    serverMsw.close();
  };
}

// Note: Extension tests have their own MSW server in extension/src/server.ts
// which is set up/torn down in their individual beforeAll/afterAll hooks.
// This globalSetup handles server-side MSW only.
