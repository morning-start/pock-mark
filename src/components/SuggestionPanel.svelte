<script lang="ts">
  import type { Preview, PreviewItem } from '../lib/agent/preview';
  import { i18n } from '../stores/locale.svelte';
  import FaviconIcon from './FaviconIcon.svelte';

  interface Props {
    preview: Preview;
    sent: number;
    total: number;
    rejected: number;
    selected: ReadonlySet<string>;
    onToggle: (id: string) => void;
    onApply: () => void;
    onCancel: () => void;
    onRegenerate: () => void;
    onSelectAll: () => void;
    onHighOnly: () => void;
  }

  let { preview, sent, total, rejected, selected, onToggle, onApply, onCancel, onRegenerate, onSelectAll, onHighOnly }: Props = $props();

  const HIGH = 0.7;

  const picked = $derived(preview.items.filter((item) => selected.has(item.bookmarkId)));
  const moves = $derived(picked.filter((item) => item.action !== 'keep'));

  /** Folders that only exist because some kept row needs them. */
  const newFolders = $derived.by(() => {
    const targets = new Set(moves.filter((item) => item.action === 'new-folder').map((item) => item.targetFolder));
    return preview.newFolders.filter((name) => targets.has(name));
  });

  const highCount = $derived(preview.items.filter((item) => item.confidence >= HIGH).length);

  function tag(item: PreviewItem): string {
    if (item.action === 'new-folder') return i18n.t('agent.review.newFolderTag');
    if (item.action === 'keep') return i18n.t('agent.review.keepTag');
    return i18n.t('agent.review.existsTag');
  }

  function level(item: PreviewItem): 'high' | 'mid' | 'low' {
    if (item.confidence >= HIGH) return 'high';
    return item.confidence >= 0.4 ? 'mid' : 'low';
  }
</script>

<section class="review">
  <div class="review-main">
    <header class="review-head">
      <div>
        <h2>{i18n.t('agent.review.title', { count: preview.items.length })}</h2>
        <p class="facts">
          {i18n.t('agent.review.facts', { sent, total })}
          {#if rejected > 0}<span class="warn">· {i18n.t('agent.panel.rejected', { count: rejected })}</span>{/if}
        </p>
      </div>
      <div class="head-actions">
        <button type="button" class="ghost" onclick={onSelectAll}>{i18n.t('agent.review.selectAll')}</button>
        <button type="button" class="ghost" onclick={onHighOnly} disabled={highCount === preview.items.length}>
          {i18n.t('agent.review.highOnly')}
        </button>
      </div>
    </header>

    {#if preview.items.length === 0}
      <p class="empty">{i18n.t('agent.panel.empty')}</p>
    {:else}
      <ul class="sug-list">
        {#each preview.items as item (item.bookmarkId)}
          <li class="sug" class:on={selected.has(item.bookmarkId)}>
            <input
              type="checkbox"
              checked={selected.has(item.bookmarkId)}
              aria-label={i18n.t('agent.review.pick')}
              onchange={() => onToggle(item.bookmarkId)}
            />
            <div class="sug-body">
              <div class="sug-title">
                <FaviconIcon title={item.title} url={item.url} size={16} />
                <span class="name">{item.title}</span>
              </div>
              <div class="sug-move">
                <span class="from">{item.currentFolder}</span>
                <span class="arrow" aria-hidden="true">→</span>
                <span class="to">{item.targetFolder}</span>
                <span class="tag">{tag(item)}</span>
              </div>
            </div>
            <div class="conf" data-level={level(item)}>
              <span class="bar"><i style="width: {Math.round(item.confidence * 100)}%"></i></span>
              <span class="num">{Math.round(item.confidence * 100)}%</span>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <aside class="review-side">
    <div class="side-block">
      <h3>{i18n.t('agent.review.writeTitle')}</h3>
      <div class="diff">
        {#each newFolders as folder (folder)}
          <p class="diff-row" data-kind="add"><span class="mark">+</span><span class="what">{i18n.t('agent.review.newFolder')}</span><code>{folder}</code></p>
        {/each}
        {#if moves.length > 0}
          <p class="diff-row" data-kind="move">
            <span class="mark">→</span>
            <span class="what">{i18n.t('agent.review.move', { count: moves.length })}</span>
            <code>applyChanges</code>
          </p>
        {:else}
          <p class="diff-row"><span class="what muted">{i18n.t('agent.review.nothing')}</span></p>
        {/if}
      </div>
      <p class="caption">{i18n.t('agent.review.caption')}</p>
    </div>

    <div class="side-block">
      <h3>{i18n.t('agent.review.sentTitle')}</h3>
      <p class="caption">{i18n.t('agent.review.sentCaption')}</p>
      <div class="diff">
        {#each preview.items.slice(0, 3) as item (item.bookmarkId)}
          <p class="diff-row"><span class="what muted">{item.title}</span><code>{item.url}</code></p>
        {/each}
        {#if preview.items.length > 3}
          <p class="diff-row"><span class="what muted">{i18n.t('agent.review.more', { count: preview.items.length - 3 })}</span></p>
        {/if}
      </div>
    </div>

    <div class="side-foot">
      <p class="guard">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <rect x="5" y="10" width="14" height="9" rx="2" />
          <path d="M8 10V7.5a4 4 0 0 1 8 0V10" stroke-linecap="round" />
        </svg>
        <span>{i18n.t('agent.review.guard')}</span>
      </p>
      <button type="button" class="primary" onclick={onApply} disabled={moves.length === 0}>
        {i18n.t('agent.panel.apply', { count: moves.length })}
      </button>
      <button type="button" onclick={onRegenerate}>{i18n.t('agent.review.regenerate')}</button>
      <button type="button" class="ghost" onclick={onCancel}>{i18n.t('agent.review.cancel')}</button>
      <span class="apply-note">{i18n.t('agent.review.picked', { picked: picked.length, total: preview.items.length })}</span>
    </div>
  </aside>
</section>

<style>
  .review {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    gap: var(--space-4);
    margin: var(--space-3) var(--space-4);
    align-items: start;
  }

  .review-main { min-width: 0; }

  .review-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
    padding-bottom: var(--space-3);
  }

  .review-head h2 { font-size: var(--text-lg); }
  .facts { margin: 4px 0 0; color: var(--color-faint); font-size: var(--text-sm); }
  .warn { color: var(--color-warning); }
  .head-actions { display: flex; gap: var(--space-2); flex: none; }

  .sug-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--color-line); }

  .sug {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-2);
    border-bottom: 1px solid var(--color-line);
    transition: background var(--dur-fast) var(--ease);
  }

  .sug:hover { background: var(--color-surface-2); }
  .sug.on { background: var(--color-primary-soft); }
  .sug input { accent-color: var(--color-primary); margin: 0; }

  .sug-body { flex: 1; min-width: 0; display: grid; gap: 3px; }

  .sug-title { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--text-md); }

  .sug-move {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--color-muted);
    font-size: var(--text-sm);
    min-width: 0;
  }
  .from { color: var(--color-faint); }
  .arrow { color: var(--color-faint); }
  .to { color: var(--color-text); }
  .tag {
    margin-left: 6px;
    padding: 0 6px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-line);
    color: var(--color-muted);
    font-size: var(--text-xs);
  }

  .conf { flex: none; display: flex; align-items: center; gap: 6px; width: 92px; }
  .conf .bar {
    flex: 1;
    height: 4px;
    border-radius: 2px;
    background: var(--color-surface-3);
    overflow: hidden;
  }
  .conf .bar i { display: block; height: 100%; background: var(--color-primary); }
  .conf[data-level='mid'] .bar i { background: var(--color-warning); }
  .conf[data-level='low'] .bar i { background: var(--color-line-strong); }
  .conf .num { color: var(--color-faint); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }

  .review-side {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    background: var(--color-surface-2);
  }

  .side-block { display: grid; gap: var(--space-2); }
  .side-block h3 { font-size: var(--text-sm); color: var(--color-muted); }
  .caption { margin: 0; color: var(--color-faint); font-size: var(--text-xs); line-height: 1.6; }

  .diff { display: grid; gap: 4px; }
  .diff-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-size: var(--text-sm);
    min-width: 0;
  }
  .diff-row .mark { flex: none; width: 12px; text-align: center; color: var(--color-primary); font-weight: 600; }
  .diff-row[data-kind='move'] .mark { color: var(--color-muted); }
  .diff-row .what { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .diff-row code {
    margin-left: auto;
    padding: 0 5px;
    border-radius: var(--radius-sm);
    background: var(--color-surface-3);
    color: var(--color-muted);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    white-space: nowrap;
  }
  .diff-row .muted { color: var(--color-muted); }

  .side-foot { display: grid; gap: var(--space-2); padding-top: var(--space-2); border-top: 1px solid var(--color-line); }
  .guard { display: flex; gap: 6px; margin: 0; color: var(--color-faint); font-size: var(--text-xs); line-height: 1.55; }
  .guard svg { flex: none; margin-top: 2px; }
  .apply-note { color: var(--color-faint); font-size: var(--text-xs); text-align: center; }

  .empty { margin: 0; padding: var(--space-6); color: var(--color-faint); text-align: center; }

  @media (max-width: 1080px) {
    .review { grid-template-columns: 1fr; }
  }
</style>
