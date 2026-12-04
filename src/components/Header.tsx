import { useGameStore, type Speed } from '../store/gameStore'
import { START_USD, equity } from '../engine/trading'
import { fmtBtc, fmtDate, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd, pnlClass } from '../utils/format'

const SPEEDS: { value: Speed; label: string; title: string }[] = [
  { value: 0, label: '⏸', title: 'Пауза (пробел)' },
  { value: 1, label: '▶ x1', title: '1 игровой час в секунду' },
  { value: 5, label: 'x5', title: '5 игровых часов в секунду' },
  { value: 20, label: 'x20', title: '20 игровых часов в секунду' },
]

interface Props {
  onStats: () => void
  onHelp: () => void
  onReset: () => void
}

export function Header({ onStats, onHelp, onReset }: Props) {
  const price = useGameStore((s) => s.engine.price)
  const time = useGameStore((s) => s.engine.time)
  const dayAgo = useGameStore((s) => s.candles.at(-25)?.close ?? s.candles[0]?.open ?? price)
  const account = useGameStore((s) => s.account)
  const speed = useGameStore((s) => s.speed)
  const setSpeed = useGameStore((s) => s.setSpeed)
  const bankrupt = useGameStore((s) => s.bankrupt)
  const closeAll = useGameStore((s) => s.closeAll)

  const change = price / dayAgo - 1
  const eq = equity(account, price)
  const pnl = eq - START_USD

  return (
    <header className="header">
      <div className="brand">
        <span className="logo">₿</span>
        <div>
          <div className="brand-name">Trading Game</div>
          <div className="muted small">{fmtDate(time)}</div>
        </div>
      </div>

      <div className="ticker">
        <div className={`ticker-price ${pnlClass(change)}`}>${fmtPrice(price)}</div>
        <div className={`small ${pnlClass(change)}`}>{fmtPct(change)} за 24ч</div>
      </div>

      <div className="balances">
        <div className="stat">
          <span className="label">Капитал</span>
          <span className="value">{fmtUsd(eq)}</span>
          <span className={`small ${pnlClass(pnl)}`}>{fmtSignedUsd(pnl)} ({fmtPct(pnl / START_USD)})</span>
        </div>
        <div className="stat">
          <span className="label">Доллары</span>
          <span className="value">{fmtUsd(account.usd)}</span>
        </div>
        <div className="stat">
          <span className="label">Биткоин</span>
          <span className="value">{fmtBtc(account.btc)}</span>
          <span className="small muted">≈ {fmtUsd(account.btc * price)}</span>
        </div>
      </div>

      {/* Кнопка «Закрыть все»: неактивна, если позиций нет */}
      <button
        title="Закрыть все фьючерсные позиции по рынку"
        disabled={bankrupt || account.positions.length === 0}
        onClick={closeAll}
      >
        Закрыть все ({account.positions.length})
      </button>

      <div className="controls">
        <div className="seg-group" role="group" aria-label="Скорость">
          {SPEEDS.map((s) => (
            <button
              key={s.value}
              title={s.title}
              disabled={bankrupt}
              className={speed === s.value ? 'active' : ''}
              onClick={() => setSpeed(s.value)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button className="ghost" onClick={onStats} title="Статистика">📊</button>
        <button className="ghost" onClick={onHelp} title="Как играть">❔</button>
        <button className="ghost" onClick={onReset} title="Начать заново">↺</button>
      </div>
    </header>
  )
}
