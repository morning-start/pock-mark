import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { FakeBookmarkApi, leaf } from './helpers/fake-bookmarks';
import { resolveConflict, type RemoteSnapshotStore } from '../src/lib/sync/sync';
import { toSnapshot } from '../src/lib/bookmarks/snapshot';

function api() {
  return new FakeBookmarkApi([
    { id: 'bar', parentId: '0', title: 'Bar', index: 0, children: [leaf('a', 'A', 'https://a.test')] },
  ]);
}

const REMOTE: Snapshot = {
  takenAt: 3,
  roots: [
    {
      id: 'bar',
      title: 'Bar',
      children: [
        { id: 'a', title: 'A', url: 'https://a.test' },
        { id: 'r1', title: 'Remote only', url: 'https://remote.test' },
      ],
    },
  ],
};

function memoryStore(initial: Snapshot | null) {
  let current = initial;
  const store: RemoteSnapshotStore = {
    async read() { return current; },
    async write(snapshot) { current = snapshot; },
  };
  return { store, get: () => current };
}

describe('resolveConflict', () => {
  it('keeps local: the server copy becomes what this browser has', async () => {
    const local = api();
    await local.create({ parentId: 'bar', title: 'Local only', url: 'https://local.test' });
    const memory = memoryStore(REMOTE);

    const result = await resolveConflict(local, memory.store, 'local');
    expect(result.action).toBe('push');
    const uploaded = memory.get()?.roots[0]?.children?.map((n) => n.title) ?? [];
    expect(uploaded).toContain('Local only');
    expect(uploaded).not.toContain('Remote only');
  });

  it('keeps remote: the local tree receives the server version', async () => {
    const local = api();
    await local.create({ parentId: 'bar', title: 'Local only', url: 'https://local.test' });
    const memory = memoryStore(REMOTE);

    const result = await resolveConflict(local, memory.store, 'remote');
    expect(result.action).toBe('pull');
    expect(result.applied).toBeGreaterThan(0);

    const tree = await local.getTree();
    const titles = tree[0]?.children?.[0]?.children?.map((n) => n.title) ?? [];
    expect(titles).toContain('Remote only');
    expect(titles).not.toContain('Local only');
  });

  it('falls back to a push when the server file disappeared', async () => {
    const local = api();
    const memory = memoryStore(null);
    const result = await resolveConflict(local, memory.store, 'remote');
    expect(result.action).toBe('push');
    expect(memory.get()).not.toBeNull();
  });

  it('rounds trips through the real local tree', async () => {
    const local = api();
    const memory = memoryStore(REMOTE);
    await resolveConflict(local, memory.store, 'remote');
    const after = toSnapshot(await local.getTree());
    expect(after.roots[0]?.children?.map((n) => n.title)).toEqual(['A', 'Remote only']);
  });
});
