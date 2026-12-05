<script lang="ts">
  import { onMount } from 'svelte';
  import BookmarkList from '../../components/BookmarkList.svelte';
  import { countBookmarks, filterTree, flattenRows } from '../../lib/bookmarks/query';
  import type { SnapshotNode } from '../../lib/bookmarks/types';
  import { bookmarks } from '../../stores/bookmarks.svelte';
  import { i18n } from '../../stores/locale.svelte';

  let query = $state('');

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
    {/if}
  </header>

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
