<script lang="ts">
  import type { DraftRow } from '../lib/import/draft';
  import type { Conflict } from '../lib/import/conflicts';
  import { domainOf } from '../lib/bookmarks/query';
  import { i18n } from '../stores/locale.svelte';
  import FaviconIcon from './FaviconIcon.svelte';

  interface Props {
    rows: DraftRow[];
    conflicts: Map<string, Conflict>;
    ontoggle: (id: string) => void;
  }

  let { rows, conflicts, ontoggle }: Props = $props();

  const badgeKey: Record<Conflict['kind'], 'import.badge.sameFolder' | 'import.badge.otherFolder' | 'import.badge.titleDiffers'> = {
    'exists-same-folder': 'import.badge.sameFolder',
    'exists-other-folder': 'import.badge.otherFolder',
    'title-differs': 'import.badge.titleDiffers',
  };
</script>

<ul class="rows">
  {#each rows as row (row.node.id)}
    {@const node = row.node}
    {@const conflict = conflicts.get(node.id)}
    <li class="row" class:folder={node.kind === 'folder'} style="--depth: {row.node.depth}">
      <input
        class="check"
        type="checkbox"
        checked={row.state === 'all'}
        indeterminate={row.state === 'some'}
        aria-label={node.title}
        onchange={() => ontoggle(node.id)}
      />
      {#if node.kind === 'bookmark'}
        <FaviconIcon title={node.title} url={node.url} size={14} />
      {/if}
      <span class="title" title={node.url ?? node.title}>{node.title || node.url}</span>
      {#if node.kind === 'bookmark'}
        <span class="domain">{domainOf(node.url)}</span>
      {/if}
      {#if conflict}
        <span
          class="badge"
          title={i18n.t('import.badge.tooltip', {
            title: conflict.existingTitle,
            folder: conflict.existingFolder || i18n.t('import.folder.top'),
          })}
        >
          {i18n.t(badgeKey[conflict.kind])}
        </span>
      {/if}
    </li>
  {:else}
    <li class="empty">{i18n.t('import.rows.empty')}</li>
  {/each}
</ul>

<style>
  .rows { list-style: none; margin: 0; padding: 0; }
  .row {
    display: flex; align-items: center; gap: 8px; min-height: 38px;
    padding-left: calc(10px + var(--depth) * 18px);
    border-bottom: 1px solid var(--border);
    transition: background var(--fast) var(--ease);
  }

  .row:hover { background: var(--surface-2); }
  .row.folder { background: color-mix(in srgb, var(--surface-2) 70%, var(--surface)); font-weight: 600; font-size: 12.5px; color: var(--fg-soft); }
  .check { margin-left: 4px; flex: none; }
  .title {
    flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis;
    white-space: nowrap; padding: 6px 0;
  }
  .domain { color: var(--muted); font-size: 12px; }
  .badge {
    flex: none; padding: 1px 7px; border-radius: 999px;
    background: var(--warn-bg); color: var(--warn-fg); font-size: 11px; font-weight: 500;
  }
  .empty { padding: 32px 12px; text-align: center; color: var(--muted); }
</style>