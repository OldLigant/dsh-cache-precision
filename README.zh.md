# dsh-cache-precision

[English](README.md) | 中文

> **Fork 说明。** 本仓库是
> [Cheng-cheng9669/dsh-cache-precision](https://github.com/Cheng-cheng9669/dsh-cache-precision)
> 的 fork,在精度策略上与上游做了不同的取舍,见
> [与上游的不同](#与上游的不同)。

对 DSH Web composer 上所有出现缓存命中率的地方做**原位**自适应精度改写。
针对 0.1.5-rc.2 的极简 pills 统计行;旧的整行 StatsLine 构建下,标签改写
依然生效。

1. **用量 pill 标签**(`6.8M tok · 缓存命中 97%`)是粗略的一瞥读数——
   原位改写为 **1 位小数**(`缓存命中 96.96%` → `缓存命中 97.0%`)。
   缓存一旦热起来,整数部分就不再变化了:从 99% 爬到 99.5% 花的时间,
   有时比从 0 爬到 99% 的整个过程还长;1 位小数足以看见这段爬行,又不至于
   把一瞥变成细看。

2. **两个用量详情弹窗**——pill 点开的会话级"Token 用量"弹窗和每轮的
   "本轮用量"弹窗——才是真正查看数字的地方,所以它们对同一个数值**永远
   比 pill 标签多一位小数**:"详情"就应当是更详细的那一个,而不是重复
   粗略读数。内置的会话弹窗在这里只显示整数,每轮弹窗只有 1 位;都改写
   为踩在 pill 上面一级的台阶——pill 在 100% 附近升到 2 位时,弹窗随之
   升到 3 位。

3. **所有地方都保持自适应精度。** 只要当前位数会把不足 100% 的值四舍五入
   显示成 `100%`,就加一位——1 位基准下达到 99.95% 显示 2 位,达到
   99.995% 显示 3 位,以此类推,直到浮点数还能可靠区分的上限(12 位);
   真正的 100% 保持朴素显示。"没全部命中就绝不能显示 100%" 这条规则不是
   我们发明的:dsh 自己的缓存命中率格式化逻辑(deepseek-harness 源码中
   `packages/client/ui-chat/src/client/chat/token-format.ts` 的
   `formatCacheHitPercent`)就是这么做的。缓存有多少,就汇报多少。

4. **自己画数字的皮肤。** Claude Code 皮肤(dsh-claude-style)会把宿主的统计
   行与两张会话级统计弹窗藏起来,并自留了一份宿主那套只到整数的格式化逻辑,
   所以它塞进上下文弹层里的用量块、以及它在输入卡片下面画的那一行统计,都停在
   整数百分比。皮肤写一个数字的方式是「与元素里现成的字比较、不同才写」,而且
   读数移动时每一帧都写一次——所以写进那个元素的精确数字,下一帧就会被它自己的
   整数读数收回。插件改为自己画这个数字:在原来的位置放一个同标签、同类的元素
   (类名沿用皮肤自己的),把皮肤那个元素藏在后面,里面是与 pill 相同的粗略
   读数——1 位小数,只有不足 100% 的值才继续加深。皮肤照旧往一个看不见的节点里
   写,画出来的数字因为带着皮肤自己的类名,观感与皮肤原样一致。

辨认只按结构、不问版本号:皮肤自己的标记、数字旁边宿主的「缓存命中」文案、以及
一个仍然像百分比的数字。皮肤没有画出来的面、或数字已不再是百分比的那一面,整个
保持不动,读数就是皮肤自己的读数;已经画上去的,一旦不再像百分比就交还给它。这
种漂移会打一次 console 警告。本构建核对过的皮肤版本是 dsh-claude-style 0.17.0
与 0.19.2 的源码。

会话弹窗直接从 dsh 读取的同一个 `tokenUsage` 投影改写;每轮弹窗则用它
自己显示的精确分桶数字反算,和所在行的数字保持自洽。统计行同时加宽到
聊天内容宽度之外(以视口为上限),更长的读数不会被折叠成省略号;一切
都在 React 重新渲染后自动重新应用。

## 与上游的不同

- 上游在单一的统计行上任何时候都显示 **3** 位小数;本 fork 改为按显示面
  分精度:粗略的 pill 标签 1 位,详情弹窗 2 位——小数位应当出现在有
  信息量的地方,而不是处处都是。
- 动态精度的阶梯刻意沿用 dsh 官方 statline 的格式化逻辑:缓存有多少
  汇报多少,不能没全部命中就给 100%。

## 兼容性

`package.json` 的 `engines.dsh` 声明 DSH 运行时范围 `>=0.2.2-rc.5 <0.5.0-0`；
预发布版本计入匹配，因此 `0.2.2-rc.5`、`0.3.x` 与 `0.4.x`（含 `0.3.0-rc.x`、
`0.4.0-rc.1`）均可加载。`0.3.0-rc.2` 已核对：宿主统计 pill 的 `stats.cacheHit` 文案、
`data-session-stats-usage`、`data-turn-usage-details`，以及 `dsh-claude-style`
0.23.2 的 `data-dsh-claude-context-stats` / item / label / value / section 标记
仍在。`0.3.0-rc.2` 移除的 `@deepseek-ai/dsh-client-ui-rewind` 不在本插件依赖内。

`0.4.0-rc.1` 已按源码复核：composer dock 条目仍收到会话标准 props
（`useProjection`，取 `tokenUsage` 投影），`StatsPills` 与 `TurnUsagePanel`
仍以 `dl > dt + dd` 渲染 `data-session-stats-usage` / `data-turn-usage-details`，
`stats.cacheHit` 与 `message.turnUsage.*` 的中英文文案未变。宿主 composer 的 DOM
增加了包装层并调整了输入框布局；本机已安装的 `dsh-claude-style` 0.23.2 包中仍能找到
上述标记名，但该皮肤本身尚未针对 `0.4.0-rc.1` 复核。源码层面的挂载点仍能对上，但
**实际渲染外观与加宽后的统计行尚未在 0.4.0-rc.1 页面里实看**。

## 安装

```sh
dsh plugin --profile web add github:OldLigant/dsh-cache-precision
```

安装后重启 `dsh web`。以后更新:

```sh
dsh plugin --profile web update dsh-cache-precision
```

包是纯 JavaScript、无构建步骤,不需要在 profile 的 `pnpm-workspace.yaml`
里 allowlist 任何构建脚本。

## 测试

```sh
npm test
```
