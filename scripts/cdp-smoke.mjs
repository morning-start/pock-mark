#!/usr/bin/env node
/**
 * CDP smoke test for the built extension (never shipped).
 *
 *   node scripts/cdp-smoke.mjs --extension <dir> --port 9400 --label shipped
 *
 * Loads the extension into a throwaway Chrome profile over the DevTools
 * protocol and walks the main user paths, printing PASS/FAIL per step. Uses
 * real mouse events for anything that needs user activation.
 */
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};

const extension = resolve(arg('extension', '.output/chrome-mv3'));
const port = Number(arg('port', '9400'));
const label = arg('label', 'run');
const hostPerm = arg('host-perm', 'yes') !== 'no';
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile = mkdtempSync(join(tmpdir(), `pock-smoke-${label}-`));
mkdirSync(join(profile, 'Default'), { recursive: true });

const BOOKMARKS = {
  roots: {
    bookmark_bar: {
      children: [
        { date_added: '13300000000000000', guid: '11111111-1111-1111-1111-111111111111', id: '5', name: 'Svelte Docs', type: 'url', url: 'https://svelte.dev/docs' },
        { date_added: '13300000000000000', guid: '88888888-8888-8888-8888-888888888888', id: '9', name: 'WXT Guide', type: 'url', url: 'https://wxt.dev/guide' },
        { date_added: '13300000000000000', guid: '99999999-9999-9999-9999-999999999999', id: '10', name: 'Local file', type: 'url', url: 'file:///C:/x.html' },
      ],
      date_added: '13300000000000000', date_modified: '13300000000000000',
      guid: '44444444-4444-4444-4444-444444444444', id: '1', name: 'Bookmarks bar', type: 'folder',
    },
    other: { children: [], date_added: '13300000000000000', date_modified: '13300000000000000', guid: '66666666-6666-6666-6666-666666666666', id: '2', name: 'Other bookmarks', type: 'folder' },
    synced: { children: [], date_added: '13300000000000000', date_modified: '13300000000000000', guid: '77777777-7777-7777-7777-777777777777', id: '3', name: 'Mobile bookmarks', type: 'folder' },
  },
  version: 1,
};
writeFileSync(join(profile, 'Default', 'Bookmarks'), JSON.stringify(BOOKMARKS));

const child = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${port}`, `--window-size=${arg('window', '1100x1000').replace('x', ',')}`,
  '--enable-unsafe-extension-debugging', '--lang=zh-CN',
  `--user-data-dir=${profile}`, 'about:blank',
], { detached: true, stdio: 'ignore' });
child.unref();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const data = JSON.parse(String(event.data));
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    }
  });
  const ready = new Promise((resolve) => ws.addEventListener('open', () => resolve()));
  const call = async (method, params = {}) => {
    await ready;
    return new Promise((resolve) => {
      const messageId = ++id;
      pending.set(messageId, resolve);
      ws.send(JSON.stringify({ id: messageId, method, params }));
    });
  };
  return { ws, call };
}

async function debuggerUrl() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await sleep(400);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      return (await response.json()).webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
  }
  throw new Error('chrome did not expose a debugger endpoint');
}

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  const label = ok === null ? 'SKIP' : ok ? 'PASS' : 'FAIL';
  console.log(`${label}  ${name}${detail ? `  — ${detail}` : ''}`);
}

async function main() {
  const browser = connect(await debuggerUrl());
  const loaded = await browser.call('Extensions.loadUnpacked', { path: extension });
  const extensionId = loaded.result?.id;
  if (!extensionId) throw new Error('extension failed to load: ' + JSON.stringify(loaded.error));

  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const pageTarget = targets.find((target) => target.type === 'page');
  const page = connect(pageTarget.webSocketDebuggerUrl);
  await page.call('Page.enable');
  await page.call('Runtime.enable');

  const evaluate = async (expression) => {
    const response = await page.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.result?.exceptionDetails) {
      throw new Error(response.result.exceptionDetails.exception?.description ?? 'evaluation failed');
    }
    return response.result?.result?.value;
  };

  const go = async (path) => {
    await page.call('Page.navigate', { url: `chrome-extension://${extensionId}/${path}` });
    await sleep(1200);
  };

  const text = () => evaluate('document.body.innerText.replace(/\\n/g, " | ")');

  const waitFor = async (expression, timeoutMs = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (await evaluate(expression)) return true;
      await sleep(200);
    }
    return false;
  };

  const clickButton = async (label) => {
    const rect = await evaluate(`(() => {
      const button = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === ${JSON.stringify(label)});
      if (!button) return null;
      button.scrollIntoView({ block: 'center' });
      const r = button.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()`);
    if (!rect) return false;
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.call('Input.dispatchMouseEvent', { type, x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    }
    return true;
  };

  const clickSelector = async (selector, index = 0) => {
    const rect = await evaluate(`(() => {
      const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()`);
    if (!rect) return false;
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.call('Input.dispatchMouseEvent', { type, x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    }
    return true;
  };

  const setField = async (selector, value) => evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);

  const shot = async (name) => {
    const result = await page.call('Page.captureScreenshot', { format: 'png' });
    const file = join(tmpdir(), `pock-smoke-${label}-${name}.png`);
    writeFileSync(file, Buffer.from(result.result.data, 'base64'));
    return file;
  };

  const conflictMode = arg('conflict', 'no') !== 'no';
  const menusMode = arg('menus', 'no') !== 'no';

  if (menusMode) {
    await go('manager.html');
    const pageUrl = String(await evaluate('location.href'));
    const extensionId = pageUrl.startsWith('chrome-extension://') ? new URL(pageUrl).host : '';
    console.log('extensionId:', extensionId);
    await sleep(1200);
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const sw = extensionId
      ? list.find((target) => target.type === 'service_worker' && String(target.url).includes(extensionId))
      : null;
    if (!sw) {
      record('context menu registered in the service worker', false, `no worker for ${extensionId || 'unknown id'}`);
    } else {
      const client = connect(sw.webSocketDebuggerUrl);
      const diag = await client.call('Runtime.evaluate', {
        expression: `JSON.stringify({
          perms: chrome.runtime.getManifest().permissions,
          menus: typeof chrome.contextMenus,
          namespaces: Object.keys(chrome).filter((k) => /menu/i.test(k)),
        })`,
        returnByValue: true,
      });
      console.log('swDiag:', String(diag.result?.result?.value ?? ''));
      const probe = await client.call('Runtime.evaluate', {
        expression: `new Promise((resolve) => {
          const api = chrome.contextMenus || (typeof browser !== 'undefined' && browser.contextMenus);
          if (!api) { resolve('no-api'); return; }
          api.create({ id: 'pockmark:open', title: 'probe', contexts: ['page'] }, () => {
            resolve((chrome.runtime.lastError && chrome.runtime.lastError.message) || 'created');
          });
        })`,
        awaitPromise: true,
        returnByValue: true,
      });
      const value = String(probe.result?.result?.value ?? '');
      record('context menu registered in the service worker', value.includes('duplicate'), value || 'empty');
      client.close?.();
    }
    browser.ws.close();
    page.ws.close();
    return;
  }

  if (arg('hung', 'no') !== 'no') {
    await go('settings.html');
    await evaluate(`(() => {
      chrome.runtime.sendMessage = () => new Promise(() => {});
      return true;
    })()`);
    await clickButton('保存');
    await sleep(47000);
    const txt = String(await text());
    record('a stalled background is reported instead of freezing the page', /后台没有响应|recycled/.test(txt), txt.slice(-150));
    const usable = await evaluate("!document.querySelector('#sync button.primary')?.disabled");
    record('buttons become usable again', usable === true, String(usable));
    browser.ws.close();
    page.ws.close();
    return;
  }

  const bench = arg('bench', 'no');

  if (bench !== 'no') {
    const count = Number(bench) || 600;
    await go('manager.html');
    const seed = await evaluate(`(async () => {
      const changes = [];
      for (let i = 0; i < ${count}; i += 1) {
        changes.push({ kind: 'create', tempId: 'bench-b' + i, parentId: 'lib-bar', title: '压测书签 ' + i + ' — 一个用于测量渲染与写入的标题', url: 'https://bench.test/' + i });
      }
      const started = performance.now();
      const reply = await chrome.runtime.sendMessage({ type: 'bookmarks:apply', changes, label: 'bench' });
      return JSON.stringify({ ms: Math.round(performance.now() - started), ok: Boolean(reply && reply.ok), error: reply && reply.error });
    })()`);
    console.log('bench seed:', seed);

    const paint = await evaluate(`(async () => {
      const started = performance.now();
      document.location.reload();
      return Math.round(performance.now() - started);
    })()`);
    const renderMs = await evaluate(`(async () => {
      const started = performance.now();
      const deadline = Date.now() + 60000;
      while (Date.now() < deadline) {
        if (document.body.innerText.includes('${count} 个书签')) break;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return Math.round(performance.now() - started);
    })()`);
    console.log('bench reload:', paint);
    await sleep(1200);
    const single = await evaluate(`(async () => {
      const started = performance.now();
      const reply = await chrome.runtime.sendMessage({ type: 'bookmarks:apply', label: 'one', changes: [{ kind: 'create', tempId: 'one', parentId: 'lib-bar', title: '单条', url: 'https://one.test/' }] });
      return JSON.stringify({ ms: Math.round(performance.now() - started), ok: Boolean(reply && reply.ok) });
    })()`);
    console.log('bench single apply:', single);
    const visible = await evaluate("document.querySelectorAll('.row, .card').length");
    console.log('bench rows in DOM:', visible);
    console.log('bench render ms:', renderMs);
    browser.ws.close();
    page.ws.close();
    return;
  }

  const realAgent = arg('realagent', 'no');

  if (realAgent !== 'no') {
    const base = arg('ai-url', '');
    const key = arg('ai-key', '');
    const model = arg('ai-model', '');
    if (!base || !key || !model) throw new Error('realagent needs --ai-url/--ai-key/--ai-model');

    await go('manager.html');
    await clickButton('从当前浏览器导入');
    await sleep(1500);

    await go('settings.html');
    await clickButton('AI 整理');
    await sleep(400);
    await setField('#ai-url', base);
    await setField('#ai-key', key);
    await setField('#ai-model', model);
    await evaluate("document.querySelector('#agent .actions button.primary')?.click()");
    await sleep(1200);
    const saved = String(await text());
    record('AI settings save against the real endpoint', /已保存|saved/i.test(saved), saved.slice(-90));

    await go('manager.html');
    await clickButton('整理建议');
    // A real model takes seconds; wait for the review panel rather than a fixed sleep.
    const panel = await waitFor('document.querySelector(".review") !== null', 45000);
    const panelText = String(await text());
    console.log('review panel:', panelText.slice(0, 320));
    record('real model returns a suggestion preview', Boolean(panel) && /条建议|建议|已发送/.test(panelText), panelText.slice(0, 160));
    if (panel) {
      const applied = await evaluate("document.querySelector('.review button.primary')?.textContent?.trim() ?? ''");
      console.log('primary action:', applied);
      await evaluate("document.querySelector('.review button.primary')?.click()");
      // The panel closes and the rows show their new folder trail — that is the
      // observable write, not a toast.
      const appliedOk = await waitFor('document.querySelector(".review") === null', 10000);
      await sleep(600);
      const after = String(await text());
      record(
        'applying the real suggestions writes through applyChanges',
        appliedOk && after.includes(' / ') && after.includes('3 个书签'),
        after.slice(-120),
      );
      console.log('after apply:', after.slice(-160));
      console.log('shot', await shot('realagent'));
    }

    browser.ws.close();
    page.ws.close();
    return;
  }

  const realSync = arg('realsync', 'no');

  if (realSync !== 'no') {
    const davUrl = arg('dav-url', '');
    const davUser = arg('dav-user', '');
    const davPass = arg('dav-pass', '');
    if (!davUrl || !davUser || !davPass) throw new Error('realsync needs --dav-url/--dav-user/--dav-pass');

    await go('manager.html');
    if (realSync === 'push') {
      await clickButton('从当前浏览器导入');
      await sleep(1500);
      console.log('library before push:', String(await text()).slice(0, 60));
    }

    await go('settings.html');
    await setField('#dav-url', davUrl);
    await setField('#dav-user', davUser);
    await setField('#dav-pass', davPass);
    await clickButton('保存');
    await sleep(1500);

    await clickButton('连接测试');
    await sleep(2500);
    const testText = String(await text());
    record('real WebDAV connection test', /连接成功|正常|testOk|可用/i.test(testText), testText.slice(-110));

    await clickButton('立即同步');
    await sleep(4000);
    const syncText = String(await text());
    console.log('sync status:', syncText.slice(-220));
    record('real sync completes without an error', !/失败|错误|error/i.test(syncText.slice(-220)), syncText.slice(-120));
    console.log('shot', await shot('realsync-' + realSync));

    if (realSync === 'pull') {
      // Second run against the same remote must be a no-op, not a second file.
      await clickButton('立即同步');
      await sleep(3000);
      const again = String(await text());
      record('second sync on the same remote is a noop', /已是最新|无需同步/.test(again), again.slice(-110));

      await go('manager.html');
      await sleep(1200);
      const manager = String(await text());
      record('second device shows the same library', /Svelte Docs/.test(manager) && /个书签/.test(manager), manager.slice(0, 140));
    }

    browser.ws.close();
    page.ws.close();
    return;
  }

  if (arg('dragux', 'no') !== 'no') {
    await go('manager.html');
    await evaluate(`(async () => {
      const changes = [
        { kind: 'create', tempId: 't', parentId: 'lib-bar', title: '目标' },
        { kind: 'create', tempId: 'd', parentId: 't', title: '深层' },
        { kind: 'create', tempId: 'bm', parentId: 't', title: 'X', url: 'https://x.test/' },
      ];
      for (let i = 0; i < 40; i += 1) {
        changes.push({ kind: 'create', tempId: 'f' + i, parentId: 'lib-bar', title: '批量 ' + String(i + 1).padStart(2, '0') });
      }
      return chrome.runtime.sendMessage({ type: 'bookmarks:apply', label: 'ux', changes });
    })()`);
    await go('manager.html');
    await evaluate("document.querySelector('.chevron')?.click()");
    await waitFor("document.body.innerText.includes('目标')", 5000);

    const beforeDeep = await evaluate("document.body.innerText.includes('深层')");
    await evaluate(`(() => {
      const target = Array.from(document.querySelectorAll('.node')).find((node) => node.textContent.includes('目标'));
      const row = document.querySelector('.row');
      if (!target || !row) return 'missing';
      const dataTransfer = new DataTransfer();
      row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
      return 'hovering';
    })()`);
    await sleep(800);
    const afterDeep = await evaluate("document.body.innerText.includes('深层')");
    record('hovering a collapsed folder expands it', !beforeDeep && afterDeep, `before=${beforeDeep} after=${afterDeep}`);

    const roots = await evaluate(`(() => {
      const nodes = Array.from(document.querySelectorAll('.node'));
      const bar = nodes.find((node) => node.textContent.includes('书签栏'));
      const other = nodes.find((node) => node.textContent.includes('其他书签'));
      return JSON.stringify({ bar: bar ? bar.draggable : 'missing', other: other ? other.draggable : 'missing' });
    })()`);
    record('root containers are not draggable', String(roots).includes('"bar":false'), String(roots));

    const scroll = await evaluate(`(() => {
      const row = document.querySelector('.row');
      if (!row) return 'no-row';
      const scroller = Array.from(document.querySelectorAll('aside, aside *')).find((node) => {
        const style = getComputedStyle(node);
        return /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 20;
      });
      if (!scroller) return 'no-scroller';
      const dataTransfer = new DataTransfer();
      row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
      scroller.scrollTop = 0;
      const rect = scroller.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.bottom - 8);
      for (let i = 0; i < 6; i += 1) {
        window.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      }
      return JSON.stringify({ scrolled: Math.round(scroller.scrollTop), cls: String(scroller.className).slice(0, 40) });
    })()`);
    record('dragging near the edge scrolls the list', /"scrolled":[1-9]/.test(String(scroll)), String(scroll));

    browser.ws.close();
    page.ws.close();
    return;
  }

  if (arg('dragfolders', 'no') !== 'no') {
    await go('manager.html');
    await evaluate(`chrome.runtime.sendMessage({
      type: 'bookmarks:apply',
      label: 'seed',
      changes: [
        { kind: 'create', tempId: 'f1', parentId: 'lib-bar', title: '归档' },
        { kind: 'create', tempId: 'f2', parentId: 'lib-bar', title: '目标' },
        { kind: 'create', tempId: 'b1', parentId: 'f1', title: 'X', url: 'https://x.test/' },
      ],
    })`);
    await go('manager.html');
    // 书签栏 starts collapsed, so its children are not in the DOM yet.
    await evaluate("document.querySelector('.chevron')?.click()");
    await waitFor("document.body.innerText.includes('归档')", 5000);
    const dragged = await evaluate(`(() => {
      const nodes = Array.from(document.querySelectorAll('.node'));
      const source = nodes.find((node) => node.textContent.includes('归档'));
      const target = nodes.find((node) => node.textContent.includes('目标'));
      if (!source || !target) return 'missing';
      const dataTransfer = new DataTransfer();
      source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
      return 'sent';
    })()`);
    const noticeOk = await waitFor('document.body.innerText.includes("已把「归档」移到「目标」")', 8000);
    record('folder drags into another folder', noticeOk, String(dragged));
    const tree = await evaluate(`(async () => {
      const reply = await chrome.runtime.sendMessage({ type: 'bookmarks:snapshot' });
      const roots = reply.data.snapshot.roots;
      let archive = null;
      let target = null;
      const walk = (nodes) => {
        for (const node of nodes) {
          if (node.url) continue;
          if (node.title === '归档') archive = node;
          if (node.title === '目标') target = node;
          walk(node.children ?? []);
        }
      };
      walk(roots);
      return JSON.stringify({ parent: archive && archive.parentId, targetId: target && target.id, ok: Boolean(archive && target && archive.parentId === target.id) });
    })()`);
    record('folder really moved in the library', String(tree).includes('"ok":true'), String(tree));
    browser.ws.close();
    page.ws.close();
    return;
  }

  if (arg('demo', 'no') !== 'no') {
    await go('manager.html');
    await evaluate(`(async () => {
      const folders = [['代码仓库', 12], ['AI', 12], ['LM Studio', 4], ['MCP', 2], ['学术', 5], ['工作流', 4]];
      const changes = [];
      folders.forEach(([title, count], i) => {
        const fid = 'demo-f' + i;
        changes.push({ kind: 'create', tempId: fid, parentId: 'lib-bar', title });
        for (let n = 0; n < count; n += 1) {
          changes.push({
            kind: 'create',
            tempId: fid + '-' + n,
            parentId: fid,
            title: '示例书签 ' + title + ' ' + (n + 1) + ' — 一个比较长的标题用来验证截断',
            url: 'https://example.test/' + i + '/' + n,
          });
        }
      });
      return chrome.runtime.sendMessage({ type: 'bookmarks:apply', changes, label: 'demo' });
    })()`);
    await go('manager.html');
    await clickButton('导航模式');
    await sleep(700);
    console.log('shot', await shot('demo'));
    browser.ws.close();
    page.ws.close();
    return;
  }

  if (conflictMode) {
    await go('manager.html');
    // Library semantics: the baseline is the library snapshot, so both sides
    // have to move away from it to produce a conflict.
    const setup = await evaluate(`(async () => {
      await chrome.storage.local.set({
        syncConfig: { url: 'http://127.0.0.1:8765/dav/', username: '', password: '', intervalMinutes: 0 },
      });
      const seed = await chrome.runtime.sendMessage({
        type: 'bookmarks:apply',
        label: 'seed',
        changes: [
          { kind: 'create', tempId: 'seed-old', parentId: 'lib-bar', title: 'Old only', url: 'https://old.test/' },
          { kind: 'create', tempId: 'seed-keep', parentId: 'lib-bar', title: 'Keep me', url: 'https://keep.test/' },
        ],
      });
      const first = await chrome.runtime.sendMessage({ type: 'sync:run' });
      const local = await chrome.runtime.sendMessage({
        type: 'bookmarks:apply',
        label: 'local',
        changes: [{ kind: 'create', tempId: 'local-1', parentId: 'lib-bar', title: 'Local only', url: 'https://local.test/' }],
      });
      const snap = await (await fetch('http://127.0.0.1:8765/dav/snapshot.json')).json();
      const bar = snap.roots[0];
      bar.children = bar.children.filter((node) => node.title !== 'Old only');
      const keep = bar.children.find((node) => node.title === 'Keep me');
      if (keep) keep.title = 'Keep me 2';
      bar.children.push({ id: 'remote-1', parentId: bar.id, title: 'Remote only', url: 'https://remote.test/' });
      await fetch('http://127.0.0.1:8765/dav/snapshot.json', { method: 'PUT', body: JSON.stringify(snap) });
      return JSON.stringify({ seed: seed?.ok, first: first?.data?.outcome?.action, local: local?.ok, err: first?.error || seed?.error || null });
    })()`);
    console.log('setup:', setup);

    await go('settings.html');
    await clickButton('立即同步');
    const conflictShown = await waitFor('document.body.innerText.includes("云端有新变更")', 15000);
    record('sync reports a conflict', conflictShown, String(await text()).slice(-140));

    const opened = await clickButton('先看看差在哪');
    const details = opened && (await waitFor('document.querySelector(".change-list") !== null', 6000));
    record('conflict details expand', Boolean(details));

    const detailText = String(await text());
    const single = !detailText.includes('本地 ·') && !detailText.includes('远端 ·');
    const hasRemove = detailText.includes('Old only') || detailText.includes('−');
    const hasAdd = detailText.includes('Remote only');
    const hasModify = detailText.includes('Keep me 2') || detailText.includes('~');
    const hasPath = detailText.includes('书签栏');
    record('single column, three colours, folder paths', single && hasRemove && hasAdd && hasModify && hasPath, detailText.slice(-220));
    console.log('details:', detailText.slice(-260));
    console.log('shot', await shot('conflict'));

    // 全选 → 反选 must clear the selection; the old code re-selected everything.
    await clickButton('全选');
    await sleep(350);
    const allPicked = String(await text()).match(/保留勾选的 (\d+) 条/);
    await clickButton('反选');
    await sleep(350);
    const afterInverse = String(await text()).match(/保留勾选的 (\d+) 条/);
    record(
      'invert clears the whole selection',
      Boolean(allPicked && afterInverse) && Number(allPicked[1]) > 0 && Number(afterInverse[1]) === 0,
      `${allPicked ? allPicked[1] : '?'} → ${afterInverse ? afterInverse[1] : '?'}`,
    );
    await clickButton('全选');
    await sleep(350);

    const boxes = await evaluate(`(() => {
      const inputs = document.querySelectorAll('.change-list input[type=checkbox]');
      if (!inputs.length) return 0;
      inputs[0].click();
      return inputs.length;
    })()`);
    await sleep(400);
    const keepLabel = String(await text()).match(/保留勾选的 (\d+) 条/);
    const applyClicked = keepLabel ? await clickButton(`保留勾选的 ${keepLabel[1]} 条`) : false;
    const merged = applyClicked && (await waitFor('document.body.innerText.includes("已按勾选合并")', 8000));
    record('keep-selected merges the picked remote changes', Boolean(merged), `rows=${boxes}`);

    browser.ws.close();
    page.ws.close();
    return;
  }

  const shotsOnly = arg('shots', 'no') !== 'no';

  if (shotsOnly) {
    for (const [name, path, size] of [
      ['manager', 'manager.html', [1180, 860]],
      ['import', 'import.html', [1180, 860]],
      ['settings', 'settings.html', [1180, 860]],
      ['manager-narrow', 'manager.html', [430, 860]],
      ['grid', 'manager.html', [1180, 860]],
      ['dark', 'manager.html', [1180, 860]],
      ['popup', 'popup.html', [340, 560]],
      ['suggest', 'manager.html', [1180, 860]],
    ]) {
      await page.call('Emulation.setDeviceMetricsOverride', {
        width: size[0],
        height: size[1],
        deviceScaleFactor: 2,
        mobile: size[0] < 600,
      });
      await go(path);
      await sleep(600);
      if (name === 'grid') {
        await clickButton('导航模式');
        await sleep(500);
      }
      if (name === 'dark') {
        await clickSelector('.icon');
        await sleep(500);
      }
      if (name === 'suggest') {
        await evaluate(`chrome.storage.local.set({ agentConfig: { baseUrl: 'http://127.0.0.1:8790/v1', apiKey: 'test', model: 'fake' } })`);
        await go('manager.html');
        await clickButton('整理建议');
        await waitFor('document.querySelector(".review") !== null', 12000);
        await sleep(400);
        console.log('  suggest text:', String(await text()).slice(0, 260));
      }
      if (name === 'popup') {
        console.log('  popup before:', String(await text()).slice(0, 120));
        await clickSelector('.now .btn.primary');
        await sleep(900);
        console.log('  popup after :', String(await text()).slice(0, 160));
      }
      console.log('shot', await shot(name));
    }
    browser.ws.close();
    page.ws.close();
    return;
  }

  // --- manager: the library starts empty, so import from the browser first ---
  await go('manager.html');
  const emptyState = await text();
  record('library starts empty (browser data is not the product data)', emptyState.includes('Pockmark 里还没有书签'), emptyState.slice(0, 80));
  const importClicked = await clickButton('从当前浏览器导入');
  record('import action is reachable from the empty state', importClicked);
  await evaluate("document.querySelector('.menu-wrap > button[aria-haspopup]')?.click()");
  await waitFor('document.querySelector(".dropdown") !== null', 3000);
  const importLink = await evaluate("Boolean(document.querySelector('a[href=\"/import.html\"]'))");
  record('import page has a permanent entry in the toolbar', Boolean(importLink));
  await waitFor('document.body.innerText.includes("已从浏览器导入")', 8000);
  await sleep(500);
  const initial = await text();
  record('manager lists seeded bookmarks', initial.includes('3 个书签') && initial.includes('Svelte Docs'), initial.slice(0, 80));

  // --- duplicates: the url is the identity, so two copies are one bookmark ---
  await evaluate(`chrome.runtime.sendMessage({
    type: 'bookmarks:apply',
    label: 'dup',
    changes: [
      { kind: 'create', tempId: 'd1', parentId: 'lib-bar', title: 'Svelte Docs (copy)', url: 'https://svelte.dev/docs/' },
      { kind: 'create', tempId: 'd2', parentId: 'lib-bar', title: 'Svelte Docs (copy 2)', url: 'https://svelte.dev/docs' },
    ],
  })`);
  await go('manager.html');
  await waitFor('document.body.innerText.includes("5 个书签")', 6000);
  await evaluate("document.querySelector('.menu-wrap > button[aria-haspopup]')?.click()");
  await waitFor('document.querySelector(".dropdown") !== null', 3000);
  await clickButton('清理重复');
  const dupDialog = await waitFor('document.body.innerText.includes("发现 1 组重复，多余 2 条")', 6000);
  record('duplicate scan finds the repeated url', dupDialog, String(await text()).slice(-120));
  await clickButton('删除 2 条重复');
  const deduped = await waitFor('document.body.innerText.includes("已清理 2 条重复")', 8000);
  record('dedupe removes exactly the extra copies', deduped && String(await text()).includes('3 个书签'), String(await text()).slice(-90));

  // --- export: library → browser (only adds, url-deduped) ---
  const pickTarget = `(() => {
    const select = document.querySelector('.sheet select');
    if (!select) return 'no-select';
    const option = Array.from(select.options).find((o) => o.textContent.includes('其他书签'));
    if (!option) return 'no-option';
    select.value = option.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return option.textContent;
  })()`;

  await evaluate("document.querySelector('.menu-wrap > button[aria-haspopup]')?.click()");
  await waitFor('document.querySelector(".dropdown") !== null', 3000);
  await clickButton('导出到浏览器');
  const dialog = await waitFor('document.querySelector(".sheet select") !== null', 5000);
  record('export dialog lists browser folders', Boolean(dialog), String(await evaluate(pickTarget)));
  await clickButton('开始导出');
  const nothingToDo = await waitFor('document.body.innerText.includes("没有需要导出的书签")', 8000);
  record('export skips what the browser already has', nothingToDo);

  // Remove one from the browser, then export again: exactly one add, no duplicates.
  const removed = await evaluate(`(async () => {
    const hits = await chrome.bookmarks.search({ title: 'Svelte Docs' });
    if (!hits.length) return 0;
    await chrome.bookmarks.remove(hits[0].id);
    return hits.length;
  })()`);
  await evaluate("document.querySelector('.menu-wrap > button[aria-haspopup]')?.click()");
  await waitFor('document.querySelector(".dropdown") !== null', 3000);
  await clickButton('导出到浏览器');
  await waitFor('document.querySelector(".sheet select") !== null', 5000);
  await evaluate(pickTarget);
  await clickButton('开始导出');
  const added = await waitFor('document.body.innerText.includes("已导出 1 条到浏览器")', 8000);
  record('export adds the missing bookmark back to the browser', added && Number(removed) > 0, `removed=${removed}`);
  const browserCopies = await evaluate("chrome.bookmarks.search({ title: 'Svelte Docs' }).then((hits) => hits.length)");
  record('browser really has it again', Number(browserCopies) === 1, String(browserCopies));

  await setField('input[type=search]', 'wxt');
  await sleep(400);
  const searched = await text();
  record('search filters to one row', searched.includes('1 个书签') && searched.includes('WXT Guide'));

  await setField('input[type=search]', '');
  await sleep(400);

  const pagesBefore = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page').length;
  await clickSelector('.row input.pick', 0);
  await sleep(500);
  const selected = await text();
  const pagesAfter = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page').length;
  record('checkbox selects without opening a tab', selected.includes('1 已选') && pagesAfter === pagesBefore, selected.slice(0, 70));

  await clickButton('删除');
  const deleted = await waitFor('document.body.innerText.includes("2 个书签")', 6000);
  record('delete removes the bookmark', deleted);
  await clickButton('撤销');
  const restored = await waitFor('document.body.innerText.includes("3 个书签")', 6000);
  record('undo restores it', restored);

  const icons = await evaluate('Array.from(document.querySelectorAll("img.icon")).map((i) => i.naturalWidth)');
  const fallbacks = await evaluate('Array.from(document.querySelectorAll(".fallback")).map((f) => f.textContent)');
  record('icons decode, file:// falls back', icons.every((w) => w > 0) && icons.length === 2 && fallbacks.length === 1, `${JSON.stringify(icons)} / ${JSON.stringify(fallbacks)}`);
  const managerShot = await shot('manager');

  // --- open a bookmark in a new tab ---
  // undo re-creates the deleted node at the end of its folder, so the order is
  // not stable: click the row by title instead of by index.
  await evaluate(`(() => {
    const row = Array.from(document.querySelectorAll('.row')).find((el) => el.textContent.includes('Svelte Docs'));
    const button = row && row.querySelector('button.row-main');
    if (button) button.click();
    return Boolean(button);
  })()`);
  await sleep(900);
  const afterOpen = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page').map((t) => t.url);
  record('open button creates a tab', afterOpen.some((u) => u.includes('svelte.dev')), afterOpen.join(' , ').slice(0, 90));

  // --- drag a bookmark onto another folder ---
  const dragResult = await evaluate(`(() => {
    const row = document.querySelector('.row');
    const target = Array.from(document.querySelectorAll('.node')).find((n) => n.textContent.includes('其他书签'));
    if (!row || !target) return 'missing';
    const dataTransfer = new DataTransfer();
    row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    return row.textContent.slice(0, 20);
  })()`);
  const dragged = await waitFor('document.body.innerText.includes("已把")', 8000);
  record('drag moves the bookmark', dragged, String(dragResult));

  // --- the same drop works from the grid view ---
  await clickButton('导航模式');
  await waitFor('document.querySelector(".card") !== null', 5000);
  const gridDrag = await evaluate(`(() => {
    const card = document.querySelector('.card');
    const target = Array.from(document.querySelectorAll('.node')).find((n) => n.textContent.includes('其他书签'));
    if (!card || !target) return 'missing';
    const dataTransfer = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    return card.textContent.slice(0, 20);
  })()`);
  const gridMoved = await waitFor('document.body.innerText.includes("已把")', 8000);
  record('grid card drops onto a folder', gridMoved, String(gridDrag));

  // A whole column is a drop target too: drag the first card into the next column.
  const columnMove = await evaluate(`(() => {
    const columns = Array.from(document.querySelectorAll('.column'));
    if (columns.length < 2) return 'need-two-columns';
    const card = columns[0].querySelector('.card');
    if (!card) return 'no-card';
    const dataTransfer = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    columns[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
    columns[1].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    return (columns[0].querySelector('h3')?.textContent ?? '') + ' → ' + (columns[1].querySelector('h3')?.textContent ?? '');
  })()`);
  const columnMoved = await waitFor('document.body.innerText.includes("已把")', 8000);
  record('grid column accepts a drop', columnMoved, String(columnMove));
  await clickButton('列表模式');
  await sleep(400);

  // --- right click opens the context menu, Esc closes it ---
  const rowRect = await evaluate(`(() => {
    const el = document.querySelector('.row');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + 80), y: Math.round(r.y + r.height / 2) };
  })()`);
  if (rowRect) {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.call('Input.dispatchMouseEvent', { type, x: rowRect.x, y: rowRect.y, button: 'right', clickCount: 1 });
    }
  }
  const menuOpen = await waitFor('document.querySelector(".ctx") !== null', 4000);
  record('right click opens the context menu', menuOpen);
  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  const menuClosed = await waitFor('document.querySelector(".ctx") === null', 4000);
  record('Escape closes the context menu', menuClosed);

  // --- the context menu can open its move submenu ---
  if (rowRect) {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.call('Input.dispatchMouseEvent', { type, x: rowRect.x, y: rowRect.y, button: 'right', clickCount: 1 });
    }
  }
  await waitFor('document.querySelector(".ctx") !== null', 4000);
  const submenuClicked = await clickButton('移到文件夹…');
  const submenuOpen = submenuClicked && (await waitFor('document.querySelector(".ctx-sub") !== null', 4000));
  record('context menu opens the move submenu', Boolean(submenuOpen), submenuClicked ? '' : 'menu item not found');
  await page.call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });

  // --- import: paste, preview, cancel, import ---
  await go('import.html');
  const HTML = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>
    <DT><H3>Imported</H3>
    <DL><p><DT><A HREF="https://deno.land/" ADD_DATE="1700000000">Deno</A></DL><p>
    <DT><A HREF="https://example.com/" ADD_DATE="1700000100">Example</A>
  </DL><p>`;
  await setField('.paste-input', HTML);
  await sleep(800);
  const previewText = await text();
  record('import shows the same diff vocabulary', String(await text()).includes('同名换标题'), String(await text()).slice(0, 120));
  record('import previews parsed rows', previewText.includes('共 2 条书签') && previewText.includes('Deno'), previewText.slice(0, 90));
  const importShot = await shot('import');

  await clickButton('取消');
  await sleep(400);
  const cancelled = await text();
  record('cancel writes nothing', cancelled.includes('已取消，未写入任何书签'));

  await setField('.paste-input', HTML);
  await sleep(800);
  await clickButton('导入选中的 2 条');
  const imported = await waitFor('document.body.innerText.includes("已导入 2 条书签")', 8000);
  record('import applies through applyChanges', imported, (await text()).slice(0, 100));

  await go('manager.html');
  const afterImport = await text();
  record('manager shows imported bookmarks', afterImport.includes('5 个书签') || afterImport.includes('4 个书签'), afterImport.slice(0, 90));

  // --- settings + sync (needs pre-granted host permission) ---
  await go('settings.html');
  await setField('input[type=url]', 'http://127.0.0.1:8765/dav');
  await sleep(200);
  await clickButton('保存');
  await sleep(800);
  const saved = await text();
  // --- file export: the library must have an exit that outlives the extension ---
  await go('manager.html');
  const exported = await evaluate(`(async () => {
    const reply = await chrome.runtime.sendMessage({ type: 'library:exportFile' });
    if (!reply || !reply.ok) return 'error:' + (reply && reply.error);
    return JSON.stringify({ count: reply.data.count, netscape: reply.data.html.startsWith('<!DOCTYPE NETSCAPE-Bookmark-file-1>'), hasSvelte: reply.data.html.includes('svelte.dev') });
  })()`);
  record('library exports a Netscape file', String(exported).includes('"netscape":true'), String(exported));
  await evaluate("document.querySelector('.menu-wrap > button[aria-haspopup]')?.click()");
  await waitFor('document.querySelector(".dropdown") !== null', 3000);
  await clickButton('导出到文件');
  const fileNotice = await waitFor('document.body.innerText.includes("已导出") && document.body.innerText.includes("到文件")', 6000);
  record('export-to-file button reports the count', fileNotice, String(await text()).slice(-80));

  // --- browser import lives on the import page too, not only in the empty state ---
  await go('import.html');
  await clickButton('从当前浏览器导入');
  // By now everything was already imported, so "nothing new" is the correct form.
  const browserImport = await waitFor(
    'document.body.innerText.includes("已从浏览器导入") || document.body.innerText.includes("没有新的书签可导入")',
    8000,
  );
  record('import page can import from the browser', browserImport, String(await text()).slice(0, 140));

  // --- diff merge with a real difference: unchecking must skip the write ---
  await evaluate("chrome.bookmarks.create({ parentId: '1', title: 'Merge Probe', url: 'https://merge.test/' })");
  await go('import.html');
  await clickButton('从当前浏览器导入');
  const mergePanel = await waitFor('document.body.innerText.includes("与浏览器比较")', 8000);
  record('browser diff panel lists the new item', mergePanel, String(await text()).slice(0, 150));
  await evaluate("document.querySelector('.merge-rows input[type=checkbox]')?.click()");
  await sleep(300);
  const disabled = await evaluate("document.querySelector('.merge-actions button.primary')?.disabled === true");
  record('unchecking disables the merge', disabled === true, String(disabled));
  await evaluate("document.querySelector('.merge-rows input[type=checkbox]')?.click()");
  await sleep(250);
  await clickButton('合并选中的 1 项');
  const mergedOne = await waitFor('document.body.innerText.includes("已从浏览器导入 1 条")', 8000);
  record('merge writes only the ticked item', mergedOne, String(await text()).slice(0, 120));

  // --- duplicates created by imports are surfaced in the wizard itself ---
  await evaluate(`chrome.runtime.sendMessage({ type: 'bookmarks:apply', label: 'dup2', changes: [
    { kind: 'create', tempId: 'x1', parentId: 'lib-bar', title: 'Dup 1', url: 'https://dupin.test/' },
    { kind: 'create', tempId: 'x2', parentId: 'lib-bar', title: 'Dup 2', url: 'https://dupin.test' },
  ] })`);
  await go('import.html');
  const dupBanner = await waitFor('document.body.innerText.includes("条重复 URL")', 6000);
  record('wizard surfaces duplicates after an import', dupBanner, String(await text()).slice(0, 110));
  await clickButton('清理重复');
  const dupCleaned = await waitFor('document.body.innerText.includes("已清理 1 条重复")', 6000);
  record('wizard can clean them in place', dupCleaned, String(await text()).slice(0, 110));

  record('settings save accepts the url', saved.includes('已保存'), saved.slice(-60));

  // Without the host permission Chrome has to show a prompt, and headless has
  // no way to answer it — that is a harness limit, so the step is skipped
  // rather than reported as a product failure.
  const testedText = hostPerm ? await (async () => {
    await clickButton('连接测试');
    await waitFor('document.body.innerText.includes("连接成功") || document.body.innerText.includes("未授权") || document.body.innerText.includes("无响应")', 10000);
    return text();
  })() : '';

  const reached = testedText.includes('连接成功');
  record(
    'connection test',
    hostPerm ? reached : null,
    hostPerm ? (reached ? 'connected to the dev server' : 'no answer from the server') : 'skipped: needs the host permission prompt',
  );

  if (reached) {
    await clickButton('立即同步');
    const synced = await waitFor('document.body.innerText.includes("已上传本地书签") || document.body.innerText.includes("已是最新")', 10000);
    record('sync uploads the snapshot', synced, (await text()).slice(-80));
  }

  // --- agent (needs the fake model on 8790 + host permission) ---
  if (!hostPerm) {
    record('suggestion panel opens', null, 'skipped: this packaging has no host permission');
    record('cancelling suggestions writes nothing', null, 'skipped');
    console.log(`\nSUMMARY ${label}: ${results.filter((r) => r.ok === true).length} passed, ${results.filter((r) => r.ok === false).length} failed, ${results.filter((r) => r.ok === null).length} skipped`);
    browser.ws.close();
    page.ws.close();
    return;
  }
  await evaluate(`chrome.storage.local.set({ agentConfig: { baseUrl: 'http://127.0.0.1:8790/v1', apiKey: 'test', model: 'fake' } })`);
  await go('manager.html');
  const clicked = await clickButton('整理建议');
  const panel = clicked && (await waitFor('document.querySelector(".panel") !== null', 10000));
  record('suggestion panel opens', Boolean(panel), clicked ? '' : 'button not found');

  if (panel) {
    const panelText = await text();
    await shot('agent');
    const before = panelText;
    await clickButton('取消');
    await sleep(400);
    record('cancelling suggestions writes nothing', (await text()).includes('3 个书签') || (await text()).includes('5 个书签'), before.slice(0, 60));
  }

  const passed = results.filter((r) => r.ok === true).length;
  const failed = results.filter((r) => r.ok === false).length;
  const skipped = results.filter((r) => r.ok === null).length;
  console.log(`\nSUMMARY ${label}: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  console.log(`screenshots: ${managerShot} , ${importShot}`);
  browser.ws.close();
  page.ws.close();
}

main()
  .catch((error) => {
    console.error('smoke failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sleep(300);
    const { execFileSync } = await import('node:child_process');
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      /* already gone */
    }
  });