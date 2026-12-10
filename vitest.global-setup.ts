import { server } from './server/tests/mswServer';

export async function setup() {
  server.listen({ onUnhandledRequest: 'warn' });
  process.env.NEXT_PUBLIC_API_URL = 'http://localhost:3000';
  process.env.EXTENSION_SHARED_SECRET = 'test-secret-12345';
  process.env.BLUESKY_SERVICE_URL = 'https://bsky.social';
}

export async function teardown() {
  server.close();
}
