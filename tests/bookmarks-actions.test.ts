import { describe, expect, it } from 'vitest';
import { ApplyFailedError } from '../src/lib/bookmarks/types';
import { applyChanges, InvalidChangesetError, normalizeChanges, undo } from '../src/lib/bookmarks/actions';
import { sameStructure, sameTree, toSnapshot } from '../src/lib/bookmarks/snapshot';
import { FakeBookmarkApi, leaf } from './helpers/fake-bookmarks';

function fixture(): FakeBookmarkApi {
  return new FakeBookmarkApi([
    {
      id: 'bar',
      parentId: '0',
      title: 'Bar',
      index: 0,
      children: [leaf('a', 'A', 'https://a.test', 0), leaf('b', 'B', 'https://b.test', 1)],
    },
    { id: 'other', parentId: '0', title: 'Other', index: 1, children: [] },
  ]);
}

async function snapshotOf(api: FakeBookmarkApi) {
  return toSnapshot(await api.getTree());
}

describe('applyChanges', () => {
  it('creates a folder and its child in one changeset', async () => {
    const api = fixture();
    const entry = await applyChanges(api, [
      { kind: 'create', tempId: 'f', parentId: 'bar', title: 'New folder', index: 0 },
      { kind: 'create', tempId: 'c', parentId: 'f', title: 'Child', url: 'https://c.test' },
    ]);

    const tree = await api.getTree();
    const bar = tree[0]?.children?.[0];
    expect(bar?.children?.[0]?.title).toBe('New folder');
    expect(bar?.children?.[0]?.children?.[0]?.title).toBe('Child');
    expect(entry.changes).toHaveLength(2);
    expect(entry.inverse.map((c) => c.kind)).toEqual(['remove', 'remove']);
  });

  it('removes a folder and records a rebuild of its whole subtree', async () => {
    const api = fixture();
    const entry = await applyChanges(api, [{ kind: 'remove', id: 'bar' }]);

    expect((await api.getTree())[0]?.children?.map((n) => n.id)).toEqual(['other']);
    const rebuild = entry.inverse.filter((c) => c.kind === 'create');
    expect(rebuild).toHaveLength(3);
    expect(rebuild[0]).toMatchObject({ title: 'Bar', parentId: '0' });
  });

  it('restores a removed subtree through undo', async () => {
    const api = fixture();
    const before = await snapshotOf(api);
    const entry = await applyChanges(api, [{ kind: 'remove', id: 'bar' }]);
    await undo(api, entry);
    const after = await snapshotOf(api);
    // Ids cannot be reused (browser.bookmarks.create always mints new ones), so
    // undo is judged on structure, titles, urls and order.
    expect(sameStructure(after, before)).toBe(true);
    expect(sameTree(after, before)).toBe(false);
  });

  it('moves a bookmark and remembers where it came from', async () => {
    const api = fixture();
    const entry = await applyChanges(api, [{ kind: 'move', id: 'a', parentId: 'other', index: 0 }]);
    expect((await api.getTree())[0]?.children?.[1]?.children?.[0]?.id).toBe('a');
    expect(entry.inverse[0]).toMatchObject({ kind: 'move', id: 'a', parentId: 'bar', index: 0 });
  });

  it('renames and can put the old title back', async () => {
    const api = fixture();
    const entry = await applyChanges(api, [{ kind: 'update', id: 'a', title: 'Renamed' }]);
    expect((await api.getTree())[0]?.children?.[0]?.children?.[0]?.title).toBe('Renamed');
    expect(entry.inverse[0]).toMatchObject({ kind: 'update', id: 'a', title: 'A' });
  });

  it('rolls back every applied step when one fails', async () => {
    const api = fixture();
    const before = await snapshotOf(api);
    // getTree is call #1; fail on the real write #2 (the second create).
    const originalCreate = api.create.bind(api);
    let creates = 0;
    api.create = async (args) => {
      creates += 1;
      if (creates === 2) throw new Error('disk full');
      return originalCreate(args);
    };

    await expect(
      applyChanges(api, [
        { kind: 'create', tempId: 'x', parentId: 'other', title: 'X' },
        { kind: 'create', tempId: 'y', parentId: 'other', title: 'Y' },
      ]),
    ).rejects.toBeInstanceOf(ApplyFailedError);

    expect((await api.getTree())[0]?.children?.[1]?.children ?? []).toEqual([]);
    expect(sameTree(await snapshotOf(api), before)).toBe(true);
  });

  it('writes nothing when the changeset is invalid', async () => {
    const api = fixture();
    await expect(
      applyChanges(api, [{ kind: 'move', id: 'a', parentId: 'nowhere' }]),
    ).rejects.toBeInstanceOf(InvalidChangesetError);
    expect(api.writeCount).toBe(0);
  });

  it('rejects an update that changes nothing', async () => {
    const api = fixture();
    await expect(applyChanges(api, [{ kind: 'update', id: 'a' }])).rejects.toBeInstanceOf(
      InvalidChangesetError,
    );
  });

  it('skips creates that are removed in the same changeset', async () => {
    const api = fixture();
    const entry = await applyChanges(api, [
      { kind: 'create', tempId: 'tmp', parentId: 'other', title: 'Temp' },
      { kind: 'remove', id: 'tmp' },
    ]);
    expect(entry.changes).toEqual([]);
    expect(api.writeCount).toBe(0);
  });
});

describe('normalizeChanges', () => {
  it('keeps only the last update for a node', () => {
    expect(
      normalizeChanges([
        { kind: 'update', id: 'a', title: 'one' },
        { kind: 'update', id: 'a', title: 'two' },
      ]),
    ).toEqual([{ kind: 'update', id: 'a', title: 'two' }]);
  });

  it('leaves an ordinary changeset untouched', () => {
    const changes = [
      { kind: 'remove' as const, id: 'b' },
      { kind: 'create' as const, tempId: 'z', parentId: 'bar', title: 'Z' },
    ];
    expect(normalizeChanges(changes)).toEqual(changes);
  });
});
