import { describe, expect, it } from 'vitest'
import { HOUR, generateHistory, initEngine, stepEngine } from './priceEngine'
import type { EngineState } from './types'

function run(seed: number, hours: number) {
  let s: EngineState = initEngine(seed)
  const out = []
  for (let i = 0; i < hours; i++) {
    const r = stepEngine(s)
    out.push(r)
    s = r.state
  }
  return out
}

describe('priceEngine', () => {
  it('is deterministic for a given seed', () => {
    expect(run(42, 200).map((r) => r.candle)).toEqual(run(42, 200).map((r) => r.candle))
    expect(run(42, 50).at(-1)!.candle.close).not.toBe(run(43, 50).at(-1)!.candle.close)
  })

  it('produces valid, contiguous OHLC candles with positive prices', () => {
    const res = run(7, 5000)
    let prevClose = res[0].candle.open
    let prevTime = res[0].candle.time - HOUR
    for (const { candle: c, segments } of res) {
      expect(c.low).toBeGreaterThan(0)
      expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close))
      expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close))
      expect(c.open).toBe(prevClose)
      expect(c.time).toBe(prevTime + HOUR)
      expect(segments[0].open).toBe(c.open)
      expect(segments.at(-1)!.close).toBe(c.close)
      prevClose = c.close
      prevTime = c.time
    }
  })

  it('emits news every 24–72 hours', () => {
    const news = run(3, 2000).filter((r) => r.news)
    expect(news.length).toBeGreaterThan(2000 / 73)
    expect(news.length).toBeLessThan(2000 / 23)
  })

  it('generates history ending at the start time', () => {
    const { candles, state } = generateHistory(1, 300)
    expect(candles).toHaveLength(300)
    expect(state.time).toBe(candles.at(-1)!.time + HOUR)
  })
})
