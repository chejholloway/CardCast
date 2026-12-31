/// <reference types="chrome" />

import { fireEvent, render, screen } from '@testing-library/react';
import { SignInPrompt } from './SignInPrompt';

describe('SignInPrompt', () => {
  it('never asks for a password', () => {
    const { container } = render(<SignInPrompt />);
    expect(container.querySelector('input')).toBeNull();
    expect(container).not.toHaveTextContent(/password/i);
  });

  it('opens Bluesky so the user can sign in there', () => {
    render(<SignInPrompt />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Bluesky' }));
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'https://bsky.app/',
    });
  });
});
