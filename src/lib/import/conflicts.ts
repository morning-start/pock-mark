import type { Snapshot, SnapshotNode } from '../bookmarks/types';
import { setSelected, type DraftNode } from './draft';

/**
 * What the file would collide with in the browser's current tree.
 *
 * The comparison is intentionally simple and explainable: same url, and whether
 * the nearest folder title in the file matches the nearest folder title in the
 * browser. It is a prompt for the person to look, not an authority.
 */

export type ConflictKind = 'exists-same-folder' | 'exists-other-folder' | 'title-differs';

export interface Conflict {
  draftId: string;
  kind: ConflictKind;
  existingId: string;
  existingFolder: string;
  existingTitle: string;
  draftTitle: string;
}

export interface ConflictSummary {
  total: number;
  sameFolder: number;
  otherFolder: number;
  titleDiffers: number;
}

interface ExistingEntry {
  id: string;
  title: string;
  folder: string;
}

export function detectConflicts(nodes: DraftNode[], snapshot: Snapshot): Map<string, Conflict> {
  const existing = indexExisting(snapshot);
  const found = new Map<string, Conflict>();

  const visit = (list: DraftNode[], folderTitle: string) => {
    for (const node of list) {
      if (node.kind === 'folder') {
        visit(node.children, node.title);
        continue;
      }
      if (!node.url) continue;
      const hit = existing.get(node.url);
      if (!hit) continue;

      const kind: ConflictKind =
        hit.title !== node.title
          ? 'title-differs'
          : hit.folder.toLowerCase() === folderTitle.toLowerCase()
            ? 'exists-same-folder'
            : 'exists-other-folder';

      found.set(node.id, {
        draftId: node.id,
        kind,
        existingId: hit.id,
        existingFolder: hit.folder,
        existingTitle: hit.title,
        draftTitle: node.title,
      });
    }
  };

  visit(nodes, '');
  return found;
}

function indexExisting(snapshot: Snapshot): Map<string, ExistingEntry> {
  const map = new Map<string, ExistingEntry>();
  const visit = (nodes: SnapshotNode[], folder: string) => {
    for (const node of nodes) {
      if (node.url) {
        if (!map.has(node.url)) map.set(node.url, { id: node.id, title: node.title, folder });
        continue;
      }
      visit(node.children ?? [], node.title);
    }
  };
  visit(snapshot.roots, '');
  return map;
}

/** Duplicates start unselected: importing a second copy is the exception, not the default. */
export function deselectConflicts(nodes: DraftNode[], conflicts: Map<string, Conflict>): DraftNode[] {
  let next = nodes;
  for (const draftId of conflicts.keys()) next = setSelected(next, draftId, false);
  return next;
}

export function summarizeConflicts(conflicts: Map<string, Conflict>): ConflictSummary {
  const summary: ConflictSummary = { total: 0, sameFolder: 0, otherFolder: 0, titleDiffers: 0 };
  for (const conflict of conflicts.values()) {
    summary.total += 1;
    if (conflict.kind === 'exists-same-folder') summary.sameFolder += 1;
    else if (conflict.kind === 'exists-other-folder') summary.otherFolder += 1;
    else summary.titleDiffers += 1;
  }
  return summary;
}
