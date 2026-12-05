<script lang="ts">
  import type { Row } from '../lib/bookmarks/query';
  import { domainOf } from '../lib/bookmarks/query';
  import type { SnapshotNode } from '../lib/bookmarks/types';
  import { i18n } from '../stores/locale.svelte';
  import FaviconIcon from './FaviconIcon.svelte';

  interface Props {
    rows: Row[];
    selected: ReadonlySet<string>;
    onopen: (node: SnapshotNode) => void;
    ontoggle: (node: SnapshotNode) => void;
  }

  let { rows, selected, onopen, ontoggle }: Props = $props();
</script>

<ul class="rows">
  {#each rows as row (row.node.id)}
    {@const node = row.node}
    <li
      class="row"
      class:folder={!node.url}
      class:selected={selected.has(node.id)}
      style="--depth: {row.depth}"
    >
      {#if node.url}
        <input
          class="check"
          type="checkbox"
          checked={selected.has(node.id)}
          aria-label={i18n.t('manager.select', { title: node.title || node.url })}
          onchange={() => ontoggle(node)}
        />
        <!-- Opening is the row's own action; selecting is the checkbox's. Two
             controls, so a click never means both (pinmark issue #3). -->
        <button class="open" type="button" onclick={() => onopen(node)} title={node.url}>
          <FaviconIcon title={node.title} url={node.url} />
          <span class="title">{node.title || node.url}</span>
          <span class="domain">{domainOf(node.url)}</span>
        </button>
      {:else}
        <span class="folder-name">{node.title || i18n.t('manager.unnamedFolder')}</span>
        <span class="count">{node.children?.length ?? 0}</span>
      {/if}
    </li>
  {:else}
    <li class="empty">{i18n.t('manager.empty')}</li>
  {/each}
</ul>

<style>
  .rows { list-style: none; margin: 0; padding: 0; }
  .row {
    display: flex; align-items: center; gap: 8px;
    padding-left: calc(var(--depth) * 16px);
    border-bottom: 1px solid var(--border);
    min-height: 40px;
  }
  .row.folder { min-height: 34px; background: var(--surface-2); font-weight: 600; }
  .row.selected { background: var(--selected); }
  .check { margin: 0 0 0 4px; flex: none; }
  .open {
    flex: 1; display: flex; align-items: baseline; gap: 10px; min-width: 0;
    padding: 8px 10px; border: 0; background: none; color: inherit; font: inherit;
    text-align: left; cursor: pointer;
  }
  .open:hover .title { color: var(--accent); text-decoration: underline; }
  .title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .domain { flex: none; color: var(--muted); font-size: 12px; }
  .folder-name { padding: 6px 10px; }
  .count { margin-left: auto; padding-right: 12px; color: var(--muted); font-weight: 400; font-size: 12px; }
  .empty { padding: 32px 12px; color: var(--muted); text-align: center; }
</style>