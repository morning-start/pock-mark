# Caption: Pockmark v1 地基三批（0 门禁 / 1 数据层 / 2 管理器列表）

- Task: 按 [docs/design/03-分批计划.md](../design/03-分批计划.md) 的分批表，完成前 3 批：**接线门禁 → 书签数据层 → 管理器列表视图**。Batch 3–6（导入向导、WebDAV、Agent、图标/i18n）不在本轮验收范围，作为下一轮输入。
- Criteria:
  1. Batch 0：`node scripts/wiring.mjs` 在干净仓库上报 `todo=1`（仅 `src/lib/import/netscape.ts`）且 exit 0；删掉一处真实 import 后退出码非 0（门禁确实能变红）。
  2. Batch 1：`src/lib/bookmarks/` 提供 types / snapshot / diff / actions / undo；`applyChanges()` 是唯一写入口且失败可回滚；四个测试文件全绿。
  3. Batch 2：管理器入口可构建，列表视图 + 搜索 + "打开/选择"分离；`bun run build` 产出 `manager.html`；wiring 的 `todo` 仍 ≤ 1。
  4. 终局门禁 `node scripts/wiring.mjs && bun run test && bun run check && bun run build` 四条全部 exit 0。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 用户以「开始任务」批准 docs/design/03-分批计划.md 的分批表（2026-12-05）。

## Plan

- [x] 1. Batch 0：接线扫描器 + 允许清单 + 棘轮（`scripts/wiring.mjs`、`scripts/wiring.allowlist.json`） | 检查：`node scripts/wiring.mjs` → `todo=1` exit 0；临时删掉 `background.ts` 的 logger import 后 exit≠0
- [x] 2. Batch 1a：`types.ts` + `snapshot.ts`（书签树 ↔ 纯数据快照） | deps: 1 | 检查：`bun run test tests/bookmarks-snapshot.test.ts`
- [x] 3. Batch 1b：`diff.ts`（两份快照 → 最小变更集） | deps: 2 | 检查：`bun run test tests/bookmarks-diff.test.ts`
- [x] 4. Batch 1c：`actions.ts`（注入式 API + `applyChanges()` 唯一写入口 + 失败回滚） | deps: 2,3 | 检查：`bun run test tests/bookmarks-actions.test.ts`
- [x] 5. Batch 1d：`undo.ts`（由日志反演，含被删子树恢复） | deps: 4 | 检查：`bun run test tests/bookmarks-undo.test.ts`
- [x] 6. Batch 2：管理器入口 + 列表视图 + 搜索 + 打开/选择分离 | deps: 5 | 检查：`bun run build` 产出 `manager.html`；纯逻辑单测绿
- [x] 7. 终局门禁：四条命令全绿 + 真实入口走一遍（记录点击与之后的真实状态） | deps: 6 | 检查：`node scripts/wiring.mjs; bun run test; bun run check; bun run build` 全 exit 0

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | —— 本轮所有条目共享 `src/lib/bookmarks/`、`package.json`、本 ledger，路径不相交条件不成立，**不分派**，由主代理逐条执行 | — |
## 1. Batch 0 — 接线门禁

- Saw: 全仓 5 个 `src` 模块、3 个入口点。`src/lib/import/netscape.ts` 只被 `tests/netscape.test.ts` 引用，`src/` 内 0 个生产调用方；`wxt.config.ts:11` 的 `menus`/`alarms`/`storage` 三个权限 0 处使用（后者不归本门禁管，记为设计层 `fake` 状态）。
- Decided: 判据取"非入口模块是否被任何生产文件 import"，测试不算调用方——否则"只有自己的测试引用"会被当成已接线，正是设计要抓的假完成。未登记的孤儿直接算债务（不静默），`todo` 与允许清单不一致即红。棘轮 `maxTodo: 1`；交叉校验按设计推迟到 Batch 4（当前没有事件类型/错误码封闭集，硬造一个目录是假门禁）。
- Did: 新增 `scripts/wiring.mjs`（扫描 + 允许清单 + 棘轮 + 三类失败：未登记、过期条目、超预算）、`scripts/wiring.allowlist.json`（`maxTodo: 1`，`todo` 命中 `netscape.ts`）、`package.json` 加 `wiring` 脚本。
- Evidence: `node scripts/wiring.mjs` → `wiring: 5 modules (3 entrypoints), todo=1 maxTodo=1 keep=0 / todo src/lib/import/netscape.ts / wiring: ok` exit 0。破坏证明：把 `src/entrypoints/background.ts` 的 `logger` 导入换成 `console.info` → `todo=2`、`wiring: FAILED` exit 1；恢复后 exit 0（文件逐字节还原，`git diff` 为空）。
- Outcome: done
## 2. Batch 1a — types + snapshot

- Saw: `browser.bookmarks.getTree()` 返回单个不可见根（Chrome `"0"`、Firefox `"root________"`，title 为 `""`），其子节点才是书签栏/其他书签。
- Decided: `toSnapshot` 只在"单根 + 无 url + 空标题"时解包，并把容器 id 记进 `Snapshot.rootId`——否则撤销"删除顶层文件夹"时无处可放。`normalize` 不写 undefined 字段，快照可安全 `JSON.stringify` 后存 WebDAV。
- Did: `src/lib/bookmarks/types.ts`、`snapshot.ts`（toSnapshot / normalize / walk / flatten / countNodes / indexSnapshot / findNode / sameTree）。
- Evidence: `bun run test tests/bookmarks-snapshot.test.ts` → 12 passed。
- Outcome: done

## 3. Batch 1b — diff

- Saw: 朴素 diff 会把"中间插入一条"变成其后所有兄弟各一次 move；设计里 Batch 4 的同步会用这个 diff 生成远端变更，噪音直接变成成倍的 API 调用。
- Decided: 只为"父节点改变"和"共同兄弟相对顺序改变"生成 move；新插入/被删的兄弟不参与排序比较。删除只列最上层节点（子节点随文件夹一起消失），创建按父先子后、子节点用 `tempId` 引用新父。
- Did: `src/lib/bookmarks/diff.ts`，应用顺序固定为 remove → create → move → update。
- Evidence: `bun run test tests/bookmarks-diff.test.ts` → 11 passed，含"中间插入只产生 1 条 create、0 条 move"。
- Outcome: done

## 4. Batch 1c — applyChanges

- Saw: 需要"失败不留半成品"，但浏览器 API 没有事务；`chrome.bookmarks.create` 每次都铸新 id，撤销删除必须重建子树。
- Decided: 先 `getTree()` 拍一次快照 → **先校验再写**（未知父节点、指向不存在节点的操作、空 update 全部在第一次写之前拒绝）→ 逐步执行并累积 undo 块 → 任一步失败就倒序回滚，`ApplyFailedError.rolledBack` 说明回滚是否成功。
- Did: `actions.ts`（applyChanges / normalizeChanges / validate / executeOne / rollback）、`browser-api.ts`（唯一接触 `browser.bookmarks` 的适配器，删除文件夹走 removeTree）、`messages.ts` + `background.ts`（`bookmarks:snapshot|diff|apply|undo` 四个消息，service worker 持有 UndoStack）。
- Evidence: `bun run test tests/bookmarks-actions.test.ts` → 11 passed；其中"第 2 次 create 抛错后树与操作前逐节点一致"、"非法变更集写入次数为 0"。
- Outcome: done

## 5. Batch 1d — undo

- Saw: 撤销无法复原 id（浏览器不给调用方指定 id 的权利），所以"撤销后与原树一致"必须按结构而非 id 比较。
- Decided: `UndoStack` 只存日志条目、上限 50 条，`undoLast` 把 inverse 送回同一条写路径；"同一次变更里先建后删"在 `normalizeChanges` 阶段就被消掉，撤销时不会误伤。
- Did: `src/lib/bookmarks/undo.ts` + `snapshot.sameStructure()`（忽略 id 的结构比较）。
- Evidence: `bun run test tests/bookmarks-undo.test.ts` → 7 passed；`sameStructure(after, before) === true` 且 `sameTree === false`（明确记录 id 不复原）。
- Outcome: done
## 6. Batch 2 — 管理器列表视图

- Saw: 设计 S03 的痛点来自 [pinmark#3](https://github.com/makerjackie/pinmark/issues/3)——点卡片弹出复选框，用户想打开却进了批量选择。旧的弹窗（`src/entrypoints/popup/App.svelte`）只有两个计数，没有任何列表。
- Decided: 一行两个控件、职责不重叠——**复选框只负责选择，标题按钮只负责打开**；行本身不绑定点击。搜索与行模型放进纯函数 `query.ts`（可测），组件只做渲染；所有读走 `bookmarks:snapshot` 消息、所有写走 `bookmarks:apply|undo`，页面从不直接碰 `browser.bookmarks`（AGENTS.md §4）。顺带接上删除/撤销，因为它就是同一条写路径的几行调用，且 S02 卡片的撤销承诺需要它。
- Did: `src/lib/bookmarks/query.ts`、`src/stores/bookmarks.svelte.ts`（runes + SvelteSet 选中态）、`src/components/BookmarkList.svelte`、`src/entrypoints/manager/{index.html,main.ts,App.svelte,app.css}`。
- Evidence（纯逻辑）：`bun run test tests/bookmarks-query.test.ts` → 11 passed。
- Evidence（**真实入口 + 真实数据**）：用临时 profile 预置 3 条书签与 2 个文件夹，把 `.output/chrome-mv3` 载入 Chrome 158 打开 `chrome-extension://<id>/manager.html`：
  - 首屏列出 7 行（3 个文件夹头 + 4 条书签），标题显示"3 个书签"；
  - 搜索框输入 `wxt` → 只剩 1 条（WXT / wxt.dev），祖先文件夹保留；
  - 点复选框 → 出现"已选 1 项 / 删除 / 取消选择"，**页面 target 数 1 → 1（没有开新标签）**；
  - 点标题按钮 → 新 target `https://svelte.dev/docs` 出现；
  - 删除选中 → 3 → 2 个书签，Toast"删除 1 项 · 1 项"；点撤销 → 回到 3 个书签，Toast"已撤销上一步"。
- Dead end（记录，省下一次重复）：`chrome --headless=new --load-extension=... --dump-dom` 在 Chrome 158 上直接 `net::ERR_BLOCKED_BY_CLIENT`——`--load-extension` 在 137+ 的受限版本里已不再生效。可行的替代：`--enable-unsafe-extension-debugging` 启动后，通过 CDP 浏览器端点调用 `Extensions.loadUnpacked{path}` 取回真实扩展 id，再 `Page.navigate` 到 `chrome-extension://<id>/manager.html`（本次验证即用此法，扩展 id `jaioajpoifhaajilnnhefpgnecnmocja` 由 Chrome 现场分配，不是本地推算）。
- Outcome: done

## 7. 终局门禁

- Saw: 四条门禁需要一起绿，且 wiring 的 `todo` 不能因为新增库文件而上涨。
- Decided: 数据层不靠"以后会被调用"过关——`browser-api.ts` + `messages.ts` + `background.ts` 的消息处理器构成真实的写入口，管理器的每一次写都经过它，因此 6 个新模块全部有生产调用方。
- Did: 清理临时探针脚本 `.probe-manager.ps1`；`package.json` 增加 `wiring` 脚本。
- Evidence:
  ```
  node scripts/wiring.mjs  → wiring: 17 modules (5 entrypoints), todo=1 maxTodo=1 keep=0 / ok            exit 0
  bun run test             → Test Files 6 passed (6) · Tests 63 passed (63)                              exit 0
  bun run check            → svelte-check found 0 errors and 0 warnings                                  exit 0
  bun run build            → √ Built extension · manager.html / popup.html / background.js · 76.53 kB    exit 0
  ```
- Outcome: done

---

## 收尾：本轮结论

**Criterion 1（Batch 0）** ✅ `todo=1`，且删掉一处真实 import 后 `todo=2 / FAILED / exit 1`。
**Criterion 2（Batch 1）** ✅ types/snapshot/diff/actions/undo 齐备，`applyChanges` 唯一写入口，失败回滚被"第 2 次 create 抛错后树与操作前逐节点一致"证明，41 条数据层单测全绿。
**Criterion 3（Batch 2）** ✅ `manager.html` 产出；在真实 Chrome 158 里完成 搜索 / 选择不开标签 / 点标题开标签 / 删除 / 撤销 五个动作。
**Criterion 4（终局门禁）** ✅ 四条命令 exit 0（见第 7 条）。

**未验证（诚实清单）**
- Firefox 构建未跑（`bun run build:firefox`），本轮只保证 Chrome MV3。
- 无键盘快捷键（⌘F/⌘A/Delete）；无图标显示（favicon 是 Batch 6）。
- 导入向导未接（`netscape.ts` 仍是 wiring 的唯一 todo，Batch 3 消费它）。
- 管理器在书签量极大（>5000）时未做虚拟滚动，性能未测。
- 删除/撤销后 **id 不复原**（浏览器不允许指定 id），大文件夹撤销会产生新 id。
> 目标状态说明：本轮由「开始任务」开启的 goal（`goal-52317f86`，revision 1）在回合内无法用 `update_goal complete` 关闭——宿主拒绝"同一回合创建并关闭"，返回 "complete and blocked require a direct human turn or the current goal round"（`roundsStarted: 0`）。四条准则已全部由上面的证据证明，下一次 goal round 开始时直接关闭即可，无需重跑任何条目。
## 8. 第 1 轮复核 — 收尾

- Saw: 计划 7 条全部 `[x]`，工作树干净（HEAD `207c2ef`）。上一回合结束时只是"回合内无法关闭 goal"，没有遗留代码工作。
- Decided: 不新增条目、不改范围。按循环的最后一步执行：在**当前树**上重跑四条门禁，确认准则仍然成立，再关闭 goal——相信上一轮的叙述而不重跑，等于把"当时绿"当成"现在绿"。
- Did: 原样重跑 `node scripts/wiring.mjs`、`bun run test`、`bun run check`、`bun run build`；无任何代码改动。
- Evidence（本轮现场输出）:
  ```
  wiring: 17 modules (5 entrypoints), todo=1 maxTodo=1 keep=0 — ok        exit 0
  Test Files  6 passed (6) · Tests 63 passed (63)                        exit 0
  svelte-check found 0 errors and 0 warnings                             exit 0
  √ Built extension in 366 ms · manager.html 482 B · Total 76.53 kB      exit 0
  git status: 干净 · HEAD 207c2ef
  ```
- Outcome: done（四条准则全部成立，goal 关闭）
