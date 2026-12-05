<script lang="ts">
  import { onMount } from 'svelte';
  import ImportTree from '../../components/ImportTree.svelte';
  import type { BookmarkReply, SnapshotReply } from '../../lib/bookmarks/messages';
  import type { Snapshot, SnapshotNode } from '../../lib/bookmarks/types';
  import { parseNetscapeBookmarks } from '../../lib/import/netscape';
  import { buildDraft, flattenDraft, selectionStats, toggleSelected, type DraftNode } from '../../lib/import/draft';
  import { deselectConflicts, detectConflicts, summarizeConflicts, type Conflict } from '../../lib/import/conflicts';
  import { planImport } from '../../lib/import/plan';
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

  const rows = $derived(flattenDraft(draft));
  const stats = $derived(selectionStats(draft));
  const summary = $derived(summarizeConflicts(conflicts));

  onMount(async () => {
    await i18n.init();
    document.title = `${i18n.t('import.title')} · Pockmark`;
    await loadSnapshot();
  });

  async function send<T>(request: unknown): Promise<T> {
    const reply = (await browser.runtime.sendMessage(request)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error(i18n.t('settings.error.background'));
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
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
      out.push({ id: node.id, label: `${'　'.repeat(depth)}${node.title || i18n.t('manager.unnamedFolder')}` });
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

<main>
  <header>
    <h1>{i18n.t('import.title')}</h1>
    <a class="link" href="/manager.html">{i18n.t('import.openManager')}</a>
  </header>

  <section class="picker">
    <label class="file">
      <span>{i18n.t('import.file.label')}</span>
      <input type="file" accept=".html,.htm,text/html" onchange={onFile} />
    </label>
    <textarea
      class="paste"
      rows="4"
      placeholder={i18n.t('import.paste.placeholder')}
      onchange={(event) => {
        const value = (event.currentTarget as HTMLTextAreaElement).value;
        if (value.trim()) load(value, i18n.t('import.pasted'));
      }}
    ></textarea>
  </section>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  {#if message}
    <p class="ok" role="status">{message}</p>
  {/if}

  {#if draft.length > 0}
    <section class="summary">
      <span>{fileName}</span>
      <span>{i18n.t('import.summary', { total: stats.total, selected: stats.selected })}</span>
      {#if summary.total > 0}
        <span class="warn">
          {i18n.t('import.conflicts', {
            total: summary.total,
            same: summary.sameFolder,
            other: summary.otherFolder,
            title: summary.titleDiffers,
          })}
        </span>
      {/if}
    </section>

    <section class="options">
      <label>
        <input type="checkbox" bind:checked={preserve} />
        {i18n.t('import.preserveStructure')}
      </label>
      <label>
        {i18n.t('import.target')}
        <select bind:value={targetFolderId}>
          {#each folders as folder (folder.id)}
            <option value={folder.id}>{folder.label}</option>
          {/each}
        </select>
      </label>
    </section>

    <ImportTree {rows} {conflicts} ontoggle={toggle} />

    <footer class="actions">
      <button type="button" class="primary" onclick={runImport} disabled={importing || stats.selected === 0}>
        {importing ? i18n.t('import.action.importing') : i18n.t('import.action.import', { count: stats.selected })}
      </button>
      <button type="button" class="ghost" onclick={cancel}>{i18n.t('common.cancel')}</button>
    </footer>
  {/if}
</main>
