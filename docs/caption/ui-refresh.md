# Caption: UI / 动效重做

- Task: 用户反馈界面"不太好"，要求参照参考项目（Pinmark）优化 UI 与动效。
- 前置说明：参考项目仓库 `github.com/makerjackie/pinmark` 本轮无法读取——本机对 github / raw.githubusercontent 的 DNS 被解析到保留地址（198.18.x），`web_fetch` 直接判 SSRF 拦截。因此没有抄它的具体像素，而是按"桌面级书签管理器"的通用做法重做：侧栏导航 + 列表 + 克制的动效。
- Criteria:
  1. 三个界面共用一套设计变量（颜色 / 圆角 / 阴影 / 动效时长），不再各写各的。
  2. 管理器：侧栏（全部 / 文件夹 + 计数）+ 主列表（图标、标题、域名、所属文件夹）+ 顶部搜索（`/` 聚焦、`Esc` 清空）。
  3. 动效：列表重排 `flip`、提示条与选择条 `fly`、面板 `fly`、消息 `fade`；`prefers-reduced-motion` 下全部关闭。
  4. 导入页：拖放区（拖拽高亮）、卡片化摘要、粘性操作条。
  5. 设置页：分区卡片 + 分段控件（间隔选择）替代下拉。
  6. 门禁四条全绿，且 CDP 冒烟仍是 12 passed / 0 failed / 3 skipped。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`

## Plan

- [x] 1. `src/styles/base.css`：共用 tokens（含深色与 reduced-motion）
- [x] 2. 管理器重做：侧栏 + 列表 + 搜索快捷键 + 动效
- [x] 3. 导入页重做：拖放区 + 摘要 chips + 粘性底栏
- [x] 4. 设置页重做：分区卡片 + 分段控件
- [x] 5. 冒烟与截图复核
- [x] 6. 门禁 + 提交

## 记录

- Saw: 旧界面是"把三件事分别做出来"的产物——三份 CSS 各写各的颜色与间距，管理器只有一个平铺列表，导入页是两个裸控件，设置页是一条到底的表单。
- Decided: 先立 tokens，再改结构，最后加动效；动效只用在"状态变化"上（列表重排、提示出现、面板展开），不做装饰性动画；所有时长走 `--fast/--base` 变量，`prefers-reduced-motion` 直接压到 1ms。
- Did:
  - `src/styles/base.css`（新）：颜色/圆角/阴影/动效变量、按钮与输入框基线、focus ring、深色模式、reduced-motion；
  - 管理器：侧栏（文件夹 + 计数）、主列表加"所属文件夹"路径、`/` 聚焦搜索 / `Esc` 清空、scope 标题行、选择条改悬浮胶囊；
  - 导入页：拖放区（`dragover` 高亮 + 真 `drop` 读文件）、chips 摘要、树卡片、底部粘性操作条；
  - 设置页：两张卡片（同步 / AI）、间隔改分段控件、状态改成内联 chip。
- Evidence（构建/检查）: `bun run check` → 0 errors, 0 warnings；`bun run build` → 156.73 kB；`bun run test` → 218 passed。
- Evidence（真实浏览器）: `node scripts/cdp-smoke.mjs --host-perm no` → **12 passed / 0 failed / 3 skipped**（与重做前一致，说明结构改了但行为没坏）；截图见 manager / import / settings 三张。
- 过程中修掉的两处：
  - 冒烟脚本里 `.row:not(.folder) input.check` 与新结构不匹配（行改成 `li.item`），已更新选择器；
  - 导入页的 textarea 被包进 `<label class="paste">` 后，冒烟脚本按 `.paste` 取元素取到的是 label，导致"粘贴不生效"的假失败——给 textarea 单独加了 `.paste-input`，并顺手把 `role="region"` 从 `<section>` 换到 `<div>` 以消除 a11y 警告。
- Outcome: done

## 未做

- 没有引入任何 UI 依赖（AGENTS §9 第 5 条），所有样式与动效都用原生 CSS + `svelte/transition`。
- 拖拽排序书签、列表虚拟滚动仍未做。
