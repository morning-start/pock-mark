import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { FakeBookmarkApi, leaf } from './helpers/fake-bookmarks';
import { parseSnapshot, syncOnce, type RemoteSnapshotStore, type SyncState } from '../src/lib/sync/sync';

function api(): FakeBookmarkApi {
  return new FakeBookmarkApi([
    { id: 'bar', parentId: '0', title: 'Bar', index: 0, children: [leaf('a', 'A', 'https://a.test')] },
  ]);
}

function memoryStore(initial: Snapshot | null = null) {
  let current = initial;
  let writes = 0;
  const store: RemoteSnapshotStore = {
    async read() {
      return current;
    },
    async write(snapshot) {
      writes += 1;
      current = snapshot;
    },
  };
  return { store, get: () => current, writes: () => writes };
}

async function snapshotOf(instance: FakeBookmarkApi): Promise<Snapshot> {
  const tree = await instance.getTree();
  const { toSnapshot } = await import('../src/lib/bookmarks/snapshot');
  return toSnapshot(tree);
}

describe('parseSnapshot', () => {
  it('accepts a well-formed snapshot', () => {
    const parsed = parseSnapshot(JSON.stringify({ takenAt: 1, roots: [{ id: 'a', title: 'A' }] }));
    expect(parsed.takenAt).toBe(1);
  });

  it('rejects broken JSON and wrong shapes', () => {
    expect(() => parseSnapshot('{oops')).toThrowError(/PARSE_FAILED/);
    expect(() => parseSnapshot('{"takenAt":1}')).toThrowError(/PARSE_FAILED/);
    expect(() => parseSnapshot('{"takenAt":"x","roots":[]}')).toThrowError(/PARSE_FAILED/);
  });
});

describe('syncOnce', () => {
  it('pushes when the server has no file yet', async () => {
    const local = api();
    const memory = memoryStore(null);
    const result = await syncOnce(local, memory.store, { base: null, lastSyncAt: null });
    expect(result.action).toBe('push');
    expect(memory.writes()).toBe(1);
    expect(memory.get()?.roots.map((n) => n.id)).toEqual(['bar']);
  });

  it('does nothing when neither side moved', async () => {
    const local = api();
    const base = await snapshotOf(local);
    const memory = memoryStore(base);
    const result = await syncOnce(local, memory.store, { base, lastSyncAt: 1 });
    expect(result.action).toBe('noop');
    expect(memory.writes()).toBe(0);
  });

  it('pulls remote changes into the local tree', async () => {
    const local = api();
    const base = await snapshotOf(local);
    const remote: Snapshot = {
      takenAt: 5,
      roots: [
        {
          id: 'bar',
          title: 'Bar',
          children: [
            { id: 'a', title: 'A', url: 'https://a.test' },
            { id: 'n1', title: 'New', url: 'https://new.test' },
          ],
        },
      ],
    };
    const memory = memoryStore(remote);
    const result = await syncOnce(local, memory.store, { base, lastSyncAt: 1 });

    expect(result.action).toBe('pull');
    expect(result.applied).toBe(1);
    expect(memory.writes()).toBe(0);
    const tree = await local.getTree();
    expect(tree[0]?.children?.[0]?.children?.map((n) => n.title)).toEqual(['A', 'New']);
  });

  it('pushes local changes', async () => {
    const local = api();
    const base = await snapshotOf(local);
    await local.create({ parentId: 'bar', title: 'Fresh', url: 'https://fresh.test' });
    const memory = memoryStore(base);
    const result = await syncOnce(local, memory.store, { base, lastSyncAt: 1 });
    expect(result.action).toBe('push');
    expect(memory.writes()).toBe(1);
    // roots[0] is the bookmark bar itself; its children are the bookmarks.
    expect(memory.get()?.roots[0]?.children?.some((n) => n.title === 'Fresh')).toBe(true);
  });

  it('sends both sides to the conflict box and writes nothing', async () => {
    const local = api();
    const base = await snapshotOf(local);
    await local.create({ parentId: 'bar', title: 'Local', url: 'https://local.test' });
    const remote: Snapshot = {
      takenAt: 9,
      roots: [
        {
          id: 'bar',
          title: 'Bar',
          children: [
            { id: 'a', title: 'A', url: 'https://a.test' },
            { id: 'r1', title: 'Remote', url: 'https://remote.test' },
          ],
        },
      ],
    };
    const memory = memoryStore(remote);
    const before = await local.getTree();

    const result = await syncOnce(local, memory.store, { base, lastSyncAt: 1 });
    expect(result.action).toBe('conflict');
    expect(result.localChanges.length).toBeGreaterThan(0);
    expect(result.remoteChanges.length).toBeGreaterThan(0);
    expect(result.conflict?.localChanges.length).toBe(result.localChanges.length);
    expect(memory.writes()).toBe(0);
    expect(await local.getTree()).toEqual(before);
  });

  it('refuses a first sync against a different existing file', async () => {
    const local = api();
    const remote: Snapshot = { takenAt: 2, roots: [{ id: 'other', title: 'Other', children: [] }] };
    const memory = memoryStore(remote);
    const result = await syncOnce(local, memory.store, { base: null, lastSyncAt: null });
    expect(result.action).toBe('conflict');
    expect(result.conflict).not.toBeNull();
    expect(memory.writes()).toBe(0);
  });

  it('accepts a first sync against an identical file', async () => {
    const local = api();
    const same = await snapshotOf(local);
    const memory = memoryStore(same);
    const result = await syncOnce(local, memory.store, { base: null, lastSyncAt: null });
    expect(result.action).toBe('noop');
    expect(result.nextState.base).not.toBeNull();
  });

  it('keeps the base at the last synced tree', async () => {
    const local = api();
    const memory = memoryStore(null);
    const first = await syncOnce(local, memory.store, { base: null, lastSyncAt: null });
    expect(first.nextState.base?.roots.map((n) => n.id)).toEqual(['bar']);
    const second = await syncOnce(local, memory.store, first.nextState);
    expect(second.action).toBe('noop');
  });
});
