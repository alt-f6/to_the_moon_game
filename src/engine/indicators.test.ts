import { describe, expect, it } from 'vitest'
import { calcSMA } from './indicators'
import type { Candle } from './types'

// Свеча, у которой важна только цена закрытия
const bar = (time: number, close: number): Candle => ({ time, open: close, high: close, low: close, close })

describe('calcSMA', () => {
  it('считает среднюю по окну из таблички урока', () => {
    const bars = [10, 12, 11, 14, 13].map((c, i) => bar(i, c))
    const sma = calcSMA(bars, 3)
    expect(sma.map((p) => p.time)).toEqual([2, 3, 4])
    expect(sma[0].value).toBeCloseTo(11)
    expect(sma[1].value).toBeCloseTo(37 / 3)
    expect(sma[2].value).toBeCloseTo(38 / 3)
  })

  it('ничего не возвращает, если свечей меньше окна', () => {
    expect(calcSMA([bar(0, 1), bar(1, 2)], 3)).toEqual([])
    expect(calcSMA([], 20)).toEqual([])
  })

  it('совпадает с прямым подсчётом на длинном ряду', () => {
    const bars = Array.from({ length: 100 }, (_, i) => bar(i, 100 + Math.sin(i) * 10))
    const sma = calcSMA(bars, 20)
    expect(sma).toHaveLength(81)
    for (const p of sma) {
      const window = bars.slice(p.time - 19, p.time + 1)
      const direct = window.reduce((s, b) => s + b.close, 0) / 20
      expect(p.value).toBeCloseTo(direct, 9)
    }
  })
})
