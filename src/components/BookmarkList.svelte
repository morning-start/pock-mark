<script lang="ts">
  import { flip } from 'svelte/animate';
  import type { PathBookmark } from '../lib/bookmarks/query';
  import { domainOf } from '../lib/bookmarks/query';
  import { timeParts, toEpochMs } from '../lib/bookmarks/time';
  import type { SnapshotNode } from '../lib/bookmarks/types';
  import { i18n } from '../stores/locale.svelte';
  import FaviconIcon from './FaviconIcon.svelte';

  interface Props {
    items: PathBookmark[];
    selected: ReadonlySet<string>;
    onopen: (node: SnapshotNode) => void;
    ontoggle: (node: SnapshotNode) => void;
    ondragstart?: (node: SnapshotNode) => void;
    ondragend?: () => void;
    onmenu?: (node: SnapshotNode, event: MouseEvent) => void;
  }

  let { items, selected, onopen, ontoggle, ondragstart, ondragend, onmenu }: Props = $props();
  let dragging = $state<string | null>(null);

  const now = Date.now();

  const UNIT_KEY = {
    minute: 'time.minute',
    hour: 'time.hour',
    day: 'time.day',
    week: 'time.week',
    month: 'time.month',
    year: 'time.year',
  } as const;

  function ago(node: SnapshotNode): string {
    const parts = timeParts(toEpochMs(node.addDate), now);
    if (!parts) return '';
    if (parts.unit === 'now') return i18n.t('time.now');
    return i18n.t(UNIT_KEY[parts.unit], { count: parts.value });
  }
</script>

{#if items.length === 0}
  <div class="empty">
    <p class="empty-title">{i18n.t('manager.empty')}</p>
    <p class="empty-hint">{i18n.t('manager.emptyHint')}</p>
  </div>
{:else}
  <ul class="items">
    {#each items as item (item.node.id)}
      <li
        class="row"
        class:selected={selected.has(item.node.id)}
        class:dragging={dragging === item.node.id}
        draggable="true"
        animate:flip={{ duration: 160 }}
        ondragstart={(event) => {
          dragging = item.node.id;
          event.dataTransfer?.setData('text/plain', item.node.id);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          ondragstart?.(item.node);
        }}
        ondragend={() => {
          dragging = null;
          ondragend?.();
        }}
        oncontextmenu={(event) => {
          event.preventDefault();
          onmenu?.(item.node, event);
        }}
      >
        <input
          class="pick"
          type="checkbox"
          checked={selected.has(item.node.id)}
          aria-label={i18n.t('manager.select', { title: item.node.title || item.node.url || '' })}
          onchange={() => ontoggle(item.node)}
        />
        <FaviconIcon title={item.node.title} url={item.node.url} size={20} />
        <button class="row-main" type="button" onclick={() => onopen(item.node)} title={item.node.url}>
          <span class="title">{item.node.title || item.node.url}</span>
          <span class="url">{item.node.url ? domainOf(item.node.url) : ''}</span>
        </button>
        <span class="path">{item.path}</span>
        <span class="ago">{ago(item.node)}</span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .items { list-style: none; margin: 0; padding: 0; }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: 40px;
    padding: 0 var(--space-4);
    border-bottom: 1px solid var(--color-line);
    transition: background var(--dur-fast) var(--ease);
  }

  .row:hover { background: var(--color-surface-2); }
  .row { cursor: grab; }
  .row:active { cursor: grabbing; }
  .row.dragging { opacity: 0.45; }
  .row.selected { background: var(--color-primary-soft); }

  .pick {
    width: 14px;
    height: 14px;
    margin: 0;
    flex: none;
    accent-color: var(--color-primary);
    opacity: 0.45;
    cursor: pointer;
    transition: opacity var(--dur-fast) var(--ease);
  }

  .row:hover .pick,
  .row.selected .pick,
  .pick:focus-visible,
  .pick:checked { opacity: 1; }

  .row-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: var(--space-3);
    height: 100%;
    padding: 0;
    border: 0;
    background: none;
    text-align: left;
  }

  .row-main > * { flex: none; }
  .row-main .url { flex: 1; }

  .row-main:hover { background: none; }

  .title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text);
    font-size: var(--text-md);
  }

  .row:hover .title { color: var(--color-primary-hover); }

  .url {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-faint);
    font-size: var(--text-sm);
  }

  .path {
    flex: none;
    width: 132px;
    text-align: right;
    color: var(--color-muted);
    font-size: var(--text-sm);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ago {
    flex: none;
    width: 64px;
    text-align: right;
    color: var(--color-faint);
    font-size: var(--text-sm);
  }

  .empty {
    display: grid;
    gap: 6px;
    place-items: center;
    padding: var(--space-8, 64px) var(--space-4);
    text-align: center;
  }

  .empty-title { margin: 0; color: var(--color-text); font-size: var(--text-md); }
  .empty-hint { margin: 0; color: var(--color-faint); font-size: var(--text-sm); }

  @media (max-width: 1000px) {
    .url { display: none; }
    .path { width: 104px; }
  }
</style>