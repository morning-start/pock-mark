import { logger } from '../lib/logger';
import { applyChanges } from '../lib/bookmarks/actions';
import { UndoStack } from '../lib/bookmarks/undo';
import { createBrowserBookmarkApi } from '../lib/bookmarks/browser-api';
import { diffSnapshots } from '../lib/bookmarks/diff';
import { toSnapshot } from '../lib/bookmarks/snapshot';
import type { BookmarkReply, BookmarkRequest } from '../lib/bookmarks/messages';
import {
  createRemoteStore,
  resolveConflict,
  syncOnce,
  toSyncError,
  type RemoteSnapshotStore,
  type SyncState,
} from '../lib/sync/sync';
import { WebDavClient } from '../lib/sync/webdav';
import { ALARM_NAME, DEFAULT_SETTINGS, validateSettings, type SyncSettings } from '../lib/sync/settings';
import type { SyncRequest } from '../lib/sync/messages';

const CONFIG_KEY = 'syncConfig';
const STATE_KEY = 'syncState';

export default defineBackground(() => {
  const { version } = browser.runtime.getManifest();
  logger.info(`Pockmark v${version} background started`);

  const api = createBrowserBookmarkApi();
  const undoStack = new UndoStack(50);

  void applyAlarm();

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== ALARM_NAME) return;
    void runSync().catch((cause) => {
      const error = toSyncError(cause);
      logger.error('scheduled sync failed', { code: error.code });
    });
  });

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
          const { outcome, state } = await runSync();
          return { ok: true, data: { outcome, state } };
        }
        case 'sync:configure': {
          const result = validateSettings(message.settings);
          if (!result.ok || !result.settings) {
            throw result.error ?? new Error('settings.error.invalidConfig');
          }
          await saveSettings(result.settings);
          await applyAlarm();
          return {
            ok: true,
            data: { url: result.settings.url, intervalMinutes: result.settings.intervalMinutes },
          };
        }
        case 'sync:resolve': {
          const store = await configuredStore();
          const outcome = await resolveConflict(api, store, message.choice);
          await browser.storage.local.set({ [STATE_KEY]: outcome.nextState });
          return { ok: true, data: { outcome, state: outcome.nextState } };
        }
      }
    } catch (cause) {
      const error = toSyncError(cause);
      logger.error('request failed', { type: message.type, code: error.code, error: error.message });
      return { ok: false, error: error.message };
    }
  });

  async function runSync(): Promise<{ outcome: Awaited<ReturnType<typeof syncOnce>>; state: SyncState }> {
    const client = await configuredClient();
    await client.ensureDir();
    const state = await loadState();
    const outcome = await syncOnce(api, createRemoteStore(client), state);
    await browser.storage.local.set({ [STATE_KEY]: outcome.nextState });
    if (outcome.action === 'pull') undoStack.clear();
    return { outcome, state: outcome.nextState };
  }

  /** The alarm is recreated from scratch: a stale one would keep firing after sync is switched off. */
  async function applyAlarm(): Promise<void> {
    await browser.alarms.clear(ALARM_NAME);
    const settings = await loadSettings();
    if (settings.intervalMinutes > 0) {
      await browser.alarms.create(ALARM_NAME, { periodInMinutes: settings.intervalMinutes });
    }
  }

  async function loadSettings(): Promise<SyncSettings> {
    const stored = (await browser.storage.local.get(CONFIG_KEY)) as { [CONFIG_KEY]?: Partial<SyncSettings> };
    return { ...DEFAULT_SETTINGS, ...(stored[CONFIG_KEY] ?? {}) };
  }

  async function saveSettings(settings: SyncSettings): Promise<void> {
    await browser.storage.local.set({ [CONFIG_KEY]: settings });
  }

  async function configuredClient(): Promise<WebDavClient> {
    const settings = await loadSettings();
    if (!settings.url) throw new Error('settings.error.notConfigured');
    return new WebDavClient(settings);
  }

  async function configuredStore(): Promise<RemoteSnapshotStore> {
    return createRemoteStore(await configuredClient());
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