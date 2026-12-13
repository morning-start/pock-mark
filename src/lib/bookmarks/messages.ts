import type { Change, ChangeSet, Snapshot } from './types';

/**
 * Message contract between the manager/popup and the service worker. Every
 * bookmark write in the product goes through `bookmarks:apply`; the worker owns
 * the single `UndoStack`.
 */
export type BookmarkRequest =
  | { type: 'bookmarks:snapshot' }
  | { type: 'bookmarks:diff'; target: Snapshot }
  | { type: 'bookmarks:apply'; changes: Change[]; label?: string }
  | { type: 'bookmarks:undo' }
  | { type: 'library:importBrowser' }
  | { type: 'library:exportTargets' }
  | { type: 'library:export'; targetId: string }
  | { type: 'library:duplicates' }
  | { type: 'library:dedupe' }
  | { type: 'library:exportFile' }
  | { type: 'library:browserDiff' };

export interface BookmarkOk<T> {
  ok: true;
  data: T;
}

export interface BookmarkErr {
  ok: false;
  error: string;
}

export type BookmarkReply<T> = BookmarkOk<T> | BookmarkErr;

export interface SnapshotReply {
  snapshot: Snapshot;
}

export interface DiffReply {
  changes: ChangeSet['changes'];
}

export interface LibraryDuplicateGroup {
  url: string;
  count: number;
  titles: string[];
  locations: string[];
}

export interface LibraryDuplicatesReply {
  groups: LibraryDuplicateGroup[];
  total: number;
}

export interface LibraryBrowserDiffReply {
  changes: Change[];
  added: number;
  folders: number;
  skipped: number;
}

export interface LibraryExportFileReply {
  html: string;
  count: number;
}

export interface LibraryDedupeReply {
  removed: number;
  groups: number;
}

export interface LibraryExportTargetsReply {
  folders: { id: string; path: string }[];
}

export interface LibraryExportReply {
  added: number;
  skipped: number;
  folders: number;
}

export interface LibraryImportReply {
  added: number;
  skipped: number;
  folders: number;
}

export interface ApplyReply {
  entryId: string;
  applied: number;
  undoLabel: string | null;
}