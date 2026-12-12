# Caption: 三个数据源 —— 让 Pockmark 拥有自己的库

- Task: 用户指出架构错误——浏览器书签、Pockmark 书签、云端书签是三个数据源，Pockmark 书签是软件自己的库，可从浏览器导入、也可导出到浏览器。当前实现把管理器做成了浏览器书签的实时视图，必须改成"库是真相"。
- Criteria:
  1. 管理器读写的是 Pockmark 库，不是浏览器；首次打开是空库。
  2. 库以 `BookmarkApi` 的形式接入，使 `applyChanges`/撤销/同步/Agent 零改动。
  3. 「从当前浏览器导入」可用：只读浏览器、同 URL 跳过、同名文件夹复用、父先于子。
  4. 四条门禁全绿；CDP 冒烟覆盖"空库 → 导入 → 出现书签"。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码
- Approved: 用户明确指出当前数据来源不对，并要求三个数据源分开。

## Plan

- [x] 1. `src/lib/library/store.ts`：storage 里的库 + 串行写 + 实现 BookmarkApi | 检查：check/build
- [x] 2. `import-browser.ts` 纯合并计划 + 单测 | 检查：`bun run test tests/library-import.test.ts`
- [x] 3. 后台切到库 API + `library:importBrowser` 消息 | 检查：冒烟
- [x] 4. 管理器空状态 + 导入按钮 + i18n | 检查：冒烟 19 passed
- [x] 5. 导出到库外：导出到浏览器（选目标夹、按 URL 去重、只新增）| 检查：冒烟 4 条导出断言
- [x] 6. 冲突探针按库语义重写 + 导入页常驻入口 | 检查：`--conflict` 探针 4 条 + 冒烟 24 passed

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 共享 store/background/manager，不分派 | — |

## 1. 库实现 BookmarkApi

- Saw: `background.ts` 里 `const api = createBrowserBookmarkApi()`，管理器、同步、Agent 全部直接读浏览器树；用户看到的"数据"其实是浏览器书签。
- Decided: 新增 `src/lib/library/store.ts`，在 `storage.local['library']` 存整棵树，并**实现同一个 BookmarkApi**；后台把 `api` 换成 `createLibraryApi()`，浏览器 API 只留给导入边界。这样 diff/apply/undo/sync/agent 一行都不用改。
- Did: store（读写 + 串行队列 + create/move/update/remove + 根初始化）；`getTree()` 返回单个不可见根 `{id:'lib-root',title:'',children}`，正好被 `toSnapshot` 解包。
- Evidence: `bun run check` 0 errors；`bun run build` 224.21 kB。
- Outcome: done

## 2. 从浏览器导入（纯计划 + 单测）

- Decided: 合并规则必须是纯函数才好证明——同 URL（归一化）跳过；同父下同名文件夹复用；父 create 先于子；根按序号映射（浏览器书签栏 → 库书签栏）。
- Did: `src/lib/library/import-browser.ts` 的 `planBrowserImport(library, browser) → { changes, added, skipped, folders }`。
- Evidence: `tests/library-import.test.ts` 6 passed（跳过同 URL、根映射、同文件夹复用、父先子后、计数、空库）。
- Outcome: done

## 3. 后台接线 + 冒烟

- Did: `library:importBrowser` 消息 → 读库与浏览器两份快照 → `planBrowserImport` → `applyChanges(libraryApi, …)`（可撤销）→ 返回计数；管理器空状态显示「Pockmark 里还没有书签」+「从当前浏览器导入」。
- Evidence（真实浏览器，种子 profile 有 3 条浏览器书签）:
  ```
  PASS  library starts empty (browser data is not the product data)  — 0 个书签
  PASS  import action is reachable from the empty state
  PASS  manager lists seeded bookmarks       （点导入之后才出现 3 个书签）
  SUMMARY: 19 passed / 0 failed / 3 skipped
  ```
- 过程中修的：冒烟里 `imported` 变量名与既有变量冲突（SyntaxError）；"打开书签"一步按索引点行在导入+撤销后顺序不稳，改成按标题找行。
- Outcome: done

## 未验证 / 下一批

- **导出到浏览器还没有**：库里的整理结果不能带回浏览器（Batch 9）。
- 导入页没有独立入口，库非空后要再导入只能清库或改数据（Batch 9 一并做）。
- 冲突探针仍假设"浏览器即库"，未按库语义重跑（Batch 10）。
- 库规模压测没做：全量写 `storage.local` 在数千条时的耗时未知。
## 5. 导出到浏览器

- Saw: 库是真相之后，整理结果没有任何路径回到浏览器——"既可以从浏览器导入，也可以导出到浏览器"只做了一半。
- Decided: 新增纯计划 `planBrowserExport(library, browser, targetId)`——只新增、不删除；浏览器里已有的 URL（任意文件夹）跳过；目标下同名文件夹复用；父先于子。写入用 `applyChanges(browserApi, …)` 但**不进撤销栈**：撤销一次导出会去删浏览器里用户从没动过的书签。
- Did: `src/lib/library/export-browser.ts`（`collectBrowserFolders` 做目标选择器的路径列表）；消息 `library:exportTargets` / `library:export`；管理器工具栏「导出到浏览器」+ 目标文件夹对话框（Esc 关闭）。
- Evidence（真实浏览器，冒烟 exp4）:
  ```
  PASS  export dialog lists browser folders            — 其他书签
  PASS  export skips what the browser already has      （刚导入完就导出 → 没有需要导出的）
  PASS  export adds the missing bookmark back          — removed=1
  PASS  browser really has it again                    — 1
  SUMMARY exp4: 23 passed / 0 failed / 3 skipped
  bun run test 265 passed · check 0/0 · build 230.32 kB
  ```
- 过程中修的：冒烟里连续两个 `restored` 变量重名（SyntaxError）；按 URL 搜浏览器书签搜不到（种子 URL 是 `https://svelte.dev/docs`），改成按标题搜；对话框去掉背景点击后残留的 `stopPropagation` 触发的两条 a11y 警告。
- Outcome: done

## 未验证 / 下一批

- 冲突探针仍按"浏览器即库"构造数据，同步回归没有回执（计划第 6 条）。
- 导入页没有独立入口；库非空后只能靠清库或改数据再导入。
- 库规模压测没做。
## 6. 冲突探针（库语义）与导入常驻入口

- Saw: 之前 `--conflict` 探针假设"浏览器即库"：它按 `roots.find(id==='1')` 找书签栏、直接改远端快照的 `children[0]`。切到库之后这些假设全落空（根 id 是 `lib-bar`，库初始为空）。同时发现它在两次重构里被整块吞掉，同步回归其实已经**没有回执**。
- Decided: 按库语义重写——先往库里种两条书签并 push 成基线（`Old only` / `Keep me`），再让两端分别离开基线：本地加 `Local only`；远端删 `Old only`、改名 `Keep me → Keep me 2`、加 `Remote only`。这样单列里同时出现红/绿/黄三种，正好一次验完颜色与同步。
- Did: `scripts/cdp-smoke.mjs` 重写 conflict 分支（4 条断言）；管理器工具栏加常驻「导入书签」链接（库非空后也能进导入页）。
- Evidence:
  ```
  setup: {"seed":true,"first":"push","local":true,"err":null}
  PASS  sync reports a conflict
  PASS  conflict details expand
  PASS  single column, three colours, folder paths
        − Old only | 书签栏    + Remote only | 书签栏 https://remote.test/    ~ Keep me 2 | 书签栏
  PASS  keep-selected merges one remote change            — rows=3
  PASS  import page has a permanent entry in the toolbar
  SUMMARY: 24 passed / 0 failed / 3 skipped
  bun run test 265 passed · check 0/0 · build 230.87 kB · wiring 49 modules todo=0
  ```
- 过程中修的：探针里 `conflictMode` 重复声明（旧的声明还在、块被吞了）→ SyntaxError；修掉后一次通过。
- Outcome: done

## 收尾（计划已清零）

三条数据源的改造到这里闭环：
1. 库是唯一真相（`storage.local['library']`，实现 `BookmarkApi`）；
2. 浏览器是边界：导入已做（只读 + URL 去重 + 复用文件夹）、导出已做（只新增 + URL 去重 + 不进撤销栈）；
3. 云端是库的副本，冲突箱仍是"云端相对库的变更"，单列三色 + 逐条并入，回归有了回执。

**唯一仍未验证**：库规模（数千条）下全量写 `storage.local` 的耗时；没有真实数据，无法给出数字。
