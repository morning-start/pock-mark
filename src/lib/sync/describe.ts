import type { Change } from '../bookmarks/types';

/**
 * Human rows for a changeset, used by the conflict box. The changeset is the
 * only thing the sync layer hands out, so this is where "create/move/remove"
 * becomes something a person can read before choosing a side.
 */

export type ChangeKind = 'create' | 'move' | 'remove' | 'update';

export interface ChangeRow {
  kind: ChangeKind;
  /** Short text: the title when the change carries one, else a node reference. */
  label: string;
}

export function describeChange(change: Change): ChangeRow {
  switch (change.kind) {
    case 'create':
      return { kind: 'create', label: change.url ? change.title : `${change.title}（文件夹）` };
    case 'move':
      return { kind: 'move', label: change.fromParentId ? `#${short(change.id)}` : `#${short(change.id)}` };
    case 'remove':
      return { kind: 'remove', label: `#${short(change.id)}` };
    case 'update':
      return { kind: 'update', label: change.title ?? `#${short(change.id)}` };
    default:
      return { kind: 'update', label: '?' };
  }
}

export function describeChanges(changes: Change[]): ChangeRow[] {
  return changes.map(describeChange);
}

/** Long browser ids are unreadable; the tail is enough to tell two rows apart. */
function short(id: string): string {
  return id.length > 8 ? id.slice(-6) : id;
}