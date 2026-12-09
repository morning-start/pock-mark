/**
 * Pure data types for the bookmark layer.
 *
 * Nothing here imports `chrome.*` or `browser`: the layer must be runnable in a
 * MV3 service worker, in unit tests, and against a fake API (AGENTS.md §4 — all
 * bookmark writes go through `applyChanges()`).
 */

/** A node of the bookmark tree, free of browser API types. */
export interface SnapshotNode {
  id: string;
  parentId?: string;
  title: string;
  /** Absent for folders. */
  url?: string;
  addDate?: number;
  index?: number;
  /** Present only for folders. */
  children?: SnapshotNode[];
}

/** A point-in-time copy of the whole tree. Derived — never the source of truth. */
export interface Snapshot {
  takenAt: number;
  deviceId?: string;
  /** Top-level bookkeeping folders (bookmark bar, other bookmarks, ...). */
  roots: SnapshotNode[];
  /**
   * Id of the invisible container the browser keeps above the roots (Chrome: "0",
   * Firefox: "root________"). Empty when the host handed folders over directly.
   * Undo of a top-level removal needs it to put the folder back where it was.
   */
  rootId?: string;
}

/**
 * Structural shape of `Browser.bookmarks.BookmarkTreeNode`, declared locally so
 * this module can be tested without the extension environment.
 */
export interface TreeNodeLike {
  id: string;
  parentId?: string;
  title: string;
  url?: string;
  dateAdded?: number;
  index?: number;
  children?: TreeNodeLike[];
}

/** Create a bookmark (`url`) or a folder (no `url`) under `parentId`. */
export interface CreateChange {
  kind: 'create';
  /** References this node from later changes in the same changeset. */
  tempId: string;
  /** A real node id, or the `tempId` of another create that runs first. */
  parentId: string;
  title: string;
  url?: string;
  index?: number;
}

/** Remove a node; removing a folder removes its whole subtree. */
export interface RemoveChange {
  kind: 'remove';
  id: string;
}

export interface MoveChange {
  kind: 'move';
  id: string;
  /** The new parent folder. */
  parentId: string;
  /** The folder it moved out of, when the diff knows it. */
  fromParentId?: string;
  index?: number;
}

/** Rename and/or re-point a bookmark. At least one field must be present. */
export interface UpdateChange {
  kind: 'update';
  id: string;
  title?: string;
  url?: string;
}

export type Change = CreateChange | RemoveChange | MoveChange | UpdateChange;

export interface ChangeSet {
  changes: Change[];
}

/**
 * The write surface the layer needs. The production adapter wraps
 * `browser.bookmarks`; tests pass a fake.
 */
export interface BookmarkApi {
  /** Current tree, in the same shape `browser.bookmarks.getTree()` returns. */
  getTree(): Promise<TreeNodeLike[]>;
  create(args: { parentId: string; title: string; url?: string; index?: number }): Promise<TreeNodeLike>;
  move(id: string, args: { parentId: string; index?: number }): Promise<TreeNodeLike>;
  update(id: string, args: { title?: string; url?: string }): Promise<TreeNodeLike>;
  /** Removes a bookmark, or a folder together with everything inside it. */
  remove(id: string): Promise<void>;
}

/** One journal entry: what was applied, and what would take it back. */
export interface JournalEntry {
  id: string;
  at: number;
  label?: string;
  changes: Change[];
  inverse: Change[];
}

/** Failure raised by `applyChanges` after it rolled back. */
export class ApplyFailedError extends Error {
  readonly rolledBack: boolean;
  override readonly cause: unknown;

  constructor(message: string, cause: unknown, rolledBack: boolean) {
    super(message);
    this.name = 'ApplyFailedError';
    this.cause = cause;
    this.rolledBack = rolledBack;
  }
}