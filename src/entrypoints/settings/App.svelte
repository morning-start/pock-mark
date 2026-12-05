<script lang="ts">
  import { onMount } from 'svelte';
  import type { BookmarkReply } from '../../lib/bookmarks/messages';
  import type { SyncRunReply } from '../../lib/sync/messages';
  import { ALLOWED_INTERVALS, DEFAULT_SETTINGS, type SyncSettings } from '../../lib/sync/settings';
  import { SYNC_ERROR_CODES, type SyncErrorCode } from '../../lib/sync/error-codes';
  import { isMessageKey } from '../../lib/i18n/messages';
  import type { SyncOutcome } from '../../lib/sync/sync';
  import { i18n } from '../../stores/locale.svelte';

  const CONFIG_KEY = 'syncConfig';
  const AGENT_KEY = 'agentConfig';

  let url = $state('');
  let username = $state('');
  let password = $state('');
  let intervalMinutes = $state(0);
  let status = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state<'test' | 'sync' | 'save' | 'resolve' | null>(null);
  let outcome = $state<SyncOutcome | null>(null);

  let agentBaseUrl = $state('');
  let agentApiKey = $state('');
  let agentModel = $state('');
  let agentStatus = $state<string | null>(null);

  onMount(async () => {
    await i18n.init();
    document.title = `${i18n.t('settings.title')} · Pockmark`;
    const stored = (await browser.storage.local.get(CONFIG_KEY)) as { [CONFIG_KEY]?: Partial<SyncSettings> };
    const settings = { ...DEFAULT_SETTINGS, ...(stored[CONFIG_KEY] ?? {}) };
    url = settings.url;
    username = settings.username;
    password = settings.password;
    intervalMinutes = settings.intervalMinutes;

    const agent = (await browser.storage.local.get(AGENT_KEY)) as {
      [AGENT_KEY]?: { baseUrl?: string; apiKey?: string; model?: string };
    };
    agentBaseUrl = agent[AGENT_KEY]?.baseUrl ?? '';
    agentApiKey = agent[AGENT_KEY]?.apiKey ?? '';
    agentModel = agent[AGENT_KEY]?.model ?? '';
  });

  async function saveAgent(): Promise<void> {
    await browser.storage.local.set({
      [AGENT_KEY]: { baseUrl: agentBaseUrl.trim(), apiKey: agentApiKey.trim(), model: agentModel.trim() },
    });
    agentStatus = i18n.t('settings.agent.saved');
  }

  async function send<T>(request: unknown): Promise<T> {
    const reply = (await browser.runtime.sendMessage(request)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error(i18n.t('settings.error.background'));
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
  }

  /** Background returns "CODE: detail"; show the catalogue sentence instead of the code. */
  function explain(raw: string): string {
    if (isMessageKey(raw)) return i18n.t(raw);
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
    if (!granted) throw new Error(i18n.t('settings.error.permission', { origin }));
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
        status =
          saved.intervalMinutes > 0
            ? i18n.t('settings.status.savedWithInterval', { minutes: saved.intervalMinutes })
            : i18n.t('settings.status.saved');
      } else if (kind === 'test') {
        await ensureHostPermission(url);
        await send({ type: 'sync:test' });
        status = i18n.t('settings.status.testOk');
      } else {
        await ensureHostPermission(url);
        const data = await send<SyncRunReply>({ type: 'sync:run' });
        outcome = data.outcome;
        status =
          data.outcome.action === 'noop'
            ? i18n.t('settings.status.noop')
            : data.outcome.action === 'push'
              ? i18n.t('settings.status.pushed')
              : data.outcome.action === 'pull'
                ? i18n.t('settings.status.pulled', { count: data.outcome.applied })
                : i18n.t('settings.status.conflict');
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
      status =
        choice === 'local'
          ? i18n.t('settings.status.keptLocal')
          : i18n.t('settings.status.keptRemote', { count: data.outcome.applied });
    } catch (cause) {
      error = explain(cause instanceof Error ? cause.message : String(cause));
    } finally {
      busy = null;
    }
  }
</script>

<main>
  <header>
    <h1>{i18n.t('settings.title')}</h1>
    <a class="link" href="/manager.html">{i18n.t('settings.backToManager')}</a>
  </header>

  <form onsubmit={(event) => { event.preventDefault(); void run('save'); }}>
    <label>
      {i18n.t('settings.url')}
      <input type="url" bind:value={url} placeholder="https://dav.jianguoyun.com/dav/pockmark/" required />
    </label>
    <div class="row">
      <label>
        {i18n.t('settings.username')}
        <input type="text" bind:value={username} autocomplete="username" />
      </label>
      <label>
        {i18n.t('settings.password')}
        <input type="password" bind:value={password} autocomplete="current-password" />
      </label>
    </div>
    <label>
      {i18n.t('settings.interval')}
      <select bind:value={intervalMinutes}>
        {#each ALLOWED_INTERVALS as minutes (minutes)}
          <option value={minutes}>
            {minutes === 0 ? i18n.t('settings.interval.off') : i18n.t('settings.interval.every', { minutes })}
          </option>
        {/each}
      </select>
    </label>

    <div class="actions">
      <button type="submit" class="primary" disabled={busy !== null}>
        {busy === 'save' ? i18n.t('settings.action.saving') : i18n.t('settings.action.save')}
      </button>
      <button type="button" onclick={() => run('test')} disabled={busy !== null}>
        {i18n.t('settings.action.test')}
      </button>
      <button type="button" onclick={() => run('sync')} disabled={busy !== null}>
        {busy === 'sync' ? i18n.t('settings.action.syncing') : i18n.t('settings.action.sync')}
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
      <h2>{i18n.t('settings.conflict.title')}</h2>
      <p>{i18n.t('settings.conflict.body', { local: outcome.localChanges.length, remote: outcome.remoteChanges.length })}</p>
      <div class="actions">
        <button type="button" onclick={() => resolve('local')} disabled={busy !== null}>
          {i18n.t('settings.conflict.keepLocal')}
        </button>
        <button type="button" onclick={() => resolve('remote')} disabled={busy !== null}>
          {i18n.t('settings.conflict.keepRemote')}
        </button>
      </div>
    </section>
  {/if}

  <section class="agent">
    <h2>{i18n.t('settings.agent.title')}</h2>
    <div class="grid">
      <label>
        {i18n.t('settings.agent.baseUrl')}
        <input type="url" bind:value={agentBaseUrl} placeholder="https://api.deepseek.com/v1" />
      </label>
      <label>
        {i18n.t('settings.agent.apiKey')}
        <input type="password" bind:value={agentApiKey} autocomplete="off" />
      </label>
      <label>
        {i18n.t('settings.agent.model')}
        <input type="text" bind:value={agentModel} placeholder="deepseek-chat" />
      </label>
    </div>
    <div class="actions">
      <button type="button" onclick={saveAgent}>{i18n.t('common.save')}</button>
      {#if agentStatus}
        <span class="ok">{agentStatus}</span>
      {/if}
    </div>
    <p class="note">{i18n.t('settings.agent.note')}</p>
  </section>

  <p class="note">{i18n.t('settings.note')}</p>
</main>