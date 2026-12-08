# Caption: 按 ui-design 设计稿改代码

- Task: 用户要求"基于当前项目的代码和设计，按照 ui-design 改 UI"。`ui-design/` 里已有另一条线做的 6 屏原型、`tokens.css` 与 `rules.md`，本轮把设计稿的 token 与结构落进真实扩展。
- Criteria:
  1. `src/styles/base.css` 采用设计稿的 token（颜色/字号/间距/圆角/动效/外壳尺寸），并保留旧变量别名以免其它页面崩。
  2. 管理器：顶栏 52、工具栏 48、侧栏 232、列表行 40、底部状态条 28，与设计稿一致。
  3. 列表行：常驻浅复选框、站点标、标题 + 域名、右侧路径（路径来自 `PathBookmark`）、相对时间。
  4. 深色模式走 `[data-theme="dark"]`，与设计稿同一套色值。
  5. 门禁四条全绿、CDP 冒烟 12 passed。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`

## Plan

- [x] 1. 读设计稿（tokens.css / rules.md / 组件样例）
- [x] 2. base.css 落 token + 兼容别名
- [x] 3. 管理器外壳与列表行按稿重排
- [x] 4. 状态条并入窗口壳
- [x] 5. 截图比对 + 冒烟

## 记录

- Saw: 设计稿的度量写得很具体（topbar 52 / toolbar 48 / rail 232 / statusbar 28、行高 40、字号 12/13/15/17/22、圆角 4/6/8/12、主按钮实底 `#2c67a4` 以保证白字 5.2:1），而代码里还是上一轮的松散度量（顶栏 56、行 36、无状态条）。
- Decided: 只把"能一对一映射"的部分落地——token、外壳度量、列表行结构、状态条；设计稿里"设置页左分组导航 + 右表单"和"整理建议审阅台"属于结构重做，本轮不动，记为后续。
- Did:
  - `src/styles/base.css`：`--color-*`、`--text-*`、`--space-*`、`--radius-*`、`--dur-*`、`--topbar-h/--toolbar-h/--rail-w/--statusbar-h`，并把旧的 `--surface/--accent/...` 全部映射过去；
  - 管理器：顶栏（品牌方块 P + 版本 + 搜索 + 清空按钮 + `Ctrl F` + 主题 + 设置图标）、工具栏（标题 + 计数·已选 + 视图分段 + 全选/删除/整理建议）、侧栏（28px 行、计数无底、选中主色浅染）、列表行（40px、浅复选框、站点标、标题+域名、路径 132px、时间 64px）、状态条（就绪 / 计数）。
- Evidence（构建与检查）: `svelte-check` 0 errors 0 warnings；`bun run build` 172.32 kB；`bun run test` 225 passed。
- Evidence（真实浏览器）: 截图 manager / grid / dark / narrow 四张；CDP 冒烟 **12 passed / 0 failed / 3 skipped**。
- 过程中修掉的两处：
  1. 列表行按钮用了 `.main` 类名，与 app.css 里的全局 `.main`（主内容区，`flex-direction: column`）撞名，导致标题居中、URL 掉到行外——改名为 `.row-main`；
  2. 冒烟脚本的选择器仍是旧结构（`.item` / `button.row`），同步改成 `.row input.pick` / `button.row-main`。
- Outcome: done

## 未做（设计稿有、代码还没落）

- 设置页的"左分组导航 + 右表单"结构（现在是两张卡片）；
- 整理建议的"审阅台"双栏（左勾选 + 右 diff 预览）；
- 弹窗（popup）按设计稿补成收藏入口；
- 拖拽换文件夹、右键菜单、冲突明细展开。
