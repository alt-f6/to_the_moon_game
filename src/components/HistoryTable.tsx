import { useGameStore } from '../store/gameStore'
import { fmtBtc, fmtDate, fmtPrice, fmtSignedUsd, fmtUsd, pnlClass } from '../utils/format'

export function HistoryTable() {
  const trades = useGameStore((s) => s.account.trades)

  if (trades.length === 0) return <div className="empty">Сделок пока не было.</div>

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Время</th><th>Действие</th><th>Цена</th><th>Объём</th><th>Комиссия</th><th>PnL</th></tr>
        </thead>
        <tbody>
          {trades.map((t) => (
            <tr key={t.id}>
              <td className="muted">{fmtDate(t.time)}</td>
              <td className={t.action.startsWith('ЛИКВИДАЦИЯ') ? 'down' : ''}>{t.action}</td>
              <td>${fmtPrice(t.price)}</td>
              <td>{fmtBtc(t.size)}</td>
              <td className="muted">{fmtUsd(t.fee)}</td>
              <td className={t.pnl !== undefined ? pnlClass(t.pnl) : 'muted'}>{t.pnl !== undefined ? fmtSignedUsd(t.pnl) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
