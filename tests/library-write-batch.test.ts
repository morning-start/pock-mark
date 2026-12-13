import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The library serializes its whole tree on write, so one `applyChanges` of N
 * items must not turn into N serializations (it was 62 s at 3000 bookmarks).
 * `flushLibrary()` is what makes durability happen once, before the reply.
 */

const storage = new Map<string, unknown>();
let writes = 0;

function installBrowser() {
  const local = {
    async get(key: string) {
      return { [key]: storage.get(key) };
    },
    async set(values: Record<string, unknown>) {
      writes += 1;
      for (const [key, value] of Object.entries(values)) storage.set(key, value);
    },
  };
  (globalThis as unknown as { browser: unknown }).browser = { storage: { local } };
}

beforeEach(() => {
  storage.clear();
  writes = 0;
  installBrowser();
  vi.resetModules();
});

describe('library write coalescing', () => {
  it('serializes once for many creates', async () => {
    const store = await import('../src/lib/library/store');
    const api = store.createLibraryApi();
    for (let i = 0; i < 200; i += 1) {
      await api.create({ parentId: 'lib-bar', title: 'B' + i, url: 'https://b.test/' + i });
    }
    expect(writes).toBeLessThanOrEqual(2);
    await store.flushLibrary();
    expect(writes).toBe(1);
  });

  it('keeps the data visible before the flush reaches storage', async () => {
    const store = await import('../src/lib/library/store');
    const api = store.createLibraryApi();
    await api.create({ parentId: 'lib-bar', title: 'Only', url: 'https://only.test' });
    const tree = await api.getTree();
    expect(JSON.stringify(tree)).toContain('only.test');
    expect(writes).toBe(0);
    await store.flushLibrary();
    expect(JSON.stringify(storage.get('library'))).toContain('only.test');
  });
});
