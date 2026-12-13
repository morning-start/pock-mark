# Caption: 设置页"按键按不动、不能保存"

- Task: 用户报告冲突箱之外**其他按键也按不动**、无法保存。
- Saw: 设置页所有动作按钮共享 `disabled={busy !== null}`（`App.svelte:260-264`）。只要有一次 `sendMessage` 永不返回（MV3 在调用中途回收 worker 就会这样），`busy` 永远不释放 → **全页按钮一起变灰**，看起来像"点不动"。
- Decided: 给后台消息加超时护栏，而不是继续猜点哪个按钮。设置页 45s、管理器 45s（`agent:suggest` 120s，LLM 本来就慢）、导入页 45s；超时后走既有 `finally` 清 `busy`，并把错误文案换成"后台没有响应（可能已被回收）。请重试，或刷新此页。"
- Did: 新增 `src/lib/util/timeout.ts`（`withTimeout` / `TimeoutError`）；三个入口页的 `send` 全走它；`explain()` 映射 `BACKGROUND_TIMEOUT`。
- Evidence:
  ```
  PASS  a stalled background is reported instead of freezing the page
        — 后台没有响应（可能已被回收）。请重试，或刷新此页。
  PASS  buttons become usable again — true
  ```
  探针做法：页面里把 `chrome.runtime.sendMessage` 换成永不 resolve 的 Promise，点「保存」，等 47 秒。
- 单测: `tests/timeout.test.ts` 4 passed（正常透传 / 挂起超时 / 保留原始错误 / 0 = 关闭护栏）。
- Outcome: done

## 门禁

- `check` 0/0 · `test` 294 passed · `build` 254.87 kB · 常规冒烟 36 passed。

## 未验证

- **没有复现用户那一屏**（279 条冲突）：如果他们的"按不动"其实是别的成因（例如权限弹窗未响应、页面被系统挂起），这条护栏只解决"挂起后无法恢复"，不解决"为什么挂起"。
- 45s 是经验值：本地消息通常几十毫秒，45s 只兜底真挂起；同步本身有 15s 的 fetch 超时。
