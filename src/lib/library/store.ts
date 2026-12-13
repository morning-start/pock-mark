import type { BookmarkApi, Snapshot, TreeNodeLike } from '../bookmarks/types';

/**
 * Pockmark's own bookmark library — the one source of truth for the product.
 *
 * Design (docs/design/04-三个数据源.md): the browser's bookmarks, this library,
 * and the WebDAV snapshot are three separate sources. The library is the truth;
 * the browser is an import/export boundary; the cloud is a copy of the library.
 *
 * Storage is `storage.local` under one key: the whole tree is small enough
 * (thousands of nodes ≈ a few hundred kB), writes are serialized through a
 * queue, and reading it needs no permission beyond what we already declare.
 */

export const LIBRARY_KEY = 'library';
export const LIBRARY_VERSION = 1;

export interface LibraryState {
  version: number;
  /** Invisible container id, mirroring the browser's root (keeps toSnapshot happy). */
  rootId: string;
  roots: TreeNodeLike[];
  updatedAt: number;
}

const ROOT_ID = 'lib-root';

export function emptyLibrary(now = Date.now()): LibraryState {
  return {
    version: LIBRARY_VERSION,
    rootId: ROOT_ID,
    roots: [
      { id: 'lib-bar', parentId: ROOT_ID, title: '书签栏', children: [] },
      { id: 'lib-other', parentId: ROOT_ID, title: '其他书签', children: [] },
    ],
    updatedAt: now,
  };
}

let cache: LibraryState | null = null;
let queue: Promise<unknown> = Promise.resolve();

function isLibrary(value: unknown): value is LibraryState {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { version?: unknown; roots?: unknown };
  return candidate.version === LIBRARY_VERSION && Array.isArray(candidate.roots);
}

export async function loadLibrary(): Promise<LibraryState> {
  if (cache) return cache;
  const stored = (await browser.storage.local.get(LIBRARY_KEY)) as { [LIBRARY_KEY]?: unknown };
  const value = stored[LIBRARY_KEY];
  cache = isLibrary(value) ? value : emptyLibrary();
  return cache;
}

let dirty = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> | null = null;

/**
 * Writes are coalesced: one `applyChanges` of 3000 items used to serialize the
 * whole tree 3000 times (62 s at 3000 bookmarks). Callers that answer a message
 * must `await flushLibrary()` so durability still happens before the reply.
 */
export async function flushLibrary(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (flushing) await flushing;
  if (!dirty || !cache) return;
  dirty = false;
  flushing = persist(cache).finally(() => {
    flushing = null;
  });
  await flushing;
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushLibrary();
  }, 0);
}

async function persist(state: LibraryState): Promise<void> {
  state.updatedAt = Date.now();
  cache = state;
  await browser.storage.local.set({ [LIBRARY_KEY]: state });
}

/** All library writes go through one queue: two tabs saving at once must not interleave. */
function mutate<T>(work: (state: LibraryState) => T): Promise<T> {
  const run = queue.then(async () => {
    const state = await loadLibrary();
    const result = work(state);
    state.updatedAt = Date.now();
    cache = state;
    dirty = true;
    scheduleFlush();
    return result;
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function newId(): string {
  return `lib-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function childrenOf(state: LibraryState, parentId: string): TreeNodeLike[] | null {
  if (parentId === state.rootId || parentId === '0') return state.roots;
  const found = findNode(state.roots, parentId);
  if (!found || found.url) return null;
  if (!found.children) found.children = [];
  return found.children;
}

function findNode(nodes: TreeNodeLike[], id: string): TreeNodeLike | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children) {
      const hit = findNode(node.children, id);
      if (hit) return hit;
    }
  }
  return null;
}

function detach(state: LibraryState, id: string): TreeNodeLike | null {
  const removeFrom = (nodes: TreeNodeLike[]): TreeNodeLike | null => {
    const at = nodes.findIndex((node) => node.id === id);
    if (at >= 0) {
      const [taken] = nodes.splice(at, 1);
      return taken ?? null;
    }
    for (const node of nodes) {
      if (node.children) {
        const hit = removeFrom(node.children);
        if (hit) return hit;
      }
    }
    return null;
  };
  return removeFrom(state.roots);
}

/** The BookmarkApi the whole product runs on, backed by the library instead of the browser. */
export function createLibraryApi(): BookmarkApi {
  return {
    async getTree() {
      const state = await loadLibrary();
      return [{ id: state.rootId, title: '', children: state.roots }];
    },

    async create(args) {
      return mutate((state) => {
        const siblings = childrenOf(state, args.parentId);
        if (!siblings) throw new Error('library: unknown parent');
        const node: TreeNodeLike = { id: newId(), parentId: args.parentId, title: args.title };
        if (args.url !== undefined) node.url = args.url;
        else node.children = [];
        if (args.index === undefined || args.index >= siblings.length) siblings.push(node);
        else siblings.splice(args.index, 0, node);
        return node;
      });
    },

    async move(id, args) {
      return mutate((state) => {
        const node = findNode(state.roots, id);
        if (!node) throw new Error('library: unknown node');
        const siblings = childrenOf(state, args.parentId);
        if (!siblings) throw new Error('library: unknown parent');
        if (node.parentId === args.parentId && args.index === undefined) return node;
        detach(state, id);
        node.parentId = args.parentId;
        if (args.index === undefined || args.index >= siblings.length) siblings.push(node);
        else siblings.splice(args.index, 0, node);
        return node;
      });
    },

    async update(id, args) {
      return mutate((state) => {
        const node = findNode(state.roots, id);
        if (!node) throw new Error('library: unknown node');
        if (args.title !== undefined) node.title = args.title;
        if (args.url !== undefined) node.url = args.url;
        return node;
      });
    },

    async remove(id) {
      await mutate((state) => {
        if (!detach(state, id)) throw new Error('library: unknown node');
      });
    },
  };
}

export function snapshotOf(state: LibraryState): Snapshot {
  return {
    takenAt: state.updatedAt,
    roots: state.roots,
    rootId: state.rootId,
  };
}