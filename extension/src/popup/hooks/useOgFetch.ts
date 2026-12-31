import { useEffect, useRef, useState } from 'react';
import type { Card } from '../../readTab';

export const useOgFetch = () => {
  const [ogData, setOgData] = useState<Card | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  // Only the newest request may change the card, so a slow answer can't
  // replace a newer one or bring back a card the user cancelled.
  const latest = useRef(0);

  useEffect(() => {
    const request = ++latest.current;
    chrome.runtime.sendMessage({ type: 'READ_TAB' }, (response) => {
      if (request === latest.current && response?.data) {
        setOgData(response.data);
      }
    });
  }, []);

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData.getData('text');
    const urlMatch = text.match(/https?:\/\/[^\s]+/);

    if (urlMatch) {
      const url = urlMatch[0];
      const request = ++latest.current;
      setIsLoading(true);
      setError(null);
      setOgData(null);

      chrome.runtime.sendMessage({ type: 'FETCH_OG', url }, (response) => {
        if (request !== latest.current) return;
        setIsLoading(false);
        if (response.ok) {
          setOgData({ ...response.data, url });
        } else {
          setError(response.error);
          setFailedUrl(url);
        }
      });
    }
  };

  const reset = () => {
    latest.current++;
    setOgData(null);
    setError(null);
    setIsLoading(false);
  };

  return { ogData, isLoading, error, failedUrl, handlePaste, reset };
};
