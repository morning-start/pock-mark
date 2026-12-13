import type { Change, Snapshot, SnapshotNode } from '../bookmarks/types';
import { normalizeUrl } from '../bookmarks/url';

/**
 * One-way merge: browser bookmarks → the Pockmark library.
 *
 * Rules:
 * - the browser never loses anything here (this only reads it);
 * - a url already in the library is skipped, because the url is the identity (D1);
 * - a folder is reused when one with the same title already sits under the same
 *   parent, otherwise it is created once and later siblings point at its tempId;
 * - parents are emitted before children, so `applyChanges` can substitute ids.
 */

export interface BrowserImportPlan {
  changes: Change[];
  added: number;
  skipped: number;
  folders: number;
}

export function planBrowserImport(library: Snapshot, browser: Snapshot): BrowserImportPlan {
  const knownUrls = new Set<string>();
  const collect = (nodes: SnapshotNode[]) => {
    for (const node of nodes) {
      if (node.url) knownUrls.add(normalizeUrl(node.url));
      else if (node.children) collect(node.children);
    }
  };
  collect(library.roots);

  const folderIndex = new Map<string, Map<string, string>>();
  const remember = (parentId: string, title: string, id: string) => {
    const bucket = folderIndex.get(parentId) ?? new Map<string, string>();
    bucket.set(title, id);
    folderIndex.set(parentId, bucket);
  };
  const forget = (parentId: string, title: string): string | null => {
    const bucket = folderIndex.get(parentId);
    const hit = bucket?.get(title) ?? null;
    if (bucket && !bucket.has(title)) return null;
    return hit;
  };
  const seed = (nodes: SnapshotNode[], parentId: string) => {
    for (const node of nodes) {
      if (node.url) continue;
      remember(parentId, node.title, node.id);
      if (node.children) seed(node.children, node.id);
    }
  };
  const roots = library.roots;
  const rootIds = roots.map((root) => root.id);
  for (const root of roots) {
    remember(library.rootId ?? 'lib-root', root.title, root.id);
    if (root.children) seed(root.children, root.id);
  }

  const changes: Change[] = [];
  let added = 0;
  let skipped = 0;
  let folders = 0;

  const targetFor = (index: number, browserRoot: SnapshotNode): string => {
    const byIndex = rootIds[index];
    if (byIndex) return byIndex;
    // Browser has more roots than the library: put them under the first root.
    const revisit = roots[0];
    if (revisit) return revisit.id;
    // No library roots at all — anchor on the root container.
    const created = `imp-root-${browserRoot.id}`;
    remember(library.rootId ?? 'lib-root', browserRoot.title, created);
    changes.push({ kind: 'create', tempId: created, parentId: library.rootId ?? 'lib-root', title: browserRoot.title });
    rootIds.push(created);
    folders += 1;
    return created;
  };

  const visit = (nodes: SnapshotNode[], parentId: string) => {
    for (const node of nodes) {
      if (node.url) {
        const key = normalizeUrl(node.url);
        if (knownUrls.has(key)) {
          skipped += 1;
          continue;
        }
        knownUrls.add(key);
        changes.push({
          kind: 'create',
          tempId: `imp-${node.id}`,
          parentId,
          title: node.title,
          url: node.url,
        });
        added += 1;
        continue;
      }

      const reused = forget(parentId, node.title);
      let folderId = reused;
      if (!folderId) {
        folderId = `imp-f-${node.id}`;
        remember(parentId, node.title, folderId);
        changes.push({ kind: 'create', tempId: folderId, parentId, title: node.title });
        folders += 1;
      }
      if (node.children) visit(node.children, folderId);
    }
  };

  browser.roots.forEach((root, index) => {
    const parentId = targetFor(index, root);
    if (root.children) visit(root.children, parentId);
  });

  return { changes, added, skipped, folders };
}
/**
 * Selective merge: keep only the chosen creates, and drop any whose parent
 * folder was itself dropped — a child cannot be applied without its parent.
 */
export function filterPlanChanges(changes: Change[], keep: ReadonlySet<string>): Change[] {
  const kept = new Set<string>();
  const out: Change[] = [];
  // Parents are emitted before children, so one pass in order is enough.
  for (const change of changes) {
    if (change.kind !== 'create') {
      out.push(change);
      continue;
    }
    const parentIsTemp = change.parentId.startsWith('imp-');
    if (parentIsTemp && !kept.has(change.parentId)) continue;
    if (change.url === undefined) {
      if (!keep.has(change.tempId)) continue;
      kept.add(change.tempId);
      out.push(change);
      continue;
    }
    if (!keep.has(change.tempId)) continue;
    out.push(change);
  }
  return out;
}
