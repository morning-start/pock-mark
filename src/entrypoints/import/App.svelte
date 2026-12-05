<script lang="ts">
  import { onMount } from 'svelte';
  import ImportTree from '../../components/ImportTree.svelte';
  import type { BookmarkReply, SnapshotReply } from '../../lib/bookmarks/messages';
  import type { Snapshot, SnapshotNode } from '../../lib/bookmarks/types';
  import { parseNetscapeBookmarks } from '../../lib/import/netscape';
  import { buildDraft, flattenDraft, selectionStats, toggleSelected, type DraftNode } from '../../lib/import/draft';
  import { deselectConflicts, detectConflicts, summarizeConflicts, type Conflict } from '../../lib/import/conflicts';
  import { planImport } from '../../lib/import/plan';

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
    await loadSnapshot();
  });

  async function send<T>(request: unknown): Promise<T> {
    const reply = (await browser.runtime.sendMessage(request)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error('后台没有响应');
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
      out.push({ id: node.id, label: `${'　'.repeat(depth)}${node.title || '未命名文件夹'}` });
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
        error = '这个文件里没有解析到书签。';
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
    message = '已取消，未写入任何书签。';
  }

  async function runImport(): Promise<void> {
    if (!targetFolderId) {
      error = '请先选择导入到哪个文件夹。';
      return;
    }
    importing = true;
    error = null;
    try {
      const plan = planImport(draft, { targetFolderId, preserveStructure: preserve });
      if (plan.changes.length === 0) {
        message = '没有选中任何书签，未写入。';
        return;
      }
      await send({ type: 'bookmarks:apply', changes: plan.changes, label: `导入 ${plan.bookmarks} 条` });
      message = `已导入 ${plan.bookmarks} 条书签（${plan.folders} 个文件夹），跳过 ${plan.skipped} 条。`;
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
    <h1>导入书签</h1>
    <a class="link" href="/manager.html">打开管理器</a>
  </header>

  <section class="picker">
    <label class="file">
      <span>选择导出的书签文件（bookmarks.html）</span>
      <input type="file" accept=".html,.htm,text/html" onchange={onFile} />
    </label>
    <textarea
      class="paste"
      rows="4"
      placeholder="或者直接把书签 HTML 粘贴到这里"
      onchange={(event) => {
        const value = (event.currentTarget as HTMLTextAreaElement).value;
        if (value.trim()) load(value, '粘贴的内容');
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
      <span>共 {stats.total} 条书签 · 已选 {stats.selected}</span>
      {#if summary.total > 0}
        <span class="warn">
          重复 {summary.total}（同夹 {summary.sameFolder} · 异夹 {summary.otherFolder} · 标题不同 {summary.titleDiffers}），默认跳过
        </span>
      {/if}
    </section>

    <section class="options">
      <label>
        <input type="checkbox" bind:checked={preserve} />
        保留文件中的文件夹结构
      </label>
      <label>
        导入到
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
        {importing ? '导入中…' : `导入选中的 ${stats.selected} 条`}
      </button>
      <button type="button" class="ghost" onclick={cancel}>取消</button>
    </footer>
  {/if}
</main>
