/// <reference types="chrome" />

import { renderHook, act } from '@testing-library/react';
import { useOgFetch } from './useOgFetch';
import { vi } from 'vitest';

const mockOgData = {
  ogTitle: 'Test Title',
  ogDescription: 'Test Description',
  ogImage: 'https://example.com/image.png',
  ogUrl: 'https://example.com',
};

describe('useOgFetch', () => {
  beforeEach(() => {
    (vi as any).clearAllMocks();
  });

  it('handlePaste should call sendMessage with FETCH_OG payload', async () => {
    const { result } = renderHook(() => useOgFetch());
    const clipboardEvent = {
      clipboardData: {
        getData: vi.fn().mockReturnValue('https://example.com'),
      },
    } as any;

    (chrome.runtime.sendMessage as any).mockImplementation(
      (_message: any, callback: (response: any) => void) => {
        callback({ ok: true, data: mockOgData });
      }
    );

    await act(async () => {
      await result.current.handlePaste(clipboardEvent);
    });

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      { type: 'FETCH_OG', url: 'https://example.com' },
      expect.any(Function)
    );
  });

  it('should set isLoading to true during fetch and false afterward', async () => {
    const { result } = renderHook(() => useOgFetch());
    const clipboardEvent = {
      clipboardData: {
        getData: vi.fn().mockReturnValue('https://example.com'),
      },
    } as any;

    let answer: (response: unknown) => void = () => {};
    (chrome.runtime.sendMessage as any).mockImplementation(
      (_message: any, callback: (response: any) => void) => {
        answer = callback;
      }
    );

    act(() => result.current.handlePaste(clipboardEvent));
    expect(result.current.isLoading).toBe(true);

    act(() => answer({ ok: true, data: mockOgData }));
    expect(result.current.isLoading).toBe(false);
  });

  it('should start with a card for the page that is open', () => {
    (chrome.runtime.sendMessage as any).mockImplementation(
      (message: any, callback: (response: any) => void) => {
        if (message.type === 'READ_TAB')
          callback({ ok: true, data: mockOgData });
      }
    );
    const { result } = renderHook(() => useOgFetch());
    expect(result.current.ogData).toEqual(mockOgData);
  });

  it('should ignore the open page if a link was pasted first', () => {
    const answers: Record<string, (response: any) => void> = {};
    (chrome.runtime.sendMessage as any).mockImplementation(
      (message: any, callback: (response: any) => void) => {
        answers[message.type] = callback;
      }
    );
    const { result } = renderHook(() => useOgFetch());
    act(() =>
      result.current.handlePaste({
        clipboardData: { getData: () => 'https://example.com' },
      } as any)
    );
    act(() => answers.READ_TAB({ ok: true, data: mockOgData }));
    expect(result.current.ogData).toBeNull();
  });

  it('should populate ogData on successful response', async () => {
    const { result } = renderHook(() => useOgFetch());
    const clipboardEvent = {
      clipboardData: {
        getData: vi.fn().mockReturnValue('https://example.com'),
      },
    } as any;

    (chrome.runtime.sendMessage as any).mockImplementation(
      (_message: any, callback: (response: any) => void) => {
        callback({ ok: true, data: mockOgData });
      }
    );

    await act(async () => {
      await result.current.handlePaste(clipboardEvent);
    });

    expect(result.current.ogData).toEqual({
      ...mockOgData,
      url: 'https://example.com',
    });
  });

  it('should populate error on failed response', async () => {
    const { result } = renderHook(() => useOgFetch());
    const clipboardEvent = {
      clipboardData: {
        getData: vi.fn().mockReturnValue('https://example.com'),
      },
    } as any;

    (chrome.runtime.sendMessage as any).mockImplementation(
      (_message: any, callback: (response: any) => void) => {
        callback({ ok: false, error: 'Failed to fetch' });
      }
    );

    await act(async () => {
      await result.current.handlePaste(clipboardEvent);
    });

    expect(result.current.error).toBe('Failed to fetch');
  });
});
