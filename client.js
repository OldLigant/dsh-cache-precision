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
 * integer-only formatter, so they stop at whole percent. The plugin draws
 * those two figures itself, beside the skin's own hidden ones, with the
 * pill's rough reading (one decimal, extended only as far as a sub-100
 * value needs). They are read off the skin's own markers and by structure
 * alone — no version is asked — and a marker that is not there means the
 * skin is not on the page, or no longer draws that surface: the skin's own
 * reading stands.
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
    // dsh-claude-style surfaces (verified against 0.17.0 and the 0.19.2
    // source; the same shape holds back to 0.13.3).
    //
    // The skin draws the session's numbers itself, so the host's own stats
    // row and its two session dialogs are hidden while it is on the page and
    // the reading lives on markers of the skin's own: the usage block it
    // appends to the host's context popover (`data-dsh-claude-context-stats`)
    // and, when the numbers are asked onto a line of their own or into the
    // compact footer, that line under the composer
    // (`data-dsh-claude-inline-stats`).
    //
    // A figure is written by the skin with a compare-and-rewrite: it reads the
    // words already in the element and rewrites them whenever they differ —
    // once per frame while a reading travels to its new value, and once per
    // pass that finds one. A precise number written into that element
    // therefore never survives; the skin's whole-percent reading takes it back
    // on the next frame. So the plugin draws the figure itself: an element of
    // the skin's own kind and class, placed where the figure stood, with the
    // skin's element hidden behind it. The skin keeps writing into a node
    // nothing shows, the reader sees the precise reading, and the element
    // keeps the skin's own look because it carries the skin's own class.
    //
    // Recognition is by structure alone — the skin's markers, then the host's
    // own cache-hit words beside the figure, then a figure still shaped like a
    // percentage — never by a version number. Anything unrecognized is left
    // untouched: the skin's reading stands as it drew it, and a figure already
    // drawn is handed back. A row whose label is there while its figure is not
    // where this build looks for it is the drift worth naming, and one warning
    // says so.
    // ---------------------------------------------------------------------

    var SKIN_BLOCK = '[data-dsh-claude-context-stats]'
    var SKIN_ITEM = '.dsh-claude-context-stats-item'
    var SKIN_ITEM_LABEL = '.dsh-claude-context-stats-label'
    var SKIN_ITEM_FIGURE = '.dsh-claude-context-stats-value'
    var SKIN_INLINE = '[data-dsh-claude-inline-stats]'
    // The inline line's measuring twin is out of flow and holds no reading of
    // its own; drawing over it would change the width a fit measures.
    var SKIN_INLINE_PROBE = 'data-dsh-claude-inline-probe'
    var SKIN_SEGMENT = '.dsh-claude-inline-seg'
    var SKIN_SEGMENT_LABEL = '.dsh-claude-inline-label'
    var SKIN_SEGMENT_FIGURE = '.dsh-claude-digit-group'
    /** On the element the plugin draws, and on the skin's figure it stands in front of. */
    var OWN_FIGURE = 'data-dsh-cache-precision-figure'
    var HIDDEN_FIGURE = 'data-dsh-cache-precision-hidden'
    /** A percentage as the skin writes one: digits, optionally a sign. */
    var PERCENT_TEXT = /^\d+(?:\.\d+)?%?$/

    /**
     * The reading to draw for a ratio on a skin figure, or null when that
     * figure is not one this build recognizes. The skin writes whole percent —
     * the largest unit a partial hit reaches, ties rounded up and never 100 —
     * so a figure is digits alone or digits with the sign; anything else means
     * the row stopped holding a percentage and is left alone.
     */
    function skinPercentText(percent, shown) {
      if (!Number.isFinite(percent)) return null
      var text = String(shown === undefined || shown === null ? '' : shown).trim()
      if (!PERCENT_TEXT.test(text)) return null
      return formatPercent(percent, 1)
    }

    /** Whether a row's label is the cache hit, whatever figure stands beside it. */
    function hasHitLabel(row, labelSelector) {
      var label = row.querySelector(labelSelector)
      return label !== null && HIT_LABELS.indexOf((label.textContent || '').trim()) >= 0
    }

    /** The figure of a cache-hit row, or null for any other row. */
    function skinRowFigure(row, labelSelector, figureSelector) {
      if (!hasHitLabel(row, labelSelector)) return null
      return row.querySelector(figureSelector)
    }

    /** The element this plugin draws for one skin figure, or null before it has. */
    function ownFigure(figure) {
      var next = figure.nextElementSibling
      return next !== null && next.hasAttribute(OWN_FIGURE) ? next : null
    }

    /**
     * Draw one reading where a skin figure stands: the skin's own element is
     * hidden behind the plugin's, so nothing the skin writes reaches the page.
     * Returns whether the page changed.
     */
    function drawFigure(figure, text) {
      var ours = ownFigure(figure)
      if (ours === null) {
        var parent = figure.parentElement
        if (parent === null) return 0
        ours = document.createElement(figure.tagName)
        ours.className = figure.className
        ours.setAttribute(OWN_FIGURE, '')
        parent.insertBefore(ours, figure.nextSibling)
        figure.style.display = 'none'
        figure.setAttribute(HIDDEN_FIGURE, '')
      }
      if (ours.textContent === text) return 0
      ours.textContent = text
      return 1
    }

    /** Hand one figure back to the skin: its element shown again, the plugin's gone. */
    function releaseFigure(figure, ours) {
      if (ours.parentElement !== null) ours.parentElement.removeChild(ours)
      figure.style.removeProperty('display')
      figure.removeAttribute(HIDDEN_FIGURE)
    }

    /** Hand every figure back, for a plugin that is being taken off the page. */
    function releaseSkinFigures() {
      if (typeof document === 'undefined') return
      var hidden = document.querySelectorAll('[' + HIDDEN_FIGURE + ']')
      for (var i = 0; i < hidden.length; i++) {
        hidden[i].style.removeProperty('display')
        hidden[i].removeAttribute(HIDDEN_FIGURE)
      }
      var ours = document.querySelectorAll('[' + OWN_FIGURE + ']')
      for (var j = 0; j < ours.length; j++) {
        if (ours[j].parentElement !== null) ours[j].parentElement.removeChild(ours[j])
      }
    }

    /**
     * Patch one row's figure, counting the drift: a row whose label is the
     * cache hit while its figure cannot be drawn — no figure element, or one
     * that no longer holds a percentage. A figure already drawn is handed back
     * when that happens, so a skin that moved on gets its own reading back.
     */
    function patchSkinRow(row, labelSelector, figureSelector, value, sign, result) {
      var figure = skinRowFigure(row, labelSelector, figureSelector)
      if (figure === null) {
        if (hasHitLabel(row, labelSelector)) result.labelOnly++
        return
      }
      // A figure the skin has not written yet says nothing either way.
      var shown = (figure.textContent || '').trim()
      if (shown === '') return
      var reading = skinPercentText(value.percent, shown)
      var ours = ownFigure(figure)
      if (reading === null) {
        if (ours !== null) releaseFigure(figure, ours)
        result.labelOnly++
        return
      }
      result.changed += drawFigure(figure, reading + sign)
    }

    /** Every cache-hit figure the skin draws, in both places it draws them. */
    function patchSkinSurfaces(value, root) {
      var result = { changed: 0, labelOnly: 0, seen: 0 }
      var blocks = root.querySelectorAll(SKIN_BLOCK)
      for (var i = 0; i < blocks.length; i++) {
        result.seen++
        var rows = blocks[i].querySelectorAll(SKIN_ITEM)
        for (var j = 0; j < rows.length; j++) {
          patchSkinRow(rows[j], SKIN_ITEM_LABEL, SKIN_ITEM_FIGURE, value, '%', result)
        }
      }
      var lines = root.querySelectorAll(SKIN_INLINE)
      for (var k = 0; k < lines.length; k++) {
        if (lines[k].hasAttribute(SKIN_INLINE_PROBE)) continue
        result.seen++
        var segments = lines[k].querySelectorAll(SKIN_SEGMENT)
        for (var l = 0; l < segments.length; l++) {
          patchSkinRow(segments[l], SKIN_SEGMENT_LABEL, SKIN_SEGMENT_FIGURE, value, '', result)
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
        'recognize (verified against dsh-claude-style 0.17.0 and the 0.19.2 source); leaving the reading to the skin.',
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
          releaseSkinFigures()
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
