// Environment variables for tests. These must match the defaults in
// server/tests/testHelpers.ts. The fake internet is in server/tests/mockNetwork.ts.
export function setup() {
  process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3000';
  process.env.EXTENSION_SHARED_SECRET = 'test-secret-key-0000';
  process.env.BLUESKY_SERVICE_URL = 'https://bsky.social';
}
