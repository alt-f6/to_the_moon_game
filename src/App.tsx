import { useEffect, useState } from 'react'
import { useGameLoop } from './hooks/useGameLoop'
import { useGameStore } from './store/gameStore'
import { Header } from './components/Header'
import { PriceChart } from './components/PriceChart'
import { OrderPanel } from './components/OrderPanel'
import { Portfolio } from './components/Portfolio'
import { NewsFeed } from './components/NewsFeed'
import { OrderBookPanel } from './components/OrderBookPanel'
import { Toasts } from './components/Toasts'
import { BankruptModal, HelpModal, ResetModal, StatsModal } from './components/GameModals'

const HELP_SEEN_KEY = 'btc-trading-game-help-seen'

function helpSeen(): boolean {
  try { return localStorage.getItem(HELP_SEEN_KEY) === '1' } catch { return false }
}

type ModalName = 'stats' | 'help' | 'reset' | null

export default function App() {
  useGameLoop()
  const bankrupt = useGameStore((s) => s.bankrupt)
  const speed = useGameStore((s) => s.speed)
  const [modal, setModal] = useState<ModalName>(() => (helpSeen() ? null : 'help'))

  useEffect(() => {
    // Hold the market until a newcomer has read the rules.
    if (!helpSeen()) useGameStore.getState().setSpeed(0)
  }, [])

  const closeHelp = () => {
    try { localStorage.setItem(HELP_SEEN_KEY, '1') } catch { /* ignore */ }
    setModal(null)
    if (useGameStore.getState().account.trades.length === 0) useGameStore.getState().setSpeed(1)
  }

  return (
    <div className="app">
      <Header onStats={() => setModal('stats')} onHelp={() => setModal('help')} onReset={() => setModal('reset')} />
      <main className="layout">
        <div className="main-col">
          <div className="chart-wrap">
            <PriceChart />
            {speed === 0 && !bankrupt && (
              <button className="paused-badge" onClick={() => useGameStore.getState().setSpeed(1)}>⏸ Пауза — нажмите, чтобы продолжить</button>
            )}
          </div>
          <Portfolio />
        </div>
        <aside className="side-col">
          <OrderPanel />
          <OrderBookPanel />
          <NewsFeed />
        </aside>
      </main>
      <Toasts />
      {modal === 'stats' && <StatsModal onClose={() => setModal(null)} />}
      {modal === 'help' && <HelpModal onClose={closeHelp} />}
      {modal === 'reset' && <ResetModal onClose={() => setModal(null)} />}
      {bankrupt && <BankruptModal />}
    </div>
  )
}
