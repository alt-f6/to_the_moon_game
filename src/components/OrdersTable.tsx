import { useGameStore } from '../store/gameStore'
import type { OrderKind } from '../engine/types'
import { fmtBtc, fmtDate, fmtPrice, fmtUsd } from '../utils/format'

const KIND_LABEL: Record<OrderKind, string> = {
  'spot-buy': 'Покупка BTC',
  'spot-sell': 'Продажа BTC',
  'futures-long': 'Лонг',
  'futures-short': 'Шорт',
}

export function OrdersTable() {
  const orders = useGameStore((s) => s.account.orders)
  const cancel = useGameStore((s) => s.cancel)

  if (orders.length === 0) return <div className="empty">Нет активных лимитных ордеров.</div>

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Создан</th><th>Тип</th><th>Цена</th><th>Объём</th><th>SL / TP</th><th></th></tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td className="muted">{fmtDate(o.createdAt)}</td>
              <td>
                <span className={`badge ${o.kind === 'spot-buy' || o.kind === 'futures-long' ? 'up-bg' : 'down-bg'}`}>
                  {KIND_LABEL[o.kind]}{o.kind.startsWith('futures') ? ` x${o.leverage}` : ''}
                </span>
              </td>
              <td>${fmtPrice(o.price)}</td>
              <td>{o.kind === 'spot-sell' ? fmtBtc(o.amount) : fmtUsd(o.amount)}</td>
              <td className="muted">{o.sl ? fmtPrice(o.sl) : '—'} / {o.tp ? fmtPrice(o.tp) : '—'}</td>
              <td><button className="small" onClick={() => cancel(o.id)}>Отменить</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
