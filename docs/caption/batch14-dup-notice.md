# Caption: Batch 14 · 导入后的重复提示（与 0.1 收尾）

- Task: 设计 07 里 Batch 14 还剩两块：导入完成后的重复提示、AI 配额可见。核对后第二块**已经存在**（审阅台 `agent.review.facts` = "本次发送 {sent} / {total} 条"），本批只做第一块。
- Criteria:
  1. 导入页打开时/导入完成后，若库里有重复 URL，给出提示与"清理重复"按钮。
  2. 清理走既有 `library:dedupe`（可撤销语义不变），完成后就地刷新提示。
  3. 真机回执 + 门禁全绿。
- Gate: `bun run check; bun run test; bun run build; node scripts/cdp-smoke.mjs`
- Flow: 改代码

## Plan

- [x] 1. 导入页挂重复扫描（onMount / 文件导入后 / 浏览器合并后）
- [x] 2. 横幅 + 就地清理
- [x] 3. 真机断言 + 全量门禁

## 1. 为什么放在导入页

- Decided: 重复**是导入制造的**，所以提示应该出现在制造它的地方，而不是让人回管理器自己找「清理重复」。
  管理器那条手动入口保留（有人就是想主动扫）。
- Did: `scanDuplicates()` 调 `library:duplicates`；`cleanDuplicates()` 调 `library:dedupe` 后重新扫描并刷新快照。
- Evidence:
  ```
  PASS  wizard surfaces duplicates after an import — 库里有 1 条重复 URL | 清理重复
  PASS  wizard can clean them in place          — 已清理 1 条重复
  SUMMARY: 36 passed / 0 failed / 3 skipped
  ```
- Outcome: done

## 2. AI 配额可见性（已有，未改）

- `SuggestionPanel` 第 53 行渲染 `agent.review.facts`，`{sent}/{total}`；实跑显示"本次发送 3 / 3 条"。
  当库超过 `MAX_BOOKMARKS_PER_REQUEST = 40` 时会显示 `40 / N`——**没有截断提示的额外文案**，但数字本身可见。
- 判定: 满足"配额可见"的最低要求；"为什么只发 40 条"的解释文案仍未做（记在未验证）。

## 未验证

- 导入页在**3000 条库**下的重复扫描耗时没量（一次 `findDuplicateGroups` 全树遍历，应在毫秒级）。
- `sent < total` 时的**解释文案**没有（只显示数字）。
