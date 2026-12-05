import type { BookmarkPayload } from './schema';

/**
 * What the model is allowed to see.
 *
 * AGENTS.md §5: send titles and URLs by default — no folder paths, no visit
 * history, no page content. Keeping the projection in one function is the only
 * thing that makes that promise checkable: a test asserts a prompt built from a
 * full snapshot contains no folder names.
 */

export const MAX_BOOKMARKS_PER_REQUEST = 40;

export const SYSTEM_PROMPT = [
  'You organise browser bookmarks.',
  'You receive a JSON array of bookmarks: {"id","title","url"}.',
  'Propose a folder for each bookmark. Reuse an existing folder name when it fits; otherwise invent a short one.',
  'Reply with JSON only, no prose and no code fences, in this shape:',
  '{"suggestions":[{"id":"<id>","folder":"<folder name>","confidence":0.0,"reason":"<short reason>"}]}',
  'confidence is between 0 and 1. Omit a bookmark you cannot place.',
  'Never invent URLs or ids that were not given to you.',
].join('\n');

export function toPayload(bookmark: { id: string; title?: string; url?: string }): BookmarkPayload | null {
  if (!bookmark.url) return null;
  return { id: bookmark.id, title: (bookmark.title ?? '').trim(), url: bookmark.url };
}

/** Only the two allowed fields survive, whatever the caller passed in. */
export function projectBookmarks(
  nodes: Array<{ id: string; title?: string; url?: string }>,
): BookmarkPayload[] {
  const out: BookmarkPayload[] = [];
  for (const node of nodes) {
    const payload = toPayload(node);
    if (payload) out.push(payload);
  }
  return out;
}

export function buildUserPrompt(bookmarks: BookmarkPayload[], existingFolders: string[] = []): string {
  const payload = {
    bookmarks: bookmarks.map((b) => ({ id: b.id, title: b.title, url: b.url })),
    ...(existingFolders.length > 0 ? { existingFolders } : {}),
  };
  return JSON.stringify(payload);
}

export function chunk<T>(items: T[], size = MAX_BOOKMARKS_PER_REQUEST): T[][] {
  if (size <= 0) throw new RangeError('chunk size must be positive');
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}
