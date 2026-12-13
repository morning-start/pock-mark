import { describe, expect, it } from 'vitest';
import type { Change } from '../src/lib/bookmarks/types';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { filterPlanChanges, planBrowserImport } from '../src/lib/library/import-browser';

const library: Snapshot = {
  takenAt: 0,
  rootId: 'lib-root',
  roots: [{ id: 'lib-bar', title: '书签栏', children: [] }],
};

const browser: Snapshot = {
  takenAt: 0,
  roots: [
    {
      id: '1',
      title: '书签栏',
      children: [
        { id: 'b1', title: 'A', url: 'https://a.test' },
        { id: 'f1', title: 'Dev', children: [{ id: 'b2', title: 'B', url: 'https://b.test' }] },
      ],
    },
  ],
};

const plan = planBrowserImport(library, browser);
const folder = plan.changes.find((c): c is Extract<Change, { kind: 'create' }> => c.kind === 'create' && !c.url);
const bookmarkA = plan.changes.find((c): c is Extract<Change, { kind: 'create' }> => c.kind === 'create' && c.url === 'https://a.test');

describe('filterPlanChanges', () => {
  it('keeps only what was ticked', () => {
    const kept = filterPlanChanges(plan.changes, new Set([bookmarkA!.tempId]));
    expect(kept.map((c) => (c.kind === 'create' ? c.title : c.id))).toEqual(['A']);
  });

  it('drops a bookmark whose folder was not ticked', () => {
    const kept = filterPlanChanges(plan.changes, new Set([bookmarkA!.tempId]));
    const titles = kept.map((c) => (c.kind === 'create' ? c.title : ''));
    expect(titles).not.toContain('B');
  });

  it('keeps the whole subtree when the folder is ticked', () => {
    const kept = filterPlanChanges(
      plan.changes,
      new Set([
        folder!.tempId,
        ...plan.changes
          .filter((c): c is Extract<Change, { kind: 'create' }> => c.kind === 'create' && c.url !== undefined)
          .map((c) => c.tempId),
      ]),
    );
    const titles = kept.map((c) => (c.kind === 'create' ? c.title : ''));
    expect(titles).toEqual(['A', 'Dev', 'B']);
  });

  it('ticking nothing applies nothing', () => {
    expect(filterPlanChanges(plan.changes, new Set())).toEqual([]);
  });
});