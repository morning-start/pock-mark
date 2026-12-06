<script lang="ts">
  import { fly, fade } from 'svelte/transition';
  import { onMount } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import BookmarkList from '../../components/BookmarkList.svelte';
  import SuggestionPanel from '../../components/SuggestionPanel.svelte';
  import type { BookmarkReply } from '../../lib/bookmarks/messages';
  import { collectBookmarks, countBookmarks, normalizeQuery, type PathBookmark } from '../../lib/bookmarks/query';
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

  interface FolderRow {
    id: string;
    title: string;
    depth: number;
    count: number;
  }

  let query = $state('');
  let folderId = $state<string | null>(null);
  let preview = $state<Preview | null>(null);
  let meta = $state<{ sent: number; total: number; rejected: number } | null>(null);
  let selected = new SvelteSet<string>();
  let suggesting = $state(false);
  let actionError = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let searchInput = $state<HTMLInputElement | null>(null);

  const roots = $derived(bookmarks.snapshot?.roots ?? []);
  const all = $derived(collectBookmarks(roots));
  const totalAll = $derived(countBookmarks(roots));

  const folders = $derived.by(() => {
    const out: FolderRow[] = [];
    const walk = (nodes: SnapshotNode[], depth: number) => {
      for (const node of nodes) {
        if (node.url) continue;
        out.push({ id: node.id, title: node.title, depth, count: countBookmarks(node.children ?? []) });
        walk(node.children ?? [], depth + 1);
      }
    };
    walk(roots, 0);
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

  const selectionSize = $derived(bookmarks.selected.size);

  onMount(() => {
    void i18n.init();
    void bookmarks.refresh();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        event.preventDefault();
        searchInput?.focus();
      }
      if (event.key === 'Escape' && document.activeElement === searchInput) {
        query = '';
        searchInput?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
    const reply = (await browser.runtime.sendMessage(request)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error(i18n.t('settings.error.background'));
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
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

<div class="shell">
  <aside class="rail">
    <div class="brand">
      <span class="mark" aria-hidden="true">P</span>
      <span class="brand-text">
        <strong>Pockmark</strong>
        <small>{i18n.t('manager.count', { count: totalAll })}</small>
      </span>
    </div>

    <nav class="nav">
      <button class="nav-item" class:active={folderId === null} onclick={() => (folderId = null)}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h4l2 2h7A1.5 1.5 0 0 1 20 9.5v7A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5z" stroke-linejoin="round" />
        </svg>
        <span class="nav-label">{i18n.t('manager.all')}</span>
        <span class="badge">{totalAll}</span>
      </button>
      {#if folders.length > 0}
        <p class="nav-group">{i18n.t('manager.folders')}</p>
      {/if}
      {#each folders as folder (folder.id)}
        <button
          class="nav-item"
          class:active={folderId === folder.id}
          style="--depth: {folder.depth}"
          onclick={() => (folderId = folder.id)}
        >
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
            <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h4l2 2h7A1.5 1.5 0 0 1 20 9.5v7A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5z" stroke-linejoin="round" />
          </svg>
          <span class="nav-label">{folder.title || i18n.t('manager.unnamedFolder')}</span>
          <span class="badge">{folder.count}</span>
        </button>
      {/each}
    </nav>

    <footer class="rail-footer">
      <a href="/import.html">{i18n.t('import.title')}</a>
      <a href="/settings.html">{i18n.t('settings.title')}</a>
    </footer>
  </aside>

  <section class="main">
    <header class="topbar">
      <div class="search">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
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
        <kbd>/</kbd>
      </div>

      <button type="button" class="primary" onclick={suggest} disabled={suggesting}>
        {suggesting ? i18n.t('manager.suggest.busy') : i18n.t('manager.suggest')}
      </button>
    </header>

    <div class="scroll">
      {#if actionError}
        <p class="banner error" role="alert" transition:fade={{ duration: 160 }}>{actionError}</p>
      {/if}
      {#if notice}
        <p class="banner ok" role="status" transition:fade={{ duration: 160 }}>{notice}</p>
      {/if}

      {#if preview && meta}
        <div in:fly={{ y: -8, duration: 180 }}>
          <SuggestionPanel
            {preview}
            sent={meta.sent}
            total={meta.total}
            rejected={meta.rejected}
            selected={selected}
            onToggle={toggleSuggestion}
            onApply={applySuggestions}
            onCancel={cancelSuggestions}
          />
        </div>
      {/if}

      <div class="scope">
        <h2>{folderId ? (folders.find((f) => f.id === folderId)?.title ?? i18n.t('manager.all')) : i18n.t('manager.all')}</h2>
        <span class="scope-count">{i18n.t('manager.count', { count: items.length })}</span>
      </div>

      {#if bookmarks.error}
        <p class="banner error" role="alert">{i18n.t('manager.error', { message: bookmarks.error })}</p>
      {:else if bookmarks.loading && !bookmarks.snapshot}
        <p class="banner muted">{i18n.t('manager.loading')}</p>
      {:else}
        <BookmarkList {items} selected={bookmarks.selected} onopen={open} ontoggle={(node) => bookmarks.toggle(node.id)} />
      {/if}
    </div>

    {#if selectionSize > 0}
      <div class="actionbar" transition:fly={{ y: 18, duration: 180 }}>
        <span>{i18n.t('manager.selection.count', { count: selectionSize })}</span>
        <button type="button" onclick={removeSelected}>{i18n.t('common.delete')}</button>
        <button type="button" class="ghost" onclick={() => bookmarks.clearSelection()}>
          {i18n.t('manager.selection.clear')}
        </button>
      </div>
    {:else if bookmarks.lastAction}
      <div class="toast" role="status" transition:fly={{ y: 18, duration: 180 }}>
        <span>{bookmarks.lastAction}</span>
        <button type="button" class="ghost" onclick={undo}>{i18n.t('common.undo')}</button>
      </div>
    {/if}
  </section>
</div>