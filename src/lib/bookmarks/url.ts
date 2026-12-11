/**
 * One definition of "the same bookmark", per design decision D1: the url is the
 * primary key, so every comparison goes through this normalization.
 */
export function normalizeUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/$/, '');
}

export function sameUrl(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  return normalizeUrl(a) === normalizeUrl(b);
}
