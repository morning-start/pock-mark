import { describe, expect, it } from 'vitest';
import type { ParsedNode } from '../src/lib/import/netscape';
import { buildDraft, setSelected } from '../src/lib/import/draft';
import type { Change } from '../src/lib/bookmarks/types';
import { planImport } from '../src/lib/import/plan';

/** Only creates carry a title/index; keeps the union checks honest in assertions. */
const creates = (changes: Change[]) => changes.flatMap((c) => (c.kind === 'create' ? [c] : []));

const PARSED: ParsedNode[] = [
  {
    type: 'folder',
    title: 'Dev',
    children: [
      { type: 'bookmark', title: 'WXT', url: 'https://wxt.dev' },
      { type: 'bookmark', title: 'Svelte', url: 'https://svelte.dev' },
      {
        type: 'folder',
        title: 'Nested',
        children: [{ type: 'bookmark', title: 'TS', url: 'https://typescriptlang.org' }],
      },
    ],
  },
  { type: 'folder', title: 'Empty', children: [] },
  { type: 'bookmark', title: 'Loose', url: 'https://example.com' },
];

const draft = () => buildDraft(PARSED);

describe('planImport', () => {
  it('imports flat into the target folder', () => {
    const result = planImport(draft(), { targetFolderId: 'target', preserveStructure: false });
    expect(result.bookmarks).toBe(4);
    expect(result.folders).toBe(0);
    expect(result.changes.every((c) => c.kind === 'create' && c.parentId === 'target')).toBe(true);
  });

  it('rebuilds the folder structure when asked', () => {
    const result = planImport(draft(), { targetFolderId: 'target', preserveStructure: true });
    const creates = result.changes.filter((c) => c.kind === 'create');
    const folders = creates.filter((c) => c.url === undefined);
    expect(folders.map((c) => c.title)).toEqual(['Dev', 'Nested']);
    expect(result.folders).toBe(2);
    expect(result.bookmarks).toBe(4);

    const nested = creates.find((c) => c.title === 'Nested');
    const ts = creates.find((c) => c.title === 'TS');
    expect(ts?.parentId).toBe(nested?.tempId);
  });

  it('drops folders that would be empty', () => {
    const result = planImport(draft(), { targetFolderId: 'target', preserveStructure: true });
    expect(creates(result.changes).some((c) => c.title === 'Empty')).toBe(false);
  });

  it('imports only selected bookmarks', () => {
    const d = setSelected(draft(), 'n0-1', false);
    const result = planImport(d, { targetFolderId: 'target', preserveStructure: true });
    expect(result.bookmarks).toBe(3);
    expect(result.skipped).toBe(1);
    expect(creates(result.changes).some((c) => c.title === 'Svelte')).toBe(false);
  });

  it('drops a folder when every bookmark under it is deselected', () => {
    let d = draft();
    for (const id of ['n0-0', 'n0-1', 'n0-2-0']) d = setSelected(d, id, false);
    const result = planImport(d, { targetFolderId: 'target', preserveStructure: true });
    expect(creates(result.changes).some((c) => c.title === 'Dev')).toBe(false);
    expect(result.bookmarks).toBe(1);
  });

  it('produces unique temp ids', () => {
    const result = planImport(draft(), { targetFolderId: 'target', preserveStructure: true });
    const ids = creates(result.changes).map((c) => c.tempId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('applies indexes per parent, not globally', () => {
    const result = planImport(draft(), { targetFolderId: 'target', preserveStructure: true });
    const underTarget = creates(result.changes).filter((c) => c.parentId === 'target');
    expect(underTarget.map((c) => c.index)).toEqual([0, 1]);
  });

  it('imports nothing when nothing is selected', () => {
    const d = buildDraft(PARSED).map(function deselect(node): any {
      return node.kind === 'bookmark'
        ? { ...node, selected: false }
        : { ...node, children: node.children.map(deselect) };
    });
    const result = planImport(d, { targetFolderId: 'target', preserveStructure: true });
    expect(result.changes).toEqual([]);
    expect(result.bookmarks).toBe(0);
    expect(result.skipped).toBe(4);
  });
});
