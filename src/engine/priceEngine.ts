import { NEWS_TEMPLATES } from './news'
import type { Candle, EngineState, NewsItem, Regime, Segment } from './types'

export const HOUR = 3600
export const START_TIME = Date.UTC(2026, 0, 1) / 1000
export const START_PRICE = 60_000
export const BASE_SIGMA = 0.007 // hourly volatility in calm conditions
const SUBSTEPS = 4
const REGIME_DRIFT: Record<Regime, number> = { bull: 0.0005, bear: -0.0005, flat: 0 }
const REGIME_SWITCH_PROB = 1 / 120
const JUMP_PROB = 0.003
const GARCH_ALPHA = 0.1
const GARCH_BETA = 0.85
const GARCH_OMEGA = BASE_SIGMA ** 2 * (1 - GARCH_ALPHA - GARCH_BETA)
const ANCHOR_PULL = 0.0001 // weak mean reversion of log price towards START_PRICE

/** Seedable PRNG (mulberry32) whose state is a plain number, so it can be persisted. */
export class Rng {
  state: number

  constructor(state: number) {
    this.state = state | 0
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  normal(): number {
    const u = this.next() || 1e-12
    const v = this.next()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }

  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1))
  }
}

export function initEngine(seed: number, price = START_PRICE, time = START_TIME): EngineState {
  return {
    rng: seed | 0,
    price,
    time,
    regime: 'flat',
    variance: BASE_SIGMA ** 2,
    newsDrift: 0,
    newsHours: 0,
    nextNewsIn: 24,
    newsCounter: 0,
  }
}

function nextRegime(current: Regime, price: number, rng: Rng): Regime {
  // Extreme trends burn out faster.
  const extreme = (current === 'bear' && price < 25_000) || (current === 'bull' && price > 180_000)
  if (rng.next() > REGIME_SWITCH_PROB * (extreme ? 4 : 1)) return current
  // Soft bounds keep an endless game from drifting to zero or infinity.
  const weights: Record<Regime, number> = { bull: 1, bear: 1, flat: 1 }
  if (price < 25_000) { weights.bull = 3; weights.bear = 0.3 }
  if (price > 180_000) { weights.bear = 3; weights.bull = 0.3 }
  weights[current] = 0
  const total = weights.bull + weights.bear + weights.flat
  let pick = rng.next() * total
  for (const r of ['bull', 'bear', 'flat'] as Regime[]) {
    pick -= weights[r]
    if (pick <= 0) return r
  }
  return 'flat'
}

export interface StepResult {
  state: EngineState
  candle: Candle
  segments: Segment[]
  news: NewsItem | null
}

/** Advances the market by one game hour. Pure: the input state is not mutated. */
export function stepEngine(s: EngineState): StepResult {
  const rng = new Rng(s.rng)
  const regime = nextRegime(s.regime, s.price, rng)

  let { newsDrift, newsHours, nextNewsIn, newsCounter, recentNews = [] } = s
  newsHours = Math.max(0, newsHours - 1)
  nextNewsIn -= 1
  let news: NewsItem | null = null
  let gap = 0
  if (nextNewsIn <= 0) {
    const fresh = NEWS_TEMPLATES.map((_, i) => i).filter((i) => !recentNews.includes(i))
    const idx = fresh[rng.int(0, fresh.length - 1)]
    recentNews = [idx, ...recentNews].slice(0, 5)
    const tpl = NEWS_TEMPLATES[idx]
    const impact = rng.range(tpl.min, tpl.max)
    gap = Math.log(1 + tpl.sentiment * impact)
    newsDrift = tpl.sentiment * tpl.drift
    newsHours = tpl.hours
    nextNewsIn = rng.int(24, 72)
    newsCounter += 1
    news = { id: newsCounter, time: s.time, title: tpl.title, sentiment: tpl.sentiment, impact }
  }

  const sigma = Math.sqrt(s.variance)
  const drift =
    REGIME_DRIFT[regime] +
    (newsHours > 0 ? newsDrift : 0) +
    s.variance / 2 - // offsets volatility drag so the median path doesn't sink
    ANCHOR_PULL * Math.log(s.price / START_PRICE)
  const subSigma = sigma / Math.sqrt(SUBSTEPS)
  const segments: Segment[] = []
  let p = s.price
  for (let i = 0; i < SUBSTEPS; i++) {
    const start = p
    let ret = drift / SUBSTEPS + subSigma * rng.normal()
    if (i === 0) ret += gap
    if (rng.next() < JUMP_PROB / SUBSTEPS) ret += rng.normal() * 0.025
    p = Math.max(100, start * Math.exp(ret))
    const high = Math.max(start, p) * (1 + Math.abs(rng.normal()) * subSigma * 0.6)
    const low = Math.min(start, p) * (1 - Math.abs(rng.normal()) * subSigma * 0.6)
    segments.push({ open: start, high, low, close: p })
  }

  const r = Math.log(p / s.price)
  const variance = Math.min(
    (4 * BASE_SIGMA) ** 2,
    Math.max((0.4 * BASE_SIGMA) ** 2, GARCH_OMEGA + GARCH_ALPHA * r * r + GARCH_BETA * s.variance),
  )

  const candle: Candle = {
    time: s.time,
    open: s.price,
    high: Math.max(...segments.map((x) => x.high)),
    low: Math.min(...segments.map((x) => x.low)),
    close: p,
  }

  return {
    state: {
      rng: rng.state,
      price: p,
      time: s.time + HOUR,
      regime,
      variance,
      newsDrift,
      newsHours,
      nextNewsIn,
      newsCounter,
      recentNews,
    },
    candle,
    segments,
    news,
  }
}

/** Generates `hours` of past candles ending at START_TIME, for a non-empty chart on a new game. */
export function generateHistory(seed: number, hours = 300): { state: EngineState; candles: Candle[] } {
  let state = initEngine(seed, START_PRICE, START_TIME - hours * HOUR)
  const candles: Candle[] = []
  for (let i = 0; i < hours; i++) {
    const res = stepEngine(state)
    candles.push(res.candle)
    state = res.state
  }
  return { state: { ...state, nextNewsIn: 12 }, candles }
}
