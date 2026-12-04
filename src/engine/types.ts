export interface Candle {
  time: number // unix seconds, start of the bar
  open: number
  high: number
  low: number
  close: number
}

/** One intra-hour price move; orders and stops are checked against each segment. */
export interface Segment {
  open: number
  high: number
  low: number
  close: number
}

export type Regime = 'bull' | 'bear' | 'flat'

export interface EngineState {
  rng: number
  price: number
  time: number // start time of the next candle
  regime: Regime
  variance: number
  newsDrift: number
  newsHours: number
  nextNewsIn: number
  newsCounter: number
  recentNews?: number[] // template indices, to avoid repeats
}

export interface NewsItem {
  id: number
  time: number
  title: string
  sentiment: 1 | -1
  impact: number // instant price change, fraction
}

export type Side = 'long' | 'short'

export interface Position {
  id: number
  side: Side
  leverage: number
  size: number // BTC
  entry: number
  margin: number
  liq: number
  sl?: number
  tp?: number
  openedAt: number
}

export type OrderKind = 'spot-buy' | 'spot-sell' | 'futures-long' | 'futures-short'

export interface LimitOrder {
  id: number
  kind: OrderKind
  price: number
  /** USD for spot-buy / futures margin, BTC for spot-sell */
  amount: number
  leverage: number
  sl?: number
  tp?: number
  reserveUsd: number
  reserveBtc: number
  reserveCost: number // cost basis of reserved BTC (spot-sell)
  createdAt: number
}

export interface Trade {
  id: number
  time: number
  action: string
  price: number
  size: number // BTC
  fee: number
  pnl?: number
}

export interface AccountStats {
  closed: number
  wins: number
  fees: number
  liquidations: number
  bestTrade: number
  worstTrade: number
  realized: number
}

export interface Account {
  usd: number
  btc: number
  btcCost: number // total USD cost basis of spot BTC
  positions: Position[]
  orders: LimitOrder[]
  trades: Trade[]
  stats: AccountStats
  nextId: number
}

export interface BookLevel {
  price: number
  amount: number
}

export interface OrderBook {
  bids: BookLevel[]
  asks: BookLevel[]
}