# Pockmark 设计稿规矩

- 所有屏共用一个 `mock.json` 当唯一数据源，页面不自己用 localStorage 存状态。
- 模板（`data-mock-each` + `<template>`）里不要写 `{{…}}` 字面量，也不要用组件参数传动态值；文字一律用 `data-mock-text`，勾选态用 `data-mock-attr="checked: 字段"`。
- `data-mock-text` 不支持 `|` 默认值写法，也不支持在 `data-mock-attr` 里设 `style`；进度条这类宽度用脚本写。
- 数据模型要跟代码对齐：勾选是 `picked`、可点性是 `checked`，目录存路径（`开发 / 前端框架`）而不是目录 id。
- 底部状态条属于窗口壳，放在 `.body` 之后、`.main` 之外，保证永远压在内容下面。
- 拖拽换文件夹：拖起的行在数据里记 `ui.dragging`，松手把目标路径写回那条书签的 `folder`，并发一条可撤销的 toast。
- 右键菜单在书签行上打开，位置贴指针；点别处、按 Esc、换页都会关掉。
- 冲突箱的「先看看差在哪」展开 `syncDiff` 明细，勾选表示保留这一条改动；没有勾的被另一边覆盖。