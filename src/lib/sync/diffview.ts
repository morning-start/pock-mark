import type { Change, Snapshot } from '../bookmarks/types';
import { indexSnapshot } from '../bookmarks/snapshot';
import { describeChange } from './describe';

/**
 * Git-style diff rows for a changeset: red = removed, green = added,
 * yellow = changed. The sync layer hands out Change[] and the UI needs
 * something a person can scan; this is the pure mapping between the two.
 */

export type DiffKind = 'del' | 'add' | 'mod';

export interface DiffRow {
  /** Stable key for the row across renders (id or a synthetic one). */
  key: string;
  kind: DiffKind;
  /** Full folder trail, e.g. "书签栏 / 开发 / 前端框架" — where the node lives (or did). */
  path: string;
  /** The folder a move leaves, when known ("书签栏 / 开发"). */
  fromPath?: string;
  /** Human label: title for create/update, id tail for move/remove. */
  label: string;
  /** The page url, when the change carries one (create/update). */
  url?: string;
  /** The underlying change, kept so the row can be acted on later. */
  change: Change;
}

const KIND_OF: Record<Change['kind'], DiffKind> = {
  create: 'add',
  move: 'mod',
  update: 'mod',
  remove: 'del',
};

/**
 * Folder path of a node id inside a snapshot, walking parentId up to a root.
 * Returns "书签栏 / 开发 / 前端框架"; an unknown id yields "#<tail>".
 */
/** id 节点的直接父目录 id（快照里）。 */
function parentOf(snapshot: Snapshot, id: string): string | undefined {
  return indexSnapshot(snapshot).get(id)?.parent?.id;
}

export function folderPath(snapshot: Snapshot, id: string | undefined): string {
  if (!id) return '';
  const index = indexSnapshot(snapshot);
  const trail: string[] = [];
  let current = index.get(id);
  const seen = new Set<string>();
  while (current) {
    if (seen.has(current.node.id)) break; // safety against a cycle
    seen.add(current.node.id);
    trail.unshift(current.node.title);
    current = current.parent ? index.get(current.parent.id) : undefined;
  }
  return trail.filter(Boolean).join(' / ');
}

export function diffRows(
  changes: Change[],
  resolveTitle: (id: string) => string | null = () => null,
  snapshot: Snapshot | null = null,
): DiffRow[] {
  const fullPath = (id: string | undefined) => (snapshot ? folderPath(snapshot, id) : '');
  // 本次变更里新建的文件夹：tempId → 标题，供 move 指向新文件夹时拼出路径
  const createdFolders = new Map<string, string>();
  for (const change of changes) {
    if (change.kind === 'create' && !change.url) createdFolders.set(change.tempId, change.title);
  }
  const resolvePath = (parentId: string | undefined, isTemp: boolean) => {
    if (!parentId) return '';
    const viaSnapshot = fullPath(parentId);
    if (viaSnapshot) return viaSnapshot;
    // 父目录是本次新建的文件夹：用 create 链拼（可能多层）
    if (isTemp && createdFolders.has(parentId)) {
      return createdFolders.get(parentId) ?? '';
    }
    return '';
  };
  return changes.map((change) => {
    // 一律显示"变更作用的节点所在文件夹的完整路径"：
    // create/move 的目标父目录 = change.parentId；remove/update 走 change.id 反查它的父目录
    const isMoveToNew = change.kind === 'move' && createdFolders.has(change.parentId);
    const parentId =
      change.kind === 'create' || change.kind === 'move'
        ? change.parentId
        : change.kind === 'update' || change.kind === 'remove'
          ? (snapshot ? parentOf(snapshot, change.id) : undefined)
          : undefined;
    // move/remove 的 change 只有 id；用快照反查节点标题，比 "#尾" 可读
    let label = describeChange(change).label;
    if ((change.kind === 'move' || change.kind === 'remove') && snapshot) {
      const title = indexSnapshot(snapshot).get(change.id)?.node.title;
      if (title) label = title;
    }
    return {
      key: changeKey(change),
      kind: KIND_OF[change.kind],
      path: resolvePath(parentId, isMoveToNew),
      fromPath: change.kind === 'move' && change.fromParentId ? fullPath(change.fromParentId) : undefined,
      label,
      url: change.kind === 'create' || change.kind === 'update' ? change.url : undefined,
      change,
    };
  });
}

/** Two changes are the same row when they act on the same node. */
function changeKey(change: Change): string {
  const id = change.kind === 'create' ? change.tempId : change.id;
  return change.kind === 'create' ? `create:${id}` : `${change.kind}:${id}`;
}

function short(id: string): string {
  return id.length > 8 ? id.slice(-6) : id;
}

/** Counts for a summary chip: `+2 ~1 -1`. */
export function diffStats(rows: DiffRow[]): { add: number; mod: number; del: number } {
  const stats = { add: 0, mod: 0, del: 0 };
  for (const row of rows) stats[row.kind] += 1;
  return stats;
}