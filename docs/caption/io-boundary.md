# Caption: 四个方向的导入导出补齐

- Task: 用户要求"补充文件导入导出、浏览器导入导出"。现状：文件导入有、浏览器导出有、浏览器导入只在管理器空状态、**文件导出缺失**。
- Criteria:
  1. 文件导出：把整库写成 Netscape HTML，能被本产品自己的解析器无损读回。
  2. 浏览器导入入口出现在导入页（不再只在空状态）。
  3. 浏览器导出保持现状（已有，回归不退化）。
  4. 四条边界都有真机回执；门禁全绿。
- Gate: `bun run check; bun run test; bun run build; node scripts/cdp-smoke.mjs`
- Flow: 改代码
- Approved: 用户直接要求补齐。

## Plan

- [x] 1. `src/lib/library/export-file.ts` + 往返单测 | 检查：`bun run test tests/export-file.test.ts`
- [x] 2. `library:exportFile` 消息 + 后台 + 管理器「导出到文件」 | deps: 1 | 检查：冒烟
- [x] 3. 导入页新增「从当前浏览器导入」 | 检查：冒烟
- [x] 4. 全量门禁 + 提交 | deps: 1,2,3 | 检查：四命令 exit 0

## 1. 文件导出

- Decided: 手写 Netscape 格式而不引依赖（AGENTS 零运行时依赖）；`& < > "` 转义；文件夹嵌套用 `<DT><H3>` + `<DL><p>`；`ADD_DATE` 取 `addDate`。
- Evidence: `tests/export-file.test.ts` 4 passed，其中一条把导出的 HTML 交回 `parseNetscapeBookmarks`，URL 集合逐条一致（`https://deno.land`、`https://svelte.dev/docs?a=1&b=2`）。
- 死路：第一版断言用 `flattenParsed(...).map(e => e.node.url)` —— `ParsedNode` 是联合类型，文件夹没有 url；改成按 `type === 'bookmark'` 收窄后才对。
- Outcome: done

## 2. 管理器「导出到文件」

- Did: 消息 `library:exportFile` → `{ html, count }`；按钮生成 Blob + `<a download>`，文件名 `pockmark-YYYY-MM-DD.html`；空库给提示不下载。
- Evidence: `PASS library exports a Netscape file — {"count":5,"netscape":true,"hasSvelte":true}`；`PASS export-to-file button reports the count`。
- Outcome: done

## 3. 导入页的浏览器导入

- Did: 导入页空草稿态顶部加一块「从当前浏览器导入」，走已有的 `library:importBrowser`，完成后刷新快照并显示条数。
- Evidence: 冒烟里这一页点完后显示「浏览器里没有新的书签可导入」——因为前面步骤已经把浏览器书签导过一遍，**这正是正确形态**。
- 教训：第一次断言只认「已从浏览器导入」，于是把"没有新的"误判为失败。断言要么接受两种正确形态，要么造一条新数据。
- Outcome: done

## 4. 门禁

- `check` 0/0 · `test` 277 passed · `build` 244.94 kB · 冒烟 29 passed / 0 failed / 3 skipped（本轮新增 3 条）。
