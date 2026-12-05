<script lang="ts">
  import { onMount } from 'svelte';
  import BookmarkList from '../../components/BookmarkList.svelte';
  import { countBookmarks, filterTree, flattenRows } from '../../lib/bookmarks/query';
  import type { SnapshotNode } from '../../lib/bookmarks/types';
  import { bookmarks } from '../../stores/bookmarks.svelte';

  let query = $state('');

  const filtered = $derived(bookmarks.snapshot ? filterTree(bookmarks.snapshot.roots, query) : []);
  const rows = $derived(flattenRows(filtered));
  const total = $derived(countBookmarks(filtered));
  const selectionSize = $derived(bookmarks.selected.size);

  onMount(() => {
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
    <h1>Pockmark</h1>
    <input
      class="search"
      type="search"
      placeholder="搜索标题或网址…"
      bind:value={query}
      aria-label="搜索书签"
    />
    <span class="total">{total} 个书签</span>
    {#if selectionSize > 0}
      <div class="selection" role="status">
        <span>已选 {selectionSize} 项</span>
        <button type="button" onclick={removeSelected}>删除</button>
        <button type="button" class="ghost" onclick={() => bookmarks.clearSelection()}>取消选择</button>
      </div>
    {:else}
      <button type="button" class="ghost" onclick={undo} disabled={!bookmarks.lastAction}>
        撤销
      </button>
    {/if}
  </header>

  {#if bookmarks.error}
    <p class="error" role="alert">读取书签失败：{bookmarks.error}</p>
  {:else if bookmarks.loading && !bookmarks.snapshot}
    <p class="loading">正在读取书签…</p>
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
      <button type="button" onclick={undo}>撤销</button>
    </footer>
  {/if}
</main>
