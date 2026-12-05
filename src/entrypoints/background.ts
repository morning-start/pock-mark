import { logger } from '../lib/logger';
import { applyChanges } from '../lib/bookmarks/actions';
import { UndoStack } from '../lib/bookmarks/undo';
import { createBrowserBookmarkApi } from '../lib/bookmarks/browser-api';
import { diffSnapshots } from '../lib/bookmarks/diff';
import { toSnapshot } from '../lib/bookmarks/snapshot';
import type { BookmarkReply, BookmarkRequest } from '../lib/bookmarks/messages';
import { createRemoteStore, syncOnce, toSyncError, type SyncState } from '../lib/sync/sync';
import { WebDavClient } from '../lib/sync/webdav';
import type { SyncConfig, SyncRequest } from '../lib/sync/messages';

const CONFIG_KEY = 'syncConfig';
const STATE_KEY = 'syncState';

export default defineBackground(() => {
  const { version } = browser.runtime.getManifest();
  logger.info(`Pockmark v${version} background started`);

  const api = createBrowserBookmarkApi();
  const undoStack = new UndoStack(50);

  browser.runtime.onMessage.addListener(async (message: unknown): Promise<BookmarkReply<unknown> | undefined> => {
    if (!isRequest(message)) return undefined;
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
        case 'sync:test': {
          const client = await configuredClient();
          await client.ensureDir();
          return { ok: true, data: { reachable: true } };
        }
        case 'sync:run': {
          const client = await configuredClient();
          await client.ensureDir();
          const state = await loadState();
          const outcome = await syncOnce(api, createRemoteStore(client), state);
          await browser.storage.local.set({ [STATE_KEY]: outcome.nextState });
          if (outcome.action === 'pull') undoStack.clear();
          return { ok: true, data: { outcome, state: outcome.nextState } };
        }
      }
    } catch (cause) {
      const error = toSyncError(cause);
      logger.error('request failed', { type: message.type, code: error.code, error: error.message });
      return { ok: false, error: error.message };
    }
  });

  async function configuredClient(): Promise<WebDavClient> {
    const stored = (await browser.storage.local.get(CONFIG_KEY)) as { [CONFIG_KEY]?: SyncConfig };
    const config = stored[CONFIG_KEY];
    if (!config?.url) throw new Error('尚未配置 WebDAV 地址（设置页在 Batch 4b）');
    return new WebDavClient(config);
  }

  async function loadState(): Promise<SyncState> {
    const stored = (await browser.storage.local.get(STATE_KEY)) as { [STATE_KEY]?: SyncState };
    return stored[STATE_KEY] ?? { base: null, lastSyncAt: null };
  }
});

function isRequest(value: unknown): value is BookmarkRequest | SyncRequest {
  if (typeof value !== 'object' || value === null) return false;
  const type = (value as { type?: unknown }).type;
  if (typeof type !== 'string') return false;
  return type.startsWith('bookmarks:') || type.startsWith('sync:');
}
