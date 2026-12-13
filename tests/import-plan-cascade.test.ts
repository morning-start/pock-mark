import { describe, expect, it } from 'vitest';
import type { DraftNode } from '../src/lib/import/draft';
import { planImport } from '../src/lib/import/plan';

/**
 * The invariant both merge paths share: no change may point at a parent that
 * the plan does not create or that the target folder does not already provide.
 * `filterPlanChanges` (browser diff) states it one way; this file states it for
 * the file importer, so the two cannot drift apart silently.
 */

function folder(id: string, title: string, children: DraftNode[], selected = true): DraftNode {
  return { id, kind: 'folder', title, parentId: null, depth: 0, selected, children };
}

function bookmark(id: string, title: string, url: string, selected = true): DraftNode {
  return { id, kind: 'bookmark', title, url, parentId: null, depth: 1, selected, children: [] };
}

function assertParentsExist(changes: { kind: string; parentId?: string; tempId?: string }[], target: string): void {
  const known = new Set([target]);
  for (const change of changes) {
    if (change.kind !== 'create' || !change.parentId) continue;
    expect(known.has(change.parentId)).toBe(true);
    if (change.tempId) known.add(change.tempId);
  }
}

describe('planImport cascade', () => {
  it('drops a folder whose bookmarks are all unselected (no empty shells)', () => {
    const draft = [folder('f1', 'Dev', [bookmark('b1', 'A', 'https://a.test', false)])];
    const plan = planImport(draft, { targetFolderId: 'bar', preserveStructure: true });
    expect(plan.changes).toEqual([]);
    expect(plan.folders).toBe(0);
    expect(plan.skipped).toBe(1);
  });

  it('keeps the folder when only some of its bookmarks are ticked', () => {
    const draft = [
      folder('f1', 'Dev', [
        bookmark('b1', 'A', 'https://a.test'),
        bookmark('b2', 'B', 'https://b.test', false),
      ]),
    ];
    const plan = planImport(draft, { targetFolderId: 'bar', preserveStructure: true });
    const titles = plan.changes.map((c) => (c.kind === 'create' ? c.title : ''));
    expect(titles).toEqual(['Dev', 'A']);
    expect(plan.bookmarks).toBe(1);
    expect(plan.skipped).toBe(1);
  });

  it('never emits a child before its parent folder, at any depth', () => {
    const draft = [
      folder('f1', 'Dev', [folder('f2', 'Frontend', [bookmark('b1', 'A', 'https://a.test')])]),
    ];
    const plan = planImport(draft, { targetFolderId: 'bar', preserveStructure: true });
    assertParentsExist(plan.changes, 'bar');
    const order = plan.changes.map((c) => (c.kind === 'create' ? c.title : ''));
    expect(order).toEqual(['Dev', 'Frontend', 'A']);
  });

  it('flattens into the target when structure is off, still with valid parents', () => {
    const draft = [folder('f1', 'Dev', [bookmark('b1', 'A', 'https://a.test')])];
    const plan = planImport(draft, { targetFolderId: 'bar', preserveStructure: false });
    assertParentsExist(plan.changes, 'bar');
    expect(plan.changes.every((c) => c.kind === 'create' && c.parentId === 'bar')).toBe(true);
    expect(plan.folders).toBe(0);
  });
});