import { describe, expect, it } from 'vitest';
import {
  countParsed,
  decodeEntities,
  flattenParsed,
  parseNetscapeBookmarks,
  type ParsedBookmark,
  type ParsedFolder,
  type ParsedNode,
} from '../src/lib/import/netscape';

function asFolder(node: ParsedNode | undefined): ParsedFolder {
  if (!node || node.type !== 'folder') throw new Error('expected a folder node');
  return node;
}

function asBookmark(node: ParsedNode | undefined): ParsedBookmark {
  if (!node || node.type !== 'bookmark') throw new Error('expected a bookmark node');
  return node;
}

const CHROME_EXPORT = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file.
     It will be read and overwritten.
     DO NOT EDIT! -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1700000000" LAST_MODIFIED="1700000100" PERSONAL_TOOLBAR_FOLDER="true">书签栏</H3>
    <DL><p>
        <DT><A HREF="https://svelte.dev/docs" ADD_DATE="1700000001">Svelte Docs &amp; Tutorial</A>
        <DT><H3 ADD_DATE="1700000002">Dev</H3>
        <DL><p>
            <DT><A HREF="https://wxt.dev" ADD_DATE="1700000003">WXT</A>
        </DL><p>
    </DL><p>
    <DT><H3 ADD_DATE="1700000002">Other</H3>
    <DL><p>
        <DT><A HREF="https://example.com/a?x=1&amp;y=2">Example</A>
    </DL><p>
</DL><p>`;

describe('decodeEntities', () => {
  it('decodes named and numeric entities', () => {
    expect(decodeEntities('a &amp; b')).toBe('a & b');
    expect(decodeEntities('&lt;tag&gt;')).toBe('<tag>');
    expect(decodeEntities('&#65;&#x42;')).toBe('AB');
  });

  it('leaves unknown entities untouched', () => {
    expect(decodeEntities('&bogus;')).toBe('&bogus;');
  });
});

describe('parseNetscapeBookmarks', () => {
  const tree = parseNetscapeBookmarks(CHROME_EXPORT);

  it('parses the top-level folders', () => {
    expect(tree).toHaveLength(2);
    const toolbar = asFolder(tree[0]);
    expect(toolbar.title).toBe('书签栏');
    expect(toolbar.toolbar).toBe(true);
    expect(toolbar.addDate).toBe(1700000000);
    expect(toolbar.lastModified).toBe(1700000100);
    expect(asFolder(tree[1]).title).toBe('Other');
  });

  it('parses bookmarks with decoded titles and urls', () => {
    const first = asFolder(tree[0]);
    expect(asBookmark(first.children[0])).toMatchObject({
      type: 'bookmark',
      title: 'Svelte Docs & Tutorial',
      url: 'https://svelte.dev/docs',
      addDate: 1700000001,
    });
    expect(asBookmark(asFolder(tree[1]).children[0]).url).toBe(
      'https://example.com/a?x=1&y=2',
    );
  });

  it('keeps nested folders', () => {
    const dev = asFolder(asFolder(tree[0]).children[1]);
    expect(dev.title).toBe('Dev');
    expect(dev.children).toHaveLength(1);
    expect(asBookmark(dev.children[0])).toMatchObject({
      title: 'WXT',
      url: 'https://wxt.dev',
    });
  });

  it('counts nodes', () => {
    expect(countParsed(tree)).toEqual({ bookmarks: 3, folders: 3 });
  });

  it('flattens with depth', () => {
    const flat = flattenParsed(tree);
    // 书签栏 → [bookmark, Dev → [bookmark]], Other → [bookmark]
    expect(flat.map(({ depth }) => depth)).toEqual([0, 1, 1, 2, 0, 1]);
  });

  it('returns an empty tree for empty or unrelated input', () => {
    expect(parseNetscapeBookmarks('')).toEqual([]);
    expect(parseNetscapeBookmarks('<html><body>nope</body></html>')).toEqual([]);
  });

  it('skips anchors without href instead of throwing', () => {
    const nodes = parseNetscapeBookmarks('<DL><p><DT><A ADD_DATE="1">broken</A></DL><p>');
    expect(nodes).toEqual([]);
  });

  it('parses Safari-style exports with descriptions and tags', () => {
    const safari = `<DL><p>
      <DT><A HREF="https://example.org" ADD_DATE="1700000000" TAGS="dev,tools">Org</A>
      <DD>A short description
    </DL><p>`;
    const nodes = parseNetscapeBookmarks(safari);
    expect(asBookmark(nodes[0])).toMatchObject({
      type: 'bookmark',
      tags: ['dev', 'tools'],
      description: 'A short description',
    });
  });

  it('does not leak a description onto the next bookmark', () => {
    const nodes = parseNetscapeBookmarks(
      '<DL><p><DT><A HREF="https://a.test">A</A><DD>first</DT>' +
        '<DT><A HREF="https://b.test">B</A></DL><p>',
    );
    expect(nodes).toHaveLength(2);
    expect(asBookmark(nodes[0]).description).toBe('first');
    expect(asBookmark(nodes[1]).description).toBeUndefined();
  });
});
