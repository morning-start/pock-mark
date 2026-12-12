# Caption: 导航模式的列宽与标题截断

- Task: 用户截图反馈"修复 UI"——导航模式在 1761px 窗口下挤成 4 个窄列，书签标题在右边缘被硬切（如 `Settings · Personal access tokens (Mornings`），文件夹路径也挤出列外。
- Criteria:
  1. 宽窗口下不再出现"6 个窄列"；列宽下限能容纳一条真实标题。
  2. 标题不再被硬切：要么完整、要么以省略/两行展示，不出现半个单词。
  3. 文件夹路径标题超长时省略，并有 `title` 悬停全文。
  4. 门禁全绿，冒烟不退化。
- Gate: `bun run check; bun run build; node scripts/cdp-smoke.mjs`
- Flow: 改代码
- Approved: 用户以"修复UI"直接要求。

## Plan

- [x] 1. 列宽与容器上限（minmax 320px + max-width 1360 + 居中） | 检查：1761px 截图 3 列
- [x] 2. 标题两行截断（line-clamp）+ 路径省略与 title | deps: 1 | 检查：截图标题完整
- [x] 3. 门禁 + 冒烟 | deps: 1,2 | 检查：24 passed

## 1. 列宽

- Saw: `grid-template-columns: repeat(auto-fill, minmax(230px, 1fr))` 在 1739px 内容宽下算出 6 列 × 230px，标题必然被切。
- Decided: 下限提到 320px、整个网格 `max-width: 1360px` 居中——**宁可少几列，也不要窄列**。
- Evidence（1761×1130 真实截图，种子 6 个文件夹 39 条）: 列数从 4~6 降到 3，单列约 440px。
- Outcome: done

## 2. 标题与路径

- Saw: `.title` 只有单行省略，长标题表现成"右边缘硬切"；`h3` 没有 `min-width:0`，长路径把 header 撑出列外。
- Decided: 标题改两行 clamp（浏览场景里两行比一行截断更有用）；header 的 `h3` 加 `flex:1; min-width:0` + 省略 + `title` 悬停；`.title` 补 `flex:1; min-width:0` 让 flex 收缩生效。
- Evidence: 截图里 `示例书签 代码仓库 1 — 一个比较长的标题用来验证截断` 完整两行显示，不再半词截断。
- Outcome: done

## 3. 门禁

- Evidence: `bun run check` 0 errors 0 warnings（补了标准 `line-clamp` 消除兼容警告）；`bun run build` 231.23 kB；冒烟 24 passed / 0 failed / 3 skipped（`--window 1761x1130` 复跑同样通过）。
- Outcome: done

## 备注

冒烟脚本新增 `--window WxH`（默认 1100x1000）与 `--demo yes`（种 39 条示例数据并截导航模式），用于复现宽窗口与真实密度；不是产品代码。
