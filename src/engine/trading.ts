import type { Account, LimitOrder, OrderKind, Position, Segment, Side, Trade } from './types'

export const START_USD = 10_000
export const FEE_TAKER = 0.001
export const FEE_MAKER = 0.0005
export const MAINT = 0.005 // maintenance margin, fraction of notional
export const FUNDING = 0.0001 // holding fee per 8 game hours, fraction of notional
export const MIN_ORDER_USD = 10
export const MAX_LEVERAGE = 10
const MAX_TRADES = 300
const EPS = 1e-9

export type Result = { ok: true; acc: Account; msg: string } | { ok: false; error: string }

export function newAccount(): Account {
  return {
    usd: START_USD,
    btc: 0,
    btcCost: 0,
    positions: [],
    orders: [],
    trades: [],
    stats: { closed: 0, wins: 0, fees: 0, liquidations: 0, bestTrade: 0, worstTrade: 0, realized: 0 },
    nextId: 1,
  }
}

const fail = (error: string): Result => ({ ok: false, error })

function addTrade(acc: Account, t: Omit<Trade, 'id'>, liquidation = false): Account {
  const stats = { ...acc.stats, fees: acc.stats.fees + t.fee }
  if (t.pnl !== undefined) {
    stats.closed += 1
    if (t.pnl > 0) stats.wins += 1
    stats.realized += t.pnl
    stats.bestTrade = Math.max(stats.bestTrade, t.pnl)
    stats.worstTrade = Math.min(stats.worstTrade, t.pnl)
  }
  if (liquidation) stats.liquidations += 1
  return {
    ...acc,
    stats,
    nextId: acc.nextId + 1,
    trades: [{ ...t, id: acc.nextId }, ...acc.trades].slice(0, MAX_TRADES),
  }
}

// ---------- Spot ----------

function execSpotBuy(acc: Account, usd: number, price: number, time: number, fee: number, label: string): Account {
  const feeUsd = usd * fee
  const btc = (usd - feeUsd) / price
  return addTrade(
    { ...acc, btc: acc.btc + btc, btcCost: acc.btcCost + usd },
    { time, action: label, price, size: btc, fee: feeUsd },
  )
}

/** Assumes the BTC (and its cost basis) has already been removed from the account. */
function execSpotSell(acc: Account, btc: number, cost: number, price: number, time: number, fee: number, label: string): Account {
  const gross = btc * price
  const feeUsd = gross * fee
  const proceeds = gross - feeUsd
  return addTrade(
    { ...acc, usd: acc.usd + proceeds },
    { time, action: label, price, size: btc, fee: feeUsd, pnl: proceeds - cost },
  )
}

function takeBtc(acc: Account, btc: number): { acc: Account; cost: number } {
  const all = btc >= acc.btc - EPS
  const cost = all ? acc.btcCost : acc.btcCost * (btc / acc.btc)
  return {
    acc: { ...acc, btc: all ? 0 : acc.btc - btc, btcCost: all ? 0 : acc.btcCost - cost },
    cost,
  }
}

export function spotBuy(acc: Account, usd: number, price: number, time: number): Result {
  if (!(usd >= MIN_ORDER_USD)) return fail(`Минимальная сумма — $${MIN_ORDER_USD}`)
  if (usd > acc.usd + EPS) return fail('Недостаточно $ на балансе')
  const next = execSpotBuy({ ...acc, usd: Math.max(0, acc.usd - usd) }, usd, price, time, FEE_TAKER, 'Покупка BTC')
  return { ok: true, acc: next, msg: `Куплено ${(next.btc - acc.btc).toFixed(6)} BTC` }
}

export function spotSell(acc: Account, btc: number, price: number, time: number): Result {
  if (!(btc > 0)) return fail('Укажите количество BTC')
  if (btc * price < MIN_ORDER_USD) return fail(`Минимальная сумма — $${MIN_ORDER_USD}`)
  if (btc > acc.btc + EPS) return fail('Недостаточно BTC')
  const taken = takeBtc(acc, btc)
  const next = execSpotSell(taken.acc, Math.min(btc, acc.btc), taken.cost, price, time, FEE_TAKER, 'Продажа BTC')
  return { ok: true, acc: next, msg: `Продано ${btc.toFixed(6)} BTC за $${(next.usd - acc.usd).toFixed(2)}` }
}

// ---------- Futures ----------

/** Price at which margin + unrealized PnL falls to the maintenance requirement. */
export function calcLiq(side: Side, entry: number, size: number, margin: number): number {
  return side === 'long'
    ? Math.max(0, entry - margin / size + MAINT * entry)
    : entry + margin / size - MAINT * entry
}

export function upnl(pos: Position, price: number): number {
  return (pos.side === 'long' ? price - pos.entry : pos.entry - price) * pos.size
}

export function validateStops(side: Side, price: number, sl?: number, tp?: number): string | null {
  if (sl !== undefined && (side === 'long' ? sl >= price : sl <= price))
    return side === 'long' ? 'Стоп-лосс для лонга должен быть ниже цены входа' : 'Стоп-лосс для шорта должен быть выше цены входа'
  if (tp !== undefined && (side === 'long' ? tp <= price : tp >= price))
    return side === 'long' ? 'Тейк-профит для лонга должен быть выше цены входа' : 'Тейк-профит для шорта должен быть ниже цены входа'
  return null
}

/** Assumes margin and fee have already been paid. */
function execOpen(
  acc: Account, side: Side, margin: number, leverage: number, price: number, time: number,
  fee: number, sl?: number, tp?: number, label = '',
): Account {
  const size = (margin * leverage) / price
  const pos: Position = {
    id: acc.nextId,
    side, leverage, size, margin, sl, tp,
    entry: price,
    liq: calcLiq(side, price, size, margin),
    openedAt: time,
  }
  return addTrade(
    { ...acc, positions: [...acc.positions, pos] },
    { time, action: label || (side === 'long' ? `Открыт лонг x${leverage}` : `Открыт шорт x${leverage}`), price, size, fee: margin * leverage * fee },
  )
}

export function openPosition(
  acc: Account, side: Side, margin: number, leverage: number, price: number, time: number, sl?: number, tp?: number,
): Result {
  if (!(margin >= MIN_ORDER_USD)) return fail(`Минимальная маржа — $${MIN_ORDER_USD}`)
  if (!(leverage >= 1 && leverage <= MAX_LEVERAGE)) return fail(`Плечо от 1 до ${MAX_LEVERAGE}`)
  const stopErr = validateStops(side, price, sl, tp)
  if (stopErr) return fail(stopErr)
  const total = margin + margin * leverage * FEE_TAKER
  if (total > acc.usd + EPS) return fail(`Недостаточно $ (нужно $${total.toFixed(2)} с комиссией)`)
  const next = execOpen({ ...acc, usd: Math.max(0, acc.usd - total) }, side, margin, leverage, price, time, FEE_TAKER, sl, tp)
  return { ok: true, acc: next, msg: `${side === 'long' ? 'Лонг' : 'Шорт'} x${leverage} открыт по $${price.toFixed(2)}` }
}

export type CloseReason = 'manual' | 'sl' | 'tp' | 'liq'

const CLOSE_LABEL: Record<CloseReason, string> = {
  manual: 'Закрыта позиция',
  sl: 'Стоп-лосс',
  tp: 'Тейк-профит',
  liq: 'ЛИКВИДАЦИЯ',
}

export function closePosition(acc: Account, id: number, price: number, time: number, reason: CloseReason = 'manual'): Result {
  const pos = acc.positions.find((p) => p.id === id)
  if (!pos) return fail('Позиция не найдена')
  let payout = 0
  let fee = 0
  if (reason !== 'liq') {
    fee = pos.size * price * FEE_TAKER
    payout = Math.max(0, pos.margin + upnl(pos, price) - fee)
  }
  const pnl = payout - pos.margin
  const side = pos.side === 'long' ? 'лонг' : 'шорт'
  const next = addTrade(
    { ...acc, usd: acc.usd + payout, positions: acc.positions.filter((p) => p.id !== id) },
    { time, action: `${CLOSE_LABEL[reason]} (${side} x${pos.leverage})`, price, size: pos.size, fee, pnl },
    reason === 'liq',
  )
  return { ok: true, acc: next, msg: `${CLOSE_LABEL[reason]}: ${side} x${pos.leverage}, PnL ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}` }
}

export function setStops(acc: Account, id: number, price: number, sl?: number, tp?: number): Result {
  const pos = acc.positions.find((p) => p.id === id)
  if (!pos) return fail('Позиция не найдена')
  const err = validateStops(pos.side, price, sl, tp)
  if (err) return fail(err.replace('цены входа', 'текущей цены'))
  return {
    ok: true,
    acc: { ...acc, positions: acc.positions.map((p) => (p.id === id ? { ...p, sl, tp } : p)) },
    msg: 'SL/TP обновлены',
  }
}

/** Charges the periodic holding fee; it eats into margin, moving the liquidation price closer. */
export function applyFunding(acc: Account, price: number, time: number): { acc: Account; events: string[] } {
  if (acc.positions.length === 0) return { acc, events: [] }
  let next: Account = { ...acc, positions: [] }
  let fees = 0
  const liquidated: Position[] = []
  for (const pos of acc.positions) {
    const fee = pos.size * price * FUNDING
    fees += fee
    const margin = pos.margin - fee
    const updated = { ...pos, margin, liq: calcLiq(pos.side, pos.entry, pos.size, margin) }
    next.positions.push(updated)
    if (margin + upnl(updated, price) <= MAINT * pos.size * pos.entry) liquidated.push(updated)
  }
  next = { ...next, stats: { ...next.stats, fees: next.stats.fees + fees } }
  const events: string[] = []
  for (const pos of liquidated) {
    const r = closePosition(next, pos.id, price, time, 'liq')
    if (r.ok) { next = r.acc; events.push(r.msg) }
  }
  return { acc: next, events }
}

// ---------- Limit orders ----------

export interface LimitParams {
  kind: OrderKind
  price: number
  amount: number
  leverage?: number
  sl?: number
  tp?: number
}

export function placeLimit(acc: Account, p: LimitParams, marketPrice: number, time: number): Result {
  if (!(p.price > 0)) return fail('Укажите цену лимитного ордера')
  const leverage = p.leverage ?? 1
  const order: LimitOrder = {
    id: acc.nextId, kind: p.kind, price: p.price, amount: p.amount, leverage,
    sl: p.sl, tp: p.tp, reserveUsd: 0, reserveBtc: 0, reserveCost: 0, createdAt: time,
  }
  let next: Account = acc
  switch (p.kind) {
    case 'spot-buy': {
      if (!(p.amount >= MIN_ORDER_USD)) return fail(`Минимальная сумма — $${MIN_ORDER_USD}`)
      if (p.amount > acc.usd + EPS) return fail('Недостаточно $ на балансе')
      if (p.price >= marketPrice) return fail('Лимитная покупка должна быть ниже текущей цены')
      order.reserveUsd = Math.min(p.amount, acc.usd)
      next = { ...acc, usd: acc.usd - order.reserveUsd }
      break
    }
    case 'spot-sell': {
      if (!(p.amount > 0) || p.amount * p.price < MIN_ORDER_USD) return fail(`Минимальная сумма — $${MIN_ORDER_USD}`)
      if (p.amount > acc.btc + EPS) return fail('Недостаточно BTC')
      if (p.price <= marketPrice) return fail('Лимитная продажа должна быть выше текущей цены')
      const taken = takeBtc(acc, p.amount)
      order.reserveBtc = Math.min(p.amount, acc.btc)
      order.reserveCost = taken.cost
      next = taken.acc
      break
    }
    case 'futures-long':
    case 'futures-short': {
      const side: Side = p.kind === 'futures-long' ? 'long' : 'short'
      if (!(p.amount >= MIN_ORDER_USD)) return fail(`Минимальная маржа — $${MIN_ORDER_USD}`)
      if (!(leverage >= 1 && leverage <= MAX_LEVERAGE)) return fail(`Плечо от 1 до ${MAX_LEVERAGE}`)
      if (side === 'long' ? p.price >= marketPrice : p.price <= marketPrice)
        return fail(side === 'long' ? 'Лимитный лонг должен быть ниже текущей цены' : 'Лимитный шорт должен быть выше текущей цены')
      const stopErr = validateStops(side, p.price, p.sl, p.tp)
      if (stopErr) return fail(stopErr)
      const total = p.amount + p.amount * leverage * FEE_MAKER
      if (total > acc.usd + EPS) return fail(`Недостаточно $ (нужно $${total.toFixed(2)} с комиссией)`)
      order.reserveUsd = Math.min(total, acc.usd)
      next = { ...acc, usd: acc.usd - order.reserveUsd }
      break
    }
  }
  return {
    ok: true,
    acc: { ...next, nextId: next.nextId + 1, orders: [...next.orders, order] },
    msg: `Лимитный ордер выставлен по $${p.price.toFixed(2)}`,
  }
}

export function cancelOrder(acc: Account, id: number): Result {
  const o = acc.orders.find((x) => x.id === id)
  if (!o) return fail('Ордер не найден')
  return {
    ok: true,
    acc: {
      ...acc,
      usd: acc.usd + o.reserveUsd,
      btc: acc.btc + o.reserveBtc,
      btcCost: acc.btcCost + o.reserveCost,
      orders: acc.orders.filter((x) => x.id !== id),
    },
    msg: 'Ордер отменён',
  }
}

function fillOrder(acc: Account, o: LimitOrder, time: number): Account {
  const base = { ...acc, orders: acc.orders.filter((x) => x.id !== o.id) }
  switch (o.kind) {
    case 'spot-buy':
      return execSpotBuy(base, o.reserveUsd, o.price, time, FEE_MAKER, 'Лимитная покупка BTC')
    case 'spot-sell':
      return execSpotSell(base, o.reserveBtc, o.reserveCost, o.price, time, FEE_MAKER, 'Лимитная продажа BTC')
    case 'futures-long':
    case 'futures-short': {
      const side: Side = o.kind === 'futures-long' ? 'long' : 'short'
      const label = `Лимитный ${side === 'long' ? 'лонг' : 'шорт'} x${o.leverage}`
      return execOpen(base, side, o.amount, o.leverage, o.price, time, FEE_MAKER, o.sl, o.tp, label)
    }
  }
}

const isBuySide = (kind: OrderKind) => kind === 'spot-buy' || kind === 'futures-long'

/**
 * Applies one intra-hour price segment: fills limit orders, then checks liquidations and SL/TP.
 * Returns the same account object when nothing happened.
 */
export function processSegment(acc: Account, seg: Segment, time: number): { acc: Account; events: string[] } {
  const events: string[] = []
  let next = acc
  for (const o of acc.orders) {
    const hit = isBuySide(o.kind) ? seg.low <= o.price : seg.high >= o.price
    if (hit) {
      next = fillOrder(next, o, time)
      events.push(`Исполнен лимитный ордер по $${o.price.toFixed(2)}`)
    }
  }
  for (const pos of next.positions) {
    let reason: CloseReason | null = null
    let price = 0
    // Conservative: within one segment the adverse move (SL / liquidation) wins over TP.
    if (pos.side === 'long') {
      if (pos.sl !== undefined && pos.sl > pos.liq && seg.low <= pos.sl) { reason = 'sl'; price = pos.sl }
      else if (seg.low <= pos.liq) { reason = 'liq'; price = pos.liq }
      else if (pos.tp !== undefined && seg.high >= pos.tp) { reason = 'tp'; price = pos.tp }
    } else {
      if (pos.sl !== undefined && pos.sl < pos.liq && seg.high >= pos.sl) { reason = 'sl'; price = pos.sl }
      else if (seg.high >= pos.liq) { reason = 'liq'; price = pos.liq }
      else if (pos.tp !== undefined && seg.low <= pos.tp) { reason = 'tp'; price = pos.tp }
    }
    if (reason) {
      const r = closePosition(next, pos.id, price, time, reason)
      if (r.ok) { next = r.acc; events.push(r.msg) }
    }
  }
  return { acc: next, events }
}

export function equity(acc: Account, price: number): number {
  let total = acc.usd + acc.btc * price
  for (const p of acc.positions) total += Math.max(0, p.margin + upnl(p, price))
  for (const o of acc.orders) total += o.reserveUsd + o.reserveBtc * price
  return total
}
