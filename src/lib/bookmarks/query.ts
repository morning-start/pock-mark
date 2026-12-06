import type { SnapshotNode } from './types';

/**
 * Pure view-model helpers for the manager. Kept out of the component so the
 * search and the "open vs select" row model can be tested without a DOM.
 */

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

export function matchesNode(node: SnapshotNode, query: string): boolean {
  const needle = normalizeQuery(query);
  if (!needle) return true;
  return (
    node.title.toLowerCase().includes(needle) ||
    (node.url ?? '').toLowerCase().includes(needle)
  );
}

/**
 * Keep matching bookmarks and the folders that still contain one. Folders with
 * no surviving descendant disappear, so a search never leaves an empty shell.
 */
export function filterTree(nodes: SnapshotNode[], query: string): SnapshotNode[] {
  if (!normalizeQuery(query)) return nodes;
  const out: SnapshotNode[] = [];
  for (const node of nodes) {
    if (node.url) {
      if (matchesNode(node, query)) out.push(node);
      continue;
    }
    const children = filterTree(node.children ?? [], query);
    if (children.length > 0) out.push({ ...node, children });
  }
  return out;
}

export interface Row {
  node: SnapshotNode;
  depth: number;
}

/** Folders first as headers, bookmarks underneath, depth-first. */
export function flattenRows(nodes: SnapshotNode[], depth = 0): Row[] {
  const rows: Row[] = [];
  for (const node of nodes) {
    rows.push({ node, depth });
    if (node.children?.length) rows.push(...flattenRows(node.children, depth + 1));
  }
  return rows;
}

export function countBookmarks(nodes: SnapshotNode[]): number {
  let total = 0;
  for (const node of nodes) {
    if (node.url) total += 1;
    else total += countBookmarks(node.children ?? []);
  }
  return total;
}

/** Short label under a bookmark title; falls back to the raw url. */
export function domainOf(url: string | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '') || url;
  } catch {
    return url;
  }
}
export interface PathBookmark {
  node: SnapshotNode;
  /** Folder trail, e.g. "书签栏 / Dev". Empty for top-level bookmarks. */
  path: string;
}

/** Every bookmark with its folder trail, depth-first — the manager's list model. */
export function collectBookmarks(nodes: SnapshotNode[], trail: string[] = [], out: PathBookmark[] = []): PathBookmark[] {
  for (const node of nodes) {
    if (node.url) {
      out.push({ node, path: trail.join(' / ') });
      continue;
    }
    const nextTrail = node.title ? [...trail, node.title] : trail;
    collectBookmarks(node.children ?? [], nextTrail, out);
  }
  return out;
}
