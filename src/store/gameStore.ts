import { create } from 'zustand'
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware'
import { HOUR, generateHistory, stepEngine } from '../engine/priceEngine'
import { generateOrderBook } from '../engine/orderBook'
import {
  START_USD, applyFunding, cancelOrder, closePosition, equity, newAccount, openPosition, placeLimit,
  processSegment, setStops, spotBuy, spotSell, type LimitParams, type Result,
} from '../engine/trading'
import type { Account, Candle, EngineState, NewsItem, OrderBook, Side } from '../engine/types'

export type Speed = 0 | 1 | 5 | 20
export type ToastKind = 'info' | 'good' | 'bad' | 'news-up' | 'news-down'
export interface Toast { id: number; text: string; kind: ToastKind }

const MAX_CANDLES = 2000
const MAX_NEWS = 60
const FUNDING_EVERY = 8 * HOUR

interface Persisted {
  engine: EngineState
  candles: Candle[]
  account: Account
  news: NewsItem[]
  speed: Speed
  peakEquity: number
  maxDrawdown: number
  bankrupt: boolean
  gamesPlayed: number
  bestEquity: number
}

interface GameState extends Persisted {
  toasts: Toast[]
  // Стакан не сохраняем: после загрузки он просто строится заново по цене
  book: OrderBook
  tick: () => void
  setSpeed: (s: Speed) => void
  reset: () => void
  dismissToast: (id: number) => void
  buy: (usd: number) => string | null
  sell: (btc: number) => string | null
  open: (side: Side, margin: number, leverage: number, sl?: number, tp?: number) => string | null
  close: (id: number) => string | null
  closeAll: () => void
  updateStops: (id: number, sl?: number, tp?: number) => string | null
  limit: (p: LimitParams) => string | null
  cancel: (id: number) => string | null
}

let toastId = 0

function freshGame(gamesPlayed: number, bestEquity: number): Persisted {
  const seed = (Date.now() ^ (Math.random() * 0x7fffffff)) | 0
  const { state, candles } = generateHistory(seed)
  return {
    engine: state,
    candles,
    account: newAccount(),
    news: [],
    speed: 1,
    peakEquity: START_USD,
    maxDrawdown: 0,
    bankrupt: false,
    gamesPlayed,
    bestEquity,
  }
}

/** Persists at most every 1.5 s (the game ticks up to 20×/s) and flushes when the tab closes. */
function throttledStorage<S>(): PersistStorage<S> {
  let pending: { name: string; value: StorageValue<S> } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    if (pending) {
      try { localStorage.setItem(pending.name, JSON.stringify(pending.value)) } catch { /* quota or private mode */ }
      pending = null
    }
    timer = undefined
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
  }
  return {
    getItem: (name) => {
      try {
        const raw = localStorage.getItem(name)
        return raw ? (JSON.parse(raw) as StorageValue<S>) : null
      } catch {
        return null
      }
    },
    setItem: (name, value) => {
      pending = { name, value }
      if (!timer) timer = setTimeout(flush, 1500)
    },
    removeItem: (name) => {
      pending = null
      try { localStorage.removeItem(name) } catch { /* ignore */ }
    },
  }
}

export const currentPrice = (s: Pick<GameState, 'engine'>) => s.engine.price
export const currentTime = (s: Pick<GameState, 'engine'>) => s.engine.time

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => {
      const toast = (text: string, kind: ToastKind): Toast => ({ id: ++toastId, text, kind })

      /** Runs a pure trading action against the current account; returns an error message or null. */
      const act = (fn: (acc: Account, price: number, time: number) => Result): string | null => {
        const s = get()
        if (s.bankrupt) return 'Игра окончена — начните заново'
        const r = fn(s.account, s.engine.price, s.engine.time)
        if (!r.ok) return r.error
        set({ account: r.acc, toasts: [...s.toasts, toast(r.msg, 'info')].slice(-5) })
        return null
      }

      const first = freshGame(1, START_USD)
      return {
        ...first,
        toasts: [],
        book: generateOrderBook(first.engine.price),

        tick: () => {
          const s = get()
          if (s.bankrupt) return
          const { state, candle, segments, news } = stepEngine(s.engine)
          const newToasts: Toast[] = []
          let account = s.account
          if (news) {
            newToasts.push(toast(`${news.sentiment > 0 ? '📈' : '📉'} ${news.title}`, news.sentiment > 0 ? 'news-up' : 'news-down'))
          }
          for (const seg of segments) {
            const r = processSegment(account, seg, candle.time)
            account = r.acc
            for (const e of r.events) newToasts.push(toast(e, e.startsWith('ЛИКВИДАЦИЯ') || e.startsWith('Стоп') ? 'bad' : 'good'))
          }
          if (state.time % FUNDING_EVERY === 0) {
            const r = applyFunding(account, state.price, state.time)
            account = r.acc
            for (const e of r.events) newToasts.push(toast(e, 'bad'))
          }

          const eq = equity(account, state.price)
          const peakEquity = Math.max(s.peakEquity, eq)
          const maxDrawdown = Math.max(s.maxDrawdown, peakEquity > 0 ? (peakEquity - eq) / peakEquity : 0)
          const bankrupt = eq < 10 && account.positions.length === 0 && account.orders.length === 0
          if (bankrupt) newToasts.push(toast('Баланс обнулён. Игра окончена.', 'bad'))

          const candles = s.candles.length >= MAX_CANDLES ? [...s.candles.slice(-MAX_CANDLES + 1), candle] : [...s.candles, candle]
          set({
            engine: state,
            candles,
            account,
            news: news ? [news, ...s.news].slice(0, MAX_NEWS) : s.news,
            peakEquity,
            maxDrawdown,
            bestEquity: Math.max(s.bestEquity, eq),
            bankrupt,
            book: generateOrderBook(state.price),
            speed: bankrupt ? 0 : s.speed,
            toasts: newToasts.length ? [...s.toasts, ...newToasts].slice(-5) : s.toasts,
          })
        },

        setSpeed: (speed) => set({ speed }),
        reset: () => set((s) => {
          const game = freshGame(s.gamesPlayed + 1, s.bestEquity)
          return { ...game, toasts: [], book: generateOrderBook(game.engine.price) }
        }),
        dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

        buy: (usd) => act((acc, price, time) => spotBuy(acc, usd, price, time)),
        sell: (btc) => act((acc, price, time) => spotSell(acc, btc, price, time)),
        open: (side, margin, leverage, sl, tp) =>
          act((acc, price, time) => openPosition(acc, side, margin, leverage, price, time, sl, tp)),
        close: (id) => act((acc, price, time) => closePosition(acc, id, price, time)),
        // Закрываем все позиции по очереди: для каждой вызываем обычный close
        closeAll: () => {
          const positions = get().account.positions
          for (const p of positions) get().close(p.id)
        },
        updateStops: (id, sl, tp) => act((acc, price) => setStops(acc, id, price, sl, tp)),
        limit: (p) => act((acc, price, time) => placeLimit(acc, p, price, time)),
        cancel: (id) => act((acc) => cancelOrder(acc, id)),
      }
    },
    {
      name: 'btc-trading-game',
      version: 1,
      storage: throttledStorage<Persisted>(),
      // После загрузки цена уже другая, поэтому стакан строим заново по ней
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted as Persisted) }
        return { ...merged, book: generateOrderBook(merged.engine.price) }
      },
      partialize: (s): Persisted => ({
        engine: s.engine,
        candles: s.candles,
        account: s.account,
        news: s.news,
        // A returning player resumes on pause instead of finding the market already running.
        speed: 0,
        peakEquity: s.peakEquity,
        maxDrawdown: s.maxDrawdown,
        bankrupt: s.bankrupt,
        gamesPlayed: s.gamesPlayed,
        bestEquity: s.bestEquity,
      }),
    },
  ),
)
