import { useGameStore } from '../store/gameStore'
import { fmtBtc, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd, pnlClass } from '../utils/format'

export function SpotHolding() {
  const btc = useGameStore((s) => s.account.btc)
  const cost = useGameStore((s) => s.account.btcCost)
  const price = useGameStore((s) => s.engine.price)
  const sell = useGameStore((s) => s.sell)

  if (btc <= 0) return <div className="empty">У вас нет BTC на споте. Купите во вкладке «Спот».</div>

  const value = btc * price
  const pnl = value - cost
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Актив</th><th>Количество</th><th>Средняя цена</th><th>Стоимость</th><th>Нереализ. PnL</th><th></th></tr>
        </thead>
        <tbody>
          <tr>
            <td><span className="badge">₿ BTC</span></td>
            <td>{fmtBtc(btc)}</td>
            <td>${fmtPrice(cost / btc)}</td>
            <td>{fmtUsd(value)}</td>
            <td className={pnlClass(pnl)}>{fmtSignedUsd(pnl)} <span className="small">({fmtPct(pnl / cost)})</span></td>
            <td><button className="small" onClick={() => sell(btc)}>Продать всё</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
