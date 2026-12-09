import type { Change, ChangeSet, Snapshot, SnapshotNode } from './types';
import { indexSnapshot } from './snapshot';

/**
 * Minimal changeset that turns `base` into `target`.
 *
 * Rules that keep it small and safe to apply in order:
 * - a removed folder is one `remove`; its descendants are not listed again;
 * - a created folder comes before its children, and children refer to the
 *   parent by `tempId`, so the applier can substitute the real id;
 * - a node only counts as moved when its parent changed, or when it is out of
 *   order among siblings that exist in both snapshots (so inserts do not spray
 *   `move` operations across every sibling below them);
 * - title/url differences are `update`s, applied last.
 *
 * Apply order is exactly the order of the returned array: removes → creates →
 * moves → updates.
 */
export function diffSnapshots(base: Snapshot, target: Snapshot): ChangeSet {
  const before = indexSnapshot(base);
  const after = indexSnapshot(target);
  const changes: Change[] = [];

  const removedIds = [...before.keys()].filter((id) => !after.has(id));
  const removed = new Set(removedIds);
  for (const id of removedIds) {
    const parent = before.get(id)?.parent;
    if (parent && removed.has(parent.id)) continue; // covered by the folder above it
    changes.push({ kind: 'remove', id });
  }

  for (const { node, parent } of entries(target.roots)) {
    if (before.has(node.id)) continue;
    const change: Change = {
      kind: 'create',
      tempId: node.id,
      parentId: parent?.id ?? '',
      title: node.title,
    };
    if (node.url !== undefined) change.url = node.url;
    if (node.index !== undefined) change.index = node.index;
    changes.push(change);
  }

  const moved = new Set<string>();
  for (const { node, parent } of entries(target.roots)) {
    const previous = before.get(node.id);
    if (!previous) continue;
    const wasParent = previous.parent?.id ?? null;
    const isParent = parent?.id ?? null;
    if (wasParent === isParent) continue;
    const change: Change = { kind: 'move', id: node.id, parentId: isParent ?? '' };
    if (wasParent) change.fromParentId = wasParent;
    if (node.index !== undefined) change.index = node.index;
    changes.push(change);
    moved.add(node.id);
  }

  changes.push(...reorderChanges(before, after, moved));

  for (const { node } of entries(target.roots)) {
    const previous = before.get(node.id);
    if (!previous) continue;
    const titleChanged = previous.node.title !== node.title;
    const urlChanged = (previous.node.url ?? '') !== (node.url ?? '');
    if (!titleChanged && !urlChanged) continue;
    const change: Change = { kind: 'update', id: node.id };
    if (titleChanged) change.title = node.title;
    if (urlChanged && node.url !== undefined) change.url = node.url;
    changes.push(change);
  }

  return { changes };
}

interface Entry {
  node: SnapshotNode;
  parent: SnapshotNode | null;
}

function entries(nodes: SnapshotNode[], parent: SnapshotNode | null = null): Entry[] {
  const out: Entry[] = [];
  for (const node of nodes) {
    out.push({ node, parent });
    if (node.children) out.push(...entries(node.children, node));
  }
  return out;
}

/**
 * Emit the fewest moves that restore sibling order inside folders that exist in
 * both snapshots. Siblings that are new or gone are ignored — they are created
 * or removed already, and treating their insertion as "everything moved" is how
 * a diff turns a one-item change into a hundred operations.
 */
function reorderChanges(
  before: Map<string, { node: SnapshotNode; parent: SnapshotNode | null; index: number }>,
  after: Map<string, { node: SnapshotNode; parent: SnapshotNode | null; index: number }>,
  moved: Set<string>,
): Change[] {
  const changes: Change[] = [];
  const groups = new Map<string, { base: string[]; target: string[] }>();

  const keyOf = (id: string | null) => id ?? '\u0000root';

  for (const [id, entry] of before) {
    if (!after.has(id)) continue;
    const key = keyOf(entry.parent?.id ?? null);
    const group = groups.get(key) ?? { base: [], target: [] };
    group.base.push(id);
    groups.set(key, group);
  }
  for (const [id, entry] of after) {
    if (!before.has(id)) continue;
    const key = keyOf(entry.parent?.id ?? null);
    const group = groups.get(key);
    if (!group) continue;
    group.target.push(id);
  }

  for (const group of groups.values()) {
    const order = [...group.base];
    group.target.forEach((id, position) => {
      const at = order.indexOf(id);
      if (at === position) return;
      order.splice(at, 1);
      order.splice(position, 0, id);
      if (moved.has(id)) return;
      const change: Change = { kind: 'move', id, parentId: after.get(id)?.parent?.id ?? '' };
      const index = after.get(id)?.node.index;
      if (index !== undefined) change.index = index;
      changes.push(change);
    });
  }

  return changes;
}