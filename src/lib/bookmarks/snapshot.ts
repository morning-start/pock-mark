import type { Snapshot, SnapshotNode, TreeNodeLike } from './types';

/**
 * Turn the browser's tree into a pure snapshot.
 *
 * Chrome returns a single invisible root (`{ id: '0', title: '', children: [...] }`)
 * whose children are the bookmark bar, "other bookmarks" and (on mobile) the
 * mobile folder. Firefox does the same with `root________`. Some hosts and
 * fixtures hand the folders over directly. Both shapes must work, so the
 * invisible root is unwrapped when it is clearly a container.
 */
export function toSnapshot(
  tree: TreeNodeLike[],
  options: { takenAt?: number; deviceId?: string } = {},
): Snapshot {
  const unwrapped = unwrapInvisibleRoot(tree);
  const roots = unwrapped.map(normalize);
  return {
    takenAt: options.takenAt ?? Date.now(),
    ...(options.deviceId === undefined ? {} : { deviceId: options.deviceId }),
    roots,
    ...(unwrapped === tree ? {} : { rootId: tree[0]?.id }),
  };
}

function unwrapInvisibleRoot(tree: TreeNodeLike[]): TreeNodeLike[] {
  if (tree.length !== 1) return tree;
  const [only] = tree;
  if (!only || only.url || only.title !== '') return tree;
  return only.children ?? [];
}

/** Copy a node and its descendants; the result shares no references with the input. */
export function normalize(node: TreeNodeLike): SnapshotNode {
  const copy: SnapshotNode = { id: node.id, title: node.title };
  if (node.parentId !== undefined) copy.parentId = node.parentId;
  if (node.url !== undefined) copy.url = node.url;
  if (node.dateAdded !== undefined) copy.addDate = node.dateAdded;
  if (node.index !== undefined) copy.index = node.index;
  if (node.children !== undefined) copy.children = node.children.map(normalize);
  return copy;
}

/** Depth-first walk, parents before children. */
export function walk(
  nodes: SnapshotNode[],
  visit: (node: SnapshotNode, depth: number, parent: SnapshotNode | null) => void,
  depth = 0,
  parent: SnapshotNode | null = null,
): void {
  for (const node of nodes) {
    visit(node, depth, parent);
    if (node.children) walk(node.children, visit, depth + 1, node);
  }
}

export function flatten(nodes: SnapshotNode[]): SnapshotNode[] {
  const out: SnapshotNode[] = [];
  walk(nodes, (node) => out.push(node));
  return out;
}

export function countNodes(snapshot: Snapshot): { bookmarks: number; folders: number } {
  let bookmarks = 0;
  let folders = 0;
  walk(snapshot.roots, (node) => {
    if (node.url) bookmarks += 1;
    else folders += 1;
  });
  return { bookmarks, folders };
}

export interface IndexedNode {
  node: SnapshotNode;
  parent: SnapshotNode | null;
  index: number;
}

/** id → node with its parent and sibling position, for diffing and undo. */
export function indexSnapshot(snapshot: Snapshot): Map<string, IndexedNode> {
  const map = new Map<string, IndexedNode>();
  for (const root of snapshot.roots) {
    map.set(root.id, { node: root, parent: null, index: root.index ?? 0 });
    if (root.children) {
      root.children.forEach((child, index) => {
        map.set(child.id, { node: child, parent: root, index: child.index ?? index });
        walkInto(child, root, map);
      });
    }
  }
  return map;
}

function walkInto(node: SnapshotNode, parent: SnapshotNode, map: Map<string, IndexedNode>): void {
  if (!node.children) return;
  node.children.forEach((child, index) => {
    map.set(child.id, { node: child, parent: node, index: child.index ?? index });
    walkInto(child, node, map);
  });
}

/** Find one node by id without building the whole index. */
export function findNode(snapshot: Snapshot, id: string): SnapshotNode | null {
  return indexSnapshot(snapshot).get(id)?.node ?? null;
}

/** True when the two snapshots describe the same tree (ignoring `takenAt`). */
export function sameTree(a: Snapshot, b: Snapshot): boolean {
  return stableKey(a) === stableKey(b);
}

/**
 * Same tree ignoring ids. Undo cannot reuse ids — `browser.bookmarks.create`
 * always mints a new one — so a restored subtree is compared on shape, titles,
 * urls and order.
 */
export function sameStructure(a: Snapshot, b: Snapshot): boolean {
  return shapeKey(a) === shapeKey(b);
}

function shapeKey(snapshot: Snapshot): string {
  const parts: string[] = [];
  walk(snapshot.roots, (node) => {
    parts.push(`${node.title}|${node.url ?? ''}`);
  });
  return parts.join('\n');
}

function stableKey(snapshot: Snapshot): string {
  const parts: string[] = [];
  walk(snapshot.roots, (node) => {
    parts.push(`${node.id}|${node.title}|${node.url ?? ''}`);
  });
  return parts.join('\n');
}
