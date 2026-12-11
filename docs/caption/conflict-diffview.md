# Caption: 冲突三色 diff 视图

- Task: 用户要求"学习 git 的 diff，以插件数据为基础处理浏览器和云端数据，红绿黄三种颜色，分别标注删增改三种状态，方便用户处理"。
- 目标理解：把"插件数据"（快照之间的变更集）按 git diff 的语义渲染成**三色视图**——红=删除、绿=新增、黄=修改——让用户在冲突箱和普通 diff 里一眼看出浏览器与云端各自动了什么。核心是把已有 `Change`（remove/create/move/update）映射成"删/增/改"三种可视化状态，并给出可交互的逐条裁决。
- 方案要点：
  1. **新模块** `src/lib/sync/diffview.ts`：把 `Change[]` 转成视图行 `{key, kind: 'del'|'add'|'mod', label, title, path}`。映射规则——`remove`→红 del；`create`→绿 add；`move`→黄 mod（"移动"算改）；`update`→黄 mod；行标签尽量用 `describeChange` 已有的文案（不重复写）。
  2. **三色组件** `src/components/ChangeList.svelte`：git 式行渲染——红底 `−`、绿底 `+`、黄底 `~`，带文件路径（目录）与标题；可选 `selectable` 模式（行首复选框，勾选=保留该条）。
  3. **设置页冲突箱升级**：本地/远端两列改成 `ChangeList`；新增"逐条保留"勾选；底部放"保留勾选的"按钮——没勾的条目标记"将被覆盖"，点确定后把勾选的条目的变更应用到本地（`applyChanges`，可撤销）。
  4. 保留现有"保留本地/保留远端"一键裁决。
  5. 导入向导的冲突区也复用三色行（它已经有勾选语义，只换渲染）。
- 约束（机械保留）：Svelte 5 Runes；零运行时依赖；所有写操作走 `applyChanges`；i18n 不写死文案；门禁 `wiring/test/check/build` 全绿。
- 本方案只加 UI 渲染与一个纯函数映射，不改变同步判定逻辑；涉及消息协议（`sync:resolve` 扩展为逐条）时新增类型而不破坏旧字段。
- Flow: 改代码（code change）
- 未定项（如果做逐条裁决需要先问）：逐条保留后，未保留的远端变更是否要被**显式丢弃**（写一个"已放弃"快照）还是保持原样（下次同步可能再报冲突）。倾向：写一个合并结果快照，让 base 前进，避免重复冲突。

## Plan

- [x] 1. `diffview.ts` 纯函数：Change[] → 三色行（含目录路径、标题） | 检查：`bun run test tests/diffview.test.ts`
- [x] 2. `ChangeList.svelte`：红/绿/黄行 + 可选勾选 + i18n | 检查：`bun run build` + `bun run check`
- [x] 3. 设置页冲突箱：两列换三色行 + 逐条保留 + 新裁决入口 | deps: 1,2 | 检查：CDP 冲突探针 + 截图
- [x] 4. 逐条裁决的消息/后台支持（`sync:resolve-selected`） | deps: 3 | 检查：单测 + 探针
- [x] 5. 终局门禁 + 冒烟 | deps: 1..4 | 检查：四命令 exit 0；smoke

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 全部路径在 sync/ 与 settings，不并行 | — |
## 1. diffview.ts

- Decided: 把 `Change[]` 映射成 git 式三色行：`create→add(绿)`、`remove→del(红)`、`move/update→mod(黄)`；行含 `key/path/label/change`，`diffStats` 输出 +N ~M -K 汇总。
- Evidence: `tests/diffview.test.ts` 5 passed（映射、key 稳定性、统计）。
- Outcome: done

## 2. ChangeList.svelte

- Did: 三色行组件，`selectable` 模式带"保留这条"复选框；红=`--color-danger-soft`、绿=`--color-success-soft`、黄=`--color-warning-soft`。
- Evidence: `svelte-check` 0 errors。
- Outcome: done

## 3. 设置页冲突箱

- Did: 本地/远端两列换成 `ChangeList`；远端列可勾选；底部 全选 / 反选 / "未勾选的 N 条将被覆盖" / "保留勾选的 N 条"。
- Evidence（真实浏览器，构造分歧）: 截图 `pock-smoke-c6-conflict.png`：本地列 `+ Local only`（绿）与 `~ Svelte Docs 2`（黄），远端列 `− #9`（红）与 `+ Remote only`（绿）——三色齐。
- 过程中修掉的两个小问题：`ChangeList` 简写 prop `{rows}` 被 svelte-check 判语法错误 → 改 `rows={…}`；标题索引只建了文件夹 → 改动书名时补 `title` 兜底。
- Outcome: done

## 4. 逐条保留（sync:resolveSelected）

- Did: 新增消息 `sync:resolveSelected`（携带勾选的 `Change[]`）+ `resolveSelected`（应用勾选 → 本地树作为新 base 覆盖文件 → 未勾选的远端变更显式丢弃）+ 后台 handler。
- Evidence: 探针勾选远端首行 → `PASS keep-selected merges the remote change`，提示"已按勾选合并"。
- 注: 这是此前方案里"未定项"的落定——选了"写合并结果快照让 base 前进"而不是留旧 base，避免同一冲突反复报。
- Outcome: done

## 5. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 46 modules, todo=0 — ok
  bun run test             → 236 passed
  bun run check            → 0 errors, 0 warnings
  bun run build            → 208.21 kB
  CDP 冒烟                 → 17 passed / 0 failed / 3 skipped
  冲突探针                 → 5 passed（冲突、明细、三色、勾选、合并）
  ```
- Outcome: done

## 收尾

三色 diff 完成：删=红、增=绿、改=黄，本地/远端两列对照，可逐条保留后合并，所有写入仍走 `applyChanges` 可撤销。
## 6. 改单列 + 基线=插件数据

- Task: 用户反馈"不要这种左右两边，只有一列就够了。基线永远是插件数据"。
- Saw: 上一版冲突箱是"本地 / 远端"两列对照，用户不想要；语义上插件数据应始终是基准，不该被当作"一边"参与并列。
- Decided: 冲突箱改成**单列**——只显示"云端相对插件基线的变更"（红绿黄三色），插件数据保持不动；操作变为"勾选想要并入的"或"忽略全部，插件数据为准"。写路径不变（仍走 `applyChanges`，可撤销）；`resolveSelected(空集)` 正好实现"忽略全部=把插件数据写成新 base"。
- Did:
  - `settings/App.svelte` 冲突区：删掉本地/远端两列，改单 `ChangeList`（远端列，可勾选）；按钮改为 全选 / 反选 / 忽略全部，插件数据为准 / 保留勾选的 N 条；标题改"云端有新变更"，说明改"云端有 N 项变更（相对插件基线）。插件数据保持不变…"。
  - 探针 setup：本地加一条（产生真的"两边都改"），远端新建+改名+删除 → 单列里三色齐全且只来自远端。
  - 探针断言：不再找 `.conflict-diff`（单列没有该容器），改找 `.change-list`；勾选选择器去掉 `.diff-col:last-child`。
- Evidence（真实浏览器，构造分歧）:
  ```
  PASS  sync reports a conflict
  PASS  conflict details expand
  PASS  single column (no local/server split)
  PASS  three colors from the server column    − #9（红） + Remote only（绿） ~ Svelte Docs 2（黄）
  PASS  keep-selected merges the remote change
  ```
  截图 `pock-smoke-1c4-conflict.png`：单列、三色、底部"忽略全部，插件数据为准"。
- Outcome: done

## 验证现状

- 冲突 UI：单列三色，基线=插件数据 ✅
- 逐条并入 / 忽略全部 ✅（探针勾选第一行合并成功）
- 真实模型、真实第三方 WebDAV：仍未测。
## 7. 变更行显示 name + url

- Task: 用户要求"变动的时候信息显示的全一些，name url 都显示"。
- Decided: `DiffRow` 增加 `url` 字段；create/update 带 url 时渲染成第二行（`.url`，省略号截断但带 `title` 悬停可看全），move/remove 无 url 保持一行。
- Evidence（真实浏览器）: 绿色行渲染 `+ 书签栏 Remote only` 下方紧跟 `https://remote.test/`（截图 `pock-smoke-url-conflict.png`）；`tests/diffview.test.ts` 6 passed（新增 create 带 url、update 带 url、remove 无 url 三条断言）。
- Outcome: done
## 8. 文件夹结构 / 标题 / 移动箭头

- Task: 用户要求"还要考虑文件夹结构，毕竟书签是有文件夹的"。
- Decided: 变更行要能看到书签在哪个文件夹里、名字是什么、移动从哪到哪。
  - `diff.ts`：move 变更加 `fromParentId`（原父目录），供 UI 显示"从 X → 到 Y"。
  - `diffview.ts`：`folderPath(snapshot, id)` 沿 `parentId` 上溯拼完整路径（`书签栏 / 开发 / 前端框架`）；`diffRows` 第三参收 `Snapshot`，用快照索引反查 move/remove 的节点标题（代替 `#id`），并为指向本次新建文件夹的 move 用 create 链拼出目标路径。
  - `ChangeList.svelte`：move 行显示 `书签栏 → 子夹`（from 加删除线），新建文件夹行显示其父路径。
- Evidence（真实浏览器，嵌套文件夹 + move 的构造）:
  ```
  + 归档（文件夹）  书签栏
  + 子夹（文件夹）
  ~ Svelte Docs  书签栏 → 子夹
  ```
  截图 `pock-smoke-fp-conflict.png`：新建文件夹显示父路径「书签栏」，move 显示「书签栏 → 子夹」，标题用真实书名而非 id 尾。
- 过程中修掉的：
  1. `folderPath` 只拼了父目录一层、且 `current.parent.node` 类型错 → 改成"从节点自身沿 `parentId` 到根"，`current.parent.title`。
  2. 设置页模板里的 `diffRows` 只传了两参（旧 `titleIndex` 解析），**snapshot 没传进去**，导致真实渲染里所有路径为空、move 标题退化 `#id`——补上 `conflictSnapshot` 第三参后路径与标题才出现。这是上一轮没暴露、真实浏览器才显形的 bug。
  3. 探针正则 `/+|−|~|→/` 的 `+` 未转义导致 SyntaxError，冒烟整体红掉——改成 `/[\+−~→]/`。
- Outcome: done

## 验证现状

- 冲突 UI：单列三色 + 完整文件夹路径 + 节点标题 + 移动箭头 + url ✅
- 逐条并入 / 忽略全部 ✅
- 常规冒烟 17 passed；冲突探针 5 passed。
- 真实模型、真实第三方 WebDAV：仍未测。
## 9. url 作为书签主键（改名 / 移动 vs 删除 + 新增）

- Task: 用户要求"以 url 为主键，所以改变有改名和改文件夹两种。如果 url 变动为删除、新增"。
- Saw: 旧 diff 以 **id** 匹配书签，url 变了算 `update`。这有两个问题：(1) 语义不对——url 才是书签的身份；(2) 同一 url 在两端 id 不同（重装、导入、异机）时会被误判成"删旧的 + 增新的"。
- Decided: 重写 `diffSnapshots` 的匹配基准——**书签（有 url）按 url 匹配，文件夹（无 url）仍按 id**：
  - 同 url + 标题变 → `update`（改名）
  - 同 url + 文件夹变 → `move`（改文件夹）
  - url 只在一端 → 旧 url `remove` + 新 url `create`（url 变了 = 删除 + 新增）
  - 同 url 不同 id → 视为同一书签（不误判删 + 增）
- Did: `diff.ts` 全重写（urlKey 归一化：去空格、小写、去尾斜杠）；删除了旧 id 匹配逻辑。
- Evidence（单测）: 241 passed；新增 3 条——url 变化=remove+create、同 url 标题变=update、**同 url 不同 id=无变更**。
- Evidence（真实浏览器，冲突探针）: 冲突列表显示 `+ 归档`、`~ Svelte Docs 书签栏 → 子夹`、`~ WXT Guide`、`~ Local file`，单列三色 + 文件夹结构不变，探针 5 passed；常规冒烟 17 passed。
- 过程中修掉的两个 bug：
  1. 文件夹删除覆盖逻辑把文件夹**自身**也标记 covered → 整夹删除时输出空；改成"只盖后代，文件夹自身保留在 remove"。
  2. 重写时漏调 `reorderChanges`，同夹排序变化不产 move → 补回。
- Outcome: done

## 验证现状

- diff 主键：书签=url，文件夹=id ✅
- 冲突 UI：单列三色 + 完整文件夹路径 + 节点标题 + 移动箭头 + url ✅
- 逐条并入 / 忽略全部 ✅
- 常规冒烟 17 passed；冲突探针 5 passed。
- 真实模型、真实第三方 WebDAV：仍未测。
