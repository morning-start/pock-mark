import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { collectBrowserFolders, planBrowserExport } from '../src/lib/library/export-browser';

const library: Snapshot = {
  takenAt: 0,
  rootId: 'lib-root',
  roots: [
    {
      id: 'lib-bar',
      title: '书签栏',
      children: [
        { id: 'l1', title: 'Dev', children: [{ id: 'l2', title: 'Svelte', url: 'https://svelte.dev' }] },
        { id: 'l3', title: 'Deno', url: 'https://deno.land' },
        { id: 'l4', title: 'Seen', url: 'https://seen.test/' },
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
        { id: 'b1', title: 'Seen', url: 'https://seen.test' },
        { id: 'b2', title: 'Dev', children: [] },
      ],
    },
    { id: '2', title: '其他书签', children: [] },
  ],
};

describe('collectBrowserFolders', () => {
  it('lists folders breadth-first with their path', () => {
    const folders = collectBrowserFolders(browser);
    expect(folders.map((folder) => folder.path)).toEqual(['书签栏', '书签栏 / Dev', '其他书签']);
    expect(folders[1]?.id).toBe('b2');
  });
});

describe('planBrowserExport', () => {
  it('skips urls the browser already has, whatever folder they sit in', () => {
    const plan = planBrowserExport(library, browser, '1');
    expect(plan.skipped).toBe(1);
    expect(plan.changes.some((change) => change.kind === 'create' && change.url?.startsWith('https://seen'))).toBe(false);
  });

  it('reuses an existing folder with the same title under the target', () => {
    const plan = planBrowserExport(library, browser, '1');
    const folderCreates = plan.changes.filter((change) => change.kind === 'create' && !change.url);
    expect(folderCreates).toEqual([]);
    const svelte = plan.changes.find((change) => change.kind === 'create' && change.url === 'https://svelte.dev');
    expect(svelte && svelte.kind === 'create' ? svelte.parentId : null).toBe('b2');
  });

  it('creates the folder once and points children at the temp id', () => {
    const empty: Snapshot = { takenAt: 0, rootId: '0', roots: [{ id: '1', title: '书签栏', children: [] }] };
    const plan = planBrowserExport(library, empty, '1');
    const at = plan.changes.findIndex((change) => change.kind === 'create' && change.title === 'Dev');
    const childAt = plan.changes.findIndex((change) => change.kind === 'create' && change.url === 'https://svelte.dev');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(childAt).toBeGreaterThan(at);
    const child = plan.changes[childAt];
    expect(child && child.kind === 'create' ? child.parentId : null).toBe('exp-l1');
  });

  it('puts top-level library bookmarks straight into the target folder', () => {
    const plan = planBrowserExport(library, browser, '1');
    const deno = plan.changes.find((change) => change.kind === 'create' && change.url === 'https://deno.land');
    expect(deno && deno.kind === 'create' ? deno.parentId : null).toBe('1');
  });

  it('does nothing for an empty library', () => {
    const empty: Snapshot = {
      takenAt: 0,
      rootId: 'lib-root',
      roots: [
        { id: 'lib-bar', title: '书签栏', children: [] },
        { id: 'lib-other', title: '其他书签', children: [] },
      ],
    };
    expect(planBrowserExport(empty, browser, '1')).toEqual({ changes: [], added: 0, skipped: 0, folders: 0 });
  });

  it('counts what it did', () => {
    const plan = planBrowserExport(library, browser, '1');
    expect({ added: plan.added, skipped: plan.skipped, folders: plan.folders }).toEqual({ added: 2, skipped: 1, folders: 0 });
  });
});
