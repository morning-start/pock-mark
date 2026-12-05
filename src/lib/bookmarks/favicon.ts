/**
 * Bookmark icons.
 *
 * Chrome exposes a private endpoint for page icons — `_favicon/?pageUrl=…` —
 * but only when the extension declares the `favicon` permission, and only in
 * Chrome. Firefox has no such API, so there the function returns null and the
 * UI falls back to a letter tile rather than emitting a broken image.
 */

export const FAVICON_SIZE = 32;

/** Pages that can have an icon; anything else (javascript:, chrome://) gets none. */
export function isIconEligible(url: string | undefined): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url);
}

export interface FaviconDeps {
  /** `browser.runtime.getURL`; injected so tests do not need the extension. */
  getURL: (path: string) => string;
  isFirefox?: boolean;
}

export function faviconUrl(url: string | undefined, deps: FaviconDeps): string | null {
  if (!isIconEligible(url)) return null;
  if (deps.isFirefox) return null;
  const query = new URLSearchParams({ pageUrl: url!, size: String(FAVICON_SIZE) });
  return deps.getURL(`/_favicon/?${query.toString()}`);
}

/** First letter (or the host's first letter) shown when there is no icon. */
export function initialOf(title: string | undefined, url: string | undefined): string {
  const trimmed = (title ?? '').trim();
  if (trimmed) return [...trimmed][0]?.toUpperCase() ?? '·';
  try {
    const host = new URL(url ?? '').hostname.replace(/^www\./, '');
    return host[0]?.toUpperCase() ?? '·';
  } catch {
    // Not a parseable url: still better to show its first character than a dot.
    const raw = (url ?? '').trim();
    return raw ? raw.charAt(0).toUpperCase() : '·';
  }
}
