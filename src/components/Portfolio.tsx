import { useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { PositionsTable } from './PositionsTable'
import { SpotHolding } from './SpotHolding'
import { OrdersTable } from './OrdersTable'
import { HistoryTable } from './HistoryTable'

type Tab = 'positions' | 'spot' | 'orders' | 'history'

export function Portfolio() {
  const [tab, setTab] = useState<Tab>('positions')
  const nPos = useGameStore((s) => s.account.positions.length)
  const nOrders = useGameStore((s) => s.account.orders.length)
  const hasBtc = useGameStore((s) => s.account.btc > 0)

  const tabs: { id: Tab; label: string }[] = [
    { id: 'positions', label: `Позиции${nPos ? ` (${nPos})` : ''}` },
    { id: 'spot', label: `Спот${hasBtc ? ' (1)' : ''}` },
    { id: 'orders', label: `Ордера${nOrders ? ` (${nOrders})` : ''}` },
    { id: 'history', label: 'История' },
  ]

  return (
    <div className="panel portfolio">
      <div className="tabs left">
        {tabs.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'positions' && <PositionsTable />}
      {tab === 'spot' && <SpotHolding />}
      {tab === 'orders' && <OrdersTable />}
      {tab === 'history' && <HistoryTable />}
    </div>
  )
}
