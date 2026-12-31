/// <reference types="chrome" />

import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from './useSession';

const answerWith = (response?: unknown) => {
  chrome.runtime.sendMessage = vi.fn((_message, callback) =>
    callback(response)
  ) as never;
};

describe('useSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is loading until the background answers', () => {
    chrome.runtime.sendMessage = vi.fn() as never;
    expect(renderHook(() => useSession()).result.current.loading).toBe(true);
  });

  it('returns the account signed in on bsky.app', () => {
    const account = { did: 'did:plc:che', handle: 'che.test' };
    answerWith({ ok: true, data: { account, theme: 'light' } });
    expect(renderHook(() => useSession()).result.current).toEqual({
      session: account,
      theme: 'light',
      loading: false,
    });
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      { type: 'GET_ACCOUNT' },
      expect.any(Function)
    );
  });

  it.each([undefined, { ok: false, error: 'broken' }])(
    'counts as signed out when the answer is %j',
    (response) => {
      answerWith(response);
      expect(renderHook(() => useSession()).result.current).toEqual({
        session: null,
        theme: 'dark',
        loading: false,
      });
    }
  );
});
