# Caption: Batch 3 — 选择性导入向导

- Task: 执行 [docs/design/03-分批计划.md](../design/03-分批计划.md) 的 **Batch 3**：把已经存在但从未接线的 Netscape 解析器接到一个可审阅的导入向导上——选择文件 → 解析成草稿 → 逐条勾选（文件夹全选/半选）→ 冲突标注 → 经 `applyChanges()` 落库。对应场景 S11（导入中途取消不留半成品）。
- Criteria:
  1. `src/lib/import/draft.ts` 能把解析结果变成可勾选草稿：稳定 id、文件夹三态（全选/半选/未选）、按域名/时间窗批量勾选，全部纯函数。
  2. `plan.ts` 能把草稿里选中的书签变成 `Change[]`：保留原文件夹结构（新建文件夹用 `tempId`）、可切到指定目标文件夹、重复 URL 默认跳过。
  3. 冲突标注：与当前书签快照比对，区分"同文件夹已存在""其他文件夹已存在""标题不同"，每条可单独选择导入或跳过。
  4. 导入页在真实 Chrome 里可用：选文件 → 看到草稿与冲突 → 导入 → 书签树出现预期节点；取消时不留半成品。
  5. wiring 的 `todo` 从 1 降到 0（`netscape.ts` 被生产代码调用）。
  6. 终局门禁 `node scripts/wiring.mjs && bun run test && bun run check && bun run build` 四条 exit 0。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 分批表已由用户以「开始任务」批准（2026-12-05），本批是该表的第 3 批，未改范围。

## Plan

- [x] 1. `draft.ts`：解析树 → 草稿（稳定 id / 三态勾选 / 批量筛选） | 检查：`bun run test tests/import-draft.test.ts`
- [x] 2. `plan.ts`：草稿 → `Change[]`（保留结构 / 指定落点 / 跳过重复） | deps: 1 | 检查：`bun run test tests/import-plan.test.ts`
- [x] 3. 冲突标注：与当前快照比对（同夹/异夹/标题不同） | deps: 1 | 检查：`bun run test tests/import-conflicts.test.ts`
- [x] 4. 导入页：选文件 → 草稿 → 导入，经 `bookmarks:apply` 落库 | deps: 2,3 | 检查：`bun run build` 产出 `import.html`
- [x] 5. 接线：wiring `todo` 1 → 0 | deps: 4 | 检查：`node scripts/wiring.mjs` 报 `todo=0` 且 exit 0
- [x] 6. 真实 Chrome 验证：导入一份真实 `bookmarks.html`，核对书签树 | deps: 4 | 检查：CDP 驱动页面，记录导入前后计数与节点
- [x] 7. 终局门禁 | deps: 5,6 | 检查：四条命令全 exit 0

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 全部条目共享 `src/lib/import/` 与 `package.json`，路径不相交条件不成立，**不分派** | — |
## 1. draft.ts — 可勾选草稿

- Saw: 解析器输出的是纯结构（`ParsedNode`），没有 id、没有勾选态，直接渲染不了；三态文件夹复选框若用可变状态，很容易出现"改了子节点、父节点没更新"。
- Decided: 草稿是不可变树，所有修改返回新树（取消 = 丢掉新树，天然没有半成品）；文件夹不存自己的勾选态，由子树里的书签**推导**（all / some / none）；folder 的 `toggle` 语义是"非全选即全选"，避免半选状态点一下全灭的意外。
- Did: `src/lib/import/draft.ts`：buildDraft（路径式稳定 id `n0-1-2`）/ flattenDraft / folderState / setSelected / toggleSelected / selectWhere / byDomain / addedBetween / domainsOf / toEpochMs。
- Evidence: `bun run test tests/import-draft.test.ts` → 16 passed。首轮 3 条失败暴露了一个真 bug：`mapTree` 递归用的是**原始子节点**而不是 visitor 返回的新节点，导致文件夹批量勾选被静默丢弃——已修并在用例里覆盖（三态、半选点全选）。
- Outcome: done

## 2. plan.ts — 草稿 → Change[]

- Saw: 导入必须落到 `applyChanges()`，而它要的是 `Change[]`（新建文件夹用 `tempId` 引用父节点）；空文件夹若照搬会制造一堆空壳。
- Decided: 只导入选中的书签；`preserveStructure` 打开时按原结构重建文件夹，且**子树内没有选中书签的文件夹直接丢掉**；`index` 按每个父节点单独计数，不是全局序号。`skipped` 用"总数 − 已导入"算，因为被跳过的文件夹下面的书签根本不会被访问（首轮就踩了这个）。
- Did: `src/lib/import/plan.ts`（planImport → { changes, folders, bookmarks, skipped }）。
- Evidence: `bun run test tests/import-plan.test.ts` → 8 passed（扁平导入 / 保留结构 / 丢弃空文件夹 / 只导选中 / tempId 唯一 / 按父编号 / 全不选时零变更）。
- Outcome: done

## 3. conflicts.ts — 与现有书签比对

- Saw: 用户从别的浏览器导入时，最想知道的不是"有几条"，而是"哪几条我已经有了"。
- Decided: 判据三条、可解释：同 URL 且标题相同且最近文件夹标题相同 → `exists-same-folder`；标题相同但文件夹不同 → `exists-other-folder`；标题不同 → `title-differs`。默认**把重复项取消勾选**（导入第二份是例外，不是默认），但保留在列表里可手动勾回。比较用最近一层文件夹标题，明确写进注释——这是一个提示，不是权威判定。
- Did: `src/lib/import/conflicts.ts`：detectConflicts / deselectConflicts / summarizeConflicts。
- Evidence: `bun run test tests/import-conflicts.test.ts` → 8 passed。
- Outcome: done

## 4. 导入页

- Saw: 需要一个能"先看后写"的界面：解析结果、冲突标记、目标文件夹、结构开关，最后才落库。
- Decided: 独立入口 `import.html`（不塞进管理器，避免把两件事的风格耦合）；解析与勾选全在页面内存里，**只有点"导入"才发一条 `bookmarks:apply`** —— 取消就是把草稿丢掉，所以"取消不留半成品"是结构保证，不是 try/catch 保证。
- Did: `src/entrypoints/import/{index.html,main.ts,App.svelte,app.css}` + `src/components/ImportTree.svelte`。
- Evidence: `bun run build` 产出 `import.html`（92.52 kB 总包）。
- Outcome: done

## 5. 接线：wiring todo 1 → 0

- Saw: `netscape.ts` 从 Batch 0 起就是唯一 `todo`；导入页消费它之后，扫描器报 `todo=0` 但随即 **FAILED**——允许清单里还留着这条"已接线的债务"，这正是棘轮要抓的过期条目。
- Decided: 按规则把 `maxTodo` 降到 0 并清空 `todo`，而不是把新条目塞进允许清单凑数。
- Did: `scripts/wiring.allowlist.json` → `maxTodo: 0`、`todo: []`，注释里写明历史（1 → 0 的原因）。
- Evidence: `node scripts/wiring.mjs` → `wiring: 23 modules (7 entrypoints), todo=0 maxTodo=0 keep=0 / wiring: ok` exit 0。
- Outcome: done

## 6. 真实 Chrome 验证

- Saw: 单测只能证明纯函数；"导入"真正的风险在跨进程（页面 → service worker → bookmarks API）。
- Decided: 用临时 profile 预置 2 条书签（`Dev/WXT`、`其他书签/Example`），粘一份 4 条的 `bookmarks.html`（含同夹重复 WXT、异夹重复 Example、新书签 Deno 与 Svelte Docs），走 UI 而不是直接调 API。
- Did: CDP 驱动 `import.html`：粘贴 → 读状态 → 点"取消" → 重新粘贴 → 点"导入选中" → 回管理器核对。
- Evidence（现场输出）:
  - 解析后：`共 4 条书签 · 已选 2｜重复 2（同夹 1 · 异夹 1 · 标题不同 0），默认跳过`，徽标为 `["已存在·同夹","已存在·异夹"]`；
  - 取消后：`已取消，未写入任何书签。`；
  - 导入后：`已导入 2 条书签（1 个文件夹），跳过 2 条。`；
  - 管理器：`4 个书签｜书签栏/2｜Dev/2（Deno、Svelte Docs）｜Dev/1（WXT）｜其他书签/1（Example）`。
- 已知限制（写下来，不藏）：按名合并文件夹未实现——导入的 `Dev` 与已有的 `Dev` 并存成两个同名文件夹；设计里"可重命名冲突文件夹而非静默合并"尚未做。
- 未验证：`<input type="file">` 选文件路径没走（本次走的是"粘贴 HTML"这条同样在 UI 上的入口）；大文件（>5000 条）性能未测。
- Outcome: done

## 7. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → wiring: 23 modules (7 entrypoints), todo=0 maxTodo=0 keep=0 / ok   exit 0
  bun run test             → Test Files 9 passed (9) · Tests 95 passed (95)                     exit 0
  bun run check            → svelte-check found 0 errors and 0 warnings                        exit 0
  bun run build            → import.html / manager.html / popup.html · 92.52 kB                exit 0
  ```
- Outcome: done
