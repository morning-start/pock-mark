# Caption: 设置入口图标改成齿轮

- Task: 用户指出顶栏进入设置页的图标"太奇怪"，应该是常规齿轮图标。
- Saw: `App.svelte` 里那个 SVG 是"圆 + 八条射线"——即太阳/亮度图标，不是齿轮；放在主题切换旁边，两种图标语义还打架（主题用的是 ☀/☾）。
- Decided: 换成标准齿轮（Feather 风格的 cog），保持 16px、1.7 描边、`currentColor`，与其它顶栏图标同一套参数；只改图形，不动链接与无障碍标签。
- Evidence: `bun run check` 0/0；`bun run build` 239.17 kB；1400×900 截图里顶栏右端是齿轮图标（`pock-smoke-gear-demo.png`）。
- Outcome: done
