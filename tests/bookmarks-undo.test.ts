import { describe, expect, it } from 'vitest';
import { applyChanges } from '../src/lib/bookmarks/actions';
import type { JournalEntry } from '../src/lib/bookmarks/types';
import { UndoStack } from '../src/lib/bookmarks/undo';
import { sameStructure, toSnapshot } from '../src/lib/bookmarks/snapshot';
import { FakeBookmarkApi, leaf } from './helpers/fake-bookmarks';

function fixture(): FakeBookmarkApi {
  return new FakeBookmarkApi([
    {
      id: 'bar',
      parentId: '0',
      title: 'Bar',
      index: 0,
      children: [leaf('a', 'A', 'https://a.test', 0), leaf('b', 'B', 'https://b.test', 1)],
    },
    { id: 'other', parentId: '0', title: 'Other', index: 1, children: [] },
  ]);
}

async function structure(api: FakeBookmarkApi) {
  return toSnapshot(await api.getTree());
}

describe('UndoStack', () => {
  it('undoes the creation of a bookmark', async () => {
    const api = fixture();
    const before = await structure(api);
    const stack = new UndoStack();
    stack.push(
      await applyChanges(api, [{ kind: 'create', tempId: 'c', parentId: 'other', title: 'C', url: 'https://c.test' }]),
    );
    expect((await api.getTree())[0]?.children?.[1]?.children).toHaveLength(1);

    await stack.undoLast(api);
    expect(sameStructure(await structure(api), before)).toBe(true);
  });

  it('undoes a move and a rename through their inverses', async () => {
    const api = fixture();
    const before = await structure(api);
    const stack = new UndoStack();
    stack.push(await applyChanges(api, [{ kind: 'move', id: 'a', parentId: 'other', index: 0 }]));
    stack.push(await applyChanges(api, [{ kind: 'update', id: 'b', title: 'B renamed' }]));

    await stack.undoLast(api); // title
    await stack.undoLast(api); // position
    expect(sameStructure(await structure(api), before)).toBe(true);
  });

  it('is LIFO and reports what it would take back', async () => {
    const api = fixture();
    const stack = new UndoStack();
    stack.push(await applyChanges(api, [{ kind: 'update', id: 'a', title: 'first' }], { label: 'rename a' }));
    stack.push(await applyChanges(api, [{ kind: 'update', id: 'b', title: 'second' }], { label: 'rename b' }));
    expect(stack.describeLast()).toBe('rename b');
    expect(stack.size).toBe(2);
    await stack.undoLast(api);
    expect(stack.describeLast()).toBe('rename a');
  });

  it('drops the oldest entry at its limit', () => {
    const stack = new UndoStack(2);
    const entry = (id: string): JournalEntry => ({ id, at: 0, changes: [], inverse: [] });
    stack.push(entry('1'));
    stack.push(entry('2'));
    stack.push(entry('3'));
    expect(stack.size).toBe(2);
    expect(stack.pop()?.id).toBe('3');
    expect(stack.pop()?.id).toBe('2');
  });

  it('returns null when there is nothing to undo', async () => {
    const api = fixture();
    expect(await new UndoStack().undoLast(api)).toBeNull();
  });

  it('a changeset that creates and removes the same node leaves nothing to undo', async () => {
    const api = fixture();
    const before = await structure(api);
    const stack = new UndoStack();
    stack.push(
      await applyChanges(api, [
        { kind: 'create', tempId: 'tmp', parentId: 'other', title: 'Temp' },
        { kind: 'remove', id: 'tmp' },
      ]),
    );
    await stack.undoLast(api);
    expect(sameStructure(await structure(api), before)).toBe(true);
  });

  it('refuses a nonsensical limit', () => {
    expect(() => new UndoStack(0)).toThrow();
  });
});
