# Caption: Batch 6 — 书签图标、Firefox 构建

- Task: 分批表最后一批：给列表加书签图标（favicon），并让 Firefox 构建真正跑起来。两者都是"`import.meta.env.FIREFOX` 分支"这个约束的试金石。
- Criteria:
  1. `faviconUrl()` 是纯函数：http(s) → `chrome-extension://<id>/_favicon/?pageUrl=…&size=32`；非 http、空值、Firefox → 返回 null（不产生坏图）。
  2. manifest 只在 Chrome 侧申请 `favicon` 权限；Firefox 侧不加（该权限 Firefox 不认）。
  3. 列表显示图标，加载失败时退回首字母块，不出现破图。
  4. `bun run build:firefox` 成功产出 `firefox-mv2`（或 WXT 默认目标）且 `manifest.json` 里没有 `favicon` 权限。
  5. 真实 Chrome：列表里图标的 `naturalWidth > 0`（真的解码出图像，不是空 src）。
  6. 终局门禁四条 exit 0。
- Gate: `node scripts/wiring.mjs; bun run test; bun run check; bun run build`
- Flow: 改代码（code change）
- Approved: 分批表 Batch 6，用户以「继续」推进。

## Plan

- [x] 1. `favicon.ts`：URL 生成 + 纯函数测试 | 检查：`bun run test tests/favicon.test.ts`
- [x] 2. manifest 按浏览器分权限 | deps: 1 | 检查：两个构建产物的 manifest 对比
- [x] 3. 列表 + 导入树显示图标（失败退首字母） | deps: 1 | 检查：`bun run build`
- [x] 4. `bun run build:firefox` 通过 | deps: 2 | 检查：产物存在、manifest 正确
- [x] 5. 真实 Chrome：图像真的解码 | deps: 3 | 检查：CDP 读 naturalWidth
- [x] 6. 终局门禁 | deps: 5 | 检查：四条命令全 exit 0

## Dispatch

| 批次 | 子代理 | 独占路径 | 状态 |
| --- | --- | --- | --- |
| — | — | 共享配置与组件，**不分派** | — |
## 1. favicon.ts

- Saw: MV3 里扩展页面不能随便加载第三方 `/favicon.ico`（要主机权限，等于为每个网站申请授权）；Chrome 提供了 `_favicon/?pageUrl=` 私有端点，但需要 `favicon` 权限，且 **Firefox 没有**。
- Decided: URL 生成做成纯函数并注入 `getURL`，`isFirefox` 直接返回 null；非 http(s)（`chrome://`、`file://`）也返回 null——宁可不显示图标，也不发一个注定失败的请求。
- Evidence: `bun run test tests/favicon.test.ts` → 8 passed。首轮 1 条失败（`initialOf('', 'not a url')` 我返回了 `·`，测试期望 `N`），说明"URL 解析失败时该退到什么"没有想清楚；改成退到原文首字母。
- Outcome: done

## 2. 按浏览器分权限

- Saw: `favicon` 权限在 Firefox 的 manifest 里会变成未知权限告警。
- Decided: `wxt.config.ts` 的 `manifest` 改成函数，按 `browser` 决定是否追加 `favicon`。
- Evidence: chrome 产物 `manifest_version: 3`、permissions 含 `favicon`；firefox 产物 `manifest_version: 2`、permissions **不含** `favicon`（其余一致）。
- Outcome: done

## 3. 组件与列表

- Decided: `FaviconIcon.svelte` 负责"有图显示图、加载失败/无端点显示首字母块"；管理器列表与导入树共用。
- Evidence: `bun run build` 136.08 kB；`svelte-check` 0 errors。
- 修掉的两处：`browser.runtime.getURL` 的类型是打包文件白名单（`PublicPath`），塞不进 `/_favicon/` 这种运行期路径，改成显式函数签名；`src` 用 `$derived` 而不是普通 const（Svelte 会警告"只捕获初始值"）。
- Outcome: done

## 4. Firefox 构建

- Evidence: `bun run build:firefox` → `√ Built extension in 624 ms`，产物 `.output/firefox-mv2`，总包 136.02 kB，exit 0。WXT 打出一条 Firefox 数据收集告知的提示，不是错误。
- Outcome: done

## 5. 真实 Chrome

- Evidence:
  - 两条 http 书签：`img.icon` 的 `naturalWidth` 都是 **32**（真的解码出位图，src 为 `chrome-extension://<id>/_favicon/?pageUrl=…`）；
  - 一条 `file:///C:/x.html` 书签：不请求图标，显示首字母块 `"L"`，页面里**没有破图**。
- Outcome: done

## 6. 终局门禁

- Evidence:
  ```
  node scripts/wiring.mjs  → 41 modules (9 entrypoints), todo=0 maxTodo=0 codes=11 agentCodes=8 — ok   exit 0
  bun run test             → Test Files 21 passed (21) · Tests 216 passed (216)                       exit 0
  bun run check            → svelte-check found 0 errors and 0 warnings                              exit 0
  bun run build            → chrome-mv3 136.08 kB                                                    exit 0
  bun run build:firefox    → firefox-mv2 136.02 kB                                                   exit 0
  ```
- Outcome: done
