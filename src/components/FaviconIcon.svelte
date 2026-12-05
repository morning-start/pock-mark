<script lang="ts">
  import { faviconUrl, initialOf } from '../lib/bookmarks/favicon';

  interface Props {
    title: string;
    url?: string;
    size?: number;
  }

  let { title, url, size = 16 }: Props = $props();

  // Chrome serves page icons from its own cache; Firefox has no such endpoint.
  // The path is Chrome's private endpoint, not a packaged file, so the typed
  // PublicPath union does not cover it.
  const getURL = browser.runtime.getURL as (path: string) => string;
  const src = $derived(faviconUrl(url, { getURL, isFirefox: import.meta.env.FIREFOX }));

  let failed = $state(false);
</script>

{#if src && !failed}
  <img class="icon" {src} width={size} height={size} alt="" loading="lazy" onerror={() => (failed = true)} />
{:else}
  <span class="fallback" style="--size: {size}px" aria-hidden="true">{initialOf(title, url)}</span>
{/if}

<style>
  .icon {
    flex: none;
    border-radius: 3px;
  }

  .fallback {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--size);
    height: var(--size);
    border-radius: 3px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--muted);
    font-size: calc(var(--size) * 0.6);
    font-weight: 600;
    line-height: 1;
  }
</style>
