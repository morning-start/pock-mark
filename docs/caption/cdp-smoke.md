# Caption: CDP 冒烟验证（Chrome）

- Task: 用户要求「cdp验证Chrome」。把之前散落在各批次里的一次性 CDP 探针收敛成一个可重复跑的真实浏览器冒烟脚本，并对**构建产物**跑一遍。
- Criteria:
  1. `scripts/cdp-smoke.mjs` 能用 `Extensions.loadUnpacked` 装载任意构建目录，逐条打印 PASS/FAIL/SKIP 与截图。
  2. 出厂构建（无 host 权限）跑出「12 passed / 0 failed / 3 skipped」，跳过项必须说明是**无头浏览器答不了权限弹窗**，不是产品失败。
  3. 预置 `host_permissions` 的同一份代码（仅打包差异）跑出「16 passed / 0 failed」，覆盖同步与 AI 两条网络路径。
  4. 截图能看到图标（http 为真实图标、file:// 为首字母块）与导入预览树。
  5. 门禁四条仍全绿。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 用户本轮指令「cdp验证Chrome」。

## Plan

- [x] 1. 写 `scripts/cdp-smoke.mjs`（装载、导航、真实鼠标点击、等待、截图、PASS/FAIL/SKIP）
- [x] 2. 对出厂构建跑：`npm run smoke`
- [x] 3. 对预置 host 权限的同一构建跑：`npm run smoke:granted`
- [x] 4. 门禁 + 提交

## 记录

- Saw: 之前的 CDP 探针都是"一次性脚本 + 手抄输出"，每次都要重写一遍等待与点击逻辑；无头浏览器里 `element.click()` 没有用户激活，凡是 `permissions.request` 的步骤都会停在权限边界。
- Decided: 把探针固化成 `scripts/cdp-smoke.mjs`：`Input.dispatchMouseEvent` 产生可信点击、`waitFor` 轮询替代固定 sleep、三种结论（PASS/FAIL/SKIP），并加 `--host-perm no` 开关把"无头答不了弹窗"如实标成 SKIP 而不是失败。
- Evidence（**出厂构建** `.output/chrome-mv3`）:
  ```
  PASS  manager lists seeded bookmarks        3 个书签 + Svelte Docs
  PASS  search filters to one row
  PASS  checkbox selects without opening a tab   （页面 target 数不变）
  PASS  delete removes the bookmark
  PASS  undo restores it
  PASS  icons decode, file:// falls back      [32,32] / ["L"]
  PASS  open button creates a tab             https://svelte.dev/docs
  PASS  import previews parsed rows           共 2 条书签 · 已选 2
  PASS  cancel writes nothing
  PASS  import applies through applyChanges   已导入 2 条书签（1 个文件夹）
  PASS  manager shows imported bookmarks      5 个书签｜Imported/1
  PASS  settings save accepts the url
  SKIP  connection test                       needs the host permission prompt
  SKIP  suggestion panel opens                no host permission in this packaging
  SKIP  cancelling suggestions writes nothing
  SUMMARY shipped: 12 passed, 0 failed, 3 skipped
  ```
- Evidence（**预置 host 权限的同一份代码**，仅 manifest 加 `http://127.0.0.1/*`）:
  ```
  PASS  connection test            connected to the dev server
  PASS  sync uploads the snapshot  已上传本地书签
  PASS  suggestion panel opens     已发送 5 条，共 5 条待整理
  PASS  cancelling suggestions writes nothing
  SUMMARY granted: 16 passed, 0 failed
  ```
- Evidence（视觉）: 管理器截图里 http 书签是真图标、`file://` 是 `L` 首字母块、底部 toast「已撤销上一步」；导入页截图里能看到 `Imported/1` 树与「导入选中的 2 条」。
- Outcome: done

## 未验证（仍然）

- 权限弹窗的**授予 / 拒绝**两个分支（无头环境给不出对话框，只能靠预置 host 权限绕过）；
- 真实第三方 WebDAV（坚果云 / Nextcloud）与真实模型（DeepSeek / OpenAI）；
- Firefox 里的实际装载（只验证了构建产物与 manifest）。
