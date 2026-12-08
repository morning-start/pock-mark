# Caption: 继续对齐 ui-design（弹窗 / 设置导航）

- Task: 用户要求"继续修改完善"。上一轮把 token 与管理器外壳落了地，这一轮补设计稿里结构差异最大的两块：**工具栏弹窗**（现在还是两个计数 + 占位文案）与**设置页的左侧分组导航 + 右表单**。
- Criteria:
  1. 弹窗按设计稿做成真正的收藏入口：当前页信息 → 收藏到最近用的文件夹 → 可撤销 → 最近文件夹列表 → 两个统计 → 管理器/导入两个出口。
  2. 设置页改为左分组导航（同步 / AI 整理）+ 右单列表单，滚动时分组标题跟随。
  3. 两条路径都走 `applyChanges` / 既有消息，不新增写接口。
  4. 门禁四条全绿；CDP 冒烟 12 passed；截图比对。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 用户以「继续修改完善」批准继续按 ui-design 推进。

## Plan

- [x] 1. 弹窗：收藏入口（当前页 / 目标文件夹 / 收藏 / 撤销 / 最近文件夹 / 统计） | 检查：`bun run build` + CDP 截图与点击
- [x] 2. 设置页：左分组导航 + 右表单 | deps: 1 | 检查：`bun run build` + 截图
- [x] 3. 终局门禁 + 冒烟 | deps: 1,2 | 检查：四条命令 exit 0；smoke 12 passed

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 两项都改 `src/lib/i18n/messages.ts` 与入口，路径相交，**不分派** | — |
## 1. 弹窗：真正的收藏入口

- Saw: 设计稿把弹窗定义成 340 宽的"四个动作 + 最近文件夹 + 两个数"，而代码里还只是两个计数加一句占位文案——README 承诺的"当前页收藏"从来没有入口。
- Decided: 当前页走 `browser.tabs.query` 取；最近文件夹按"书签数降序取前 5"（没有使用记录，只能先这样，设计稿里的"最近"用计数近似）；收藏仍走 `bookmarks:apply` 的 create，撤销走 `bookmarks:undo`，不新增写接口。
- Did: `src/entrypoints/popup/App.svelte` 重写（品牌头 / 当前页卡片 / 收藏按钮 / 已收藏提示 + 撤销 / 最近文件夹 / 统计 + 上次同步 / 管理器与导入两个出口），新增 11 个 i18n 键。
- Evidence（真实浏览器）: 340×560 截图中布局与设计稿一致；点主按钮后正文从 `收藏到「书签栏」` 变成 `已收藏到 书签栏 | 撤销`。
- Outcome: done

## 2. 设置页：左分组导航 + 右表单

- Decided: 用 `IntersectionObserver` 做滚动联动，不引入路由；分组按钮 `scrollIntoView`，滚动时反点亮当前分组。
- Did: `settings/App.svelte` 包成 `.layout`（168px 导航 + 右侧 panels），两个 section 加 `#sync` / `#agent`，`scroll-margin-top` 留出顶距。
- Evidence: 截图里左侧「同步 / AI 整理」，同步为选中态，右侧两张卡片；`svelte-check` 0 errors。
- Outcome: done

## 3. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 43 modules, todo=0 — ok
  bun run test             → 225 passed
  bun run check            → 0 errors, 0 warnings
  bun run build            → 183.42 kB
  CDP 冒烟                 → 12 passed / 0 failed / 3 skipped
  ```
- Outcome: done

## 收尾

设计稿六屏里，管理器 / 导航 / 导入 / 设置 / 弹窗都已有对应实现；**整理建议的"审阅台双栏 + diff 预览"仍是单栏**，是下一轮的第一件事。另：`git push` 上一轮起一直不通（Connection reset），本地已累积两个提交待推。
