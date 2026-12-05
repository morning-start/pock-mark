# Caption: Batch 4b — 设置页、定时同步、冲突裁决

- Task: 把 Batch 4a 的协议层接到人手里：设置页填 WebDAV 并可测试连通/立即同步；`alarms` 定时同步；冲突时给出"保留本地 / 保留远端"的裁决，而不是让两边互相覆盖。对应设计场景 S04（失败可解释）与 S08（冲突进箱）。
- Criteria:
  1. `settings.ts` 校验并保存配置（地址规范化、间隔白名单），坏配置在保存前就被拒绝。
  2. 后台注册 `alarms`，按配置的分钟数定时同步；关掉即无 alarm（不留僵尸闹钟）。
  3. 冲突可裁决：保存本地 → 远端被覆盖为本地；保留远端 → 本地按 diff 拉取，两条路径都经过 `applyChanges`。
  4. 设置页在真实 Chrome 里可用：填错地址看到错误码；指向真实本地 WebDAV 时 "连接测试" 通过、"立即同步" 把书签传上去。
  5. 终局门禁四条 exit 0。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 分批表 Batch 4 的后半，用户以「开始任务」批准的表内条目，未改范围。

## Plan

- [x] 1. `settings.ts`：配置校验/保存/间隔白名单 | 检查：`bun run test tests/sync-settings.test.ts`
- [x] 2. `resolveConflict()`：保留本地 / 保留远端 | deps: 1 | 检查：`bun run test tests/sync-resolve.test.ts`
- [x] 3. 后台：`alarms` 定时 + `sync:configure` / `sync:resolve` 消息 | deps: 2 | 检查：`bun run build` 且产物含 alarms 调用；`node scripts/wiring.mjs` exit 0
- [x] 4. 设置页：地址/账号/密码 + 连接测试 + 立即同步 + 冲突裁决 | deps: 3 | 检查：`bun run build` 产出 `settings.html`
- [x] 5. 真实 Chrome：错地址看错误、真本地 WebDAV 跑通测试与同步 | deps: 4 | 检查：CDP 现场输出
- [x] 6. 终局门禁 | deps: 5 | 检查：四条命令全 exit 0

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 共享 `src/lib/sync/`、`background.ts`，不满足不相交，**不分派** | — |
## 1. settings.ts — 配置校验

- Saw: 表单能提交任何东西，而 `storage.local` 谁都能写；若后台直接信任它，一个手工改坏的值会让每次定时同步都失败且说不清为什么。
- Decided: 校验放在库层，不在表单：地址必须能 `normalizeBaseUrl`，间隔只允许白名单 [0,15,30,60,180]（任意分钟数会变成对服务器的静默刷屏），密码只进 storage、日志里用 `redactSettings` 打码。
- Evidence: `bun run test tests/sync-settings.test.ts` → 8 passed。
- Outcome: done

## 2. resolveConflict — 冲突裁决

- Saw: 冲突箱如果只是"记下来了"，用户仍然没法前进。
- Decided: 两个方向的裁决都复用既有写路径：保留本地 = 上传本地快照；保留远端 = `diff(local, remote)` → `applyChanges`（所以可撤销、可回滚）。远端文件消失时，"保留远端"退化为上传，不留空状态。
- Evidence: `bun run test tests/sync-resolve.test.ts` → 4 passed（含"保留远端后本地树为 A + Remote only"）。
- Outcome: done

## 3. 后台 alarms

- Saw: MV3 的 service worker 会被回收，`setInterval` 靠不住；而关掉自动同步后，旧闹钟还会继续触发。
- Decided: 每次配置变更都 `alarms.clear` 再按新的 `periodInMinutes` 重建（关掉 = 只清不建，不留僵尸闹钟）；消息新增 `sync:configure` 与 `sync:resolve`；定时失败只写日志，不弹窗打扰。
- Evidence: `bun run build` → `background.js` 16.34 kB 含 alarms 调用；`node scripts/wiring.mjs` → `todo=0` exit 0（`sync.ts` 仍有生产调用方）。
- Outcome: done

## 4. 设置页

- Saw: 需要"填地址 → 测试 → 同步"的闭环，但扩展不该在 manifest 里写死 `<all_urls>`。
- Decided: 地址走 `optional_host_permissions`，在**点击时**对 `new URL(url).origin + '/*'` 调用 `browser.permissions.request`（必须在用户手势里调用，所以直接 request 而不是先 contains 再 request）；同步失败时把 `CODE: detail` 翻译成目录里那句人话再显示。
- Evidence: `bun run build` 产出 `settings.html`（总包 107.99 kB），`svelte-check` 0 errors。
- Outcome: done

## 5. 真实 Chrome 验证

- Saw: 无头 Chrome 里用 `element.click()` 触发时，`permissions.request` 报 "This function must be called during a user gesture"——是合成点击没有用户激活，不是产品缺陷；改用 CDP `Input.dispatchMouseEvent` 产生可信点击后，请求转为"等待用户决定"，而无头浏览器没有可点的对话框。
- Decided: 如实分层证明，而不是把没验的说成验了。
  - **真实**：本地起 `scripts/dev-webdav-server.mjs`（真 HTTP WebDAV），扩展页面用可信点击跑到权限边界；
  - **真实**：同一份构建产物复制到临时目录、**只**在 manifest 里预置 `host_permissions: ["http://127.0.0.1/*"]`（代码不改），权限已授予后 `request` 立即返回 true，从而跑完测试与同步。
- Evidence（现场输出）:
  - 未预授权的包：`连接测试` → `This function must be called during a user gesture`（合成点击，无用户激活）；
  - 预授权的包：`已保存，自动同步关闭` → `连接成功，目录可写。` → `已上传本地书签。`；
  - 服务器端真读回：`GET /dav/snapshot.json → 200`，内容为真实书签树（`takenAt`、`roots[0].title="书签栏"`、子节点 "Svelte Docs"）。 
  - 坏地址：`http://127.0.0.1:1/dav/` → 界面显示 `服务器无响应，检查网络或地址是否可达（UNREACHABLE: Failed to fetch）`（错误码 → 人话的映射生效）。
- 未验证：权限弹窗的**授予与被拒绝**两条分支没有在无头环境里走（需要真实桌面浏览器点一次）；`alarms` 的定时触发没有等满 15 分钟去观察（只验证了注册与重建代码路径）。
- Outcome: done

## 6. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 30 modules (9 entrypoints), todo=0 maxTodo=0 codes=11 — ok   exit 0
  bun run test             → Test Files 15 passed (15) · Tests 155 passed (155)       exit 0
  bun run check            → svelte-check found 0 errors and 0 warnings              exit 0
  bun run build            → settings.html / import.html / manager.html · 107.99 kB   exit 0
  ```
- Outcome: done
