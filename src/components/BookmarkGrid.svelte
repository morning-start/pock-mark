<script lang="ts">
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
    ondragstart?: (node: SnapshotNode) => void;
    ondragend?: () => void;
    onmenu?: (node: SnapshotNode, event: MouseEvent) => void;
    /** Whether a drop into this folder is allowed (the manager owns the rule). */
    canDrop?: (folderId: string) => boolean;
    ondropinto?: (folderId: string) => void;
  }

  let { items, selected, onopen, ontoggle, ondragstart, ondragend, onmenu, canDrop, ondropinto }: Props = $props();
  let dropId = $state<string | null>(null);

  /** Group by the bookmark's own folder so the grid reads like the reference. */
  const groups = $derived.by(() => {
    const map = new Map<string, { id: string | null; name: string; items: PathBookmark[] }>();
    for (const item of items) {
      const id = item.node.parentId ?? null;
      const name = item.path || i18n.t('manager.all');
      const key = id ?? `name:${name}`;
      const bucket = map.get(key);
      if (bucket) bucket.items.push(item);
      else map.set(key, { id, name, items: [item] });
    }
    return [...map.values()];
  });
</script>

{#if items.length === 0}
  <div class="empty">
    <div class="glyph" aria-hidden="true">🔖</div>
    <p>{i18n.t('manager.empty')}</p>
  </div>
{:else}
  <div class="columns">
    {#each groups as group (group.name)}
      <section
        class="column"
        role="group"
        aria-label={group.name}
        class:drop={group.id !== null && dropId === group.id}
        ondragover={(event) => {
          if (!group.id || !canDrop?.(group.id)) return;
          event.preventDefault();
          dropId = group.id;
        }}
        ondragleave={() => {
          if (dropId === group.id) dropId = null;
        }}
        ondrop={(event) => {
          event.preventDefault();
          const target = group.id;
          dropId = null;
          if (target) ondropinto?.(target);
        }}
      >
        <header>
          <span class="folder" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7">
              <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h4l2 2h7A1.5 1.5 0 0 1 20 9.5v7A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5z" stroke-linejoin="round" />
            </svg>
          </span>
          <h3 title={group.name}>{group.name}</h3>
          <span class="count">· {group.items.length}</span>
        </header>
        <ul>
          {#each group.items as item (item.node.id)}
            <li
              class="card"
              class:selected={selected.has(item.node.id)}
              draggable="true"
              ondragstart={(event) => {
                event.dataTransfer?.setData('text/plain', item.node.id);
                if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
                ondragstart?.(item.node);
              }}
              ondragend={() => ondragend?.()}
              oncontextmenu={(event) => {
                event.preventDefault();
                onmenu?.(item.node, event);
              }}
            >
              <span class="check">
                <input
                  type="checkbox"
                  checked={selected.has(item.node.id)}
                  aria-label={i18n.t('manager.select', { title: item.node.title || item.node.url || '' })}
                  onchange={() => ontoggle(item.node)}
                />
              </span>
              <button type="button" onclick={() => onopen(item.node)} title={domainOf(item.node.url)}>
                <FaviconIcon title={item.node.title} url={item.node.url} size={16} />
                <span class="title">{item.node.title || item.node.url}</span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
{/if}

<style>
  .columns {
    display: grid;
    /* Wide enough for a real bookmark title; the cap stops 1600px windows
       from squeezing six skinny columns out of the same content. */
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 20px 28px;
    padding: 14px 18px 90px;
    align-content: start;
    width: 100%;
    max-width: 1360px;
    margin-inline: auto;
  }

  .column.drop { outline: 2px dashed var(--accent); outline-offset: 4px; border-radius: var(--radius); }

  .column header {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    padding: 0 2px 8px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 8px;
  }

  .column header > :first-child { flex: none; }

  .column h3 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--fg-soft);
  }
  .folder { font-size: 12px; }
  .count { color: var(--muted); font-size: 12px; }

  .column ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }

  .card {
    display: flex;
    align-items: center;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow-1);
    transition: border-color var(--fast) var(--ease), box-shadow var(--fast) var(--ease), background var(--fast) var(--ease);
  }

  .card:hover { border-color: var(--accent); box-shadow: var(--shadow-2); }
  .card.selected { background: var(--accent-bg); border-color: var(--accent); }

  .check {
    display: grid;
    place-items: center;
    width: 26px;
    align-self: stretch;
    opacity: 0;
    transition: opacity var(--fast) var(--ease);
  }

  .card:hover .check,
  .card.selected .check { opacity: 1; }

  .check input { margin: 0; accent-color: var(--accent); width: 14px; height: 14px; cursor: pointer; }

  .card button {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px 8px 0;
    background: none;
    border: 0;
    border-radius: 0;
    text-align: left;
  }

  .card button:hover { background: none; }

  .title {
    flex: 1;
    min-width: 0;
    /* Two lines read better than one clipped line: a bookmark title is long
       and the point of this view is browsing, not density. */
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    white-space: normal;
    line-height: 1.35;
    font-size: 12.5px;
  }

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