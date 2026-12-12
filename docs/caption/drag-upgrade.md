# Caption: 拖拽管理补全

- Task: 用户反馈"拖动去管理的方式在 UI 上没有完全实现，需要优化"。审查后确认缺四块：文件夹本身不能拖、目标高亮没有文字说明、网格模式的列不是放置目标、没有取消拖拽的手势。
- Criteria:
  1. 文件夹可以从侧栏拖进另一个文件夹；根容器（书签栏/其他书签）不可拖。
  2. 文件夹不能拖进自己或自己的子孙（防止把子树挂到自己下面）。
  3. 网格模式里一整列（= 一个文件夹）是放置目标，拖到列上就移入该文件夹。
  4. 拖拽时提示条写"松手移入「X」"；Esc 取消拖拽。
  5. 门禁全绿；冒烟覆盖三种放置路径。
- Gate: `bun run check; bun run test; bun run build; node scripts/cdp-smoke.mjs`
- Flow: 改代码
- Approved: 用户直接要求优化拖拽。

## Plan

- [x] 1. 文件夹可拖 + 根容器不可拖 + 自我/子孙守卫 | 检查：check
- [x] 2. 网格列作为放置目标（`canDrop` / `ondropinto`） | deps: 1 | 检查：冒烟
- [x] 3. 目标高亮文案 + Esc 取消 | deps: 1 | 检查：冒烟 27 passed

## 1. 文件夹拖动与守卫

- Decided: 侧栏的文件夹行也 `draggable`，但与书签共用同一个 `draggingId` 与 `moveBookmark`（库的 `move` 对文件夹一样有效）。守卫三条：根容器不可拖（避免把"书签栏"塞进别的文件夹）、不能拖进自己、不能拖进自己的子孙——否则会把子树挂到自身下面，形成环。
- Evidence: `svelte-check` 0 errors 0 warnings。
- Outcome: done

## 2. 网格列 = 放置目标

- Decided: 网格按 `item.node.parentId` 分组，于是每列天然对应一个文件夹 id；列上接 `ondragover/ondrop` 并复用管理器的 `canDrop`。没有 folder id 的列（例如"全部书签"视图）不接受放置。
- Evidence（真实浏览器）: `PASS  grid column accepts a drop — 书签栏 → 其他书签`。
- Outcome: done

## 3. 提示与取消

- Did: 悬停到可放置目标时提示条变成"松手移入「X」"；Esc 清空拖拽状态（优先于关闭菜单/对话框）。
- Evidence: 冒烟 `PASS drag moves the bookmark` / `PASS grid card drops onto a folder` / `PASS grid column accepts a drop`；SUMMARY 27 passed / 0 failed。
- Outcome: done

## 未验证

- 文件夹拖拽本身没有端到端回执（冒烟只覆盖书签）；移动文件夹会影响后续断言的数据形状。
- 拖拽期间没有自动滚动长列表 / 自动展开折叠的文件夹——这两项留作下一批。
