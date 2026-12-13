# Caption: Batch 13 · 3000 条规模压测与写入合并

- Task: 设计 07 的 Batch 13——库规模没有数字。先测量，再只改真正的瓶颈。
- Criteria:
  1. 3000 条：首次渲染 < 1.5s、单次落库 < 300ms、一次 3000 条导入 < 30s。
  2. 数字有前后对比，不是估算。
  3. 语义不变：URL 去重、文件夹复用、撤销、同步读取都不受影响。
- Gate: `--bench` 探针 + `bun run test/check/build` + 冒烟
- Flow: 改代码

## Plan

- [x] 1. 冒烟加 `--bench N`：量导入耗时、首屏渲染、单次落库、DOM 行数 | 检查：600 与 3000 各跑一次
- [x] 2. 定位瓶颈 → 库写入合并（flushLibrary）
- [x] 3. 单测证明"200 次创建只写 1 次" | 检查：2 passed
- [x] 4. 复测 + 全量门禁

## 1. 基线（改之前）

```
600 条:  seed 1652ms · render 89ms  · single 10ms
3000 条: seed 62947ms · render 627ms · single 44ms
```

3000 条 **62.9 秒**，超出 DoD 的 30 秒一倍多。根因在 `src/lib/library/store.ts`：
每个 `api.create` 都 `mutate → persist`，而 persist 序列化**整棵树**——3000 条就是 3000 次全量写，O(n²)。

## 2. 修法：合并写入，但回复前一定落盘

- store: `mutate` 只改内存 + 标脏 + 排一次 `setTimeout(0)` 的 flush；新增 `flushLibrary()`。
- background: 所有会写库的消息（apply / 浏览器导入 / 去重）在**回复之前** `await flushLibrary()`。
  这样持久性与以前一致（回复即已落盘），只是同一批里只写一次。
- 语义没动：`getTree` 读的是内存缓存，diff/同步/撤销看到的树完全一样。

## 3. 复测（改之后）

```
3000 条: seed 47ms · render 387ms · single 42ms · DOM rows 3000
```

| 指标 | 前 | 后 | DoD |
| --- | --- | --- | --- |
| 导入 3000 条 | 62,947ms | **47ms** | < 30s ✅ |
| 首屏渲染 | 627ms | **387ms** | < 1.5s ✅ |
| 单次落库 | 44ms | 42ms | < 300ms ✅ |

## 4. 单测

`tests/library-write-batch.test.ts` 2 passed：
- 200 次 `create` → 最多 2 次写，`flushLibrary()` 后恰好 1 次；
- 落盘之前 `getTree()` 已能看到新数据（缓存先于持久化生效）。

## 未验证

- 3000 条时**导入向导的勾选树**没量（只量了库写入与列表渲染）；文件解析 + 树的渲染是另一条路径。
- 搜索输入 3000 条时的每次击键延迟没量。
- Firefox 下没跑（构建产物不同）。
