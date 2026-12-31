/**
 * @fileoverview tRPC client configuration for the browser extension.
 */
import { createTRPCReact } from '@trpc/react-query';
import { createTRPCClient, httpBatchLink } from '@trpc/client';
import type { AppRouter } from './types/trpc';
import { BACKEND_URL, EXTENSION_SHARED_SECRET } from './config';

/** The user's Bluesky login is never sent to our server. */
const headers = { 'x-extension-secret': EXTENSION_SHARED_SECRET };

/**
 * tRPC React client — used in popup and content script React components.
 */
export const trpc = createTRPCReact<AppRouter>();

/**
 * tRPC client instance for React Query (popup/content script).
 */
export const trpcClient = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: `${BACKEND_URL}/api/trpc`,
      headers,
    }),
  ],
});

/**
 * Vanilla tRPC client for the background service worker.
 * No React dependency — used directly with .query() and .mutate().
 */
export const backgroundClient = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: `${BACKEND_URL}/api/trpc`,
      headers,
    }),
  ],
});
