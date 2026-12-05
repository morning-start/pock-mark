import { SvelteSet } from 'svelte/reactivity';
import { i18n } from './locale.svelte';
import type { MessageKey } from '../lib/i18n/messages';
import type { ApplyReply, BookmarkReply, BookmarkRequest, SnapshotReply } from '../lib/bookmarks/messages';
import type { Change, Snapshot } from '../lib/bookmarks/types';

/**
 * Shared manager state. Lives in a `*.svelte.ts` module so runes work outside a
 * component (AGENTS.md §2.4); components read through the getters and never
 * touch `browser.*` themselves.
 *
 * Every write goes to the service worker, which owns the single UndoStack —
 * the page never calls `browser.bookmarks` directly.
 */

let snapshot = $state<Snapshot | null>(null);
let loading = $state(false);
let error = $state<string | null>(null);
let lastAction = $state<string | null>(null);
const selected = new SvelteSet<string>();

async function send<T>(request: BookmarkRequest): Promise<T> {
  const reply = (await browser.runtime.sendMessage(request)) as BookmarkReply<T> | undefined;
  if (!reply) throw new Error('后台没有响应');
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

async function refresh(): Promise<void> {
  loading = true;
  error = null;
  try {
    const data = await send<SnapshotReply>({ type: 'bookmarks:snapshot' });
    snapshot = data.snapshot;
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  } finally {
    loading = false;
  }
}

export const bookmarks = {
  get snapshot(): Snapshot | null {
    return snapshot;
  },
  get loading(): boolean {
    return loading;
  },
  get error(): string | null {
    return error;
  },
  get selected(): ReadonlySet<string> {
    return selected;
  },
  get lastAction(): string | null {
    return lastAction;
  },

  refresh,

  isSelected(id: string): boolean {
    return selected.has(id);
  },

  toggle(id: string): void {
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
  },

  clearSelection(): void {
    selected.clear();
  },

  /** The label is a message key: the store translates, the worker only logs it. */
  async apply(changes: Change[], note: { key: MessageKey; params?: Record<string, string | number> }): Promise<void> {
    const data = await send<ApplyReply>({ type: 'bookmarks:apply', changes, label: note.key });
    lastAction = i18n.t(note.key, { ...(note.params ?? {}), applied: data.applied });
    await refresh();
  },

  async deleteSelected(): Promise<void> {
    if (selected.size === 0) return;
    const changes: Change[] = [...selected].map((id) => ({ kind: 'remove', id }));
    await this.apply(changes, { key: 'manager.toast.deleted', params: { count: changes.length } });
    selected.clear();
  },

  async undo(): Promise<void> {
    await send<ApplyReply>({ type: 'bookmarks:undo' });
    lastAction = i18n.t('manager.toast.undone');
    selected.clear();
    await refresh();
  },
};