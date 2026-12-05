<script lang="ts">
  import { onMount } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import BookmarkList from '../../components/BookmarkList.svelte';
  import SuggestionPanel from '../../components/SuggestionPanel.svelte';
  import type { BookmarkReply } from '../../lib/bookmarks/messages';
  import { countBookmarks, filterTree, flattenRows } from '../../lib/bookmarks/query';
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

  let query = $state('');
  let preview = $state<Preview | null>(null);
  let meta = $state<{ sent: number; total: number; rejected: number } | null>(null);
  let selected = new SvelteSet<string>();
  let suggesting = $state(false);
  let actionError = $state<string | null>(null);
  let notice = $state<string | null>(null);

  const filtered = $derived(bookmarks.snapshot ? filterTree(bookmarks.snapshot.roots, query) : []);
  const rows = $derived(flattenRows(filtered));
  const total = $derived(countBookmarks(filtered));
  const selectionSize = $derived(bookmarks.selected.size);

  onMount(() => {
    void i18n.init();
    void bookmarks.refresh();
  });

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

  /**
   * Requests suggestions. Host access is asked for here, inside the click, so
   * the config's origin is the only thing granted — never <all_urls>.
   */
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
      // SvelteSet is reactive on its own; mutate in place instead of reassigning.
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

<main>
  <header>
    <h1>{i18n.t('manager.title')}</h1>
    <input
      class="search"
      type="search"
      placeholder={i18n.t('manager.search.placeholder')}
      aria-label={i18n.t('manager.search.label')}
      bind:value={query}
    />
    <span class="total">{i18n.t('manager.count', { count: total })}</span>
    {#if selectionSize > 0}
      <div class="selection" role="status">
        <span>{i18n.t('manager.selection.count', { count: selectionSize })}</span>
        <button type="button" onclick={removeSelected}>{i18n.t('common.delete')}</button>
        <button type="button" class="ghost" onclick={() => bookmarks.clearSelection()}>
          {i18n.t('manager.selection.clear')}
        </button>
      </div>
    {:else}
      <button type="button" class="ghost" onclick={undo} disabled={!bookmarks.lastAction}>
        {i18n.t('common.undo')}
      </button>
      <button type="button" onclick={suggest} disabled={suggesting}>
        {suggesting ? i18n.t('manager.suggest.busy') : i18n.t('manager.suggest')}
      </button>
    {/if}
  </header>

  {#if actionError}
    <p class="error" role="alert">{actionError}</p>
  {/if}
  {#if notice}
    <p class="ok" role="status">{notice}</p>
  {/if}

  {#if preview && meta}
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
  {/if}

  {#if bookmarks.error}
    <p class="error" role="alert">{i18n.t('manager.error', { message: bookmarks.error })}</p>
  {:else if bookmarks.loading && !bookmarks.snapshot}
    <p class="loading">{i18n.t('manager.loading')}</p>
  {:else}
    <BookmarkList
      rows={rows}
      selected={bookmarks.selected}
      onopen={open}
      ontoggle={(node) => bookmarks.toggle(node.id)}
    />
  {/if}

  {#if bookmarks.lastAction}
    <footer class="toast" role="status">
      <span>{bookmarks.lastAction}</span>
      <button type="button" onclick={undo}>{i18n.t('common.undo')}</button>
    </footer>
  {/if}
</main>
