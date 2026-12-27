# dsh-cache-precision

English | [中文](README.zh.md)

> **Fork note.** This repository is a fork of
> [Cheng-cheng9669/dsh-cache-precision](https://github.com/Cheng-cheng9669/dsh-cache-precision),
> maintained here with a different precision policy — see
> [Differences from upstream](#differences-from-upstream).

Adaptive-precision cache-hit readouts for the DSH Web composer, everywhere
the hit rate shows up. Targeting the 0.1.5-rc.2 stats pills; on older
builds with the single StatsLine row the label rewrite still applies.

1. **The usage pill label** (`6.8M tok · 缓存命中 97%`) is the rough,
   at-a-glance reading — rewritten in place to **one decimal**
   (`缓存命中 96.96%` -> `缓存命中 97.0%`). Once the cache has warmed up,
   the integer part stops moving: climbing from 99% to 99.5% can easily
   take longer than the entire initial climb to 99%, and one decimal keeps
   that crawl visible without turning a glance into a detail view.

2. **Both usage dialogs** — the pill's session-wide Token-usage dialog and
   each turn's 本轮用量 dialog — are where you actually inspect the
   numbers, so they always show **exactly one more decimal than the pill
   label** for the same value: a detail should be the more detailed
   reading, not repeat it. The built-in session dialog shows an integer
   there and the per-turn dialog only one; both are rewritten to sit one
   step above the pill, and when the pill climbs to two decimals near
   100%, the dialogs climb with it to three.

3. **Adaptive precision everywhere.** On every surface, extra decimals are
   added exactly when the current precision would round-display a sub-100
   hit rate as `100%` — from 99.95% at one base decimal it shows two, from
   99.995% three, and so on, up to what float64 can still distinguish
   (12 decimals). A true 100% keeps the plain reading. That "never show
   100% unless it is 100%" rule is not our invention: it is how DSH's own
   cache-hit formatter behaves (`formatCacheHitPercent` in
   `packages/client/ui-chat/src/client/chat/token-format.ts` of the
   deepseek-harness sources). The cache is reported as it is.

4. **Skins that draw the numbers themselves.** The Claude Code skin
   (dsh-claude-style) hides the host's stats row and both session dialogs and
   keeps its own copy of the host's integer-only formatter, so the usage block
   it puts inside the context popover and the statistics line it draws under
   the composer stop at whole percent. The skin writes a figure by comparing
   the words already in the element with the reading it has, and it writes
   once per frame while a reading travels to its new value — so a precise
   number written into that element is taken back on the next frame. The
   plugin draws the figure itself instead: an element of the skin's own kind
   and class where the figure stood, with the skin's element hidden behind it,
   carrying the pill's rough reading (one decimal, extended only as far as a
   sub-100 value needs). The skin keeps writing into a node nothing shows, and
   the drawn figure keeps the skin's own look because it carries the skin's
   own class.

Recognition is by structure alone, never by version: the skin's own markers,
the host's cache-hit words beside the figure, and a figure still shaped like a
percentage. A surface the skin does not draw, or a figure that no longer holds
a percentage, is left untouched whole — the skin's own reading stands — and a
figure already drawn is handed back when it stops looking like one. One console
warning names that drift. This build was verified against dsh-claude-style
0.17.0 and the 0.19.2 source.

The session dialog is patched from the same `tokenUsage` projection dsh
reads; the per-turn dialog is recomputed from the exact bucket counts it
already displays, so it stays consistent with the row it sits in. The
stats row is also widened past the chat content width (viewport-capped) so
the longer readout is not collapsed into an ellipsis, and everything
re-applies automatically after React re-renders.

## Differences from upstream

- Upstream always shows **three** decimals on the single stats row. We
  split precision by surface instead: one decimal for the rough pill
  label, two in the detail dialogs — extra digits should appear where they
  carry information, not everywhere at once.
- The dynamic-precision ladder deliberately follows DSH's own statline
  formatter: report the cache as it is; a rate that has not fully hit must
  never read as 100%.

## Compatibility

`engines.dsh` in `package.json` declares the supported DSH runtime range
`>=0.2.2-rc.5 <0.5.0-0`; prereleases participate in matching, so
`0.2.2-rc.5`, `0.3.x` and `0.4.x` (including `0.3.0-rc.x` and `0.4.0-rc.1`)
load. `0.3.0-rc.2` was re-verified: the host `stats.cacheHit` copy,
`data-session-stats-usage`, `data-turn-usage-details`, and
`dsh-claude-style` 0.23.2's `data-dsh-claude-context-stats` / item / label /
value / section markers remain. The `@deepseek-ai/dsh-client-ui-rewind` removed
in `0.3.0-rc.2` is not a dependency of this plugin.

`0.4.0-rc.1` was re-verified against its source: the composer dock entry still
receives the session standard props (`useProjection`, for the `tokenUsage`
projection), `StatsPills` and `TurnUsagePanel` still render
`data-session-stats-usage` / `data-turn-usage-details` as `dl > dt + dd`, and
the `stats.cacheHit` and `message.turnUsage.*` zh/en labels are unchanged. The
composer DOM gained wrappers and a wider-input layout change, and the locally
installed `dsh-claude-style` 0.23.2 bundle still contains the marker names
above, but that skin has not been re-verified against `0.4.0-rc.1`. The
source-level hooks still line up, but **the actual rendered appearance and
widened stats row have not been checked live on 0.4.0-rc.1 yet**.

## Install

```sh
dsh plugin --profile web add github:OldLigant/dsh-cache-precision
```

Restart `dsh web`. To pick up later changes, re-run the install spec through
`dsh plugin --profile web update dsh-cache-precision`.

The package is plain JavaScript with no build step, so nothing needs to be
allowlisted under the profile's `pnpm-workspace.yaml`.
