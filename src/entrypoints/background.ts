import { logger } from '../lib/logger';
import { applyChanges } from '../lib/bookmarks/actions';
import { UndoStack } from '../lib/bookmarks/undo';
import { createBrowserBookmarkApi } from '../lib/bookmarks/browser-api';
import { diffSnapshots } from '../lib/bookmarks/diff';
import { toSnapshot } from '../lib/bookmarks/snapshot';
import type { BookmarkReply, BookmarkRequest } from '../lib/bookmarks/messages';

export default defineBackground(() => {
  const { version } = browser.runtime.getManifest();
  logger.info(`Pockmark v${version} background started`);

  const api = createBrowserBookmarkApi();
  const undoStack = new UndoStack(50);

  browser.runtime.onMessage.addListener(async (message: unknown): Promise<BookmarkReply<unknown> | undefined> => {
    if (!isBookmarkRequest(message)) return undefined;
    try {
      switch (message.type) {
        case 'bookmarks:snapshot':
          return { ok: true, data: { snapshot: toSnapshot(await api.getTree()) } };
        case 'bookmarks:diff': {
          const current = toSnapshot(await api.getTree());
          return { ok: true, data: { changes: diffSnapshots(current, message.target).changes } };
        }
        case 'bookmarks:apply': {
          const entry = await applyChanges(api, message.changes, {
            ...(message.label === undefined ? {} : { label: message.label }),
          });
          undoStack.push(entry);
          return {
            ok: true,
            data: {
              entryId: entry.id,
              applied: entry.changes.length,
              undoLabel: undoStack.describeLast(),
            },
          };
        }
        case 'bookmarks:undo': {
          const undone = await undoStack.undoLast(api);
          return {
            ok: true,
            data: { entryId: undone?.id ?? null, applied: undone?.changes.length ?? 0, undoLabel: null },
          };
        }
      }
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause);
      logger.error('bookmark request failed', { type: message.type, error });
      return { ok: false, error };
    }
  });
});

function isBookmarkRequest(value: unknown): value is BookmarkRequest {
  if (typeof value !== 'object' || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return typeof type === 'string' && type.startsWith('bookmarks:');
}
