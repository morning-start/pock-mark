<script lang="ts">
  import type { Preview, PreviewItem } from '../lib/agent/preview';
  import { i18n } from '../stores/locale.svelte';

  interface Props {
    preview: Preview;
    sent: number;
    total: number;
    rejected: number;
    selected: ReadonlySet<string>;
    onToggle: (id: string) => void;
    onApply: () => void;
    onCancel: () => void;
  }

  let { preview, sent, total, rejected, selected, onToggle, onApply, onCancel }: Props = $props();

  const arrow = ' → ';

  function label(item: PreviewItem): string {
    return `${item.currentFolder}${arrow}${item.targetFolder}`;
  }
</script>

<section class="panel" aria-label={i18n.t('agent.panel.title')}>
  <header>
    <h2>{i18n.t('agent.panel.title')}</h2>
    <span class="meta">{i18n.t('agent.panel.subtitle', { sent, total })}</span>
    {#if rejected > 0}
      <span class="warn">{i18n.t('agent.panel.rejected', { count: rejected })}</span>
    {/if}
  </header>

  {#if preview.items.length === 0}
    <p class="empty">{i18n.t('agent.panel.empty')}</p>
  {:else}
    <ul class="rows">
      {#each preview.items as item (item.bookmarkId)}
        <li class="row">
          <input
            type="checkbox"
            checked={selected.has(item.bookmarkId)}
            aria-label={item.title}
            onchange={() => onToggle(item.bookmarkId)}
          />
          <span class="title" title={item.title}>{item.title}</span>
          <span class="move" class:keep={item.action === 'keep'}>{label(item)}</span>
          <span class="confidence">{Math.round(item.confidence * 100)}%</span>
        </li>
      {/each}
    </ul>
  {/if}

  <footer>
    <button type="button" class="primary" onclick={onApply} disabled={selected.size === 0}>
      {i18n.t('agent.panel.apply', { count: selected.size })}
    </button>
    <button type="button" class="ghost" onclick={onCancel}>{i18n.t('common.cancel')}</button>
  </footer>
</section>

<style>
  .panel {
    margin: 16px 0;
    border: 1px solid var(--border);
    border-radius: 10px;
    overflow: hidden;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 12px;
    padding: 10px 14px;
    background: var(--surface-2);
  }

  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  .meta {
    color: var(--muted);
    font-size: 12px;
  }

  .warn {
    color: var(--warn-fg);
    font-size: 12px;
  }

  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    border-top: 1px solid var(--border);
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .move {
    color: var(--accent);
    font-size: 12px;
  }

  .move.keep {
    color: var(--muted);
  }

  .confidence {
    width: 44px;
    text-align: right;
    color: var(--muted);
    font-size: 12px;
  }

  .empty {
    margin: 0;
    padding: 24px 14px;
    color: var(--muted);
  }

  footer {
    display: flex;
    gap: 10px;
    padding: 12px 14px;
    border-top: 1px solid var(--border);
  }

  button {
    padding: 7px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface-2);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  button.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }

  button.ghost {
    background: none;
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
