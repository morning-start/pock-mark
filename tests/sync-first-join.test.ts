import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { FakeBookmarkApi, leaf } from './helpers/fake-bookmarks';
import { syncOnce, type RemoteSnapshotStore } from '../src/lib/sync/sync';

function emptyDevice(): FakeBookmarkApi {
  return new FakeBookmarkApi([{ id: 'bar', parentId: '0', title: 'Bar', index: 0, children: [] }]);
}

function store(initial: Snapshot | null) {
  let current = initial;
  const instance: RemoteSnapshotStore = {
    async read() {
      return current;
    },
    async write(snapshot) {
      current = snapshot;
    },
  };
  return { instance, get: () => current };
}

const remote: Snapshot = {
  takenAt: 10,
  roots: [
    {
      id: 'bar',
      title: '书签栏',
      children: [
        { id: 'r1', title: 'Svelte Docs', url: 'https://svelte.dev/docs' },
        { id: 'r2', title: 'Dev', children: [{ id: 'r3', title: 'Deno', url: 'https://deno.land' }] },
      ],
    },
  ],
};

describe('first sync against an existing remote file', () => {
  it('adopts the remote when this device has no bookmarks', async () => {
    const local = emptyDevice();
    const memory = store(remote);
    const result = await syncOnce(local, memory.instance, { base: null, lastSyncAt: null });
    expect(result.action).toBe('pull');
    expect(result.applied).toBe(3);
    const after = await local.getTree();
    const titles = JSON.stringify(after);
    expect(titles).toContain('Svelte Docs');
    expect(titles).toContain('Deno');
    expect(result.nextState.base).not.toBeNull();
  });

  it('is a noop when both sides already match', async () => {
    const local = emptyDevice();
    const mine = await import('../src/lib/bookmarks/snapshot').then(async (module) =>
      module.toSnapshot(await local.getTree()),
    );
    const memory = store(mine);
    const result = await syncOnce(local, memory.instance, { base: null, lastSyncAt: null });
    expect(result.action).toBe('noop');
  });

  it('shows real remote rows instead of an empty conflict box', async () => {
    const local = new FakeBookmarkApi([
      { id: 'bar', parentId: '0', title: 'Bar', index: 0, children: [leaf('mine', 'Mine', 'https://mine.test')] },
    ]);
    const memory = store(remote);
    const result = await syncOnce(local, memory.instance, { base: null, lastSyncAt: null });
    expect(result.action).toBe('conflict');
    expect(result.conflict?.remoteChanges.length).toBeGreaterThan(0);
  });
});
