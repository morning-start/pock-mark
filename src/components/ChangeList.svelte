<script lang="ts">
  import type { DiffRow } from '../lib/sync/diffview';
  import { i18n } from '../stores/locale.svelte';

  interface Props {
    rows: DiffRow[];
    /** When true each row gets a "keep this" checkbox. */
    selectable?: boolean;
    selected?: ReadonlySet<string>;
    ontoggle?: (key: string) => void;
  }

  let { rows, selectable = false, selected, ontoggle }: Props = $props();
</script>

<ul class="change-list">
  {#each rows as row (row.key)}
    <li class="row {row.kind}" class:pickable={selectable} class:picked={selectable && selected?.has(row.key)}>
      {#if selectable}
        <input
          type="checkbox"
          checked={selected?.has(row.key) ?? false}
          aria-label={i18n.t('diff.row.pick')}
          onchange={() => ontoggle?.(row.key)}
        />
      {/if}
      <span class="mark" aria-hidden="true">
        {row.kind === 'add' ? '+' : row.kind === 'del' ? '−' : '~'}
      </span>
      <span class="body">
        <span class="top">
          <span class="label">{row.label}</span>
        </span>
        <span class="path" title={row.path || row.fromPath || ''}>
          {#if row.change.kind === 'move'}
            {#if row.fromPath}<span class="from">{row.fromPath}</span>{/if}
            <span class="arrow" aria-hidden="true">→</span>
            {row.path}
          {:else}
            {row.path}
          {/if}
        </span>
        {#if row.url}
          <span class="url" title={row.url}>{row.url}</span>
        {/if}
      </span>
    </li>
  {/each}
</ul>

<style>
  .change-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
    min-width: 0;
  }

  .row input { margin: 0; accent-color: var(--color-primary); }

  .mark {
    flex: none;
    width: 16px;
    height: 16px;
    display: grid;
    place-items: center;
    border-radius: var(--radius-sm);
    font: 700 11px/1 var(--font-mono);
  }

  /* git 配色：红 = 删除，绿 = 新增，黄 = 修改 */
  .row.del { background: var(--color-danger-soft); color: var(--color-danger); }
  .row.del .mark { background: color-mix(in srgb, var(--color-danger) 16%, transparent); }

  .row.add { background: var(--color-success-soft); color: var(--color-success); }
  .row.add .mark { background: color-mix(in srgb, var(--color-success) 16%, transparent); }

  .row.mod { background: var(--color-warning-soft); color: var(--color-warning); }
  .row.mod .mark { background: color-mix(in srgb, var(--color-warning) 16%, transparent); }

  .body {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 1px;
  }

  .top {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }

  .path {
    display: flex;
    align-items: baseline;
    gap: 4px;
    color: inherit;
    opacity: 0.7;
    font-size: var(--text-xs);
    overflow: hidden;
    white-space: nowrap;
  }

  .path .from { text-decoration: line-through; opacity: 0.7; }
  .path .arrow { flex: none; }
  .path > :last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .url {
    color: inherit;
    opacity: 0.7;
    font-size: var(--text-xs);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row.pickable { cursor: pointer; }
  .row.picked { outline: 1px solid color-mix(in srgb, var(--color-primary) 40%, transparent); }
</style>