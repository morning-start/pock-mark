import type { Change, ChangeSet, Snapshot, SnapshotNode } from './types';
import { indexSnapshot } from './snapshot';
import { normalizeUrl } from './url';

/**
 * Minimal changeset that turns `base` into `target`.
 *
 * Identity rules:
 * - **a bookmark's primary key is its url.** Two nodes with the same url are
 *   the same bookmark, wherever they live and under whatever id. So a url that
 *   appears in both snapshots can only be *renamed* (title differs) or *moved*
 *   (folder differs). A url only in one side is a **remove** on that side and a
 *   **create** on the other — changing a url is deleting one bookmark and
 *   adding another.
 * - **folders (no url) keep id identity.** A folder is structural and there is
 *   no natural key, so same id is same folder.
 *
 * Order of the returned changes: removes → creates → moves → updates.
 */
export function diffSnapshots(base: Snapshot, target: Snapshot): ChangeSet {
  const before = indexSnapshot(base);
  const after = indexSnapshot(target);
  const changes: Change[] = [];

  // index bookmarks by url (lowercased, trimmed) and folders by id
  const beforeUrl = new Map<string, { node: SnapshotNode; parent: SnapshotNode | null; id: string }>();
  const beforeFolder = new Map<string, SnapshotNode>();
  for (const [id, entry] of before) {
    if (entry.node.url) beforeUrl.set(urlKey(entry.node.url), { node: entry.node, parent: entry.parent, id });
    else beforeFolder.set(id, entry.node);
  }
  const afterUrl = new Map<string, { node: SnapshotNode; parent: SnapshotNode | null; id: string }>();
  const afterFolder = new Map<string, SnapshotNode>();
  for (const [id, entry] of after) {
    if (entry.node.url) afterUrl.set(urlKey(entry.node.url), { node: entry.node, parent: entry.parent, id });
    else afterFolder.set(id, entry.node);
  }

  // --- removes ---
  // a bookmark whose url is gone from target, or a folder whose id is gone
  const removedFolderIds = new Set([...beforeFolder.keys()].filter((id) => !afterFolder.has(id)));
  const removedBookmarkIds = [...beforeUrl.keys()]
    .filter((url) => !afterUrl.has(url))
    .map((url) => beforeUrl.get(url)!.id);
  // a folder remove covers its whole subtree: drop anything *under* a removed
  // folder (its descendants report as one remove), but keep the folder itself.
  const covered = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [id, entry] of before) {
      if (entry.parent && removedFolderIds.has(entry.parent.id) && !covered.has(id)) {
        covered.add(id);
        grew = true;
      }
    }
  }
  const removedIds = [...removedBookmarkIds, ...removedFolderIds].filter((id) => !covered.has(id));
  for (const id of removedIds) changes.push({ kind: 'remove', id });

  // --- creates ---
  const seen = new Set<string>();
  for (const { node, parent } of entries(target.roots)) {
    if (node.url) {
      const url = urlKey(node.url);
      if (beforeUrl.has(url) || seen.has(url)) continue; // same bookmark, or already created
      seen.add(url);
      changes.push(bookmarkCreate(node, parent));
    } else if (!beforeFolder.has(node.id)) {
      const change: Change = {
        kind: 'create',
        tempId: node.id,
        parentId: parent?.id ?? '',
        title: node.title,
      };
      if (node.index !== undefined) change.index = node.index;
      changes.push(change);
    }
  }

  // --- moves (folder changes) ---
  const moved = new Set<string>();
  for (const { node, parent } of entries(target.roots)) {
    let beforeEntry: { node: SnapshotNode; parent: SnapshotNode | null; id: string } | undefined;
    let wasParent: SnapshotNode | null;
    if (node.url) {
      const beforeHit = beforeUrl.get(urlKey(node.url));
      if (!beforeHit) continue; // new bookmark, not a move
      beforeEntry = beforeHit;
      wasParent = beforeHit.parent;
    } else {
      if (!beforeFolder.has(node.id)) continue;
      wasParent = before.get(node.id)?.parent ?? null;
    }
    const isParent = parent?.id ?? null;
    const oldParentId = wasParent?.id ?? null;
    if (oldParentId === isParent) continue;
    const change: Change = { kind: 'move', id: node.url ? (beforeEntry!.id) : node.id, parentId: isParent ?? '' };
    if (oldParentId) change.fromParentId = oldParentId;
    if (node.index !== undefined) change.index = node.index;
    changes.push(change);
    moved.add(change.id);
  }

  changes.push(...reorderChanges(before, after, moved));

  // --- updates (title changes; a url change is a remove+create, never an update) ---
  for (const { node, parent } of entries(target.roots)) {
    if (!node.url) continue; // folders have no update here
    const beforeHit = beforeUrl.get(urlKey(node.url));
    if (!beforeHit) continue;
    const previous = beforeHit.node;
    if (previous.title === node.title) continue;
    const change: Change = { kind: 'update', id: beforeHit.id };
    change.title = node.title;
    changes.push(change);
  }

  return { changes };
}

/** Bookmark primary key: normalized url (see url.ts). */
function urlKey(url: string): string {
  return normalizeUrl(url);
}

function bookmarkCreate(node: SnapshotNode, parent: SnapshotNode | null): Change {
  const change: Change = { kind: 'create', tempId: node.id, parentId: parent?.id ?? '', title: node.title };
  if (node.url !== undefined) change.url = node.url;
  if (node.index !== undefined) change.index = node.index;
  return change;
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

/** Reorder of siblings within a folder that exists on both sides, as few moves as possible. */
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