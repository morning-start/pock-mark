# Caption: Batch 5a — Agent 内核（方案 / 校验 / 预览）

- Task: 分批表 Batch 5 的前半：做"AI 整理建议"里最容易出错、也最不该靠手感验的部分——**发给模型什么**、**怎么拒绝脏返回**、**建议如何变成给人看的预览**。网络客户端一并落地（但不含界面，界面属 5b）。
- 边界决定（AGENTS §5）：默认**只发标题 + URL**，不发文件夹路径、不发正文、不发访问时间；未确认前不落库（§9 第 7 条）。本轮不加"追加文件夹路径"的开关——文档写的是默认只发标题+URL，等真有需求再加。
- Criteria:
  1. `prompt.ts` 只序列化 title 与 url；测试断言固定输入下 prompt 里出现且仅出现这两类字段，不出现父文件夹名等其它快照字段。
  2. `schema.ts` 严格校验模型返回：非 JSON、缺字段、URL 非法、confidence 越界、多余结构一律拒绝，并给出可读原因；容忍 `\`\`\`json` 代码围栏（常见产物）。
  3. `preview.ts` 把建议变成本地预览：每条给出"从哪到哪"、置信度、是否新建文件夹；生成的 `Change[]` 用 `tempId` 引用新文件夹，可直接交给 `applyChanges()`。
  4. `client.ts` 用 fetch 调 OpenAI 兼容接口，超时/401/429/5xx/断网各自映射到封闭错误码；错误码目录受 wiring 交叉校验保护。
  5. 全部纯逻辑单测绿；终局门禁四条 exit 0。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 用户以「开始任务」批准的分批表 Batch 5，用户本轮以「继续」确认推进。

## Plan

- [x] 1. `agent/errors.ts`：Agent 错误码封闭集（并接入 wiring 交叉校验） | 检查：`bun run test tests/agent-schema.test.ts` + wiring
- [x] 2. `agent/prompt.ts`：只发标题+URL、分块 | deps: 1 | 检查：`bun run test tests/agent-prompt.test.ts`
- [x] 3. `agent/schema.ts`：脏返回全拒 | deps: 1 | 检查：`bun run test tests/agent-schema.test.ts`
- [x] 4. `agent/preview.ts`：建议 → 预览 + `Change[]` | deps: 3 | 检查：`bun run test tests/agent-preview.test.ts`
- [x] 5. `agent/client.ts` + 后台 `agent:suggest` 消息 | deps: 2,3,4 | 检查：`bun run test tests/agent-client.test.ts`；wiring exit 0
- [x] 6. 终局门禁 | deps: 5 | 检查：四条命令全 exit 0

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 共享 `src/lib/agent/` 与 `scripts/wiring.mjs`，**不分派** | — |
## 1. agent/errors.ts

- Saw: 模型侧的失败（401 / 429 / 超时 / 脏 JSON）与同步侧完全不是一回事，混用一套码会让人看不出该改哪里。
- Decided: 独立目录 8 个码；同时把 `scripts/wiring.mjs` 的交叉校验从"只查 SyncError"泛化成"按目录清单逐个查"，现在 `codes=11 agentCodes=8` 都在门禁里。
- Evidence: `node scripts/wiring.mjs` → `todo=0 codes=11 agentCodes=8 / ok`；注入 `new AgentError('MADE_UP_AGENT_CODE')` → `FAILED` exit 1（`unregistered MADE_UP_AGENT_CODE at src/lib/agent/schema.ts (AgentError)`），还原后 exit 0。
- Outcome: done

## 2. prompt.ts — 只发标题与 URL

- Saw: 一旦把快照整个塞给模型，父文件夹、`dateAdded`、内部 id 全都跟着走；这不是"顺手"，是数据外泄。
- Decided: `projectBookmarks` 是唯一出口，只保留 `{id,title,url}`；`buildUserPrompt` 序列化的就是这个投影；每批上限 40 条（`chunk`）。
- Evidence: `bun run test tests/agent-prompt.test.ts` → 12 passed，其中"固定输入下每条只剩 id/title/url 三个键""prompt 里不出现 parentId/children/dateAdded"。
- Outcome: done

## 3. schema.ts — 脏返回全拒

- Saw: AGENTS §6 明写"模型返回脏 JSON 必须被拒"。首轮实现里我用 `'reason' in checked` 区分成功/失败，而合法结果本身就有 `reason` 字段——**所有合法建议都被当成失败丢掉了**，4 条用例当场变红。
- Decided: 改成显式的 `{ok:true|false}` 判别；容忍一层 `\`\`\`json` 围栏（常见产物），但缺字段、置信度越界、含路径分隔符的文件夹名、非对象条目一律进 `rejected` 并带原因；`restrictToSent` 再丢一次"模型自己编的 id"。
- Evidence: `bun run test tests/agent-schema.test.ts` → 12 passed。
- Outcome: done

## 4. preview.ts — 建议 → 预览 + Change[]

- Saw: 未经确认不能落库（§9 第 7 条），但"确认"需要具体到"从哪个文件夹移到哪个文件夹"。
- Decided: 每条给出 currentFolder / targetFolder / confidence / reason / action（move | new-folder | keep）；新文件夹用 `agent:folder:<名字>` 的 tempId 建一次，后续 move 引用它；已在目标文件夹的标 `keep`，不产生变更。
- Evidence: `bun run test tests/agent-preview.test.ts` → 6 passed。
- Outcome: done

## 5. client.ts + 后台 agent:suggest

- Evidence: `bun run test tests/agent-client.test.ts` → 10 passed（401→INVALID_KEY、429→RATE_LIMITED、5xx→SERVER_ERROR、abort→TIMEOUT、断网→UNREACHABLE、空补全→INVALID_RESPONSE、缺密钥时不发请求）。
- Evidence（**真机端到端**）：本地起 `scripts/dev-llm-server.mjs`（OpenAI 兼容假端点，端口 8790），扩展页面里 `chrome.runtime.sendMessage({type:'agent:suggest'})`：
  - 返回 `ok:true`，3 条书签 → 3 条建议（`Dev` ×2、`Reading` ×1），`newFolders:["Dev","Reading"]`，`changes` 里先 `create tempId:"agent:folder:dev"` 再 `move id:"5"` 指向同一个 tempId；
  - 清掉 `agentConfig` 再调 → `{"ok":false,"error":"NOT_CONFIGURED"}`（没有发请求，也没有静默失败）。
- Outcome: done

## 6. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 38 modules (9 entrypoints), todo=0 maxTodo=0 codes=11 agentCodes=8 — ok   exit 0
  bun run test             → Test Files 20 passed (20) · Tests 203 passed (203)                       exit 0
  bun run check            → svelte-check found 0 errors and 0 warnings                              exit 0
  bun run build            → background.js 22.56 kB · Total 124.20 kB                                exit 0
  ```
- Outcome: done

## 收尾

Batch 5 的**内核**完成。未做（5b）：管理器的"整理建议"面板（预览列表 + 勾选 + 应用）、AI 设置的界面与密钥存储、真实模型（DeepSeek/OpenAI）连通性验证。
