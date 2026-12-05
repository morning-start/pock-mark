/**
 * Parser for the Netscape bookmark file format (`bookmarks.html`), the export
 * format shared by Chrome, Edge, Brave, Firefox and Safari.
 *
 * The parser is deliberately DOM-free so it can run in a MV3 service worker,
 * in unit tests, and on user-supplied files without ever instantiating an HTML
 * document (see AGENTS.md §5: imported HTML must never be executed or attached
 * to a document).
 */

export interface ParsedBookmark {
  type: 'bookmark';
  title: string;
  url: string;
  /** Raw `ADD_DATE` value (seconds since epoch, or ms when the source used ms). */
  addDate?: number;
  icon?: string;
  tags?: string[];
  description?: string;
}

export interface ParsedFolder {
  type: 'folder';
  title: string;
  addDate?: number;
  lastModified?: number;
  children: ParsedNode[];
  /** True for the personal toolbar root (`PERSONAL_TOOLBAR_FOLDER="true"`). */
  toolbar?: boolean;
  description?: string;
}

export type ParsedNode = ParsedBookmark | ParsedFolder;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
};

/** Decode the handful of entities browsers actually emit in bookmark exports. */
export function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[body.toLowerCase()] ?? match;
  });
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_][\w-]*)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const name = m[1];
    const value = m[2];
    if (!name || value === undefined) continue;
    attrs[name.toUpperCase()] = decodeEntities(value);
  }
  return attrs;
}

function toNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : undefined;
}

function cleanText(input: string): string {
  return decodeEntities(input.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

/**
 * Parse a Netscape bookmark document into a tree of folders and bookmarks.
 * Unknown or malformed tags are skipped rather than throwing: browser exports
 * vary slightly and a single stray tag should not lose the whole file.
 */
export function parseNetscapeBookmarks(html: string): ParsedNode[] {
  const root: ParsedFolder = { type: 'folder', title: '', children: [] };
  const stack: ParsedNode[][] = [root.children];

  let pendingFolder: ParsedFolder | null = null;
  let capture: 'folder' | 'bookmark' | 'description' | null = null;
  let captureAttrs: Record<string, string> = {};
  let buffer = '';
  let lastNode: ParsedNode | null = null;

  const current = (): ParsedNode[] => stack[stack.length - 1] ?? root.children;

  /**
   * Tokenized on tags only; anything between tags is either captured text or
   * (for `<DD>` descriptions) attached to the node emitted just before it.
   */
  const tagRe = /<\s*(\/?)\s*([A-Za-z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let match: RegExpExecArray | null;
  let cursor = 0;

  const flushText = (text: string) => {
    if (!capture) return;
    buffer += text;
  };

  /**
   * `<DD>` descriptions are not closed by a matching tag in any real export;
   * the description ends where the next tag begins. Commit whatever has been
   * buffered so far to the node that preceded it.
   */
  const commitDescription = () => {
    if (capture !== 'description') return;
    const text = cleanText(buffer);
    if (text && lastNode) lastNode.description = text;
    capture = null;
    buffer = '';
  };

  while ((match = tagRe.exec(html)) !== null) {
    flushText(html.slice(cursor, match.index));
    cursor = tagRe.lastIndex;
    commitDescription();

    const closing = (match[1] ?? '') === '/';
    const tag = (match[2] ?? '').toUpperCase();
    const rawAttrs = match[3] ?? '';

    if (tag === 'DL') {
      if (!closing) {
        if (pendingFolder) {
          stack.push(pendingFolder.children);
          pendingFolder = null;
        } else {
          stack.push(current());
        }
      } else if (stack.length > 1) {
        stack.pop();
      }
      continue;
    }

    if (tag === 'H3') {
      if (!closing) {
        capture = 'folder';
        captureAttrs = parseAttributes(rawAttrs);
        buffer = '';
      } else if (capture === 'folder') {
        const folder: ParsedFolder = {
          type: 'folder',
          title: cleanText(buffer) || 'Untitled folder',
          children: [],
        };
        const addDate = toNumber(captureAttrs.ADD_DATE);
        const lastModified = toNumber(captureAttrs.LAST_MODIFIED);
        const personal = captureAttrs.PERSONAL_TOOLBAR_FOLDER;
        if (addDate !== undefined) folder.addDate = addDate;
        if (lastModified !== undefined) folder.lastModified = lastModified;
        if (personal === 'true' || personal === '1') folder.toolbar = true;
        current().push(folder);
        lastNode = folder;
        pendingFolder = folder;
        capture = null;
        buffer = '';
      }
      continue;
    }

    if (tag === 'A') {
      if (!closing) {
        capture = 'bookmark';
        captureAttrs = parseAttributes(rawAttrs);
        buffer = '';
      } else if (capture === 'bookmark') {
        const url = captureAttrs.HREF ?? '';
        if (url) {
          const bookmark: ParsedBookmark = {
            type: 'bookmark',
            title: cleanText(buffer) || url,
            url,
          };
          const addDate = toNumber(captureAttrs.ADD_DATE);
          if (addDate !== undefined) bookmark.addDate = addDate;
          if (captureAttrs.ICON) bookmark.icon = captureAttrs.ICON;
          if (captureAttrs.TAGS) {
            bookmark.tags = captureAttrs.TAGS.split(',')
              .map((t) => t.trim())
              .filter(Boolean);
          }
          current().push(bookmark);
          lastNode = bookmark;
        }
        capture = null;
        buffer = '';
      }
      continue;
    }

    if (tag === 'DD') {
      if (!closing) {
        capture = 'description';
        buffer = '';
      }
      continue;
    }
  }

  // A description at the very end of the file has no following tag, so it is
  // still sitting in the buffer.
  flushText(html.slice(cursor));
  commitDescription();

  return root.children;
}

/** Depth-first walk over a parsed tree, yielding each node with its depth. */
export function flattenParsed(
  nodes: ParsedNode[],
  depth = 0,
): { node: ParsedNode; depth: number }[] {
  const out: { node: ParsedNode; depth: number }[] = [];
  for (const node of nodes) {
    out.push({ node, depth });
    if (node.type === 'folder') out.push(...flattenParsed(node.children, depth + 1));
  }
  return out;
}

/** Count bookmarks and folders in a parsed tree. */
export function countParsed(nodes: ParsedNode[]): { bookmarks: number; folders: number } {
  let bookmarks = 0;
  let folders = 0;
  for (const { node } of flattenParsed(nodes)) {
    if (node.type === 'bookmark') bookmarks += 1;
    else folders += 1;
  }
  return { bookmarks, folders };
}
