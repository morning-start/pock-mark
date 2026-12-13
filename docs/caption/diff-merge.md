# Caption: 差异合并（勾选后落库）

- Task: 用户指出"之前说的 diff 合并现在完全没有了"。现状盘点：同步冲突箱有三色 diff（settings/冲突箱，`--conflict` 有回执）；
  但**浏览器导入是"全量照搬"**，看不到差异也不能挑——导入页只有勾选树，没有"库 vs 浏览器"的 diff 合并。
- Criteria:
  1. 浏览器导入前先出差异清单（新增书签/文件夹，已存在跳过），默认全选、可取消勾选。
  2. 勾掉的项连同其子项都不落库（父未选则子丢弃）。
  3. 空差异时给"没有新的书签"而不是空白面板。
  4. 单测覆盖筛选；门禁全绿。
- Gate: `bun run check; bun run test; bun run build; node scripts/cdp-smoke.mjs`
- Flow: 改代码
- Approved: 用户直接指出缺口。

## Plan

- [x] 1. `filterPlanChanges`（纯函数，父未选则子丢弃）+ 单测 | 检查：`bun run test tests/import-merge-filter.test.ts`
- [x] 2. `library:browserDiff` 消息 + 导入页差异面板（勾选 → 合并） | deps: 1 | 检查：冒烟
- [x] 3. 门禁与提交 | deps: 1,2 | 检查：四命令 exit 0

## 1. 筛选规则

- Decided: 父先子后的既有顺序让一次遍历就够——父的 tempId 不在 keep 里，其子项直接丢弃；书签只看自己是否被勾。
- Evidence: 4 passed（只留勾选的 / 文件夹没勾则子丢弃 / 文件夹勾了整棵保留 / 全不勾=空）。
- 死路：构造 keep 集合时写成 `new Set([folderId, arr.map(...)])` —— 少一个展开运算符，第二个元素是**数组**，
  于是只剩文件夹被保留、书签全被丢，测试红。改成 `new Set([folderId, ...arr])`。
- Outcome: done

## 2. 差异面板

- Did: `library:browserDiff` 返回 `planBrowserImport` 的 changes（+ 跳过数）；导入页"从当前浏览器导入"改为**先预览**
  （每行 + 标题 + 所属文件夹，默认全选），确认后 `filterPlanChanges` → `bookmarks:apply`，所以**可撤销**。
- Evidence: 冒烟 30 passed；导入页在"已存在全部"时仍给 `浏览器里没有新的书签可导入`（空差异的正确形态）。
- 未覆盖: **有差异时的面板形态**没有真机断言（冒烟跑的是"全部已存在"分支），这是下一轮该补的一条。
- Outcome: done

## 3. 门禁

- `check` 0/0（上一次 1 warning：`browserKeep` 未用 `$state` 声明，已修）· `test` 281 passed · `build` 250.91 kB · 冒烟 30 passed。
