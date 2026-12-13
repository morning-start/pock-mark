# Caption: 冲突箱「反选」点不动

- Task: 用户截图冲突箱并说"点不动"。核对代码找到真实 bug：`反选` 的实现是 **先 `kept.clear()` 再判断 `!kept.has(key)`**，清空之后每一行都不在集合里，于是"反选"永远等于"全选"——全部勾选时看起来完全没反应。
- Criteria:
  1. `全选 → 反选` 必须把选择清空（4 → 0）。
  2. 其余冲突流程不退化：单列三色、逐条并入仍通过。
  3. 门禁全绿。
- Gate: `node scripts/cdp-smoke.mjs --conflict yes` + `bun run test/check/build`
- Flow: 改代码

## Plan

- [x] 1. 修 `反选`：先算出补集再替换
- [x] 2. 冒烟加"反选清空"断言，并用真实标签数点按钮（不再写死条数）
- [x] 3. 全量门禁

## 1. 根因

```js
kept.clear();
for (const row of remote) if (!kept.has(row.key)) kept.add(row.key);   // 永远全选
```

## 2. 修法

先构造补集 `next`，再替换：

```js
const next = new SvelteSet<string>();
for (const row of remote) if (!kept.has(row.key)) next.add(row.key);
kept.clear();
for (const key of next) kept.add(key);
```

## 3. 证据

```
PASS  invert clears the whole selection   — 3 → 0
PASS  keep-selected merges the picked remote changes — rows=3
PASS  single column, three colours, folder paths
PASS  conflict details expand
```

探针也修了两处自身问题：
- 初始状态是"0 条已勾选"，所以顺序改成 **先全选、再反选**，否则测的是"空集取反=全选"。
- 合并按钮的文案里带条数，写死 `2 条` 会随 dev 服务器历史数据漂移；改成读当前标签再点。

## 未验证

- 279 条那种规模下点击的**响应时间**没量（每行一个 checkbox，渲染 279 行本身应无压力）。
- 用户看到的"未勾选的 0 条将被覆盖"文案在反选后应变成"N 条将被覆盖"——本轮只断言了勾选数，没断言这句。
