/**
 * Relative time for bookmark rows ("3 个月前").
 * Kept pure so the wording lives in one place and can be tested without a DOM.
 */

export interface TimeParts {
  unit: 'now' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';
  value: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

export function timeParts(timestamp: number | null | undefined, now: number): TimeParts | null {
  if (!timestamp || !Number.isFinite(timestamp)) return null;
  const delta = Math.max(0, now - timestamp);
  if (delta < MINUTE) return { unit: 'now', value: 0 };
  if (delta < HOUR) return { unit: 'minute', value: Math.floor(delta / MINUTE) };
  if (delta < DAY) return { unit: 'hour', value: Math.floor(delta / HOUR) };
  if (delta < WEEK) return { unit: 'day', value: Math.floor(delta / DAY) };
  if (delta < MONTH) return { unit: 'week', value: Math.floor(delta / WEEK) };
  if (delta < YEAR) return { unit: 'month', value: Math.floor(delta / MONTH) };
  return { unit: 'year', value: Math.floor(delta / YEAR) };
}

/** Epoch ms from a bookmark's ADD_DATE, which is seconds in most exports. */
export function toEpochMs(addDate: number | undefined): number | null {
  if (!addDate || !Number.isFinite(addDate)) return null;
  return addDate < 1e12 ? addDate * 1000 : addDate;
}
