import type { Change } from '../bookmarks/types';
import { bookmarksOf, type DraftNode } from './draft';

/**
 * Turn the reviewed draft into the changeset `applyChanges()` will write.
 *
 * Only selected bookmarks are imported. Folders are recreated when
 * `preserveStructure` is on (and skipped when nothing under them is selected),
 * so importing a file never leaves empty shells behind. Folder ids are
 * `tempId`s that the applier substitutes with the real ids it gets back.
 */

export interface ImportPlanOptions {
  /** Folder the import lands in. */
  targetFolderId: string;
  /** true = rebuild the folder structure from the file, false = flat into target. */
  preserveStructure: boolean;
}

export interface ImportPlan {
  changes: Change[];
  folders: number;
  bookmarks: number;
  /** Bookmarks left unselected — shown so the wizard can say what it will not import. */
  skipped: number;
}

export function planImport(nodes: DraftNode[], options: ImportPlanOptions): ImportPlan {
  const changes: Change[] = [];
  const total = bookmarksOf(nodes).length;
  let folders = 0;
  let bookmarks = 0;

  const walk = (list: DraftNode[], parentId: string) => {
    let position = 0;
    for (const node of list) {
      if (node.kind === 'folder') {
        const selectedBelow = bookmarksOf(node.children).some((child) => child.selected);
        if (!selectedBelow) continue;
        if (!options.preserveStructure) {
          walk(node.children, parentId);
          continue;
        }
        const tempId = `import:folder:${node.id}`;
        changes.push({
          kind: 'create',
          tempId,
          parentId,
          title: node.title,
          index: position,
        });
        position += 1;
        folders += 1;
        walk(node.children, tempId);
        continue;
      }

      if (!node.selected || !node.url) continue;
      changes.push({
        kind: 'create',
        tempId: `import:bookmark:${node.id}`,
        parentId,
        title: node.title,
        url: node.url,
        index: position,
      });
      position += 1;
      bookmarks += 1;
    }
  };

  walk(nodes, options.targetFolderId);
  // Counted from the draft rather than per branch: a folder with nothing
  // selected is skipped before its bookmarks are ever visited.
  return { changes, folders, bookmarks, skipped: total - bookmarks };
}
