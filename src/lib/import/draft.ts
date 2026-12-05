import type { ParsedNode } from './netscape';

/**
 * A parsed bookmark file turned into something a person can review.
 *
 * The draft is an immutable tree: every mutation returns a new tree, so the
 * wizard can keep "before" and "after" around for undo-free cancel. Folders do
 * not carry their own checkbox state — it is derived from their bookmarks, which
 * is why the folder checkbox reads all / some / none.
 */

export type FolderState = 'all' | 'some' | 'none';

export interface DraftNode {
  /** Stable across re-renders: derived from the position in the file, not from a counter. */
  id: string;
  kind: 'folder' | 'bookmark';
  title: string;
  url?: string;
  /** Raw ADD_DATE from the file (seconds or milliseconds — see {@link toEpochMs}). */
  addDate?: number;
  parentId: string | null;
  depth: number;
  children: DraftNode[];
  /** Only meaningful for bookmarks; folders derive it. */
  selected: boolean;
}

/** Turn the parser output into a draft where every bookmark starts selected. */
export function buildDraft(parsed: ParsedNode[]): DraftNode[] {
  const build = (nodes: ParsedNode[], parentId: string | null, depth: number, prefix: string): DraftNode[] =>
    nodes.map((node, index) => {
      const id = `${prefix}${index}`;
      if (node.type === 'folder') {
        return {
          id,
          kind: 'folder',
          title: node.title,
          parentId,
          depth,
          selected: true,
          children: build(node.children, id, depth + 1, `${id}-`),
          ...(node.addDate === undefined ? {} : { addDate: node.addDate }),
        };
      }
      return {
        id,
        kind: 'bookmark',
        title: node.title,
        url: node.url,
        parentId,
        depth,
        selected: true,
        children: [],
        ...(node.addDate === undefined ? {} : { addDate: node.addDate }),
      };
    });

  return build(parsed, null, 0, 'n');
}

export interface DraftRow {
  node: DraftNode;
  state: FolderState;
}

/** Depth-first rows for rendering, with the computed folder state. */
export function flattenDraft(nodes: DraftNode[]): DraftRow[] {
  const rows: DraftRow[] = [];
  const visit = (list: DraftNode[]) => {
    for (const node of list) {
      rows.push({ node, state: node.kind === 'folder' ? folderState(node) : node.selected ? 'all' : 'none' });
      if (node.children.length) visit(node.children);
    }
  };
  visit(nodes);
  return rows;
}

export function bookmarksOf(nodes: DraftNode[]): DraftNode[] {
  const out: DraftNode[] = [];
  const visit = (list: DraftNode[]) => {
    for (const node of list) {
      if (node.kind === 'bookmark') out.push(node);
      if (node.children.length) visit(node.children);
    }
  };
  visit(nodes);
  return out;
}

export function folderState(node: DraftNode): FolderState {
  const bookmarks = bookmarksOf(node.children);
  if (bookmarks.length === 0) return node.selected ? 'all' : 'none';
  const selected = bookmarks.filter((b) => b.selected).length;
  if (selected === 0) return 'none';
  if (selected === bookmarks.length) return 'all';
  return 'some';
}

export interface SelectionStats {
  total: number;
  selected: number;
  folders: number;
}

export function selectionStats(nodes: DraftNode[]): SelectionStats {
  const bookmarks = bookmarksOf(nodes);
  let folders = 0;
  const countFolders = (list: DraftNode[]) => {
    for (const node of list) {
      if (node.kind === 'folder') folders += 1;
      if (node.children.length) countFolders(node.children);
    }
  };
  countFolders(nodes);
  return {
    total: bookmarks.length,
    selected: bookmarks.filter((b) => b.selected).length,
    folders,
  };
}

function mapTree(nodes: DraftNode[], visit: (node: DraftNode) => DraftNode | null): DraftNode[] {
  const out: DraftNode[] = [];
  for (const node of nodes) {
    const next = visit(node);
    if (!next) continue;
    // Recurse into the node the visitor returned: a folder visit may already
    // have rewritten its subtree, and walking the original children would
    // silently throw those rewrites away.
    out.push(next.children.length ? { ...next, children: mapTree(next.children, visit) } : next);
  }
  return out;
}

/** Set one node (bookmark, or every bookmark under a folder) to `selected`. */
export function setSelected(nodes: DraftNode[], id: string, selected: boolean): DraftNode[] {
  const applyToFolder = (node: DraftNode): DraftNode => ({
    ...node,
    selected,
    children: node.children.map((child) =>
      child.kind === 'folder' ? applyToFolder(child) : { ...child, selected },
    ),
  });

  return mapTree(nodes, (node) => {
    if (node.id !== id) return node;
    return node.kind === 'folder' ? applyToFolder(node) : { ...node, selected };
  });
}

/** Folder checkbox behaviour: everything on → off, otherwise → on. */
export function toggleSelected(nodes: DraftNode[], id: string): DraftNode[] {
  const target = findNode(nodes, id);
  if (!target) return nodes;
  const next = target.kind === 'folder' ? folderState(target) !== 'all' : !target.selected;
  return setSelected(nodes, id, next);
}

/** Select / deselect every bookmark that matches, ignoring folders themselves. */
export function selectWhere(
  nodes: DraftNode[],
  predicate: (node: DraftNode) => boolean,
  selected = true,
): DraftNode[] {
  return mapTree(nodes, (node) =>
    node.kind === 'bookmark' && predicate(node) ? { ...node, selected } : node,
  );
}

export function findNode(nodes: DraftNode[], id: string): DraftNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const hit = findNode(node.children, id);
    if (hit) return hit;
  }
  return null;
}

/** ADD_DATE is seconds in most exports and milliseconds in a few; normalise for filtering. */
export function toEpochMs(addDate: number | undefined): number | null {
  if (addDate === undefined || !Number.isFinite(addDate) || addDate <= 0) return null;
  return addDate < 1e12 ? addDate * 1000 : addDate;
}

export function byDomain(domain: string): (node: DraftNode) => boolean {
  const needle = domain.trim().toLowerCase();
  return (node) => {
    if (!node.url) return false;
    try {
      return new URL(node.url).hostname.replace(/^www\./, '').toLowerCase().includes(needle);
    } catch {
      return node.url.toLowerCase().includes(needle);
    }
  };
}

export function addedBetween(fromMs: number | null, toMs: number | null): (node: DraftNode) => boolean {
  return (node) => {
    const at = toEpochMs(node.addDate);
    if (at === null) return false;
    if (fromMs !== null && at < fromMs) return false;
    if (toMs !== null && at > toMs) return false;
    return true;
  };
}

/** Distinct domains present in the draft, most frequent first — drives the filter chips. */
export function domainsOf(nodes: DraftNode[]): { domain: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const node of bookmarksOf(nodes)) {
    if (!node.url) continue;
    let host = '';
    try {
      host = new URL(node.url).hostname.replace(/^www\./, '');
    } catch {
      host = node.url;
    }
    counts.set(host, (counts.get(host) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
}
