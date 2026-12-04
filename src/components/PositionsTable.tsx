import { useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { upnl } from '../engine/trading'
import type { Position } from '../engine/types'
import { fmtBtc, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd, parseNum, pnlClass } from '../utils/format'

function StopsEditor({ pos, onDone }: { pos: Position; onDone: () => void }) {
  const [sl, setSl] = useState(pos.sl?.toFixed(2) ?? '')
  const [tp, setTp] = useState(pos.tp?.toFixed(2) ?? '')
  const [error, setError] = useState<string | null>(null)
  const save = () => {
    const slN = parseNum(sl)
    const tpN = parseNum(tp)
    if (Number.isNaN(slN) || Number.isNaN(tpN)) return setError('Некорректное число')
    const err = useGameStore.getState().updateStops(pos.id, slN, tpN)
    if (err) setError(err)
    else onDone()
  }
  return (
    <div className="stops-editor">
      <input inputMode="decimal" placeholder="SL" value={sl} onChange={(e) => setSl(e.target.value)} />
      <input inputMode="decimal" placeholder="TP" value={tp} onChange={(e) => setTp(e.target.value)} />
      <button className="small" onClick={save}>✓</button>
      <button className="ghost small" onClick={onDone}>✕</button>
      {error && <div className="error small">{error}</div>}
    </div>
  )
}

export function PositionsTable() {
  const positions = useGameStore((s) => s.account.positions)
  const price = useGameStore((s) => s.engine.price)
  const close = useGameStore((s) => s.close)
  const [editing, setEditing] = useState<number | null>(null)

  if (positions.length === 0) return <div className="empty">Нет открытых позиций. Откройте лонг или шорт во вкладке «Фьючерсы».</div>

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Позиция</th><th>Размер</th><th>Вход</th><th>Ликвидация</th><th>Маржа</th><th>PnL</th><th>SL / TP</th><th></th>
          </tr>
        </thead>
        <tbody>
          {positions.map((p) => {
            const pnl = upnl(p, price)
            const distToLiq = Math.abs(price - p.liq) / price
            return (
              <tr key={p.id}>
                <td><span className={`badge ${p.side === 'long' ? 'up-bg' : 'down-bg'}`}>{p.side === 'long' ? 'Лонг' : 'Шорт'} x{p.leverage}</span></td>
                <td>{fmtBtc(p.size)}</td>
                <td>${fmtPrice(p.entry)}</td>
                <td className={distToLiq < 0.03 ? 'down blink' : 'warn'}>${fmtPrice(p.liq)}</td>
                <td>{fmtUsd(p.margin)}</td>
                <td className={pnlClass(pnl)}>
                  {fmtSignedUsd(pnl)}<div className="small">{fmtPct(pnl / p.margin)}</div>
                </td>
                <td>
                  {editing === p.id ? (
                    <StopsEditor pos={p} onDone={() => setEditing(null)} />
                  ) : (
                    <button className="ghost small" onClick={() => setEditing(p.id)} title="Изменить SL/TP">
                      <span className="down">{p.sl ? fmtPrice(p.sl) : '—'}</span> / <span className="up">{p.tp ? fmtPrice(p.tp) : '—'}</span> ✎
                    </button>
                  )}
                </td>
                <td><button className="small" onClick={() => close(p.id)}>Закрыть</button></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
