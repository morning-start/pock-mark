import type { Change } from '../bookmarks/types';
import { describeChange } from './describe';

/**
 * Git-style diff rows for a changeset: red = removed, green = added,
 * yellow = changed. The sync layer hands out Change[] and the UI needs
 * something a person can scan; this is the pure mapping between the two.
 */

export type DiffKind = 'del' | 'add' | 'mod';

export interface DiffRow {
  /** Stable key for the row across renders (id or a synthetic one). */
  key: string;
  kind: DiffKind;
  /** e.g. "书签栏 / Dev" — the folder the node lives in (or used to). */
  path: string;
  /** Human label: title for create/update, id tail for move/remove. */
  label: string;
  /** The page url, when the change carries one (create/update). */
  url?: string;
  /** The underlying change, kept so the row can be acted on later. */
  change: Change;
}

const KIND_OF: Record<Change['kind'], DiffKind> = {
  create: 'add',
  move: 'mod',
  update: 'mod',
  remove: 'del',
};

/** Folder trail of the change's target, derived from ids when titles are missing. */
function pathOf(change: Change, resolveTitle: (id: string) => string | null): string {
  if ('parentId' in change && change.parentId) {
    const title = resolveTitle(change.parentId);
    return title ? `${title}` : `#${short(change.parentId)}`;
  }
  return '';
}

export function diffRows(changes: Change[], resolveTitle: (id: string) => string | null = () => null): DiffRow[] {
  return changes.map((change) => ({
    key: changeKey(change),
    kind: KIND_OF[change.kind],
    path: pathOf(change, resolveTitle),
    label: describeChange(change).label,
    url: change.kind === 'create' || change.kind === 'update' ? change.url : undefined,
    change,
  }));
}

/** Two changes are the same row when they act on the same node. */
function changeKey(change: Change): string {
  const id = change.kind === 'create' ? change.tempId : change.id;
  return change.kind === 'create' ? `create:${id}` : `${change.kind}:${id}`;
}

function short(id: string): string {
  return id.length > 8 ? id.slice(-6) : id;
}

/** Counts for a summary chip: `+2 ~1 -1`. */
export function diffStats(rows: DiffRow[]): { add: number; mod: number; del: number } {
  const stats = { add: 0, mod: 0, del: 0 };
  for (const row of rows) stats[row.kind] += 1;
  return stats;
}