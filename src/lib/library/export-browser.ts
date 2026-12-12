import type { Change, Snapshot, SnapshotNode } from '../bookmarks/types';
import { normalizeUrl } from '../bookmarks/url';

/**
 * One-way export: the Pockmark library → the browser's bookmarks.
 *
 * Rules (design 04 §2):
 * - only adds; nothing in the browser is ever removed or overwritten;
 * - a url the browser already has is skipped, because the url is the identity (D1);
 * - a folder with the same title under the same parent is reused, not duplicated;
 * - parents are emitted before children so the applier can substitute temp ids.
 */

export interface BrowserFolderOption {
  id: string;
  /** "书签栏 / 开发" — what the picker shows. */
  path: string;
}

export function collectBrowserFolders(snapshot: Snapshot): BrowserFolderOption[] {
  const out: BrowserFolderOption[] = [];
  const visit = (nodes: SnapshotNode[], trail: string[]) => {
    for (const node of nodes) {
      if (node.url) continue;
      const path = [...trail, node.title];
      out.push({ id: node.id, path: path.join(' / ') });
      if (node.children) visit(node.children, path);
    }
  };
  visit(snapshot.roots, []);
  return out;
}

export interface BrowserExportPlan {
  changes: Change[];
  added: number;
  skipped: number;
  folders: number;
}

export function planBrowserExport(library: Snapshot, browser: Snapshot, targetId: string): BrowserExportPlan {
  const taken = new Set<string>();
  const collect = (nodes: SnapshotNode[]) => {
    for (const node of nodes) {
      if (node.url) taken.add(normalizeUrl(node.url));
      else if (node.children) collect(node.children);
    }
  };
  collect(browser.roots);

  /** title → id, per parent folder, seeded from what the browser already has. */
  const byParent = new Map<string, Map<string, string>>();
  const register = (parentId: string, title: string, id: string) => {
    const bucket = byParent.get(parentId) ?? new Map<string, string>();
    bucket.set(title, id);
    byParent.set(parentId, bucket);
  };
  const lookup = (parentId: string, title: string) => byParent.get(parentId)?.get(title) ?? null;
  const seed = (nodes: SnapshotNode[], parentId: string) => {
    for (const node of nodes) {
      if (node.url) continue;
      register(parentId, node.title, node.id);
      if (node.children) seed(node.children, node.id);
    }
  };
  seed(browser.roots, browser.rootId ?? '0');

  const changes: Change[] = [];
  let added = 0;
  let skipped = 0;
  let folders = 0;

  const folderFor = (parentId: string, title: string, nodeId: string): string => {
    const hit = lookup(parentId, title);
    if (hit) return hit;
    const tempId = `exp-${nodeId}`;
    changes.push({ kind: 'create', tempId, parentId, title });
    register(parentId, title, tempId);
    folders += 1;
    return tempId;
  };

  const visit = (nodes: SnapshotNode[], parentId: string) => {
    for (const node of nodes) {
      if (node.url) {
        const key = normalizeUrl(node.url);
        if (taken.has(key)) {
          skipped += 1;
          continue;
        }
        taken.add(key);
        changes.push({ kind: 'create', tempId: `exp-b-${node.id}`, parentId, title: node.title, url: node.url });
        added += 1;
        continue;
      }
      const target = folderFor(parentId, node.title, node.id);
      if (node.children) visit(node.children, target);
    }
  };

  // The library's roots are containers ("书签栏"/"其他书签"); exporting them as
  // folders under the chosen target would double-nest, so their children go in.
  for (const root of library.roots) {
    if (root.children) visit(root.children, targetId);
  }

  return { changes, added, skipped, folders };
}
