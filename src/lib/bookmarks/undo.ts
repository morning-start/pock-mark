import type { BookmarkApi, JournalEntry } from './types';
import { applyChanges, type ApplyOptions } from './actions';

/**
 * Bounded undo history over journal entries.
 *
 * The stack holds what was applied, not what should be applied next: undoing
 * pops an entry and applies its inverse through the same single write path.
 * Undo of a creation removes a node; undo of a removal recreates the subtree
 * with new ids (the browser never lets a caller choose an id).
 */
export class UndoStack {
  private readonly entries: JournalEntry[] = [];

  constructor(private readonly limit = 50) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('UndoStack limit must be a positive integer');
  }

  get size(): number {
    return this.entries.length;
  }

  /** Oldest entry is dropped once the limit is reached. */
  push(entry: JournalEntry): void {
    this.entries.push(entry);
    while (this.entries.length > this.limit) this.entries.shift();
  }

  peek(): JournalEntry | null {
    return this.entries[this.entries.length - 1] ?? null;
  }

  pop(): JournalEntry | null {
    return this.entries.pop() ?? null;
  }

  /** Label of the entry that `undoLast` would take back. */
  describeLast(): string | null {
    const entry = this.peek();
    if (!entry) return null;
    return entry.label ?? `${entry.changes.length} 项变更`;
  }

  clear(): void {
    this.entries.length = 0;
  }

  /** Applies the inverse of the most recent entry; null when nothing is left. */
  async undoLast(api: BookmarkApi, options: ApplyOptions = {}): Promise<JournalEntry | null> {
    const entry = this.pop();
    if (!entry) return null;
    return applyChanges(api, entry.inverse, { ...options, label: `undo:${entry.id}` });
  }
}
