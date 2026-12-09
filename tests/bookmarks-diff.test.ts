import { describe, expect, it } from 'vitest';
import type { Snapshot, SnapshotNode } from '../src/lib/bookmarks/types';
import { diffSnapshots } from '../src/lib/bookmarks/diff';

function snap(roots: SnapshotNode[], takenAt = 0): Snapshot {
  return { takenAt, roots };
}

function bookmark(id: string, title: string, url = `https://${id}.test`, index?: number): SnapshotNode {
  return { id, title, url, ...(index === undefined ? {} : { index }) };
}

const BASE = snap([
  {
    id: 'bar',
    title: 'Bar',
    index: 0,
    children: [bookmark('a', 'A', 'https://a.test', 0), bookmark('b', 'B', 'https://b.test', 1)],
  },
  { id: 'other', title: 'Other', index: 1, children: [bookmark('c', 'C', 'https://c.test', 0)] },
]);

describe('diffSnapshots', () => {
  it('returns an empty changeset for identical snapshots', () => {
    expect(diffSnapshots(BASE, snap(BASE.roots)).changes).toEqual([]);
  });

  it('creates a bookmark in the right folder', () => {
    const target = snap([
      {
        ...BASE.roots[0]!,
        children: [...BASE.roots[0]!.children!, bookmark('d', 'D', 'https://d.test', 2)],
      },
      BASE.roots[1]!,
    ]);
    expect(diffSnapshots(BASE, target).changes).toEqual([
      { kind: 'create', tempId: 'd', parentId: 'bar', title: 'D', url: 'https://d.test', index: 2 },
    ]);
  });

  it('creates a folder before its children and points them at the temp id', () => {
    const folder: SnapshotNode = {
      id: 'new',
      title: 'New',
      index: 0,
      children: [bookmark('n1', 'N1', 'https://n1.test', 0), bookmark('n2', 'N2', 'https://n2.test', 1)],
    };
    const target = snap([{ ...BASE.roots[0]!, children: [folder, ...BASE.roots[0]!.children!] }, BASE.roots[1]!]);
    const kinds = diffSnapshots(BASE, target).changes;
    expect(kinds.map((c) => `${c.kind}:${c.kind === 'create' ? c.tempId : ''}`)).toEqual([
      'create:new',
      'create:n1',
      'create:n2',
    ]);
    expect(kinds[1]).toMatchObject({ parentId: 'new' });
  });

  it('removes a folder once, without listing its descendants', () => {
    const target = snap([BASE.roots[0]!]);
    expect(diffSnapshots(BASE, target).changes).toEqual([{ kind: 'remove', id: 'other' }]);
  });

  it('removes a bookmark', () => {
    const target = snap([
      { ...BASE.roots[0]!, children: [BASE.roots[0]!.children![0]!] },
      BASE.roots[1]!,
    ]);
    expect(diffSnapshots(BASE, target).changes).toEqual([{ kind: 'remove', id: 'b' }]);
  });

  it('moves a bookmark between folders', () => {
    const target = snap([
      { ...BASE.roots[0]!, children: [BASE.roots[0]!.children![0]!] },
      { ...BASE.roots[1]!, children: [...BASE.roots[1]!.children!, { ...bookmark('b', 'B', 'https://b.test'), index: 1 }] },
    ]);
    expect(diffSnapshots(BASE, target).changes).toEqual([{ kind: 'move', id: 'b', parentId: 'other', fromParentId: 'bar', index: 1 }]);
  });

  it('renames without emitting a move', () => {
    const target = snap([
      { ...BASE.roots[0]!, children: [{ ...BASE.roots[0]!.children![0]!, title: 'Renamed' }, BASE.roots[0]!.children![1]!] },
      BASE.roots[1]!,
    ]);
    expect(diffSnapshots(BASE, target).changes).toEqual([{ kind: 'update', id: 'a', title: 'Renamed' }]);
  });

  it('treats a url change as remove + create (url is the identity)', () => {
    const target = snap([
      { ...BASE.roots[0]!, children: [{ ...BASE.roots[0]!.children![0]!, url: 'https://new.test' }, BASE.roots[0]!.children![1]!] },
      BASE.roots[1]!,
    ]);
    expect(diffSnapshots(BASE, target).changes).toEqual([
      { kind: 'remove', id: 'a' },
      { kind: 'create', tempId: 'a', parentId: 'bar', title: 'A', url: 'https://new.test', index: 0 },
    ]);
  });

  it('treats a changed title as an update (same url = same bookmark)', () => {
    const target = snap([
      { ...BASE.roots[0]!, children: [{ ...BASE.roots[0]!.children![0]!, title: 'Renamed A' }, BASE.roots[0]!.children![1]!] },
      BASE.roots[1]!,
    ]);
    expect(diffSnapshots(BASE, target).changes).toEqual([{ kind: 'update', id: 'a', title: 'Renamed A' }]);
  });

  it('treats the same url under a different id as the same bookmark (no remove+create)', () => {
    // both snapshots carry https://a.test but with different node ids — same bookmark
    const target = snap([
      { ...BASE.roots[0]!, children: [{ ...BASE.roots[0]!.children![0]!, id: 'other-id-a' }, BASE.roots[0]!.children![1]!] },
      BASE.roots[1]!,
    ]);
    expect(diffSnapshots(BASE, target).changes).toEqual([]);
  });

  it('reorders two siblings with a single move, not one per sibling', () => {
    const target = snap([
      {
        ...BASE.roots[0]!,
        children: [
          { ...BASE.roots[0]!.children![1]!, index: 0 },
          { ...BASE.roots[0]!.children![0]!, index: 1 },
        ],
      },
      BASE.roots[1]!,
    ]);
    const changes = diffSnapshots(BASE, target).changes;
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ kind: 'move', id: 'b', parentId: 'bar' });
  });

  it('does not spray moves when one bookmark is inserted in the middle', () => {
    const target = snap([
      {
        ...BASE.roots[0]!,
        children: [BASE.roots[0]!.children![0]!, bookmark('mid', 'Mid', 'https://mid.test', 1), { ...BASE.roots[0]!.children![1]!, index: 2 }],
      },
      BASE.roots[1]!,
    ]);
    const changes = diffSnapshots(BASE, target).changes;
    expect(changes.filter((c) => c.kind === 'move')).toEqual([]);
    expect(changes).toHaveLength(1);
  });

  it('builds a changeset from an empty tree', () => {
    const changes = diffSnapshots(snap([]), BASE).changes;
    expect(changes.filter((c) => c.kind === 'create')).toHaveLength(5);
  });
});