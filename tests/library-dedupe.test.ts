import { describe, expect, it } from 'vitest';
import type { SnapshotNode } from '../src/lib/bookmarks/types';
import { findDuplicateGroups, planDedupe } from '../src/lib/library/dedupe';

const roots: SnapshotNode[] = [
  {
    id: 'bar',
    title: '书签栏',
    children: [
      { id: 'a1', title: 'A', url: 'https://a.test' },
      { id: 'b1', title: 'B', url: 'https://b.test' },
      { id: 'dev', title: '开发', children: [{ id: 'a2', title: 'A again', url: 'https://a.test/' }] },
    ],
  },
  { id: 'other', title: '其他书签', children: [{ id: 'a3', title: 'A third', url: 'HTTPS://A.test' }] },
];

describe('findDuplicateGroups', () => {
  it('groups by normalized url and ignores singles', () => {
    const groups = findDuplicateGroups(roots);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.url).toBe('https://a.test');
    expect(groups[0]?.nodes.map((node) => node.id)).toEqual(['a1', 'a2', 'a3']);
  });

  it('carries the folder trail for each copy', () => {
    const group = findDuplicateGroups(roots)[0];
    expect(group?.nodes[0]?.path).toBe('书签栏');
    expect(group?.nodes[1]?.path).toBe('书签栏 / 开发');
    expect(group?.nodes[2]?.path).toBe('其他书签');
  });

  it('returns nothing for a clean tree', () => {
    const clean: SnapshotNode[] = [{ id: 'x', title: 'X', url: 'https://x.test' }];
    expect(findDuplicateGroups(clean)).toEqual([]);
  });
});

describe('planDedupe', () => {
  it('keeps the first occurrence and removes the rest', () => {
    const plan = planDedupe(findDuplicateGroups(roots));
    expect(plan.removed).toBe(2);
    expect(plan.changes).toEqual([
      { kind: 'remove', id: 'a2' },
      { kind: 'remove', id: 'a3' },
    ]);
  });

  it('plans nothing when there are no duplicates', () => {
    expect(planDedupe([])).toEqual({ changes: [], removed: 0, groups: 0 });
  });
});
