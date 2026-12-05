<script lang="ts">
  import { onMount } from 'svelte';
  import type { BookmarkReply } from '../../lib/bookmarks/messages';
  import type { SyncRunReply } from '../../lib/sync/messages';
  import { ALLOWED_INTERVALS, DEFAULT_SETTINGS, type SyncSettings } from '../../lib/sync/settings';
  import { SYNC_ERROR_CODES, type SyncErrorCode } from '../../lib/sync/error-codes';
  import type { SyncOutcome } from '../../lib/sync/sync';

  const CONFIG_KEY = 'syncConfig';

  let url = $state('');
  let username = $state('');
  let password = $state('');
  let intervalMinutes = $state(0);
  let status = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state<'test' | 'sync' | 'save' | 'resolve' | null>(null);
  let outcome = $state<SyncOutcome | null>(null);

  onMount(async () => {
    const stored = (await browser.storage.local.get(CONFIG_KEY)) as { [CONFIG_KEY]?: Partial<SyncSettings> };
    const settings = { ...DEFAULT_SETTINGS, ...(stored[CONFIG_KEY] ?? {}) };
    url = settings.url;
    username = settings.username;
    password = settings.password;
    intervalMinutes = settings.intervalMinutes;
  });

  async function send<T>(request: unknown): Promise<T> {
    const reply = (await browser.runtime.sendMessage(request)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error('后台没有响应');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
  }

  /** Background returns "CODE: detail"; show the catalogue sentence instead of the code. */
  function explain(raw: string): string {
    const code = raw.split(':')[0]?.trim() as SyncErrorCode;
    const known = SYNC_ERROR_CODES[code as keyof typeof SYNC_ERROR_CODES];
    return known ? `${known.message}（${raw}）` : raw;
  }

  function currentSettings(): SyncSettings {
    return { url, username, password, intervalMinutes };
  }

  /**
   * Host access is requested per origin from a click, never declared for all
   * sites in the manifest (AGENTS.md §4). Calling request() directly keeps the
   * user-gesture window that Chrome requires.
   */
  async function ensureHostPermission(target: string): Promise<void> {
    const origin = `${new URL(target).origin}/*`;
    const granted = await browser.permissions.request({ origins: [origin] });
    if (!granted) throw new Error(`未授权访问 ${origin}，同步无法进行`);
  }

  async function run(kind: 'save' | 'test' | 'sync'): Promise<void> {
    busy = kind;
    error = null;
    status = null;
    try {
      if (kind === 'save') {
        const saved = await send<{ url: string; intervalMinutes: number }>({
          type: 'sync:configure',
          settings: currentSettings(),
        });
        url = saved.url;
        status = saved.intervalMinutes > 0 ? `已保存，每 ${saved.intervalMinutes} 分钟自动同步` : '已保存，自动同步关闭';
      } else if (kind === 'test') {
        await ensureHostPermission(url);
        await send({ type: 'sync:test' });
        status = '连接成功，目录可写。';
      } else {
        await ensureHostPermission(url);
        const data = await send<SyncRunReply>({ type: 'sync:run' });
        outcome = data.outcome;
        status =
          data.outcome.action === 'noop'
            ? '已是最新，无需同步。'
            : data.outcome.action === 'push'
              ? '已上传本地书签。'
              : data.outcome.action === 'pull'
                ? `已从远端拉取 ${data.outcome.applied} 项变更。`
                : '本地与远端都改过，请选择保留哪一边。';
      }
    } catch (cause) {
      error = explain(cause instanceof Error ? cause.message : String(cause));
    } finally {
      busy = null;
    }
  }

  async function resolve(choice: 'local' | 'remote'): Promise<void> {
    busy = 'resolve';
    error = null;
    try {
      const data = await send<SyncRunReply>({ type: 'sync:resolve', choice });
      outcome = null;
      status = choice === 'local' ? '已保留本地版本并覆盖远端。' : `已保留远端版本，拉取 ${data.outcome.applied} 项。`;
    } catch (cause) {
      error = explain(cause instanceof Error ? cause.message : String(cause));
    } finally {
      busy = null;
    }
  }
</script>

<main>
  <header>
    <h1>同步设置</h1>
    <a class="link" href="/manager.html">返回管理器</a>
  </header>

  <form onsubmit={(event) => { event.preventDefault(); void run('save'); }}>
    <label>
      WebDAV 地址
      <input type="url" bind:value={url} placeholder="https://dav.jianguoyun.com/dav/pockmark/" required />
    </label>
    <div class="row">
      <label>
        账号
        <input type="text" bind:value={username} autocomplete="username" />
      </label>
      <label>
        密码 / 应用密码
        <input type="password" bind:value={password} autocomplete="current-password" />
      </label>
    </div>
    <label>
      自动同步
      <select bind:value={intervalMinutes}>
        {#each ALLOWED_INTERVALS as minutes (minutes)}
          <option value={minutes}>{minutes === 0 ? '关闭' : `每 ${minutes} 分钟`}</option>
        {/each}
      </select>
    </label>

    <div class="actions">
      <button type="submit" class="primary" disabled={busy !== null}>
        {busy === 'save' ? '保存中…' : '保存'}
      </button>
      <button type="button" onclick={() => run('test')} disabled={busy !== null}>连接测试</button>
      <button type="button" onclick={() => run('sync')} disabled={busy !== null}>
        {busy === 'sync' ? '同步中…' : '立即同步'}
      </button>
    </div>
  </form>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  {#if status}
    <p class="ok" role="status">{status}</p>
  {/if}

  {#if outcome?.action === 'conflict'}
    <section class="conflict" role="alert">
      <h2>本地与远端都改过</h2>
      <p>本地 {outcome.localChanges.length} 项变更，远端 {outcome.remoteChanges.length} 项变更。请选择保留哪一边，另一边会被覆盖。</p>
      <div class="actions">
        <button type="button" onclick={() => resolve('local')} disabled={busy !== null}>保留本地</button>
        <button type="button" onclick={() => resolve('remote')} disabled={busy !== null}>保留远端</button>
      </div>
    </section>
  {/if}

  <p class="note">密码只保存在本机扩展存储里，不参与同步、不写进日志。</p>
</main>
