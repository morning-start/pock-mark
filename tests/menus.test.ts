import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { buildMenuPlan, findBookmarkByUrl, orderMenuFolders, topFolders } from '../src/lib/bookmarks/menus';
import { normalizeUrl, sameUrl } from '../src/lib/bookmarks/url';

const snap: Snapshot = {
  takenAt: 0,
  roots: [
    {
      id: '1',
      title: '书签栏',
      children: [
        { id: 'dev', title: '开发', children: [{ id: 'a', title: 'A', url: 'https://a.test' }] },
        {
          id: 'read',
          title: '阅读',
          children: [
            { id: 'b', title: 'B', url: 'https://b.test' },
            { id: 'c', title: 'C', url: 'https://c.test' },
          ],
        },
        { id: 'wxt', title: 'WXT', url: 'https://wxt.dev' },
      ],
    },
    { id: '2', title: '其他书签', children: [] },
  ],
};

describe('normalizeUrl', () => {
  it('trims, lowercases and drops the trailing slash', () => {
    expect(normalizeUrl('  HTTPS://Example.Test/ ')).toBe('https://example.test');
  });

  it('treats the two forms as the same bookmark', () => {
    expect(sameUrl('https://a.test/', 'https://a.test')).toBe(true);
    expect(sameUrl('https://a.test', 'https://b.test')).toBe(false);
  });
});

describe('topFolders', () => {
  it('ranks by bookmark count, stable on ties', () => {
    const folders = topFolders(snap, 5);
    // read (2) first, then the 1-count folders in discovery order (书签栏, 开发), then empty 其他书签
    expect(folders.map((folder) => folder.id)).toEqual(['read', '1', 'dev', '2']);
    expect(folders[0]).toEqual({ id: 'read', title: '阅读', count: 2 });
  });

  it('respects the limit', () => {
    expect(topFolders(snap, 2)).toHaveLength(2);
  });
});

describe('orderMenuFolders', () => {
  it('puts recent folders first and skips deleted ids', () => {
    const ranked = topFolders(snap, 5);
    const ordered = orderMenuFolders(ranked, ['dev', 'gone'], 3);
    expect(ordered.map((folder) => folder.id)).toEqual(['dev', 'read', '1']);
  });

  it('does not duplicate a folder that is both recent and ranked', () => {
    const ranked = topFolders(snap, 5);
    const ordered = orderMenuFolders(ranked, ['read'], 4);
    expect(ordered.filter((folder) => folder.id === 'read')).toHaveLength(1);
  });
});

describe('buildMenuPlan', () => {
  it('offers folders and does not flag empty', () => {
    const plan = buildMenuPlan(snap);
    expect(plan.empty).toBe(false);
    expect(plan.folders.length).toBeGreaterThan(0);
  });

  it('flags the empty library so the menu can offer a new folder', () => {
    const empty: Snapshot = { takenAt: 0, roots: [] };
    const plan = buildMenuPlan(empty);
    expect(plan).toEqual({ folders: [], empty: true });
  });
});

describe('findBookmarkByUrl', () => {
  it('finds a bookmark regardless of traversal depth', () => {
    expect(findBookmarkByUrl(snap, 'https://c.test')?.id).toBe('c');
  });

  it('matches across the trailing slash (url is the primary key)', () => {
    expect(findBookmarkByUrl(snap, 'https://a.test/')?.id).toBe('a');
  });

  it('returns null for an unknown url', () => {
    expect(findBookmarkByUrl(snap, 'https://nope.test')).toBeNull();
  });
});