import { useCallback, useEffect, useState } from 'react';
import { loadSettings, updateSettings, watchSettings } from '../storage/settings';
import type { Settings } from '../types/settings';

/** Live settings; null until the first read finishes. */
export function useSettings(): [Settings | null, (change: (s: Settings) => Settings) => Promise<void>] {
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    void loadSettings().then(setSettings);
    return watchSettings(setSettings);
  }, []);

  const update = useCallback(async (change: (s: Settings) => Settings) => {
    setSettings((current) => current && change(current));
    setSettings(await updateSettings(change));
  }, []);

  return [settings, update];
}
