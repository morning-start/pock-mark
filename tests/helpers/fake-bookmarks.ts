import type { BookmarkApi, TreeNodeLike } from '../../src/lib/bookmarks/types';

/**
 * In-memory stand-in for `browser.bookmarks`, so the data layer can be tested
 * without the extension runtime. It also records every call, which is how the
 * tests prove "no write happened" rather than "the tree looks right".
 */
export class FakeBookmarkApi implements BookmarkApi {
  private sequence = 0;
  private calls = 0;
  readonly log: { op: string; args: unknown }[] = [];
  failAt: { call: number; op: string } | null = null;
  root: TreeNodeLike;

  constructor(children: TreeNodeLike[] = []) {
    this.root = { id: '0', title: '', children };
  }

  get writeCount(): number {
    return this.log.filter((entry) => entry.op !== 'getTree' && entry.op !== 'getSubtree').length;
  }

  private tick(op: string, args: unknown): void {
    this.calls += 1;
    this.log.push({ op, args });
    if (this.failAt && this.failAt.call === this.calls && this.failAt.op === op) {
      throw new Error(`injected failure on ${op} #${this.calls}`);
    }
  }

  private find(id: string, node: TreeNodeLike = this.root): TreeNodeLike | null {
    if (node.id === id) return node;
    for (const child of node.children ?? []) {
      const hit = this.find(id, child);
      if (hit) return hit;
    }
    return null;
  }

  private parentOf(id: string, node: TreeNodeLike = this.root): TreeNodeLike | null {
    for (const child of node.children ?? []) {
      if (child.id === id) return node;
      const hit = this.parentOf(id, child);
      if (hit) return hit;
    }
    return null;
  }

  async getTree(): Promise<TreeNodeLike[]> {
    this.tick('getTree', {});
    return [structuredClone(this.root)];
  }

  async create(args: {
    parentId: string;
    title: string;
    url?: string;
    index?: number;
  }): Promise<TreeNodeLike> {
    this.tick('create', args);
    const parent = this.find(args.parentId);
    if (!parent) throw new Error(`create: unknown parent ${args.parentId}`);
    const node: TreeNodeLike = {
      id: `n${++this.sequence}`,
      parentId: args.parentId,
      title: args.title,
      ...(args.url === undefined ? {} : { url: args.url }),
    };
    if (args.url === undefined) node.children = [];
    const siblings = parent.children ?? (parent.children = []);
    const at = args.index === undefined ? siblings.length : Math.min(args.index, siblings.length);
    siblings.splice(at, 0, node);
    return structuredClone(node);
  }

  async move(id: string, args: { parentId: string; index?: number }): Promise<TreeNodeLike> {
    this.tick('move', { id, ...args });
    const node = this.find(id);
    const parent = this.parentOf(id);
    const target = this.find(args.parentId);
    if (!node || !parent || !target) throw new Error(`move: bad node ${id} or target ${args.parentId}`);
    parent.children = (parent.children ?? []).filter((child) => child.id !== id);
    node.parentId = args.parentId;
    const siblings = target.children ?? (target.children = []);
    siblings.splice(args.index === undefined ? siblings.length : args.index, 0, node);
    return structuredClone(node);
  }

  async update(id: string, args: { title?: string; url?: string }): Promise<TreeNodeLike> {
    this.tick('update', { id, ...args });
    const node = this.find(id);
    if (!node) throw new Error(`update: unknown node ${id}`);
    if (args.title !== undefined) node.title = args.title;
    if (args.url !== undefined) node.url = args.url;
    return structuredClone(node);
  }

  async remove(id: string): Promise<void> {
    this.tick('remove', { id });
    const parent = this.parentOf(id);
    if (!parent) throw new Error(`remove: unknown node ${id}`);
    parent.children = (parent.children ?? []).filter((child) => child.id !== id);
  }
}

export function leaf(id: string, title: string, url = `https://${id}.test`, index?: number): TreeNodeLike {
  return { id, title, url, ...(index === undefined ? {} : { index }) };
}
