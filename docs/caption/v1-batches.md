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
- [ ] 2. Batch 1a：`types.ts` + `snapshot.ts`（书签树 ↔ 纯数据快照） | deps: 1 | 检查：`bun run test tests/bookmarks-snapshot.test.ts`
- [ ] 3. Batch 1b：`diff.ts`（两份快照 → 最小变更集） | deps: 2 | 检查：`bun run test tests/bookmarks-diff.test.ts`
- [ ] 4. Batch 1c：`actions.ts`（注入式 API + `applyChanges()` 唯一写入口 + 失败回滚） | deps: 2,3 | 检查：`bun run test tests/bookmarks-actions.test.ts`
- [ ] 5. Batch 1d：`undo.ts`（由日志反演，含被删子树恢复） | deps: 4 | 检查：`bun run test tests/bookmarks-undo.test.ts`
- [ ] 6. Batch 2：管理器入口 + 列表视图 + 搜索 + 打开/选择分离 | deps: 5 | 检查：`bun run build` 产出 `manager.html`；纯逻辑单测绿
- [ ] 7. 终局门禁：四条命令全绿 + 真实入口走一遍（记录点击与之后的真实状态） | deps: 6 | 检查：`node scripts/wiring.mjs; bun run test; bun run check; bun run build` 全 exit 0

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
