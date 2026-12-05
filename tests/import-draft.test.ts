import { describe, expect, it } from 'vitest';
import type { ParsedNode } from '../src/lib/import/netscape';
import {
  addedBetween,
  bookmarksOf,
  buildDraft,
  byDomain,
  domainsOf,
  findNode,
  flattenDraft,
  folderState,
  selectionStats,
  selectWhere,
  setSelected,
  toggleSelected,
  toEpochMs,
} from '../src/lib/import/draft';

const PARSED: ParsedNode[] = [
  {
    type: 'folder',
    title: 'Dev',
    children: [
      { type: 'bookmark', title: 'WXT', url: 'https://wxt.dev', addDate: 1700000000 },
      { type: 'bookmark', title: 'Svelte', url: 'https://svelte.dev', addDate: 1700000100 },
      {
        type: 'folder',
        title: 'Nested',
        children: [{ type: 'bookmark', title: 'TS', url: 'https://www.typescriptlang.org', addDate: 1700000200 }],
      },
    ],
  },
  {
    type: 'folder',
    title: 'Other',
    children: [{ type: 'bookmark', title: 'Example', url: 'https://example.com', addDate: 1600000000 }],
  },
];

describe('buildDraft', () => {
  const draft = buildDraft(PARSED);

  it('assigns stable path ids', () => {
    expect(draft.map((n) => n.id)).toEqual(['n0', 'n1']);
    expect(draft[0]?.children.map((n) => n.id)).toEqual(['n0-0', 'n0-1', 'n0-2']);
    expect(draft[0]?.children[2]?.children[0]?.id).toBe('n0-2-0');
  });

  it('starts with every bookmark selected', () => {
    expect(selectionStats(draft)).toEqual({ total: 4, selected: 4, folders: 3 });
  });

  it('keeps depth and parent links', () => {
    expect(draft[0]?.children[2]?.children[0]).toMatchObject({ depth: 2, parentId: 'n0-2' });
  });

  it('is immutable: a second build is a different tree', () => {
    const again = buildDraft(PARSED);
    expect(again).not.toBe(draft);
    expect(again[0]).not.toBe(draft[0]);
  });
});

describe('folder tri-state', () => {
  const draft = buildDraft(PARSED);

  it('reads all when every bookmark below is on', () => {
    expect(folderState(draft[0]!)).toBe('all');
  });

  it('reads some when one bookmark is off', () => {
    const next = setSelected(draft, 'n0-0', false);
    expect(folderState(next[0]!)).toBe('some');
  });

  it('reads none when every bookmark is off', () => {
    let next = draft;
    for (const id of ['n0-0', 'n0-1', 'n0-2-0']) next = setSelected(next, id, false);
    expect(folderState(next[0]!)).toBe('none');
  });

  it('toggling a folder turns everything off, then on again', () => {
    const off = toggleSelected(draft, 'n0');
    expect(bookmarksOf([off[0]!]).every((b) => !b.selected)).toBe(true);
    expect(folderState(off[0]!)).toBe('none');
    const on = toggleSelected(off, 'n0');
    expect(bookmarksOf([on[0]!]).every((b) => b.selected)).toBe(true);
  });

  it('toggling a partial folder turns it fully on, not off', () => {
    const partial = setSelected(draft, 'n0-0', false);
    const on = toggleSelected(partial, 'n0');
    expect(folderState(on[0]!)).toBe('all');
  });
});

describe('bulk selection', () => {
  const draft = buildDraft(PARSED);

  it('selects by domain', () => {
    const none = selectWhere(draft, () => true, false);
    const onlySvelte = selectWhere(none, byDomain('svelte'), true);
    expect(bookmarksOf(onlySvelte).filter((b) => b.selected).map((b) => b.title)).toEqual(['Svelte']);
  });

  it('matches a domain despite the www prefix', () => {
    const none = selectWhere(draft, () => true, false);
    const picked = selectWhere(none, byDomain('typescriptlang'), true);
    expect(bookmarksOf(picked).filter((b) => b.selected)).toHaveLength(1);
  });

  it('selects by add date window', () => {
    const none = selectWhere(draft, () => true, false);
    const recent = selectWhere(none, addedBetween(toEpochMs(1700000050), null), true);
    expect(bookmarksOf(recent).filter((b) => b.selected).map((b) => b.title)).toEqual([
      'Svelte',
      'TS',
    ]);
  });

  it('normalises seconds and milliseconds', () => {
    expect(toEpochMs(1700000000)).toBe(1700000000000);
    expect(toEpochMs(1700000000000)).toBe(1700000000000);
    expect(toEpochMs(undefined)).toBeNull();
    expect(toEpochMs(0)).toBeNull();
  });

  it('lists domains with counts, most frequent first', () => {
    expect(domainsOf(draft)).toEqual([
      { domain: 'example.com', count: 1 },
      { domain: 'svelte.dev', count: 1 },
      { domain: 'typescriptlang.org', count: 1 },
      { domain: 'wxt.dev', count: 1 },
    ]);
    const repeated = buildDraft([
      {
        type: 'folder',
        title: 'F',
        children: [
          { type: 'bookmark', title: 'a', url: 'https://dup.test/1' },
          { type: 'bookmark', title: 'b', url: 'https://dup.test/2' },
          { type: 'bookmark', title: 'c', url: 'https://once.test/' },
        ],
      },
    ]);
    expect(domainsOf(repeated)[0]).toEqual({ domain: 'dup.test', count: 2 });
  });
});

describe('rows', () => {
  it('flattens depth-first with folder state', () => {
    const draft = buildDraft(PARSED);
    const rows = flattenDraft(draft);
    expect(rows.map((r) => `${r.node.id}:${r.state}`)).toEqual([
      'n0:all',
      'n0-0:all',
      'n0-1:all',
      'n0-2:all',
      'n0-2-0:all',
      'n1:all',
      'n1-0:all',
    ]);
  });

  it('finds nodes by id', () => {
    const draft = buildDraft(PARSED);
    expect(findNode(draft, 'n0-2-0')?.title).toBe('TS');
    expect(findNode(draft, 'missing')).toBeNull();
  });
});
