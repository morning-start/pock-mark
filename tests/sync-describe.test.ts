import { describe, expect, it } from 'vitest';
import { describeChange, describeChanges } from '../src/lib/sync/describe';

describe('describeChange', () => {
  it('labels a created bookmark with its title', () => {
    expect(describeChange({ kind: 'create', tempId: 't', parentId: 'p', title: 'Deno', url: 'https://deno.land' })).toEqual({
      kind: 'create',
      label: 'Deno',
    });
  });

  it('marks a created folder', () => {
    const row = describeChange({ kind: 'create', tempId: 't', parentId: 'p', title: 'Dev' });
    expect(row.label).toBe('Dev（文件夹）');
  });

  it('trims a long id to its tail', () => {
    expect(describeChange({ kind: 'move', id: 'abcdef123456', parentId: 'p' }).label).toBe('#123456');
    expect(describeChange({ kind: 'remove', id: 'short' }).label).toBe('#short');
  });

  it('uses the new title for an update', () => {
    expect(describeChange({ kind: 'update', id: '123456789', title: 'Renamed' }).label).toBe('Renamed');
  });

  it('maps a whole changeset', () => {
    const rows = describeChanges([
      { kind: 'create', tempId: 't', parentId: 'p', title: 'A', url: 'https://a.test' },
      { kind: 'remove', id: '123456789' },
    ]);
    expect(rows.map((row) => row.kind)).toEqual(['create', 'remove']);
  });
});
