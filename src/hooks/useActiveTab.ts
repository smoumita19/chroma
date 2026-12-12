import { useEffect, useState } from 'react';
import { isRestricted, siteKey } from '../utils/site';

export interface ActiveTab {
  id: number | null;
  /** Null when CHROMA cannot run on this page. */
  site: string | null;
}

export function useActiveTab(): ActiveTab | null {
  const [tab, setTab] = useState<ActiveTab | null>(null);
  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([active]) => {
      setTab({ id: active?.id ?? null, site: isRestricted(active?.url) ? null : siteKey(active?.url) });
    });
  }, []);
  return tab;
}
