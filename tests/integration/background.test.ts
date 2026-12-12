import { beforeEach, describe, expect, it, vi } from 'vitest';

/** In-memory stand-in for the parts of the Chrome API the worker and storage use. */
function fakeChrome() {
  const event = () => {
    const listeners: ((...args: never[]) => unknown)[] = [];
    return { addListener: (fn: never) => listeners.push(fn), removeListener: () => {}, listeners };
  };
  const data: Record<string, unknown> = {};
  let origins: string[] = [];
  let scripts: { id: string; matches: string[] }[] = [];
  const fake = {
    storage: {
      onChanged: event(),
      local: {
        get: async (key: string) => ({ [key]: structuredClone(data[key]) }),
        set: async (values: object) => void Object.assign(data, structuredClone(values)),
      },
    },
    permissions: { getAll: async () => ({ origins }), onAdded: event(), onRemoved: event() },
    runtime: {
      id: 'chroma', onInstalled: event(), onStartup: event(), onMessage: event(),
      getURL: (p: string) => `chrome-extension://chroma/${p}`,
    },
    scripting: {
      getRegisteredContentScripts: async () => scripts,
      registerContentScripts: vi.fn(async (s: typeof scripts) => void (scripts = s)),
      updateContentScripts: vi.fn(async (s: typeof scripts) => void (scripts = s)),
      unregisterContentScripts: vi.fn(async () => void (scripts = [])),
      executeScript: vi.fn(async () => []),
    },
    tabs: {
      query: vi.fn(async () => [{ id: 1 }, { id: 2 }]),
      sendMessage: vi.fn(async (id: number) => {
        if (id === 1) return true;
        throw new Error('no receiver');
      }),
    },
  };
  return { fake, grant: (o: string[]) => void (origins = o), scripts: () => scripts };
}

let env: ReturnType<typeof fakeChrome>;

beforeEach(() => {
  vi.resetModules();
  env = fakeChrome();
  vi.stubGlobal('chrome', env.fake);
  let tail: Promise<unknown> = Promise.resolve();
  vi.stubGlobal('navigator', {
    locks: { request: (_n: string, fn: () => unknown) => (tail = tail.then(fn)) },
  });
});

describe('content script registration', () => {
  it('follows granted origins, ignoring non-web ones', async () => {
    const { syncRegistration } = await import('../../src/background/contentScripts');
    await syncRegistration();
    expect(env.fake.scripting.registerContentScripts).not.toHaveBeenCalled();

    env.grant(['https://a.com/*', 'chrome://favicon/*']);
    await syncRegistration();
    expect(env.scripts()[0]).toMatchObject({ matches: ['https://a.com/*'], runAt: 'document_start', allFrames: true });

    env.grant(['https://a.com/*', 'https://b.com/*']);
    await syncRegistration();
    expect(env.fake.scripting.updateContentScripts).toHaveBeenCalledOnce();

    env.grant([]);
    await syncRegistration();
    expect(env.scripts()).toEqual([]);
  });

  it('injects only where CHROMA is not already running', async () => {
    const { ensureRunningIn } = await import('../../src/background/contentScripts');
    await ensureRunningIn(['https://a.com/*']);
    expect(env.fake.scripting.executeScript).toHaveBeenCalledOnce();
    expect(env.fake.scripting.executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 2, allFrames: true } }),
    );
  });
});

describe('messages', () => {
  const send = async (message: unknown, sender: object) => {
    await import('../../src/background/index');
    const listener = env.fake.runtime.onMessage.listeners[0]! as unknown as (
      m: unknown, s: object, r: (v: unknown) => void,
    ) => boolean;
    return new Promise((resolve) => {
      if (!listener(message, sender, resolve)) resolve('ignored');
    });
  };
  const popup = { id: 'chroma', url: 'chrome-extension://chroma/popup.html' };

  it('answers the popup and reports pages Chrome refuses', async () => {
    expect(await send({ type: 'chroma:ensure-tab', tabId: 2 }, popup)).toEqual({ ok: true });
    env.fake.scripting.executeScript.mockRejectedValueOnce(new Error('Cannot access'));
    expect(await send({ type: 'chroma:ensure-tab', tabId: 2 }, popup)).toEqual({ ok: false, reason: 'Cannot access' });
  });

  it('ignores content scripts and malformed messages', async () => {
    expect(await send({ type: 'chroma:ensure-tab', tabId: 2 }, { id: 'chroma', url: 'https://evil.com' })).toBe('ignored');
    expect(await send({ type: 'chroma:ensure-tab', tabId: 'x' }, popup)).toBe('ignored');
    expect(await send(null, popup)).toBe('ignored');
  });
});

describe('element editor messages', () => {
  const send = async (message: unknown, sender: object) => {
    await import('../../src/background/index');
    const listener = env.fake.runtime.onMessage.listeners[0]! as unknown as (
      m: unknown, s: object, r: (v: unknown) => void,
    ) => boolean;
    return new Promise((resolve) => {
      if (!listener(message, sender, resolve)) resolve('ignored');
    });
  };
  const rules = [{ selector: 'h1', label: 'Heading', text: '#ff0000' }];
  const save = { type: 'chroma:save-edits', rules: [...rules, { selector: '}', text: '#fff' }], site: 'bank.com' };

  it('opens the editor for the popup only', async () => {
    const popup = { id: 'chroma', url: 'chrome-extension://chroma/popup.html' };
    expect(await send({ type: 'chroma:edit-tab', tabId: 1 }, popup)).toEqual({ ok: true });
    expect(env.fake.scripting.executeScript).toHaveBeenCalledWith({ target: { tabId: 1 }, files: ['editor.js'] });
    expect(await send({ type: 'chroma:edit-tab', tabId: 1 }, { id: 'chroma', url: 'https://a.com', frameId: 0 })).toBe('ignored');
  });

  it('saves clean rules for the site the message came from, whatever it claims', async () => {
    expect(await send(save, { id: 'chroma', url: 'https://www.a.com/x', frameId: 0 })).toEqual({ ok: true });
    const { loadSettings } = await import('../../src/storage/settings');
    expect((await loadSettings()).edits).toEqual({ 'a.com': { enabled: true, rules } });
  });

  it('ignores frames and other extensions', async () => {
    expect(await send(save, { id: 'chroma', url: 'https://a.com', frameId: 3 })).toBe('ignored');
    expect(await send(save, { id: 'other', url: 'https://a.com', frameId: 0 })).toBe('ignored');
  });
});

describe('settings storage', () => {
  it('does not lose simultaneous updates', async () => {
    const { loadSettings, updateSettings, withTheme } = await import('../../src/storage/settings');
    await Promise.all(
      ['a.com', 'b.com', 'c.com'].map((site) => updateSettings((s) => withTheme(s, 'site', site, 'rose'))),
    );
    expect(Object.keys((await loadSettings()).sites)).toEqual(['a.com', 'b.com', 'c.com']);
  });
});
