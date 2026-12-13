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
- 未覆盖 → **已补**：见第 4 节。
- Outcome: done

## 3. 门禁

- `check` 0/0（上一次 1 warning：`browserKeep` 未用 `$state` 声明，已修）· `test` 281 passed · `build` 250.91 kB · 冒烟 30 passed。
## 4. 有差异时的真机回执

- Did: 冒烟先 `chrome.bookmarks.create` 造一条浏览器独有书签（`Merge Probe`），再进导入页。
- Evidence:
  ```
  PASS  browser diff panel lists the new item   — … 与浏览器比较：勾选要合并的项 · 选中 1 / 1
  PASS  unchecking disables the merge           — true
  PASS  merge writes only the ticked item       — 已从浏览器导入 1 条，跳过 3 条已存在
  SUMMARY: 33 passed / 0 failed / 3 skipped
  ```
- 这条同时证明了"取消勾选 → 按钮禁用 → 不会偷偷写"这条否定断言。
- Outcome: done

## 5. 仍然不统一的地方

- 文件 → 库仍是**勾选树**（结构本身有价值，不换成扁平列表），但已改用同一套差异词汇：
  `差异：+ 新增 N · 已存在跳过 M`（`import.fileDiff`），与浏览器面板的"选中 X / Y · 跳过 Z"一致。
  Evidence: `PASS import shows the same diff vocabulary — 共 2 条书签 · 已选 2 | 差异：+ 新增 2 · 已存在跳过 0`。
- 文件导入的"标题变化"已单独成行：`差异：+ 新增 {add} · 已存在跳过 {skip} · 同名换标题 {renamed}`
  （`renamed` 直接取 `summary.titleDiffers`）。Evidence: 冒烟同一条断言改为命中"同名换标题"。
- 父子级联语义：**核对后发现文件导入本来就有**（`planImport` 只在"该文件夹下有被勾选的项"时才创建它，递归建父链），
  之前说"没对齐"是我的误判。缺的是**共有断言**——已补 `tests/import-plan-cascade.test.ts`（4 passed）：
  全不勾不留空壳 / 部分勾选保留文件夹 / 任意深度父先于子 / 扁平模式仍挂在目标夹下。
  其中 `assertParentsExist` 与浏览器侧的 `filterPlanChanges` 同一条不变量：**任何 create 的 parentId 必须是目标夹或先被创建过的 tempId**。
- 死路：测试夹具漏了 `parentId/depth/children` 三个必填字段，`bookmarksOf` 里 `node.children.length` 直接抛错，4 条全红。
- 仍未做：把文件导入换成可勾选的扁平 diff 列表。