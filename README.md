# Pockmark

> **Pockmark**（暂定名）— 基于 [Pinmark](https://github.com/makerjackie/pinmark) 重构的浏览器书签管理器。
> 保留 Pinmark 的整理体验，补上**多端同步**、**AI 自动整理**和**跨浏览器迁移**三件事。

[English](#english) · [功能](#功能) · [与-pinmark-的关系](#与-pinmark-的关系) · [安装与开发](#安装与开发) · [架构](#架构) · [路线图](#路线图)

---

## 这是什么

Chrome 自带的书签管理器能"存"，不能"管"。Pinmark 解决了浏览、搜索、批量整理和清理，
Pockmark 在它的基础上继续往前推三步：

1. **同步**——书签数据可以放进你自己的 WebDAV（坚果云、Nextcloud、群晖、AList……），多设备、多浏览器共享同一份库。
2. **自动整理**——接入 LLM，把新收藏和乱掉的老书签按你既有的分类习惯重新归类，改动先在抽屉里预览，你点头才落库。
3. **导入导出**——从 Chrome / Edge / Firefox / Safari 导入时不要全盘吞下，先在导入向导里逐条挑；同一个浏览器也能按文件夹、按时间窗选择性拉取。

> 一句话：**你的书签是你的资产，Pockmark 负责把它整理干净、同步到各处、并且不让你被任何一家云厂商锁定。**

---

## 功能

### 从 Pinmark 继承

| 能力 | 说明 |
| --- | --- |
| 导航模式 | 多列卡片布局，文件夹一列一列横向排开，适合快速视觉扫描 |
| 列表模式 | 经典侧边栏文件夹树 + 书签列表，适合大批量阅读与整理 |
| 拖拽整理 | 书签、文件夹均可拖拽，支持多选批量拖拽 |
| 批量操作 | 多选后批量删除、批量移动到任意文件夹 |
| 全文搜索 | 按标题 / URL 实时过滤，快捷键 `⌘F` / `Ctrl+F` 聚焦 |
| 排序 | 按文件夹结构，或按收藏时间分组（今天 / 昨天 / 本周 / 上月…） |
| 深色模式 | 一键切换，偏好持久化 |
| 删除可撤销 | 删除后弹出 Toast，可一键撤销 |
| 整文件夹打开 | 右键文件夹"打开全部"，新标签页批量打开 |
| 重复 / 空文件夹检测 | 自动标出重复 URL 与空目录，方便清理 |
| 键盘操作 | `⌘F` 搜索、`⌘A` 全选、`Delete` 删除、`Esc` 关闭菜单 |

### Pockmark 新增

#### 1. WebDAV 同步

自带云同步，不需要注册账号，不需要经过我们的服务器。

- **存储**：填服务器地址、账号、密码即可（Basic Auth / Digest 视服务端而定）；支持自定义根目录。
- **内容**：书签树快照（`bookmarks.json`）+ 增量变更日志（`journal/*.jsonl`）+ 附件（图标缓存、缩略图）。
- **策略**：默认"**以本地浏览器书签为准的镜像同步**"——浏览器永远是唯一真相，云端只存快照与变更历史；也可切换为"云端优先恢复"。
- **冲突处理**：多设备并发修改时按 `updatedAt` + 设备 ID 做三方比对，冲突条目丢进"冲突箱"让人工裁决，绝不静默覆盖。
- **定时与手动**：可配置每 5 / 15 / 30 / 60 分钟自动同步，或仅手动触发；同步前自动做一次本地快照备份。
- **凭据安全**：密码只存在 `chrome.storage.local`，不参与同步、不进导出文件。

#### 2. Agent 自动整理

内置一个"整理员"，把你**自己写的提示词**、**已有的文件夹命名习惯**和**待整理书签**一起交给 LLM，
输出结构化的归类建议。

- **预览优先**：所有操作先在 `pending-changes` 抽屉里以 diff 形式列出（移动 / 新建文件夹 / 合并 / 去重），**确认后才落库**。
- **可回滚**：每次批量整理写一条操作日志，支持整批撤销。
- **去重与合并**：同一 URL 的多个条目、标题里的营销后缀（" | xx官网"、"- 知乎"）、同义文件夹（"前端" vs "前端开发"）统一处理。
- **不读页面内容**：默认只用标题和 URL 推理；开启"抓取摘要"后才会在后台拉一次页面并抽取 `description`，可随时关掉。
- **模型可换**：任意 OpenAI 兼容端点（OpenAI、DeepSeek、Kimi、通义、LM Studio、Ollama、OpenRouter…），也支持自定义 Base URL + 模型名。
- **省钱开关**：单次整理的条目上限、分批大小、并发度都可调；本地缓存已归类结果的哈希，避免重复请求。
- **零配置也能用**：不填 API Key 时退化为规则引擎（域名/关键词映射 + URL 归一化去重），只做确定性整理。

#### 3. 选择性导入浏览器

把"导入"拆成一次可审阅的向导，而不是一次性的全量覆盖。

- **来源**：Chrome / Edge / Brave / Firefox / Safari / Arc 等浏览器导出的 `bookmarks.html`，或直接选一个文件 / 粘贴 HTML。
- **文件夹级勾选**：树形结构逐级勾选，父级半选态可见；可一键"只看有变化的""跳过已存在的 URL"。
- **条目级勾选**：每条书签显示标题、域名、添加日期、是否重复；支持按域名 / 关键词 / 日期区间筛选后再批量勾选。
- **冲突提示**：导入前标出"URL 已存在（同文件夹 / 异文件夹）""标题变更"，给出去重 / 跳过 / 覆盖三选。
- **落点选择**：可整体导入到指定文件夹，或保持原目录结构；可重命名冲突的文件夹而非静默合并。

#### 4. 从当前浏览器选择性导入

同一个浏览器里那份"历史遗留"书签库，也按同样的向导来处理：

- 按**根目录**（书签栏 / 其他书签 / 移动端书签）分块勾选。
- 按**时间窗口**（最近 7 天 / 30 天 / 自定义区间）圈出需要处理的书签。
- 按**文件夹**批量圈选，勾中文件夹等于勾中其下全部条目（可下钻取消）。
- 配合 Agent 整理：把选中的一批直接丢给"整理员"，先归类再导入。

#### 5. 其他

- **i18n**：中文 / English / 日本語（与 Pinmark 的目标一致，落地为浏览器原生 `_locales` 而非自研 i18n）。
- **右键添加**：右键菜单直接把当前页收藏到指定文件夹。
- **导出**：导出为 Netscape 书签 HTML（可回导任何浏览器）或 JSON 快照。

---

## 与 Pinmark 的关系

Pockmark **使用 Pinmark 的产品设计与功能规范**，但**代码是重新写的**：

| 维度 | Pinmark | Pockmark |
| --- | --- | --- |
| 框架 | WXT 0.20 + React 19 | WXT 0.21 + **Svelte 5（Runes）** |
| 语言 | TypeScript | TypeScript（strict） |
| 状态管理 | 自研 `useBookmarks` hook | `*.svelte.ts` 中的 runes 模块 + Context |
| 国际化 | 自研 i18n.tsx（三语言字典） | 浏览器原生 `_locales` + WXT i18n |
| 测试 | Vitest | Vitest + 纯函数优先 |
| 版本基线 | v1.3.x | 从 v0.1.0 起 |
| 定位 | 单机整理器 | 同步 + AI + 迁移 |

Pinmark 是 MIT 协议，原始许可声明完整收录在 [LICENSE-PINMARK.md](LICENSE-PINMARK.md)。Pockmark 在它的功能思路之上做扩展，感谢原作者 [@makerjackie](https://github.com/makerjackie)。

> 依赖清单刻意极简：运行时依赖为 **0**（除 Svelte 本身）。没有 UI 组件库、没有状态库、没有 HTTP 库——WebDAV 用原生 `fetch`，同步用 Web Crypto 算摘要，UI 用自写 CSS 变量主题。

---

## 安装与开发

### 环境

- Node.js ≥ 20，**bun ≥ 1.2**（本仓库使用 `bun.lock`，请勿混用 npm/pnpm 产生多余锁文件）
- Chrome / Edge ≥ 116（MV3）

### 常用命令

```bash
bun install          # 安装依赖（postinstall 会自动执行 wxt prepare 生成类型）
bun run dev          # 开发模式，启动带 HMR 的 Chrome
bun run dev:firefox  # 开发模式，Firefox
bun run check        # svelte-check 类型检查
bun run test         # Vitest 单元测试
bun run build        # 生产构建 → .output/chrome-mv3
bun run zip          # 打包成可上传商店的 zip
```

### 本地加载

1. `bun run build`
2. 打开 `chrome://extensions`，开启"开发者模式"
3. "加载已解压的扩展程序"，选择 `.output/chrome-mv3`
4. 点击工具栏图标，直接在标签页打开完整管理器

### WebDAV 配置示例

| 服务 | 地址写法 |
| --- | --- |
| 坚果云 | `https://dav.jianguoyun.com/dav/pockmark/`，账号填邮箱，密码填"应用密码" |
| Nextcloud | `https://your.host/remote.php/dav/files/<用户名>/pockmark/` |
| 群晖 WebDAV Server | `http://<NAS>:5005/pockmark/` |
| AList | `http://<host>:5244/dav/pockmark/` |

> 建议走 HTTPS；纯 HTTP 只在自己可信的内网使用。

---

## 架构

```
src/
├── entrypoints/
│   ├── background.ts        # 同步调度、右键菜单、消息路由
│   ├── content.ts           #（按需）页面侧能力
│   ├── manager/             # 主界面：全屏管理器
│   ├── import/              # 导入向导：从 HTML 选书签
│   └── settings/            # 设置页：同步与 Agent
├── lib/
│   ├── bookmarks/           # 书签树读写、归一化、去重、diff、撤销栈
│   ├── sync/                # WebDAV 客户端、快照格式、冲突合并、调度
│   ├── agent/               # LLM 适配器、提示词、结构化输出校验、规则引擎
│   ├── import/              # Netscape HTML 解析器、导入向导模型
│   └── i18n/                # 语言包加载
├── components/              # Svelte 5 组件
└── stores/                  # *.svelte.ts 响应式模块
```

**数据流**：`chrome.bookmarks` 是唯一真相源 → `stores/bookmarkTree.svelte.ts` 维护响应式副本 →
组件只读派生值、只调 `actions`；同步与 Agent 都以"当前快照 + 目标快照"的形式产出 diff，统一走 `applyChanges()` 落库。

设计文档与开发约束见 [AGENTS.md](AGENTS.md)。

---

## 路线图

- [x] 工程骨架：WXT + Svelte 5 (Runes)、MV3 manifest、整页管理器、日志脱敏、Vitest
- [x] 导入侧地基：Netscape 书签 HTML 解析器（[src/lib/import/netscape.ts](src/lib/import/netscape.ts)）+ 11 条单测
- [ ] v0.1 基础整理：导航 / 列表双视图、搜索、拖拽、批量操作、深色模式
- [ ] v0.2 选择性导入：Netscape HTML 解析、导入向导、当前浏览器按文件夹 / 时间窗选择
- [ ] v0.3 WebDAV 同步：连接测试、快照上传下载、定时同步、冲突箱
- [ ] v0.4 Agent 整理：OpenAI 兼容适配器、预览抽屉、批量撤销、规则引擎兜底
- [ ] v0.5 i18n 与商店准备：`_locales` 三语言、右键收藏、导出

---

## 致谢

- [Pinmark](https://github.com/makerjackie/pinmark) — 原始产品设计与功能规范
- [WXT](https://wxt.dev) — 扩展框架
- [Svelte 5](https://svelte.dev) — Runes 响应式模型

---

## English

**Pockmark** is a browser bookmark manager rebuilt from [Pinmark](https://github.com/makerjackie/pinmark) on WXT + Svelte 5.

What Pinmark already does well — grid/list views, drag & drop, batch operations, full-text search, duplicate and empty-folder detection, undoable deletes — stays. Pockmark adds three things on top:

- **WebDAV sync** — your own server (Nutstore, Nextcloud, Synology, AList). Browser bookmarks remain the source of truth; the cloud holds snapshots and change journals. Conflicts go to a conflict box instead of being silently overwritten.
- **Agent auto-organizing** — bring your own OpenAI-compatible endpoint. Suggestions arrive as a diff in a pending-changes drawer and are applied only after you approve; every batch is undoable. Without an API key it degrades to a deterministic rule engine.
- **Selective import** — import from Chrome / Edge / Firefox / Safari exports or from the current browser with a reviewable wizard: pick folders, pick individual items, filter by domain or date range, see duplicate conflicts before anything is written.

```bash
bun install
bun run dev      # or: bun run build → load .output/chrome-mv3 unpacked
bun run check
```

Licensing: Pinmark is MIT; its original license is reproduced in [LICENSE-PINMARK.md](LICENSE-PINMARK.md).
