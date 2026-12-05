import { describe, expect, it } from 'vitest';
import type { ParsedNode } from '../src/lib/import/netscape';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { buildDraft, bookmarksOf } from '../src/lib/import/draft';
import { deselectConflicts, detectConflicts, summarizeConflicts } from '../src/lib/import/conflicts';

const SNAPSHOT: Snapshot = {
  takenAt: 0,
  roots: [
    {
      id: 'bar',
      title: 'Bookmarks bar',
      children: [
        {
          id: 'dev',
          title: 'Dev',
          children: [
            { id: 'e1', title: 'WXT', url: 'https://wxt.dev' },
            { id: 'e2', title: 'Svelte', url: 'https://svelte.dev' },
          ],
        },
        { id: 'e3', title: 'Example', url: 'https://example.com' },
      ],
    },
  ],
};

const PARSED: ParsedNode[] = [
  {
    type: 'folder',
    title: 'Dev',
    children: [
      { type: 'bookmark', title: 'WXT', url: 'https://wxt.dev' },
      { type: 'bookmark', title: 'Svelte Docs', url: 'https://svelte.dev' },
      { type: 'bookmark', title: 'Fresh', url: 'https://fresh.test' },
    ],
  },
  { type: 'bookmark', title: 'Example', url: 'https://example.com' },
];

describe('detectConflicts', () => {
  const draft = buildDraft(PARSED);
  const conflicts = detectConflicts(draft, SNAPSHOT);

  it('marks a duplicate in the same folder', () => {
    expect(conflicts.get('n0-0')).toMatchObject({ kind: 'exists-same-folder', existingId: 'e1' });
  });

  it('marks a duplicate whose title changed', () => {
    expect(conflicts.get('n0-1')).toMatchObject({
      kind: 'title-differs',
      existingTitle: 'Svelte',
      draftTitle: 'Svelte Docs',
    });
  });

  it('marks a duplicate that lives in another folder', () => {
    expect(conflicts.get('n1')).toMatchObject({
      kind: 'exists-other-folder',
      existingFolder: 'Bookmarks bar',
    });
  });

  it('leaves genuinely new bookmarks alone', () => {
    expect(conflicts.has('n0-2')).toBe(false);
    expect(conflicts.size).toBe(3);
  });

  it('summarises by kind', () => {
    expect(summarizeConflicts(conflicts)).toEqual({
      total: 3,
      sameFolder: 1,
      otherFolder: 1,
      titleDiffers: 1,
    });
  });

  it('keeps the first existing node for a duplicated url', () => {
    const twice: Snapshot = {
      takenAt: 0,
      roots: [
        { id: 'a', title: 'A', url: 'https://dup.test' },
        { id: 'b', title: 'B', url: 'https://dup.test' },
      ],
    };
    const d = buildDraft([{ type: 'bookmark', title: 'Dup', url: 'https://dup.test' }]);
    expect(detectConflicts(d, twice).get('n0')?.existingId).toBe('a');
  });
});

describe('deselectConflicts', () => {
  it('turns duplicates off and leaves new ones on', () => {
    const draft = buildDraft(PARSED);
    const next = deselectConflicts(draft, detectConflicts(draft, SNAPSHOT));
    const selected = bookmarksOf(next).filter((b) => b.selected).map((b) => b.title);
    expect(selected).toEqual(['Fresh']);
  });

  it('is a no-op without conflicts', () => {
    const draft = buildDraft([{ type: 'bookmark', title: 'New', url: 'https://new.test' }]);
    expect(deselectConflicts(draft, new Map())).toBe(draft);
  });
});
