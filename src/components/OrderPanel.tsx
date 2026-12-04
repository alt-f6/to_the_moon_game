import { useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { FEE_MAKER, FEE_TAKER, MAX_LEVERAGE, calcLiq } from '../engine/trading'
import type { Side } from '../engine/types'
import { fmtBtc, fmtPrice, fmtUsd, parseNum } from '../utils/format'

type Tab = 'spot' | 'futures'
type OrderType = 'market' | 'limit'
type SpotSide = 'buy' | 'sell'

const PCTS = [0.25, 0.5, 0.75, 1]

export function OrderPanel() {
  const price = useGameStore((s) => s.engine.price)
  const usd = useGameStore((s) => s.account.usd)
  const btc = useGameStore((s) => s.account.btc)
  const { buy, sell, open, limit } = useGameStore.getState()

  const [tab, setTab] = useState<Tab>('spot')
  const [type, setType] = useState<OrderType>('market')
  const [spotSide, setSpotSide] = useState<SpotSide>('buy')
  const [side, setSide] = useState<Side>('long')
  const [leverage, setLeverage] = useState(5)
  const [amount, setAmount] = useState('')
  const [limitPrice, setLimitPrice] = useState('')
  const [sl, setSl] = useState('')
  const [tp, setTp] = useState('')
  const [error, setError] = useState<string | null>(null)

  const fee = type === 'market' ? FEE_TAKER : FEE_MAKER
  const amt = parseNum(amount)
  const lp = parseNum(limitPrice)
  const execPrice = type === 'limit' && lp && lp > 0 ? lp : price
  const isBuyish = tab === 'spot' ? spotSide === 'buy' : side === 'long'

  const resetForm = () => { setAmount(''); setSl(''); setTp(''); setError(null) }
  const change = (setter: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { setter(e.target.value); setError(null) }

  const setPct = (pct: number) => {
    let v: number
    if (tab === 'spot') v = spotSide === 'buy' ? usd * pct : btc * pct
    else v = (usd / (1 + leverage * fee)) * pct
    // Round down so 100% never exceeds the balance.
    const digits = tab === 'spot' && spotSide === 'sell' ? 6 : 2
    const f = 10 ** digits
    setAmount((Math.floor(v * f) / f).toFixed(digits))
    setError(null)
  }

  const submit = () => {
    if (amt === undefined || Number.isNaN(amt)) return setError('Введите сумму')
    if (type === 'limit' && (lp === undefined || Number.isNaN(lp))) return setError('Введите лимитную цену')
    const slN = parseNum(sl)
    const tpN = parseNum(tp)
    if (Number.isNaN(slN) || Number.isNaN(tpN)) return setError('Некорректный SL/TP')

    let err: string | null
    if (tab === 'spot') {
      if (type === 'market') err = spotSide === 'buy' ? buy(amt) : sell(amt)
      else err = limit({ kind: spotSide === 'buy' ? 'spot-buy' : 'spot-sell', price: lp!, amount: amt })
    } else {
      if (type === 'market') err = open(side, amt, leverage, slN, tpN)
      else err = limit({ kind: side === 'long' ? 'futures-long' : 'futures-short', price: lp!, amount: amt, leverage, sl: slN, tp: tpN })
    }
    if (err) setError(err)
    else resetForm()
  }

  // Preview of what the order will do.
  let preview: { label: string; value: string }[] = []
  if (amt && amt > 0) {
    if (tab === 'spot') {
      preview = spotSide === 'buy'
        ? [{ label: 'Получите', value: `≈ ${fmtBtc((amt * (1 - fee)) / execPrice)}` }, { label: 'Комиссия', value: fmtUsd(amt * fee) }]
        : [{ label: 'Получите', value: `≈ ${fmtUsd(amt * execPrice * (1 - fee))}` }, { label: 'Комиссия', value: fmtUsd(amt * execPrice * fee) }]
    } else {
      const size = (amt * leverage) / execPrice
      preview = [
        { label: 'Размер позиции', value: `${fmtBtc(size)} (${fmtUsd(amt * leverage)})` },
        { label: 'Цена ликвидации', value: `$${fmtPrice(calcLiq(side, execPrice, size, amt))}` },
        { label: 'Комиссия', value: fmtUsd(amt * leverage * fee) },
      ]
    }
  }

  const submitLabel = tab === 'spot'
    ? (spotSide === 'buy' ? 'Купить BTC' : 'Продать BTC')
    : (side === 'long' ? `Лонг x${leverage} ↑` : `Шорт x${leverage} ↓`)

  return (
    <div className="panel order-panel">
      <div className="tabs">
        <button className={tab === 'spot' ? 'active' : ''} onClick={() => { setTab('spot'); resetForm() }}>Спот</button>
        <button className={tab === 'futures' ? 'active' : ''} onClick={() => { setTab('futures'); resetForm() }}>Фьючерсы</button>
      </div>

      <div className="side-switch">
        {tab === 'spot' ? (
          <>
            <button className={spotSide === 'buy' ? 'buy active' : 'buy'} onClick={() => { setSpotSide('buy'); resetForm() }}>Купить</button>
            <button className={spotSide === 'sell' ? 'sell active' : 'sell'} onClick={() => { setSpotSide('sell'); resetForm() }}>Продать</button>
          </>
        ) : (
          <>
            <button className={side === 'long' ? 'buy active' : 'buy'} onClick={() => { setSide('long'); setError(null) }}>Лонг</button>
            <button className={side === 'short' ? 'sell active' : 'sell'} onClick={() => { setSide('short'); setError(null) }}>Шорт</button>
          </>
        )}
      </div>

      <div className="seg-group full">
        <button className={type === 'market' ? 'active' : ''} onClick={() => { setType('market'); setError(null) }}>Рыночный</button>
        <button className={type === 'limit' ? 'active' : ''} onClick={() => { setType('limit'); setLimitPrice(price.toFixed(2)); setError(null) }}>Лимитный</button>
      </div>

      <div className="avail muted small">
        Доступно: {tab === 'spot' && spotSide === 'sell' ? fmtBtc(btc) : fmtUsd(usd)}
      </div>

      {type === 'limit' && (
        <label className="field">
          <span>Цена, $</span>
          <input inputMode="decimal" value={limitPrice} onChange={change(setLimitPrice)} />
        </label>
      )}

      {tab === 'futures' && (
        <div className="field">
          <span>Плечо: <b>x{leverage}</b></span>
          <input
            type="range" min={1} max={MAX_LEVERAGE} step={1} value={leverage}
            onChange={(e) => { setLeverage(Number(e.target.value)); setError(null) }}
          />
          <div className="range-labels muted small">{Array.from({ length: MAX_LEVERAGE }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
        </div>
      )}

      <label className="field">
        <span>{tab === 'spot' ? (spotSide === 'buy' ? 'Сумма, $' : 'Количество, BTC') : 'Маржа, $'}</span>
        <input inputMode="decimal" placeholder="0" value={amount} onChange={change(setAmount)} />
      </label>
      <div className="pct-row">
        {PCTS.map((p) => <button key={p} className="ghost small" onClick={() => setPct(p)}>{p * 100}%</button>)}
      </div>

      {tab === 'futures' && (
        <div className="row-2">
          <label className="field">
            <span>Стоп-лосс, $</span>
            <input inputMode="decimal" placeholder="—" value={sl} onChange={change(setSl)} />
          </label>
          <label className="field">
            <span>Тейк-профит, $</span>
            <input inputMode="decimal" placeholder="—" value={tp} onChange={change(setTp)} />
          </label>
        </div>
      )}

      {preview.length > 0 && (
        <div className="preview">
          {preview.map((p) => <div key={p.label}><span className="muted">{p.label}</span><span>{p.value}</span></div>)}
        </div>
      )}

      <button className={`submit ${isBuyish ? 'buy' : 'sell'}`} onClick={submit}>
        {type === 'limit' ? `${submitLabel} (лимит)` : submitLabel}
      </button>
      {error && <div className="error">{error}</div>}
    </div>
  )
}
