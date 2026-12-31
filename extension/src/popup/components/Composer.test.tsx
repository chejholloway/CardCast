/// <reference types="chrome" />

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Composer } from './Composer';
import { useOgFetch } from '../hooks/useOgFetch';
import { vi, type MockedFunction } from 'vitest';
import React from 'react';

// Mocking framer-motion
vi.mock('framer-motion', () => ({
  motion: {
    div: ({
      children,
      /*       initial,
      animate,
      transition, */
      ...props
    }: React.HTMLAttributes<HTMLDivElement> & {
      initial?: unknown;
      animate?: unknown;
      transition?: unknown;
    }) => <div {...props}>{children}</div>,
  },
}));

// Mocking useOgFetch hook
vi.mock('../hooks/useOgFetch', () => ({
  useOgFetch: vi.fn(),
}));

const mockUseOgFetch = useOgFetch as MockedFunction<typeof useOgFetch>; // Using Vitest MockedFunction for type safety

const mockSession = {
  did: 'did:plc:123',
  handle: 'test.bsky.social',
};

describe('Composer', () => {
  beforeEach(() => {
    (vi as any).clearAllMocks();
    mockUseOgFetch.mockReturnValue({
      ogData: null,
      isLoading: false,
      handlePaste: vi.fn(),
      error: null, // Ensure error property is included
      failedUrl: null,
      reset: vi.fn(),
    });
  });

  it('should disable the Post button when there is no text or card data', () => {
    render(<Composer session={mockSession} />);
    const postButton = screen.getByRole('button', { name: /Post/i });
    expect(postButton).toBeDisabled();
  });

  it('should enable the Post button when there is text', () => {
    render(<Composer session={mockSession} />);
    const textarea = screen.getByPlaceholderText(
      "What's happening? Paste a link to attach a card."
    );
    fireEvent.change(textarea, { target: { value: 'Hello world' } });
    const postButton = screen.getByRole('button', { name: /Post/i });
    expect(postButton).toBeEnabled();
  });

  it('should enable the Post button when there is card data', () => {
    mockUseOgFetch.mockReturnValue({
      ogData: {
        title: 'Test Title',
        description: 'Test Description',
        imageUrl: 'https://example.com/image.png',
        url: 'https://example.com/article',
      },
      isLoading: false,
      handlePaste: vi.fn(),
      error: null, // Include error property
      failedUrl: null,
      reset: vi.fn(),
    });

    render(<Composer session={mockSession} />);
    const postButton = screen.getByRole('button', { name: /Post/i });
    expect(postButton).toBeEnabled();
  });

  it('should call sendMessage with CREATE_POST on successful post', async () => {
    render(<Composer session={mockSession} />);
    const textarea = screen.getByPlaceholderText(
      "What's happening? Paste a link to attach a card."
    );
    fireEvent.change(textarea, { target: { value: 'Hello world' } });
    const postButton = screen.getByRole('button', { name: /Post/i });

    (chrome.runtime.sendMessage as any).mockImplementation(
      (_message: unknown, callback: unknown) => {
        (callback as (response: unknown) => void)({ ok: true });
      }
    );

    fireEvent.click(postButton);

    await waitFor(() => {
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'CREATE_POST', did: mockSession.did }),
        expect.any(Function)
      );
      expect(screen.getByText('Posted ✓')).toBeInTheDocument();
    });
  });

  const failWith = (error: string) =>
    mockUseOgFetch.mockReturnValue({
      ogData: null,
      isLoading: false,
      handlePaste: vi.fn(),
      error,
      failedUrl: 'https://example.com/story',
      reset: vi.fn(),
    });

  it('should say why the card failed', () => {
    failWith('Rate limit exceeded');
    render(<Composer session={mockSession} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Reason: Rate limit exceeded'
    );
  });

  it('should offer to open an article our server cannot read', () => {
    failWith('missing_tags');
    render(<Composer session={mockSession} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open the article' }));
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'https://example.com/story',
    });
  });

  it('should render CardPreview when ogData is present', () => {
    mockUseOgFetch.mockReturnValue({
      ogData: {
        title: 'Test Title',
        description: 'Test Description',
        imageUrl: 'https://example.com/image.png',
        url: 'https://example.com/article',
      },
      isLoading: false,
      handlePaste: vi.fn(),
      error: null, // Include error property
      failedUrl: null,
      reset: vi.fn(),
    });

    render(<Composer session={mockSession} />);
    expect(screen.getByText('Test Title')).toBeInTheDocument();
  });
});
