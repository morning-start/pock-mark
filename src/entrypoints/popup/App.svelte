<script lang="ts">
  import { onMount } from 'svelte';
  import { i18n } from '../../stores/locale.svelte';

  interface Counts {
    bookmarks: number;
    folders: number;
  }

  let counts = $state<Counts | null>(null);
  let error = $state<string | null>(null);

  const version = browser.runtime.getManifest().version;

  function countTree(nodes: Browser.bookmarks.BookmarkTreeNode[]): Counts {
    let bookmarks = 0;
    let folders = 0;
    for (const node of nodes) {
      if (node.url) {
        bookmarks += 1;
      } else {
        folders += 1;
        if (node.children) {
          const child = countTree(node.children);
          bookmarks += child.bookmarks;
          folders += child.folders;
        }
      }
    }
    return { bookmarks, folders };
  }

  onMount(async () => {
    await i18n.init();
    try {
      counts = countTree(await browser.bookmarks.getTree());
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  });
</script>

<main>
  <h1>Pockmark</h1>
  <p class="subtitle">v{version}</p>

  {#if error}
    <p class="error">{i18n.t('popup.error', { message: error })}</p>
  {:else if counts}
    <section class="stats">
      <div class="stat">
        <span class="stat-value">{counts.bookmarks}</span>
        <span class="stat-label">{i18n.t('popup.bookmarks')}</span>
      </div>
      <div class="stat">
        <span class="stat-value">{counts.folders}</span>
        <span class="stat-label">{i18n.t('popup.folders')}</span>
      </div>
    </section>
  {:else}
    <p class="note">{i18n.t('popup.loading')}</p>
  {/if}

  <p class="note">{i18n.t('popup.footer')}</p>
</main>
