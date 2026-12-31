/**
 * Service worker for the Bluesky Link Card extension
 *
 * Handles messages from the popup, asks our server for link previews, and
 * posts to Bluesky as the account signed in on bsky.app.
 *
 * Message types handled:
 * - `FETCH_OG`: Fetch Open Graph metadata for a URL
 * - `CREATE_POST`: Create a Bluesky post with metadata embed
 * - `GET_ACCOUNT`: Who is signed in on bsky.app, without the login token
 *
 * All responses are sent via callback with `{ ok: boolean, data?, error? }` shape.
 *
 * @module background
 */

import { QueryClient } from '@tanstack/react-query';
import { backgroundClient } from './trpcClient';
import * as Sentry from '@sentry/browser';
import { SENTRY_DSN } from './config';
import { findBskyAccount } from './bskyAccount';
import { createPost, type PostPayload } from './createPost';

if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    tracesSampleRate: 1.0,
  });

  self.addEventListener('unhandledrejection', (event) => {
    Sentry.captureException(event.reason);
  });

  self.addEventListener('error', (event) => {
    Sentry.captureException(event.error);
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10_000),
    },
    mutations: {
      retry: 1,
      retryDelay: 1000,
    },
  },
});

type MessageRequest =
  | { type: 'FETCH_OG'; url: string }
  | { type: 'GET_ACCOUNT' }
  | { type: 'CREATE_POST'; did: string; payload: PostPayload };

chrome.runtime.onMessage.addListener(
  (
    message: MessageRequest,
    _sender,
    sendResponse: (response: unknown) => void
  ) => {
    void (async () => {
      try {
        if (message.type === 'FETCH_OG') {
          const data = await queryClient.fetchQuery({
            queryKey: ['og', message.url],
            queryFn: () =>
              backgroundClient.og.fetch.query({ url: message.url }),
          });
          sendResponse({ ok: true, data });
          return;
        }

        if (message.type === 'GET_ACCOUNT') {
          const { account, theme } = await findBskyAccount();
          sendResponse({
            ok: true,
            data: {
              account: account && { did: account.did, handle: account.handle },
              theme,
            },
          });
          return;
        }

        if (message.type === 'CREATE_POST') {
          const { account } = await findBskyAccount();
          if (!account) throw new Error('Sign in on bsky.app, then try again.');
          if (account.did !== message.did) {
            throw new Error(
              'You switched Bluesky accounts. Close CardCast and open it again.'
            );
          }

          const data = await createPost(account, message.payload, (url) =>
            backgroundClient.og.thumbnail.query({ url })
          );
          sendResponse({ ok: true, data });
          return;
        }
      } catch (error) {
        console.error('Background error:', error);
        sendResponse({
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : typeof error === 'string'
                ? error
                : JSON.stringify(error),
        });
      }
    })();

    return true;
  }
);
