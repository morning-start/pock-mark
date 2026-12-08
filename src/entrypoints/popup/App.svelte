<script lang="ts">
  import { onMount } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import type { BookmarkReply, SnapshotReply } from '../../lib/bookmarks/messages';
  import type { Snapshot, SnapshotNode } from '../../lib/bookmarks/types';
  import { countBookmarks } from '../../lib/bookmarks/query';
  import { domainOf } from '../../lib/bookmarks/query';
  import { timeParts, toEpochMs } from '../../lib/bookmarks/time';
  import { i18n } from '../../stores/locale.svelte';

  interface FolderRow {
    id: string;
    title: string;
    count: number;
  }

  let snapshot = $state<Snapshot | null>(null);
  let folders = $state<FolderRow[]>([]);
  let targetId = $state('');
  let tabTitle = $state('');
  let tabHost = $state('');
  let tabUrl = $state('');
  let saved = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let lastSync = $state<number | null>(null);

  const version = browser.runtime.getManifest().version;
  const total = $derived(snapshot ? countBookmarks(snapshot.roots) : 0);
  const targetTitle = $derived(folders.find((folder) => folder.id === targetId)?.title ?? '');

  onMount(async () => {
    await i18n.init();
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    tabTitle = tab?.title ?? '';
    tabUrl = tab?.url ?? '';
    tabHost = tabUrl ? domainOf(tabUrl) : '';

    const { syncState } = (await browser.storage.local.get('syncState')) as { syncState?: { lastSyncAt?: number } };
    lastSync = syncState?.lastSyncAt ?? null;
    await load();
  });

  async function send<T>(request: unknown): Promise<T> {
    const reply = (await browser.runtime.sendMessage(request)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error(i18n.t('settings.error.background'));
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
  }

  async function load(): Promise<void> {
    try {
      const data = await send<SnapshotReply>({ type: 'bookmarks:snapshot' });
      snapshot = data.snapshot;
      const rows: FolderRow[] = [];
      const walk = (nodes: SnapshotNode[], trail: string[]) => {
        for (const node of nodes) {
          if (node.url) continue;
          rows.push({
            id: node.id,
            title: [...trail, node.title].filter(Boolean).join(' / '),
            count: countBookmarks(node.children ?? []),
          });
          walk(node.children ?? [], [...trail, node.title]);
        }
      };
      walk(data.snapshot.roots, []);
      folders = rows.sort((a, b) => b.count - a.count).slice(0, 5);
      targetId = folders[0]?.id ?? '';
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }

  async function save(): Promise<void> {
    if (!tabUrl || !targetId) return;
    busy = true;
    error = null;
    try {
      await send({
        type: 'bookmarks:apply',
        changes: [{ kind: 'create', tempId: 'popup', parentId: targetId, title: tabTitle || tabUrl }].concat(
          tabUrl ? [] : [],
        ),
        label: 'popup',
      });
      saved = true;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      busy = false;
    }
  }

  async function undo(): Promise<void> {
    busy = true;
    try {
      await send({ type: 'bookmarks:undo' });
      saved = false;
      await load();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      busy = false;
    }
  }

  function syncLabel(): string {
    if (!lastSync) return i18n.t('popup.neverSynced');
    const parts = timeParts(lastSync, Date.now());
    if (!parts) return i18n.t('popup.neverSynced');
    const unit = parts.unit === 'now' ? 'time.now' : `time.${parts.unit}`;
    const map = {
      'time.now': 'time.now',
      'time.minute': 'time.minute',
      'time.hour': 'time.hour',
      'time.day': 'time.day',
      'time.week': 'time.week',
      'time.month': 'time.month',
      'time.year': 'time.year',
    } as const;
    return i18n.t('popup.lastSync', { time: i18n.t(map[unit as keyof typeof map], { count: parts.value }) });
  }
</script>

<div class="popup">
  <header class="pop-head">
    <span class="brand-mark">P</span>
    <strong>Pockmark</strong>
    <span class="ver">v{version}</span>
    <a class="link" href="/settings.html">{i18n.t('settings.title')}</a>
  </header>

  {#if error}
    <p class="note bad" role="alert" transition:fade={{ duration: 120 }}>{error}</p>
  {/if}

  {#if !tabUrl}
    <p class="note">{i18n.t('popup.noTabs')}</p>
  {:else}
    <section class="now">
      <div class="site">
        <span class="fav">{tabHost.charAt(0).toUpperCase() || '·'}</span>
        <span class="host">{tabHost}</span>
      </div>
      <p class="title">{tabTitle || tabUrl}</p>
      <p class="target">{i18n.t('popup.save', { folder: targetTitle })}</p>
      <button class="btn primary" type="button" onclick={save} disabled={busy || !targetId}>
        {i18n.t('popup.save', { folder: targetTitle })}
      </button>
    </section>
  {/if}

  {#if saved}
    <div class="note ok" role="status" transition:fly={{ y: -4, duration: 140 }}>
      <span>{i18n.t('popup.savedTo', { folder: targetTitle })}</span>
      <button class="link" type="button" onclick={undo} disabled={busy}>{i18n.t('common.undo')}</button>
    </div>
  {/if}

  <section class="recent">
    <div class="recent-head">
      <h2>{i18n.t('popup.recent')}</h2>
      <a href="/manager.html">{i18n.t('popup.openManager')}</a>
    </div>
    {#each folders as folder (folder.id)}
      <button class="row" class:active={folder.id === targetId} type="button" onclick={() => (targetId = folder.id)}>
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7">
          <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h4l2 2h7A1.5 1.5 0 0 1 20 9.5v7A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5z" stroke-linejoin="round" />
        </svg>
        <span class="name">{folder.title}</span>
        <span class="n">{folder.count}</span>
      </button>
    {/each}
  </section>

  <section class="stats">
    <div>
      <span class="v">{total}</span>
      <span class="k">{i18n.t('popup.bookmarks')}</span>
    </div>
    <div>
      <span class="v">{folders.length}</span>
      <span class="k">{i18n.t('popup.folders')}</span>
    </div>
    <div class="sync">
      <span class="k">{syncLabel()}</span>
    </div>
  </section>

  <footer class="pop-foot">
    <a class="btn" href="/manager.html">{i18n.t('popup.openManager')}</a>
    <a class="btn" href="/import.html">{i18n.t('popup.openImport')}</a>
  </footer>
</div>

<style>
  :global(html), :global(body) { width: 340px; }
  :global(body) { background: var(--color-bg); margin: 0; }

  .popup {
    width: 340px;
    padding: var(--space-3);
    display: grid;
    gap: var(--space-3);
    background: var(--color-surface);
  }

  .pop-head { display: flex; align-items: center; gap: var(--space-2); }
  .brand-mark {
    width: 22px; height: 22px;
    display: grid; place-items: center;
    border-radius: var(--radius-md);
    background: var(--color-primary-solid);
    color: var(--color-primary-ink);
    font: 700 11px/1 var(--font-sans);
  }
  .pop-head strong { font: 600 var(--text-md)/1 var(--font-sans); }
  .ver { color: var(--color-muted); font-size: var(--text-xs); }
  .pop-head .link { margin-left: auto; height: 24px; display: inline-flex; align-items: center; padding: 0 6px; border: 0; background: none; color: var(--color-muted); font-size: var(--text-sm); }
  .pop-head .link:hover { color: var(--color-primary-hover); background: none; }

  .now {
    display: grid; gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-lg);
    background: var(--color-surface-2);
  }
  .site { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
  .fav {
    width: 20px; height: 20px; flex: none;
    display: grid; place-items: center;
    border-radius: var(--radius-sm);
    background: #e8f0fb; color: #2b5c96;
    font: 700 var(--text-xs)/1 var(--font-sans);
  }
  .host { color: var(--color-muted); font-size: var(--text-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .title { margin: 0; font-size: var(--text-md); color: var(--color-text); line-height: 1.45; max-height: 3.9em; overflow: hidden; }
  .target { margin: 0; color: var(--color-muted); font-size: var(--text-sm); }
  .btn { height: 30px; display: inline-flex; align-items: center; justify-content: center; padding: 0 12px; }

  .note {
    display: flex; align-items: center; gap: var(--space-2);
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    font-size: var(--text-sm);
  }
  .note.ok { background: var(--color-success-soft); color: var(--color-success); }
  .note.bad { background: var(--color-danger-soft); color: var(--color-danger); }
  .note .link { margin-left: auto; height: 24px; border: 0; background: none; color: var(--color-primary-hover); font-size: var(--text-sm); }

  .recent { display: grid; gap: 1px; }
  .recent-head { display: flex; align-items: baseline; justify-content: space-between; padding: 0 var(--space-2) 4px; }
  .recent-head h2 { color: var(--color-muted); font: 600 var(--text-xs)/1.4 var(--font-sans); letter-spacing: .02em; }
  .recent-head a { color: var(--color-muted); font-size: var(--text-xs); }

  .row {
    display: flex; align-items: center; gap: var(--space-2);
    height: 30px; padding: 0 var(--space-2);
    border: 0; background: none;
    border-radius: var(--radius-md);
    color: var(--color-text); font-size: var(--text-md);
    text-align: left;
  }
  .row:hover { background: var(--color-surface-3); }
  .row.active { background: var(--color-primary-soft); color: var(--color-primary-hover); }
  .row svg { flex: none; color: var(--color-faint); }
  .row.active svg { color: var(--color-primary); }
  .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .n { color: var(--color-faint); font-size: var(--text-sm); font-variant-numeric: tabular-nums; }

  .stats {
    display: flex; align-items: center; gap: var(--space-4);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--color-line);
    border-bottom: 1px solid var(--color-line);
  }
  .stats div { display: grid; gap: 1px; }
  .stats .v { font: 600 var(--text-lg)/1.2 var(--font-sans); font-variant-numeric: tabular-nums; }
  .stats .k { color: var(--color-muted); font-size: var(--text-xs); }
  .stats .sync { margin-left: auto; text-align: right; }

  .pop-foot { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); }
</style>
