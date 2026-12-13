import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/lib/bookmarks/types';
import { markRunning, prepareSync } from '../src/lib/sync/sync';

const base: Snapshot = { takenAt: 1, roots: [{ id: 'bar', title: 'Bar', children: [] }] };

describe('prepareSync', () => {
  it('trusts the base when the previous run finished', () => {
    const state = { base, lastSyncAt: 5 };
    expect(prepareSync(state)).toEqual({ state, interrupted: false });
  });

  it('drops the base when the previous run died mid-flight', () => {
    const state = markRunning({ base, lastSyncAt: 5 }, 9);
    const prepared = prepareSync(state);
    expect(prepared.interrupted).toBe(true);
    expect(prepared.state.base).toBeNull();
    expect(prepared.state.pending).toBeUndefined();
  });

  it('marks a run as running without touching the base', () => {
    const marked = markRunning({ base, lastSyncAt: 5 }, 42);
    expect(marked.pending).toEqual({ at: 42 });
    expect(marked.base).toBe(base);
  });
});
