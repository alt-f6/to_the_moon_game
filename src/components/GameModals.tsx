import { useGameStore } from '../store/gameStore'
import { FEE_MAKER, FEE_TAKER, FUNDING, START_USD, equity } from '../engine/trading'
import { fmtPct, fmtSignedUsd, fmtUsd, pnlClass } from '../utils/format'
import { Modal } from './Modal'

function StatsGrid() {
  const s = useGameStore()
  const eq = equity(s.account, s.engine.price)
  const st = s.account.stats
  const rows: [string, string, string?][] = [
    ['Капитал', fmtUsd(eq)],
    ['Итог с начала', `${fmtSignedUsd(eq - START_USD)} (${fmtPct(eq / START_USD - 1)})`, pnlClass(eq - START_USD)],
    ['Реализованный PnL', fmtSignedUsd(st.realized), pnlClass(st.realized)],
    ['Закрытых сделок', String(st.closed)],
    ['Доля прибыльных', st.closed ? `${((st.wins / st.closed) * 100).toFixed(1)}%` : '—'],
    ['Лучшая сделка', fmtSignedUsd(st.bestTrade), pnlClass(st.bestTrade)],
    ['Худшая сделка', fmtSignedUsd(st.worstTrade), pnlClass(st.worstTrade)],
    ['Уплачено комиссий', fmtUsd(st.fees)],
    ['Ликвидаций', String(st.liquidations), st.liquidations ? 'down' : ''],
    ['Пик капитала', fmtUsd(s.peakEquity)],
    ['Макс. просадка', `${(s.maxDrawdown * 100).toFixed(1)}%`],
    ['Рекорд за все игры', fmtUsd(s.bestEquity)],
    ['Игра №', String(s.gamesPlayed)],
  ]
  return (
    <div className="stats-grid">
      {rows.map(([k, v, cls]) => (
        <div key={k}><span className="muted">{k}</span><b className={cls}>{v}</b></div>
      ))}
    </div>
  )
}

export function StatsModal({ onClose }: { onClose: () => void }) {
  return <Modal title="📊 Статистика" onClose={onClose}><StatsGrid /></Modal>
}

export function BankruptModal() {
  const reset = useGameStore((s) => s.reset)
  return (
    <Modal title="💀 Вы банкрот" footer={<button className="submit buy" onClick={reset}>Начать заново с $10 000</button>}>
      <p>Рынок оказался сильнее. Капитал закончился, но рекорд сохранён.</p>
      <StatsGrid />
    </Modal>
  )
}

export function ResetModal({ onClose }: { onClose: () => void }) {
  const reset = useGameStore((s) => s.reset)
  return (
    <Modal
      title="Начать заново?"
      onClose={onClose}
      footer={
        <>
          <button className="ghost" onClick={onClose}>Отмена</button>
          <button className="submit sell" onClick={() => { reset(); onClose() }}>Сбросить игру</button>
        </>
      }
    >
      <p>Все позиции, ордера и история будут удалены, баланс снова станет $10 000. Рекорд за все игры сохранится.</p>
    </Modal>
  )
}

export function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Как играть" onClose={onClose} footer={<button className="submit buy" onClick={onClose}>Поехали! 🚀</button>}>
      <div className="help">
        <p>У вас <b>$10 000</b>. Задача: приумножить их, торгуя Биткоином. Рынок симулированный: <b>1 секунда = 1 игровой час</b> на скорости x1. Ускоряйте время кнопками x5/x20, <b>пробел</b> ставит на паузу.</p>
        <h4>Спот</h4>
        <p>Простая покупка и продажа BTC. Ликвидации нет, но и на падении не заработаешь.</p>
        <h4>Фьючерсы</h4>
        <p><b>Лонг</b> зарабатывает на росте, <b>шорт</b> на падении. <b>Плечо</b> до x10 умножает и прибыль, и убыток. Если цена дойдёт до <span className="warn">цены ликвидации</span>, вы потеряете всю маржу позиции. Каждые 8 часов списывается плата за удержание ({(FUNDING * 100).toFixed(2)}% от объёма).</p>
        <h4>Ордера</h4>
        <p><b>Лимитный ордер</b> исполнится, когда цена дойдёт до указанной. <b>Стоп-лосс</b> ограничит убыток, <b>тейк-профит</b> зафиксирует прибыль.</p>
        <h4>Новости</h4>
        <p>Случайные события (ETF, взломы, решения ФРС…) резко двигают цену и задают тренд на несколько часов.</p>
        <p className="muted small">Комиссии: рыночный ордер {(FEE_TAKER * 100).toFixed(2)}%, лимитный {(FEE_MAKER * 100).toFixed(2)}%. Прогресс сохраняется в браузере автоматически.</p>
      </div>
    </Modal>
  )
}
