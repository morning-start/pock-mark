import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { buildPreview, changesFor } from '../src/lib/agent/preview';
import type { Suggestion } from '../src/lib/agent/schema';

const SNAPSHOT: Snapshot = {
  takenAt: 0,
  roots: [
    {
      id: 'bar',
      title: 'Bookmarks bar',
      children: [
        { id: 'a', title: 'Svelte', url: 'https://svelte.dev' },
        { id: 'b', title: 'WXT', url: 'https://wxt.dev' },
        { id: 'dev', title: 'Dev', children: [{ id: 'c', title: 'Deno', url: 'https://deno.land' }] },
      ],
    },
  ],
};

const suggestion = (id: string, folder: string, confidence = 0.8): Suggestion => ({
  id,
  folder,
  confidence,
  reason: '',
});

describe('buildPreview', () => {
  it('plans a new folder and a move into it', () => {
    const preview = buildPreview(SNAPSHOT, [suggestion('a', 'Frontend')]);
    expect(preview.newFolders).toEqual(['Frontend']);
    expect(preview.items[0]).toMatchObject({
      bookmarkId: 'a',
      currentFolder: 'Bookmarks bar',
      targetFolder: 'Frontend',
      action: 'new-folder',
    });
    const create = preview.changes.find((c) => c.kind === 'create');
    const move = preview.changes.find((c) => c.kind === 'move');
    expect(create).toMatchObject({ kind: 'create', title: 'Frontend', parentId: 'bar' });
    expect(move).toMatchObject({ kind: 'move', id: 'a', parentId: create && 'tempId' in create ? create.tempId : '' });
  });

  it('reuses an existing folder instead of creating a duplicate', () => {
    const preview = buildPreview(SNAPSHOT, [suggestion('b', 'dev')]);
    expect(preview.newFolders).toEqual([]);
    expect(preview.items[0]?.action).toBe('move');
    expect(preview.changes).toEqual([{ kind: 'move', id: 'b', parentId: 'dev' }]);
  });

  it('leaves a bookmark alone when it is already in the target folder', () => {
    const preview = buildPreview(SNAPSHOT, [suggestion('c', 'Dev')]);
    expect(preview.items[0]).toMatchObject({ action: 'keep', currentFolder: 'Dev', targetFolder: 'Dev' });
    expect(preview.changes).toEqual([]);
  });

  it('creates one folder for several bookmarks that share a target', () => {
    const preview = buildPreview(SNAPSHOT, [suggestion('a', 'Reading'), suggestion('b', 'reading')]);
    expect(preview.newFolders).toHaveLength(1);
    expect(preview.changes.filter((c) => c.kind === 'create')).toHaveLength(1);
    expect(preview.changes.filter((c) => c.kind === 'move')).toHaveLength(2);
  });

  it('ignores suggestions for bookmarks that are not in the snapshot', () => {
    const preview = buildPreview(SNAPSHOT, [suggestion('ghost', 'X')]);
    expect(preview.items).toEqual([]);
    expect(preview.changes).toEqual([]);
  });

  it('marks the second bookmark into a brand-new folder as a new folder too', () => {
    const preview = buildPreview(SNAPSHOT, [suggestion('a', 'Frontend'), suggestion('b', 'frontend')]);
    expect(preview.items.map((item) => item.action)).toEqual(['new-folder', 'new-folder']);
  });

  it('keeps the model confidence and reason for the person to judge', () => {
    const preview = buildPreview(SNAPSHOT, [{ id: 'a', folder: 'X', confidence: 0.42, reason: 'docs' }]);
    expect(preview.items[0]).toMatchObject({ confidence: 0.42, reason: 'docs' });
  });
});
describe('changesFor', () => {
  const preview = buildPreview(SNAPSHOT, [suggestion('a', 'Frontend'), suggestion('b', 'reading')]);

  it('keeps everything when every row is ticked', () => {
    const changes = changesFor(preview, new Set(['a', 'b']));
    expect(changes).toHaveLength(4);
  });

  it('drops the move of a deselected bookmark', () => {
    const changes = changesFor(preview, new Set(['a']));
    expect(changes.filter((c) => c.kind === 'move').map((c) => c.id)).toEqual(['a']);
  });

  it('drops a folder that would have been created empty', () => {
    const changes = changesFor(preview, new Set(['a']));
    expect(changes.filter((c) => c.kind === 'create').map((c) => c.title)).toEqual(['Frontend']);
  });

  it('returns nothing when nothing is ticked', () => {
    expect(changesFor(preview, new Set())).toEqual([]);
  });

  it('keeps a move into an existing folder without needing a create', () => {
    const single = buildPreview(SNAPSHOT, [suggestion('b', 'dev')]);
    const changes = changesFor(single, new Set(['b']));
    expect(changes).toEqual([{ kind: 'move', id: 'b', parentId: 'dev' }]);
  });
});