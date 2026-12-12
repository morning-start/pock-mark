import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { planBrowserImport } from '../src/lib/library/import-browser';

const library: Snapshot = {
  takenAt: 0,
  rootId: 'lib-root',
  roots: [
    {
      id: 'lib-bar',
      title: '书签栏',
      children: [
        { id: 'lib-dev', title: '开发', children: [{ id: 'lib-a', title: 'A', url: 'https://a.test' }] },
      ],
    },
    { id: 'lib-other', title: '其他书签', children: [] },
  ],
};

const browser: Snapshot = {
  takenAt: 0,
  rootId: '0',
  roots: [
    {
      id: '1',
      title: '书签栏',
      children: [
        { id: 'b1', title: 'A', url: 'https://a.test/' },
        { id: 'b2', title: 'B', url: 'https://b.test' },
        { id: 'b3', title: '开发', children: [{ id: 'b4', title: 'C', url: 'https://c.test' }] },
        { id: 'b5', title: '归档', children: [{ id: 'b6', title: 'D', url: 'https://d.test' }] },
      ],
    },
    { id: '2', title: '其他书签', children: [{ id: 'b7', title: 'E', url: 'https://e.test' }] },
  ],
};

describe('planBrowserImport', () => {
  it('skips urls the library already has (url is the identity)', () => {
    const plan = planBrowserImport(library, browser);
    // a.test matches the trailing-slash form of https://a.test
    expect(plan.skipped).toBe(1);
    expect(plan.changes.some((change) => change.kind === 'create' && change.url === 'https://a.test/')).toBe(false);
  });

  it('creates the new bookmarks under the matching roots', () => {
    const plan = planBrowserImport(library, browser);
    const created = plan.changes.filter((change) => change.kind === 'create' && 'url' in change);
    const urls = created.map((change) => (change.kind === 'create' ? change.url : ''));
    expect(urls).toEqual(['https://b.test', 'https://c.test', 'https://d.test', 'https://e.test']);
    const e = created.find((change) => change.kind === 'create' && change.url === 'https://e.test');
    expect(e && e.kind === 'create' ? e.parentId : null).toBe('lib-other');
  });

  it('reuses an existing folder by title instead of duplicating it', () => {
    const plan = planBrowserImport(library, browser);
    const folderCreates = plan.changes.filter((change) => change.kind === 'create' && !change.url);
    expect(folderCreates.map((change) => (change.kind === 'create' ? change.title : ''))).toEqual(['归档']);
    expect(plan.folders).toBe(1);
  });

  it('emits a parent before its children and points children at the temp id', () => {
    const plan = planBrowserImport(library, browser);
    const archiveAt = plan.changes.findIndex((change) => change.kind === 'create' && change.title === '归档');
    const dAt = plan.changes.findIndex((change) => change.kind === 'create' && change.url === 'https://d.test');
    expect(archiveAt).toBeGreaterThanOrEqual(0);
    expect(dAt).toBeGreaterThan(archiveAt);
    const d = plan.changes[dAt];
    expect(d && d.kind === 'create' ? d.parentId : null).toBe('imp-f-b5');
  });

  it('counts what it did', () => {
    const plan = planBrowserImport(library, browser);
    expect({ added: plan.added, skipped: plan.skipped, folders: plan.folders }).toEqual({ added: 4, skipped: 1, folders: 1 });
  });

  it('imports into an empty library without inventing roots', () => {
    const empty: Snapshot = {
      takenAt: 0,
      rootId: 'lib-root',
      roots: [
        { id: 'lib-bar', title: '书签栏', children: [] },
        { id: 'lib-other', title: '其他书签', children: [] },
      ],
    };
    const plan = planBrowserImport(empty, browser);
    expect(plan.skipped).toBe(0);
    expect(plan.added).toBe(5);
  });
});
