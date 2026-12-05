import { describe, expect, it } from 'vitest';
import { MAX_BOOKMARKS_PER_REQUEST, SYSTEM_PROMPT, buildUserPrompt, chunk, projectBookmarks } from '../src/lib/agent/prompt';

describe('projectBookmarks', () => {
  it('keeps only id, title and url', () => {
    const projected = projectBookmarks([
      { id: 'a', title: 'A', url: 'https://a.test', parentId: 'secret-folder', dateAdded: 1 } as never,
    ]);
    expect(projected).toEqual([{ id: 'a', title: 'A', url: 'https://a.test' }]);
  });

  it('drops nodes without a url (folders)', () => {
    expect(projectBookmarks([{ id: 'f', title: 'Folder' }])).toEqual([]);
  });

  it('trims titles', () => {
    expect(projectBookmarks([{ id: 'a', title: '  spaced  ', url: 'https://a.test' }])[0]?.title).toBe('spaced');
  });
});

describe('buildUserPrompt', () => {
  const bookmarks = projectBookmarks([
    { id: 'a', title: 'Svelte', url: 'https://svelte.dev' },
    { id: 'b', title: 'WXT', url: 'https://wxt.dev' },
  ]);

  it('serialises exactly the allowed fields', () => {
    const prompt = buildUserPrompt(bookmarks);
    const parsed = JSON.parse(prompt) as { bookmarks: Record<string, unknown>[] };
    expect(parsed.bookmarks.map((b) => Object.keys(b).sort())).toEqual([
      ['id', 'title', 'url'],
      ['id', 'title', 'url'],
    ]);
  });

  it('never contains a folder path or parent id', () => {
    const prompt = buildUserPrompt(bookmarks, ['Dev', 'Reading']);
    expect(prompt).not.toContain('parentId');
    expect(prompt).not.toContain('children');
    expect(prompt).not.toContain('dateAdded');
  });

  it('omits existingFolders when there are none', () => {
    expect(buildUserPrompt(bookmarks)).not.toContain('existingFolders');
  });
});

describe('SYSTEM_PROMPT', () => {
  it('asks for JSON and forbids inventing ids', () => {
    expect(SYSTEM_PROMPT).toContain('JSON only');
    expect(SYSTEM_PROMPT.toLowerCase()).toContain('never invent');
  });
});

describe('chunk', () => {
  it('splits into batches of the maximum size', () => {
    const items = Array.from({ length: MAX_BOOKMARKS_PER_REQUEST * 2 + 1 }, (_, i) => i);
    const batches = chunk(items);
    expect(batches.map((b) => b.length)).toEqual([MAX_BOOKMARKS_PER_REQUEST, MAX_BOOKMARKS_PER_REQUEST, 1]);
  });

  it('returns one batch when everything fits', () => {
    expect(chunk([1, 2, 3], 10)).toEqual([[1, 2, 3]]);
  });

  it('rejects a non-positive size', () => {
    expect(() => chunk([1], 0)).toThrow(RangeError);
  });
});
