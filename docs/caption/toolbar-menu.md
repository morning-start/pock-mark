# Caption: 工具栏收口成「数据」菜单

- Task: 用户截图指出工具栏一排四个同权重按钮（导入书签 / 清理重复 / 导出到浏览器 / 导出到文件）"奇奇怪怪的"——数据搬家用一个"数据"菜单收口，别和编辑动作抢位置。
- Criteria: 四个入口仍可用；工具栏只剩「数据 ▾ / 整理建议」两个动作级按钮；菜单点外部关闭、Esc 关闭；冒烟不退化。
- Gate: `bun run check; bun run build; node scripts/cdp-smoke.mjs`
- Flow: 改代码
- Approved: 用户直接反馈。

## Plan

- [x] 1. 工具栏改成「数据 ▾」+ 下拉（导入/清理重复/导出到浏览器/导出到文件）
- [x] 2. 冒烟改为"先开菜单再点项"，并修复菜单被自身 mousedown 关掉的 bug
- [x] 3. 门禁与冒烟

## 1. 菜单

- Did: `dataOpen` + `.menu-wrap/.dropdown`；菜单项保留原有 disabled 条件（空库时清理/导出禁用）；导入项仍是链接。
- Outcome: done

## 2. 真 bug：菜单点不动

- Saw: 第一次冒烟 12 条失败，全是"点了没反应"。
- 根因: 全局 `mousedown` 关闭菜单时不区分目标，**在菜单内部按下就先关了菜单**，随后 click 落空。
- Did: 关闭条件改为 `!target.closest('.menu-wrap')`。
- Evidence: 修复前 18 passed / 12 failed → 修复后 **30 passed / 0 failed / 3 skipped**。
- Outcome: done

## 3. 门禁

- `check` 0/0 · `build` 246.39 kB · 冒烟 30 passed / 0 failed。
