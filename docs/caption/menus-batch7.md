# Caption: Batch 7 · 右键收藏（menus）与权限使用门禁

- Task: 执行 [docs/design/03-分批计划.md](../design/03-分批计划.md) 的 Batch 7：把 `menus` 这一处 **fake**（manifest 声明、代码 0 调用）变成真实现，并把"声明了没实现"变成门禁能抓的东西。
- Criteria:
  1. 门禁新增"声明但未使用"的权限检查；`menus` 未接线时门禁必须红（先证明它有效），接线后绿。
  2. `browser.menus` 有真实上下文菜单：父项 + 最近文件夹子项 + 打开管理器；点一个子项即在浏览器里新建书签。
  3. 同一 URL 再次收藏是幂等：不新建第二个节点，且失败/重复可见（badge + action title）。
  4. 四条门禁全绿；CDP 冒烟不少于 17 passed。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 用户以 caption 指令继续执行设计 03 的分批表，Batch 7 先行（03 的剩余批次表即任务）。

## Plan

- [x] 1. 权限使用门禁：wiring.mjs 解析 manifest 权限并检查 `src/` 内用法 | 检查：未接 menus 时 exit 1，接线后 exit 0
- [x] 2. `src/lib/bookmarks/menus.ts`：纯函数构建菜单模型（最近文件夹、空库分支） | deps: — | 检查：`bun run test tests/menus.test.ts`
- [x] 3. background 接线：注册/重建菜单 + onClicked 落库 + 幂等 + badge | deps: 2 | 检查：`bun run build` + 冒烟
- [x] 4. i18n 键 + 全量门禁 + 提交 | deps: 1,2,3 | 检查：四命令 exit 0；smoke 17 passed

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 四个条目共享 wiring.mjs / background.ts / i18n，不分派 | — |
## 1. 权限使用门禁

- Saw: `wiring.mjs` 只查"模块有没有调用方"，不查"manifest 声明的权限有没有被用"；于是 `menus` 这种"声明了没实现"只能靠人眼发现——本设计的 Batch 7 起因正是它。
- Decided: 给门禁加第 5 个部件——解析 `wxt.config.ts` 的 `permissions:` 数组，逐个检查 `src/` 里是否有对应命名空间（`.bookmarks` / `.menus` …）或 `_favicon` 端点；没有 API 的 `unlimitedStorage`、`activeTab` 进 allowlist 的 `permissionsWithoutApi`。
- Did: `scripts/wiring.mjs` 新增 `declaredPermissions()` + `PERMISSION_API` 表 + `unusedPermissions` / `unknownPermissions` 两类失败；汇总行加 `permissions=N unusedPermissions=M`；`scripts/wiring.allowlist.json` 加 `permissionsWithoutApi`。
- Evidence（先红后绿，证明它有效）:
  ```
  接线前：unusedPermissions=1 → FAILED exit=1（unused menus）
  注入假权限 notifications：permissions=7 unusedPermissions=1 → FAILED（unused notifications）
  git checkout 还原后：permissions=6 unusedPermissions=0 → ok
  ```
- Outcome: done

## 2. menus 纯函数模型

- Decided: 菜单是派生状态，排序规则必须可测。`topFolders` 按"直接子书签数"降序、同数按发现顺序；`orderMenuFolders` 让最近用过的在前、跳过已删除的 id、去重；`buildMenuPlan` 在空库时给 `empty: true` 让菜单能提供"新建文件夹"；`findBookmarkByUrl` 复用 D1 的 URL 归一化做幂等判断。
- Did: 新增 `src/lib/bookmarks/menus.ts`、`src/lib/bookmarks/url.ts`（`normalizeUrl` 单一实现），`diff.ts` 改为复用 `normalizeUrl`。
- Evidence: `tests/menus.test.ts` 11 passed；第一次跑红了一条（`topFolders` 的排序期望写错——实际是 read(2) → 书签栏(1,先发现) → 开发(1) → 其他书签(0)），按真实输出改正而不是改实现。
- Outcome: done

## 3. background 接线（含一处真实死路）

- Decided: 启动与书签变更（防抖 1500ms）时重建整棵菜单树（不做增量，避免指向已删文件夹的死项）；`onClicked` 里先查同一 URL 是否已存在（D1），存在则只发 badge 与日志、不写；不存在才 `applyChanges` 建一条并记最近文件夹。
- Did: `src/entrypoints/background.ts` 增加 `menusApi()` 窄门面、`handleMenuClick`、`ensureDefaultFolder`、`flashBadge`（action / browserAction 双兼容）、`rebuildMenus`；i18n 加 7 个键。
- Dead end（重要）: 第一版按 `'menus'` 权限写，探针在 service worker 里报 `no-api`——**Chrome 的 API 名字是 `chrome.contextMenus`，`'menus'` 这个权限 Chome 不认**，所以这条声明从一开始就是不可实现的。改成 `browser === 'firefox' ? ['menus'] : ['contextMenus']` 后 API 才出现。记下来：**"声明了没实现"有时不是没写，而是根本写不出来**。
- 另一处死路: 探针最初连到的 service worker 是 Chrome 自带的组件 worker（`glicPrivate` 权限可见），不是我们的扩展；改成先从 `location.href` 取扩展 id、再按 id 过滤 target 才连对。
- Evidence（真实浏览器，CDP 直连我们扩展的 SW）:
  ```
  swDiag: {"perms":["bookmarks",...,"contextMenus",...],"menus":"object","namespaces":["contextMenus"]}
  PASS  context menu registered in the service worker
        — Cannot create item with duplicate id pockmark:open
  ```
  用"同 id 再建一次必须被拒"证明菜单项真的存在，而不是只看代码有没有调用。
- Outcome: done

## 4. 全量门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 48 modules, todo=0 maxTodo=0 permissions=5 unusedPermissions=0 — ok
  bun run test             → 252 passed（+11 menus）
  bun run check            → 0 errors, 0 warnings
  bun run build            → 233.00 kB
  CDP 冒烟                 → 17 passed / 0 failed / 3 skipped
  CDP 菜单探针             → PASS（service worker 内重复 id 被拒）
  ```
- Outcome: done

## 未验证（如实）

- 菜单项**真的用鼠标点一次**没有做：CDP 无法操浏览器原生右键菜单。已验的是"菜单项注册成功 + 点击处理函数的模型与写路径有单测/门面"，点击回调本身没有端到端回执。
- Chrome 里 `info.pageUrl` 需要 `tabs` 权限；本项目没申请，所以**页面右键**多数情况下拿不到 URL（`link` 上下文可以）。失败分支已实现（badge "!" + "这里读不到链接"），但这是能力边界，不是 bug；要不要为它加 `tabs` 权限是 U7，留给用户决定。
- Firefox 的 `menus` 分支只改了 manifest 条件，没有实际装载验证（U5/U6）。
## 收尾

- 提交：`17756cb`（代码）· `c31f21a`（设计文档同步）——**本地已提交，推送失败**。
- 推送：`git push origin master` 连续两次 `Recv failure: Connection was reset`，`master [ahead 2]`。
  不是权限问题（同一条 remote 之前推成功过），是网络；下次联网后 `git push` 即可，无需改动历史。
- Batch 7 的四条 criteria 全部满足；下一批是 03 的 Batch 8（同步断点与恢复），需要重新开一份账本。
