import { useGameStore } from '../store/gameStore'
import type { BookLevel } from '../engine/types'
import { fmtPrice } from '../utils/format'

/** Одна строка стакана. Полоска на фоне показывает, насколько заявка большая */
function Row({ level, max, side }: { level: BookLevel; max: number; side: 'bid' | 'ask' }) {
  const width = max > 0 ? (level.amount / max) * 100 : 0
  return (
    <div className={`book-row ${side}`}>
      <div className="book-bar" style={{ width: `${width}%` }} />
      <span className={side === 'bid' ? 'up' : 'down'}>{fmtPrice(level.price)}</span>
      <span>{level.amount.toFixed(4)}</span>
      <span className="muted">{fmtPrice(level.price * level.amount)}</span>
    </div>
  )
}

export function OrderBookPanel() {
  const book = useGameStore((s) => s.book)
  const price = useGameStore((s) => s.engine.price)
  const candles = useGameStore((s) => s.candles)

  // Стрелка у цены: выросла она с прошлого часа или упала
  const prevClose = candles.length >= 2 ? candles[candles.length - 2].close : price
  const rising = price >= prevClose

  // Самая большая заявка в стакане — по ней меряем длину полосок
  const max = Math.max(0, ...book.bids.map((l) => l.amount), ...book.asks.map((l) => l.amount))

  // Продажи рисуем сверху вниз от дорогих к дешёвым, чтобы самая близкая к цене была у середины
  const asksTopDown = [...book.asks].reverse()

  return (
    <div className="panel book-panel">
      <h3>Стакан</h3>
      {book.bids.length === 0 && book.asks.length === 0 ? (
        <div className="empty">Стакан пуст: функция generateOrderBook пока ничего не возвращает.</div>
      ) : (
        <>
          <div className="book-row book-head muted">
            <span>Цена (USD)</span>
            <span>Кол-во (BTC)</span>
            <span>Сумма (USD)</span>
          </div>
          {asksTopDown.map((l, i) => <Row key={`a${i}`} level={l} max={max} side="ask" />)}
          <div className={`book-mid ${rising ? 'up' : 'down'}`}>
            {fmtPrice(price)} {rising ? '↑' : '↓'}
          </div>
          {book.bids.map((l, i) => <Row key={`b${i}`} level={l} max={max} side="bid" />)}
        </>
      )}
    </div>
  )
}
