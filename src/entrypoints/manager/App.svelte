<script lang="ts">
  import { fly, fade } from 'svelte/transition';
  import { onMount } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import BookmarkGrid from '../../components/BookmarkGrid.svelte';
  import BookmarkList from '../../components/BookmarkList.svelte';
  import SuggestionPanel from '../../components/SuggestionPanel.svelte';
  import type {
    BookmarkReply,
    LibraryDedupeReply,
    LibraryDuplicatesReply,
    LibraryExportFileReply,
    LibraryExportReply,
    LibraryExportTargetsReply,
    LibraryImportReply,
  } from '../../lib/bookmarks/messages';
  import { collectBookmarks, countBookmarks, normalizeQuery, type PathBookmark } from '../../lib/bookmarks/query';
  import { exportFileName } from '../../lib/library/export-file';
  import { withTimeout } from '../../lib/util/timeout';
  import type { SnapshotNode } from '../../lib/bookmarks/types';
  import { changesFor, type Preview } from '../../lib/agent/preview';
  import { bookmarks } from '../../stores/bookmarks.svelte';
  import { i18n } from '../../stores/locale.svelte';

  interface AgentReply {
    preview: Preview;
    rejected: { id: string; reason: string }[];
    sent: number;
    total: number;
  }

  interface FoldRow {
    id: string;
    title: string;
    depth: number;
    count: number;
    hasChildren: boolean;
    parentId: string | null;
  }

  type ViewMode = 'list' | 'grid';
  type Theme = 'light' | 'dark';

  let query = $state('');
  let folderId = $state<string | null>(null);
  let view = $state<ViewMode>('list');
  let theme = $state<Theme>('light');
  let expanded = new SvelteSet<string>();
  let preview = $state<Preview | null>(null);
  let meta = $state<{ sent: number; total: number; rejected: number } | null>(null);
  let selected = new SvelteSet<string>();
  let suggesting = $state(false);
  let actionError = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let searchInput = $state<HTMLInputElement | null>(null);
  let creating = $state(false);
  let draggingId = $state<string | null>(null);
  let dropFolderId = $state<string | null>(null);
  let menu = $state<{ x: number; y: number; node: SnapshotNode } | null>(null);
  let menuSub = $state<'move' | null>(null);
  let importing = $state(false);
  let exportOpen = $state(false);
  let exportTargets = $state<{ id: string; path: string }[]>([]);
  let exportTarget = $state('');
  let exporting = $state(false);
  let dupOpen = $state(false);
  let dupGroups = $state<{ url: string; count: number; titles: string[]; locations: string[] }[]>([]);
  let dupTotal = $state(0);
  let deduping = $state(false);
  let dataOpen = $state(false);
  let newFolderName = $state('');
  let newFolderInput = $state<HTMLInputElement | null>(null);

  const version = browser.runtime.getManifest().version;
  const roots = $derived(bookmarks.snapshot?.roots ?? []);
  const all = $derived(collectBookmarks(roots));
  const totalAll = $derived(countBookmarks(roots));

  const folders = $derived.by(() => {
    const out: FoldRow[] = [];
    const walk = (nodes: SnapshotNode[], depth: number, parentId: string | null) => {
      for (const node of nodes) {
        if (node.url) continue;
        const children = (node.children ?? []).filter((child) => !child.url);
        out.push({
          id: node.id,
          title: node.title,
          depth,
          count: countBookmarks(node.children ?? []),
          hasChildren: children.length > 0,
          parentId,
        });
        walk(node.children ?? [], depth + 1, node.id);
      }
    };
    walk(roots, 0, null);
    return out;
  });

  /** Rows that are visible given the collapsed folders. */
  const visibleFolders = $derived.by(() => {
    const out: FoldRow[] = [];
    const hiddenBelow = new Map<number, string>();
    for (const row of folders) {
      const collapsedAncestor = [...hiddenBelow.values()].some((id) => isAncestor(id, row.id));
      if (!collapsedAncestor) {
        out.push(row);
        if (row.hasChildren && !expanded.has(row.id)) hiddenBelow.set(row.depth, row.id);
      }
    }
    return out;
  });

  const scope = $derived.by((): PathBookmark[] => {
    if (!folderId) return all;
    const node = findNode(roots, folderId);
    return node ? collectBookmarks(node.children ?? []) : all;
  });

  const needle = $derived(normalizeQuery(query));
  const items = $derived(
    needle
      ? scope.filter(
          (item) =>
            item.node.title.toLowerCase().includes(needle) ||
            (item.node.url ?? '').toLowerCase().includes(needle),
        )
      : scope,
  );

  const currentFolderTitle = $derived(
    folderId ? (folders.find((folder) => folder.id === folderId)?.title ?? i18n.t('manager.all')) : i18n.t('manager.all'),
  );

  onMount(() => {
    void i18n.init();
    void bookmarks.refresh();
    void loadTheme();

    const onKey = (event: KeyboardEvent) => {
      const inField = document.activeElement instanceof HTMLInputElement && document.activeElement.type !== 'checkbox';
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchInput?.focus();
        searchInput?.select();
        return;
      }
      if (event.key === '/' && !inField) {
        event.preventDefault();
        searchInput?.focus();
        return;
      }
      if (event.key === 'Escape' && dataOpen) {
        dataOpen = false;
        return;
      }
      if (event.key === 'Escape' && draggingId) {
        draggingId = null;
        dropFolderId = null;
        return;
      }
      if (event.key === 'Escape' && exportOpen) {
        exportOpen = false;
        return;
      }
      if (event.key === 'Escape' && menu) {
        menu = null;
        return;
      }
      if (event.key === 'Escape') {
        if (document.activeElement === searchInput) {
          query = '';
          searchInput?.blur();
        } else {
          bookmarks.clearSelection();
        }
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && !inField) {
        event.preventDefault();
        selectAll();
      }
      if (event.key === 'Delete' && !inField && bookmarks.selected.size > 0) {
        event.preventDefault();
        void removeSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    const closeMenu = () => (menu = null);
    // A click inside the menu must not close it before the item handles the click.
    window.addEventListener('mousedown', (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.menu-wrap')) return;
      dataOpen = false;
    });
    window.addEventListener('mousedown', closeMenu);
    window.addEventListener('dragover', onDragAutoScroll);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', closeMenu);
      window.removeEventListener('dragover', onDragAutoScroll);
    };
  });

  $effect(() => {
    if (creating && newFolderInput) newFolderInput.focus();
  });

  function isAncestor(candidate: string, id: string): boolean {
    const node = findNode(roots, candidate);
    return node ? findNode(node.children ?? [], id) !== null : false;
  }

  function findNode(nodes: SnapshotNode[], id: string): SnapshotNode | null {
    for (const node of nodes) {
      if (node.id === id) return node;
      const hit = findNode(node.children ?? [], id);
      if (hit) return hit;
    }
    return null;
  }

  function open(node: SnapshotNode): void {
    if (node.url) void browser.tabs.create({ url: node.url });
  }

  async function send<T>(request: unknown): Promise<T> {
    // The agent round can legitimately take a while; everything else is local.
    const budget = (request as { type?: string }).type === 'agent:suggest' ? 120000 : 45000;
    const reply = (await withTimeout(browser.runtime.sendMessage(request), budget)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error(i18n.t('settings.error.background'));
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
  }

  async function loadTheme(): Promise<void> {
    const stored = (await browser.storage.local.get('theme')) as { theme?: Theme };
    if (stored.theme === 'dark' || stored.theme === 'light') {
      theme = stored.theme;
    } else {
      theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    applyTheme();
    const storedView = (await browser.storage.local.get('viewMode')) as { viewMode?: ViewMode };
    if (storedView.viewMode === 'grid' || storedView.viewMode === 'list') view = storedView.viewMode;
  }

  function applyTheme(): void {
    document.documentElement.dataset.theme = theme;
  }

  async function toggleTheme(): Promise<void> {
    theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    await browser.storage.local.set({ theme });
  }

  async function setView(next: ViewMode): Promise<void> {
    view = next;
    await browser.storage.local.set({ viewMode: next });
  }

  function selectAll(): void {
    const everySelected = items.length > 0 && items.every((item) => bookmarks.isSelected(item.node.id));
    bookmarks.clearSelection();
    if (everySelected) return;
    for (const item of items) {
      if (!bookmarks.isSelected(item.node.id)) bookmarks.toggle(item.node.id);
    }
  }

  const nodeIndex = $derived.by(() => {
    const map = new Map<string, SnapshotNode>();
    const walk = (nodes: SnapshotNode[]) => {
      for (const node of nodes) {
        map.set(node.id, node);
        if (node.children) walk(node.children);
      }
    };
    walk(roots);
    return map;
  });

  let hoverExpand: { id: string; timer: ReturnType<typeof setTimeout> } | null = null;

  /** Holding a dragged item over a collapsed folder opens it, so deep targets are reachable. */
  function scheduleExpand(folderId: string, hasChildren: boolean): void {
    if (!hasChildren || expanded.has(folderId) || hoverExpand?.id === folderId) return;
    if (hoverExpand) clearTimeout(hoverExpand.timer);
    const timer = setTimeout(() => {
      expanded.add(folderId);
      hoverExpand = null;
    }, 550);
    hoverExpand = { id: folderId, timer };
  }

  function cancelExpand(): void {
    if (!hoverExpand) return;
    clearTimeout(hoverExpand.timer);
    hoverExpand = null;
  }

  /** Nearest scrollable ancestor under the pointer, so long lists scroll while dragging. */
  function scrollableUnder(x: number, y: number): HTMLElement | null {
    let el = document.elementFromPoint(x, y) as HTMLElement | null;
    while (el) {
      const style = getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 4) return el;
      el = el.parentElement;
    }
    return null;
  }

  const EDGE = 72;
  const STEP = 16;

  function onDragAutoScroll(event: DragEvent): void {
    if (!draggingId) return;
    const el = scrollableUnder(event.clientX, event.clientY);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (event.clientY - rect.top < EDGE) el.scrollTop -= STEP;
    else if (rect.bottom - event.clientY < EDGE) el.scrollTop += STEP;
  }

  /** The bar / other-bookmarks roots are containers, not movable folders. */
  function isRootFolder(id: string): boolean {
    return roots.some((root) => root.id === id);
  }

  /** A folder may not be dropped into itself or into one of its own descendants. */
  function canDropInto(folderId: string): boolean {
    if (!draggingId || folderId === draggingId) return false;
    const dragged = nodeIndex.get(draggingId);
    if (!dragged || dragged.url) return true;
    let current = nodeIndex.get(folderId);
    const seen = new Set<string>();
    while (current?.parentId) {
      if (current.parentId === draggingId) return false;
      if (seen.has(current.parentId)) break;
      seen.add(current.parentId);
      current = nodeIndex.get(current.parentId);
    }
    return true;
  }

  function parentTitleOf(node: SnapshotNode): string {
    const parent = node.parentId ? findNode(roots, node.parentId) : null;
    return parent?.title ?? i18n.t('manager.all');
  }

  async function moveBookmark(node: SnapshotNode, folderId: string, folderTitle: string): Promise<void> {
    if (node.parentId === folderId) {
      notice = i18n.t('manager.drag.same', { folder: folderTitle });
      return;
    }
    try {
      await send({ type: 'bookmarks:apply', changes: [{ kind: 'move', id: node.id, parentId: folderId }], label: 'move' });
      notice = i18n.t('manager.drag.moved', { title: node.title, folder: folderTitle });
      await bookmarks.refresh();
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
    }
  }

  function openMenu(node: SnapshotNode, event: MouseEvent): void {
    menuSub = null;
    menu = {
      x: Math.min(event.clientX, window.innerWidth - 200),
      y: Math.min(event.clientY, window.innerHeight - 220),
      node,
    };
  }

  async function menuAction(action: 'open' | 'newTab' | 'select' | 'copy' | 'delete'): Promise<void> {
    if (!menu) return;
    const { node } = menu;
    menu = null;
    menuSub = null;
    if (action === 'open') open(node);
    if (action === 'newTab' && node.url) void browser.tabs.create({ url: node.url });
    if (action === 'select' && !bookmarks.isSelected(node.id)) bookmarks.toggle(node.id);
    if (action === 'copy' && node.url) {
      await navigator.clipboard.writeText(node.url);
      notice = i18n.t('menu.copyDone');
    }
    if (action === 'delete') {
      try {
        await send({ type: 'bookmarks:apply', changes: [{ kind: 'remove', id: node.id }], label: 'remove' });
        await bookmarks.refresh();
      } catch (cause) {
        actionError = cause instanceof Error ? cause.message : String(cause);
      }
    }
  }

  /** Browser → library, one way. The browser keeps everything it has. */
  async function importFromBrowser(): Promise<void> {
    importing = true;
    try {
      const reply = await send<LibraryImportReply>({ type: 'library:importBrowser' });
      await bookmarks.refresh();
      notice = reply.added > 0
        ? i18n.t('manager.imported', { count: reply.added })
        : i18n.t('manager.importNothing');
      if (reply.skipped > 0) actionError = i18n.t('manager.importSkipped', { count: reply.skipped });
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
    } finally {
      importing = false;
    }
  }

  /** The library is the only copy, so it needs a file exit that outlives the extension. */
  async function exportToFile(): Promise<void> {
    try {
      const reply = await send<LibraryExportFileReply>({ type: 'library:exportFile' });
      if (reply.count === 0) {
        notice = i18n.t('manager.exportFileEmpty');
        return;
      }
      const blob = new Blob([reply.html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = exportFileName();
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notice = i18n.t('manager.exportFileDone', { count: reply.count });
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
    }
  }

  /** Same url twice is one bookmark that got in twice, so the fix is a removal plan. */
  async function openDuplicates(): Promise<void> {
    dupOpen = true;
    deduping = false;
    try {
      const reply = await send<LibraryDuplicatesReply>({ type: 'library:duplicates' });
      dupGroups = reply.groups;
      dupTotal = reply.total;
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
      dupOpen = false;
    }
  }

  async function runDedupe(): Promise<void> {
    deduping = true;
    try {
      const reply = await send<LibraryDedupeReply>({ type: 'library:dedupe' });
      dupOpen = false;
      await bookmarks.refresh();
      notice = i18n.t('manager.dedupeDone', { removed: reply.removed });
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
    } finally {
      deduping = false;
    }
  }

  /** Library → browser. Only adds; the browser's own bookmarks are never touched. */
  async function openExport(): Promise<void> {
    exportOpen = true;
    exporting = false;
    try {
      const reply = await send<LibraryExportTargetsReply>({ type: 'library:exportTargets' });
      exportTargets = reply.folders;
      exportTarget = reply.folders[0]?.id ?? '';
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
      exportOpen = false;
    }
  }

  async function runExport(): Promise<void> {
    if (!exportTarget) return;
    exporting = true;
    try {
      const reply = await send<LibraryExportReply>({ type: 'library:export', targetId: exportTarget });
      exportOpen = false;
      notice = reply.added > 0
        ? i18n.t('manager.exportDone', { added: reply.added, skipped: reply.skipped })
        : i18n.t('manager.exportNothing');
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
    } finally {
      exporting = false;
    }
  }

  async function removeSelected(): Promise<void> {
    try {
      await bookmarks.deleteSelected();
    } catch (cause) {
      console.error('[pockmark] delete failed', cause);
    }
  }

  async function undo(): Promise<void> {
    try {
      await bookmarks.undo();
    } catch (cause) {
      console.error('[pockmark] undo failed', cause);
    }
  }

  async function createFolder(): Promise<void> {
    const title = newFolderName.trim();
    if (!title) {
      creating = false;
      return;
    }
    try {
      const parentId = folderId ?? roots[0]?.id;
      if (!parentId) throw new Error(i18n.t('manager.newFolder'));
      await send({ type: 'bookmarks:apply', changes: [{ kind: 'create', tempId: 'new-folder', parentId, title }], label: 'folder' });
      newFolderName = '';
      creating = false;
      await bookmarks.refresh();
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
    }
  }

  async function suggest(): Promise<void> {
    suggesting = true;
    actionError = null;
    notice = null;
    try {
      const stored = (await browser.storage.local.get('agentConfig')) as {
        agentConfig?: { baseUrl?: string; apiKey?: string };
      };
      const config = stored.agentConfig;
      if (!config?.baseUrl || !config.apiKey) throw new Error(i18n.t('agent.error.notConfigured'));

      const origin = `${new URL(config.baseUrl).origin}/*`;
      const granted = await browser.permissions.request({ origins: [origin] });
      if (!granted) throw new Error(i18n.t('agent.error.permission', { origin }));

      const data = await send<AgentReply>({ type: 'agent:suggest' });
      preview = data.preview;
      meta = { sent: data.sent, total: data.total, rejected: data.rejected.length };
      selected.clear();
      for (const item of data.preview.items) selected.add(item.bookmarkId);
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
    } finally {
      suggesting = false;
    }
  }

  function toggleSuggestion(id: string): void {
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
  }

  async function applySuggestions(): Promise<void> {
    if (!preview) return;
    const changes = changesFor(preview, selected);
    if (changes.length === 0) {
      preview = null;
      return;
    }
    const count = preview.items.filter((item) => selected.has(item.bookmarkId) && item.action !== 'keep').length;
    try {
      await send({ type: 'bookmarks:apply', changes, label: 'agent' });
      preview = null;
      meta = null;
      notice = i18n.t('agent.panel.done', { count });
      await bookmarks.refresh();
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause);
    }
  }

  function cancelSuggestions(): void {
    preview = null;
    meta = null;
    selected.clear();
  }
</script>

<div class="app">
  <header class="topbar">
    <div class="brand">
      <span class="logo" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M6 4.5h9.5A2.5 2.5 0 0 1 18 7v12.5l-6-3.4-6 3.4z" stroke-linejoin="round" />
        </svg>
      </span>
      <strong>Pockmark</strong>
      <span class="version">v{version}</span>
    </div>

    <div class="search">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4 4" stroke-linecap="round" />
      </svg>
      <input
        bind:this={searchInput}
        bind:value={query}
        type="search"
        placeholder={i18n.t('manager.search.placeholder')}
        aria-label={i18n.t('manager.search.label')}
      />
      {#if query}
        <button class="search-clear" type="button" aria-label={i18n.t('manager.search.clear')} onclick={() => (query = '')}>
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
      <kbd>Ctrl F</kbd>
    </div>

    <div class="topbar-right">
      <span class="count">{i18n.t('manager.bookmarkCount', { count: totalAll })}</span>
      <button type="button" class="icon" title={i18n.t('manager.theme')} aria-label={i18n.t('manager.theme')} onclick={toggleTheme}>
        {theme === 'dark' ? '☀' : '☾'}
      </button>
      <a class="icon" href="/settings.html" title={i18n.t('settings.title')} aria-label={i18n.t('settings.title')}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3.2" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.12.61.65 1.05 1.28 1.05H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
        </svg>
      </a>
    </div>
  </header>

  <div class="body">
    <aside class="rail">
      <nav class="tree">
        <button class="node root" class:active={folderId === null} onclick={() => (folderId = null)}>
          <span class="icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7">
              <rect x="4" y="5" width="16" height="6" rx="1.6" />
              <rect x="4" y="13" width="16" height="6" rx="1.6" />
            </svg>
          </span>
          <span class="label">{i18n.t('manager.all')}</span>
          <span class="badge">{totalAll}</span>
        </button>

        {#each visibleFolders as row (row.id)}
          <div class="node-row" style="--depth: {row.depth}">
            {#if row.hasChildren}
              <button
                class="chevron"
                class:open={expanded.has(row.id)}
                aria-label={row.title}
                onclick={() => (expanded.has(row.id) ? expanded.delete(row.id) : expanded.add(row.id))}
              >
                <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.4">
                  <path d="m9 6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>
            {:else}
              <span class="chevron-space"></span>
            {/if}
            <button
              class="node"
              class:active={folderId === row.id}
              class:drop={dropFolderId === row.id}
              draggable={!isRootFolder(row.id)}
              onclick={() => (folderId = row.id)}
              ondragstart={(event) => {
                draggingId = row.id;
                event.dataTransfer?.setData('text/plain', row.id);
                if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
              }}
              ondragend={() => {
                draggingId = null;
                dropFolderId = null;
                cancelExpand();
              }}
              ondragover={(event) => {
                if (!canDropInto(row.id)) return;
                event.preventDefault();
                dropFolderId = row.id;
                scheduleExpand(row.id, row.hasChildren);
              }}
              ondragleave={() => {
                if (dropFolderId === row.id) dropFolderId = null;
                if (hoverExpand?.id === row.id) cancelExpand();
              }}
              ondrop={(event) => {
                event.preventDefault();
                const target = dropFolderId;
                dropFolderId = null;
                cancelExpand();
                const node = draggingId ? nodeIndex.get(draggingId) : null;
                if (node && target && canDropInto(target)) void moveBookmark(node, target, row.title);
              }}
            >
              <span class="icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7">
                  <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h4l2 2h7A1.5 1.5 0 0 1 20 9.5v7A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5z" stroke-linejoin="round" />
                </svg>
              </span>
              <span class="label">{row.title || i18n.t('manager.unnamedFolder')}</span>
              <span class="badge">{row.count}</span>
            </button>
          </div>
        {/each}
      </nav>

      <div class="rail-foot">
        {#if creating}
          <input
            bind:this={newFolderInput}
            bind:value={newFolderName}
            class="new-folder"
            placeholder={i18n.t('manager.newFolderPlaceholder')}
            onkeydown={(event) => {
              if (event.key === 'Enter') void createFolder();
              if (event.key === 'Escape') { creating = false; newFolderName = ''; }
            }}
            onblur={() => { if (!newFolderName.trim()) creating = false; }}
          />
        {:else}
          <button class="new-folder-btn" onclick={() => { creating = true; newFolderName = ''; }}>
            + {i18n.t('manager.newFolder')}
          </button>
        {/if}
      </div>
    </aside>

    <main class="main">
      <div class="toolbar">
        <div class="toolbar-left">
          <span class="folder-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7">
              <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h4l2 2h7A1.5 1.5 0 0 1 20 9.5v7A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5z" stroke-linejoin="round" />
            </svg>
          </span>
          <h1>{currentFolderTitle}</h1>
          <span class="meta">{i18n.t('manager.bookmarkCount', { count: items.length })} · {i18n.t('manager.selectedCount', { count: bookmarks.selected.size })}</span>
        {#if all.length === 0}
          <span class="chip warn" role="status">{i18n.t('manager.libraryEmpty')}</span>
          <button type="button" class="primary" onclick={importFromBrowser} disabled={importing}>
            {importing ? i18n.t('manager.importing') : i18n.t('manager.importBrowser')}
          </button>
        {/if}
        </div>
        <div class="toolbar-right">
          <div class="segmented" role="group">
            <button type="button" class:active={view === 'list'} onclick={() => setView('list')}>
              {i18n.t('manager.view.list')}
            </button>
            <button type="button" class:active={view === 'grid'} onclick={() => setView('grid')}>
              {i18n.t('manager.view.grid')}
            </button>
          </div>
          <button type="button" onclick={selectAll} disabled={items.length === 0}>{i18n.t('manager.selectAll')}</button>
          <button type="button" class="danger" onclick={removeSelected} disabled={bookmarks.selected.size === 0}>
            {i18n.t('common.delete')}
          </button>
          <div class="menu-wrap">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={dataOpen}
              onclick={() => (dataOpen = !dataOpen)}
            >
              {i18n.t('manager.data')}
              <span class="caret" aria-hidden="true">▾</span>
            </button>
            {#if dataOpen}
              <div class="dropdown" role="menu">
                <a role="menuitem" href="/import.html">{i18n.t('manager.openImport')}</a>
                <button
                  type="button"
                  role="menuitem"
                  onclick={() => { dataOpen = false; void openDuplicates(); }}
                  disabled={all.length === 0}
                >
                  {i18n.t('manager.dedupe')}
                </button>
                <hr />
                <button
                  type="button"
                  role="menuitem"
                  onclick={() => { dataOpen = false; void openExport(); }}
                  disabled={all.length === 0}
                >
                  {i18n.t('manager.exportBrowser')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onclick={() => { dataOpen = false; void exportToFile(); }}
                  disabled={all.length === 0}
                >
                  {i18n.t('manager.exportFile')}
                </button>
              </div>
            {/if}
          </div>
          <button type="button" class="primary" onclick={suggest} disabled={suggesting}>
            {suggesting ? i18n.t('manager.suggest.busy') : i18n.t('manager.suggest')}
          </button>
        </div>
      </div>

      <div class="content">
        {#if actionError}
          <p class="banner error" role="alert" transition:fade={{ duration: 140 }}>{actionError}</p>
        {/if}
        {#if notice}
          <p class="banner ok" role="status" transition:fade={{ duration: 140 }}>{notice}</p>
        {/if}

        {#if preview && meta}
          <div in:fly={{ y: -6, duration: 160 }}>
            <SuggestionPanel
              {preview}
              sent={meta.sent}
              total={meta.total}
              rejected={meta.rejected}
              selected={selected}
              onToggle={toggleSuggestion}
              onApply={applySuggestions}
              onCancel={cancelSuggestions}
              onRegenerate={suggest}
              onSelectAll={() => {
                for (const item of preview?.items ?? []) selected.add(item.bookmarkId);
              }}
              onHighOnly={() => {
                selected.clear();
                for (const item of preview?.items ?? []) {
                  if (item.confidence >= 0.7) selected.add(item.bookmarkId);
                }
              }}
            />
          </div>
        {/if}

        {#if bookmarks.error}
          <p class="banner error" role="alert">{i18n.t('manager.error', { message: bookmarks.error })}</p>
        {:else if bookmarks.loading && !bookmarks.snapshot}
          <p class="banner muted">{i18n.t('manager.loading')}</p>
        {:else if view === 'grid'}
          <BookmarkGrid
            {items}
            selected={bookmarks.selected}
            onopen={open}
            ontoggle={(node) => bookmarks.toggle(node.id)}
            ondragstart={(node) => (draggingId = node.id)}
            ondragend={() => {
              draggingId = null;
              dropFolderId = null;
            }}
            onmenu={openMenu}
            canDrop={canDropInto}
            ondropinto={(target) => {
              const node = draggingId ? nodeIndex.get(draggingId) : null;
              const title = nodeIndex.get(target)?.title ?? '';
              if (!node || !canDropInto(target)) {
                draggingId = null;
                return;
              }
              draggingId = null;
              void moveBookmark(node, target, title);
            }}
          />
        {:else}
          <BookmarkList
            {items}
            selected={bookmarks.selected}
            onopen={open}
            ontoggle={(node) => bookmarks.toggle(node.id)}
            ondragstart={(node) => (draggingId = node.id)}
            ondragend={() => {
              draggingId = null;
              dropFolderId = null;
            }}
            onmenu={openMenu}
          />
        {/if}
      </div>

      {#if draggingId}
        <p class="drag-hint" role="status">
          {dropFolderId
            ? i18n.t('manager.drag.into', { folder: nodeIndex.get(dropFolderId)?.title ?? '' })
            : i18n.t('manager.drag.hint')}
        </p>
      {/if}

      {#if dupOpen}
        <div class="sheet-backdrop">
          <div class="sheet" role="dialog" tabindex="-1" aria-modal="true" aria-label={i18n.t('manager.dedupe')}>
            <h2>{i18n.t('manager.dedupe')}</h2>
            {#if dupTotal === 0}
              <p class="sheet-hint">{i18n.t('manager.dedupeNone')}</p>
            {:else}
              <p class="sheet-hint">{i18n.t('manager.dedupeSummary', { groups: dupGroups.length, total: dupTotal })}</p>
              <ul class="dup-list">
                {#each dupGroups.slice(0, 6) as group (group.url)}
                  <li>
                    <span class="dup-count">×{group.count}</span>
                    <span class="dup-title" title={group.url}>{group.titles[0] || group.url}</span>
                    <span class="dup-url" title={group.url}>{group.url}</span>
                  </li>
                {/each}
                {#if dupGroups.length > 6}
                  <li class="dup-more">{i18n.t('manager.dedupeMore', { count: dupGroups.length - 6 })}</li>
                {/if}
              </ul>
            {/if}
            <div class="sheet-actions">
              <button type="button" onclick={() => (dupOpen = false)}>{i18n.t('common.cancel')}</button>
              <button type="button" class="primary" onclick={runDedupe} disabled={deduping || dupTotal === 0}>
                {deduping ? i18n.t('manager.dedupeBusy') : i18n.t('manager.dedupeConfirm', { total: dupTotal })}
              </button>
            </div>
          </div>
        </div>
      {/if}

      {#if exportOpen}
        <div class="sheet-backdrop">
          <div
            class="sheet"
            role="dialog"
            tabindex="-1"
            aria-modal="true"
            aria-label={i18n.t('manager.exportBrowser')}
          >
            <h2>{i18n.t('manager.exportBrowser')}</h2>
            <p class="sheet-hint">{i18n.t('manager.exportHint')}</p>
            {#if exportTargets.length === 0}
              <p class="chip warn" role="status">{i18n.t('manager.exportNoTargets')}</p>
            {:else}
              <label class="sheet-field">
                <span>{i18n.t('manager.exportTarget')}</span>
                <select bind:value={exportTarget}>
                  {#each exportTargets as folder (folder.id)}
                    <option value={folder.id}>{folder.path}</option>
                  {/each}
                </select>
              </label>
            {/if}
            <div class="sheet-actions">
              <button type="button" onclick={() => (exportOpen = false)}>{i18n.t('common.cancel')}</button>
              <button type="button" class="primary" onclick={runExport} disabled={exporting || !exportTarget}>
                {exporting ? i18n.t('manager.exporting') : i18n.t('manager.exportConfirm')}
              </button>
            </div>
          </div>
        </div>
      {/if}

      {#if menu}
        <div class="ctx" style="left: {menu.x}px; top: {menu.y}px" role="menu" tabindex="-1" onmousedown={(event) => event.stopPropagation()}>
          <button type="button" role="menuitem" onclick={() => menuAction('open')}>{i18n.t('menu.open')}</button>
          <button type="button" role="menuitem" onclick={() => menuAction('newTab')}>{i18n.t('menu.openNewTab')}</button>
          <button type="button" role="menuitem" onclick={() => menuAction('select')}>{i18n.t('menu.select')}</button>
          <button type="button" role="menuitem" onclick={() => menuAction('copy')}>{i18n.t('menu.copy')}</button>
          <button type="button" role="menuitem" onclick={() => (menuSub = 'move')}>{i18n.t('menu.moveTo')}</button>
          <hr />
          <button type="button" role="menuitem" class="danger" onclick={() => menuAction('delete')}>
            {i18n.t('menu.delete')}
          </button>
        </div>
        {#if menuSub === 'move'}
          <div class="ctx ctx-sub" style="left: {menu.x + 184}px; top: {menu.y}px" role="menu" tabindex="-1" onmousedown={(event) => event.stopPropagation()}>
            {#each folders.filter((folder) => folder.id !== menu?.node.parentId) as folder (folder.id)}
              <button
                type="button"
                role="menuitem"
                onclick={() => {
                  const node = menu?.node;
                  menu = null;
                  menuSub = null;
                  if (node) void moveBookmark(node, folder.id, folder.title);
                }}
              >
                {folder.title || i18n.t('manager.unnamedFolder')}
              </button>
            {:else}
              <p class="ctx-empty">{i18n.t('menu.noFolders')}</p>
            {/each}
          </div>
        {/if}
      {/if}

      {#if bookmarks.lastAction && bookmarks.selected.size === 0}
        <div class="toast" role="status" transition:fly={{ y: 16, duration: 160 }}>
          <span>{bookmarks.lastAction}</span>
          <button type="button" class="ghost" onclick={undo}>{i18n.t('common.undo')}</button>
        </div>
      {/if}
    </main>
  </div>

  <footer class="statusbar">
    <span class="status-text">{bookmarks.lastAction ?? i18n.t('manager.ready')}</span>
    <span class="status-right">
      <span>{i18n.t('manager.bookmarkCount', { count: totalAll })}</span>
      {#if bookmarks.selected.size > 0}
        <span>{i18n.t('manager.selectedCount', { count: bookmarks.selected.size })}</span>
      {/if}
    </span>
  </footer>
</div>