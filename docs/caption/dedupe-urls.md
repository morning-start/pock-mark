# Caption: 重复 URL 的清理能力

- Task: 用户要求"自动处理一下，提供一个能够处理重复 URL 的能力"。库以 URL 为身份（D1），同一 URL 出现两次就是"同一本书签进了两次"——需要能扫出来、能一键清理、且可撤销。
- Criteria:
  1. 能扫描出同一 URL 的多份副本（按归一化 URL 分组，带所在文件夹路径）。
  2. 一键清理：每组保留第一条，其余删除；走 `applyChanges`，因此可撤销。
  3. UI 先给"发现 N 组 / 多余 M 条"的清单再确认，不静默删。
  4. 门禁全绿；CDP 冒烟覆盖"造重复 → 扫描 → 清理 → 计数回落"。
- Gate: `bun run check; bun run test; bun run build; node scripts/cdp-smoke.mjs`
- Flow: 改代码
- Approved: 用户直接要求。

## Plan

- [x] 1. `dedupe.ts`：`findDuplicateGroups` + `planDedupe`（纯函数） | 检查：`bun run test tests/library-dedupe.test.ts`
- [x] 2. 消息 `library:duplicates` / `library:dedupe` + 后台接线（撤销栈） | deps: 1 | 检查：check/build
- [x] 3. 管理器「清理重复」对话框 + i18n | deps: 2 | 检查：冒烟
- [x] 4. 门禁与冒烟 | deps: 1,2,3 | 检查：26 passed

## 1. 纯函数

- Decided: 分组用 `normalizeUrl`（去空格/小写/去尾斜杠），所以 `https://a.test/`、`HTTPS://A.test` 与 `https://a.test` 是同一组；保留策略是**树序第一条**——稳定、可解释、和导入边界的"已存在就跳过"一致。
- Evidence: `tests/library-dedupe.test.ts` 5 passed（分组、路径、干净树、计划、空计划）。
- Outcome: done

## 2. 后台

- Did: `library:duplicates` 返回 `{ groups, total }`；`library:dedupe` 计算计划 → `applyChanges(api, removes, { label: 'dedupe' })` → 推撤销栈 → 返回 `{ removed, groups }`。
- Outcome: done

## 3. UI

- Did: 工具栏「清理重复」→ 对话框列出前 6 组（×N、标题、URL、悬停看全文）+ 底部「删除 M 条重复」；没有重复时显示"没有重复的 URL。"。
- Evidence（真实浏览器，冒烟 dd3）:
  ```
  PASS  duplicate scan finds the repeated url
        — 发现 1 组重复，多余 2 条。保留每组的第一条，其余删除（可撤销）。 ×3 Svelte Docs
  PASS  dedupe removes exactly the extra copies
        — 3 个书签（造到 5 → 删 2 → 回到 3）
  SUMMARY dd3: 26 passed / 0 failed / 3 skipped
  ```
- 过程中修的：第一版用新 URL 造重复，清理后库里永久多一条，把后续"3 个书签"的断言全打歪；改成复制**已有**书签的 URL，清理后计数回到原值。
- Outcome: done

## 4. 门禁

- `bun run check` 0/0 · `bun run test` 270 passed · `bun run build` 236.41 kB · 冒烟 26 passed。
