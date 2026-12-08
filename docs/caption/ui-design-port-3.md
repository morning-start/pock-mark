# Caption: 整理建议审阅台（设计稿最后一块）

- Task: 用户要求"继续修改完善"。设计稿的六屏里，只剩"整理建议"还是单栏列表，这一轮把它做成设计稿里的**审阅台**：左边逐条勾选、右边"这次会写入什么"的 diff，明确写出建议方没有写权限。
- Criteria:
  1. 面板分两栏：左列表（勾选、站点标、标题、"从 → 到"、标签、置信度条与百分比），右栏（写入 diff、发送内容、守卫说明、应用/重新生成/取消、已勾选计数）。
  2. "只留高置信"（≥0.7）与"全选"生效；取消勾选某条后，只为它新建的空文件夹从 diff 里消失。
  3. 同一批里第二条进入"本批新建的文件夹"时，标签是**新建文件夹**而不是"已存在"。
  4. 门禁四条全绿；CDP 冒烟 12 passed；真实渲染截图。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 用户以「继续修改完善」批准延续 ui-design 改造。

## Plan

- [x] 1. `SuggestionPanel` 改成双栏审阅台（含高置信筛选、diff、守卫说明） | 检查：`bun run build` + 截图
- [x] 2. `preview.ts`：本批新建文件夹的第二条仍标"新建文件夹" | deps: 1 | 检查：`bun run test tests/agent-preview.test.ts`
- [x] 3. 终局门禁 + 冒烟 | deps: 1,2 | 检查：四条命令 exit 0；smoke 12 passed

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 两项共享 `agent/` 与语言包，不分派 | — |

## 1. SuggestionPanel：单栏 → 审阅台

- Saw: 设计稿把整理建议定义成"审阅台"——左边逐条看，右边固定显示"这次会写入什么"和"本次发送的内容"，并写明**建议方没有写权限**；代码里还是一列勾选框加两个按钮。
- Decided: 面板仍是同一个组件，只做布局重排：左列行内加置信度条与"从 → 到"标签，右列把 `preview.changes` 投影成人能读的 diff（新建文件夹 / 移动 N 条 → applyChanges）；"只留高置信"直接改选中集合，不新增状态源。
- Did: `src/components/SuggestionPanel.svelte` 重写；`manager/App.svelte` 接上 `onRegenerate` / `onSelectAll` / `onHighOnly`；新增 22 个 i18n 键。
- Evidence（真实渲染，本地假模型 + 预授权副本）: 截图中左列三条建议各带 80% 置信条，右列显示 `+ 新建文件夹 Dev`、`+ 新建文件夹 Reading`、`→ 移动 3 条 applyChanges`，守卫句与"已勾选 3 / 3 条"都在。
- Outcome: done

## 2. preview.ts：同批新建文件夹的标签

- Saw: 截图里第三条"Local file → Dev"标成了**已存在**，但 Dev 是这一批才要创建的——因为 `buildPreview` 在循环里把新建的 tempId 写进了 `folders` 索引，后一条就以为是已有目录。
- Decided: 单独记一份 `createdHere`（本批创建的 tempId），已有目录若来自这份集合，动作仍标 `new-folder`。
- Evidence: `bun run test tests/agent-preview.test.ts` → 12 passed（新增"两条进同一新建文件夹，两条都标 new-folder"）。
- Outcome: done

## 3. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 43 modules, todo=0 — ok
  bun run test             → 226 passed
  bun run check            → 0 errors, 0 warnings
  bun run build            → 193.50 kB
  CDP 冒烟                 → 12 passed / 0 failed / 3 skipped
  ```
- Outcome: done

## 收尾

设计稿六屏全部有对应实现（管理器 / 导航 / 导入 / 设置 / 弹窗 / 审阅台）。未做：拖拽换文件夹、右键菜单、冲突明细展开。
