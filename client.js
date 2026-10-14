/* dsh-cache-precision client half: in-place precise cache-hit percentage.
 *
 * dsh 0.1.5-rc.2 shows the cache hit in three places: the usage pill's
 * label ("缓存命中 97%") under the composer, the pill's Token-usage
 * dialog, and each turn's 本轮用量 dialog. The pill label is the rough
 * reading and keeps one decimal; both detail dialogs always show exactly
 * one more decimal than that rough reading — a detail should be the more
 * detailed one. Everywhere the precision extends just enough that a value
 * below 100% never round-displays as 100% — the ladder dsh's own formatter
 * follows. The session dialog is patched from the tokenUsage projection;
 * the per-turn dialog is recomputed from the exact bucket counts it
 * already displays.
 *
 * A skin that draws the session's numbers itself — dsh-claude-style —
 * keeps the reading on surfaces of its own: the usage block inside the
 * host's context popover, and the statistics line under the composer while
 * that position is chosen. Those carry the skin's own copy of the host's
 * integer-only formatter, so they stop at whole percent. They are read off
 * the skin's own markers and by structure alone — no version is asked —
 * and each is written with the pill's rough reading (one decimal, extended
 * only as far as a sub-100 value needs). A marker that is not there means
 * the skin is not on the page, or no longer draws that surface: nothing is
 * written and the skin's own reading stands, which is why a skin update
 * can never leave half a figure behind.
 */

window.__ModuleLoader__.load({
  id: 'dsh-cache-precision',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')

    // float64 stays faithful to ~14 significant digits, so 12 decimals is
    // the last place a near-100 percentage can still be told apart from 100.
    var MAX_PERCENT_DIGITS = 12

    function percentDigits(percent, baseDigits) {
      var digits = Math.max(0, Math.min(MAX_PERCENT_DIGITS, baseDigits))
      while (digits < MAX_PERCENT_DIGITS && percent < 100 && Number(percent.toFixed(digits)) >= 100) {
        digits++
      }
      return digits
    }

    function formatPercent(percent, baseDigits) {
      return percent.toFixed(percentDigits(percent, baseDigits))
    }

    // Detail surfaces show exactly one more decimal than the rough reading
    // of the same value, so a detail is always the more detailed one.
    function formatDetailPercent(percent, baseDigits) {
      return percent.toFixed(Math.min(MAX_PERCENT_DIGITS, percentDigits(percent, baseDigits) + 1))
    }

    function cacheHitPercent(usage) {
      if (!usage) return null
      var denominator =
        (Number(usage.uncachedInputTokens) || 0) +
        (Number(usage.cacheReadTokens) || 0) +
        (Number(usage.cacheWriteTokens) || 0)
      if (!(denominator > 0)) return null
      return {
        percent: ((Number(usage.cacheReadTokens) || 0) / denominator) * 100,
        hit: Number(usage.cacheReadTokens) || 0,
        input: denominator,
      }
    }

    var PILL_LABEL = /^(缓存命中|Cache hit)\s+\d+(?:\.\d+)?%$/
    var BARE_PERCENT = /^\d+(?:\.\d+)?%$/
    var HIT_LABELS = ['缓存命中', 'Cache hit']

    function patchTextNode(node, percent, baseDigits) {
      var text = node.nodeValue
      if (!text) return false
      var match = text.match(PILL_LABEL)
      if (!match) return false
      var next = match[1] + ' ' + formatPercent(percent, baseDigits) + '%'
      if (text === next) return false
      node.nodeValue = next
      return true
    }

    // The stats row elides with ellipsis when overlong; widen its root past
    // the chat content width (viewport-capped) so the readout stays whole.
    function widenStatsRoot(node) {
      var el = node.parentElement
      for (var depth = 0; el && depth < 6; depth++, el = el.parentElement) {
        var cls = typeof el.className === 'string' ? el.className : ''
        if (cls.indexOf('_root') < 0) continue
        var text = el.textContent || ''
        if (text.indexOf('缓存命中') < 0 && text.indexOf('Cache hit') < 0) return
        el.style.maxWidth = 'min(calc(var(--dsh-chat-content-width) + 260px), calc(100vw - 48px))'
        el.style.width = '100%'
        el.style.boxSizing = 'border-box'
        return
      }
    }

    // Rough surface: the pill label under the composer, one decimal.
    function patchPillLabels(value, root) {
      var changed = 0
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      var node
      while ((node = walker.nextNode())) {
        var text = node.nodeValue || ''
        if (PILL_LABEL.test(text)) widenStatsRoot(node)
        if (patchTextNode(node, value.percent, 1)) changed++
      }
      return changed
    }

    function hitRateDd(dl) {
      var rows = dl.children
      for (var i = 0; i < rows.length; i++) {
        var el = rows[i]
        if (el.tagName !== 'DT') continue
        var label = (el.textContent || '').trim()
        if (HIT_LABELS.indexOf(label) < 0) continue
        var dd = el.nextElementSibling
        if (dd && dd.tagName === 'DD') return dd
      }
      return null
    }

    function percentNode(dd) {
      var node = dd.firstChild
      while (node) {
        if (node.nodeType === Node.TEXT_NODE && BARE_PERCENT.test(node.nodeValue || '')) return node
        node = node.nextSibling
      }
      return null
    }

    function setPercentNode(node, text) {
      if (node.nodeValue === text) return 0
      node.nodeValue = text
      return 1
    }

    // Session Token-usage dialog: its rows mirror the tokenUsage projection,
    // so patch the hit rate straight from the projection at detail precision.
    function patchSessionDialog(value, root) {
      var dl = root.querySelector('dl[data-session-stats-usage]')
      if (!dl) return 0
      var dd = hitRateDd(dl)
      if (!dd) return 0
      var node = percentNode(dd)
      if (!node) return 0
      return setPercentNode(node, formatDetailPercent(value.percent, 1) + '%')
    }

    function exactCount(text) {
      var digits = (text || '').replace(/\D+/g, '')
      return digits === '' ? undefined : Number(digits)
    }

    function dialogBucketCounts(dl) {
      var counts = {}
      var rows = dl.children
      for (var i = 0; i < rows.length; i++) {
        var el = rows[i]
        if (el.tagName !== 'DT') continue
        var label = (el.textContent || '').trim()
        var dd = el.nextElementSibling
        if (!dd || dd.tagName !== 'DD') continue
        // exactCount folds "1,332,992 tok" to 1332992; the output row's
        // reasoning suffix never matters — the hit-rate math needs no output.
        if (label === '未缓存输入' || label === 'Uncached input') counts.uncached = exactCount(dd.textContent)
        else if (label === '缓存读取' || label === 'Cached input') counts.read = exactCount(dd.textContent)
        else if (label === '缓存写入' || label === 'Cache write') counts.write = exactCount(dd.textContent)
      }
      return counts
    }

    // Per-turn 本轮用量 dialog: the projection carries session totals, not
    // this turn's, so recompute the ratio from the exact bucket counts the
    // dialog itself displays — same denominator dsh uses (prompt-side input).
    function patchTurnDialogs(root) {
      var changed = 0
      var dialogs = root.querySelectorAll('dl[data-turn-usage-details]')
      for (var i = 0; i < dialogs.length; i++) {
        var dl = dialogs[i]
        var dd = hitRateDd(dl)
        if (!dd) continue
        var counts = dialogBucketCounts(dl)
        if (!(counts.read > 0)) continue
        var denominator = (counts.uncached || 0) + counts.read + (counts.write || 0)
        if (!(denominator > 0)) continue
        var node = percentNode(dd)
        if (!node) continue
        changed += setPercentNode(
          node,
          formatDetailPercent((counts.read / denominator) * 100, 1) + '%',
        )
      }
      return changed
    }

    // ---------------------------------------------------------------------
    // dsh-claude-style surfaces (verified against 0.13.3).
    //
    // The skin draws the session's numbers itself, so the host's own stats
    // row and its two session dialogs are hidden while it is on the page and
    // the reading lives on markers of the skin's own: the usage block it
    // appends to the host's context popover (`data-dsh-claude-context-stats`)
    // and, on the `inline` statistics position, the line under the composer
    // (`data-dsh-claude-inline-stats`). Both figures are per-character spans
    // (`dsh-claude-digit-group`), which is what carries the skin's own
    // pop-in animation, so a rewrite clones the skin's spans rather than
    // writing markup of its own.
    //
    // Recognition is by structure alone — the skin's markers, then the
    // host's own cache-hit words beside the figure — never by a version
    // number. Anything unrecognized is left untouched: the skin's reading
    // stands as it drew it. A figure that does not agree with the ratio this
    // pass read is skipped too, since a streaming frame moves the projection
    // between the skin's write and this one; a cache-hit row whose figure is
    // not where this build looks for it is the drift worth a warning, and one
    // warning says so.
    // ---------------------------------------------------------------------

    var SKIN_BLOCK = '[data-dsh-claude-context-stats]'
    var SKIN_ITEM = '.dsh-claude-context-stats-item'
    var SKIN_ITEM_LABEL = '.dsh-claude-context-stats-label'
    var SKIN_INLINE = '[data-dsh-claude-inline-stats]'
    // The inline line's measuring twin is out of flow and holds no reading of
    // its own; rewriting it would change the width a fit measures.
    var SKIN_INLINE_PROBE = 'data-dsh-claude-inline-probe'
    var SKIN_SEGMENT = '.dsh-claude-inline-seg'
    var SKIN_SEGMENT_LABEL = '.dsh-claude-inline-label'
    var SKIN_FIGURE = '.dsh-claude-digit-group'
    /** One character of a figure, as the skin draws the digits it writes. */
    var FIGURE_CHAR = /[0-9]/

    /**
     * The skin's reading for a ratio, or null when that figure is not this
     * ratio. The skin writes the largest whole percent a partial hit reaches
     * (ties rounded up, never 100), so a figure within one percent of the
     * ratio is that ratio; anything further off means the figure stopped
     * being the cache hit and is left alone.
     */
    function skinPercentText(percent, shown) {
      var text = String(shown === undefined || shown === null ? '' : shown)
      if (!FIGURE_CHAR.test(text)) return null
      var value = Number(text.replace(/[^0-9.]/g, ''))
      if (!Number.isFinite(value)) return null
      if (Math.abs(value - percent) >= 1) return null
      return formatPercent(percent, 1)
    }

    /**
     * Write one figure the way the skin writes it: one span per character,
     * cloned from the spans already in the group, the last two carrying the
     * skin's own stagger. A group whose characters are not spans keeps the
     * text it draws. Returns whether the figure was rewritten.
     */
    function writeFigure(group, text) {
      if ((group.textContent || '') === text) return 0
      var existing = []
      for (var i = 0; i < group.children.length; i++) existing.push(group.children[i])
      if (existing.length === 0) {
        group.textContent = text
        return 1
      }
      var digit = null
      var other = null
      for (var j = 0; j < existing.length; j++) {
        var own = existing[j].textContent || ''
        if (digit === null && FIGURE_CHAR.test(own)) digit = existing[j]
        if (other === null && !FIGURE_CHAR.test(own)) other = existing[j]
      }
      var next = []
      for (var k = 0; k < text.length; k++) {
        var char = text.charAt(k)
        var kept = existing[k]
        if (kept && (kept.textContent || '') === char) {
          next.push(kept)
          continue
        }
        var source = FIGURE_CHAR.test(char) ? digit : other
        if (source === null) source = existing[existing.length - 1]
        var span = source.cloneNode(false)
        span.textContent = char
        next.push(span)
      }
      for (var m = 0; m < next.length; m++) {
        var fromEnd = next.length - m
        if (fromEnd === 2) next[m].setAttribute('data-stagger', '1')
        else if (fromEnd === 1) next[m].setAttribute('data-stagger', '2')
        else next[m].removeAttribute('data-stagger')
      }
      group.replaceChildren.apply(group, next)
      return 1
    }

    /**
     * One surface's figure. The popover block writes the percent sign inside
     * the figure; the inline line keeps it in the words the host's template
     * puts after the number, so there the figure is the digits alone.
     */
    function patchSkinFigure(group, percent, sign) {
      var current = group.textContent || ''
      if (current.slice(current.length - sign.length) !== sign) return 0
      var shown = sign === '' ? current : current.slice(0, current.length - sign.length)
      var next = skinPercentText(percent, shown)
      if (next === null) return 0
      return writeFigure(group, next + sign)
    }

    /** Whether a row's label is the cache hit, whatever figure stands beside it. */
    function hasHitLabel(row, labelSelector) {
      var label = row.querySelector(labelSelector)
      return label !== null && HIT_LABELS.indexOf((label.textContent || '').trim()) >= 0
    }

    /** The figure of a row whose label is the cache hit, or null for any other row. */
    function skinRowFigure(row, labelSelector) {
      if (!hasHitLabel(row, labelSelector)) return null
      return row.querySelector(SKIN_FIGURE)
    }

    /**
     * Every cache-hit figure the skin draws. `labelOnly` counts the rows
     * whose label is the cache hit while no figure of the skin's was found
     * beside it — the one drift worth reporting, since the row is there and
     * its number is not where this build looks for it. A surface with no such
     * row at all (the skin's skeleton while the projections have not answered,
     * or a session that never billed) says nothing.
     */
    function patchSkinSurfaces(value, root) {
      var result = { changed: 0, labelOnly: 0 }
      var blocks = root.querySelectorAll(SKIN_BLOCK)
      for (var i = 0; i < blocks.length; i++) {
        var rows = blocks[i].querySelectorAll(SKIN_ITEM)
        for (var j = 0; j < rows.length; j++) {
          var group = skinRowFigure(rows[j], SKIN_ITEM_LABEL)
          if (group === null) {
            if (hasHitLabel(rows[j], SKIN_ITEM_LABEL)) result.labelOnly++
            continue
          }
          result.changed += patchSkinFigure(group, value.percent, '%')
        }
      }
      var lines = root.querySelectorAll(SKIN_INLINE)
      for (var k = 0; k < lines.length; k++) {
        if (lines[k].hasAttribute(SKIN_INLINE_PROBE)) continue
        var segments = lines[k].querySelectorAll(SKIN_SEGMENT)
        for (var l = 0; l < segments.length; l++) {
          var figure = skinRowFigure(segments[l], SKIN_SEGMENT_LABEL)
          if (figure === null) {
            if (hasHitLabel(segments[l], SKIN_SEGMENT_LABEL)) result.labelOnly++
            continue
          }
          result.changed += patchSkinFigure(figure, value.percent, '')
        }
      }
      return result
    }

    /** Reported once per page, so a skin that moved its figures is noticed without flooding the console. */
    var skinDriftReported = false

    function reportSkinDrift() {
      if (skinDriftReported) return
      skinDriftReported = true
      if (typeof console === 'undefined' || typeof console.warn !== 'function') return
      console.warn(
        '[dsh-cache-precision] dsh-claude-style draws a cache-hit row whose figure this build does not ' +
        'recognize (verified against dsh-claude-style 0.13.3); leaving the reading to the skin.',
      )
    }

    function applyPatch(usage, root) {
      var value = cacheHitPercent(usage)
      if (!value || !root || typeof document === 'undefined') return 0
      var changed = patchPillLabels(value, root)
      changed += patchSessionDialog(value, root)
      changed += patchTurnDialogs(root)
      var skin = patchSkinSurfaces(value, root)
      changed += skin.changed
      if (skin.labelOnly > 0) reportSkinDrift()
      return changed
    }

    function PatchEntry(props) {
      var useProjection = props.useProjection
      var usage = useProjection ? useProjection('tokenUsage') : undefined
      var rootRef = React.useRef(null)

      React.useLayoutEffect(function () {
        var root = document && document.body ? document.body : null
        var timer = null

        function scan() {
          applyPatch(usage, root)
        }

        scan()
        var observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(function () {
          if (timer !== null) return
          timer = setTimeout(function () {
            timer = null
            scan()
          }, 100)
        })
        if (observer && root) observer.observe(root, { childList: true, subtree: true, characterData: true })

        return function () {
          if (timer !== null) clearTimeout(timer)
          if (observer) observer.disconnect()
        }
      }, [usage])

      return null
    }

    var inject = ['slots']

    function apply(ctx) {
      ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register(
        { name: 'conversation.composer.dock', id: 'cache-precision-patch', order: 99, label: '' },
        PatchEntry,
      ))
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
