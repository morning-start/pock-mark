import { describe, expect, it } from 'vitest';
import { timeParts, toEpochMs } from '../src/lib/bookmarks/time';

const NOW = 1_800_000_000_000;

describe('timeParts', () => {
  it('reports "now" for anything under a minute', () => {
    expect(timeParts(NOW - 5_000, NOW)).toEqual({ unit: 'now', value: 0 });
  });

  it('steps through the units', () => {
    expect(timeParts(NOW - 5 * 60_000, NOW)).toEqual({ unit: 'minute', value: 5 });
    expect(timeParts(NOW - 3 * 3_600_000, NOW)).toEqual({ unit: 'hour', value: 3 });
    expect(timeParts(NOW - 2 * 86_400_000, NOW)).toEqual({ unit: 'day', value: 2 });
    expect(timeParts(NOW - 10 * 86_400_000, NOW)).toEqual({ unit: 'week', value: 1 });
    expect(timeParts(NOW - 90 * 86_400_000, NOW)).toEqual({ unit: 'month', value: 3 });
    expect(timeParts(NOW - 800 * 86_400_000, NOW)).toEqual({ unit: 'year', value: 2 });
  });

  it('treats a future date as now', () => {
    expect(timeParts(NOW + 5_000, NOW)).toEqual({ unit: 'now', value: 0 });
  });

  it('returns null without a timestamp', () => {
    expect(timeParts(undefined, NOW)).toBeNull();
    expect(timeParts(0, NOW)).toBeNull();
  });
});

describe('toEpochMs', () => {
  it('lifts seconds to milliseconds', () => {
    expect(toEpochMs(1_700_000_000)).toBe(1_700_000_000_000);
  });

  it('leaves milliseconds alone', () => {
    expect(toEpochMs(1_700_000_000_000)).toBe(1_700_000_000_000);
  });

  it('returns null for junk', () => {
    expect(toEpochMs(undefined)).toBeNull();
    expect(toEpochMs(0)).toBeNull();
  });
});
