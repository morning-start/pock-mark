# Caption: 同步断点（诚实的中断恢复）

- Task: 设计 07 的 Batch 11——同步中途被回收后，下一次同步不能信旧基线，也要让人看得见"上次中断了"。
- Criteria:
  1. 分不清"写没写进远端"时，**不信任 base**，走安全分支（相同→noop / 空库→采纳 / 否则冲突并列出真实条目）。
  2. 中断可被检测并在设置页显示；正常完成时不误报。
  3. 单测覆盖状态转换；门禁全绿。
- Gate: `bun run test; bun run check; bun run build; node scripts/cdp-smoke.mjs`
- Flow: 改代码

## Plan

- [x] 1. `prepareSync` / `markRunning`（sync.ts 纯函数）+ 单测 | 检查：3 passed
- [x] 2. background 在**网络前**落盘 running 标记，成功后清除并回传 recovered
- [x] 3. 设置页显示"上次同步中断，已重新同步：{action}"
- [x] 4. 全量门禁

## 1. 为什么"丢 base"是安全的

- Saw: `syncOnce` 只有在成功返回后才由调用方写回 nextState；SW 在写远端与写回之间被回收，就会出现"远端可能已变、base 还是旧的"。
- Decided: 这种时候**base 不可信**。`prepareSync` 检测到 `pending` 就把 `base` 置空——这正好复用 D-01 修好的"首次接触"分支：
  相同 → noop；本地空 → 采纳远端；两边都有内容 → 冲突箱给出**真实条目**（不是 0）。
  比"尽力猜"安全：宁可让用户看一次差异，也不静默用错基线覆盖远端。
- Evidence: `tests/sync-resume.test.ts` 3 passed（无 pending 信任 base / 有 pending 丢 base 并清标记 / markRunning 不动 base）。
- Outcome: done

## 2. 落盘时机

- Did: background `runSync` 在调用 `syncOnce` **之前**写 `{...state, pending:{at}}`；成功后写 nextState（去掉 pending）。
  失败时不写——pending 留在存储里，下一次自然被判为中断。
- Evidence: `bun run check` 0/0；冒烟 34 passed（正常路径不误报 recovered）。
- Outcome: done

## 3. 可见性

- Did: `SyncOutcome.recovered`；设置页把状态改成"上次同步中断，已重新同步：{action}"，其中 action 仍是原来那句（已上传/已拉取 N 项/已是最新）。
- Outcome: done

## 未验证

- **真实的 kill-SW 场景没有端到端回执**：单测覆盖了状态转换，但"同步进行中真的回收 worker 再触发"没有做（需要在真实服务上计时 + `chrome.runtime.reload` 或等待 30 秒空闲）。
- 中断发生在"已经 PUT 成功、但还没写回 base"这一毫秒窗口时，下一次会走首次接触分支给出冲突——语义安全，但**没有构造出来验证过**。

## 门禁

- `test` 288 passed · `check` 0/0 · `build` 252.22 kB · 冒烟 34 passed。
