import { describe, expect, it } from 'vitest';
import type { TreeNodeLike } from '../src/lib/bookmarks/types';
import {
  countNodes,
  findNode,
  flatten,
  indexSnapshot,
  normalize,
  sameTree,
  toSnapshot,
} from '../src/lib/bookmarks/snapshot';

/** Shape Chrome returns from `chrome.bookmarks.getTree()`. */
const CHROME_TREE: TreeNodeLike[] = [
  {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        parentId: '0',
        title: 'Bookmarks bar',
        index: 0,
        children: [
          { id: '10', parentId: '1', title: 'Svelte', url: 'https://svelte.dev', dateAdded: 1700000000000, index: 0 },
          {
            id: '11',
            parentId: '1',
            title: 'Dev',
            index: 1,
            children: [
              { id: '110', parentId: '11', title: 'WXT', url: 'https://wxt.dev', index: 0 },
            ],
          },
        ],
      },
      {
        id: '2',
        parentId: '0',
        title: 'Other bookmarks',
        index: 1,
        children: [],
      },
    ],
  },
];

/** Firefox returns an identical invisible root; the id differs. */
const FIREFOX_TREE: TreeNodeLike[] = [
  {
    id: 'root________',
    title: '',
    children: [
      { id: 'toolbar_____', title: 'toolbar', index: 0, children: [] },
      { id: 'unfiled_____', title: 'unfiled', index: 1, children: [] },
    ],
  },
];

describe('toSnapshot', () => {
  it('unwraps the invisible root Chrome returns', () => {
    const snapshot = toSnapshot(CHROME_TREE, { takenAt: 42 });
    expect(snapshot.roots.map((n) => n.title)).toEqual(['Bookmarks bar', 'Other bookmarks']);
    expect(snapshot.takenAt).toBe(42);
  });

  it('handles the Firefox root shape the same way', () => {
    const snapshot = toSnapshot(FIREFOX_TREE);
    expect(snapshot.roots).toHaveLength(2);
    expect(snapshot.roots[0]?.title).toBe('toolbar');
  });

  it('keeps folders already at the top level untouched', () => {
    const snapshot = toSnapshot([
      { id: 'a', title: 'Bar', children: [] },
      { id: 'b', title: 'Other', children: [] },
    ]);
    expect(snapshot.roots.map((n) => n.id)).toEqual(['a', 'b']);
  });

  it('copies instead of aliasing the input', () => {
    const snapshot = toSnapshot(CHROME_TREE);
    const bar = snapshot.roots[0];
    expect(bar?.children?.[0]).not.toBe(CHROME_TREE[0]?.children?.[0]?.children?.[0]);
    expect(snapshot.roots[0]?.children?.[0]?.title).toBe('Svelte');
  });

  it('drops the invisible root when it holds a bookmark (a real node, not a container)', () => {
    const snapshot = toSnapshot([{ id: 'x', title: '', url: 'https://example.com' }]);
    expect(snapshot.roots).toHaveLength(1);
    expect(snapshot.roots[0]?.url).toBe('https://example.com');
  });
});

describe('count and index', () => {
  const snapshot = toSnapshot(CHROME_TREE);

  it('counts bookmarks and folders separately', () => {
    expect(countNodes(snapshot)).toEqual({ bookmarks: 2, folders: 3 });
  });

  it('flattens parents before children', () => {
    expect(flatten(snapshot.roots).map((n) => n.id)).toEqual(['1', '10', '11', '110', '2']);
  });

  it('indexes nodes with parent and sibling position', () => {
    const index = indexSnapshot(snapshot);
    expect(index.get('110')).toMatchObject({ parent: { id: '11' }, index: 0 });
    expect(index.get('1')?.parent).toBeNull();
  });

  it('finds a node by id and reports null for a stranger', () => {
    expect(findNode(snapshot, '110')?.title).toBe('WXT');
    expect(findNode(snapshot, 'nope')).toBeNull();
  });
});

describe('sameTree', () => {
  it('ignores takenAt', () => {
    const a = toSnapshot(CHROME_TREE, { takenAt: 1 });
    const b = toSnapshot(CHROME_TREE, { takenAt: 2 });
    expect(sameTree(a, b)).toBe(true);
  });

  it('notices a renamed node', () => {
    const a = toSnapshot(CHROME_TREE);
    const b = toSnapshot([
      {
        ...CHROME_TREE[0]!,
        children: [
          { ...CHROME_TREE[0]!.children![0]!, title: 'Renamed' },
          CHROME_TREE[0]!.children![1]!,
        ],
      },
    ]);
    expect(sameTree(a, b)).toBe(false);
  });
});

describe('normalize', () => {
  it('keeps optional fields absent rather than undefined-valued', () => {
    expect(Object.keys(normalize({ id: 'a', title: 'A' }))).toEqual(['id', 'title']);
  });
});
