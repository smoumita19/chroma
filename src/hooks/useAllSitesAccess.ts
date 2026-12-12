import { useEffect, useState } from 'react';
import { ALL_ORIGINS } from '../utils/site';

/** Whether the user has allowed CHROMA on every website; null while checking. */
export function useAllSitesAccess(): boolean | null {
  const [granted, setGranted] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => void chrome.permissions.contains({ origins: ALL_ORIGINS }).then(setGranted);
    check();
    chrome.permissions.onAdded.addListener(check);
    chrome.permissions.onRemoved.addListener(check);
    return () => {
      chrome.permissions.onAdded.removeListener(check);
      chrome.permissions.onRemoved.removeListener(check);
    };
  }, []);
  return granted;
}
