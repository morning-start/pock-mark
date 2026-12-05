# Caption: Batch 5b — 整理建议面板 + AI 设置

- Task: 把 Batch 5a 的内核接到人手里：管理器里的「整理建议」按钮 → 预览列表（勾选、从哪到哪、置信度）→ 应用；AI 服务地址与密钥的设置。落库仍然只走 `applyChanges()`。
- Criteria:
  1. `changesFor(preview, selected)` 只保留选中书签的移动，并丢弃因此变空的"新建文件夹"。
  2. 管理器有「整理建议」入口，点击（用户手势内）申请目标主机权限后请求建议；预览面板可逐条勾选，默认全选。
  3. 应用后书签真的移动，且**未选中的不移动**；取消则一个字节都不写。
  4. 设置页有 AI 配置（地址 / 密钥 / 模型），密钥只进 `storage.local`。
  5. 新文案全部走 i18n，两份语言包键一致；`grep` 无硬编码中文。
  6. 真实 Chrome + 本地假模型跑通"建议 → 取消 → 建议 → 勾掉一条 → 应用 → 核对树"。
  7. 终局门禁四条 exit 0。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 分批表 Batch 5 的后半，用户以「继续」指出推进。

## Plan

- [x] 1. `changesFor()`：按勾选过滤变更集 | 检查：`bun run test tests/agent-preview.test.ts`
- [x] 2. i18n：新增面板与 AI 设置的文案 | deps: 1 | 检查：`bun run test tests/i18n.test.ts`
- [x] 3. `SuggestionPanel.svelte` + 管理器入口（含主机权限申请） | deps: 2 | 检查：`bun run build`
- [x] 4. 设置页 AI 配置区 | deps: 2 | 检查：`bun run build`
- [x] 5. 真实 Chrome：建议 → 取消 → 勾选 → 应用 → 核对 | deps: 3,4 | 检查：CDP 现场输出
- [x] 6. 终局门禁 | deps: 5 | 检查：四条命令全 exit 0

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 共享 `src/lib/agent/`、语言包、两个入口，**不分派** | — |
## 1. changesFor()

- Saw: 预览里"新建文件夹 + 移动"是成对的；用户取消勾选某条后，只为它创建的文件夹会变成空壳。
- Decided: 先按勾选过滤 move，再由"仍被引用的 tempId"反推保留哪些 create；顺序固定 create 在前、move 在后（`applyChanges` 要求父先子后）。
- Evidence: `bun run test tests/agent-preview.test.ts` → 11 passed（含"取消唯一一条后该文件夹不再创建"）。
- Outcome: done

## 2. i18n 新键

- Evidence: 两份语言包同步新增 17 个键，`tests/i18n.test.ts` 的键一致性与占位符校验自动覆盖；`grep '[一-鿿]' src/entrypoints src/components` → 两个目录都是 0。
- Outcome: done

## 3. 面板 + 管理器入口

- Saw: 主机权限必须在用户手势里申请；而建议面板的勾选若用普通 `Set` 重新赋值，Svelte 不重渲染（构建时直接告警 `selected is updated, but is not declared with $state`）。
- Decided: 点击时先 `permissions.request` 目标 origin（不是 `<all_urls>`），再发 `agent:suggest`；勾选状态用 `SvelteSet` 并**原地增删**，不做整体替换。
- Evidence: 构建警告消失，`svelte-check` 0 errors。
- Outcome: done

## 4. 设置页 AI 配置

- Evidence: `settings.html` 新增「AI 整理」区（接口地址 / 密钥 / 模型 + 保存），`agentConfig` 只写 `storage.local`；`bun run build` 132.91 kB。
- Outcome: done

## 5. 真实 Chrome 端到端

- Evidence（现场输出，本地假模型 8790）:
  - 初始 `3 个书签｜书签栏/3`；
  - 点「整理建议」→ 面板 `已发送 3 条，共 3 条待整理`，三行分别为 `书签栏 → Dev / 书签栏 → Reading / 书签栏 → Dev`，各 80%；
  - 点「取消」→ 面板消失，书签树与之前**逐字一致**；
  - 再来一次，勾掉第二行 → 按钮变 `应用选中的 2 条`；
  - 点应用 → `已整理 2 条书签。`，树变成 `书签栏/2｜Dev/2（Svelte Docs、Deno）｜WXT Guide` 仍在书签栏——**Reading 文件夹没有创建**，因为唯一要用它的那条被取消了。
- 未验证：真实模型（需要用户自己的 key）；权限弹窗的"拒绝"分支（无头浏览器给不出对话框，本次用预置 `host_permissions` 绕过，与 Batch 4b 相同的记录）。
- Outcome: done

## 6. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 39 modules (9 entrypoints), todo=0 maxTodo=0 codes=11 agentCodes=8 — ok   exit 0
  bun run test             → Test Files 20 passed (20) · Tests 208 passed (208)                       exit 0
  bun run check            → svelte-check found 0 errors and 0 warnings                              exit 0
  bun run build            → 4 entrypoints · Total 132.91 kB                                        exit 0
  ```
- Outcome: done
