import type { Change, SnapshotNode } from '../bookmarks/types';
import { normalizeUrl } from '../bookmarks/url';

/**
 * Duplicate-url cleanup for the library.
 *
 * The library treats the url as the bookmark's identity (design D1), so two
 * nodes with the same url are one bookmark that got in twice — usually from an
 * import before dedupe, or from a merge that predates the identity rule. This
 * module only *plans*: the person sees the groups, and the removal goes through
 * `applyChanges`, so it is undoable like every other write.
 */

export interface DuplicateNode {
  id: string;
  title: string;
  /** Folder trail, e.g. "书签栏 / 开发". */
  path: string;
}

export interface DuplicateGroup {
  /** Normalized url — the identity. */
  url: string;
  nodes: DuplicateNode[];
}

/** Groups of nodes that share a url, in tree order; singles are not returned. */
export function findDuplicateGroups(roots: SnapshotNode[]): DuplicateGroup[] {
  const byUrl = new Map<string, DuplicateNode[]>();
  const visit = (nodes: SnapshotNode[], trail: string[]) => {
    for (const node of nodes) {
      if (node.url) {
        const key = normalizeUrl(node.url);
        const bucket = byUrl.get(key) ?? [];
        bucket.push({ id: node.id, title: node.title, path: trail.join(' / ') });
        byUrl.set(key, bucket);
        continue;
      }
      if (node.children) visit(node.children, [...trail, node.title]);
    }
  };
  visit(roots, []);

  const groups: DuplicateGroup[] = [];
  for (const [url, nodes] of byUrl) {
    if (nodes.length > 1) groups.push({ url, nodes });
  }
  return groups;
}

export interface DedupePlan {
  changes: Change[];
  removed: number;
  groups: number;
}

/**
 * Keep the first occurrence in tree order and remove the rest. First-wins is
 * deliberate: it is stable, explainable, and matches what the import boundary
 * already does (a url that is already there is skipped).
 */
export function planDedupe(groups: DuplicateGroup[]): DedupePlan {
  const changes: Change[] = [];
  let removed = 0;
  for (const group of groups) {
    const [, ...rest] = group.nodes;
    for (const node of rest) {
      changes.push({ kind: 'remove', id: node.id });
      removed += 1;
    }
  }
  return { changes, removed, groups: groups.length };
}
