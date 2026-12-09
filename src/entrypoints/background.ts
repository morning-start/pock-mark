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
  resolveSelected,
  syncOnce,
  toSyncError,
  type RemoteSnapshotStore,
  type SyncState,
} from '../lib/sync/sync';
import { WebDavClient } from '../lib/sync/webdav';
import { ALARM_NAME, DEFAULT_SETTINGS, validateSettings, type SyncSettings } from '../lib/sync/settings';
import type { SyncRequest } from '../lib/sync/messages';
import { AgentError, isAgentError, toAgentError } from '../lib/agent/errors';
import { requestAnswer } from '../lib/agent/client';
import { MAX_BOOKMARKS_PER_REQUEST, SYSTEM_PROMPT, buildUserPrompt, projectBookmarks } from '../lib/agent/prompt';
import { parseAgentAnswer, restrictToSent } from '../lib/agent/schema';
import { buildPreview } from '../lib/agent/preview';
import type { AgentConfigShape, AgentRequest, AgentSuggestionReply } from '../lib/agent/messages';
import type { SnapshotNode } from '../lib/bookmarks/types';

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
        case 'agent:suggest': {
          const data = await suggest();
          return { ok: true, data };
        }
        case 'sync:resolve': {
          const store = await configuredStore();
          const outcome = await resolveConflict(api, store, message.choice);
          await browser.storage.local.set({ [STATE_KEY]: outcome.nextState });
          return { ok: true, data: { outcome, state: outcome.nextState } };
        }
        case 'sync:resolveSelected': {
          const store = await configuredStore();
          const outcome = await resolveSelected(api, store, message.changes);
          await browser.storage.local.set({ [STATE_KEY]: outcome.nextState });
          return { ok: true, data: { outcome, state: outcome.nextState } };
        }
      }
    } catch (cause) {
      if (isAgentError(cause)) {
        logger.error('agent request failed', { type: message.type, code: cause.code });
        return { ok: false, error: cause.message };
      }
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

  /**
   * One suggestion round. Sends titles and urls only (AGENTS.md §5) and returns
   * a preview — nothing is written here; applying happens after the person
   * confirms, through the same applyChanges() as every other edit.
   */
  async function suggest(): Promise<AgentSuggestionReply> {
    const config = await loadAgentConfig();
    const snapshot = toSnapshot(await api.getTree());
    const all = projectBookmarks(flatBookmarks(snapshot.roots));
    if (all.length === 0) throw new AgentError('EMPTY_INPUT');

    const sent = all.slice(0, MAX_BOOKMARKS_PER_REQUEST);
    const raw = await requestAnswer(config, {
      system: SYSTEM_PROMPT,
      user: buildUserPrompt(sent, folderTitles(snapshot.roots)),
    });
    const answer = restrictToSent(parseAgentAnswer(raw), sent);
    const preview = buildPreview(snapshot, answer.suggestions);
    return { preview, rejected: answer.rejected, sent: sent.length, total: all.length };
  }

  async function loadAgentConfig(): Promise<AgentConfigShape> {
    const stored = (await browser.storage.local.get('agentConfig')) as { agentConfig?: Partial<AgentConfigShape> };
    const config = stored.agentConfig;
    if (!config?.baseUrl || !config.apiKey) throw new AgentError('NOT_CONFIGURED');
    return { baseUrl: config.baseUrl, apiKey: config.apiKey, model: config.model ?? '' };
  }

  function flatBookmarks(nodes: SnapshotNode[], out: { id: string; title: string; url: string }[] = []) {
    for (const node of nodes) {
      if (node.url) out.push({ id: node.id, title: node.title, url: node.url });
      else flatBookmarks(node.children ?? [], out);
    }
    return out;
  }

  function folderTitles(nodes: SnapshotNode[], out: string[] = []): string[] {
    for (const node of nodes) {
      if (node.url) continue;
      out.push(node.title);
      folderTitles(node.children ?? [], out);
    }
    return out;
  }

  async function loadState(): Promise<SyncState> {
    const stored = (await browser.storage.local.get(STATE_KEY)) as { [STATE_KEY]?: SyncState };
    return stored[STATE_KEY] ?? { base: null, lastSyncAt: null };
  }
});

function isRequest(value: unknown): value is BookmarkRequest | SyncRequest | AgentRequest {
  if (typeof value !== 'object' || value === null) return false;
  const type = (value as { type?: unknown }).type;
  if (typeof type !== 'string') return false;
  return type.startsWith('bookmarks:') || type.startsWith('sync:') || type.startsWith('agent:');
}