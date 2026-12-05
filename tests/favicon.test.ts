import { describe, expect, it } from 'vitest';
import { FAVICON_SIZE, faviconUrl, initialOf, isIconEligible } from '../src/lib/bookmarks/favicon';

const deps = { getURL: (path: string) => `chrome-extension://abc${path}` };

describe('isIconEligible', () => {
  it('accepts http and https', () => {
    expect(isIconEligible('https://svelte.dev')).toBe(true);
    expect(isIconEligible('http://example.com')).toBe(true);
  });

  it('rejects everything else', () => {
    for (const url of [undefined, '', 'javascript:void(0)', 'chrome://settings', 'file:///a.html', 'ftp://h/x']) {
      expect(isIconEligible(url), String(url)).toBe(false);
    }
  });
});

describe('faviconUrl', () => {
  it('builds the chrome favicon endpoint with an encoded page url', () => {
    const url = faviconUrl('https://svelte.dev/docs?a=1', deps);
    expect(url).toBe(
      `chrome-extension://abc/_favicon/?pageUrl=${encodeURIComponent('https://svelte.dev/docs?a=1').replace(/%20/g, '+')}&size=${FAVICON_SIZE}`,
    );
  });

  it('returns null for a non-http url', () => {
    expect(faviconUrl('chrome://settings', deps)).toBeNull();
  });

  it('returns null on Firefox, which has no favicon api', () => {
    expect(faviconUrl('https://svelte.dev', { ...deps, isFirefox: true })).toBeNull();
  });
});

describe('initialOf', () => {
  it('uses the first letter of the title', () => {
    expect(initialOf('svelte', 'https://svelte.dev')).toBe('S');
  });

  it('falls back to the host when the title is blank', () => {
    expect(initialOf('  ', 'https://www.example.com/x')).toBe('E');
  });

  it('never throws on a broken url', () => {
    expect(initialOf('', 'not a url')).toBe('N');
    expect(initialOf('', undefined)).toBe('·');
  });
});
