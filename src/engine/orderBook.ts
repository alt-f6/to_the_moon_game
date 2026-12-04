import type { OrderBook, BookLevel } from './types'

/** Сколько строк в каждой половине стакана */
export const BOOK_DEPTH = 10

/** Шаг между соседними уровнями: случайно от 0.01% до 0.5% от цены */
export const MIN_STEP = 0.0001
export const MAX_STEP = 0.005

/** Объём одной заявки: случайно от 0.01 до 0.5 BTC */
export const MIN_AMOUNT = 0.01
export const MAX_AMOUNT = 0.5

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min)
} // Math.random()  new Random().NextDouble() 


export function generateOrderBook(price: number): OrderBook {
  const bids: BookLevel[] = []
  const asks: BookLevel[] = []

  let bidPrice = price
  let askPrice = price

  for (let i = 0; i < BOOK_DEPTH; i++) {
    bidPrice -= price * randomRange(MIN_STEP, MAX_STEP)
    askPrice += price * randomRange(MIN_STEP, MAX_STEP)

    bids.push({
      price: bidPrice,
      amount: randomRange(MIN_AMOUNT, MAX_AMOUNT)
    })
    
    asks.push({
      price: askPrice,
      amount: randomRange(MIN_AMOUNT, MAX_AMOUNT)
    })
  } 

  return{ bids, asks }
}
