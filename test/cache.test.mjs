import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cacheHitPercent,
  formatPercent,
  formatDetailPercent,
  percentDigits,
  skinPercentText,
  MAX_PERCENT_DIGITS,
} from '../index.js'

test('defaults to one decimal, the rough pill reading', () => {
  const usage = { uncachedInputTokens: 1000, cacheReadTokens: 123, cacheWriteTokens: 0 }
  assert.equal(cacheHitPercent(usage), (123 / 1123 * 100).toFixed(1))
})

test('includes cache-write tokens in the denominator like DSH', () => {
  const usage = { uncachedInputTokens: 100, cacheReadTokens: 100, cacheWriteTokens: 800 }
  assert.equal(cacheHitPercent(usage), '10.0')
})

test('detail dialogs request two decimals through the base digits', () => {
  assert.equal(formatPercent(123 / 1123 * 100, 2), (123 / 1123 * 100).toFixed(2))
  assert.equal(formatPercent(123 / 1123 * 100, 1), (123 / 1123 * 100).toFixed(1))
})

test('detail format shows exactly one more decimal than the rough reading', () => {
  assert.equal(percentDigits(97.34, 1), 1)
  assert.equal(formatDetailPercent(97.34, 1), '97.34')
  assert.equal(percentDigits(99.96, 1), 2)
  assert.equal(formatDetailPercent(99.96, 1), '99.960')
  assert.equal(percentDigits(99.995, 1), 3)
  assert.equal(formatDetailPercent(99.995, 1), '99.9950')
})

test('detail format follows the rough ladder one step behind', () => {
  // The pill extends to five digits at 99.99997%, so the detail shows six.
  const usage = { uncachedInputTokens: 30, cacheReadTokens: 99999970, cacheWriteTokens: 0 }
  assert.equal(cacheHitPercent(usage), '99.99997')
  assert.equal(formatDetailPercent((99999970 / 100000000) * 100, 1), '99.999970')
})

test('true 100% reads one decimal outside and two in details', () => {
  assert.equal(formatPercent(100, 1), '100.0')
  assert.equal(formatDetailPercent(100, 1), '100.00')
})

test('detail format never round-displays a sub-100 value as 100% either', () => {
  for (let miss = 1; miss <= 40; miss++) {
    const percent = (1 - miss / 1e6) * 100
    const text = formatDetailPercent(percent, 1)
    assert.equal(Number(text) < 100, true, `${percent} displayed as ${text}%`)
  }
})

test('detail digits meet the rough reading at the float64 cap', () => {
  assert.equal(formatDetailPercent(25, 99), formatPercent(25, 99))
  assert.equal(formatDetailPercent(25, 99), '25.000000000000')
})

test('returns null when no input was billed', () => {
  assert.equal(cacheHitPercent(null), null)
  assert.equal(cacheHitPercent({}), null)
  assert.equal(cacheHitPercent({ uncachedInputTokens: 0, cacheReadTokens: 0 }), null)
})

test('extends decimals once the base precision would round up to 100%', () => {
  // 99.9955% reads as "100.0%" at one decimal, so more digits are added.
  const usage = { uncachedInputTokens: 9, cacheReadTokens: 199991, cacheWriteTokens: 0 }
  assert.equal(cacheHitPercent(usage), '99.996')
})

test('keeps extending one digit at a time below 100%', () => {
  // 99.99997% still rounds to 100.0% at one decimal; five digits resolve it.
  const usage = { uncachedInputTokens: 30, cacheReadTokens: 99999970, cacheWriteTokens: 0 }
  assert.equal(cacheHitPercent(usage), '99.99997')
})

test('stays within the supported precision for very high hit rates', () => {
  // 99.9999999995% needs ten decimals, under the float64-faithful cap.
  const usage = { uncachedInputTokens: 5, cacheReadTokens: 999999999995, cacheWriteTokens: 0 }
  assert.equal(cacheHitPercent(usage), '99.9999999995')
  assert.equal(MAX_PERCENT_DIGITS, 12)
})

test('true 100% keeps the default one decimal', () => {
  const usage = { uncachedInputTokens: 0, cacheReadTokens: 500, cacheWriteTokens: 0 }
  assert.equal(cacheHitPercent(usage), '100.0')
})

test('far-below-100 values stay compact', () => {
  const usage = { uncachedInputTokens: 3, cacheReadTokens: 1, cacheWriteTokens: 0 }
  assert.equal(cacheHitPercent(usage), '25.0')
})

test('base digits are clamped to the supported range', () => {
  assert.equal(formatPercent(25, -2), '25')
  assert.equal(formatPercent(25, 99), '25.000000000000')
})

test('formatPercent never round-displays a sub-100 value as 100%', () => {
  for (let base = 0; base <= 2; base++) {
    for (let miss = 1; miss <= 40; miss++) {
      const percent = (1 - miss / 1e6) * 100
      const text = formatPercent(percent, base)
      assert.equal(Number(text) < 100, true, `${percent} (base ${base}) displayed as ${text}%`)
    }
  }
})

test('a skin figure takes the rough reading, over the whole-percent value it shows', () => {
  // The skin writes the largest whole percent a partial hit reaches, ties
  // rounded up, so 83.558% reaches 84 there and reads 83.6 at one decimal.
  assert.equal(skinPercentText(83.558, '84'), formatPercent(83.558, 1))
  assert.equal(skinPercentText(83.558, '84'), '83.6')
  assert.equal(skinPercentText(99.6, '99.9'), '99.6')
  assert.equal(skinPercentText(97.34, '97'), '97.3')
})

test('a skin figure deepens exactly like the pill near 100%', () => {
  assert.equal(skinPercentText(99.96, '99.9'), '99.96')
  assert.equal(skinPercentText((99999970 / 100000000) * 100, '99.9'), '99.99997')
  assert.equal(skinPercentText(100, '100'), '100.0')
})

test('a skin figure reads the ratio, whatever whole-percent value the skin wrote', () => {
  // The skin writes an interpolated whole percent while a reading travels to
  // its new value, so the figure's own number says nothing about the ratio.
  assert.equal(skinPercentText(12.3, '99'), '12.3')
  assert.equal(skinPercentText(99, '50'), '99.0')
  assert.equal(skinPercentText(98.5604, '84'), '98.6')
})

test('a skin figure that is no longer a percentage is left alone', () => {
  assert.equal(skinPercentText(99, '1.2M tok'), null)
  assert.equal(skinPercentText(99, '99.9.9'), null)
  assert.equal(skinPercentText(99, '99 %'), null)
  assert.equal(skinPercentText(99, '%'), null)
})

test('a skin figure with no number in it is left alone', () => {
  assert.equal(skinPercentText(99, ''), null)
  assert.equal(skinPercentText(99, undefined), null)
  assert.equal(skinPercentText(99, null), null)
  assert.equal(skinPercentText(Number.NaN, '99'), null)
})

test('a skin figure reads the same with or without its sign', () => {
  // The inline line keeps the sign in the words after the figure; the popover
  // block writes it inside, so both shapes reach the same reading.
  assert.equal(skinPercentText(83.558, '84'), '83.6')
  assert.equal(skinPercentText(83.558, '84%'), '83.6')
  assert.equal(skinPercentText(83.558, '  84%  '), '83.6')
})

test('a skin figure never displays a sub-100 ratio as 100%', () => {
  for (let miss = 1; miss <= 40; miss++) {
    const percent = (1 - miss / 1e6) * 100
    const text = skinPercentText(percent, '99.9')
    assert.equal(Number(text) < 100, true, `${percent} displayed as ${text}%`)
  }
})
