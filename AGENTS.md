# AGENTS.md

本文件面向所有在本仓库工作的编码代理（以及人类协作者）。**先读这里，再动手。**

- 项目：**Pockmark** — 基于 [Pinmark](https://github.com/makerjackie/pinmark) 重构的浏览器书签管理器
- 技术栈：**WXT 0.21 + Svelte 5（Runes）+ TypeScript（strict）+ Vite**
- 包管理：**bun**（唯一允许的包管理器，锁文件是 `bun.lock`）
- 运行时依赖策略：**零第三方运行时依赖**（除 svelte 自身）。新增一个运行时依赖 = 需要先在 PR 里给出理由。

---

## 1. 语言与目标

- **Chrome / Edge（MV3）为第一目标**；Firefox 作为次要目标，任何 Firefox 不适配的 API 必须用 `import.meta.env.FIREFOX` 分支处理，不得让构建失败。
- 不引入 SvelteKit、不做 SSR。所有渲染都在扩展环境里。
- 代码注释用英文；UI 文案走 i18n，不写死中文或英文。

---

## 2. Svelte 5 是硬约束（重要）

Svelte 5 的 Runes 是一次**语法与响应式模型的重写**，不是增量升级。以下规则违反即视为代码不合规，**不允许以"兼容旧写法"为理由保留任何 Svelte 3/4 语法**。

### 2.1 必须使用（正确写法）

```svelte
<script lang="ts">
  // ① 响应式状态
  let count = $state(0);
  let items = $state<string[]>([]);        // 数组 / 对象自动深响应（Proxy）

  // ② 派生值：永远用 $derived，不要用 $effect 去写另一个状态
  let doubled = $derived(count * 2);
  let filtered = $derived(items.filter((i) => i.includes(query)));
  let report = $derived.by(() => {         // 多语句派生
    const a = heavyCompute(items);
    return { total: items.length, ...a };
  });

  // ③ Props
  interface Props {
    node: BookmarkNode;
    selected?: boolean;
    onopen?: (id: string) => void;
  }
  let { node, selected = false, onopen }: Props = $props();

  // ④ 双向绑定（谨慎使用，只在确实需要回写时）
  let { value = $bindable('') }: Props = $props();

  // ⑤ 事件：DOM 事件就是普通属性，没有冒号
  //    <button onclick={() => onopen?.(node.id)}>…
  //    <input oninput={(e) => (query = e.currentTarget.value)} />

  // ⑥ 副作用
  $effect(() => {
    const conn = new AbortController();
    load(conn.signal);
    return () => conn.abort();             // 必须在返回函数里清理
  });
</script>
```

### 2.2 禁止使用（会直接报错或产生隐蔽 bug）

| ❌ 禁止 | ✅ 改用 | 备注 |
| --- | --- | --- |
| `export let prop` | `let { prop } = $props()` | runes 模式下是编译错误 |
| `$: foo = bar` | `$derived(bar)` | 响应式语句已废除 |
| `$: { sideEffect() }` | `$effect(() => { … })` | |
| `on:click` / `on:input` | `onclick` / `oninput` | 元素上禁止事件指令 |
| `createEventDispatcher` | 回调 props（`onopen`、`onchange`） | dispatcher 在 runes 模式不可用 |
| `<slot>` / `$$slots` | `{#snippet}` / `{@render}` | snippet 作为 props 传入 |
| `new Component({ target })` | `mount()` / `unmount()`（`svelte`） | 扩展里两处入口都走 mount |
| `writable()` 存 + `$` 自动订阅 | `*.svelte.ts` 里导出的 runes 状态 | store 仅用于需要 toast 的外部事件时才用 |
| `forwardEvents`、`<svelte:component>` | 直接用 `{:else if}` 或 `{@const}` | |

### 2.3 在 `$effect` 里写状态是反模式

`$effect` 只用来**同步外部系统**（网络、DOM、定时器、chrome API 监听）。如果要根据 A 算出 B，用 `$derived`。

```ts
// ❌ 会导致 effect_update_depth_exceeded
$effect(() => { total = items.length; });

// ✅
let total = $derived(items.length);
```

### 2.4 在组件之外复用响应式

- 可以被多个组件共享的状态，放在 **`src/stores/*.svelte.ts`**（扩展名必须是 `.svelte.ts`，否则 runes 不会被编译）。
- 跨层级传状态用 `setContext` / `getContext`，不要 `export` 一个模块级可变单例去读——要用 `export function useX()` 返回带 getter 的对象，保证读到的既是当前值又保持响应。

```ts
// src/stores/bookmarks.svelte.ts
let tree = $state<BookmarkNode[]>([]);
let loading = $state(false);

export const bookmarks = {
  get tree() { return tree; },
  get loading() { return loading; },
  async refresh() {
    loading = true;
    try { tree = await loadBookmarkTree(); } finally { loading = false; }
  },
};
```

### 2.5 数组 / 集合

- `$state([...])` 是深代理，`push/splice` 会触发更新；**不要**为了"新引用"手动 `[...arr]`。
- `Set` / `Map` 用 `SvelteSet` / `SvelteMap`（`svelte/reactivity`）才能响应。
- 大对象或不该被代理的内容（书签全量树的高速缓存、Blob、AbortController）用 `$state.raw()`。

---

## 3. TypeScript 与代码风格

- `strict: true`，禁止 `any`（必要时用 `unknown` + 类型守卫）；禁止 `@ts-ignore`，可选 `@ts-expect-error` 并附原因。
- 组件用 `<script lang="ts">`，props 必须显式声明为 `interface Props` 并解构。
- 命名：组件 `PascalCase.svelte`；模块 `kebab-case.ts`；runes 模块 `<name>.svelte.ts`。
- 缩进 2 空格、单引号、行尾不带分号可省——**以仓库现有文件风格为准，不要混用**。
- 纯逻辑（解析、diff、去重、URL 归一化）必须能脱离浏览器环境单独测试。

---

## 4. 扩展 API 约定

- 统一使用 WXT 的 `browser` 全局（`import type { Browser }` 不需要），不要写 `chrome.*`。WXT 已为 Firefox 做了 Promise 化适配。
- **所有 `browser.bookmarks.*` 的写操作**必须经过 `src/lib/bookmarks/actions.ts` 里的 `applyChanges()`，不要在组件里直接调 API —— 这是撤销栈与同步日志的唯一入口。
- 权限按需申请：当前基线 `bookmarks`、`storage`、`unlimitedStorage`、`alarms`、`menus`、`activeTab`，WebDAV 域名走 `optional_host_permissions`（`*://*`）在用户填完地址后运行时申请，**不要**在 manifest 里写死 `<all_urls>`。
- 后台（`background.ts`）：同步调度用 `alarms`，不用 `setInterval`（MV3 的 service worker 会被回收）。

---

## 5. 安全与隐私

- **WebDAV 密码、LLM API Key 只存 `browser.storage.local`**，不同步、不导出、不进日志。日志里一切凭据打码。
- 同步/请求前校验 URL 协议，只允许 `https:`（内网 HTTP 需显式开关并在 UI 上标注）。
- Agent 的网络请求必须可一键关闭；默认只发标题 + URL，发送前展示"将上传的内容"预览。
- 任何来自网络的 HTML 必须用 `{@html}` 之前先清洗——**原则上禁止 `{@html}`**，需要渲染富文本时先过白名单。
- 导入的 HTML 只解析书签结构，**不执行**任何脚本，不使用 `DOMParser` 挂到文档里。

---

## 6. 测试与验证

- 每完成一块纯逻辑就补 Vitest 单测（`bun run test`）：Netscape HTML 解析（含 Chrome / Firefox / Safari 三种导出）、URL 归一化与去重、diff 与撤销栈、同步快照合并、Agent 输出校验（模型返回脏 JSON 必须被拒）。
- 提交前必须全绿：

```bash
bun run check   # svelte-check 类型检查
bun run test    # 单元测试
bun run build   # 确保能构建出 MV3
```

- 涉及 UI 的改动，在 Chrome 里 `Load unpacked` 手动点一遍主路径（建书签 → 拖拽 → 删除 → 撤销 → 导入 → 同步）。

---

## 7. 提交规范

- 提交信息用 Conventional Commits：`feat(import): 导入向导支持按域名筛选`、`fix(sync): 修复冲突箱为空时崩溃`。
- 一次提交只做一件事；不要混入无关的格式化。
- 不要提交 `.output/`、`.wxt/`、`node_modules/`、凭据文件、`*.webdav.json` 之类的本地配置。
- 修改 `AGENTS.md` 本身就是一次独立提交，并在 PR 里说明为什么要改约束。

---

## 8. 目录约定

```
src/
  entrypoints/
    background.ts          # 同步调度、右键菜单、消息路由
    manager/               # 全屏管理器（主界面）
    import/                # 导入向导
    settings/              # 设置页
  components/              # 组件，按领域分子目录：bookmarks/ sync/ agent/ import/ ui/
  lib/
    bookmarks/             # 树模型、actions、diff、撤销
    sync/                  # webdav client、snapshot、conflict
    agent/                 # llm adapter、prompt、schema、rules
    import/                # html parser、wizard model
    i18n/                  # 语言包
  stores/                  # *.svelte.ts 响应式模块
public/locales/            # _locales 语言包
```

- 新增目录前先看这里；目录归属不明确时优先放进 `lib/<domain>/`。
- 组件不许直接 `fetch`，网络访问统一放 `lib/`。

---

## 9. 禁止事项速查

1. ❌ 任何 Svelte 4 语法（`export let`、`$:`、`on:`、`<slot>`、`createEventDispatcher`、`new Component()`）
2. ❌ 用 `$effect` 写状态
3. ❌ 组件里直接调 `browser.bookmarks.*` 写接口
4. ❌ 在代码里写死 UI 文案
5. ❌ 引入 UI 组件库 / 状态库 / HTTP 库
6. ❌ 把凭据写进日志、导出文件或同步快照
7. ❌ 未经用户确认就把 Agent 建议直接落库
8. ❌ 用 npm / pnpm 安装依赖
