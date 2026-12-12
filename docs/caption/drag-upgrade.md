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

## 4. 长列表可用性：自动滚动、悬停展开、文件夹拖拽回执

- Saw: 上一轮留了两个手感缺口——拖到列表边缘不会滚、拖到折叠的文件夹上不会展开；文件夹拖拽也没有回执。
- Decided:
  - **自动滚动**：在 `window` 上听 `dragover`，用 `elementFromPoint` 找到指针下最近的可滚动祖先（`overflowY: auto|scroll` 且真的溢出），距上下边缘 72px 内每帧滚 16px。不绑定具体容器，侧栏与内容区都能滚。
  - **悬停展开**：拖到折叠的、可放置的、有子文件夹的目标上 550ms 自动展开；离开或松手取消计时。长距离拖拽不必先手动展开。
  - **文件夹回执**：新增 `--dragfolders` 探针（种「归档」「目标」两个文件夹，把归档拖进目标，再用 `bookmarks:snapshot` 校验 parentId）。
- Evidence:
  ```
  PASS  folder drags into another folder            — sent
  PASS  folder really moved in the library
        — {"parent":"lib-…-4zb87","targetId":"lib-…-4zb87","ok":true}
  ```
  探针里发现的一个真实坑：书签栏默认折叠，子文件夹根本不在 DOM 里，必须先点开才拖得到——这也说明"悬停展开"在真实使用里是必需的，不是锦上添花。
- Outcome: done

## 5. 三条"未验证"补成回执（--dragux）

- Decided: 用合成拖拽 + 定时器把三件事各写一条断言，不做截图（这三项是行为不是观感）。
- Evidence:
  ```
  PASS  hovering a collapsed folder expands it        — before=false after=true
  PASS  root containers are not draggable             — {"bar":false,"other":false}
  PASS  dragging near the edge scrolls the list       — {"scrolled":96,"cls":"tree"}
  ```
  自动滚动 96px = 6 次 dragover × 16px，与实现一致；滚动的容器是侧栏的 `.tree`（不是整页），说明"找最近的可滚动祖先"这条路走通了。
- 探针构造中的一个细节：要先点开"书签栏"的 chevron，子文件夹才在 DOM 里；否则按文字找不到目标——上一轮已经踩过一次。
- Outcome: done

## 未验证

- 只剩"真实鼠标手势"：CDP 只能派发合成 `DragEvent`，按住拖动 300ms 的原生手感需要人手动点一次。