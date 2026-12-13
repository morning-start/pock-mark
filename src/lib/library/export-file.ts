import type { SnapshotNode } from '../bookmarks/types';

/**
 * Netscape bookmark file export (design 07, Batch 12).
 *
 * The library is the only copy of the truth, so it needs a file exit that does
 * not depend on our storage: the same format every browser can read back. The
 * writer mirrors `parseNetscapeBookmarks` closely enough that an export can be
 * re-imported without loss (tests assert the round trip).
 */

function escapeText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function seconds(node: SnapshotNode): number {
  return Math.floor((node.addDate ?? 0) / 1000);
}

function writeNodes(nodes: SnapshotNode[], depth: number, lines: string[]): void {
  const pad = '    '.repeat(depth);
  for (const node of nodes) {
    if (node.url) {
      lines.push(`${pad}<DT><A HREF="${escapeText(node.url)}" ADD_DATE="${seconds(node)}">${escapeText(node.title)}</A>`);
      continue;
    }
    lines.push(`${pad}<DT><H3 ADD_DATE="${seconds(node)}">${escapeText(node.title)}</H3>`);
    lines.push(`${pad}<DL><p>`);
    writeNodes(node.children ?? [], depth + 1, lines);
    lines.push(`${pad}</DL><p>`);
  }
}

export function toNetscapeHtml(roots: SnapshotNode[], title = 'Pockmark'): string {
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file. It will be read and overwritten. -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    `<TITLE>${escapeText(title)}</TITLE>`,
    `<H1>${escapeText(title)}</H1>`,
    '<DL><p>',
  ];
  writeNodes(roots, 1, lines);
  lines.push('</DL><p>');
  return lines.join('\n') + '\n';
}

export function countBookmarks(nodes: SnapshotNode[]): number {
  return nodes.reduce((sum, node) => sum + (node.url ? 1 : countBookmarks(node.children ?? [])), 0);
}

export function exportFileName(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `pockmark-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.html`;
}