import type { BookmarkApi, Change, Snapshot, SnapshotNode } from '../bookmarks/types';
import { applyChanges } from '../bookmarks/actions';
import { diffSnapshots } from '../bookmarks/diff';
import { sameTree, toSnapshot } from '../bookmarks/snapshot';
import { SyncError, toSyncError } from './error-codes';
import type { WebDavClient } from './webdav';

/**
 * Three-way sync between the browser's bookmarks, the last synced snapshot and
 * the file on the server.
 *
 * The browser stays the source of truth: "pull" means applying the remote
 * changes locally through `applyChanges()`, never overwriting the local tree
 * wholesale. When both sides moved since the last sync, nothing is written and
 * the two changesets go to the conflict box — silent last-writer-wins is the
 * failure this batch exists to prevent.
 */

export interface SyncState {
  /** Set before a sync touches the server; cleared only after it finishes. */
  pending?: { at: number };
  /** Snapshot as of the last successful sync; null before the first one. */
  base: Snapshot | null;
  lastSyncAt: number | null;
}

export interface ConflictBoxEntry {
  at: number;
  localChanges: Change[];
  remoteChanges: Change[];
}

export type SyncAction = 'noop' | 'push' | 'pull' | 'conflict';

export interface SyncOutcome {
  /** True when the previous run died mid-flight (see `prepareSync`). */
  recovered?: boolean;
  action: SyncAction;
  localChanges: Change[];
  remoteChanges: Change[];
  /** Number of changes applied locally (pull only). */
  applied: number;
  conflict: ConflictBoxEntry | null;
  /** State to persist when the caller keeps it. */
  nextState: SyncState;
}

export interface RemoteSnapshotStore {
  read(): Promise<Snapshot | null>;
  write(snapshot: Snapshot): Promise<void>;
}

/** Production adapter: one JSON file next to whatever else lives in the folder. */
export function createRemoteStore(client: WebDavClient, fileName = 'snapshot.json'): RemoteSnapshotStore {
  return {
    async read() {
      const raw = await client.get(fileName);
      if (raw === null) return null;
      return parseSnapshot(raw);
    },
    async write(snapshot) {
      await client.put(fileName, JSON.stringify(snapshot));
    },
  };
}

/** Rejects a file that is not a snapshot instead of importing garbage. */
export function parseSnapshot(raw: string): Snapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (cause) {
    throw new SyncError('PARSE_FAILED', { cause, detail: 'not JSON' });
  }
  if (!isSnapshot(parsed)) throw new SyncError('PARSE_FAILED', { detail: 'unexpected shape' });
  return parsed;
}

function isSnapshot(value: unknown): value is Snapshot {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { takenAt?: unknown; roots?: unknown };
  if (typeof candidate.takenAt !== 'number') return false;
  if (!Array.isArray(candidate.roots)) return false;
  return candidate.roots.every(isNode);
}

function isNode(value: unknown): value is SnapshotNode {
  if (typeof value !== 'object' || value === null) return false;
  const node = value as { id?: unknown; title?: unknown; url?: unknown; children?: unknown };
  if (typeof node.id !== 'string' || typeof node.title !== 'string') return false;
  if (node.url !== undefined && typeof node.url !== 'string') return false;
  if (node.children !== undefined && !Array.isArray(node.children)) return false;
  return true;
}

function bookmarkCount(nodes: SnapshotNode[]): number {
  return nodes.reduce((sum, node) => sum + (node.url ? 1 : bookmarkCount(node.children ?? [])), 0);
}

function isEmptyLibrary(snapshot: Snapshot): boolean {
  return bookmarkCount(snapshot.roots) === 0;
}

async function snapshotNow(api: BookmarkApi): Promise<Snapshot> {
  return toSnapshot(await api.getTree());
}

/** Recreate the remote tree under this device's roots; only for an empty library. */
async function adoptRemote(api: BookmarkApi, local: Snapshot, remote: Snapshot): Promise<number> {
  let applied = 0;
  const copy = async (nodes: SnapshotNode[], parentId: string): Promise<void> => {
    for (const node of nodes) {
      const created = await api.create({
        parentId,
        title: node.title,
        ...(node.url === undefined ? {} : { url: node.url }),
      });
      applied += 1;
      if (node.url === undefined) await copy(node.children ?? [], created.id);
    }
  };
  for (const [index, remoteRoot] of remote.roots.entries()) {
    const host = local.roots[Math.min(index, Math.max(local.roots.length - 1, 0))];
    if (!host) continue;
    await copy(remoteRoot.children ?? [], host.id);
  }
  return applied;
}

/**
 * An interrupted run is the one case where the cached base cannot be trusted:
 * the write may or may not have reached the server. Dropping the base sends the
 * run through the "first contact" branch, which is safe by construction
 * (identical → noop, empty local → adopt, otherwise a conflict with real rows).
 */
export function prepareSync(state: SyncState): { state: SyncState; interrupted: boolean } {
  const interrupted = state.pending !== undefined;
  return { state: interrupted ? { ...state, base: null, pending: undefined } : state, interrupted };
}

/** The state persisted before the network work starts. */
export function markRunning(state: SyncState, at: number): SyncState {
  return { ...state, pending: { at } };
}

export async function syncOnce(
  api: BookmarkApi,
  store: RemoteSnapshotStore,
  state: SyncState,
  options: { now?: () => number } = {},
): Promise<SyncOutcome> {
  const now = options.now ?? Date.now;
  const local = toSnapshot(await api.getTree());
  const remote = await store.read();

  // Nothing on the server yet: this device is the first writer.
  if (!remote) {
    await store.write(local);
    return outcome('push', [], [], 0, null, { base: local, lastSyncAt: now() });
  }

  const remoteChanges = state.base ? diffSnapshots(state.base, remote).changes : [];
  const localChanges = state.base ? diffSnapshots(state.base, local).changes : [];

  if (!state.base) {
    // First sync against an existing file: identical is safe.
    if (sameTree(local, remote)) {
      return outcome('noop', [], [], 0, null, { base: local, lastSyncAt: now() });
    }
    // A brand-new device has nothing to lose: adopting the server is a pull,
    // not a conflict. Without this branch it met a dead-end conflict box.
    if (isEmptyLibrary(local)) {
      const adopted = await adoptRemote(api, local, remote);
      return outcome('pull', [], [], adopted, null, { base: await snapshotNow(api), lastSyncAt: now() });
    }
    // Both sides hold content and there is no shared base: show the remote side
    // relative to this device so the conflict box lists real rows.
    const remoteChanges = diffSnapshots(local, remote).changes;
    return outcome('conflict', [], remoteChanges, 0, conflictEntry(now(), [], remoteChanges), state);
  }

  if (remoteChanges.length === 0 && localChanges.length === 0) {
    return outcome('noop', [], [], 0, null, { base: local, lastSyncAt: now() });
  }

  if (remoteChanges.length > 0 && localChanges.length > 0) {
    return outcome('conflict', localChanges, remoteChanges, 0, conflictEntry(now(), localChanges, remoteChanges), state);
  }

  if (remoteChanges.length > 0) {
    const toApply = diffSnapshots(local, remote).changes;
    const entry = await applyChanges(api, toApply, { label: '同步：拉取远端变更' });
    return outcome('pull', [], remoteChanges, entry.changes.length, null, {
      base: remote,
      lastSyncAt: now(),
    });
  }

  await store.write(local);
  return outcome('push', localChanges, [], 0, null, { base: local, lastSyncAt: now() });
}

function conflictEntry(at: number, localChanges: Change[], remoteChanges: Change[]): ConflictBoxEntry {
  return { at, localChanges, remoteChanges };
}

function outcome(
  action: SyncAction,
  localChanges: Change[],
  remoteChanges: Change[],
  applied: number,
  conflict: ConflictBoxEntry | null,
  nextState: SyncState,
): SyncOutcome {
  return { action, localChanges, remoteChanges, applied, conflict, nextState };
}

/**
 * Applies a conflict decision. `local` keeps what this browser has and
 * overwrites the file; `remote` brings the server's version in through
 * `applyChanges` (so it is undoable and rollback-safe like every other write).
 */
export async function resolveConflict(
  api: BookmarkApi,
  store: RemoteSnapshotStore,
  choice: 'local' | 'remote',
  options: { now?: () => number } = {},
): Promise<SyncOutcome> {
  const now = options.now ?? Date.now;
  const local = toSnapshot(await api.getTree());
  const remote = await store.read();

  if (choice === 'local' || !remote) {
    await store.write(local);
    return outcome('push', [], [], 0, null, { base: local, lastSyncAt: now() });
  }

  const toApply = diffSnapshots(local, remote).changes;
  const entry = await applyChanges(api, toApply, { label: '同步：按裁决拉取远端' });
  return outcome('pull', [], [], entry.changes.length, null, {
    base: remote,
    lastSyncAt: now(),
  });
}

/**
 * Applies only the chosen remote changes locally, then makes the local tree
 * the new base (overwriting the file). Unchosen remote changes are therefore
 * dropped on purpose — the person saw them and decided.
 */
export async function resolveSelected(
  api: BookmarkApi,
  store: RemoteSnapshotStore,
  chosen: Change[],
  options: { now?: () => number } = {},
): Promise<SyncOutcome> {
  const now = options.now ?? Date.now;
  const local = toSnapshot(await api.getTree());

  if (chosen.length === 0) {
    await store.write(local);
    return outcome('push', [], [], 0, null, { base: local, lastSyncAt: now() });
  }

  const entry = await applyChanges(api, chosen, { label: '同步：按勾选合并远端' });
  const merged = toSnapshot(await api.getTree());
  await store.write(merged);
  return outcome('pull', [], [], entry.changes.length, null, {
    base: merged,
    lastSyncAt: now(),
  });
}

export { toSyncError };