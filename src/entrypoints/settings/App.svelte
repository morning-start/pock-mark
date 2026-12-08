<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import type { BookmarkReply } from '../../lib/bookmarks/messages';
  import type { SyncRunReply } from '../../lib/sync/messages';
  import { ALLOWED_INTERVALS, DEFAULT_SETTINGS, type SyncSettings } from '../../lib/sync/settings';
  import { SYNC_ERROR_CODES, type SyncErrorCode } from '../../lib/sync/error-codes';
  import { describeChanges } from '../../lib/sync/describe';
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
  let group = $state<'sync' | 'agent'>('sync');
  let showDetails = $state(false);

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

    // 分组导航跟随滚动：看到哪个分组就把哪个点亮
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((x, y) => y.intersectionRatio - x.intersectionRatio)[0];
        if (visible?.target.id === 'sync' || visible?.target.id === 'agent') group = visible.target.id;
      },
      { rootMargin: '-72px 0px -60% 0px', threshold: [0.1, 0.5, 1] },
    );
    for (const id of ['sync', 'agent']) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
  });

  async function send<T>(request: unknown): Promise<T> {
    const reply = (await browser.runtime.sendMessage(request)) as BookmarkReply<T> | undefined;
    if (!reply) throw new Error(i18n.t('settings.error.background'));
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
  }

  function explain(raw: string): string {
    if (isMessageKey(raw)) return i18n.t(raw);
    const code = raw.split(':')[0]?.trim() as SyncErrorCode;
    const known = SYNC_ERROR_CODES[code as keyof typeof SYNC_ERROR_CODES];
    return known ? `${known.message}（${raw}）` : raw;
  }

  function currentSettings(): SyncSettings {
    return { url, username, password, intervalMinutes };
  }

  async function ensureHostPermission(target: string): Promise<void> {
    const origin = `${new URL(target).origin}/*`;
    const granted = await browser.permissions.request({ origins: [origin] });
    if (!granted) throw new Error(i18n.t('settings.error.permission', { origin }));
  }

  function intervalLabel(minutes: number): string {
    if (minutes === 0) return i18n.t('settings.interval.off');
    if (minutes < 60) return i18n.t('settings.interval.minutes', { minutes });
    return i18n.t('settings.interval.hours', { hours: minutes / 60 });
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

  function goTo(id: 'sync' | 'agent'): void {
    group = id;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function saveAgent(): Promise<void> {
    await browser.storage.local.set({
      [AGENT_KEY]: { baseUrl: agentBaseUrl.trim(), apiKey: agentApiKey.trim(), model: agentModel.trim() },
    });
    agentStatus = i18n.t('settings.agent.saved');
    setTimeout(() => (agentStatus = null), 2400);
  }
</script>

<div class="page">
  <header class="head">
    <div>
      <h1>{i18n.t('settings.title')}</h1>
      <p class="sub">{i18n.t('settings.subtitle')}</p>
    </div>
    <a class="back" href="/manager.html">{i18n.t('settings.backToManager')}</a>
  </header>

  <div class="layout">
    <nav class="groups" aria-label={i18n.t('settings.title')}>
      <button type="button" class:active={group === 'sync'} onclick={() => goTo('sync')}>
        {i18n.t('settings.section.sync')}
      </button>
      <button type="button" class:active={group === 'agent'} onclick={() => goTo('agent')}>
        {i18n.t('settings.agent.title')}
      </button>
    </nav>

    <div class="panels">
  <section class="card" id="sync">
    <h2>{i18n.t('settings.section.sync')}</h2>

    <div class="field">
      <label for="dav-url">{i18n.t('settings.url')}</label>
      <input id="dav-url" type="url" bind:value={url} placeholder="https://dav.jianguoyun.com/dav/pockmark/" />
    </div>

    <div class="grid2">
      <div class="field">
        <label for="dav-user">{i18n.t('settings.username')}</label>
        <input id="dav-user" type="text" bind:value={username} autocomplete="username" />
      </div>
      <div class="field">
        <label for="dav-pass">{i18n.t('settings.password')}</label>
        <input id="dav-pass" type="password" bind:value={password} autocomplete="current-password" />
      </div>
    </div>

    <div class="field">
      <span class="label">{i18n.t('settings.interval')}</span>
      <div class="segmented" role="group">
        {#each ALLOWED_INTERVALS as minutes (minutes)}
          <button
            type="button"
            class:active={intervalMinutes === minutes}
            aria-pressed={intervalMinutes === minutes}
            onclick={() => (intervalMinutes = minutes)}
          >
            {intervalLabel(minutes)}
          </button>
        {/each}
      </div>
    </div>

    <div class="actions">
      <button type="button" class="primary" onclick={() => run('save')} disabled={busy !== null}>
        {busy === 'save' ? i18n.t('settings.action.saving') : i18n.t('settings.action.save')}
      </button>
      <button type="button" onclick={() => run('test')} disabled={busy !== null}>{i18n.t('settings.action.test')}</button>
      <button type="button" onclick={() => run('sync')} disabled={busy !== null}>
        {busy === 'sync' ? i18n.t('settings.action.syncing') : i18n.t('settings.action.sync')}
      </button>
      {#if status}
        <span class="chip ok" transition:fade={{ duration: 140 }} role="status">{status}</span>
      {/if}
    </div>

    {#if error}
      <p class="chip bad" role="alert" transition:fade={{ duration: 140 }}>{error}</p>
    {/if}

    {#if outcome?.action === 'conflict'}
      <div class="conflict" role="alert" transition:fade={{ duration: 160 }}>
        <strong>{i18n.t('settings.conflict.title')}</strong>
        <p>{i18n.t('settings.conflict.body', { local: outcome.localChanges.length, remote: outcome.remoteChanges.length })}</p>
        <div class="actions">
          <button type="button" onclick={() => resolve('local')} disabled={busy !== null}>
            {i18n.t('settings.conflict.keepLocal')}
          </button>
          <button type="button" onclick={() => resolve('remote')} disabled={busy !== null}>
            {i18n.t('settings.conflict.keepRemote')}
          </button>
          <button type="button" class="ghost" onclick={() => (showDetails = !showDetails)}>
            {showDetails ? i18n.t('settings.conflict.hideDetails') : i18n.t('settings.conflict.details')}
          </button>
        </div>

        {#if showDetails}
          {@const local = describeChanges(outcome.localChanges)}
          {@const remote = describeChanges(outcome.remoteChanges)}
          <div class="conflict-diff">
            <div class="diff-col">
              <h4>{i18n.t('settings.conflict.local')} · {local.length}</h4>
              {#if local.length === 0}
                <p class="diff-empty">{i18n.t('settings.conflict.noChanges')}</p>
              {:else}
                <ul>
                  {#each local as row, index (index)}
                    <li data-kind={row.kind}>
                      <span class="mark">{row.kind === 'create' ? '+' : row.kind === 'remove' ? '−' : row.kind === 'move' ? '→' : '~'}</span>
                      <span class="kind">{row.kind === 'create' ? i18n.t('change.create') : row.kind === 'remove' ? i18n.t('change.remove') : row.kind === 'move' ? i18n.t('change.move') : i18n.t('change.update')}</span>
                      <span class="what">{row.label}</span>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
            <div class="diff-col">
              <h4>{i18n.t('settings.conflict.remote')} · {remote.length}</h4>
              {#if remote.length === 0}
                <p class="diff-empty">{i18n.t('settings.conflict.noChanges')}</p>
              {:else}
                <ul>
                  {#each remote as row, index (index)}
                    <li data-kind={row.kind}>
                      <span class="mark">{row.kind === 'create' ? '+' : row.kind === 'remove' ? '−' : row.kind === 'move' ? '→' : '~'}</span>
                      <span class="kind">{row.kind === 'create' ? i18n.t('change.create') : row.kind === 'remove' ? i18n.t('change.remove') : row.kind === 'move' ? i18n.t('change.move') : i18n.t('change.update')}</span>
                      <span class="what">{row.label}</span>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          </div>
        {/if}
      </div>
    {/if}

    <p class="note">{i18n.t('settings.note')}</p>
  </section>

  <section class="card" id="agent">
    <h2>{i18n.t('settings.agent.title')}</h2>

    <div class="field">
      <label for="ai-url">{i18n.t('settings.agent.baseUrl')}</label>
      <input id="ai-url" type="url" bind:value={agentBaseUrl} placeholder="https://api.deepseek.com/v1" />
    </div>

    <div class="grid2">
      <div class="field">
        <label for="ai-key">{i18n.t('settings.agent.apiKey')}</label>
        <input id="ai-key" type="password" bind:value={agentApiKey} autocomplete="off" />
      </div>
      <div class="field">
        <label for="ai-model">{i18n.t('settings.agent.model')}</label>
        <input id="ai-model" type="text" bind:value={agentModel} placeholder="deepseek-chat" />
      </div>
    </div>

    <div class="actions">
      <button type="button" class="primary" onclick={saveAgent}>{i18n.t('common.save')}</button>
      {#if agentStatus}
        <span class="chip ok" transition:fade={{ duration: 140 }} role="status">{agentStatus}</span>
      {/if}
    </div>

    <p class="note">{i18n.t('settings.agent.note')}</p>
  </section>
    </div>
  </div>
</div>