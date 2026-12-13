<script lang="ts">
  import { onMount } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import ImportTree from '../../components/ImportTree.svelte';
  import type { BookmarkReply, SnapshotReply } from '../../lib/bookmarks/messages';
  import type { Snapshot, SnapshotNode } from '../../lib/bookmarks/types';
  import { parseNetscapeBookmarks } from '../../lib/import/netscape';
  import { buildDraft, flattenDraft, selectionStats, toggleSelected, type DraftNode } from '../../lib/import/draft';
  import { deselectConflicts, detectConflicts, summarizeConflicts, type Conflict } from '../../lib/import/conflicts';
  import { planImport } from '../../lib/import/plan';
  import { filterPlanChanges } from '../../lib/library/import-browser';
  import type { Change } from '../../lib/bookmarks/types';
  import { SvelteSet } from 'svelte/reactivity';
  import { withTimeout } from '../../lib/util/timeout';
  import { i18n } from '../../stores/locale.svelte';

  interface FolderOption {
    id: string;
    label: string;
  }

  let snapshot = $state<Snapshot | null>(null);
  let draft = $state<DraftNode[]>([]);
  let conflicts = $state<Map<string, Conflict>>(new Map());
  let folders = $state<FolderOption[]>([]);
  let targetFolderId = $state('');
  let preserve = $state(true);
  let fileName = $state('');
  let message = $state<string | null>(null);
  let error = $state<string | null>(null);
  let importing = $state(false);
  let dragging = $state(false);
  let fileInput = $state<HTMLInputElement | null>(null);
  let browserPlan = $state<Change[] | null>(null);
  let browserSkipped = $state(0);
  let browserKeep = $state(new SvelteSet<string>());
  let browserBusy = $state(false);
  let dupTotal = $state(0);
  let deduping = $state(false);

  const browserRows = $derived.by(() => {
    const plan = browserPlan ?? [];
    const titles = new Map<string, string>();
    for (const change of plan) {
      if (change.kind === 'create') titles.set(change.tempId, change.title);
    }
    return plan.map((change) => {
      if (change.kind !== 'create') return { key: change.id, title: change.id, folder: '', tempId: change.id };
      const folder = change.parentId.startsWith('imp-') ? (titles.get(change.parentId) ?? '') : '';
      return { key: change.tempId, title: change.title, folder, tempId: change.tempId };
    });
  });

  const browserKept = $derived(browserRows.filter((row) => browserKeep.has(row.tempId)).length);

  const rows = $derived(flattenDraft(draft));
  const stats = $derived(selectionStats(draft));
  const summary = $derived(summarizeConflicts(conflicts));

  /** The same vocabulary as the browser diff: what will be added vs skipped. */
  const fileDiff = $derived({
    add: Math.max(stats.total - summary.total, 0),
    skip: summary.total,
    // Same url, different title: it is still "already there", but the person
    // deserves to know the title would change if they import it.
    renamed: summary.titleDiffers,
  });

  onMount(async () => {
    await i18n.init();
    document.title = `${i18n.t('import.title')} · Pockmark`;
    await loadSnapshot();
    await scanDuplicates();
  });

  /** Importing is exactly what creates duplicates, so the wizard watches for them. */
  async function scanDuplicates(): Promise<void> {
    try {
      const reply = await send<{ total: number }>({ type: 'library:duplicates' });
      dupTotal = reply.total;
    } catch {
      dupTotal = 0;
    }
  }

  async function cleanDuplicates(): Promise<void> {
    deduping = true;
    try {
      const reply = await send<{ removed: number }>({ type: 'library:dedupe' });
      message = i18n.t('import.dupDone', { removed: reply.removed });
      await scanDuplicates();
      await loadSnapshot();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      deduping = false;
    }
  }

  async function send<T>(request: unknown): Promise<T> {
    const reply = (await withTimeout(browser.runtime.sendMessage(request), 45000)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error(i18n.t('settings.error.background'));
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
  }

  /**
   * Browser → library, as a mergeable diff: nothing is written until the person
   * picks rows. The browser keeps everything it has either way.
   */
  async function previewBrowserMerge(): Promise<void> {
    error = null;
    message = null;
    importing = true;
    try {
      const plan = await send<{ changes: Change[]; skipped: number }>({ type: 'library:browserDiff' });
      browserPlan = plan.changes;
      browserSkipped = plan.skipped;
      browserKeep = new SvelteSet(plan.changes.flatMap((c) => (c.kind === 'create' ? [c.tempId] : [])));
      if (plan.changes.length === 0) message = i18n.t('import.fromBrowserNothing');
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      importing = false;
    }
  }

  async function applyBrowserMerge(): Promise<void> {
    if (!browserPlan) return;
    browserBusy = true;
    try {
      const changes = filterPlanChanges(browserPlan, browserKeep);
      if (changes.length === 0) {
        browserPlan = null;
        return;
      }
      await send({ type: 'bookmarks:apply', changes, label: 'import:browser' });
      message = i18n.t('import.fromBrowserDone', { added: changes.length, skipped: browserSkipped });
      browserPlan = null;
      await loadSnapshot();
      await scanDuplicates();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      browserBusy = false;
    }
  }

  async function loadSnapshot(): Promise<void> {
    try {
      const data = await send<SnapshotReply>({ type: 'bookmarks:snapshot' });
      snapshot = data.snapshot;
      folders = collectFolders(data.snapshot.roots);
      targetFolderId = folders[0]?.id ?? '';
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }

  function collectFolders(nodes: SnapshotNode[], depth = 0, out: FolderOption[] = []): FolderOption[] {
    for (const node of nodes) {
      if (node.url) continue;
      out.push({ id: node.id, label: `${'\u3000'.repeat(depth)}${node.title || i18n.t('manager.unnamedFolder')}` });
      collectFolders(node.children ?? [], depth + 1, out);
    }
    return out;
  }

  function load(html: string, name: string): void {
    error = null;
    message = null;
    try {
      const parsed = parseNetscapeBookmarks(html);
      if (parsed.length === 0) {
        error = i18n.t('import.empty');
        return;
      }
      const built = buildDraft(parsed);
      const found = snapshot ? detectConflicts(built, snapshot) : new Map<string, Conflict>();
      draft = deselectConflicts(built, found);
      conflicts = found;
      fileName = name;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }

  async function onFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    load(await file.text(), file.name);
  }

  async function onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    dragging = false;
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    load(await file.text(), file.name);
  }

  function toggle(id: string): void {
    draft = toggleSelected(draft, id);
  }

  function cancel(): void {
    draft = [];
    conflicts = new Map();
    fileName = '';
    message = i18n.t('import.cancelled');
  }

  async function runImport(): Promise<void> {
    if (!targetFolderId) {
      error = i18n.t('import.noTarget');
      return;
    }
    importing = true;
    error = null;
    try {
      const plan = planImport(draft, { targetFolderId, preserveStructure: preserve });
      if (plan.changes.length === 0) {
        message = i18n.t('import.nothingSelected');
        return;
      }
      await send({ type: 'bookmarks:apply', changes: plan.changes, label: 'import' });
      message = i18n.t('import.done', { bookmarks: plan.bookmarks, folders: plan.folders, skipped: plan.skipped });
      draft = [];
      conflicts = new Map();
      await loadSnapshot();
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      importing = false;
    }
  }
</script>

<div class="page">
  <header class="head">
    <div class="head-text">
      <a class="back" href="/manager.html">← {i18n.t('import.back')}</a>
      <h1>{i18n.t('import.title')}</h1>
      <p class="sub">{i18n.t('import.subtitle')}</p>
    </div>
  </header>

  {#if error}
    <p class="alert error" role="alert" transition:fade={{ duration: 140 }}>{error}</p>
  {/if}
  {#if message}
    <p class="alert ok" role="status" transition:fade={{ duration: 140 }}>{message}</p>
  {/if}

  {#if dupTotal > 0}
    <div class="alert warn dup-banner" role="status">
      <span>{i18n.t('import.dupFound', { count: dupTotal })}</span>
      <button type="button" onclick={cleanDuplicates} disabled={deduping}>
        {deduping ? i18n.t('import.fromBrowserBusy') : i18n.t('import.dupAction')}
      </button>
    </div>
  {/if}

  {#if draft.length === 0}
    <section class="source-browser">
      <div class="source-text">
        <h2>{i18n.t('import.fromBrowser')}</h2>
        <p>{i18n.t('import.fromBrowserHint')}</p>
      </div>
      <button type="button" class="primary" onclick={previewBrowserMerge} disabled={importing}>
        {importing ? i18n.t('import.fromBrowserBusy') : i18n.t('import.fromBrowser')}
      </button>
    </section>

    {#if browserPlan && browserPlan.length > 0}
      <section class="merge">
        <header class="merge-head">
          <div>
            <h2>{i18n.t('import.merge.title')}</h2>
            <p>{i18n.t('import.merge.summary', { kept: browserKept, total: browserRows.length, skipped: browserSkipped })}</p>
          </div>
          <div class="merge-actions">
            <button type="button" onclick={() => (browserPlan = null)}>{i18n.t('import.merge.cancel')}</button>
            <button type="button" class="primary" onclick={applyBrowserMerge} disabled={browserBusy || browserKept === 0}>
              {browserBusy ? i18n.t('import.fromBrowserBusy') : i18n.t('import.merge.apply', { count: browserKept })}
            </button>
          </div>
        </header>
        <ul class="merge-rows">
          {#each browserRows as row (row.key)}
            <li>
              <label>
                <input
                  type="checkbox"
                  checked={browserKeep.has(row.tempId)}
                  onchange={() => (browserKeep.has(row.tempId) ? browserKeep.delete(row.tempId) : browserKeep.add(row.tempId))}
                />
                <span class="mark">+</span>
                <span class="row-title">{row.title}</span>
                {#if row.folder}<span class="row-folder">{row.folder}</span>{/if}
              </label>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <div
      class="drop"
      role="region"
      aria-label={i18n.t('import.dropHint')}
      class:dragging
      ondragover={(event) => { event.preventDefault(); dragging = true; }}
      ondragleave={() => (dragging = false)}
      ondrop={onDrop}
    >
      <div class="drop-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M12 16V5m0 0L8 9m4-4 4 4" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15" stroke-linecap="round" />
        </svg>
      </div>
      <p class="drop-hint">{i18n.t('import.dropHint')}</p>
      <button type="button" class="primary" onclick={() => fileInput?.click()}>{i18n.t('import.chooseFile')}</button>
      <input bind:this={fileInput} type="file" accept=".html,.htm,text/html" onchange={onFile} hidden />

      <label class="paste">
        <span>{i18n.t('import.pasteLabel')}</span>
        <textarea
          class="paste-input"
          rows="5"
          placeholder="<DL><DT><A HREF=…>Title</A></DL>"
          oninput={(event) => {
            const value = (event.currentTarget as HTMLTextAreaElement).value;
            if (value.trim().startsWith('<')) load(value, i18n.t('import.pasted'));
          }}
        ></textarea>
      </label>
    </div>
  {:else}
    <section class="summary" in:fly={{ y: -6, duration: 180 }}>
      <div class="chips">
        <span class="chip strong">{fileName}</span>
        <span class="chip">{i18n.t('import.summary', { total: stats.total, selected: stats.selected })}</span>
      <span class="chip diff">
        {i18n.t('import.fileDiff', {
          add: fileDiff.add,
          skip: fileDiff.skip,
          renamed: fileDiff.renamed,
        })}
      </span>
        {#if summary.total > 0}
          <span class="chip warn">
            {i18n.t('import.conflicts', {
              total: summary.total,
              same: summary.sameFolder,
              other: summary.otherFolder,
              title: summary.titleDiffers,
            })}
          </span>
        {/if}
      </div>

      <div class="options">
        <label class="switch">
          <input type="checkbox" bind:checked={preserve} />
          {i18n.t('import.preserveStructure')}
        </label>
        <label class="target">
          {i18n.t('import.target')}
          <select bind:value={targetFolderId}>
            {#each folders as folder (folder.id)}
              <option value={folder.id}>{folder.label}</option>
            {/each}
          </select>
        </label>
      </div>
    </section>

    <section class="tree">
      <ImportTree {rows} {conflicts} ontoggle={toggle} />
    </section>

    <footer class="actions">
      <span class="count">{stats.selected} / {stats.total}</span>
      <button type="button" class="ghost" onclick={cancel}>{i18n.t('common.cancel')}</button>
      <button type="button" class="primary" onclick={runImport} disabled={importing || stats.selected === 0}>
        {importing ? i18n.t('import.action.importing') : i18n.t('import.action.import', { count: stats.selected })}
      </button>
    </footer>
  {/if}
</div>
<style>
  .dup-banner {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .dup-banner button { margin-left: auto; }

  .merge {
    margin-bottom: var(--space-3);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    overflow: hidden;
  }

  .merge-head {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-bottom: 1px solid var(--color-line);
  }

  .merge-head h2 { margin: 0 0 2px; font-size: var(--text-md); }
  .merge-head p { margin: 0; color: var(--color-muted); font-size: var(--text-sm); }
  .merge-actions { margin-left: auto; display: flex; gap: var(--space-2); }

  .merge-rows {
    list-style: none;
    margin: 0;
    padding: 6px 0;
    max-height: 260px;
    overflow: auto;
  }

  .merge-rows label {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 5px var(--space-4);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .merge-rows label:hover { background: var(--color-surface-2); }
  .merge-rows input { accent-color: var(--accent); }
  .mark { color: var(--accent); font-weight: 600; }
  .row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-folder { margin-left: auto; color: var(--color-muted); font-size: var(--text-xs); }

  .source-browser {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    margin-bottom: var(--space-3);
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-md);
  }

  .source-text { flex: 1; min-width: 0; }
  .source-text h2 { margin: 0 0 2px; font-size: var(--text-md); }
  .source-text p { margin: 0; color: var(--color-muted); font-size: var(--text-sm); }
</style>