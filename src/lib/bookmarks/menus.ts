import type { Snapshot, SnapshotNode } from './types';
import { sameUrl } from './url';

/**
 * Pure model behind the context menu. The background only translates this into
 * `browser.menus.create` calls, so the ordering rules are testable without a
 * browser and cannot drift from what the person sees.
 */

export interface MenuFolder {
  id: string;
  title: string;
  /** Bookmarks directly inside; used to rank the menu. */
  count: number;
}

export const MENU_FOLDER_LIMIT = 5;

/** Folders ranked by how many bookmarks live in them, most useful first. */
export function topFolders(snapshot: Snapshot, limit = MENU_FOLDER_LIMIT): MenuFolder[] {
  const folders: MenuFolder[] = [];
  const walk = (nodes: SnapshotNode[]) => {
    for (const node of nodes) {
      if (node.url) continue;
      const count = (node.children ?? []).filter((child) => child.url).length;
      folders.push({ id: node.id, title: node.title, count });
      walk(node.children ?? []);
    }
  };
  walk(snapshot.roots);
  return folders
    .map((folder, index) => ({ folder, index }))
    .sort((a, b) => b.folder.count - a.folder.count || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.folder);
}

/**
 * Recent folders first (they were just used), then the ranked ones, deduped.
 * Ids that no longer exist are skipped — a deleted folder must not become a
 * dead menu item.
 */
export function orderMenuFolders(
  ranked: MenuFolder[],
  recentIds: string[],
  limit = MENU_FOLDER_LIMIT,
): MenuFolder[] {
  const byId = new Map(ranked.map((folder) => [folder.id, folder]));
  const out: MenuFolder[] = [];
  for (const id of recentIds) {
    const folder = byId.get(id);
    if (folder) out.push(folder);
    if (out.length >= limit) return out;
  }
  for (const folder of ranked) {
    if (out.length >= limit) break;
    if (!out.some((picked) => picked.id === folder.id)) out.push(folder);
  }
  return out;
}

export interface MenuPlan {
  folders: MenuFolder[];
  /** True when there is nowhere to save yet: the menu must offer "new folder". */
  empty: boolean;
}

export function buildMenuPlan(
  snapshot: Snapshot,
  options: { limit?: number; recentIds?: string[] } = {},
): MenuPlan {
  const limit = options.limit ?? MENU_FOLDER_LIMIT;
  const ranked = topFolders(snapshot, limit * 3);
  const folders = orderMenuFolders(ranked, options.recentIds ?? [], limit);
  return { folders, empty: folders.length === 0 };
}

/** The bookmark with this url, anywhere in the tree — the idempotency check. */
export function findBookmarkByUrl(snapshot: Snapshot, url: string): SnapshotNode | null {
  const walk = (nodes: SnapshotNode[]): SnapshotNode | null => {
    for (const node of nodes) {
      if (node.url && sameUrl(node.url, url)) return node;
      if (node.children) {
        const hit = walk(node.children);
        if (hit) return hit;
      }
    }
    return null;
  };
  return walk(snapshot.roots);
}
