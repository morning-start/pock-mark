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
  `--remote-debugging-port=${port}`, '--window-size=1100,1000',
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

  if (conflictMode) {
    await go('manager.html'); // chrome.* 只在扩展页面里可用
    // 造一次真实分歧：先推一次建立基线，本地加一条，再把远端快照改掉，然后同步。
    const setup = await evaluate(`(async () => {
      await chrome.storage.local.set({ syncConfig: { url: 'http://127.0.0.1:8765/dav/', username: '', password: '', intervalMinutes: 0 } });
      const first = await chrome.runtime.sendMessage({ type: 'sync:run' });
      const snap = await (await fetch('http://127.0.0.1:8765/dav/snapshot.json')).json();
      const bar = snap.roots.find((r) => r.id === '1') || snap.roots[0];
      // 插件数据 = 基线；本地也动一下（加一条 local-only，产生"两边都改"），但 UI 只展示远端列
      const localAdd = await chrome.runtime.sendMessage({
        type: 'bookmarks:apply',
        changes: [{ kind: 'create', tempId: 'local-1', parentId: String(bar.id), title: 'Local only', url: 'https://local.test/' }],
        label: 'test',
      });
      // 只改远端：新建"归档/子夹"，把原第一条移进 子夹（→ 黄 move），删掉原第三条（→ 红 delete）
      const remote = JSON.parse(JSON.stringify(snap));
      const remoteBar = remote.roots.find((r) => r.id === bar.id) || remote.roots[0];
      const archive = { id: 'remote-arch', parentId: String(remoteBar.id), title: '归档', children: [
        { id: 'remote-sub', parentId: 'remote-arch', title: '子夹', children: [] },
      ] };
      const moved = remoteBar.children[0];
      remoteBar.children = [archive, ...remoteBar.children.slice(1, 3)];
      archive.children[0].children = [moved];
      remoteBar.children.splice(3, 1); // 删掉原第三条
      await fetch('http://127.0.0.1:8765/dav/snapshot.json', { method: 'PUT', body: JSON.stringify(remote) });
      return JSON.stringify({ first: first?.data?.outcome?.action, local: localAdd?.ok, err: first?.error || localAdd?.error || null });
    })()`);
    console.log('setup:', setup);

    await go('settings.html');
    await clickButton('立即同步');
    const conflictShown = await waitFor('document.body.innerText.includes("云端有新变更")', 12000);
    record('sync reports a conflict', conflictShown, String(await text()).slice(-120));
    const opened = await clickButton('先看看差在哪');
    const details = opened && (await waitFor('document.querySelector(".change-list") !== null', 5000));
    record('conflict details expand', Boolean(details));
    const detailText = String(await text());
    // 直接调 diffview，看真实 change 与快照
    const debug = await evaluate(`(async () => {
      const snap = await chrome.runtime.sendMessage({ type: 'bookmarks:snapshot' });
      return JSON.stringify((snap.data?.snapshot?.roots ?? []).map(r => ({ id: r.id, title: r.title })));
    })()`);
    console.log('rootIds:', debug);
    const hasMark = /+|−|~|→/.test(detailText);
    const hasFolderPath = /书签栏|其他书签/.test(detailText);
    const hasMoveArrow = detailText.includes('→');
    const singleCol = !detailText.includes('本地 ·') && !detailText.includes('远端 ·');
    record('single column (no local/server split)', singleCol, detailText.slice(-120));
    record('changed rows show kind marks, folder paths and move arrows', hasMark && hasFolderPath && hasMoveArrow, detailText.slice(-140));
    console.log('details:', detailText.slice(-300));
    console.log('shot', await shot('conflict'));

    // pick the first remote row, then keep it
    const picked = await evaluate(`(() => {
      const boxes = document.querySelectorAll('.change-list input[type=checkbox]');
      if (!boxes.length) return 0;
      boxes[0].click();
      return boxes.length;
    })()`);
    console.log('remote rows:', picked);
    await sleep(400);
    const applyClicked = await clickButton('保留勾选的 1 条');
    const merged = applyClicked && (await waitFor('document.body.innerText.includes("已按勾选合并")', 8000));
    record('keep-selected merges the remote change', Boolean(merged), applyClicked ? '' : 'apply button not found');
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

  // --- manager: list, search, select vs open, delete + undo ---
  await go('manager.html');
  const initial = await text();
  record('manager lists seeded bookmarks', initial.includes('3 个书签') && initial.includes('Svelte Docs'), initial.slice(0, 80));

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
  await clickSelector('button.row-main', 0);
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