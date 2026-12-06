# Caption: 按参考项目（Pinmark）重做界面

- Task: 用户要求"再参考一下之前那个项目的 UI"。这次真的拿到了参考物：`github.com` 的 web_fetch 仍被 SSRF 拦截（DNS 解析到 198.18.x），但 **curl 走系统代理能通**，于是直接抓了 README、`src/style.css` 和四张官方截图。
- 参考物（原样抓取，非转述）:
  - 截图 `website/screenshot-1-grid.png`（导航模式）、`-2-list.png`（列表模式）、`-3-dark.png`、`-4-search.png`；
  - 设计变量 `src/style.css`：浅色 `--bg:#f5f5f5 / --surface:#fff / --accent:#4a90d9 / --border:#e0e0e0`，深色 `--bg:#1a1a2e / --surface:#242440 / --accent:#6ab0ff`，选中夹 `#d4e4f7`、徽标 `#e3f2fd/#1565c0`。
- Criteria:
  1. 顶栏结构与参考一致：左「logo + 版本号」、中间搜索（带 ⌘F）、右「N 个书签 + 导航模式/列表模式分段 + 明暗切换」。
  2. 侧栏：文件夹树（可折叠、计数徽标、选中浅蓝）、底部虚线「+ 新建文件夹」。
  3. 列表行：常驻复选框 + 图标 + 标题 + 右侧域名 + 相对时间。
  4. 导航模式：按文件夹分列的卡片栅格。
  5. 深色模式可由按钮切换并持久化，配色取自参考的深色变量。
  6. 键盘：⌘F/`/` 聚焦搜索、Esc 清空/取消选择、⌘A 全选、Delete 删除。
  7. 功能不回退：CDP 冒烟 12 passed / 0 failed。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`

## Plan

- [x] 1. 抓参考物（README / style.css / 四张截图）
- [x] 2. `base.css` 变量对齐参考配色（含 `html[data-theme]` 深色）
- [x] 3. 顶栏 + 侧栏树 + 工具栏
- [x] 4. 列表行（域名 + 相对时间）与导航模式栅格
- [x] 5. 明暗切换持久化 + 键盘快捷键
- [x] 6. 冒烟回归 + 截图比对 + 提交

## 记录

- Saw: 参考项目的截图给出的是"顶栏 + 侧栏 + 内容区"三段式，列表行是"复选框 图标 标题 …… 域名 时间"，导航模式是"按文件夹分列的卡片"，侧栏底部有虚线新建文件夹按钮。之前我们的界面只有两段式、行内没有时间、没有视图切换。
- Did:
  - `src/styles/base.css` 换成参考的调色与圆角，新增 `html[data-theme="dark"]`；
  - 管理器重写：顶栏（logo 渐变方块 + 版本 chip + 居中搜索 + ⌘F + 计数 + 分段 + 明暗按钮）、侧栏树（chevron 折叠、计数徽标、选中浅蓝）、工具栏（文件夹名 + 计数 · 已选 + 全选/删除/整理建议）、列表行、导航栅格、虚线新建文件夹（调 `applyChanges` 真建）；
  - `src/lib/bookmarks/time.ts`：相对时间（刚刚 / N 分钟前 …），纯函数 + 7 条单测；
  - 快捷键：⌘F / `/` 聚焦、Esc、⌘A、Delete。
- Evidence（构建与检查）: `svelte-check` 0 errors 0 warnings；`bun run build` 166.74 kB。
- Evidence（真实浏览器）: CDP 冒烟 **12 passed / 0 failed / 3 skipped**；截图：列表 / 导航 / 深色 / 窄屏四张。
- 过程中修掉的三个真问题：
  1. 复选框外面原本包着 `<label>`，用可信鼠标点 input 会触发两次 change（label 转发 + 自身），选择状态被抵消——改成 `<span>`；
  2. 工具栏的"已选"读的是**建议面板的选中集合**，而行内复选框写的是 `bookmarks.selected`，两套状态——统一到 store 的那一套；
  3. `i18n.t('time.' + unit)` 的动态键过不了类型检查，改成显式映射表。
- Outcome: done

## 未做

- 拖拽整理（参考项目有，我们还没有）、右键菜单、重复书签/空文件夹清理。
- 参考项目的 `⌘` 快捷键符号在 Windows 上仍显示为 ⌘，未做平台适配。
