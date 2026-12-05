import type { BookmarkApi, TreeNodeLike } from './types';

/**
 * Production adapter over `browser.bookmarks`.
 *
 * This is the only place the extension touches the browser's bookmark API, and
 * it only ever writes through `applyChanges()` (AGENTS.md §4). Removing a folder
 * must take its whole subtree with it, which is why `remove` inspects the node
 * first instead of calling `remove()` blindly.
 */
export function createBrowserBookmarkApi(): BookmarkApi {
  return {
    async getTree() {
      return (await browser.bookmarks.getTree()) as unknown as TreeNodeLike[];
    },

    async create(args) {
      const node = await browser.bookmarks.create({
        parentId: args.parentId,
        title: args.title,
        ...(args.url === undefined ? {} : { url: args.url }),
        ...(args.index === undefined ? {} : { index: args.index }),
      });
      return node as unknown as TreeNodeLike;
    },

    async move(id, args) {
      const node = await browser.bookmarks.move(id, {
        parentId: args.parentId,
        ...(args.index === undefined ? {} : { index: args.index }),
      });
      return node as unknown as TreeNodeLike;
    },

    async update(id, args) {
      const node = await browser.bookmarks.update(id, {
        ...(args.title === undefined ? {} : { title: args.title }),
        ...(args.url === undefined ? {} : { url: args.url }),
      });
      return node as unknown as TreeNodeLike;
    },

    async remove(id) {
      const [node] = await browser.bookmarks.get(id);
      const isFolder = node ? node.url === undefined : false;
      if (isFolder) await browser.bookmarks.removeTree(id);
      else await browser.bookmarks.remove(id);
    },
  };
}
