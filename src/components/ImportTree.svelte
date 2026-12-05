<script lang="ts">
  import type { DraftRow } from '../lib/import/draft';
  import type { Conflict } from '../lib/import/conflicts';
  import { domainOf } from '../lib/bookmarks/query';

  interface Props {
    rows: DraftRow[];
    conflicts: Map<string, Conflict>;
    ontoggle: (id: string) => void;
  }

  let { rows, conflicts, ontoggle }: Props = $props();

  const badgeText: Record<Conflict['kind'], string> = {
    'exists-same-folder': '已存在·同夹',
    'exists-other-folder': '已存在·异夹',
    'title-differs': '标题不同',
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
      <span class="title" title={node.url ?? node.title}>{node.title || node.url}</span>
      {#if node.kind === 'bookmark'}
        <span class="domain">{domainOf(node.url)}</span>
      {/if}
      {#if conflict}
        <span class="badge" title="与现有书签重复：{conflict.existingTitle}（{conflict.existingFolder || '顶层'}）">
          {badgeText[conflict.kind]}
        </span>
      {/if}
    </li>
  {:else}
    <li class="empty">没有可导入的条目</li>
  {/each}
</ul>

<style>
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
    padding-left: calc(var(--depth) * 18px);
    border-bottom: 1px solid var(--border);
  }

  .row.folder {
    background: var(--surface-2);
    font-weight: 600;
  }

  .check {
    margin-left: 4px;
    flex: none;
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 6px 0;
  }

  .domain {
    color: var(--muted);
    font-size: 12px;
  }

  .badge {
    flex: none;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--warn-bg);
    color: var(--warn-fg);
    font-size: 11px;
    font-weight: 500;
  }

  .empty {
    padding: 32px 12px;
    text-align: center;
    color: var(--muted);
  }
</style>
