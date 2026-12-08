import type { Change, Snapshot, SnapshotNode } from '../bookmarks/types';
import type { Suggestion } from './schema';

/**
 * Turns suggestions into something a person reviews before anything is written.
 *
 * AGENTS.md §9 forbids applying agent output directly, so this module produces
 * two things: a list of "from folder → to folder" rows for the UI, and the
 * `Change[]` that `applyChanges()` would run once the person confirms. Folders
 * the model invents are created with `tempId`s that the moves reference.
 */

export type PreviewAction = 'move' | 'new-folder' | 'keep';

export interface PreviewItem {
  bookmarkId: string;
  title: string;
  url: string;
  currentFolder: string;
  targetFolder: string;
  confidence: number;
  reason: string;
  action: PreviewAction;
}

export interface Preview {
  items: PreviewItem[];
  newFolders: string[];
  changes: Change[];
}

interface Located {
  node: SnapshotNode;
  parentId: string;
  parentTitle: string;
}

export function buildPreview(snapshot: Snapshot, suggestions: Suggestion[]): Preview {
  const located = indexByid(snapshot.roots);
  const folders = indexFolders(snapshot.roots);
  const items: PreviewItem[] = [];
  const changes: Change[] = [];
  const newFolders: string[] = [];
  /** Folders this batch creates; a second bookmark into one is still "new folder". */
  const createdHere = new Set<string>();

  // New folders hang off the first root (the bookmark bar) by default.
  const homeRoot = snapshot.roots[0]?.id ?? snapshot.rootId ?? '0';
  let position = 0;

  for (const suggestion of suggestions) {
    const hit = located.get(suggestion.id);
    if (!hit) continue;

    const targetKey = suggestion.folder.trim().toLowerCase();
    const existing = folders.get(targetKey);
    const sameFolder = hit.parentTitle.trim().toLowerCase() === targetKey;

    items.push({
      bookmarkId: suggestion.id,
      title: hit.node.title,
      url: hit.node.url ?? '',
      currentFolder: hit.parentTitle,
      targetFolder: suggestion.folder.trim(),
      confidence: suggestion.confidence,
      reason: suggestion.reason,
      action: sameFolder ? 'keep' : existing && !createdHere.has(existing) ? 'move' : 'new-folder',
    });

    if (sameFolder) continue;

    let parentId: string;
    if (existing) {
      parentId = existing;
    } else {
      const tempId = `agent:folder:${targetKey}`;
      if (!newFolders.some((name) => name.toLowerCase() === targetKey)) {
        newFolders.push(suggestion.folder.trim());
        changes.push({
          kind: 'create',
          tempId,
          parentId: homeRoot,
          title: suggestion.folder.trim(),
          index: position,
        });
        position += 1;
        folders.set(targetKey, tempId);
        createdHere.add(tempId);
      }
      parentId = tempId;
    }

    changes.push({ kind: 'move', id: suggestion.id, parentId });
  }

  return { items, newFolders, changes };
}

function indexByid(nodes: SnapshotNode[], parentId = '', parentTitle = '', out = new Map<string, Located>()) {
  for (const node of nodes) {
    if (node.url) out.set(node.id, { node, parentId, parentTitle });
    else indexByid(node.children ?? [], node.id, node.title, out);
  }
  return out;
}

function indexFolders(nodes: SnapshotNode[], out = new Map<string, string>()): Map<string, string> {
  for (const node of nodes) {
    if (node.url) continue;
    const key = node.title.trim().toLowerCase();
    if (key && !out.has(key)) out.set(key, node.id);
    indexFolders(node.children ?? [], out);
  }
  return out;
}
/**
 * Narrows a preview to the rows the person kept ticked. A folder that was going
 * to be created just for a deselected bookmark would otherwise be created empty,
 * so creates survive only when some kept move still points at them.
 */
export function changesFor(preview: Preview, selectedIds: ReadonlySet<string>): Change[] {
  const moves = preview.changes.filter(
    (change) => change.kind === 'move' && selectedIds.has(change.id),
  );
  const usedParents = new Set(moves.map((change) => (change.kind === 'move' ? change.parentId : '')));
  const creates = preview.changes.filter(
    (change) => change.kind === 'create' && usedParents.has(change.tempId),
  );
  return [...creates, ...moves];
}