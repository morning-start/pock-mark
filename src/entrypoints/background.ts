import { logger } from '../lib/logger';
import { applyChanges } from '../lib/bookmarks/actions';
import { UndoStack } from '../lib/bookmarks/undo';
import { createBrowserBookmarkApi } from '../lib/bookmarks/browser-api';
import { createLibraryApi, flushLibrary } from '../lib/library/store';
import { planBrowserImport } from '../lib/library/import-browser';
import { collectBrowserFolders, planBrowserExport } from '../lib/library/export-browser';
import { findDuplicateGroups, planDedupe } from '../lib/library/dedupe';
import { countBookmarks, toNetscapeHtml } from '../lib/library/export-file';
import { diffSnapshots } from '../lib/bookmarks/diff';
import { toSnapshot } from '../lib/bookmarks/snapshot';
import type { BookmarkReply, BookmarkRequest } from '../lib/bookmarks/messages';
import {
  markRunning,
  prepareSync,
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
import { buildMenuPlan, findBookmarkByUrl } from '../lib/bookmarks/menus';
import { resolveLocale, translate } from '../lib/i18n/messages';

const CONFIG_KEY = 'syncConfig';
const STATE_KEY = 'syncState';
const RECENT_KEY = 'menuRecentFolders';
const MENU_ROOT = 'pockmark:save';
const MENU_OPEN = 'pockmark:open';
const MENU_NEW = 'pockmark:new';
const MENU_SAVE_PREFIX = 'pockmark:folder:';

export default defineBackground(() => {
  const { version } = browser.runtime.getManifest();
  logger.info(`Pockmark v${version} background started`);

  // The product runs on its OWN library (design 04). The browser API is only
  // touched at the import/export boundary, never as the working tree.
  const api = createLibraryApi();
  const browserApi = createBrowserBookmarkApi();
  const undoStack = new UndoStack(50);

  void applyAlarm();
  void rebuildMenus();

  // The menu is a projection of the tree, so it is rebuilt whenever the tree
  // changes — debounced, because a batch apply fires dozens of events.
  let menuTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleMenuRebuild = () => {
    if (menuTimer) clearTimeout(menuTimer);
    menuTimer = setTimeout(() => {
      menuTimer = null;
      void rebuildMenus();
    }, 1500);
  };
  browser.bookmarks.onCreated.addListener(scheduleMenuRebuild);
  browser.bookmarks.onRemoved.addListener(scheduleMenuRebuild);
  browser.bookmarks.onChanged.addListener(scheduleMenuRebuild);

  attachMenuListener();

  // The toolbar icon opens the full manager page. There is no action popup any
  // more: a popup would be a floating window capped by the browser, while the
  // manager is a page that fills a tab.
  browser.action.onClicked.addListener(() => {
    void browser.tabs.create({ url: browser.runtime.getURL('/manager.html') });
  });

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
          await flushLibrary();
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
        case 'library:importBrowser': {
          const library = toSnapshot(await api.getTree());
          const browserTree = toSnapshot(await browserApi.getTree());
          const plan = planBrowserImport(library, browserTree);
          if (plan.changes.length > 0) {
            const entry = await applyChanges(api, plan.changes, { label: 'import:browser' });
            undoStack.push(entry);
            await flushLibrary();
          }
          return { ok: true, data: { added: plan.added, skipped: plan.skipped, folders: plan.folders } };
        }
        case 'library:exportTargets': {
          const tree = toSnapshot(await browserApi.getTree());
          return { ok: true, data: { folders: collectBrowserFolders(tree) } };
        }
        case 'library:export': {
          const librarySnap = toSnapshot(await api.getTree());
          const browserSnap = toSnapshot(await browserApi.getTree());
          const plan = planBrowserExport(librarySnap, browserSnap, message.targetId);
          // Writes the *browser*, so it must not enter the library undo stack:
          // undoing an export would delete browser bookmarks the user never touched.
          if (plan.changes.length > 0) {
            await applyChanges(browserApi, plan.changes, { label: 'export:browser' });
          }
          return { ok: true, data: { added: plan.added, skipped: plan.skipped, folders: plan.folders } };
        }
        case 'library:browserDiff': {
          const librarySnap = toSnapshot(await api.getTree());
          const browserSnap = toSnapshot(await browserApi.getTree());
          const plan = planBrowserImport(librarySnap, browserSnap);
          return {
            ok: true,
            data: { changes: plan.changes, added: plan.added, folders: plan.folders, skipped: plan.skipped },
          };
        }
        case 'library:exportFile': {
          const snap = toSnapshot(await api.getTree());
          return { ok: true, data: { html: toNetscapeHtml(snap.roots), count: countBookmarks(snap.roots) } };
        }
        case 'library:duplicates': {
          const snap = toSnapshot(await api.getTree());
          const groups = findDuplicateGroups(snap.roots).map((group) => ({
            url: group.url,
            count: group.nodes.length,
            titles: group.nodes.map((node) => node.title),
            locations: group.nodes.map((node) => node.path),
          }));
          return { ok: true, data: { groups, total: groups.reduce((sum, group) => sum + group.count - 1, 0) } };
        }
        case 'library:dedupe': {
          const snap = toSnapshot(await api.getTree());
          const plan = planDedupe(findDuplicateGroups(snap.roots));
          if (plan.changes.length > 0) {
            const entry = await applyChanges(api, plan.changes, { label: 'dedupe' });
            undoStack.push(entry);
            await flushLibrary();
          }
          return { ok: true, data: { removed: plan.removed, groups: plan.groups } };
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

  const locale = resolveLocale(browser.i18n.getUILanguage());
  const t = (key: Parameters<typeof translate>[1], params: Record<string, string | number> = {}) =>
    translate(locale, key, params);

  type MenuInfoShape = {
    menuItemId: string;
    pageUrl?: string;
    linkUrl?: string;
    selectionText?: string;
  };

  type MenusApi = {
    create(details: { id: string; title: string; contexts: string[]; parentId?: string }): void;
    removeAll(): Promise<void> | void;
    onClicked: { addListener(listener: (info: unknown) => void): void };
  };

  /** `menus` is missing from the shipped browser typings, so it is reached through one narrow facade. */
  function menusApi(): MenusApi | null {
    const holder = browser as unknown as { menus?: MenusApi; contextMenus?: MenusApi };
    return holder.menus ?? holder.contextMenus ?? null;
  }

  function asMenuInfo(value: unknown): MenuInfoShape | null {
    if (typeof value !== 'object' || value === null) return null;
    const info = value as { menuItemId?: unknown; pageUrl?: unknown; linkUrl?: unknown; selectionText?: unknown };
    if (typeof info.menuItemId !== 'string') return null;
    return {
      menuItemId: info.menuItemId,
      ...(typeof info.pageUrl === 'string' ? { pageUrl: info.pageUrl } : {}),
      ...(typeof info.linkUrl === 'string' ? { linkUrl: info.linkUrl } : {}),
      ...(typeof info.selectionText === 'string' ? { selectionText: info.selectionText } : {}),
    };
  }

  function attachMenuListener(): void {
    menusApi()?.onClicked.addListener((info) => {
      const parsed = asMenuInfo(info);
      if (parsed) void handleMenuClick(parsed);
    });
  }

  /**
   * One click from the context menu. Url identity is the rule (design D1): an
   * existing url is never duplicated — it is reported instead.
   */
  async function handleMenuClick(info: MenuInfoShape): Promise<void> {
    if (info.menuItemId === MENU_OPEN) {
      await browser.tabs.create({ url: browser.runtime.getURL('/manager.html') });
      return;
    }
    if (!info.menuItemId.startsWith(MENU_SAVE_PREFIX)) return;

    const key = info.menuItemId.slice(MENU_SAVE_PREFIX.length);
    const url = info.linkUrl ?? info.pageUrl ?? '';
    if (!url) {
      await flashBadge('!', t('menus.noUrl'));
      return;
    }

    try {
      const snapshot = toSnapshot(await api.getTree());
      const existing = findBookmarkByUrl(snapshot, url);
      if (existing) {
        await flashBadge('!', t('menus.duplicate', { title: existing.title }));
        logger.info('menu save skipped: already saved', { host: hostOf(url) });
        return;
      }

      const folderId = key === 'new' ? await ensureDefaultFolder() : key;
      const title = (info.selectionText ?? '').trim().slice(0, 120) || hostOf(url) || url;
      const entry = await applyChanges(api, [{ kind: 'create', tempId: 'menu-save', parentId: folderId, title, url }], {
        label: 'menu:save',
      });
      undoStack.push(entry);
      await rememberFolder(folderId);
      await flashBadge('✓', t('menus.saved', { folder: titleOf(snapshot, folderId) }));
      logger.info('menu save created a bookmark', { host: hostOf(url) });
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      await flashBadge('!', t('menus.failed', { reason }));
      logger.error('menu save failed', { reason });
    }
  }

  /** "New folder" in the menu: reuse a folder of that name, else create one in the first root. */
  async function ensureDefaultFolder(): Promise<string> {
    const wanted = t('menus.newFolder');
    const before = toSnapshot(await api.getTree());
    const existing = findFolderByTitle(before.roots, wanted);
    if (existing) return existing.id;
    const bar = before.roots[0];
    if (!bar) throw new Error('no bookmark root');
    const entry = await applyChanges(api, [{ kind: 'create', tempId: 'menu-folder', parentId: bar.id, title: wanted }], {
      label: 'menu:new-folder',
    });
    undoStack.push(entry);
    const after = toSnapshot(await api.getTree());
    const created = findFolderByTitle(after.roots, wanted);
    if (!created) throw new Error('folder was not created');
    return created.id;
  }

  function findFolderByTitle(nodes: SnapshotNode[], title: string): SnapshotNode | null {
    for (const node of nodes) {
      if (!node.url && node.title === title) return node;
      if (node.children) {
        const hit = findFolderByTitle(node.children, title);
        if (hit) return hit;
      }
    }
    return null;
  }

  function titleOf(snapshot: { roots: SnapshotNode[] }, id: string): string {
    for (const node of snapshot.roots) {
      if (node.id === id) return node.title;
      if (node.children) {
        const hit = titleOf({ roots: node.children }, id);
        if (hit) return hit;
      }
    }
    return '';
  }

  async function rememberFolder(folderId: string): Promise<void> {
    const recent = await loadRecent();
    const next = [folderId, ...recent.filter((id) => id !== folderId)].slice(0, 5);
    await browser.storage.local.set({ [RECENT_KEY]: next });
  }

  async function loadRecent(): Promise<string[]> {
    const stored = (await browser.storage.local.get(RECENT_KEY)) as { [RECENT_KEY]?: string[] };
    return stored[RECENT_KEY] ?? [];
  }

  type BadgeAction = {
    setBadgeText?(details: { text: string }): Promise<void> | void;
    setBadgeBackgroundColor?(details: { color: string }): Promise<void> | void;
    setTitle?(details: { title: string }): Promise<void> | void;
  };

  /** MV3 exposes action; the Firefox MV2 build exposes browserAction. */
  function actionApi(): BadgeAction | null {
    const holder = browser as unknown as { action?: BadgeAction; browserAction?: BadgeAction };
    return holder.action ?? holder.browserAction ?? null;
  }

  let badgeTimer: ReturnType<typeof setTimeout> | null = null;
  async function flashBadge(text: string, title: string): Promise<void> {
    const action = actionApi();
    if (!action) return;
    try {
      await action.setBadgeBackgroundColor?.({ color: text === '✓' ? '#1f7a4d' : '#b4453a' });
      await action.setBadgeText?.({ text });
      await action.setTitle?.({ title });
    } catch (cause) {
      logger.warn('badge unavailable', { reason: cause instanceof Error ? cause.message : String(cause) });
    }
    if (badgeTimer) clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => {
      badgeTimer = null;
      void action.setBadgeText?.({ text: '' });
    }, 3000);
  }

  function hostOf(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  }

  /**
   * Rebuild the context menu from the current tree. The menu is derived state:
   * a stale item pointing at a deleted folder would be a dead end, so the whole
   * tree is replaced rather than patched.
   */
  async function rebuildMenus(): Promise<void> {
    const menus = menusApi();
    if (!menus) return;
    try {
      const snapshot = toSnapshot(await api.getTree());
      const plan = buildMenuPlan(snapshot, { recentIds: await loadRecent() });
      await menus.removeAll();
      menus.create({ id: MENU_ROOT, title: t('menus.saveRoot'), contexts: ['page', 'link'] });
      for (const folder of plan.folders) {
        menus.create({
          id: MENU_SAVE_PREFIX + folder.id,
          parentId: MENU_ROOT,
          title: folder.title || '—',
          contexts: ['page', 'link'],
        });
      }
      if (plan.empty) {
        menus.create({
          id: MENU_SAVE_PREFIX + 'new',
          parentId: MENU_ROOT,
          title: t('menus.newFolder'),
          contexts: ['page', 'link'],
        });
      }
      menus.create({ id: MENU_OPEN, title: t('menus.openManager'), contexts: ['page', 'link'] });
    } catch (cause) {
      logger.error('menu rebuild failed', { reason: cause instanceof Error ? cause.message : String(cause) });
    }
  }

  async function runSync(): Promise<{ outcome: Awaited<ReturnType<typeof syncOnce>>; state: SyncState }> {
    const client = await configuredClient();
    await client.ensureDir();
    const stored = await loadState();
    const { state, interrupted } = prepareSync(stored);
    // Persisted *before* the network work: if the worker dies mid-flight the
    // next run knows the base is stale and must not be trusted.
    await browser.storage.local.set({ [STATE_KEY]: markRunning(state, Date.now()) });
    const outcome = await syncOnce(api, createRemoteStore(client), state);
    const next = interrupted ? { ...outcome.nextState, pending: undefined } : outcome.nextState;
    await browser.storage.local.set({ [STATE_KEY]: next });
    if (outcome.action === 'pull') undoStack.clear();
    return { outcome: interrupted ? { ...outcome, recovered: true } : outcome, state: next };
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
  return (
    type.startsWith('bookmarks:') ||
    type.startsWith('library:') ||
    type.startsWith('sync:') ||
    type.startsWith('agent:')
  );
}