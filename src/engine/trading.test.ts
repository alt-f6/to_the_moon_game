import { describe, expect, it } from 'vitest'
import {
  FEE_MAKER, FEE_TAKER, MAINT, START_USD, applyFunding, calcLiq, cancelOrder, closePosition, equity,
  newAccount, openPosition, placeLimit, processSegment, setStops, spotBuy, spotSell,
} from './trading'
import type { Account } from './types'

const T = 0
const seg = (low: number, high: number) => ({ open: (low + high) / 2, high, low, close: (low + high) / 2 })
function ok(r: ReturnType<typeof spotBuy>): Account {
  if (!r.ok) throw new Error(r.error)
  return r.acc
}

describe('spot', () => {
  it('buys with taker fee and sells back with realized pnl', () => {
    let acc = ok(spotBuy(newAccount(), 1000, 50_000, T))
    expect(acc.usd).toBeCloseTo(9000)
    expect(acc.btc).toBeCloseTo((1000 * (1 - FEE_TAKER)) / 50_000)
    acc = ok(spotSell(acc, acc.btc, 60_000, T))
    expect(acc.btc).toBe(0)
    const proceeds = 0.01998 * 60_000 * (1 - FEE_TAKER)
    expect(acc.usd).toBeCloseTo(9000 + proceeds)
    expect(acc.trades[0].pnl).toBeCloseTo(proceeds - 1000)
    expect(acc.stats.wins).toBe(1)
  })

  it('rejects overspending', () => {
    expect(spotBuy(newAccount(), START_USD + 1, 50_000, T).ok).toBe(false)
    expect(spotSell(newAccount(), 0.1, 50_000, T).ok).toBe(false)
  })
})

describe('futures', () => {
  it('computes liquidation price', () => {
    const size = (1000 * 10) / 50_000
    expect(calcLiq('long', 50_000, size, 1000)).toBeCloseTo(50_000 * (1 - 0.1 + MAINT))
    expect(calcLiq('short', 50_000, size, 1000)).toBeCloseTo(50_000 * (1 + 0.1 - MAINT))
  })

  it('long profits on a rise, short profits on a fall', () => {
    let acc = ok(openPosition(newAccount(), 'long', 1000, 5, 50_000, T))
    expect(acc.usd).toBeCloseTo(START_USD - 1000 - 5000 * FEE_TAKER)
    const id = acc.positions[0].id
    acc = ok(closePosition(acc, id, 55_000, T))
    // +10% * 5x = +$500 minus exit fee on 0.1 BTC @ 55k
    expect(acc.trades[0].pnl).toBeCloseTo(500 - 0.1 * 55_000 * FEE_TAKER)

    let s = ok(openPosition(newAccount(), 'short', 1000, 5, 50_000, T))
    s = ok(closePosition(s, s.positions[0].id, 45_000, T))
    expect(s.trades[0].pnl).toBeCloseTo(500 - 0.1 * 45_000 * FEE_TAKER)
  })

  it('liquidates a 10x short when price rises past liq', () => {
    let acc = ok(openPosition(newAccount(), 'short', 1000, 10, 50_000, T))
    const liq = acc.positions[0].liq
    const before = acc.usd
    acc = processSegment(acc, seg(liq * 0.99, liq * 0.999), T).acc
    expect(acc.positions).toHaveLength(1)
    const r = processSegment(acc, seg(liq * 0.99, liq * 1.001), T)
    expect(r.acc.positions).toHaveLength(0)
    expect(r.acc.usd).toBe(before)
    expect(r.acc.stats.liquidations).toBe(1)
    expect(r.acc.trades[0].pnl).toBe(-1000)
  })

  it('triggers SL before liquidation and TP', () => {
    let acc = ok(openPosition(newAccount(), 'long', 1000, 10, 50_000, T, 48_000, 52_000))
    const r = processSegment(acc, seg(40_000, 60_000), T)
    expect(r.acc.positions).toHaveLength(0)
    expect(r.acc.trades[0].action).toContain('Стоп-лосс')
    expect(r.acc.trades[0].price).toBe(48_000)

    acc = ok(openPosition(newAccount(), 'short', 1000, 2, 50_000, T, 51_000, 45_000))
    const t = processSegment(acc, seg(44_000, 50_500), T)
    expect(t.acc.trades[0].action).toContain('Тейк-профит')
    expect(t.acc.trades[0].pnl).toBeCloseTo(2000 * 0.1 - 0.04 * 45_000 * FEE_TAKER)
  })

  it('validates SL/TP sides', () => {
    expect(openPosition(newAccount(), 'long', 1000, 2, 50_000, T, 51_000).ok).toBe(false)
    expect(openPosition(newAccount(), 'short', 1000, 2, 50_000, T, undefined, 51_000).ok).toBe(false)
    const acc = ok(openPosition(newAccount(), 'long', 1000, 2, 50_000, T))
    expect(setStops(acc, acc.positions[0].id, 50_000, 45_000, 60_000).ok).toBe(true)
  })

  it('funding reduces margin', () => {
    const acc = ok(openPosition(newAccount(), 'long', 1000, 10, 50_000, T))
    const r = applyFunding(acc, 50_000, T)
    expect(r.acc.positions[0].margin).toBeLessThan(1000)
    expect(r.acc.positions[0].liq).toBeGreaterThan(acc.positions[0].liq)
  })
})

describe('limit orders', () => {
  it('reserves funds, fills on touch, refunds on cancel', () => {
    let acc = ok(placeLimit(newAccount(), { kind: 'spot-buy', price: 45_000, amount: 2000 }, 50_000, T))
    expect(acc.usd).toBeCloseTo(8000)
    expect(equity(acc, 50_000)).toBeCloseTo(START_USD)
    expect(processSegment(acc, seg(46_000, 50_000), T).acc).toBe(acc)
    const filled = processSegment(acc, seg(44_000, 50_000), T).acc
    expect(filled.orders).toHaveLength(0)
    expect(filled.btc).toBeCloseTo((2000 * (1 - FEE_MAKER)) / 45_000)

    acc = ok(cancelOrder(acc, acc.orders[0].id))
    expect(acc.usd).toBeCloseTo(START_USD)
  })

  it('opens a futures position from a limit order', () => {
    const acc = ok(placeLimit(newAccount(), { kind: 'futures-short', price: 55_000, amount: 500, leverage: 4 }, 50_000, T))
    const r = processSegment(acc, seg(50_000, 55_500), T)
    expect(r.acc.positions).toHaveLength(1)
    expect(r.acc.positions[0].entry).toBe(55_000)
    expect(r.acc.positions[0].side).toBe('short')
  })

  it('rejects limit prices on the wrong side of market', () => {
    expect(placeLimit(newAccount(), { kind: 'spot-buy', price: 51_000, amount: 100 }, 50_000, T).ok).toBe(false)
  })
})

describe('equity', () => {
  it('starts at the initial balance and accounts for open positions', () => {
    expect(equity(newAccount(), 50_000)).toBe(START_USD)
    const acc = ok(openPosition(newAccount(), 'long', 1000, 10, 50_000, T))
    expect(equity(acc, 55_000)).toBeCloseTo(START_USD - 10 + 1000)
  })
})
