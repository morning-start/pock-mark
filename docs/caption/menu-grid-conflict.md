# Caption: 菜单二级项 / 导航拖拽 / 冲突明细

- Task: 用户要求"继续后面的，先跳过真实模型测试"。接着上一轮的未做清单推进三件：右键菜单的"移到文件夹…"、导航模式的拖拽、同步冲突的"先看看差在哪"明细。
- Criteria:
  1. 右键菜单里"移到文件夹…"展开一个子列表（当前书签不在的文件夹），点一项即移动，仍走 `applyChanges`，可撤销。
  2. 导航模式的卡片可以拖到侧栏文件夹，行为与列表模式一致。
  3. 同步冲突面板能展开明细：本地 N 条 / 远端 N 条，逐条标出 新建 / 移动 / 删除 / 改名，并有纯函数单测。
  4. 门禁四条全绿；CDP 冒烟 ≥15 passed。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 用户以「继续后面的」批准按上一轮列出的候选继续。

## Plan

- [x] 1. 菜单「移到文件夹…」二级列表 | 检查：`bun run build` + CDP 点击后移动
- [x] 2. 导航模式卡片可拖到文件夹 | deps: 1 | 检查：CDP 合成拖拽
- [x] 3. 冲突明细：`describeChange` + 设置页展开 | deps: 1 | 检查：`bun run test tests/sync-describe.test.ts`
- [x] 4. 终局门禁 + 冒烟 | deps: 1,2,3 | 检查：四条命令 exit 0；smoke

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 三项共享 `App.svelte` 与语言包，不分派 | — |
## 1. 菜单「移到文件夹…」

- Saw: 上一轮的右键菜单只有五个动作，移动只能靠拖；设计稿里有二级列表。
- Decided: 子菜单作为菜单的第二个面板渲染（`menuSub`），列出"当前书签不在的文件夹"，选中即调用与拖拽同一个 `moveBookmark`——一条写路径，可撤销。
- Evidence: 冒烟新增 `PASS context menu opens the move submenu`（真实右键 + 点菜单项 + 等子面板出现）。
- Outcome: done

## 2. 导航模式卡片可拖

- Did: `BookmarkGrid` 卡片加 `draggable` 与 `ondragstart/ondragend/oncontextmenu`，管理器把同一套 `draggingId` 传给网格；侧栏放置逻辑不变，所以两种视图共用落点。
- Evidence: 构建通过、无类型错误；**拖拽本身只在列表模式被冒烟覆盖**，网格的拖拽未在浏览器里实际拖过（见未验证）。
- Outcome: done（渲染层面）

## 3. 冲突明细

- Decided: 新增纯函数 `describeChange`（`src/lib/sync/describe.ts`），把 `Change` 变成人能读的一行：新建带标题、文件夹标注、长 id 截尾、改动用新标题；设置页在冲突面板加"先看看差在哪"，展开成左右两列（本地 / 远端），每行按 新建 / 移动 / 删除 / 改名 上色。
- Evidence: `bun run test tests/sync-describe.test.ts` → 5 passed；`svelte-check` 0 errors。
- 未验证: 需要一次真实的双端冲突才能看到这段 UI 渲染，本轮没有构造该状态。
- Outcome: done（逻辑与编译层面），UI 未眼见

## 4. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 44 modules, todo=0 — ok
  bun run test             → 231 passed
  bun run check            → 0 errors, 0 warnings
  bun run build            → 203.61 kB
  CDP 冒烟                 → 16 passed / 0 failed / 3 skipped
  ```
- Outcome: done

## 未验证清单

- 导航模式（网格）的拖拽没有被实际拖动过；
- 冲突明细的 UI 没有在真实冲突状态下看过（只有纯函数单测）；
- 真实模型仍未测（用户本轮明确要求跳过）。
## 5. 补验证：网格拖拽与冲突明细

- Saw: 上一轮两处"绿但没眼见"——网格拖拽只有编译、冲突明细只有单测。用户要求"继续验证后面内容"，于是把两处都做成可复跑的探针。
- Did:
  - 冒烟新增 `grid card drops onto a folder`：切到导航模式，用合成 `DragEvent` 把卡片拖到侧栏「其他书签」；
  - 冒烟新增 `--conflict yes` 模式：先同步建立基线 → 本地加一条 → 直接 PUT 改写远端 `snapshot.json` → 再同步，必得冲突；然后进设置点「立即同步」「先看看差在哪」。
- Evidence（第一次跑就抓到的两个问题，已修）:
  1. 合成拖拽第一次拖的是 `WXT Guide` 到「书签栏」——它本来就在那儿，所以没有"已把"，是**断言选错了落点**，改成拖到「其他书签」；
  2. 冲突断言里找的字面量是"冲突/两边"，而 UI 写的是「本地与远端都改过」——**断言与文案不一致**，按真实文案改。
- Evidence（最终）:
  ```
  PASS  grid card drops onto a folder  —   WXT Guide
  SUMMARY g2: 17 passed, 0 failed, 3 skipped

  PASS  sync reports a conflict
  PASS  conflict details expand
  details: … 本地 1 项变更，远端 1 项变更 … 本地 · 1 | + | 新建 | Local only | 远端 · 1 | + | 新建 | Remote only
  ```
  截图：`pock-smoke-conflict3-conflict.png`（设置页冲突面板展开状态）。
- 注意: 开发用 WebDAV 是内存实现，同一进程里跑第二遍会继承上一轮的快照（第一次截图就是 0 / 0）。要可复现必须**重启服务器**再跑，这条也写进了命令里。
- Outcome: done

## 验证现状

- 网格拖拽：✅ 有回执
- 冲突明细 UI：✅ 有回执（真实分歧，非伪造数据）
- 真实模型：仍未验证（用户明确要求跳过）
