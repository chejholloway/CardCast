import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './mswServer';

/**
 * Turns on the fake internet for one test file. It has to run in the same
 * process as the test, which is why it can't live in vitest.global-setup.ts.
 * A request nobody mocked is an error, so tests never reach real websites.
 */
export const useMockNetwork = () => {
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());
};
