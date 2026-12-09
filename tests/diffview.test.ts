import { describe, expect, it } from 'vitest';
import type { Change, Snapshot } from '../src/lib/bookmarks/types';
import { diffRows, diffStats } from '../src/lib/sync/diffview';

const SNAP: Snapshot = {
  takenAt: 1,
  roots: [
    {
      id: 'bar',
      title: '书签栏',
      children: [
        { id: 'dev', title: '开发', children: [{ id: 'book', title: 'a', url: 'https://a.test' }] },
        { id: 'other', title: '工具链', children: [] },
      ],
    },
  ],
};

describe('diffRows', () => {
  it('maps create to green add and resolves its full folder path', () => {
    const rows = diffRows(
      [{ kind: 'create', tempId: 't', parentId: 'dev', title: 'Deno', url: 'https://deno.land' } as Change],
      () => null,
      SNAP,
    );
    expect(rows[0]?.kind).toBe('add');
    expect(rows[0]?.path).toBe('书签栏 / 开发');
    expect(rows[0]?.label).toBe('Deno');
    expect(rows[0]?.url).toBe('https://deno.land');
  });

  it('resolves the full path for a remove and fromPath for a move', () => {
    const rows = diffRows(
      [
        { kind: 'remove', id: 'book' } as Change,
        { kind: 'move', id: 'book', parentId: 'other', fromParentId: 'dev' } as Change,
      ],
      () => null,
      SNAP,
    );
    expect(rows[0]?.path).toBe('书签栏 / 开发');
    expect(rows[1]?.path).toBe('书签栏 / 工具链');
    expect(rows[1]?.fromPath).toBe('书签栏 / 开发');
  });

  it('uses the node title from the snapshot for a move and a remove', () => {
    const rows = diffRows(
      [
        { kind: 'move', id: 'book', parentId: 'other', fromParentId: 'dev' } as Change,
        { kind: 'remove', id: 'book' } as Change,
      ],
      () => null,
      SNAP,
    );
    expect(rows[0]?.label).toBe('a');
    expect(rows[1]?.label).toBe('a');
  });

  it('keeps the url on an update and drops it on a remove', () => {
    const rows = diffRows([
      { kind: 'update', id: 'node1', title: 'Renamed', url: 'https://x.test/' } as Change,
      { kind: 'remove', id: 'abc123' } as Change,
    ]);
    expect(rows[0]?.url).toBe('https://x.test/');
    expect(rows[1]?.url).toBeUndefined();
  });

  it('maps remove to red del and move/update to yellow mod', () => {
    const rows = diffRows([
      { kind: 'remove', id: 'abc123456' } as Change,
      { kind: 'move', id: 'def654321', parentId: 'p' } as Change,
      { kind: 'update', id: 'ghi987654', title: 'Renamed' } as Change,
    ]);
    expect(rows.map((row) => row.kind)).toEqual(['del', 'mod', 'mod']);
  });

  it('keys two changes on the same node identically', () => {
    const a = diffRows([{ kind: 'update', id: 'node1', title: 'X' } as Change]);
    const b = diffRows([{ kind: 'update', id: 'node1', title: 'Y' } as Change]);
    expect(a[0]?.key).toBe(b[0]?.key);
  });

  it('keeps the underlying change on the row', () => {
    const change = { kind: 'create', tempId: 't', parentId: 'p', title: 'A' } as Change;
    expect(diffRows([change])[0]?.change).toBe(change);
  });
});

describe('diffStats', () => {
  it('counts by kind', () => {
    const rows = diffRows([
      { kind: 'create', tempId: 'a', parentId: '', title: 'A' } as Change,
      { kind: 'create', tempId: 'b', parentId: '', title: 'B' } as Change,
      { kind: 'remove', id: 'c1' } as Change,
      { kind: 'update', id: 'd1', title: 'D' } as Change,
    ]);
    expect(diffStats(rows)).toEqual({ add: 2, mod: 1, del: 1 });
  });
});