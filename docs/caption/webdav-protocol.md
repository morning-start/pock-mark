# Caption: Batch 4a — WebDAV 协议层、错误码封闭集、三方同步判定

- Task: 执行分批表 **Batch 4 的第一半**：先把"能连、能传、能判断谁变了"这三件事做实——错误码封闭集（同时点亮 Batch 0 一直推迟的交叉校验）、WebDAV 客户端（PROPFIND / MKCOL / PUT / GET，含超时与错误映射）、三方比较（base / local / remote → 推送 / 拉取 / 进冲突箱）。设置界面与定时调度属于 4b，本轮不做。
- Criteria:
  1. `src/lib/sync/error-codes.ts` 是唯一错误码目录，每个码带触发条件；`SyncError` 只能用它。
  2. `webdav.ts` 能对真实 HTTP 端点完成 连接测试 / 建目录 / 上传 / 下载，失败一律映射成本目录里的错误码（401→AUTH_FAILED、超时→TIMEOUT、网络断→UNREACHABLE、507→QUOTA、5xx→SERVER_ERROR）。
  3. `sync.ts` 的三方判定正确：仅远端变 → 拉取并落库；仅本地变 → 推送；两边都变 → 进冲突箱且**不写任何书签**；都没变 → 空操作。
  4. wiring 的交叉校验启用：源码里用到的错误码必须都在目录里，用了目录外的码即红（并证明它能变红）。
  5. 真机回环：起一个本地 WebDAV 端，客户端经真实 HTTP 完成 test → mkcol → put → get，而不是 mock fetch。
  6. 终局门禁 `node scripts/wiring.mjs && bun run test && bun run check && bun run build` 四条 exit 0。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 分批表已由用户以「开始任务」批准；本批是该表第 4 批的前半，未改范围，只把一个批次拆成两次交付。

## Plan

- [x] 1. `error-codes.ts`：封闭集 + `SyncError` + `describe()` | 检查：`bun run test tests/sync-errors.test.ts`
- [x] 2. `webdav.ts`：URL 规范化、四个方法、超时、错误映射 | deps: 1 | 检查：`bun run test tests/sync-webdav.test.ts`（fake fetch）
- [x] 3. 本地 WebDAV 回环：真 HTTP 下 test/mkcol/put/get 全通 | deps: 2 | 检查：`bun run test tests/sync-webdav-live.test.ts`
- [x] 4. `sync.ts`：base/local/remote 三方判定（推送 / 拉取 / 冲突箱 / 空操作） | deps: 1,2 | 检查：`bun run test tests/sync-merge.test.ts`
- [x] 5. wiring 交叉校验：用了目录外的错误码即红 | deps: 1 | 检查：`node scripts/wiring.mjs` exit 0；注入一个假码后 exit≠0
- [x] 6. 终局门禁 | deps: 1,2,3,4,5 | 检查：四条命令全 exit 0

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 条目共享 `src/lib/sync/`、`scripts/wiring.mjs`，路径不相交不成立，**不分派** | — |
## 1. error-codes.ts — 封闭集

- Saw: 传输层的失败会以 `TypeError: Failed to fetch`、`AbortError`、`401` 三种完全不同的形态冒到 UI；设计要求 "错误码目录" 成为唯一的说法来源。
- Decided: 11 个码，每个带 `message`（给用户看）与 `retryable`（能不能重试）；`SyncError` 只接受码；`toSyncError` 把任何抛出物收敛成语义化的码（AbortError → TIMEOUT，其余 → UNREACHABLE）；`codeFromStatus` 做 HTTP → 码的映射，未建模的状态归 SERVER_ERROR。
- Evidence: `bun run test tests/sync-errors.test.ts` → 10 passed。
- Outcome: done

## 2. webdav.ts — 客户端

- Saw: 各家 WebDAV（坚果云 / Nextcloud / 群晖 / AList）在尾斜杠、MKCOL 已存在返回 405、GET 404 这些细节上并不一致。
- Decided: 只做同步需要的四个动词（PROPFIND/MKCOL/PUT/GET，外加 DELETE）；差异全部在客户端内归一——405 视为“已存在”，GET 404 视为 null，404 的 ping 视为“可达但目录还不存在”；路径按段编码（空格→%20）但保留斜杠；超时用 AbortController，15s 默认。
- Evidence: `bun run test tests/sync-webdav.test.ts` → 19 passed（fake fetch：认证头、状态映射、编码、超时、断网）。
- Outcome: done

## 3. 真机回环

- Saw: mock fetch 永远发现不了“请求体根本没发出去”或“状态码是 207 而不是 200”这类问题。
- Decided: 在测试里起一个真 HTTP WebDAV 服务（`tests/helpers/webdav-server.ts`，PROPFIND/MKCOL/PUT/GET/DELETE + Basic 认证），客户端走真实 socket 与真实 `fetch`。
- Evidence: `bun run test tests/sync-webdav-live.test.ts` → 9 passed：可达、建目录幂等、快照往返、嵌套目录上传、缺文件返回 null、删除后再读为 null、真 401→AUTH_FAILED、真 507→QUOTA、端口 1 拒连→UNREACHABLE。
- Outcome: done

## 4. sync.ts — 三方判定

- Saw: 没有 base 就没有“谁变了”；而“两边都变”必须停手，否则就是静默覆盖。
- Decided: 判定用 base/local/remote 三份快照：仅远端变 → 用 `applyChanges` 把 `diff(local, remote)` 落到本地（拉取，不是整棵覆盖）；仅本地变 → 上传；两边都变 → 产出冲突条目且**零写入**；无 base 且两侧不同 → 也进冲突箱（首同步不允许赌）。远端 JSON 形状不对 → PARSE_FAILED，不吞。
- Evidence: `bun run test tests/sync-merge.test.ts` → 10 passed（含“冲突时本地树与写入次数都未变”）。
- Outcome: done

## 5. 交叉校验

- Saw: `scripts/wiring.mjs` 从 Batch 0 起就缺第四部分（交叉校验），当时没有封闭集可查；现在有了。
- Decided: 扫描 `new SyncError('CODE')`，码必须出现在目录里；目录解析为空也判红（防止解析器坏掉后“全绿”）。同时把 sync 接进后台（`sync:test` / `sync:run` 消息 + storage 里的配置与状态），让 `sync.ts` 有真实生产调用方，`todo` 保持 0。
- Evidence: `node scripts/wiring.mjs` → `todo=0 maxTodo=0 codes=11 / ok` exit 0；注入 `new SyncError('TOTALLY_MADE_UP')` → `FAILED` exit 1（`unregistered TOTALLY_MADE_UP at src/lib/sync/webdav.ts`），还原后 exit 0、`git diff` 为空。
- Outcome: done

## 6. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 27 modules, todo=0 maxTodo=0 codes=11 — ok            exit 0
  bun run test             → Test Files 13 passed (13) · Tests 143 passed (143)     exit 0
  bun run check            → svelte-check found 0 errors and 0 warnings            exit 0
  bun run build            → background.js 14.69 kB · Total 98.11 kB               exit 0
  ```
- Outcome: done

## 收尾：本轮结论

准则 1–6 全部成立。**未验证**（Batch 4b 的输入）：设置界面与凭据填写、`alarms` 定时同步、冲突箱的 UI 与裁决入口、真实第三方 WebDAV 服务（坚果云/Nextcloud）连通性、远端快照的体积上限。
