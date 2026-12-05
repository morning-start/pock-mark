import type {
  BookmarkApi,
  Change,
  CreateChange,
  JournalEntry,
  SnapshotNode,
} from './types';
import { ApplyFailedError } from './types';
import { indexSnapshot, toSnapshot } from './snapshot';

/** Raised before any write when a changeset cannot possibly be applied. */
export class InvalidChangesetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidChangesetError';
  }
}

export interface ApplyOptions {
  label?: string;
  now?: () => number;
  uuid?: () => string;
}

function defaultUuid(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Apply a changeset through the injected API and return the journal entry that
 * can take it back. This is the single write path for bookmarks (AGENTS.md §4):
 * manager UI, sync and the agent all go through here.
 *
 * Guarantees:
 * - validated before the first write, so a bad changeset changes nothing;
 * - applied in the given order (the diff already ordered it);
 * - on failure, every applied step is rolled back in reverse and
 *   `ApplyFailedError` says whether the rollback itself succeeded.
 */
export async function applyChanges(
  api: BookmarkApi,
  changes: Change[],
  options: ApplyOptions = {},
): Promise<JournalEntry> {
  const planned = normalizeChanges(changes);
  const current = toSnapshot(await api.getTree());
  const before = indexSnapshot(current);
  validate(planned, before, current.rootId);

  const idMap = new Map<string, string>();
  const undoBlocks: Change[][] = [];

  try {
    for (const change of planned) {
      undoBlocks.push(await executeOne(api, change, idMap, before));
    }
  } catch (cause) {
    const inverse = settle(reverse(undoBlocks));
    const rolledBack = await rollback(api, inverse);
    throw new ApplyFailedError(
      `applyChanges failed on step ${undoBlocks.length + 1}: ${messageOf(cause)}`,
      cause,
      rolledBack,
    );
  }

  return {
    id: (options.uuid ?? defaultUuid)(),
    at: (options.now ?? Date.now)(),
    ...(options.label === undefined ? {} : { label: options.label }),
    changes: planned,
    inverse: settle(reverse(undoBlocks)),
  };
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** Undo blocks run in reverse; inside a block the order still matters. */
function reverse(blocks: Change[][]): Change[] {
  return blocks.slice().reverse().flat();
}

/**
 * Drop work that cancels itself out: a node created and then removed in the
 * same changeset never needs to exist, and an update immediately followed by
 * an update of the same node only needs the last one.
 */
export function normalizeChanges(changes: Change[]): Change[] {
  const out: Change[] = [];
  const created = new Set<string>();

  for (const change of changes) {
    if (change.kind === 'create') created.add(change.tempId);
    if (change.kind === 'remove' && created.has(change.id)) {
      const index = out.findIndex((c) => c.kind === 'create' && c.tempId === change.id);
      if (index >= 0) {
        out.splice(index, 1);
        created.delete(change.id);
        continue;
      }
    }
    if (change.kind === 'update') {
      const previous = out.findIndex((c) => c.kind === 'update' && c.id === change.id);
      if (previous >= 0) {
        out.splice(previous, 1, change);
        continue;
      }
    }
    out.push(change);
  }
  return out;
}

function validate(changes: Change[], before: Map<string, unknown>, rootId?: string): void {
  const pending = new Set<string>();
  const isParent = (id: string) => before.has(id) || pending.has(id) || id === '' || id === rootId;
  for (const change of changes) {
    switch (change.kind) {
      case 'create':
        if (!isParent(change.parentId)) {
          throw new InvalidChangesetError(
            `create "${change.tempId}" points at unknown parent "${change.parentId}"`,
          );
        }
        if (!change.title) throw new InvalidChangesetError(`create "${change.tempId}" has no title`);
        pending.add(change.tempId);
        break;
      case 'remove':
        if (!before.has(change.id) && !pending.has(change.id)) {
          throw new InvalidChangesetError(`remove points at unknown node "${change.id}"`);
        }
        if (pending.has(change.id)) pending.delete(change.id);
        break;
      case 'move':
        if (!before.has(change.id) && !pending.has(change.id)) {
          throw new InvalidChangesetError(`move points at unknown node "${change.id}"`);
        }
        if (!isParent(change.parentId)) {
          throw new InvalidChangesetError(
            `move targets unknown parent "${change.parentId}"`,
          );
        }
        break;
      case 'update':
        if (!before.has(change.id) && !pending.has(change.id)) {
          throw new InvalidChangesetError(`update points at unknown node "${change.id}"`);
        }
        if (change.title === undefined && change.url === undefined) {
          throw new InvalidChangesetError(`update for "${change.id}" changes nothing`);
        }
        break;
    }
  }
}

interface IndexEntry {
  node: SnapshotNode;
  parent: SnapshotNode | null;
  index: number;
}

/** Run one change and return the block that would undo it. */
async function executeOne(
  api: BookmarkApi,
  change: Change,
  idMap: Map<string, string>,
  before: Map<string, IndexEntry> | null,
): Promise<Change[]> {
  const resolve = (id: string) => idMap.get(id) ?? id;

  switch (change.kind) {
    case 'create': {
      const created = await api.create({
        parentId: resolve(change.parentId),
        title: change.title,
        ...(change.url === undefined ? {} : { url: change.url }),
        ...(change.index === undefined ? {} : { index: change.index }),
      });
      idMap.set(change.tempId, created.id);
      return [{ kind: 'remove', id: created.id }];
    }
    case 'remove': {
      // During rollback there is no `before` snapshot to rebuild from; the block
      // is only needed on the forward path.
      const entry = before?.get(change.id) ?? null;
      if (before && !entry) {
        throw new InvalidChangesetError(`remove: "${change.id}" is not in the snapshot`);
      }
      await api.remove(change.id);
      if (!entry) return [];
      return restoreBlock(entry.node, entry.parent?.id ?? entry.node.parentId ?? '');
    }
    case 'move': {
      const entry = before?.get(change.id) ?? null;
      if (before && !entry) {
        throw new InvalidChangesetError(`move: "${change.id}" is not in the snapshot`);
      }
      await api.move(change.id, {
        parentId: resolve(change.parentId),
        ...(change.index === undefined ? {} : { index: change.index }),
      });
      if (!entry) return [];
      const back: Change = {
        kind: 'move',
        id: change.id,
        parentId: entry.parent?.id ?? entry.node.parentId ?? '',
      };
      if (entry.node.index !== undefined) back.index = entry.node.index;
      return [back];
    }
    case 'update': {
      const entry = before?.get(change.id) ?? null;
      if (before && !entry) {
        throw new InvalidChangesetError(`update: "${change.id}" is not in the snapshot`);
      }
      await api.update(change.id, {
        ...(change.title === undefined ? {} : { title: change.title }),
        ...(change.url === undefined ? {} : { url: change.url }),
      });
      if (!entry) return [];
      const back: Change = { kind: 'update', id: change.id };
      if (change.title !== undefined) back.title = entry.node.title;
      if (change.url !== undefined) back.url = entry.node.url ?? '';
      return [back];
    }
  }
}

/** Creates that rebuild a removed subtree, parents first, under `parentId`. */
function restoreBlock(node: SnapshotNode, parentId: string, prefix = 'restore'): Change[] {
  const out: Change[] = [];
  const visit = (current: SnapshotNode, parent: string, path: string) => {
    const change: CreateChange = {
      kind: 'create',
      tempId: `${prefix}:${path}`,
      parentId: parent,
      title: current.title,
    };
    if (current.url !== undefined) change.url = current.url;
    if (current.index !== undefined) change.index = current.index;
    out.push(change);
    current.children?.forEach((child, position) =>
      visit(child, change.tempId, `${path}/${position}`),
    );
  };
  visit(node, parentId, node.id);
  return out;
}

function settle(changes: Change[]): Change[] {
  return changes;
}

/** Best-effort rollback; returns whether every inverse step applied. */
async function rollback(api: BookmarkApi, inverse: Change[]): Promise<boolean> {
  const idMap = new Map<string, string>();
  try {
    for (const change of inverse) await executeOne(api, change, idMap, null);
    return true;
  } catch {
    return false;
  }
}

/** Undo a journal entry by applying its inverse. */
export async function undo(api: BookmarkApi, entry: JournalEntry, options: ApplyOptions = {}): Promise<JournalEntry> {
  return applyChanges(api, entry.inverse, { ...options, label: `undo:${entry.id}` });
}
