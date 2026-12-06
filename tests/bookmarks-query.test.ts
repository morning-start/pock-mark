import { describe, expect, it } from 'vitest';
import type { SnapshotNode } from '../src/lib/bookmarks/types';
import {
  collectBookmarks,
  countBookmarks,
  domainOf,
  filterTree,
  flattenRows,
  matchesNode,
} from '../src/lib/bookmarks/query';

const bm = (id: string, title: string, url = `https://${id}.test`): SnapshotNode => ({ id, title, url });

const TREE: SnapshotNode[] = [
  {
    id: 'bar',
    title: 'Bookmarks bar',
    children: [
      bm('svelte', 'Svelte Docs', 'https://svelte.dev/docs'),
      {
        id: 'dev',
        title: 'Dev',
        children: [
          bm('wxt', 'WXT', 'https://wxt.dev'),
          bm('ts', 'TypeScript', 'https://typescriptlang.org'),
        ],
      },
    ],
  },
  { id: 'other', title: 'Other bookmarks', children: [bm('misc', 'Misc', 'https://example.com')] },
];

describe('matchesNode', () => {
  it('matches title and url case-insensitively', () => {
    expect(matchesNode(bm('a', 'Svelte'), 'svel')).toBe(true);
    expect(matchesNode(bm('a', 'Svelte', 'https://wxt.dev'), 'WXT')).toBe(true);
  });

  it('matches everything when the query is blank', () => {
    expect(matchesNode(bm('a', 'Anything'), '   ')).toBe(true);
  });

  it('does not match a stranger', () => {
    expect(matchesNode(bm('a', 'Svelte'), 'react')).toBe(false);
  });
});

describe('filterTree', () => {
  it('returns the tree untouched when the query is empty', () => {
    expect(filterTree(TREE, '')).toBe(TREE);
  });

  it('keeps the ancestors of a match', () => {
    const filtered = filterTree(TREE, 'wxt');
    expect(filtered.map((n) => n.id)).toEqual(['bar']);
    expect(filtered[0]?.children?.[0]?.id).toBe('dev');
    expect(filtered[0]?.children?.[0]?.children?.map((n) => n.id)).toEqual(['wxt']);
  });

  it('drops folders with no surviving descendant', () => {
    const filtered = filterTree(TREE, 'misc');
    expect(filtered.map((n) => n.id)).toEqual(['other']);
  });

  it('returns nothing for a query that matches nothing', () => {
    expect(filterTree(TREE, 'zzz')).toEqual([]);
  });
});

describe('flattenRows', () => {
  it('emits folders and bookmarks depth-first with depth', () => {
    const rows = flattenRows(TREE);
    expect(rows.map((r) => `${r.depth}:${r.node.id}`)).toEqual([
      '0:bar',
      '1:svelte',
      '1:dev',
      '2:wxt',
      '2:ts',
      '0:other',
      '1:misc',
    ]);
  });
});

describe('countBookmarks', () => {
  it('counts only nodes with a url', () => {
    expect(countBookmarks(TREE)).toBe(4);
  });
});

describe('domainOf', () => {
  it('strips scheme and www', () => {
    expect(domainOf('https://www.example.com/path?q=1')).toBe('example.com');
  });

  it('returns the raw value for a non-url', () => {
    expect(domainOf('not a url')).toBe('not a url');
    expect(domainOf(undefined)).toBe('');
  });
});
describe('collectBookmarks', () => {
  it('returns every bookmark with its folder trail', () => {
    const items = collectBookmarks(TREE);
    expect(items.map((i) => i.node.id)).toEqual(['svelte', 'wxt', 'ts', 'misc']);
    expect(items.map((i) => i.path)).toEqual([
      'Bookmarks bar',
      'Bookmarks bar / Dev',
      'Bookmarks bar / Dev',
      'Other bookmarks',
    ]);
  });

  it('finds nothing in an empty tree', () => {
    expect(collectBookmarks([])).toEqual([]);
  });
});
