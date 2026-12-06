<script lang="ts">
  import { flip } from 'svelte/animate';
  import type { PathBookmark } from '../lib/bookmarks/query';
  import { domainOf } from '../lib/bookmarks/query';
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
</script>

{#if items.length === 0}
  <div class="empty">
    <div class="glyph" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M6 4.5h9.5A2.5 2.5 0 0 1 18 7v12.5l-6-3.4-6 3.4z" stroke-linejoin="round" />
      </svg>
    </div>
    <p>{i18n.t('manager.empty')}</p>
  </div>
{:else}
  <ul class="items">
    {#each items as item (item.node.id)}
      <li class="item" class:selected={selected.has(item.node.id)} animate:flip={{ duration: 180 }}>
        <label class="check">
          <input
            type="checkbox"
            checked={selected.has(item.node.id)}
            aria-label={i18n.t('manager.select', { title: item.node.title || item.node.url || '' })}
            onchange={() => ontoggle(item.node)}
          />
        </label>

        <button class="row" type="button" onclick={() => onopen(item.node)} title={item.node.url}>
          <FaviconIcon title={item.node.title} url={item.node.url} size={20} />
          <span class="text">
            <span class="title">{item.node.title || item.node.url}</span>
            <span class="meta">
              <span class="url">{domainOf(item.node.url)}</span>
              {#if item.path}<span class="dot">·</span><span class="path">{item.path}</span>{/if}
            </span>
          </span>
          <span class="open-hint" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M8 5h11v11" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M19 5 5 19" stroke-linecap="round" />
            </svg>
          </span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .items {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .item {
    display: flex;
    align-items: center;
    border-bottom: 1px solid var(--border);
    transition: background var(--fast) var(--ease);
  }

  .item:last-child { border-bottom-color: transparent; }
  .item:hover { background: var(--surface-2); }
  .item.selected { background: var(--accent-soft); }

  .check {
    display: grid;
    place-items: center;
    width: 38px;
    align-self: stretch;
    opacity: 0;
    transition: opacity var(--fast) var(--ease);
  }

  .item:hover .check,
  .item.selected .check,
  .item:focus-within .check { opacity: 1; }

  .check input {
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }

  .row {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 10px 14px 10px 0;
    background: none;
    border: 0;
    border-radius: 0;
    text-align: left;
  }

  .row:hover { background: none; }

  .text { flex: 1; min-width: 0; display: grid; gap: 1px; }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13.5px;
    font-weight: 500;
    color: var(--fg);
  }

  .meta {
    display: flex;
    gap: 6px;
    color: var(--muted);
    font-size: 11.5px;
    overflow: hidden;
    white-space: nowrap;
  }

  .url { flex: none; }

  .path { overflow: hidden; text-overflow: ellipsis; opacity: 0.8; }
  .dot { opacity: 0.5; }

  .open-hint {
    flex: none;
    color: var(--muted);
    opacity: 0;
    transition: opacity var(--fast) var(--ease);
  }

  .item:hover .open-hint { opacity: 1; }

  .empty {
    display: grid;
    place-items: center;
    gap: 12px;
    padding: 88px 20px;
    color: var(--muted);
  }

  .glyph {
    display: grid;
    place-items: center;
    width: 54px;
    height: 54px;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--muted);
  }

  .empty p { margin: 0; font-size: 13px; }
</style>
