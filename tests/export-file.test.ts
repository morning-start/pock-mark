import { describe, expect, it } from 'vitest';
import type { SnapshotNode } from '../src/lib/bookmarks/types';
import { countBookmarks, exportFileName, toNetscapeHtml } from '../src/lib/library/export-file';
import { flattenParsed, parseNetscapeBookmarks } from '../src/lib/import/netscape';

const roots: SnapshotNode[] = [
  {
    id: 'bar',
    title: '书签栏',
    children: [
      { id: 'a', title: 'Svelte & Runes', url: 'https://svelte.dev/docs?a=1&b=2' },
      { id: 'dev', title: '开发 <工具>', children: [{ id: 'b', title: 'Deno', url: 'https://deno.land' }] },
    ],
  },
  { id: 'other', title: '其他书签', children: [] },
];

describe('toNetscapeHtml', () => {
  it('writes the Netscape header and nests folders', () => {
    const html = toNetscapeHtml(roots);
    expect(html.startsWith('<!DOCTYPE NETSCAPE-Bookmark-file-1>')).toBe(true);
    expect(html).toContain('<H3 ADD_DATE="0">书签栏</H3>');
    expect(html).toContain('<DL><p>');
    expect(html).toContain('Deno');
  });

  it('escapes titles and urls', () => {
    const html = toNetscapeHtml(roots);
    expect(html).toContain('Svelte &amp; Runes');
    expect(html).toContain('https://svelte.dev/docs?a=1&amp;b=2');
    expect(html).toContain('开发 &lt;工具&gt;');
  });

  it('round-trips through our own parser without losing a bookmark', () => {
    const parsed = parseNetscapeBookmarks(toNetscapeHtml(roots));
    const bookmarks = flattenParsed(parsed).flatMap((entry) =>
      entry.node.type === 'bookmark' && entry.node.url ? [entry.node] : [],
    );
    const urls = bookmarks.map((node) => node.url).sort();
    expect(urls).toEqual(['https://deno.land', 'https://svelte.dev/docs?a=1&b=2']);
    const titles = bookmarks.map((node) => node.title);
    expect(titles).toContain('Svelte & Runes');
  });

  it('counts bookmarks and names the file by date', () => {
    expect(countBookmarks(roots)).toBe(2);
    expect(exportFileName(new Date(2026, 11, 13))).toBe('pockmark-2026-12-13.html');
  });
});