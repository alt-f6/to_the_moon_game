import { describe, expect, it } from 'vitest'
import { BOOK_DEPTH, MAX_AMOUNT, MAX_STEP, MIN_AMOUNT, MIN_STEP, generateOrderBook } from './orderBook'
import type { BookLevel } from './types'

// Стакан случайный, поэтому каждую проверку повторяем много раз
const RUNS = 200
const PRICE = 60_000
// Небольшой запас на неточность дробных чисел
const EPS = 1e-9

// Расстояния между ценой и строками по порядку: price→[0], [0]→[1], [1]→[2], ...
function gaps(price: number, levels: BookLevel[]): number[] {
  const prices = [price, ...levels.map((l) => l.price)]
  return levels.map((_, i) => Math.abs(prices[i + 1] - prices[i]))
}

describe('generateOrderBook', () => {
  it(`в каждой половине ровно ${BOOK_DEPTH} строк`, () => {
    const book = generateOrderBook(PRICE)
    expect(book.bids).toHaveLength(BOOK_DEPTH)
    expect(book.asks).toHaveLength(BOOK_DEPTH)
  })

  it('покупки ниже цены и идут вниз, продажи выше цены и идут вверх', () => {
    for (let r = 0; r < RUNS; r++) {
      const { bids, asks } = generateOrderBook(PRICE)
      let prev = PRICE
      for (const l of bids) {
        expect(l.price).toBeLessThan(prev)
        prev = l.price
      }
      prev = PRICE
      for (const l of asks) {
        expect(l.price).toBeGreaterThan(prev)
        prev = l.price
      }
    }
  })

  it('шаг между уровнями от 0.01% до 0.5% от цены', () => {
    for (let r = 0; r < RUNS; r++) {
      const { bids, asks } = generateOrderBook(PRICE)
      for (const g of [...gaps(PRICE, bids), ...gaps(PRICE, asks)]) {
        expect(g).toBeGreaterThanOrEqual(PRICE * MIN_STEP - EPS)
        expect(g).toBeLessThanOrEqual(PRICE * MAX_STEP + EPS)
      }
    }
  })

  it('шаг считается от цены: при цене 600 он в 100 раз меньше', () => {
    for (let r = 0; r < RUNS; r++) {
      const { bids, asks } = generateOrderBook(600)
      for (const g of [...gaps(600, bids), ...gaps(600, asks)]) {
        expect(g).toBeGreaterThanOrEqual(600 * MIN_STEP - EPS)
        expect(g).toBeLessThanOrEqual(600 * MAX_STEP + EPS)
      }
    }
  })

  it('объём каждой заявки от 0.01 до 0.5 BTC', () => {
    for (let r = 0; r < RUNS; r++) {
      const { bids, asks } = generateOrderBook(PRICE)
      for (const l of [...bids, ...asks]) {
        expect(l.amount).toBeGreaterThanOrEqual(MIN_AMOUNT)
        expect(l.amount).toBeLessThanOrEqual(MAX_AMOUNT)
      }
    }
  })

  it('стакан действительно случайный: два вызова дают разные цены', () => {
    const a = generateOrderBook(PRICE)
    const b = generateOrderBook(PRICE)
    expect(a.bids.map((l) => l.price)).not.toEqual(b.bids.map((l) => l.price))
  })
})
