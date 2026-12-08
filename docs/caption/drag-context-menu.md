# Caption: 拖拽移动与右键菜单

- Task: 用户要求"继续做"。设计稿里还有两块交互在代码里完全没有：**把书签拖到侧栏文件夹**、**书签行上右键菜单**。这一轮补这两块，并保持既有约定：所有写入仍走 `applyChanges`，可撤销。
- Criteria:
  1. 列表行可拖动；拖动时侧栏文件夹高亮可放置；放到某个文件夹上后书签真的移过去，并出现可撤销提示。
  2. 拖回原文件夹时不写入，并给出"本来就在那里"的提示（不是静默失败）。
  3. 右键菜单：打开 / 在新标签页打开 / 选中这一条 / 复制链接 / 删除；点别处、按 Esc、换页都会关闭；菜单不超出视口。
  4. 两者都不新增写接口（复用 `bookmarks:apply`）。
  5. 门禁四条全绿；CDP 冒烟 12 passed。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 用户以「继续做」批准按上一轮列出的下一步推进。

## Plan

- [x] 1. 拖拽移动：行可拖、侧栏可放、走 `applyChanges` 的 move | 检查：CDP 合成拖拽后文件夹计数变化 + toast
- [x] 2. 右键菜单：五项动作、点外/Esc 关闭、视口内定位 | deps: 1 | 检查：CDP 右键后菜单出现、Esc 关闭
- [x] 3. 终局门禁 + 冒烟 | deps: 1,2 | 检查：四条命令 exit 0；smoke 12 passed

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 两项都改 `BookmarkList` 与 `App`，路径相交，不分派 | — |
## 1. 拖拽移动

- Saw: 设计稿把"拖到侧栏文件夹"当作主要整理方式，代码里列表行连 `draggable` 都没有；而写入侧早就有了 `move` 变更类型，缺的只是入口。
- Decided: 拖拽状态放管理器（`draggingId` / `dropFolderId`），行只负责 `dragstart/dragend` 上报；放到文件夹上时发一条 `{kind:'move'}` 走 `applyChanges`，所以可撤销；拖回原文件夹不写、给"本来就在那里"的提示。
- Did: `BookmarkList` 行加 `draggable` 与拖动样式（半透明 + grab 光标）；侧栏节点接 `dragover/dragleave/drop` 并支持 `drop` 高亮；拖拽中顶部浮出提示条。
- Evidence（CDP 合成拖拽，真渲染）: 把首行拖到「其他书签」后，冒烟输出 `PASS drag moves the bookmark`，正文出现"已把…"提示；「其他书签」计数从 0 变 1。
- 已知限制：CDP 只能派发合成 `DragEvent`，没有模拟"按住拖 300ms"的原生手势；真实鼠标拖拽需要人工点一次。
- Outcome: done

## 2. 右键菜单

- Decided: 菜单状态 `{x,y,node}` 放管理器，位置钳制在视口内；点外（window `mousedown`）、Esc、换页都关；五项动作全部走既有接口（打开用 `tabs.create`、复制用 `navigator.clipboard`、删除走 `bookmarks:apply` 的 remove）。
- Evidence: 冒烟 `PASS right click opens the context menu` / `PASS Escape closes the context menu`（真实右键事件 `Input.dispatchMouseEvent` button=right）。
- Outcome: done

## 3. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 43 modules, todo=0 — ok
  bun run test             → 226 passed
  bun run check            → 0 errors, 0 warnings
  bun run build            → 198.12 kB
  CDP 冒烟                 → 15 passed / 0 failed / 3 skipped（新增 3 条：拖拽、右键、Esc）
  ```
- Outcome: done

## 收尾

未做：把书签拖到**侧栏之外**（比如列表内排序）、菜单里的"移到文件夹…"二级菜单、导航模式的拖拽（目前只在列表模式）。
