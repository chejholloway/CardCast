import { useState, useEffect } from 'react';
import type { Theme } from '../../bskyAccount';

/** Who is signed in on bsky.app. The login token stays in the background. */
export interface Session {
  did: string;
  handle: string;
}

export const useSession = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [theme, setTheme] = useState<Theme>('dark');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'GET_ACCOUNT' }, (response) => {
      setSession(response?.data?.account ?? null);
      setTheme(response?.data?.theme ?? 'dark');
      setLoading(false);
    });
  }, []);

  return { session, theme, loading };
};
