# Caption: 书签数据层（快照 / diff / applyChanges / 撤销）

- Task: 在 `src/lib/bookmarks/` 建立可复用的书签数据层——把浏览器书签树转成快照、对两份快照做 diff、把变更集经单一入口落库并留下可撤销的日志。它是 WebDAV 同步（远端快照 → 本地）、Agent 整理（建议 → 落库）、选择性导入（选定子树 → 导入）三条线共同的地基。
- Criteria:
  1. `src/lib/bookmarks/types.ts` 定义快照节点、变更、变更集、日志条目四组类型，且不依赖 `chrome.*`。
  2. `snapshot.ts` 能把 `BookmarkTreeNode[]` 转成纯数据快照并统计节点数，测试证明 Chrome / Firefox 两种根结构都能处理。
  3. `diff.ts` 输入两份快照，输出只含必要操作的变更集：新增、删除、移动、重命名；相同输入产生空变更集。
  4. `actions.ts` 的 `applyChanges()` 是唯一写入口：通过注入的 `BookmarkApi` 落库，返回日志条目；中途失败时回滚已执行部分，不留半成品。
  5. `undo()` 能由日志条目反演（含被删除子树的恢复），且对「新建后再删除」这类顺序敏感场景不误伤。
  6. 上述能力全部有 Vitest 单测，且 `bun run test`、`bun run check`、`bun run build` 三条命令退出码为 0。
- Gate: `bun run test; bun run check; bun run build`（三条均 exit 0，并记录测试条数与构建产物大小）
- Flow: 改代码（code change）
- Approved: 待批准（见第 1 条记录）

## Plan

- [ ] 1. `types.ts` + `snapshot.ts`：书签树 ↔ 纯数据快照，含根结构差异处理 | 检查：`bun run test tests/bookmarks-snapshot.test.ts` 通过
- [ ] 2. `diff.ts`：两份快照 → 最小变更集（create / remove / move / rename） | deps: 1 | 检查：`bun run test tests/bookmarks-diff.test.ts` 通过
- [ ] 3. `actions.ts`：注入式 `BookmarkApi` + `applyChanges()` 唯一写入口 + 失败回滚 | deps: 1,2 | 检查：`bun run test tests/bookmarks-actions.test.ts` 通过
- [ ] 4. `undo()`：由日志条目反演，覆盖删除子树恢复与顺序敏感场景 | deps: 3 | 检查：`bun run test tests/bookmarks-undo.test.ts` 通过
- [ ] 5. 全量 gate：三条命令全绿，产物大小与用例数写回记录 | deps: 1,2,3,4 | 检查：`bun run test; bun run check; bun run build` 全部 exit 0

## Dispatch

（本计划的所有条目都落在 `src/lib/bookmarks/` 同一目录且共享 `types.ts`，不满足「互不相交路径」，因此不分派子代理，由主代理逐条执行。）
