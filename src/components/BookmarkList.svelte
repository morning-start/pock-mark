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
  }

  let { items, selected, onopen, ontoggle }: Props = $props();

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
    <div class="glyph" aria-hidden="true">🔖</div>
    <p>{i18n.t('manager.empty')}</p>
  </div>
{:else}
  <ul class="items">
    {#each items as item (item.node.id)}
      <li class="item" class:selected={selected.has(item.node.id)} animate:flip={{ duration: 160 }}>
        <span class="check">
          <input
            type="checkbox"
            checked={selected.has(item.node.id)}
            aria-label={i18n.t('manager.select', { title: item.node.title || item.node.url || '' })}
            onchange={() => ontoggle(item.node)}
          />
        </span>

        <button class="row" type="button" onclick={() => onopen(item.node)} title={item.node.url}>
          <FaviconIcon title={item.node.title} url={item.node.url} size={16} />
          <span class="title">{item.node.title || item.node.url}</span>
          <span class="spacer"></span>
          <span class="domain">{domainOf(item.node.url)}</span>
          <span class="ago">{ago(item.node)}</span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .items { list-style: none; margin: 0; padding: 4px 8px; }

  .item {
    display: flex;
    align-items: center;
    border-radius: var(--radius);
    transition: background var(--fast) var(--ease);
  }

  .item:hover { background: var(--hover); }
  .item.selected { background: var(--accent-bg); }

  .check {
    display: grid;
    place-items: center;
    width: 32px;
    align-self: stretch;
  }

  .check input {
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
    width: 15px;
    height: 15px;
  }

  .row {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px 8px 0;
    background: none;
    border: 0;
    border-radius: 0;
    text-align: left;
    height: 36px;
  }

  .row:hover { background: none; }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
  }

  .spacer { flex: 1; }

  .domain,
  .ago {
    flex: none;
    color: var(--muted);
    font-size: 12px;
    white-space: nowrap;
  }

  .ago { color: var(--time); min-width: 54px; text-align: right; }

  .empty {
    display: grid;
    place-items: center;
    gap: 10px;
    padding: 96px 20px;
    color: var(--muted);
  }

  .glyph { font-size: 28px; opacity: 0.5; }
  .empty p { margin: 0; font-size: 13px; }
</style>